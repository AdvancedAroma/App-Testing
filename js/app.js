import { store, APP_VERSION } from './store.js';
import {
  VENUES, PARTNER_PERSONAS, CRUTCH_CONSTRAINTS, WIT_MUSCLES,
  RECAP_PROMPTS, BANTER_SCENARIOS, RESCUE_DRAWER
} from './data.js';
import {
  testConnection, polishCapturedItem, auditBanterLine, streamPartnerReply,
  refillScenarioCache, evaluateBlindTell, evaluateFeynman, askMyBank,
  generateWeeklyDigest, processAIQueue, createAudioRecorder,
  acquireWakeLock, releaseWakeLock, speakText
} from './ai.js';

const ui = {
  tab: 'today', // today | bank | spar
  bankSub: 'stories', // stories | pitches | people | journal | vault
  activeTag: null,
  captureMode: 'journal', // journal | stories | pitches | people
  sparMode: 'snap', // snap | rally | rapid
  personaId: 'mate',
  scenario: null,
  sparHistory: [],
  sparAudit: null,
  sparLoading: false,
  rapidQueue: [],
  rapidAnswers: [],
  rapidTimer: null,
  rapidLeft: 5,
  walkActive: false,
  activeRecorder: null,
  recordingFor: null, // 'capture' | 'spar' | 'warmup'
  briefingText: '',
  headingVenue: 'pub',
  headingPersonId: '',
  modalOpen: false,
  modalDirty: false,
  toastTimer: null,
  swWaiting: null,
  pinUnlocked: false
};

function esc(str = '') {
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function fmtDate(ts) {
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function showToast(msg, { actionLabel = '', onAction = null, ms = 3200 } = {}) {
  const el = document.getElementById('toast');
  const msgEl = document.getElementById('toastMsg');
  const btn = document.getElementById('toastActionBtn');
  msgEl.textContent = msg;
  if (actionLabel && onAction) {
    btn.textContent = actionLabel;
    btn.onclick = () => { el.classList.add('hidden'); onAction(); };
    btn.classList.remove('hidden');
  } else {
    btn.classList.add('hidden');
  }
  el.classList.remove('hidden');
  clearTimeout(ui.toastTimer);
  ui.toastTimer = setTimeout(() => el.classList.add('hidden'), actionLabel ? 5000 : ms);
}

function handleAIError(err) {
  if (err?.message === 'NO_API_KEY') {
    showToast('Add your Gemini API key first.', {
      actionLabel: 'Open Settings →',
      onAction: () => window.app.openSettings()
    });
  } else {
    showToast('AI: ' + (err?.message || 'Request failed'));
  }
}

function openModal(html, { dirtyGuard = false } = {}) {
  ui.modalOpen = true;
  ui.modalDirty = false;
  if (!history.state?.modal) history.pushState({ modal: true }, '');
  const root = document.getElementById('modalRoot');
  root.innerHTML = `<div class="bg-surface w-full sm:max-w-lg max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl p-5 shadow-xl border border-borderWarm">${html}</div>`;
  root.classList.remove('hidden');
  root.onclick = (e) => {
    if (e.target !== root) return;
    if (dirtyGuard && ui.modalDirty && !confirm('Discard unsaved edits?')) return;
    closeModal();
  };
}

function closeModal(fromPop = false) {
  if (ui.activeRecorder) { ui.activeRecorder.cancel(); ui.activeRecorder = null; ui.recordingFor = null; }
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  const root = document.getElementById('modalRoot');
  root.classList.add('hidden');
  root.innerHTML = '';
  const wasOpen = ui.modalOpen;
  ui.modalOpen = false;
  ui.modalDirty = false;
  if (wasOpen && !fromPop && history.state?.modal) history.back();
}

function updateHeaderChrome() {
  const dot = document.getElementById('syncDot');
  if (dot) {
    const map = { idle: 'bg-stone-300', syncing: 'bg-amber-400 animate-pulse', synced: 'bg-emerald-500', error: 'bg-red-500' };
    dot.className = `w-2 h-2 rounded-full ${map[store.syncStatus] || 'bg-stone-300'}`;
  }
  const lockBtn = document.getElementById('lockHeaderBtn');
  if (lockBtn) lockBtn.classList.toggle('hidden', !store.state.settings.pin);
}

// --- MAIN RENDER ---
function render() {
  updateHeaderChrome();
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const active = btn.dataset.tab === ui.tab;
    btn.classList.toggle('text-ink', active);
    btn.classList.toggle('text-muted', !active);
  });
  const view = document.getElementById('appView');
  if (ui.tab === 'today') view.innerHTML = renderToday();
  else if (ui.tab === 'bank') view.innerHTML = renderBank();
  else if (ui.tab === 'spar') view.innerHTML = renderSpar();
}

