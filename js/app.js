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
      <div class="flex items-center justify-between bg-surface border border-borderWarm rounded-2xl px-3.5 py-2.5">
        <select onchange="app.setPersona(this.value)" class="text-xs font-semibold bg-transparent focus:outline-none">
          ${PARTNER_PERSONAS.map((p) => `<option value="${p.id}" ${ui.personaId === p.id ? 'selected' : ''}>${p.name}</option>`).join('')}
        </select>
        <button onclick="app.toggleWalkMode()" class="text-xs font-semibold px-3 py-1.5 rounded-xl press ${ui.walkActive ? 'bg-emerald-600 text-white' : 'bg-stone-100 text-ink'}">
          ${ui.walkActive ? '🎧 Walk ON' : '🎧 Walk Mode'}
        </button>
      </div>

      ${ui.sparMode === 'rapid' ? renderRapidStage() : `
        <section class="bg-surface border border-borderWarm rounded-2xl p-4 shadow-sm space-y-3">
          <div class="flex items-center justify-between text-[11px]">
            <span class="bg-amber-50 text-amber-900 px-2.5 py-0.5 rounded-full font-medium">${esc(constraint)}</span>
            <button onclick="app.nextScenario()" class="text-muted hover:text-ink font-semibold">Next →</button>
          </div>
          <p class="text-sm font-medium leading-relaxed text-ink">${esc(ui.scenario.setup)}</p>
          <p class="text-[11px] text-muted">Muscle cue: <em>${esc(muscle.cue)}</em></p>

          <!-- LIVE RALLY STREAM CONTAINER (Updated in-place, never flickers) -->
          <div id="sparMessages" class="space-y-2 ${ui.sparHistory.length ? 'pt-2 border-t border-borderWarm' : ''}">
            ${ui.sparHistory.map((m, idx) => `
              <div id="sparMsg_${idx}" class="text-xs p-2.5 rounded-xl ${m.role === 'user' ? 'bg-ink text-white ml-6' : 'bg-stone-100 text-ink mr-6'}">${esc(m.text)}</div>
            `).join('')}
          </div>

          ${ui.sparLoading ? `<div class="text-xs text-amber-700 animate-pulse">✨ Coach is listening...</div>` : ''}
          ${ui.sparAudit ? `
            <div class="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-1.5">
              <div class="flex items-center justify-between">
                <span class="text-xs font-bold text-amber-950">${esc(ui.sparAudit.verdict)} (${ui.sparAudit.score}/10)</span>
                ${ui.sparAudit.score >= 7 ? `<button onclick="app.saveAuditToVault()" class="text-[11px] bg-ink text-white px-2.5 py-1 rounded-lg font-medium press">+ Save Quip</button>` : ''}
              </div>
              <p class="text-xs text-amber-900">${esc(ui.sparAudit.note)}</p>
              ${ui.sparAudit.deliveryNote ? `<p class="text-[11px] text-emerald-800">🎙️ ${esc(ui.sparAudit.deliveryNote)}</p>` : ''}
              ${ui.sparAudit.trim ? `<p class="text-xs text-ink"><strong>Tighter:</strong> "${esc(ui.sparAudit.trim)}"</p>` : ''}
            </div>
          ` : ''}

          <div class="flex gap-2 pt-1">
            <input id="sparInput" type="text" placeholder="Fire back your line..." onkeydown="if(event.key==='Enter')app.submitSparText()"
              class="flex-1 text-sm bg-canvas border border-borderWarm rounded-xl px-3 py-2.5 focus:outline-none focus:border-accent" />
            ${isRec ? `
              <button onclick="app.stopSparVoice()" class="px-3.5 rounded-xl bg-red-600 text-white text-xs font-semibold mic-live press">Done</button>
            ` : `
              <button onclick="app.startSparVoice()" class="px-3 rounded-xl bg-stone-100 text-sm press" title="Voice rep">🎙️</button>
            `}
            <button onclick="app.submitSparText()" class="px-4 rounded-xl bg-ink text-white text-xs font-semibold press">Send</button>
          </div>
        </section>
      `}

      <!-- COMPACT WIT MUSCLE PROFILE -->
      <details class="bg-surface border border-borderWarm rounded-2xl p-4 shadow-sm">
        <summary class="text-xs font-semibold uppercase tracking-wider text-muted cursor-pointer">Wit Muscle Profile</summary>
        <div class="space-y-2 mt-3">
          ${Object.entries(muscles).map(([k, v]) => `
            <div class="flex items-center gap-2 text-xs">
              <span class="w-28 text-stone-700 font-medium">${esc(k)}</span>
              <div class="flex-1 h-2 bg-stone-100 rounded-full overflow-hidden">
                <div class="h-full bg-accent rounded-full" style="width:${Math.round((v / maxM) * 100)}%"></div>
              </div>
              <span class="w-6 text-right text-muted">${v}</span>
            </div>
          `).join('')}
        </div>
      </details>
    </div>
  `;
}

function renderRapidStage() {
  if (!ui.rapidQueue.length) {
    return `
      <section class="bg-surface border border-borderWarm rounded-2xl p-5 text-center space-y-3 shadow-sm">
        <h3 class="font-bold text-base">Rapid-Fire 5</h3>
        <p class="text-xs text-muted">5 prompts back-to-back. 5 seconds each. Trains pure reflex speed.</p>
        <button onclick="app.startRapid()" class="bg-ink text-white text-xs font-semibold px-5 py-2.5 rounded-xl press">Start Blitz</button>
        ${ui.rapidAnswers.length ? `
          <div class="text-left space-y-1.5 pt-3 border-t border-borderWarm">
            ${ui.rapidAnswers.map((a) => `<div class="text-xs"><strong>${esc(a.q)}</strong> → ${esc(a.a || '(passed)')}</div>`).join('')}
          </div>
        ` : ''}
      </section>
    `;
  }
  const cur = ui.rapidQueue[0];
  return `
    <section class="bg-surface border border-borderWarm rounded-2xl p-5 space-y-3 shadow-sm">
      <div class="flex items-center justify-between text-xs font-bold">
        <span class="text-accent">${6 - ui.rapidQueue.length} / 5</span>
        <span id="rapidCountdown" class="text-red-600">${ui.rapidLeft}s</span>
      </div>
      <p class="text-base font-bold">${esc(cur.setup)}</p>
      <div class="flex gap-2">
        <input id="rapidInput" type="text" placeholder="First instinct..." onkeydown="if(event.key==='Enter')app.submitRapid()"
          class="flex-1 text-sm bg-canvas border border-borderWarm rounded-xl px-3 py-2.5 focus:outline-none focus:border-accent" />
        <button onclick="app.submitRapid()" class="bg-ink text-white text-xs font-semibold px-4 rounded-xl press">Next</button>
      </div>
    </section>
  `;
}

// --- EXPOSED APP CONTROLLER ---
window.app = {
  switchTab(t) { ui.tab = t; render(); },
  setCaptureMode(m) { ui.captureMode = m; render(); },
  setBankSub(s) { ui.bankSub = s; ui.activeTag = null; render(); },
  setTag(t) { ui.activeTag = t; render(); },
  setSparMode(m) {
    clearInterval(ui.rapidTimer);
    ui.rapidQueue = [];
    ui.sparMode = m;
    ui.scenario = null;
    ui.sparHistory = [];
    ui.sparAudit = null;
    render();
  },
  setPersona(id) { ui.personaId = id; },

  // --- VOICE & TEXT CAPTURE ---
  async startCaptureVoice() {
    try {
      ui.recordingFor = 'capture';
      ui.activeRecorder = await createAudioRecorder();
      render();
    } catch (err) {
      ui.recordingFor = null;
      showToast('Mic permission denied.');
    }
  },
  async stopCaptureVoice() {
    if (!ui.activeRecorder) return;
    const rec = ui.activeRecorder;
    ui.activeRecorder = null;
    ui.recordingFor = null;
    const result = await rec.stop();
    render();
    if (!result?.blob) return;

    const col = ui.captureMode === 'people' ? 'journal' : ui.captureMode;
    const payload = col === 'journal'
      ? { title: 'Voice Recap', body: '(Transcribing audio...)', aiStatus: 'pending', extractions: [] }
      : col === 'stories'
      ? { title: 'Voice Story', hook: '(Transcribing audio...)', beats: '', punchline: '', trigger: '', toldTo: [], crowd: 'Close Mates', retired: false, aiStatus: 'pending', sr: { interval: 1, ease: 2.5, due: Date.now(), reps: 0 } }
      : { title: 'Voice Note', source: '', hook: '(Transcribing audio...)', takeaways: [], trigger: '', aiStatus: 'pending', sr: { interval: 1, ease: 2.5, due: Date.now(), reps: 0 } };

    const item = await store.addItem(col, payload);
    showToast('Voice saved — transcribing & polishing...');
    polishCapturedItem(col, item.id, '', result.blob, (title) => showToast(`Polished "${title}"`));
  },
  cancelVoice() {
    if (ui.activeRecorder) ui.activeRecorder.cancel();
    ui.activeRecorder = null;
    ui.recordingFor = null;
    render();
    showToast('Recording cancelled.');
  },
  async submitCapture() {
    const input = document.getElementById('captureInput');
    const text = (input?.value || '').trim();
    if (!text) return showToast('Say or type something first.');
    input.value = '';
    sessionStorage.removeItem('flint_capture_draft');

    if (ui.captureMode === 'people') {
      const [name, ...rest] = text.split(/[-—:]/);
      await store.ensurePerson(name.trim(), rest.join(' ').trim());
      showToast('Person updated.');
      return;
    }

    const payload = ui.captureMode === 'journal'
      ? { title: 'Daily Recap', body: text, aiStatus: 'pending', extractions: [] }
      : ui.captureMode === 'stories'
      ? { title: text.slice(0, 36), hook: text, beats: text, punchline: '', trigger: '', toldTo: [], crowd: 'Close Mates', retired: false, aiStatus: 'pending', sr: { interval: 1, ease: 2.5, due: Date.now(), reps: 0 } }
      : { title: text.slice(0, 36), source: '', hook: text, takeaways: [text], trigger: '', aiStatus: 'pending', sr: { interval: 1, ease: 2.5, due: Date.now(), reps: 0 } };

    const item = await store.addItem(ui.captureMode, payload);
    showToast('Saved — polishing in background.');
    polishCapturedItem(ui.captureMode, item.id, text, null, (title) => showToast(`Polished "${title}"`));
  },
  logStaircaseWit() {
    const text = (document.getElementById('captureInput')?.value || '').trim();
    const setup = text || '';
    sessionStorage.removeItem('flint_capture_draft');
    ui.tab = 'spar';
    ui.sparMode = 'snap';
    ui.scenario = { setup: setup || 'Describe the moment you froze on in the box below, or fire your comeback:', models: [] };
    ui.sparHistory = [];
    ui.sparAudit = null;
    render();
    document.getElementById('sparInput')?.focus();
  },
  async retryPolish(col, id) {
    const item = store.getActive(col).find((i) => i.id === id);
    if (!item) return;
    await store.updateItem(col, id, { aiStatus: 'pending' }, { saveRevision: false });
    const raw = item.body || item.beats || item.hook || item.title;
    polishCapturedItem(col, id, raw, null, (title) => showToast(`Polished "${title}"`));
  },
  async applyExtraction(journalId, idx) {
    const j = store.getActive('journal').find((x) => x.id === journalId);
    const ex = j?.extractions?.[idx];
    if (!ex) return;
    if (ex.kind === 'person') {
      await store.ensurePerson(ex.person || 'Friend', ex.text);
      showToast(`Added thread to ${ex.person || 'Person'}.`);
    } else if (ex.kind === 'quip') {
      await store.addItem('vault', { text: ex.text, style: 'Deadpan' });
      showToast('Saved to Quips.');
    } else {
      const st = await store.addItem('stories', {
        title: ex.label, hook: ex.text, beats: ex.text, aiStatus: 'pending',
        toldTo: [], crowd: 'Close Mates', retired: false, sr: { interval: 1, ease: 2.5, due: Date.now(), reps: 0 }
      });
      polishCapturedItem('stories', st.id, ex.text, null, (t) => showToast(`Polished "${t}"`));
      showToast('Promoted to Stories.');
    }
    await store.updateItem('journal', journalId, { extractions: j.extractions.filter((_, i) => i !== idx) }, { saveRevision: false });
  },

  // --- UNIFIED CARD DETAIL, EDIT, COMPRESSION & REVISIONS ---
  openDetail(col, id) {
    const item = store.getActive(col).find((i) => i.id === id);
    if (!item) return;

    const revHtml = (item.revisions || []).length ? `
      <details class="pt-2 border-t border-borderWarm">
        <summary class="text-xs font-semibold text-muted cursor-pointer">Edit History (${item.revisions.length})</summary>
        <div class="space-y-1.5 mt-2">
          ${item.revisions.map((r, idx) => `
            <div class="flex items-center justify-between text-[11px] bg-canvas px-3 py-2 rounded-xl">
              <span>${new Date(r.savedAt).toLocaleString()}</span>
              <button onclick="app.revertCard('${col}','${id}',${idx})" class="text-accent font-semibold">Revert</button>
            </div>
          `).join('')}
        </div>
      </details>
    ` : '';

    if (col === 'stories') {
      openModal(`
        <div class="space-y-3" oninput="app.markDirty()">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold uppercase text-accent">Story Detail</span>
            <button onclick="app.closeModal()" class="text-muted text-sm p-1">✕</button>
          </div>
          <input id="edTitle" value="${esc(item.title)}" class="w-full font-bold text-sm bg-canvas border border-borderWarm rounded-xl px-3 py-2" />
          <input id="edTrigger" value="${esc(item.trigger || '')}" placeholder="Real-world conversational trigger" class="w-full text-xs bg-canvas border border-borderWarm rounded-xl px-3 py-2" />
          <textarea id="edHook" rows="2" placeholder="Hook" class="w-full text-xs bg-canvas border border-borderWarm rounded-xl p-2.5">${esc(item.hook || '')}</textarea>
          <textarea id="edBeats" rows="3" placeholder="Beats / Full story" class="w-full text-xs bg-canvas border border-borderWarm rounded-xl p-2.5">${esc(item.beats || '')}</textarea>
          <div class="grid grid-cols-2 gap-2">
            <select id="edCrowd" class="text-xs bg-canvas border border-borderWarm rounded-xl px-2.5 py-2">
              ${['Close Mates', 'Safe for Work', 'Parents'].map((c) => `<option ${item.crowd === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
            <input id="edToldTo" value="${esc((item.toldTo || []).join(', '))}" placeholder="Told to (comma separated)" class="text-xs bg-canvas border border-borderWarm rounded-xl px-2.5 py-2" />
          </div>
          ${item.compression ? `
            <div class="bg-amber-50/70 border border-amber-200 rounded-xl p-3 text-xs space-y-1">
              <div><strong>Tight (20s):</strong> ${esc(item.compression.tight)}</div>
              <div><strong>1-Liner:</strong> ${esc(item.compression.oneLiner)}</div>
            </div>
          ` : ''}
          <div class="flex gap-2">
            <button onclick="app.saveDetail('stories','${id}')" class="flex-1 bg-ink text-white py-2.5 rounded-xl text-xs font-semibold press">Save Changes</button>
            <button onclick="app.toggleRetire('${id}')" class="px-3 py-2.5 rounded-xl bg-stone-100 text-xs font-semibold press">${item.retired ? 'Unretire' : 'Hall of Fame'}</button>
          </div>
          <div class="flex items-center justify-between pt-1">
            <button onclick="app.runCardDrill('stories','${id}')" class="text-xs font-semibold text-emerald-700 underline">🎙️ Practice Blind Tell</button>
            <button onclick="app.deleteFromDetail('stories','${id}')" class="text-xs font-semibold text-red-600">Delete</button>
          </div>
          ${revHtml}
        </div>
      `, { dirtyGuard: true });
      return;
    }

    if (col === 'pitches') {
      openModal(`
        <div class="space-y-3" oninput="app.markDirty()">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold uppercase text-accent">Note / Learning</span>
            <button onclick="app.closeModal()" class="text-muted text-sm p-1">✕</button>
          </div>
          <input id="edTitle" value="${esc(item.title)}" class="w-full font-bold text-sm bg-canvas border border-borderWarm rounded-xl px-3 py-2" />
          <input id="edSource" value="${esc(item.source || '')}" placeholder="Source (Podcast, Book, Course)" class="w-full text-xs bg-canvas border border-borderWarm rounded-xl px-3 py-2" />
          <textarea id="edHook" rows="2" placeholder="1-Sentence Pub Hook" class="w-full text-xs bg-canvas border border-borderWarm rounded-xl p-2.5">${esc(item.hook || '')}</textarea>
          <textarea id="edTakeaways" rows="4" placeholder="Key takeaways (one per line)" class="w-full text-xs bg-canvas border border-borderWarm rounded-xl p-2.5">${esc((item.takeaways || []).join('\n'))}</textarea>
          <button onclick="app.saveDetail('pitches','${id}')" class="w-full bg-ink text-white py-2.5 rounded-xl text-xs font-semibold press">Save Changes</button>
          <div class="flex items-center justify-between pt-1">
            <button onclick="app.runCardDrill('pitches','${id}')" class="text-xs font-semibold text-emerald-700 underline">🎙️ Feynman Teach-Back</button>
            <button onclick="app.deleteFromDetail('pitches','${id}')" class="text-xs font-semibold text-red-600">Delete</button>
          </div>
          ${revHtml}
        </div>
      `, { dirtyGuard: true });
      return;
    }

    if (col === 'people') {
      const fresh = store.getActive('stories').filter((s) => !s.retired && !(s.toldTo || []).some((n) => n.toLowerCase() === item.name.toLowerCase()));
      openModal(`
        <div class="space-y-3" oninput="app.markDirty()">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold uppercase text-accent">Person</span>
            <button onclick="app.closeModal()" class="text-muted text-sm p-1">✕</button>
          </div>
          <input id="edName" value="${esc(item.name)}" class="w-full font-bold text-sm bg-canvas border border-borderWarm rounded-xl px-3 py-2" />
          <textarea id="edThreads" rows="4" placeholder="Open life threads (one per line)" class="w-full text-xs bg-canvas border border-borderWarm rounded-xl p-2.5">${esc((item.threads || []).join('\n'))}</textarea>
          <div class="text-xs text-muted"><strong>Fresh stories they haven't heard:</strong> ${fresh.slice(0, 4).map((s) => esc(s.title)).join(', ') || 'None yet'}</div>
          <button onclick="app.saveDetail('people','${id}')" class="w-full bg-ink text-white py-2.5 rounded-xl text-xs font-semibold press">Save Changes</button>
          <button onclick="app.deleteFromDetail('people','${id}')" class="text-xs font-semibold text-red-600">Delete</button>
        </div>
      `, { dirtyGuard: true });
      return;
    }

    if (col === 'vault') {
      openModal(`
        <div class="space-y-3" oninput="app.markDirty()">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold uppercase text-accent">Pocket Quip</span>
            <button onclick="app.closeModal()" class="text-muted text-sm p-1">✕</button>
          </div>
          <textarea id="edText" rows="3" class="w-full text-sm bg-canvas border border-borderWarm rounded-xl p-3">${esc(item.text)}</textarea>
          <button onclick="app.saveDetail('vault','${id}')" class="w-full bg-ink text-white py-2.5 rounded-xl text-xs font-semibold press">Save</button>
          <button onclick="app.deleteFromDetail('vault','${id}')" class="text-xs font-semibold text-red-600">Delete</button>
        </div>
      `, { dirtyGuard: true });
      return;
    }

    openModal(`
      <div class="space-y-3" oninput="app.markDirty()">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold uppercase text-accent">Daily Recap · ${fmtDate(item.createdAt)}</span>
          <button onclick="app.closeModal()" class="text-muted text-sm p-1">✕</button>
        </div>
        <input id="edTitle" value="${esc(item.title || '')}" class="w-full font-bold text-sm bg-canvas border border-borderWarm rounded-xl px-3 py-2" />
        <textarea id="edBody" rows="6" class="w-full text-xs bg-canvas border border-borderWarm rounded-xl p-3 leading-relaxed">${esc(item.body || '')}</textarea>
        <button onclick="app.saveDetail('journal','${id}')" class="w-full bg-ink text-white py-2.5 rounded-xl text-xs font-semibold press">Save Changes</button>
        <button onclick="app.deleteFromDetail('journal','${id}')" class="text-xs font-semibold text-red-600">Delete</button>
        ${revHtml}
      </div>
    `, { dirtyGuard: true });
  },
  markDirty() { ui.modalDirty = true; },
  async saveDetail(col, id) {
    const val = (elId) => (document.getElementById(elId)?.value || '').trim();
    let patch = {};
    if (col === 'stories') {
      const toldTo = val('edToldTo').split(',').map((s) => s.trim()).filter(Boolean);
      for (const name of toldTo) await store.ensurePerson(name);
      patch = { title: val('edTitle'), trigger: val('edTrigger'), hook: val('edHook'), beats: val('edBeats'), crowd: val('edCrowd'), toldTo };
    } else if (col === 'pitches') {
      patch = { title: val('edTitle'), source: val('edSource'), hook: val('edHook'), takeaways: val('edTakeaways').split('\n').map((s) => s.trim()).filter(Boolean) };
    } else if (col === 'people') {
      patch = { name: val('edName'), threads: val('edThreads').split('\n').map((s) => s.trim()).filter(Boolean) };
    } else if (col === 'vault') {
      patch = { text: val('edText') };
    } else {
      patch = { title: val('edTitle'), body: val('edBody') };
    }
    await store.updateItem(col, id, patch);
    ui.modalDirty = false;
    closeModal();
    showToast('Saved', { actionLabel: 'Undo', onAction: () => store.undoLast().then(() => showToast('Reverted')) });
  },
  async toggleRetire(id) {
    const st = store.getActive('stories').find((s) => s.id === id);
    if (!st) return;
    await store.updateItem('stories', id, { retired: !st.retired }, { saveRevision: false });
    closeModal();
    showToast(st.retired ? 'Back in active rotation' : 'Moved to Hall of Fame');
  },
  async revertCard(col, id, idx) {
    await store.revertRevision(col, id, idx);
    showToast('Reverted to previous version');
    this.openDetail(col, id);
  },
  async deleteFromDetail(col, id) {
    await store.softDelete(col, id);
    ui.modalDirty = false;
    closeModal();
    showToast('Moved to Trash (30d)', { actionLabel: 'Undo', onAction: () => store.undoLast().then(() => showToast('Restored')) });
  },

  // --- SPAR, STREAMING RALLY, RAPID-FIRE 5 & WALK MODE ---
  nextScenario() {
    ui.scenario = null;
    ui.sparHistory = [];
    ui.sparAudit = null;
    render();
    if (ui.walkActive) this.runWalkStep();
  },
  async startSparVoice() {
    try {
      ui.recordingFor = 'spar';
      ui.activeRecorder = await createAudioRecorder({
        autoStopSilence: ui.walkActive,
        onAutoStop: () => this.stopSparVoice()
      });
      render();
    } catch (_) {
      ui.recordingFor = null;
      showToast('Mic permission denied.');
    }
  },
  async stopSparVoice() {
    if (!ui.activeRecorder) return;
    const rec = ui.activeRecorder;
    ui.activeRecorder = null;
    ui.recordingFor = null;
    const res = await rec.stop();
    render();
    if (res?.blob) await this.runSparTurn('', res.blob);
  },
  async submitSparText() {
    const el = document.getElementById('sparInput');
    const line = (el?.value || '').trim();
    if (!line) return;
    el.value = '';
    await this.runSparTurn(line, null);
  },
  async runSparTurn(line, audioBlob) {
    if (line) ui.sparHistory.push({ role: 'user', text: line });
    ui.sparLoading = true;
    render();

    try {
      const audit = await auditBanterLine(ui.scenario.setup, line, { audioBlob });
      const finalLine = audit.transcript || line;
      if (!line && finalLine) ui.sparHistory.push({ role: 'user', text: finalLine });
      ui.sparAudit = { ...audit, userLine: finalLine };
      ui.sparLoading = false;
      render();

      if (ui.sparMode === 'rally') {
        const persona = PARTNER_PERSONAS.find((p) => p.id === ui.personaId) || PARTNER_PERSONAS[0];
        ui.sparHistory.push({ role: 'partner', text: '...' });
        const idx = ui.sparHistory.length - 1;
        render();
        const targetEl = document.getElementById(`sparMsg_${idx}`);
        await streamPartnerReply(persona, ui.sparHistory.slice(0, idx), (full) => {
          ui.sparHistory[idx].text = full;
          if (targetEl) targetEl.textContent = full; // In-place DOM update, zero flicker
        });
      }

      if (ui.walkActive) {
        await speakText(`${audit.verdict}. ${audit.note}`);
        if (ui.walkActive) setTimeout(() => this.nextScenario(), 1500);
      }
    } catch (err) {
      ui.sparLoading = false;
      render();
      handleAIError(err);
    }
  },
  async saveAuditToVault() {
    if (!ui.sparAudit?.userLine) return;
    await store.addItem('vault', { text: ui.sparAudit.userLine, style: ui.sparAudit.witMuscle || 'Deadpan' });
    showToast('Saved to Bank → Quips!');
  },
  async toggleWalkMode() {
    ui.walkActive = !ui.walkActive;
    if (ui.walkActive) {
      await acquireWakeLock();
      showToast('Walk Mode ON — hands-free');
      this.runWalkStep();
    } else {
      await releaseWakeLock();
      if (ui.activeRecorder) ui.activeRecorder.cancel();
      ui.activeRecorder = null;
      ui.recordingFor = null;
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    }
    render();
  },
  async runWalkStep() {
    if (!ui.scenario) pickScenario();
    await speakText(ui.scenario.setup);
    if (ui.walkActive) this.startSparVoice();
  },
  startRapid() {
    ui.rapidQueue = [...BANTER_SCENARIOS.rapid].sort(() => Math.random() - 0.5).slice(0, 5);
    ui.rapidAnswers = [];
    this.nextRapidTick();
  },
  nextRapidTick() {
    clearInterval(ui.rapidTimer);
    if (!ui.rapidQueue.length) { render(); showToast('Rapid-Fire 5 complete!'); return; }
    ui.rapidLeft = 5;
    render();
    document.getElementById('rapidInput')?.focus();
    ui.rapidTimer = setInterval(() => {
      ui.rapidLeft--;
      const el = document.getElementById('rapidCountdown');
      if (el) el.textContent = `${ui.rapidLeft}s`;
      if (ui.rapidLeft <= 0) this.submitRapid();
    }, 1000);
  },
  submitRapid() {
    const val = (document.getElementById('rapidInput')?.value || '').trim();
    const cur = ui.rapidQueue.shift();
    if (cur) ui.rapidAnswers.push({ q: cur.setup, a: val });
    this.nextRapidTick();
  },

  // --- 3-MIN WARM-UP (5-CARD CAP + BLIND TELL / FEYNMAN) ---
  openWarmup(specific = null) {
    const due = specific ? [specific] : [
      ...store.getActive('stories').filter((s) => !s.retired).map((i) => ({ col: 'stories', item: i })),
      ...store.getActive('pitches').map((i) => ({ col: 'pitches', item: i }))
    ].filter((x) => !x.item.sr || x.item.sr.due <= Date.now()).slice(0, 5);

    if (!due.length) return showToast('All caught up! No cards due.');
    const cur = due[0];
    openModal(`
      <div class="space-y-3">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold uppercase text-accent">${cur.col === 'stories' ? 'Trigger Recall' : 'Feynman Teach-Back'} (${due.length} left)</span>
          <button onclick="app.closeModal()" class="text-muted text-sm p-1">✕</button>
        </div>
        <div class="bg-canvas border border-borderWarm rounded-2xl p-4">
          <p class="text-[11px] text-muted mb-1">${cur.col === 'stories' ? 'Real-World Cue' : 'Explain from memory in 30s'}</p>
          <p class="text-sm font-bold">${esc(cur.item.trigger || cur.item.title)}</p>
        </div>
        <div class="flex gap-2">
          <button id="warmupVoiceBtn" onclick="app.toggleWarmupVoice('${cur.col}','${cur.item.id}')" class="flex-1 bg-emerald-700 text-white py-2.5 rounded-xl text-xs font-semibold press">
            🎙️ ${cur.col === 'stories' ? 'Blind Tell (Audio)' : 'Teach It Back (Audio)'}
          </button>
          <button onclick="document.getElementById('warmupReveal').classList.remove('hidden')" class="px-4 bg-stone-100 text-ink py-2.5 rounded-xl text-xs font-semibold press">Reveal</button>
        </div>
        <div id="warmupAiFeedback" class="hidden bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs space-y-1"></div>
        <div id="warmupReveal" class="hidden bg-canvas border border-borderWarm rounded-2xl p-3.5 text-xs space-y-1.5">
          <p><strong>${esc(cur.item.title)}</strong></p>
          <p>${esc(cur.item.hook || cur.item.beats || '')}</p>
          ${(cur.item.takeaways || []).length ? `<ul class="list-disc pl-4">${cur.item.takeaways.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
        </div>
        <div class="grid grid-cols-3 gap-2 pt-1">
          <button onclick="app.gradeWarmup('${cur.col}','${cur.item.id}',1)" class="py-2.5 rounded-xl bg-red-50 text-red-700 text-xs font-semibold press">Blanked</button>
          <button onclick="app.gradeWarmup('${cur.col}','${cur.item.id}',3)" class="py-2.5 rounded-xl bg-amber-50 text-amber-800 text-xs font-semibold press">Shaky</button>
          <button onclick="app.gradeWarmup('${cur.col}','${cur.item.id}',5)" class="py-2.5 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-semibold press">Nailed It</button>
        </div>
      </div>
    `);
  },
  runCardDrill(col, id) {
    const item = store.getActive(col).find((i) => i.id === id);
    if (item) this.openWarmup({ col, item });
  },
  async toggleWarmupVoice(col, id) {
    const btn = document.getElementById('warmupVoiceBtn');
    const fb = document.getElementById('warmupAiFeedback');
    if (ui.activeRecorder) {
      const rec = ui.activeRecorder;
      ui.activeRecorder = null;
      ui.recordingFor = null;
      btn.textContent = 'Analyzing delivery...';
      const res = await rec.stop();
      if (!res?.blob) return;
      const item = store.getActive(col).find((i) => i.id === id);
      fb.classList.remove('hidden');
      fb.textContent = 'Coaching your delivery...';
      try {
        if (col === 'stories') {
          const ev = await evaluateBlindTell(item, res.blob, res.durationSec);
          fb.innerHTML = `<div><strong>${ev.wpm} WPM</strong> · ${ev.fillers} fillers</div><div>${esc(ev.coachNote)}</div>`;
        } else {
          const ev = await evaluateFeynman(item, res.blob);
          fb.innerHTML = `<div><strong>Nailed:</strong> ${esc((ev.nailed || []).join('; '))}</div><div><strong>Missed:</strong> ${esc((ev.missed || []).join('; '))}</div><div>${esc(ev.coachNote)}</div>`;
        }
        document.getElementById('warmupReveal')?.classList.remove('hidden');
      } catch (err) {
        fb.textContent = 'Error: ' + err.message;
      }
      btn.textContent = '🎙️ Try Again';
      return;
    }
    try {
      ui.recordingFor = 'warmup';
      ui.activeRecorder = await createAudioRecorder();
      btn.textContent = '⏹ Stop & Coach';
      btn.classList.add('bg-red-600');
    } catch (_) {
      showToast('Mic permission denied.');
    }
  },
  async gradeWarmup(col, id, q) {
    await store.recordRecall(col, id, q);
    this.openWarmup();
  },

  // --- HEADING OUT (VENUE + PERSON + AUDIO BRIEFING + DEBRIEF) ---
  openHeadingOut() {
    const people = store.getActive('people');
    const venue = VENUES.find((v) => v.id === ui.headingVenue) || VENUES[0];
    const person = people.find((p) => p.id === ui.headingPersonId);

    const stories = store.getActive('stories')
      .filter((s) => !s.retired && venue.allowedCrowds.includes(s.crowd || 'Close Mates'))
      .filter((s) => !person || !(s.toldTo || []).some((n) => n.toLowerCase() === person.name.toLowerCase()))
      .slice(0, 3);
    const pitch = store.getActive('pitches')[0];
    const quip = store.getActive('vault')[0];

    ui.briefingText = [
      person ? `Seeing ${person.name}. Ask about: ${(person.threads || ['what is new'])[0]}.` : '',
      stories[0] ? `Fresh story ready: ${stories[0].title}. Hook: ${stories[0].hook}.` : '',
      pitch ? `Sharp note: ${pitch.title}. ${pitch.hook}.` : '',
      quip ? `Pocket quip: ${quip.text}.` : ''
    ].filter(Boolean).join(' ');

    store.state.activeOuting = { venueId: venue.id, personId: person?.id || '', storyIds: stories.map((s) => s.id), startedAt: Date.now() };
    store.save({ skipSync: true });

    openModal(`
      <div class="space-y-3">
        <div class="flex items-center justify-between">
          <h3 class="font-bold text-base">Heading Out — Pocket Deck</h3>
          <button onclick="app.closeModal()" class="text-muted text-sm p-1">✕</button>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <select onchange="app.setHeadingFilter('venue', this.value)" class="text-xs bg-canvas border border-borderWarm rounded-xl px-2.5 py-2">
            ${VENUES.map((v) => `<option value="${v.id}" ${v.id === ui.headingVenue ? 'selected' : ''}>${v.label}</option>`).join('')}
          </select>
          <select onchange="app.setHeadingFilter('person', this.value)" class="text-xs bg-canvas border border-borderWarm rounded-xl px-2.5 py-2">
            <option value="">Anyone</option>
            ${people.map((p) => `<option value="${p.id}" ${p.id === ui.headingPersonId ? 'selected' : ''}>Seeing: ${esc(p.name)}</option>`).join('')}
          </select>
        </div>
        <button onclick="app.playBriefing()" class="w-full bg-emerald-700 text-white py-2.5 rounded-xl text-xs font-semibold press">🔊 Play Audio Pre-Game Briefing</button>
        <div class="space-y-2 text-xs">
          ${person && (person.threads || []).length ? `<div class="p-3 bg-emerald-50 border border-emerald-200 rounded-xl"><strong>Ask ${esc(person.name)}:</strong> ${esc(person.threads[0])}</div>` : ''}
          ${stories.map((s) => `<div class="p-3 bg-canvas border border-borderWarm rounded-xl"><strong>Story:</strong> ${esc(s.title)}<div class="text-muted mt-0.5">${esc(s.hook)}</div></div>`).join('')}
          ${pitch ? `<div class="p-3 bg-canvas border border-borderWarm rounded-xl"><strong>Note:</strong> ${esc(pitch.title)}<div class="text-muted mt-0.5">${esc(pitch.hook)}</div></div>` : ''}
          ${quip ? `<div class="p-3 bg-amber-50 border border-amber-200 rounded-xl"><strong>Quip:</strong> "${esc(quip.text)}"</div>` : ''}
        </div>
      </div>
    `);
  },
  setHeadingFilter(kind, val) {
    if (kind === 'venue') ui.headingVenue = val;
    else ui.headingPersonId = val;
    this.openHeadingOut();
  },
  playBriefing() {
    if (!ui.briefingText) return showToast('Add a story or note first.');
    speakText(ui.briefingText);
  },
  openDebrief() {
    const outing = store.state.activeOuting;
    if (!outing) return;
    const person = store.getActive('people').find((p) => p.id === outing.personId);
    const stories = store.getActive('stories').filter((s) => (outing.storyIds || []).includes(s.id));
    openModal(`
      <div class="space-y-3">
        <div class="flex items-center justify-between">
          <h3 class="font-bold text-base">Post-Game Debrief</h3>
          <button onclick="app.closeModal()" class="text-muted text-sm p-1">✕</button>
        </div>
        <p class="text-xs text-muted">Tap any story you told${person ? ` to ${esc(person.name)}` : ''}:</p>
        <div class="space-y-2">
          ${stories.map((s) => `
            <button onclick="app.markDebriefStory('${s.id}', '${esc(person?.name || 'Mates')}')" class="w-full text-left p-3 bg-canvas border border-borderWarm rounded-xl text-xs font-semibold press">✓ Told "${esc(s.title)}"</button>
          `).join('') || `<p class="text-xs text-muted">No stories were prepped.</p>`}
        </div>
        <button onclick="app.finishDebrief()" class="w-full bg-ink text-white py-2.5 rounded-xl text-xs font-semibold press">Done</button>
      </div>
    `);
  },
  async markDebriefStory(storyId, personName) {
    await store.markStoryToldTo(storyId, personName);
    showToast(`Marked told to ${personName}`);
  },
  async finishDebrief() {
    store.state.activeOuting = null;
    await store.save({ skipSync: true });
    closeModal();
  },

  // --- SOS RESCUE DRAWER, SEARCH, WEEKLY DIGEST & SETTINGS ---
  openSOS() {
    openModal(`
      <div class="space-y-3">
        <div class="flex items-center justify-between">
          <h3 class="font-bold text-base">SOS — Situation Rescue</h3>
          <button onclick="app.closeModal()" class="text-muted text-sm p-1">✕</button>
        </div>
        ${RESCUE_DRAWER.map((r) => `
          <details class="bg-canvas border border-borderWarm rounded-2xl p-3.5" open>
            <summary class="text-xs font-bold cursor-pointer">${esc(r.situation)}</summary>
            <ul class="list-disc pl-4 mt-2 space-y-1 text-xs text-stone-700">${r.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
          </details>
        `).join('')}
      </div>
    `);
  },
  openSearch() {
    openModal(`
      <div class="space-y-3">
        <div class="flex items-center justify-between">
          <h3 class="font-bold text-base">Search &amp; Ask My Bank</h3>
          <button onclick="app.closeModal()" class="text-muted text-sm p-1">✕</button>
        </div>
        <div class="flex gap-2">
          <input id="globalSearchInput" type="text" placeholder="Search entries or ask a question..." oninput="app.runInstantSearch()"
            class="flex-1 text-sm bg-canvas border border-borderWarm rounded-xl px-3 py-2 focus:outline-none focus:border-accent" />
          <button onclick="app.runAskAI()" class="bg-ink text-white text-xs font-semibold px-3.5 rounded-xl press">Ask AI</button>
        </div>
        <div id="askAiResult" class="hidden bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs leading-relaxed whitespace-pre-wrap"></div>
        <div id="searchResults" class="space-y-2 max-h-80 overflow-y-auto"></div>
      </div>
    `);
    document.getElementById('globalSearchInput')?.focus();
  },
  runInstantSearch() {
    const q = (document.getElementById('globalSearchInput')?.value || '').trim();
    const box = document.getElementById('searchResults');
    if (!box) return;
    if (!q) { box.innerHTML = ''; return; }
    const hits = store.searchRelevant(q, 15);
    box.innerHTML = hits.map(({ col, item }) => `
      <div onclick="app.openDetail('${col}','${item.id}')" class="p-2.5 bg-canvas border border-borderWarm rounded-xl text-xs cursor-pointer">
        <span class="uppercase text-[10px] font-bold text-accent">${col}</span>
        <div class="font-semibold mt-0.5">${esc(item.title || item.name || item.text)}</div>
      </div>
    `).join('') || `<p class="text-xs text-muted text-center py-4">No instant matches—try "Ask AI".</p>`;
  },
  async runAskAI() {
    const q = (document.getElementById('globalSearchInput')?.value || '').trim();
    const out = document.getElementById('askAiResult');
    if (!q || !out) return;
    out.classList.remove('hidden');
    out.textContent = 'Searching your archive...';
    try { await askMyBank(q, (full) => { out.textContent = full; }); }
    catch (err) { out.textContent = 'Error: ' + err.message; handleAIError(err); }
  },
  async openWeeklyDigest() {
    openModal(`
      <div class="space-y-3">
        <div class="flex items-center justify-between">
          <h3 class="font-bold text-base">Weekly Memory Digest</h3>
          <button onclick="app.closeModal()" class="text-muted text-sm p-1">✕</button>
        </div>
        <div id="digestBody" class="text-xs leading-relaxed whitespace-pre-wrap text-stone-700">Synthesizing your last 7 days...</div>
      </div>
    `);
    try {
      const text = await generateWeeklyDigest();
      const el = document.getElementById('digestBody');
      if (el) el.textContent = text;
    } catch (err) {
      const el = document.getElementById('digestBody');
      if (el) el.textContent = 'Error: ' + err.message;
      handleAIError(err);
    }
  },
  openSettings() {
    const s = store.state.settings;
    const trash = store.getTrash();
    openModal(`
      <div class="space-y-4">
        <div class="flex items-center justify-between">
          <h3 class="font-bold text-base">Settings <span class="text-xs font-normal text-muted">Flint ${APP_VERSION}</span></h3>
          <button onclick="app.closeModal()" class="text-muted text-sm p-1">✕</button>
        </div>

        <div class="space-y-2">
          <label class="text-xs font-semibold block">Gemini API Key</label>
          <div class="flex gap-2">
            <input id="setApiKey" type="password" value="${esc(s.apiKey)}" placeholder="AIza..." class="flex-1 text-xs bg-canvas border border-borderWarm rounded-xl px-3 py-2" />
            <button onclick="app.runDiagnostics()" class="bg-stone-100 text-ink text-xs font-semibold px-3 rounded-xl press">Test</button>
          </div>
          <p id="diagOut" class="text-[11px] text-muted"></p>
        </div>

        <div class="space-y-2 pt-2 border-t border-borderWarm">
          <label class="text-xs font-semibold block">Private GitHub Gist Auto-Sync (Optional)</label>
          <input id="setGistToken" type="password" value="${esc(s.gistToken)}" placeholder="ghp_... (gist scope only)" class="w-full text-xs bg-canvas border border-borderWarm rounded-xl px-3 py-2" />
          <div class="flex gap-2">
            <button onclick="app.triggerSync()" class="flex-1 bg-stone-100 text-xs font-semibold py-2 rounded-xl press">Sync Now</button>
            <button onclick="app.triggerRestore()" class="flex-1 bg-stone-100 text-xs font-semibold py-2 rounded-xl press">Restore Gist</button>
          </div>
          <div class="flex gap-2 pt-1">
            <button onclick="app.downloadBackup()" class="flex-1 bg-canvas border border-borderWarm text-xs font-semibold py-2 rounded-xl press">Download JSON</button>
            <label class="flex-1 bg-canvas border border-borderWarm text-xs font-semibold py-2 rounded-xl text-center cursor-pointer press">
              Import JSON <input type="file" accept=".json" onchange="app.importBackupFile(this.files[0])" class="hidden" />
            </label>
          </div>
          ${s.lastSync ? `<p class="text-[11px] text-muted">Last synced: ${new Date(s.lastSync).toLocaleString()}</p>` : ''}
        </div>

        <div class="space-y-2 pt-2 border-t border-borderWarm">
          <label class="text-xs font-semibold block">Privacy</label>
          <div class="flex items-center justify-between text-xs">
            <span>Blur Journal entries by default</span>
            <input id="setBlur" type="checkbox" ${s.blurJournal ? 'checked' : ''} />
          </div>
          <input id="setPin" type="password" inputmode="numeric" maxlength="4" value="${esc(s.pin)}" placeholder="Optional 4-digit PIN" class="w-full text-xs bg-canvas border border-borderWarm rounded-xl px-3 py-2" />
        </div>

        <button onclick="app.saveSettings()" class="w-full bg-ink text-white py-2.5 rounded-xl text-xs font-semibold press">Save Settings</button>

        <div class="pt-2 border-t border-borderWarm">
          <h4 class="text-xs font-semibold text-muted mb-2">30-Day Trash (${trash.length})</h4>
          <div class="space-y-1.5 max-h-36 overflow-y-auto">
            ${trash.length ? trash.map(({ collection, item }) => `
              <div class="flex items-center justify-between text-xs bg-canvas px-3 py-2 rounded-xl">
                <span class="truncate pr-2">${esc(item.title || item.name || item.text)}</span>
                <button onclick="app.restoreTrash('${collection}', '${item.id}')" class="text-accent font-semibold shrink-0">Restore</button>
              </div>
            `).join('') : `<p class="text-[11px] text-muted">Trash is empty.</p>`}
          </div>
        </div>
      </div>
    `);
  },
  async saveSettings() {
    store.state.settings.apiKey = document.getElementById('setApiKey').value.trim();
    store.state.settings.gistToken = document.getElementById('setGistToken').value.trim();
    store.state.settings.blurJournal = document.getElementById('setBlur').checked;
    store.state.settings.pin = document.getElementById('setPin').value.trim();
    await store.save();
    closeModal();
    showToast('Settings saved.');
  },
  async runDiagnostics() {
    store.state.settings.apiKey = document.getElementById('setApiKey').value.trim();
    const out = document.getElementById('diagOut');
    out.textContent = 'Testing Gemini...';
    const res = await testConnection();
    out.textContent = res.ok ? `✅ Connected (${res.ms}ms · ${res.model})` : `❌ ${res.error}`;
  },
  async triggerSync() {
    store.state.settings.gistToken = document.getElementById('setGistToken').value.trim();
    const res = await store.syncToGist();
    showToast(res.ok ? 'Backed up to private Gist!' : 'Sync error: ' + res.error);
  },
  async triggerRestore() {
    store.state.settings.gistToken = document.getElementById('setGistToken').value.trim();
    const res = await store.restoreFromGist();
    showToast(res.ok ? 'Restored & merged from Gist!' : 'Restore error: ' + res.error);
    if (res.ok) closeModal();
  },
  downloadBackup() {
    const blob = new Blob([JSON.stringify(store.getSanitizedBackup(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `flint-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    showToast('Backup downloaded (API keys stripped).');
  },
  async importBackupFile(file) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      await store.importBackup(data);
      closeModal();
      showToast('Backup imported & merged!');
    } catch (_) {
      showToast('Invalid JSON backup file.');
    }
  },
  async restoreTrash(col, id) {
    await store.restoreItem(col, id);
    showToast('Restored!');
    this.openSettings();
  },
  lockNow() {
    ui.pinUnlocked = false;
    document.getElementById('pinInput').value = '';
    document.getElementById('pinOverlay').classList.remove('hidden');
  },
  unlockPin() {
    if (document.getElementById('pinInput').value.trim() === store.state.settings.pin) {
      ui.pinUnlocked = true;
      document.getElementById('pinError').classList.add('hidden');
      document.getElementById('pinOverlay').classList.add('hidden');
    } else {
      document.getElementById('pinError').classList.remove('hidden');
    }
  },
  applyUpdate() { if (ui.swWaiting) ui.swWaiting.postMessage({ type: 'SKIP_WAITING' }); },
  closeModal
};