// --- 1. TODAY TAB ---
function renderToday() {
  const dueCount = Math.min(5, [
    ...store.getActive('stories').filter((s) => !s.retired),
    ...store.getActive('pitches')
  ].filter((i) => !i.sr || i.sr.due <= Date.now()).length);

  const momentum = store.getWeeklyMomentum();
  const recentJournal = store.getActive('journal').slice(0, 4);
  const blurCls = store.state.settings.blurJournal ? 'blur-privacy' : '';
  const pendingQueue = (store.state.aiQueue || []).length;
  const draft = sessionStorage.getItem('flint_capture_draft') || '';
  const promptPlaceholder = ui.captureMode === 'journal'
    ? RECAP_PROMPTS[new Date().getDate() % RECAP_PROMPTS.length]
    : ui.captureMode === 'stories'
    ? 'Voice-dump a raw story—Flint structures hook, beats & trigger automatically...'
    : ui.captureMode === 'pitches'
    ? 'Podcast, book, or course takeaways (mention source if helpful)...'
    : 'Name — life thread (e.g. Dave — renovating his kitchen)';

  const outing = store.state.activeOuting;
  const showDebrief = outing && (Date.now() - outing.startedAt > 3 * 3600 * 1000);
  const isRecording = ui.recordingFor === 'capture';

  return `
    <div class="space-y-4">
      ${store.isEmptyBank() ? `
        <div class="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex items-center justify-between gap-2">
          <div class="text-xs text-amber-950"><strong>New device?</strong> Restore your archive in 1 tap.</div>
          <button onclick="app.openSettings()" class="bg-ink text-white text-[11px] font-semibold px-3 py-1.5 rounded-xl shrink-0 press">Restore</button>
        </div>
      ` : ''}

      ${showDebrief ? `
        <div class="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 flex items-center justify-between gap-2">
          <div>
            <div class="text-xs font-bold text-emerald-950">Back from your outing?</div>
            <div class="text-[11px] text-emerald-800">Mark which stories landed or log a staircase-wit moment.</div>
          </div>
          <button onclick="app.openDebrief()" class="bg-emerald-700 text-white text-xs font-semibold px-3 py-2 rounded-xl shrink-0 press">Debrief</button>
        </div>
      ` : ''}

      <!-- UNIVERSAL SMART CAPTURE -->
      <section class="bg-surface border border-borderWarm rounded-2xl p-4 shadow-sm">
        <div class="flex items-center justify-between mb-2">
          <span class="text-xs font-semibold uppercase tracking-wider text-muted">Capture</span>
          <div class="flex gap-1">
            ${['journal', 'stories', 'pitches', 'people'].map((m) => `
              <button onclick="app.setCaptureMode('${m}')" class="px-2.5 py-1 rounded-lg text-[11px] font-semibold press ${ui.captureMode === m ? 'bg-ink text-white' : 'bg-stone-100 text-muted'}">
                ${m === 'journal' ? 'Recap' : m === 'stories' ? 'Story' : m === 'pitches' ? 'Note' : 'Person'}
              </button>
            `).join('')}
          </div>
        </div>
        <textarea id="captureInput" rows="3" oninput="sessionStorage.setItem('flint_capture_draft', this.value)"
          placeholder="${esc(promptPlaceholder)}"
          class="w-full text-sm bg-canvas border border-borderWarm rounded-xl p-3 focus:outline-none focus:border-accent resize-none">${esc(draft)}</textarea>

        <div class="flex items-center justify-between gap-2 mt-2.5">
          ${isRecording ? `
            <div class="flex items-center gap-2">
              <button onclick="app.stopCaptureVoice()" class="px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold mic-live press">⏹ Stop &amp; Save</button>
              <button onclick="app.cancelVoice()" class="px-3 py-2 rounded-xl bg-stone-100 text-muted text-xs font-semibold press">Cancel</button>
            </div>
          ` : `
            <div class="flex items-center gap-1.5">
              <button onclick="app.startCaptureVoice()" class="px-3 py-2 rounded-xl bg-stone-100 text-ink text-xs font-semibold press">🎙️ Voice</button>
              <button onclick="app.logStaircaseWit()" class="px-2.5 py-2 rounded-xl bg-amber-50 text-amber-900 border border-amber-200 text-[11px] font-semibold press">I Froze Here</button>
            </div>
          `}
          <button onclick="app.submitCapture()" class="bg-ink text-white text-xs font-semibold px-4 py-2 rounded-xl press">Save</button>
        </div>
        ${pendingQueue ? `<p class="text-[11px] text-amber-700 mt-2">⏳ ${pendingQueue} item(s) queued for AI polish once online.</p>` : ''}
      </section>

      <!-- QUICK LAUNCHERS -->
      <div class="grid grid-cols-2 gap-3">
        <button onclick="app.openWarmup()" class="bg-surface border border-borderWarm rounded-2xl p-4 text-left shadow-sm press">
          <div class="text-xs font-semibold text-accent mb-1">3-Min Warm-Up</div>
          <div class="text-sm font-bold">${dueCount} card${dueCount === 1 ? '' : 's'} ready</div>
          <div class="text-[11px] text-muted mt-0.5">Capped at 5 · No guilt</div>
        </button>
        <button onclick="app.openHeadingOut()" class="bg-surface border border-borderWarm rounded-2xl p-4 text-left shadow-sm press">
          <div class="text-xs font-semibold text-emerald-700 mb-1">Heading Out</div>
          <div class="text-sm font-bold">Pocket Deck</div>
          <div class="text-[11px] text-muted mt-0.5">Venue + Audio brief</div>
        </button>
      </div>

      <!-- MOMENTUM + WEEKLY DIGEST -->
      <button onclick="app.openWeeklyDigest()" class="w-full bg-surface border border-borderWarm rounded-2xl px-4 py-3 flex items-center justify-between text-left shadow-sm press">
        <div>
          <div class="text-xs font-bold text-ink">Weekly Digest · ${momentum}/7 days active</div>
          <div class="text-[11px] text-muted">Synthesize your last 7 days of recaps &amp; learnings</div>
        </div>
        <span class="text-xs font-semibold text-accent">Open →</span>
      </button>

      <!-- RECENT RECAPS -->
      <section class="space-y-2.5">
        <h3 class="text-xs font-semibold uppercase tracking-wider text-muted">Recent Recaps</h3>
        ${recentJournal.length ? recentJournal.map((j) => `
          <div onclick="app.openDetail('journal', '${j.id}')" class="bg-surface border border-borderWarm rounded-2xl p-3.5 shadow-sm cursor-pointer">
            <div class="flex items-center justify-between mb-1">
              <span class="text-sm font-semibold">${esc(j.title || 'Daily Recap')}</span>
              <span class="text-[11px] text-muted">${fmtDate(j.createdAt)}</span>
            </div>
            <p class="text-xs text-stone-700 leading-relaxed line-clamp-3 ${blurCls}">${esc(j.body)}</p>
            ${j.aiStatus === 'pending' ? `<p class="text-[11px] text-amber-600 mt-2 animate-pulse">✨ Polishing &amp; scanning...</p>` : ''}
            ${j.aiStatus === 'error' ? `<button onclick="event.stopPropagation(); app.retryPolish('journal', '${j.id}')" class="text-[11px] text-red-600 font-semibold mt-2 underline">Retry AI Polish</button>` : ''}
            ${(j.extractions || []).length ? `
              <div class="flex flex-wrap gap-1.5 mt-2.5 pt-2 border-t border-borderWarm" onclick="event.stopPropagation()">
                ${j.extractions.map((ex, idx) => `
                  <button onclick="app.applyExtraction('${j.id}', ${idx})" class="text-[11px] bg-amber-50 text-amber-900 border border-amber-200 px-2.5 py-1 rounded-lg font-medium press">+ ${esc(ex.label)}</button>
                `).join('')}
              </div>
            ` : ''}
          </div>
        `).join('') : `<p class="text-xs text-muted text-center py-6">Drop your first daily recap above to start your journal.</p>`}
      </section>
    </div>
  `;
}

// --- 2. BANK TAB ---
function renderBank() {
  const subs = [
    { id: 'stories', label: 'Stories' },
    { id: 'pitches', label: 'Notes' },
    { id: 'people', label: 'People' },
    { id: 'journal', label: 'Journal' },
    { id: 'vault', label: 'Quips' }
  ];

  let items = store.getActive(ui.bankSub);
  const allTags = Array.from(new Set(items.flatMap((i) => i.tags || []))).slice(0, 10);
  if (ui.activeTag) items = items.filter((i) => (i.tags || []).includes(ui.activeTag));
  const blurCls = ui.bankSub === 'journal' && store.state.settings.blurJournal ? 'blur-privacy' : '';

  return `
    <div class="space-y-3">
      <div class="flex gap-1 bg-stone-200/70 p-1 rounded-xl overflow-x-auto no-scrollbar">
        ${subs.map((s) => `
          <button onclick="app.setBankSub('${s.id}')" class="flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold shrink-0 press ${ui.bankSub === s.id ? 'bg-surface text-ink shadow-sm' : 'text-muted'}">${s.label}</button>
        `).join('')}
      </div>

      ${allTags.length ? `
        <div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
          <button onclick="app.setTag(null)" class="px-2.5 py-1 rounded-full text-[11px] font-medium shrink-0 ${!ui.activeTag ? 'bg-ink text-white' : 'bg-surface border border-borderWarm text-muted'}">All</button>
          ${allTags.map((t) => `
            <button onclick="app.setTag('${esc(t)}')" class="px-2.5 py-1 rounded-full text-[11px] font-medium shrink-0 ${ui.activeTag === t ? 'bg-ink text-white' : 'bg-surface border border-borderWarm text-muted'}">#${esc(t)}</button>
          `).join('')}
        </div>
      ` : ''}

      <div class="space-y-2.5">
        ${items.length ? items.map((item) => renderBankCard(ui.bankSub, item, blurCls)).join('') : `
          <div class="text-center py-10 text-xs text-muted">Nothing here yet. Capture one from Today.</div>
        `}
      </div>
    </div>
  `;
}