// --- BOOTSTRAP ---
async function boot() {
  await store.init();
  store.subscribe(render);

  // Android Back gesture closes active modal
  window.addEventListener('popstate', () => { if (ui.modalOpen) closeModal(true); });

  // Hide bottom nav while typing so mobile keyboard never covers Send/Save
  document.addEventListener('focusin', (e) => {
    if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) document.getElementById('bottomNav')?.classList.add('hidden');
  });
  document.addEventListener('focusout', () => {
    setTimeout(() => {
      if (!['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
        document.getElementById('bottomNav')?.classList.remove('hidden');
      }
    }, 120);
  });

  if (store.state.settings.pin && !ui.pinUnlocked) {
    document.getElementById('pinOverlay').classList.remove('hidden');
  }

  // Handle Android Shortcuts & Share Target
  const params = new URLSearchParams(window.location.search);
  const shared = [params.get('share_title'), params.get('share_text'), params.get('share_url')].filter(Boolean).join(' — ');
  if (shared) {
    ui.tab = 'today';
    ui.captureMode = 'pitches';
    sessionStorage.setItem('flint_capture_draft', shared);
    history.replaceState({}, '', './index.html');
    render();
  } else {
    render();
    const action = params.get('action');
    if (action === 'heading-out') window.app.openHeadingOut();
    else if (action === 'warmup') window.app.openWarmup();
    else if (action === 'capture') document.getElementById('captureInput')?.focus();
  }

  // Re-queue any stranded pending items & process Offline AI Queue
  const resumePending = () => {
    processAIQueue((title) => showToast(`Polished "${title}"`));
    for (const col of ['journal', 'stories', 'pitches']) {
      for (const item of store.getActive(col)) {
        if (item.aiStatus === 'pending') {
          const raw = item.body || item.beats || item.hook;
          if (raw && !raw.startsWith('(Transcribing')) polishCapturedItem(col, item.id, raw);
        }
      }
    }
    refillScenarioCache();
  };
  window.addEventListener('online', resumePending);
  if (navigator.onLine) resumePending();

  // Service Worker + In-App Update Banner
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      if (reg.waiting) { ui.swWaiting = reg.waiting; document.getElementById('updateBanner').classList.remove('hidden'); }
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            ui.swWaiting = nw;
            document.getElementById('updateBanner').classList.remove('hidden');
          }
        });
      });
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload());
  }
}

boot();