function renderBankCard(col, item, blurCls = '') {
  const tagsHtml = (item.tags || []).map((t) => `<span class="text-[10px] bg-stone-100 text-muted px-2 py-0.5 rounded-full">#${esc(t)}</span>`).join('');
  const statusHtml = item.aiStatus === 'pending'
    ? `<span class="text-[10px] text-amber-600 animate-pulse">✨ Polishing...</span>`
    : item.aiStatus === 'error'
    ? `<button onclick="event.stopPropagation(); app.retryPolish('${col}', '${item.id}')" class="text-[10px] text-red-600 font-semibold underline">Retry AI</button>`
    : '';

  if (col === 'stories') {
    return `
      <article onclick="app.openDetail('stories', '${item.id}')" class="bg-surface border border-borderWarm rounded-2xl p-4 shadow-sm cursor-pointer press">
        <div class="flex items-start justify-between gap-2">
          <h4 class="font-bold text-sm">${esc(item.title)} ${item.retired ? '<span class="text-[10px] bg-stone-100 text-muted px-1.5 py-0.5 rounded ml-1">Hall of Fame</span>' : ''}</h4>
          ${statusHtml}
        </div>
        ${item.trigger ? `<p class="text-[11px] text-accent font-medium mt-0.5">Cue: ${esc(item.trigger)}</p>` : ''}
        <p class="text-xs text-stone-700 mt-1.5 line-clamp-2">${esc(item.hook || item.beats)}</p>
        ${item.whisper ? `<p class="text-[11px] text-amber-800 bg-amber-50 rounded-lg px-2.5 py-1.5 mt-2">💡 ${esc(item.whisper)}</p>` : ''}
        <div class="flex items-center justify-between mt-2.5 pt-2 border-t border-borderWarm">
          <div class="flex flex-wrap gap-1">${tagsHtml}</div>
          <span class="text-[11px] text-muted">Told to ${(item.toldTo || []).length}</span>
        </div>
      </article>
    `;
  }

  if (col === 'pitches') {
    return `
      <article onclick="app.openDetail('pitches', '${item.id}')" class="bg-surface border border-borderWarm rounded-2xl p-4 shadow-sm cursor-pointer press">
        <div class="flex items-start justify-between gap-2">
          <div>
            <h4 class="font-bold text-sm">${esc(item.title)}</h4>
            ${item.source ? `<p class="text-[11px] text-muted">${esc(item.source)}</p>` : ''}
          </div>
          ${statusHtml}
        </div>
        ${item.hook ? `<p class="text-xs text-stone-700 mt-1.5 line-clamp-2">${esc(item.hook)}</p>` : ''}
        <div class="flex items-center justify-between mt-2.5 pt-2 border-t border-borderWarm">
          <div class="flex flex-wrap gap-1">${tagsHtml}</div>
          <span class="text-[10px] text-muted">${(item.takeaways || []).length} takeaways</span>
        </div>
      </article>
    `;
  }

  if (col === 'people') {
    const fresh = store.getActive('stories').filter((s) => !s.retired && !(s.toldTo || []).some((n) => n.toLowerCase() === item.name.toLowerCase())).length;
    return `
      <article onclick="app.openDetail('people', '${item.id}')" class="bg-surface border border-borderWarm rounded-2xl p-4 shadow-sm cursor-pointer press">
        <div class="flex items-center justify-between">
          <h4 class="font-bold text-sm">${esc(item.name)}</h4>
          <span class="text-[11px] text-muted">${fresh} fresh stories</span>
        </div>
        ${(item.threads || []).length ? `<p class="text-xs text-stone-700 mt-1.5 line-clamp-2">• ${esc(item.threads[0])}</p>` : `<p class="text-xs text-muted mt-1">Tap to add life threads</p>`}
      </article>
    `;
  }

  if (col === 'vault') {
    return `
      <article onclick="app.openDetail('vault', '${item.id}')" class="bg-surface border border-borderWarm rounded-2xl p-4 shadow-sm cursor-pointer press">
        <p class="text-sm font-medium">"${esc(item.text)}"</p>
        <div class="flex items-center justify-between mt-2 text-[10px] text-muted">
          <span>${esc(item.style || 'Deadpan')}</span>
          <span>${fmtDate(item.createdAt)}</span>
        </div>
      </article>
    `;
  }

  return `
    <article onclick="app.openDetail('journal', '${item.id}')" class="bg-surface border border-borderWarm rounded-2xl p-4 shadow-sm cursor-pointer press">
      <div class="flex items-center justify-between mb-1">
        <h4 class="font-bold text-sm">${esc(item.title || 'Daily Recap')}</h4>
        <span class="text-[11px] text-muted">${fmtDate(item.createdAt)}</span>
      </div>
      <p class="text-xs text-stone-700 line-clamp-3 ${blurCls}">${esc(item.body)}</p>
      <div class="flex flex-wrap gap-1 mt-2">${tagsHtml}</div>
    </article>
  `;
}

// --- 3. SPAR TAB (SNAP | RALLY | RAPID-FIRE 5 + WALK MODE + WIT MUSCLES) ---
function pickScenario() {
  if (ui.sparMode === 'snap' && (store.state.cachedScenarios || []).length) {
    ui.scenario = store.state.cachedScenarios.shift();
    store.save({ skipSync: true });
    refillScenarioCache();
    return;
  }
  const pool = BANTER_SCENARIOS[ui.sparMode] || BANTER_SCENARIOS.snap;
  ui.scenario = pool[Math.floor(Math.random() * pool.length)];
}

function renderSpar() {
  if (!ui.scenario) pickScenario();
  const topCrutch = Object.entries(store.state.profile.crutches).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Over-explaining';
  const constraint = CRUTCH_CONSTRAINTS[topCrutch];
  const muscle = WIT_MUSCLES[Math.floor(Date.now() / 60000) % WIT_MUSCLES.length];
  const muscles = store.state.profile.witMuscles;
  const maxM = Math.max(1, ...Object.values(muscles));
  const isRec = ui.recordingFor === 'spar';

  return `
    <div class="space-y-4">
      <!-- 3 DISTINCT DRILLS -->
      <div class="grid grid-cols-3 gap-1 bg-stone-200/70 p-1 rounded-xl">
        ${[
          { id: 'snap', label: 'Snap 1-Shot' },
          { id: 'rally', label: 'Live Rally' },
          { id: 'rapid', label: 'Rapid-Fire 5' }
        ].map((m) => `
          <button onclick="app.setSparMode('${m.id}')" class="py-1.5 rounded-lg text-xs font-semibold press ${ui.sparMode === m.id ? 'bg-surface text-ink shadow-sm' : 'text-muted'}">${m.label}</button>
        `).join('')}
      </div>

      <!-- PERSONA & WALK MODE -->
     