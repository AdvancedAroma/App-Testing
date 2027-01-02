import {
  store, APP_VERSION, localDateKey, localMonthKey, fmtDate, fmtMonthLabel, defaultSR
} from './store.js';
import {
  VENUES, VOICE_STYLES, PARTNER_PERSONAS, CRUTCH_CONSTRAINTS, WIT_MUSCLES,
  RECAP_PROMPTS, SNAP_CATEGORIES, BANTER_SCENARIOS, RESCUE_DRAWER,
  STORY_WORKSHOP_GUIDE
} from './data.js';
import {
  testConnection, startRecording, startHandsFreeTurn, stopSpeaking, speakText,
  enqueueAIJob, processAIQueue, askMyBank, generateWeeklyDigest, generateMonthlySnapshot,
  generateCatchMeUp, auditSnap, stepRally, transcribeQuickAudio, gradeBlitz5,
  auditWarmUp, refillScenarioCache, workshopFindAngles, workshopDraftBeats,
  workshopCoachStory
} from './ai.js';

// --- Inline Stroke Icons (1.8px) ---
const svg = (paths, cls = 'svg-sm') =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

const IC = {
  mic: svg('<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/>'),
  stop: svg('<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>'),
  headphones: svg('<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3Z"/><path d="M3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3Z"/>'),
  spark: svg('<path d="M12 2L14.8 9.2L22 12L14.8 14.8L12 22L9.2 14.8L2 12L9.2 9.2L12 2Z"/>'),
  volume: svg('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>'),
  play: svg('<polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none"/>'),
  check: svg('<polyline points="20 6 9 17 4 12"/>'),
  share: svg('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>'),
  copy: svg('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
  plus: svg('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>'),
  chev: svg('<polyline points="6 9 12 15 18 9"/>', 'svg-sm chev'),
  star: (filled) => svg(`<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"${filled ? ' fill="currentColor"' : ''}/>`),
  x: svg('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'),
  refresh: svg('<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>'),
  alert: svg('<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>')
};

// --- UI State ---
const ui = {
  tab: 'today',
  captureMode: 'journal',
  capturePromptIdx: Math.floor(Math.random() * RECAP_PROMPTS.length),
  captureDraft: sessionStorage.getItem('flint_draft') || '',
  recCtrl: null,
  recTarget: null, // 'capture' | 'spar' | 'warmup' | 'blitz' | 'ws_build' | 'ws_rehearse'
  recSeconds: 0,
  recWarn: false,

  bankTab: 'stories',
  bankSort: 'newest',
  storyFilter: 'active',
  storyComp: {},
  journalMonth: 'all',

  sparMode: 'snap',
  personaId: 'mate',
  snapCategory: 'All',
  currentScenario: null,
  snapLoading: false,
  snapFeedback: null,
  snapIsSecondTake: false,
  hotTakeTurn: 1,
  hotTakePushback: '',
  selfAudioUrl: null,

  rallyScenario: null,
  rallyHistory: [],
  rallyTurn: 1,
  rallyMicroCue: '',
  rallyDebrief: null,
  rallyLoading: false,

  walkMode: false,
  walkState: 'idle',
  walkCtrl: null,

  blitzInput: 'voice',
  blitzPhase: 'idle',
  blitzPrompts: [],
  blitzIndex: 0,
  blitzLeft: 6,
  blitzTimer: null,
  blitzRecords: [],
  blitzResult: null,

  modalOpen: false,
  modalDirty: false,
  modalDiscardPrompt: false,

  outingVenue: 'pub',
  outingPeople: [],
  outingCatchDays: 14,
  outingCatch: null,
  outingCatchLoading: false,
  outingPlaying: false,

  warmCards: [],
  warmIdx: 0,
  warmSilent: false,
  warmFlipped: false,
  warmLoading: false,
  warmAudit: null,

  // Story Workshop (v4.8)
  wsTab: 'guide', // 'guide' | 'build' | 'rehearse'
  wsStoryId: '',
  wsRaw: '',
  wsAngles: [],
  wsSelectedAngleIdx: 0,
  wsDraft: null,
  wsFeedback: null,
  wsLoading: '',

  searchQuery: '',
  searchAI: null,
  searchLoading: false,

  waitingWorker: null,
  pendingRender: false,
  hiddenAt: null,
  lastDigestText: ''
};

const $ = (id) => document.getElementById(id);
const appView = $('appView');
const modalRoot = $('modalRoot');

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

let _sparkGradId = 0;

function sparkLoader(msg) {
  const gid = `flintEmberGrad${++_sparkGradId}`;
  return `
    <div class="spark-loader" role="status" aria-live="polite">
      <span class="spark-ember-wrap" aria-hidden="true">
        <svg class="spark-ember-svg" viewBox="0 0 24 24">
          <defs>
            <linearGradient id="${gid}" x1="65%" y1="10%" x2="35%" y2="90%">
              <stop offset="0%" stop-color="#fef3c7"/>
              <stop offset="45%" stop-color="#fbbf24"/>
              <stop offset="100%" stop-color="#ea580c"/>
            </linearGradient>
          </defs>
          <polygon class="spark-ember-gem" fill="url(#${gid})"
            points="13.3 4.2 15.4 12.6 10.7 19.8 8.6 11.8"/>
        </svg>
      </span>
      <span class="spark-shimmer-text">${esc(msg)}</span>
    </div>`;
}

function sparkHeroVideo(id = '') {
  const idAttr = id ? `id="${id}" ` : '';
  return `
    <div class="spark-video-wrap" aria-hidden="true">
      <video ${idAttr}class="spark-video" src="./flint-spark.mp4"
        poster="./flint-icon-192.png" autoplay muted playsinline preload="auto"></video>
    </div>`;
}

function replaySparkVideo(id = 'pinSparkVideo') {
  const vid = $(id);
  if (!vid) return;
  try {
    vid.currentTime = 0;
    const p = vid.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch (_) {}
}

function haptic(ms = 10) {
  try { navigator.vibrate?.(ms); } catch (_) {}
}

function fmtSecs(s) {
  const m = Math.floor(s / 60);
  const rem = String(s % 60).padStart(2, '0');
  return `${m}:${rem}`;
}

function autoGrow(el) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
}

function setSelfAudio(blob) {
  if (ui.selfAudioUrl) { URL.revokeObjectURL(ui.selfAudioUrl); ui.selfAudioUrl = null; }
  if (blob) ui.selfAudioUrl = URL.createObjectURL(blob);
}

function showToast(msg, actionLabel = '', onAction = null) {
  const el = $('toast');
  $('toastMsg').textContent = msg;
  const btn = $('toastActionBtn');
  if (actionLabel && onAction) {
    btn.textContent = actionLabel;
    btn.classList.remove('hidden');
    btn.onclick = async () => { el.classList.add('hidden'); await onAction(); };
  } else {
    btn.classList.add('hidden');
    btn.onclick = null;
  }
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), actionLabel ? 5000 : 3000);
}

function showUndoToast(msg) {
  showToast(msg, 'Undo', async () => {
    const lbl = await store.undoLast();
    if (lbl) showToast(lbl);
  });
}

function updateHeaderChrome() {
  const dot = $('syncDot');
  if (dot) {
    dot.className = `sync-dot ${store.syncStatus !== 'idle' ? store.syncStatus : (store.state.settings.gistToken ? 'synced' : '')}`;
    dot.title = store.state.settings.gistToken ? `Gist sync: ${store.syncStatus}` : 'Saved locally';
  }
  const lockBtn = $('lockHeaderBtn');
  if (lockBtn) lockBtn.classList.toggle('hidden', !store.state.settings.pin);
  document.querySelectorAll('#bottomNav .tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === ui.tab);
  });
}

function isTypingInApp() {
  const el = document.activeElement;
  return Boolean(el && appView.contains(el) && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA'));
}

// --- Modal System (Back-Gesture Safe + Inline Dirty Guard) ---
function openModal(html, { dirty = false } = {}) {
  ui.modalOpen = true;
  ui.modalDirty = dirty;
  ui.modalDiscardPrompt = false;
  modalRoot.innerHTML = `<div class="modal-sheet" onclick="event.stopPropagation()">${html}</div>`;
  modalRoot.classList.remove('hidden');
  modalRoot.onclick = () => app.closeModal();
  if (!history.state?.flintModal) history.pushState({ flintModal: true }, '');
}

function refreshModalDirtyBar() {
  const bar = $('dirtyGuardBar');
  if (bar) bar.classList.toggle('hidden', !ui.modalDiscardPrompt);
}

function forceCloseModal(fromPop = false) {
  stopSpeaking();
  stopActiveRecording(true);
  ui.outingPlaying = false;
  ui.modalOpen = false;
  ui.modalDirty = false;
  ui.modalDiscardPrompt = false;
  modalRoot.classList.add('hidden');
  modalRoot.innerHTML = '';
  if (!fromPop && history.state?.flintModal) history.back();
}

function showMicErrorModal(info) {
  openModal(`
    <div class="col gap-3">
      <div class="row-between">
        <div class="row gap-2 fw-bold text-base text-danger">${IC.alert}<span>${esc(info.title)}</span></div>
        <button onclick="app.closeModal(true)" class="icon-btn press">${IC.x}</button>
      </div>
      <div class="text-xs text-muted">Browser code: <span class="fw-semi">${esc(info.code)}</span></div>
      <div class="col gap-2">
        ${(info.steps || []).map((s, i) => `<div class="card-soft text-sm"><b>${i + 1}.</b> ${esc(s)}</div>`).join('')}
      </div>
      <div class="text-xs text-muted">Tip: You can also tap the microphone icon on your phone keyboard to dictate directly into the text box.</div>
      <button onclick="app.closeModal(true)" class="btn btn-primary w-full press">Got It</button>
    </div>
  `);
}

function stopActiveRecording(cancel = false) {
  if (!ui.recCtrl) return;
  const ctrl = ui.recCtrl;
  ui.recCtrl = null;
  ui.recTarget = null;
  ui.recSeconds = 0;
  ui.recWarn = false;
  if (cancel) ctrl.cancel();
}

// --- Scenario Pickers ---
function getActiveCrutch() {
  const entries = Object.entries(store.state.profile.crutches || {}).sort((a, b) => b[1] - a[1]);
  const top = entries[0];
  return top && top[1] > 0 ? top[0] : 'Over-explaining';
}

function getWeakestMuscle() {
  const m = store.state.profile.witMuscles || {};
  const sorted = [...WIT_MUSCLES].sort((a, b) => (m[a.id] || 0) - (m[b.id] || 0));
  return sorted[0] || WIT_MUSCLES[0];
}

function buildDropInScenario() {
  const bankPool = [
    ...store.getActive('stories').filter((s) => !s.retired).map((s) => ({
      col: 'stories',
      title: s.title,
      trigger: s.trigger || `Someone brings up a topic related to "${s.title}"`,
      hint: s.compression?.oneLiner || s.hook || ''
    })),
    ...store.getActive('pitches').map((p) => ({
      col: 'pitches',
      title: p.title,
      trigger: p.trigger || `Someone mentions something related to "${p.title}"`,
      hint: p.dropInAngle || p.hook || ''
    }))
  ];
  if (!bankPool.length) {
    const fb = BANTER_SCENARIOS.dropInFallback;
    return fb[Math.floor(Math.random() * fb.length)];
  }
  const pick = bankPool[Math.floor(Math.random() * bankPool.length)];
  return {
    category: 'The Drop-In',
    setup: `Small talk cue: ${pick.trigger}. Bridge naturally in 1–2 sentences into your banked ${pick.col === 'stories' ? 'story' : 'note'}: "${pick.title}".`,
    targetTitle: pick.title,
    targetHint: pick.hint
  };
}

function pickSnapScenario(category = ui.snapCategory) {
  if (category === 'The Drop-In') return buildDropInScenario();
  if (category === 'My Froze Moments') {
    const list = store.getActive('staircase');
    if (!list.length) {
      return {
        category: 'My Froze Moments',
        empty: true,
        setup: 'No saved "I Froze Here" moments yet. Tap "I Froze Here" on Today whenever a real-life moment catches you flat-footed.'
      };
    }
    const pick = list[Math.floor(Math.random() * list.length)];
    return { category: 'My Froze Moments', setup: pick.setup, id: pick.id, bestLine: pick.bestLine };
  }

  const cached = (store.state.cachedScenarios || []).filter((s) => category === 'All' || s.category === category);
  if (cached.length && Math.random() < 0.45) {
    const pick = cached[0];
    store.state.cachedScenarios = (store.state.cachedScenarios || []).filter((s) => s !== pick);
    store.save({ skipSync: true, background: true });
    return pick;
  }

  let pool = BANTER_SCENARIOS.snap.filter((s) => category === 'All' || s.category === category);
  if (category === 'All' && (store.getActive('stories').length || store.getActive('pitches').length) && Math.random() < 0.22) {
    return buildDropInScenario();
  }
  if (!pool.length) pool = BANTER_SCENARIOS.snap;
  const filtered = pool.filter((s) => s.setup !== ui.currentScenario?.setup);
  const src = filtered.length ? filtered : pool;
  return src[Math.floor(Math.random() * src.length)];
}

function pickRallyScenario() {
  const pool = BANTER_SCENARIOS.rally.filter((s) => s.setup !== ui.rallyScenario?.setup);
  const src = pool.length ? pool : BANTER_SCENARIOS.rally;
  return src[Math.floor(Math.random() * src.length)];
}

function getDueWarmUpCards() {
  const now = Date.now();
  const stories = store.getActive('stories').filter((s) => !s.retired && (s.sr?.due || 0) <= now).map((item) => ({ col: 'stories', item }));
  const notes = store.getActive('pitches').filter((p) => (p.sr?.due || 0) <= now).map((item) => ({ col: 'pitches', item }));
  return [...stories, ...notes].sort((a, b) => (a.item.sr?.due || 0) - (b.item.sr?.due || 0)).slice(0, 5);
}

// --- RENDERERS ---

function render() {
  updateHeaderChrome();
  if (ui.tab === 'today') appView.innerHTML = renderToday();
  else if (ui.tab === 'bank') appView.innerHTML = renderBank();
  else appView.innerHTML = renderSpar();

  const ta = $('captureInput');
  if (ta) autoGrow(ta);
}

function renderToday() {
  const due = getDueWarmUpCards();
  const recaps = store.getActive('journal').slice(0, 5);
  const noKey = !store.state.settings.apiKey;
  const showRestore = store.isEmptyBank() && !store.state.dismissedRestoreBanner;
  const momentum = store.getWeeklyMomentum();
  const spark = store.getMemorySpark();
  const isSunday = new Date().getDay() === 0;
  const isRec = ui.recTarget === 'capture';

  const modePills = [
    ['journal', 'Smart'],
    ['stories', 'Story'],
    ['pitches', 'Note'],
    ['people', 'Person']
  ];
  const placeholders = {
    journal: RECAP_PROMPTS[ui.capturePromptIdx % RECAP_PROMPTS.length],
    stories: 'Drop a quick story (rough beats are fine—Flint keeps your voice)...',
    pitches: 'Podcast, book, or article takeaway you want to remember...',
    people: 'Name + context or open thread (e.g., Dave — renovating kitchen)...'
  };

  let pulseHtml = '';
  if (isSunday || !spark) {
    pulseHtml = `
      <div onclick="app.openWeeklyDigest()" class="card card-tap row-between gap-2 press">
        <div class="flex-1">
          <div class="row gap-1 text-sm fw-bold"><span>Weekly Digest</span><span class="text-muted fw-semi text-xs tnum">· ${momentum}/7 days</span></div>
          <div class="text-xs text-muted mt-1">Synthesize your last 7 days of recaps &amp; learnings</div>
        </div>
        <span class="text-xs fw-bold text-accent shrink-0">Open →</span>
      </div>`;
  } else {
    const it = spark.item;
    const snippet = it.compression?.oneLiner || it.hook || it.body || it.beats || '';
    pulseHtml = `
      <div class="card col gap-2">
        <div class="row-between gap-2">
          <div class="row gap-1 section-kicker text-accent">${IC.spark}<span>Memory Spark · ${esc(fmtDate(it.createdAt))}</span></div>
          <button onclick="app.openWeeklyDigest()" class="text-xs fw-semi text-muted press">Weekly Digest (${momentum}/7) →</button>
        </div>
        <div onclick="app.openDetail('${spark.col}','${it.id}')" class="card-tap">
          <div class="fw-bold text-sm">${esc(it.title || 'Recap')}</div>
          <div class="text-prose clamp-2 mt-1">${esc(snippet)}</div>
        </div>
      </div>`;
  }

  return `
    <div class="col gap-3">
      ${noKey ? `
        <div class="card-accent row-between gap-2 text-xs">
          <span><b>Connect Gemini</b> to unlock voice transcription, smart sorting &amp; Spar coaching.</span>
          <button onclick="app.openSettings()" class="btn btn-primary btn-xs shrink-0 press">Add Key</button>
        </div>` : ''}

      ${showRestore ? `
        <div class="card-warn row-between gap-2 text-xs">
          <span><b>New device?</b> Restore your archive via Gist or JSON.</span>
          <div class="row gap-1 shrink-0">
            <button onclick="app.openSettings()" class="btn btn-primary btn-xs press">Restore</button>
            <button onclick="app.dismissRestore()" class="icon-btn press" style="width:28px;height:28px" aria-label="Dismiss">${IC.x}</button>
          </div>
        </div>` : ''}

      <!-- SMART DUMP CAPTURE -->
      <div class="card col gap-2">
        <div class="row-between gap-2">
          <span class="section-kicker">Capture</span>
          <div class="row gap-1">
            ${modePills.map(([id, lbl]) => `
              <button onclick="app.setCaptureMode('${id}')" class="pill ${ui.captureMode === id ? 'active' : ''} press">${lbl}</button>
            `).join('')}
          </div>
        </div>

        <textarea id="captureInput" rows="3"
          placeholder="${esc(placeholders[ui.captureMode])}"
          oninput="app.onCaptureInput(this)"
          class="field-area">${esc(ui.captureDraft)}</textarea>

        ${isRec ? `
          <div class="card-danger row gap-2" style="padding:10px 12px">
            <button onclick="app.toggleCaptureMic()" class="btn btn-danger btn-sm mic-live press">${IC.stop}<span>Stop &amp; Save</span></button>
            <div class="meter-track"><div id="capMeter" class="meter-fill"></div></div>
            <span id="capTimer" class="text-xs fw-bold tnum ${ui.recWarn ? 'text-danger' : ''}">${fmtSecs(ui.recSeconds)}</span>
            <button onclick="app.cancelCaptureMic()" class="icon-btn press" style="width:30px;height:30px" aria-label="Cancel">${IC.x}</button>
          </div>` : `
          <div class="row-between gap-2">
            <div class="row gap-1">
              <button onclick="app.toggleCaptureMic()" class="btn btn-soft btn-sm press">${IC.mic}<span>Voice</span></button>
              <button onclick="app.openFrozePrompt()" class="btn btn-warn-soft btn-sm press">I Froze Here</button>
            </div>
            <button onclick="app.saveCapture()" class="btn btn-primary btn-sm press">Save</button>
          </div>`}
      </div>

      <!-- TWO CORE LAUNCHERS -->
      <div class="grid-2 gap-2">
        <button onclick="app.openWarmUp()" class="card card-tap col gap-1 press" style="text-align:left">
          <span class="text-xs fw-bold text-accent">3-Min Warm-Up</span>
          <span class="fw-bold text-base tnum">${due.length} card${due.length === 1 ? '' : 's'} ready</span>
          <span class="text-xs text-muted">Capped at 5 · Voice or silent</span>
        </button>
        <button onclick="app.openHeadingOut()" class="card card-tap col gap-1 press" style="text-align:left">
          <span class="text-xs fw-bold text-ok">Heading Out</span>
          <span class="fw-bold text-base">Pocket Deck</span>
          <span class="text-xs text-muted">Catch-me-up · Threads · Brief</span>
        </button>
      </div>

      <!-- SINGLE PULSE SLOT -->
      ${pulseHtml}

      <!-- RECENT RECAPS -->
      <div class="col gap-2">
        <div class="row-between">
          <span class="section-kicker">Recent Recaps</span>
          ${recaps.length ? `<button onclick="app.setBankTab('journal');app.switchTab('bank')" class="text-xs fw-semi text-muted press">View all →</button>` : ''}
        </div>
        ${!recaps.length ? `<div class="empty-state">Drop your first voice or text dump above to start your journal.</div>` : recaps.map(renderRecapCard).join('')}
      </div>
    </div>`;
}

function renderRecapCard(j) {
  const blur = store.state.settings.blurJournal ? 'blur-privacy' : '';
  const exts = (j.extractions || []).filter((e) => !e.promoted);
  return `
    <div class="card col gap-2" data-id="${j.id}">
      <div onclick="app.openDetail('journal','${j.id}')" class="card-tap col gap-1">
        <div class="row-between gap-2">
          <span class="fw-bold text-sm truncate">${esc(j.title || 'Daily Recap')}</span>
          <span class="text-xs text-muted shrink-0">${esc(fmtDate(j.createdAt))}</span>
        </div>
        ${j.aiStatus === 'pending' ? `<div class="text-xs text-accent animate-pulse">Polishing &amp; scanning threads...</div>` : ''}
        ${j.aiStatus === 'failed' ? `
          <div class="row-between gap-2 card-warn text-xs" style="padding:7px 10px" onclick="event.stopPropagation()">
            <span>Saved locally — AI polish paused</span>
            <button onclick="app.retryAI('journal','${j.id}')" class="btn btn-primary btn-xs press">${IC.refresh}<span>Retry</span></button>
          </div>` : ''}
        <div class="text-prose clamp-3 ${blur}">${esc(j.body || '')}</div>
      </div>

      ${j.whisper ? `
        <button onclick="app.openDetail('${j.whisper.col}','${j.whisper.id}')" class="source-chip press" style="align-self:flex-start">
          ${IC.spark}<span class="truncate">${esc(j.whisper.text)}</span>
        </button>` : ''}

      ${exts.length ? `
        <div class="row-wrap gap-1 pt-2 sep">
          ${exts.map((e) => {
            const origIdx = j.extractions.indexOf(e);
            const lbl = e.type === 'story' ? '+ Story' : e.type === 'pitch' ? '+ Note' : '+ Quip';
            return `<button onclick="app.promoteExtraction('${j.id}',${origIdx})" class="btn btn-ok-soft btn-xs press">${lbl}: ${esc((e.title || e.text || '').slice(0, 26))}</button>`;
          }).join('')}
        </div>` : ''}

      ${(j.tags || []).length ? `<div class="row-wrap gap-1">${j.tags.map((t) => `<span class="tag">#${esc(t)}</span>`).join('')}</div>` : ''}
    </div>`;
}

function renderBank() {
  const tabs = [
    ['stories', 'Stories'],
    ['pitches', 'Notes'],
    ['people', 'People'],
    ['journal', 'Journal'],
    ['vault', 'Quips']
  ];
  const sortList = (items) => {
    const copy = [...items];
    if (ui.bankSort === 'oldest') return copy.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    if (ui.bankSort === 'due') return copy.sort((a, b) => (a.sr?.due || 9e15) - (b.sr?.due || 9e15));
    return copy.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  };

  let controlsHtml = '';
  let listHtml = '';

  if (ui.bankTab === 'stories') {
    const all = store.getActive('stories');
    const filtered = sortList(all.filter((s) => (ui.storyFilter === 'retired' ? s.retired : !s.retired)));
    controlsHtml = `
      <div class="col gap-2">
        <div class="row-between gap-2">
          <div class="row gap-1">
            <button onclick="app.setStoryFilter('active')" class="pill ${ui.storyFilter === 'active' ? 'active' : ''} press">Active (${all.filter((s) => !s.retired).length})</button>
            <button onclick="app.setStoryFilter('retired')" class="pill ${ui.storyFilter === 'retired' ? 'active' : ''} press">Hall of Fame (${all.filter((s) => s.retired).length})</button>
          </div>
          <select onchange="app.setBankSort(this.value)" class="field-select" style="width:auto">
            <option value="newest" ${ui.bankSort === 'newest' ? 'selected' : ''}>Newest</option>
            <option value="oldest" ${ui.bankSort === 'oldest' ? 'selected' : ''}>Oldest</option>
            <option value="due" ${ui.bankSort === 'due' ? 'selected' : ''}>Due</option>
          </select>
        </div>
        <div class="grid-2 gap-2">
          <button onclick="app.openWorkshop('guide')" class="btn btn-soft btn-sm press">${IC.spark}<span>Story Workshop</span></button>
          <button onclick="app.openAddModal('stories')" class="btn btn-primary btn-sm press">${IC.plus}<span>Add Story</span></button>
        </div>
      </div>`;
    listHtml = !filtered.length
      ? `<div class="empty-state">${ui.storyFilter === 'retired' ? 'No retired Hall of Fame stories yet.' : 'No stories saved yet. Open Story Workshop to build one from a real moment.'}</div>`
      : filtered.map((s) => {
          const mode = ui.storyComp[s.id] || 'tight';
          const text = mode === 'oneLiner'
            ? (s.compression?.oneLiner || s.punchline || s.hook || s.beats)
            : mode === 'full'
              ? (s.compression?.full || s.beats || s.hook)
              : (s.compression?.tight || s.hook || s.beats);
          const isDue = (s.sr?.due || 0) <= Date.now();
          return `
            <div class="card col gap-2" data-id="${s.id}">
              <div onclick="app.openDetail('stories','${s.id}')" class="card-tap">
                <div class="row-between gap-2">
                  <span class="fw-bold text-sm truncate">${esc(s.title)}</span>
                  <span class="text-xs text-muted shrink-0">${esc(fmtDate(s.createdAt))}</span>
                </div>
                ${s.aiStatus === 'pending' ? `<div class="text-xs text-accent animate-pulse mt-1">Polishing story beats...</div>` : ''}
                ${s.aiStatus === 'failed' ? `<button onclick="event.stopPropagation();app.retryAI('stories','${s.id}')" class="btn btn-warn-soft btn-xs mt-1 press">${IC.refresh}<span>Retry AI</span></button>` : ''}
                <div class="text-prose mt-1 ${mode === 'full' ? '' : 'clamp-3'}">${esc(text || '')}</div>
              </div>
              <div class="row-between gap-2 pt-2 sep">
                <div class="row gap-1">
                  ${[['full', 'Full'], ['tight', '20s'], ['oneLiner', '1-Liner']].map(([m, l]) => `
                    <button onclick="app.setStoryComp('${s.id}','${m}')" class="pill ${mode === m ? 'active' : ''} press" style="min-height:26px;font-size:11px;padding:0 9px">${l}</button>
                  `).join('')}
                </div>
                <div class="row gap-1">
                  ${isDue && !s.retired ? `<span class="badge">Due</span>` : ''}
                  <button onclick="app.openWorkshop('rehearse','${s.id}')" class="btn btn-soft btn-xs press" title="Rehearse in Workshop">${IC.spark}</button>
                  <button onclick="app.copyStoryLine('${s.id}')" class="btn btn-soft btn-xs press">${IC.copy}</button>
                </div>
              </div>
            </div>`;
        }).join('');
  } else if (ui.bankTab === 'pitches') {
    const items = sortList(store.getActive('pitches'));
    controlsHtml = `
      <div class="row-between gap-2">
        <select onchange="app.setBankSort(this.value)" class="field-select" style="width:auto">
          <option value="newest" ${ui.bankSort === 'newest' ? 'selected' : ''}>Newest</option>
          <option value="oldest" ${ui.bankSort === 'oldest' ? 'selected' : ''}>Oldest</option>
          <option value="due" ${ui.bankSort === 'due' ? 'selected' : ''}>Due</option>
        </select>
        <button onclick="app.openAddModal('pitches')" class="btn btn-primary btn-sm press">${IC.plus}<span>Add Note</span></button>
      </div>`;
    listHtml = !items.length
      ? `<div class="empty-state">Save podcast, book, or article takeaways here so you actually remember them.</div>`
      : items.map((p) => `
          <div onclick="app.openDetail('pitches','${p.id}')" class="card card-tap col gap-1 press" data-id="${p.id}">
            <div class="row-between gap-2">
              <span class="fw-bold text-sm truncate">${esc(p.title)}</span>
              <span class="text-xs text-muted shrink-0">${esc(fmtDate(p.createdAt))}</span>
            </div>
            ${p.source ? `<div class="text-xs text-accent fw-semi">${esc(p.source)}</div>` : ''}
            ${p.aiStatus === 'pending' ? `<div class="text-xs text-accent animate-pulse">Structuring takeaways...</div>` : ''}
            ${p.aiStatus === 'failed' ? `<button onclick="event.stopPropagation();app.retryAI('pitches','${p.id}')" class="btn btn-warn-soft btn-xs mt-1 press">${IC.refresh}<span>Retry AI</span></button>` : ''}
            <div class="text-prose clamp-2">${esc(p.hook || (p.takeaways || [])[0] || '')}</div>
            ${p.dropInAngle ? `<div class="text-xs text-muted mt-1"><b>Drop-in:</b> ${esc(p.dropInAngle)}</div>` : ''}
            ${(p.tags || []).length ? `<div class="row-wrap gap-1 mt-1">${p.tags.map((t) => `<span class="tag">#${esc(t)}</span>`).join('')}</div>` : ''}
          </div>`).join('');
  } else if (ui.bankTab === 'people') {
    const items = sortList(store.getActive('people'));
    controlsHtml = `
      <div class="row-between gap-2">
        <span class="text-xs text-muted">${items.length} ${items.length === 1 ? 'person' : 'people'}</span>
        <button onclick="app.openAddModal('people')" class="btn btn-primary btn-sm press">${IC.plus}<span>Add Person</span></button>
      </div>`;
    listHtml = !items.length
      ? `<div class="empty-state">Mention someone in a recap or tap Add Person to track open threads.</div>`
      : items.map((p) => {
          const openThreads = (p.threads || []).filter((t) => !t.resolved);
          return `
            <div class="card col gap-2" data-id="${p.id}">
              <div onclick="app.openDetail('people','${p.id}')" class="card-tap row-between gap-2">
                <div>
                  <div class="fw-bold text-sm">${esc(p.name)}</div>
                  ${p.context ? `<div class="text-xs text-muted">${esc(p.context)}</div>` : ''}
                </div>
                <span class="tag tnum">${openThreads.length} open</span>
              </div>
              ${openThreads.slice(0, 2).map((t) => `
                <div class="thread-row">
                  <button onclick="app.toggleThread('${p.id}','${t.id}')" class="thread-check press" aria-label="Resolve thread"></button>
                  <div class="flex-1 text-sm">${esc(t.text)} <span class="text-xs text-muted">· ${esc(t.date)}</span></div>
                </div>`).join('')}
            </div>`;
        }).join('');
  } else if (ui.bankTab === 'journal') {
    const months = store.getJournalMonths();
    if (ui.journalMonth !== 'all' && !months.includes(ui.journalMonth)) ui.journalMonth = 'all';
    const all = sortList(store.getActive('journal'));
    const items = ui.journalMonth === 'all' ? all : all.filter((j) => localMonthKey(j.createdAt) === ui.journalMonth);
    const snapMonth = ui.journalMonth !== 'all' ? ui.journalMonth : (months[0] || localMonthKey());
    controlsHtml = `
      <div class="col gap-2">
        <div class="scroll-x">
          <button onclick="app.setJournalMonth('all')" class="pill ${ui.journalMonth === 'all' ? 'active' : ''} press">All (${all.length})</button>
          ${months.map((m) => `
            <button onclick="app.setJournalMonth('${m}')" class="pill ${ui.journalMonth === m ? 'active' : ''} press">${esc(fmtMonthLabel(m))}</button>
          `).join('')}
        </div>
        <div class="row-between gap-2">
          <button onclick="app.openMonthlySnapshot('${snapMonth}')" class="btn btn-soft btn-sm press">${IC.spark}<span>${esc(fmtMonthLabel(snapMonth))} Snapshot</span></button>
          <button onclick="app.setCaptureMode('journal');app.switchTab('today')" class="btn btn-primary btn-sm press">${IC.plus}<span>New Recap</span></button>
        </div>
      </div>`;
    listHtml = !items.length
      ? `<div class="empty-state">No journal recaps in this timeframe yet.</div>`
      : items.map(renderRecapCard).join('');
  } else if (ui.bankTab === 'vault') {
    const items = sortList(store.getActive('vault'));
    controlsHtml = `
      <div class="row-between gap-2">
        <span class="text-xs text-muted">Star a quip to pin it to SOS</span>
        <button onclick="app.openAddModal('vault')" class="btn btn-primary btn-sm press">${IC.plus}<span>Add Quip</span></button>
      </div>`;
    listHtml = !items.length
      ? `<div class="empty-state">Save sharp comebacks from Spar or tap Add Quip to log one you heard.</div>`
      : items.map((v) => `
          <div class="card col gap-2" data-id="${v.id}">
            <div onclick="app.openDetail('vault','${v.id}')" class="card-tap text-prose fw-semi">"${esc(v.text)}"</div>
            <div class="row-between gap-2">
              <div class="row gap-1">
                <span class="tag">${esc(v.style || 'Deadpan')}</span>
                <span class="text-xs text-muted">${esc(fmtDate(v.createdAt))}</span>
              </div>
              <div class="row gap-1">
                <button onclick="app.togglePinSOS('${v.id}')" class="btn btn-xs ${v.pinnedSOS ? 'btn-warn-soft' : 'btn-soft'} press" title="Pin to SOS">
                  ${IC.star(v.pinnedSOS)}<span>SOS</span>
                </button>
                <button onclick="app.copyQuip('${v.id}')" class="btn btn-soft btn-xs press">${IC.copy}</button>
              </div>
            </div>
          </div>`).join('');
  }

  return `
    <div class="col gap-3">
      <div class="seg">
        ${tabs.map(([id, lbl]) => `
          <button onclick="app.setBankTab('${id}')" class="seg-btn ${ui.bankTab === id ? 'active' : ''}">${lbl}</button>
        `).join('')}
      </div>
      ${controlsHtml}
      <div class="col gap-2">${listHtml}</div>
    </div>`;
}

function renderSpar() {
  if (!ui.currentScenario) ui.currentScenario = pickSnapScenario(ui.snapCategory);
  if (!ui.rallyScenario) ui.rallyScenario = pickRallyScenario();

  const persona = PARTNER_PERSONAS.find((p) => p.id === ui.personaId) || PARTNER_PERSONAS[0];
  const crutch = getActiveCrutch();
  const muscle = getWeakestMuscle();
  const isRecSpar = ui.recTarget === 'spar';

  let bodyHtml = '';

  if (ui.sparMode === 'snap') {
    const sc = ui.currentScenario;
    const fb = ui.snapFeedback;
    const vibeCls = fb?.verdict === 'good' ? 'vibe-good' : fb?.verdict === 'mid' ? 'vibe-mid' : 'vibe-retry';

    bodyHtml = `
      <div class="scroll-x">
        ${SNAP_CATEGORIES.map((c) => `
          <button onclick="app.setSnapCategory('${c}')" class="pill ${ui.snapCategory === c ? 'active' : ''} press">${esc(c)}</button>
        `).join('')}
      </div>

      ${ui.walkMode ? `
        <div class="card-accent col gap-2">
          <div class="row-between">
            <div class="row gap-1 fw-bold text-sm">${IC.headphones}<span>Walk Mode · ${esc(ui.walkState.toUpperCase())}</span></div>
            <button onclick="app.toggleWalkMode()" class="btn btn-danger btn-xs press">Stop</button>
          </div>
          <div class="text-xs">Bluetooth-safe hands-free loop. Wait for the soft chime before speaking.</div>
          <button onclick="app.walkManualTalk()" class="btn btn-primary w-full press">${IC.mic}<span>Tap to Talk Now (Fallback)</span></button>
        </div>` : ''}

      <div class="card col gap-2">
        <div class="row-between gap-2">
          <span class="badge">${esc(sc.category || 'Snap')} · ${esc(CRUTCH_CONSTRAINTS[crutch] || 'Keep it crisp.')}</span>
          <button onclick="app.nextScenario()" class="text-xs fw-bold text-muted press">Next →</button>
        </div>
        <div class="text-base fw-semi">${esc(sc.setup)}</div>
        ${sc.targetHint ? `<div class="text-xs text-muted">Bank cue: "${esc(sc.targetHint)}"</div>` : ''}
        <div class="text-xs text-muted"><i>Muscle cue (${esc(muscle.id)}): ${esc(muscle.cue)}</i></div>

        ${sc.empty ? '' : isRecSpar ? `
          <div class="card-danger row gap-2" style="padding:10px 12px">
            <button onclick="app.toggleSparMic()" class="btn btn-danger btn-sm mic-live press">${IC.stop}<span>Send Voice</span></button>
            <div class="meter-track"><div id="sparMeter" class="meter-fill"></div></div>
            <span id="sparTimer" class="text-xs fw-bold tnum">${fmtSecs(ui.recSeconds)}</span>
          </div>` : `
          <div class="row gap-1 mt-1">
            <input id="snapInput" type="text" placeholder="${ui.snapIsSecondTake ? 'Deliver your tighter 2nd take...' : 'Fire back your line...'}"
              onkeydown="if(event.key==='Enter')app.sendSnap()" class="field flex-1" />
            <button onclick="app.toggleSparMic()" class="btn btn-soft press" aria-label="Record voice">${IC.mic}</button>
            <button onclick="app.sendSnap()" class="btn btn-primary press" ${ui.snapLoading ? 'disabled' : ''}>${ui.snapLoading ? '...' : 'Send'}</button>
          </div>`}
      </div>

      ${ui.snapLoading ? `<div class="card">${sparkLoader('Reading the room...')}</div>` : ''}

      ${fb && !ui.snapLoading ? `
        <div class="vibe-card ${vibeCls} col gap-2">
          <div class="row-between gap-2">
            <span class="badge">${esc(fb.structureTag || 'Wit Rep')}</span>
            <div class="row gap-1">
              ${ui.selfAudioUrl ? `<button onclick="app.playSelfAudio()" class="btn btn-soft btn-xs press">${IC.play}<span>Hear Yourself</span></button>` : ''}
              <button onclick="app.saveQuipQuick('snap')" class="btn btn-soft btn-xs press">${IC.plus}<span>Save Quip</span></button>
            </div>
          </div>
          ${fb.transcript ? `<div class="text-xs text-muted">You: "${esc(fb.transcript)}"</div>` : ''}
          <div class="vibe-grid">
            <div class="vibe-axis"><div class="vibe-axis-lbl">Natural</div><div class="vibe-axis-val">${esc(fb.naturalness || 'Solid')}</div></div>
            <div class="vibe-axis"><div class="vibe-axis-lbl">Economy</div><div class="vibe-axis-val">${esc(fb.economy || 'Balanced')}</div></div>
            <div class="vibe-axis"><div class="vibe-axis-lbl">Vibe</div><div class="vibe-axis-val">${esc(fb.calibration || 'Spot On')}</div></div>
          </div>
          <div class="text-sm">${esc(fb.coachNote || '')}</div>
          ${fb.deliveryNote ? `<div class="text-xs text-accent"><b>Voice pacing:</b> ${esc(fb.deliveryNote)}</div>` : ''}
          ${fb.tighterVersion ? `<div class="card-soft text-sm"><b>Tighter cut:</b> "${esc(fb.tighterVersion)}"</div>` : ''}

          ${ui.hotTakePushback && ui.hotTakeTurn === 1 ? `
            <div class="card-accent col gap-2 mt-1">
              <div class="text-xs fw-bold">${esc(persona.name)} pushes back:</div>
              <div class="text-sm fw-semi">"${esc(ui.hotTakePushback)}"</div>
              <div class="row gap-1">
                <input id="hotTake2Input" type="text" placeholder="Double down deadpan..." onkeydown="if(event.key==='Enter')app.sendHotTakeTurn2()" class="field flex-1" />
                <button onclick="app.sendHotTakeTurn2()" class="btn btn-primary btn-sm press">Reply</button>
              </div>
            </div>` : `
            <div class="row gap-2 mt-1">
              ${fb.verdict !== 'good' ? `<button onclick="app.startSecondTake()" class="btn btn-warn-soft btn-sm flex-1 press">${IC.refresh}<span>Run It Back (2nd Take)</span></button>` : ''}
              <button onclick="app.nextScenario()" class="btn btn-primary btn-sm flex-1 press">Next Rep →</button>
            </div>`}
        </div>` : ''}`;
  } else if (ui.sparMode === 'rally') {
    const sc = ui.rallyScenario;
    const done = Boolean(ui.rallyDebrief);
    bodyHtml = `
      <div class="card col gap-2">
        <div class="row-between">
          <span class="badge tnum">Live Rally · Turn ${Math.min(ui.rallyTurn, 3)} of 3</span>
          <button onclick="app.newRally()" class="text-xs fw-bold text-muted press">New Rally →</button>
        </div>
        <div class="text-sm fw-semi">${esc(sc.setup)}</div>
        <div class="col gap-2 mt-1">
          ${ui.rallyHistory.map((m) => `<div class="msg ${m.role === 'user' ? 'msg-user' : 'msg-partner'}">${esc(m.text)}</div>`).join('')}
        </div>
        ${ui.rallyMicroCue && !done ? `<div class="text-xs text-accent fw-semi">${IC.spark} ${esc(ui.rallyMicroCue)}</div>` : ''}

        ${!done ? (isRecSpar ? `
          <div class="card-danger row gap-2" style="padding:10px 12px">
            <button onclick="app.toggleSparMic()" class="btn btn-danger btn-sm mic-live press">${IC.stop}<span>Send Voice</span></button>
            <div class="meter-track"><div id="sparMeter" class="meter-fill"></div></div>
            <span id="sparTimer" class="text-xs fw-bold tnum">${fmtSecs(ui.recSeconds)}</span>
          </div>` : `
          <div class="row gap-1 mt-1">
            <input id="rallyInput" type="text" placeholder="${ui.rallyTurn === 3 ? 'Land a callback or clean exit...' : 'Keep the volley moving...'}"
              onkeydown="if(event.key==='Enter')app.sendRally()" class="field flex-1" />
            <button onclick="app.toggleSparMic()" class="btn btn-soft press" aria-label="Voice">${IC.mic}</button>
            <button onclick="app.sendRally()" class="btn btn-primary press" ${ui.rallyLoading ? 'disabled' : ''}>${ui.rallyLoading ? '...' : 'Send'}</button>
          </div>`) : ''}
      </div>

      ${done ? `
        <div class="vibe-card vibe-good col gap-2">
          <div class="row-between">
            <span class="fw-bold text-sm">3-Turn Rally Debrief</span>
            <button onclick="app.saveQuipQuick('rally')" class="btn btn-soft btn-xs press">${IC.plus}<span>Save Best Line</span></button>
          </div>
          <div class="card-soft text-sm"><b>Sharpest line:</b> "${esc(ui.rallyDebrief.bestLine || '')}"</div>
          <div class="text-sm">${esc(ui.rallyDebrief.callbackNote || '')}</div>
          <button onclick="app.newRally()" class="btn btn-primary btn-sm w-full press">Start Next Rally →</button>
        </div>` : ''}`;
  } else {
    const maxT = ui.blitzInput === 'voice' ? 6 : 10;
    bodyHtml = `
      <div class="card col gap-3">
        <div class="row-between">
          <span class="fw-bold text-sm">Blitz 5 · Reflex Speed</span>
          <div class="row gap-1">
            <button onclick="app.setBlitzInput('voice')" class="pill ${ui.blitzInput === 'voice' ? 'active' : ''} press">Voice · 6s</button>
            <button onclick="app.setBlitzInput('type')" class="pill ${ui.blitzInput === 'type' ? 'active' : ''} press">Type · 10s</button>
          </div>
        </div>

        ${ui.blitzPhase === 'idle' ? `
          <div class="text-prose">5 rapid prompts back-to-back. Trust your first instinct—Gemini grades all 5 in one shot at the end and picks your Highlight Reel line.</div>
          <button onclick="app.startBlitz()" class="btn btn-primary w-full press">Start Blitz 5</button>` : ''}

        ${ui.blitzPhase === 'running' ? `
          <div class="col gap-2">
            <div class="row-between text-xs fw-bold">
              <span class="tnum">Prompt ${ui.blitzIndex + 1} of 5</span>
              <span id="blitzClock" class="text-accent tnum" style="font-size:16px">${ui.blitzLeft}s</span>
            </div>
            <div class="progress-track"><div id="blitzBar" class="progress-fill" style="width:${Math.round((ui.blitzLeft / maxT) * 100)}%"></div></div>
            <div class="text-base fw-bold mt-1">${esc(ui.blitzPrompts[ui.blitzIndex]?.setup || '')}</div>
            ${ui.blitzInput === 'voice' ? `
              <div class="card-danger row gap-2" style="padding:10px 12px">
                <span class="text-xs fw-bold">Listening...</span>
                <div class="meter-track"><div id="blitzMeter" class="meter-fill"></div></div>
              </div>
              <div class="row gap-2">
                <button onclick="app.blitzSubmit()" class="btn btn-primary flex-1 press">Done → Next</button>
                <button onclick="app.blitzSkip()" class="btn btn-soft press">Skip</button>
              </div>` : `
              <div class="row gap-1">
                <input id="blitzInput" type="text" autofocus placeholder="First instinct..." onkeydown="if(event.key==='Enter')app.blitzSubmit()" class="field flex-1" />
                <button onclick="app.blitzSubmit()" class="btn btn-primary press">Next</button>
              </div>`}
          </div>` : ''}

        ${ui.blitzPhase === 'grading' ? sparkLoader('Transcribing & building your Blitz Highlight Reel...') : ''}

        ${ui.blitzPhase === 'done' && ui.blitzResult ? `
          <div class="vibe-card vibe-good col gap-2">
            <div class="row-between">
              <span class="badge">${IC.spark}<span>Best Instinct</span></span>
              <button onclick="app.saveQuipQuick('blitz')" class="btn btn-soft btn-xs press">${IC.plus}<span>Save Quip</span></button>
            </div>
            <div class="fw-bold text-base">"${esc(ui.blitzResult.bestLine || '')}"</div>
            <div class="text-sm">${esc(ui.blitzResult.bestWhy || '')}</div>
            <div class="card-soft text-xs"><b>Pattern spotted:</b> ${esc(ui.blitzResult.habitCallout || '')}</div>
            ${ui.blitzResult.quickUpgrade ? `<div class="text-xs text-muted"><b>Model upgrade:</b> ${esc(ui.blitzResult.quickUpgrade)}</div>` : ''}
            <button onclick="app.resetBlitz()" class="btn btn-primary btn-sm w-full mt-1 press">Run Another Blitz</button>
          </div>` : ''}
      </div>`;
  }

  const muscles = store.state.profile.witMuscles || {};
  const maxM = Math.max(5, ...Object.values(muscles));

  return `
    <div class="col gap-3">
      <div class="seg">
        <button onclick="app.setSparMode('snap')" class="seg-btn ${ui.sparMode === 'snap' ? 'active' : ''}">Snap 1-Shot</button>
        <button onclick="app.setSparMode('rally')" class="seg-btn ${ui.sparMode === 'rally' ? 'active' : ''}">Live Rally</button>
        <button onclick="app.setSparMode('blitz')" class="seg-btn ${ui.sparMode === 'blitz' ? 'active' : ''}">Blitz 5</button>
      </div>

      ${ui.sparMode !== 'blitz' ? `
        <div class="card row-between gap-2" style="padding:10px 14px">
          <select onchange="app.setPersona(this.value)" class="field-select flex-1" style="border:none;background:transparent;padding:4px 0;font-weight:600">
            ${PARTNER_PERSONAS.map((p) => `<option value="${p.id}" ${p.id === ui.personaId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
          </select>
          ${ui.sparMode === 'snap' ? `
            <button onclick="app.toggleWalkMode()" class="btn btn-sm ${ui.walkMode ? 'btn-accent' : 'btn-soft'} press">
              ${IC.headphones}<span>${ui.walkMode ? 'Walking' : 'Walk Mode'}</span>
            </button>` : ''}
        </div>` : ''}

      ${bodyHtml}

      <details class="card acc">
        <summary class="section-kicker"><span>Wit Muscle Profile</span>${IC.chev}</summary>
        <div class="col gap-2 mt-3">
          ${WIT_MUSCLES.map((m) => {
            const val = muscles[m.id] || 0;
            const pct = Math.min(100, Math.round((val / maxM) * 100));
            return `
              <div class="muscle-row">
                <span class="muscle-name">${esc(m.id)}</span>
                <div class="progress-track flex-1"><div class="progress-fill" style="width:${pct}%"></div></div>
                <span class="text-xs text-muted tnum" style="width:22px;text-align:right">${val}</span>
              </div>`;
          }).join('')}
        </div>
      </details>
    </div>`;
}

// --- STORY WORKSHOP MODAL (v4.8) ---
function renderWorkshopModal() {
  const recaps = store.getActive('journal').slice(0, 12);
  const stories = store.getActive('stories');
  const activeStory = stories.find((s) => s.id === ui.wsStoryId) || null;
  const isRecBuild = ui.recTarget === 'ws_build';
  const isRecRehearse = ui.recTarget === 'ws_rehearse';

  let body = '';

  if (ui.wsLoading) {
    body = sparkLoader(ui.wsLoading);
  } else if (ui.wsTab === 'guide') {
    body = `
      <div class="col gap-3">
        <div class="text-xs text-muted">4 rules that fix 90% of flat conversational stories:</div>
        ${STORY_WORKSHOP_GUIDE.map((g, i) => `
          <div class="card-soft col gap-2">
            <div class="fw-bold text-sm">${i + 1}. ${esc(g.title)}</div>
            <div class="text-xs text-muted">${esc(g.rule)}</div>
            <div class="compare-box compare-flat"><b>Flat:</b> ${esc(g.flat)}</div>
            <div class="compare-box compare-sharp"><b>Magnetic:</b> ${esc(g.sharp)}</div>
            <div class="text-xs text-accent"><b>Quick check:</b> ${esc(g.check)}</div>
          </div>`).join('')}
        <button onclick="app.setWorkshopTab('build')" class="btn btn-primary w-full press">Build a Story Now →</button>
      </div>`;
  } else if (ui.wsTab === 'build') {
    const d = ui.wsDraft;
    body = `
      <div class="col gap-3">
        ${recaps.length ? `
          <div>
            <label class="field-label">Pull from a Recent Recap (Optional)</label>
            <select onchange="app.wsPullRecap(this.value)" class="field-select">
              <option value="">Choose a recap to turn into a story...</option>
              ${recaps.map((j) => `<option value="${j.id}">${esc(fmtDate(j.createdAt))} — ${esc((j.title || 'Recap').slice(0, 38))}</option>`).join('')}
            </select>
          </div>` : ''}

        <div>
          <label class="field-label">1. The Raw Moment</label>
          <textarea id="wsRawInput" rows="3" placeholder="Dump what happened in 2–3 messy sentences, or tap Voice..."
            oninput="app.wsOnRawInput(this.value)" class="field-area">${esc(ui.wsRaw)}</textarea>
        </div>

        ${isRecBuild ? `
          <div class="card-danger row gap-2" style="padding:10px 12px">
            <button onclick="app.wsToggleBuildMic()" class="btn btn-danger btn-sm mic-live press">${IC.stop}<span>Find Angles</span></button>
            <div class="meter-track"><div id="wsMeter" class="meter-fill"></div></div>
            <span id="wsTimer" class="text-xs fw-bold tnum">${fmtSecs(ui.recSeconds)}</span>
          </div>` : `
          <div class="row gap-2">
            <button onclick="app.wsToggleBuildMic()" class="btn btn-soft btn-sm press">${IC.mic}<span>Voice Seed</span></button>
            <button onclick="app.wsFindAngles()" class="btn btn-primary btn-sm flex-1 press">${IC.spark}<span>Find 3 Story Angles</span></button>
          </div>`}

        ${ui.wsAngles.length ? `
          <div class="col gap-2 sep">
            <span class="section-kicker">2. Pick Your Angle</span>
            ${ui.wsAngles.map((a, idx) => `
              <button onclick="app.wsSelectAngle(${idx})" class="angle-card ${ui.wsSelectedAngleIdx === idx ? 'active' : ''} col gap-1 press">
                <div class="fw-bold text-sm">${esc(a.label)}</div>
                <div class="text-xs text-muted">${esc(a.premise)}</div>
                <div class="text-xs fw-semi mt-1">"${esc(a.openingHook)}"</div>
              </button>`).join('')}
            <button onclick="app.wsDraftBeats()" class="btn btn-primary w-full press">Build 4-Beat Outline →</button>
          </div>` : ''}

        ${d ? `
          <div class="col gap-2 sep">
            <span class="section-kicker">3. 4-Beat Story Outline</span>
            <div><label class="field-label">Title</label><input id="wsTitle" type="text" value="${esc(d.title || '')}" class="field field-sm" /></div>
            <div><label class="field-label">Hook (First 5 Seconds)</label><input id="wsHook" type="text" value="${esc(d.hook || '')}" class="field field-sm" /></div>
            <div><label class="field-label">Tension / Escalation</label><textarea id="wsTension" rows="3" class="field-area">${esc(d.tension || '')}</textarea></div>
            <div><label class="field-label">One Specific Detail / Quote</label><input id="wsDetail" type="text" value="${esc(d.detail || '')}" class="field field-sm" /></div>
            <div><label class="field-label">The Button (Stop Here)</label><input id="wsButton" type="text" value="${esc(d.button || '')}" class="field field-sm" /></div>
            <div class="grid-2 gap-2">
              <div><label class="field-label">Real-World Cue</label><input id="wsTrigger" type="text" value="${esc(d.trigger || '')}" class="field field-sm" /></div>
              <div><label class="field-label">Crowd</label>
                <select id="wsCrowd" class="field-select">
                  ${['Close Mates', 'Safe for Work', 'Parents'].map((c) => `<option ${d.crowd === c ? 'selected' : ''}>${c}</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="grid-2 gap-2 mt-1">
              <button onclick="app.wsSaveDraft(false)" class="btn btn-primary btn-sm press">Save to Stories</button>
              <button onclick="app.wsSaveDraft(true)" class="btn btn-soft btn-sm press">Save &amp; Rehearse →</button>
            </div>
          </div>` : ''}
      </div>`;
  } else {
    // Rehearse & Coach Tab
    const fb = ui.wsFeedback;
    const currentTitle = activeStory?.title || ui.wsDraft?.title || 'Draft Story';
    const currentSummary = activeStory
      ? (activeStory.compression?.tight || activeStory.beats || activeStory.hook || '')
      : ui.wsDraft
        ? [ui.wsDraft.hook, ui.wsDraft.tension, ui.wsDraft.button].filter(Boolean).join(' ')
        : '';

    body = `
      <div class="col gap-3">
        ${stories.length ? `
          <div>
            <label class="field-label">Story to Rehearse</label>
            <select onchange="app.wsPickStory(this.value)" class="field-select">
              <option value="">${ui.wsDraft ? `Current Workshop Draft: ${esc(ui.wsDraft.title)}` : 'Freestyle telling (no saved story selected)'}</option>
              ${stories.map((s) => `<option value="${s.id}" ${s.id === ui.wsStoryId ? 'selected' : ''}>${esc(s.title)}</option>`).join('')}
            </select>
          </div>` : ''}

        ${currentSummary ? `
          <details class="acc card-soft">
            <summary class="text-xs fw-semi text-muted"><span>Peek at Notes (${esc(currentTitle)})</span>${IC.chev}</summary>
            <div class="text-xs text-muted mt-2 pre-wrap">${esc(currentSummary)}</div>
          </details>` : ''}

        ${fb ? `
          <div class="vibe-card vibe-good col gap-2">
            <div class="row-between gap-2">
              <span class="badge">${esc(fb.pacingVerdict || 'Story Coach')}</span>
              ${ui.selfAudioUrl ? `<button onclick="app.playSelfAudio()" class="btn btn-soft btn-xs press">${IC.play}<span>Hear Yourself</span></button>` : ''}
            </div>
            ${fb.transcript ? `<div class="text-xs text-muted"><i>"${esc(fb.transcript.slice(0, 180))}${fb.transcript.length > 180 ? '...' : ''}"</i></div>` : ''}
            <div class="text-sm"><b>Hook Check:</b> ${esc(fb.hookCheck || '')}</div>
            ${(fb.cutList || []).length ? `
              <div class="text-sm"><b>Cut List:</b>
                <ul style="margin:4px 0 0;padding-left:18px" class="text-xs col gap-1">${fb.cutList.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
              </div>` : ''}
            <div class="text-sm"><b>Vividness Upgrade:</b> ${esc(fb.vividnessUpgrade || '')}</div>
            <div class="text-sm"><b>Button Check:</b> ${esc(fb.buttonCheck || '')}</div>
            ${fb.deliveryNote ? `<div class="text-xs text-accent"><b>Voice pacing:</b> ${esc(fb.deliveryNote)}</div>` : ''}
            ${fb.polished?.beats ? `
              <div class="card-soft col gap-1 mt-1">
                <span class="section-kicker text-accent">Tightened Cut</span>
                ${fb.polished.hook ? `<div class="text-xs fw-bold">"${esc(fb.polished.hook)}"</div>` : ''}
                <div class="text-xs text-muted">${esc(fb.polished.beats)}</div>
                ${fb.polished.punchline ? `<div class="text-xs fw-semi">Button: "${esc(fb.polished.punchline)}"</div>` : ''}
              </div>` : ''}
            <div class="grid-2 gap-2 mt-1">
              <button onclick="app.wsSavePolished()" class="btn btn-primary btn-sm press">Save Polished Cut</button>
              <button onclick="app.wsResetFeedback()" class="btn btn-soft btn-sm press">Rehearse Again</button>
            </div>
          </div>` : isRecRehearse ? `
          <div class="card-danger col gap-2" style="padding:12px">
            <div class="row-between text-xs fw-bold">
              <span>Tell it out loud (aim for 30–60s)</span>
              <span id="wsRehTimer" class="tnum">${fmtSecs(ui.recSeconds)}</span>
            </div>
            <div class="meter-track"><div id="wsRehMeter" class="meter-fill"></div></div>
            <button onclick="app.wsToggleRehearseMic()" class="btn btn-danger btn-sm mic-live w-full press">${IC.stop}<span>Stop &amp; Coach Me</span></button>
          </div>` : `
          <div class="col gap-2">
            <button onclick="app.wsToggleRehearseMic()" class="btn btn-primary w-full press">${IC.mic}<span>Tell It Out Loud (30–60s)</span></button>
            <div class="text-xs text-muted text-center">or paste/type your telling below:</div>
            <textarea id="wsRehearseText" rows="4" placeholder="Write how you would actually tell this at dinner..." class="field-area"></textarea>
            <button onclick="app.wsCoachText()" class="btn btn-soft w-full press">${IC.spark}<span>Get Story Feedback</span></button>
          </div>`}
      </div>`;
  }

  openModal(`
    <div class="col gap-3">
      <div class="row-between">
        <div class="row gap-1 fw-bold text-base">${IC.spark}<span>Story Workshop</span></div>
        <button onclick="app.closeModal(true)" class="icon-btn press" style="width:32px;height:32px">${IC.x}</button>
      </div>
      <div class="seg">
        <button onclick="app.setWorkshopTab('guide')" class="seg-btn ${ui.wsTab === 'guide' ? 'active' : ''}">Field Guide</button>
        <button onclick="app.setWorkshopTab('build')" class="seg-btn ${ui.wsTab === 'build' ? 'active' : ''}">Build</button>
        <button onclick="app.setWorkshopTab('rehearse')" class="seg-btn ${ui.wsTab === 'rehearse' ? 'active' : ''}">Rehearse</button>
      </div>
      ${body}
    </div>
  `);
}

// --- OTHER MODAL BUILDERS ---

function renderDetailModal(col, id) {
  const item = store.getActive(col).find((x) => x.id === id);
  if (!item) return;
  const dateVal = localDateKey(item.createdAt);
  const tagsVal = (item.tags || []).join(', ');
  const others = col === 'people' ? store.getActive('people').filter((p) => p.id !== id) : [];
  const openThreads = col === 'people' ? (item.threads || []).filter((t) => !t.resolved) : [];
  const doneThreads = col === 'people' ? (item.threads || []).filter((t) => t.resolved) : [];

  openModal(`
    <div class="col gap-3">
      <div class="row-between gap-2">
        <span class="section-kicker">${esc(col === 'pitches' ? 'Note' : col === 'vault' ? 'Quip' : col.slice(0, -1))}</span>
        <div class="row gap-1">
          ${col === 'stories' ? `<button onclick="app.openWorkshop('rehearse','${id}')" class="btn btn-soft btn-xs press">${IC.spark}<span>Workshop</span></button>` : ''}
          <button onclick="app.shareItem('${col}','${id}')" class="icon-btn press" aria-label="Share">${IC.share}</button>
          <button onclick="app.closeModal()" class="icon-btn press" aria-label="Close">${IC.x}</button>
        </div>
      </div>

      <div id="dirtyGuardBar" class="dirty-bar hidden">
        <span>Discard unsaved edits?</span>
        <div class="row gap-1">
          <button onclick="app.cancelDiscard()" class="btn btn-soft btn-xs press">Keep</button>
          <button onclick="app.confirmDiscard()" class="btn btn-danger btn-xs press">Discard</button>
        </div>
      </div>

      ${item.whisper ? `
        <button onclick="app.openDetail('${item.whisper.col}','${item.whisper.id}')" class="source-chip press">
          ${IC.spark}<span>${esc(item.whisper.text)}</span>
        </button>` : ''}

      <div class="col gap-2" oninput="app.markModalDirty()">
        ${col === 'vault' ? `
          <div><label class="field-label">Quip Line</label><textarea id="edText" rows="3" class="field-area">${esc(item.text || '')}</textarea></div>
          <div><label class="field-label">Style</label><input id="edStyle" type="text" value="${esc(item.style || 'Deadpan')}" class="field" /></div>
        ` : col === 'people' ? `
          <div><label class="field-label">Name</label><input id="edName" type="text" value="${esc(item.name || '')}" class="field" /></div>
          <div><label class="field-label">Context</label><input id="edContext" type="text" value="${esc(item.context || '')}" placeholder="Coworker, friend from..." class="field" /></div>
        ` : `
          <div><label class="field-label">Title</label><input id="edTitle" type="text" value="${esc(item.title || '')}" class="field" /></div>
        `}

        ${col === 'journal' ? `
          <div><label class="field-label">Recap</label><textarea id="edBody" rows="5" class="field-area">${esc(item.body || '')}</textarea></div>
        ` : ''}

        ${col === 'stories' ? `
          <div><label class="field-label">Opening Hook</label><input id="edHook" type="text" value="${esc(item.hook || '')}" class="field" /></div>
          <div><label class="field-label">Story Beats</label><textarea id="edBeats" rows="4" class="field-area">${esc(item.beats || '')}</textarea></div>
          <div><label class="field-label">Punchline / Button</label><input id="edPunch" type="text" value="${esc(item.punchline || '')}" class="field" /></div>
          <div class="grid-2 gap-2">
            <div><label class="field-label">Real-World Cue</label><input id="edTrigger" type="text" value="${esc(item.trigger || '')}" class="field field-sm" /></div>
            <div><label class="field-label">Crowd</label>
              <select id="edCrowd" class="field-select">
                ${['Close Mates', 'Safe for Work', 'Parents'].map((c) => `<option ${item.crowd === c ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
            </div>
          </div>
          <div><label class="field-label">1-Liner Version</label><input id="edOneLiner" type="text" value="${esc(item.compression?.oneLiner || '')}" class="field field-sm" /></div>
        ` : ''}

        ${col === 'pitches' ? `
          <div><label class="field-label">Source (Book / Podcast)</label><input id="edSource" type="text" value="${esc(item.source || '')}" class="field field-sm" /></div>
          <div><label class="field-label">Hook</label><input id="edHook" type="text" value="${esc(item.hook || '')}" class="field" /></div>
          <div><label class="field-label">How to Drop It In</label><input id="edDropIn" type="text" value="${esc(item.dropInAngle || '')}" class="field field-sm" /></div>
          <div><label class="field-label">Takeaways (one per line)</label><textarea id="edTakeaways" rows="4" class="field-area">${esc((item.takeaways || []).join('\n'))}</textarea></div>
          <div><label class="field-label">Real-World Cue</label><input id="edTrigger" type="text" value="${esc(item.trigger || '')}" class="field field-sm" /></div>
        ` : ''}

        <div class="grid-2 gap-2">
          <div><label class="field-label">Date</label><input id="edDate" type="date" value="${dateVal}" class="field field-sm" /></div>
          <div><label class="field-label">Tags (comma separated)</label><input id="edTags" type="text" value="${esc(tagsVal)}" placeholder="coffee, weekend" class="field field-sm" /></div>
        </div>
      </div>

      ${col === 'people' ? `
        <div class="col gap-2 sep">
          <span class="section-kicker">Open Threads (${openThreads.length})</span>
          <div class="row gap-1">
            <input id="newThreadInput" type="text" placeholder="Add new thread to ask next time..." onkeydown="if(event.key==='Enter')app.addThreadFromDetail('${id}')" class="field field-sm flex-1" />
            <button onclick="app.addThreadFromDetail('${id}')" class="btn btn-primary btn-sm press">Add</button>
          </div>
          ${openThreads.map((t) => `
            <div class="thread-row">
              <button onclick="app.toggleThread('${id}','${t.id}',true)" class="thread-check press"></button>
              <div class="flex-1 text-sm">${esc(t.text)} <span class="text-xs text-muted">· ${esc(t.date)}</span></div>
            </div>`).join('')}
          ${doneThreads.length ? `
            <details class="acc mt-1">
              <summary class="text-xs fw-semi text-muted"><span>Past History (${doneThreads.length})</span>${IC.chev}</summary>
              <div class="col gap-1 mt-2">
                ${doneThreads.map((t) => `
                  <div class="thread-row" style="opacity:.7">
                    <button onclick="app.toggleThread('${id}','${t.id}',true)" class="thread-check done press">${IC.check}</button>
                    <div class="flex-1 text-xs" style="text-decoration:line-through">${esc(t.text)} · ${esc(t.date)}</div>
                  </div>`).join('')}
              </div>
            </details>` : ''}
          ${others.length ? `
            <div class="row gap-1 mt-2">
              <select id="mergeTargetSel" class="field-select flex-1">
                <option value="">Merge duplicate into...</option>
                ${others.map((o) => `<option value="${o.id}">${esc(o.name)}</option>`).join('')}
              </select>
              <button onclick="app.mergePerson('${id}')" class="btn btn-soft btn-sm press">Merge</button>
            </div>` : ''}
        </div>` : ''}

      ${item.rawTranscript ? `
        <details class="acc card-soft">
          <summary class="text-xs fw-semi text-muted"><span>Raw Voice Transcript</span>${IC.chev}</summary>
          <div class="text-xs text-muted pre-wrap mt-2">${esc(item.rawTranscript)}</div>
        </details>` : ''}

      ${(item.revisions || []).length ? `
        <details class="acc">
          <summary class="text-xs fw-semi text-muted"><span>Revision History (${item.revisions.length})</span>${IC.chev}</summary>
          <div class="col gap-1 mt-2">
            ${item.revisions.map((r, i) => `
              <div class="row-between card-soft text-xs">
                <span>Saved ${esc(fmtDate(r.savedAt))}</span>
                <button onclick="app.revertRev('${col}','${id}',${i})" class="text-accent fw-bold press">Restore</button>
              </div>`).join('')}
          </div>
        </details>` : ''}

      <div class="row-between gap-2 pt-2 sep">
        <div class="row gap-1">
          <button onclick="app.deleteItem('${col}','${id}')" class="btn btn-danger-soft btn-sm press">Delete</button>
          ${col === 'stories' ? `<button onclick="app.toggleRetire('${id}')" class="btn btn-soft btn-sm press">${item.retired ? 'Unretire' : 'Hall of Fame'}</button>` : ''}
        </div>
        <button onclick="app.saveDetail('${col}','${id}')" class="btn btn-primary btn-sm press">Save Changes</button>
      </div>
    </div>
  `);
}

function renderWarmUpModal() {
  if (!ui.warmCards.length) {
    openModal(`
      <div class="col gap-3 text-center" style="align-items:center">
        ${sparkHeroVideo('warmUpSparkVideo')}
        <div class="fw-bold text-base">Warm-Up Complete</div>
        <div class="text-prose">All caught up for today. New cards enter your Warm-Up queue 24 hours after capture.</div>
        <button onclick="app.closeModal(true)" class="btn btn-primary w-full press">Done</button>
      </div>
    `);
    replaySparkVideo('warmUpSparkVideo');
    return;
  }
  const cur = ui.warmCards[ui.warmIdx];
  const it = cur.item;
  const total = ui.warmCards.length;
  const pct = Math.round(((ui.warmIdx + 1) / total) * 100);
  const isRec = ui.recTarget === 'warmup';

  openModal(`
    <div class="col gap-3">
      <div class="row-between">
        <span class="badge tnum">Card ${ui.warmIdx + 1} of ${total} · ${cur.col === 'stories' ? 'Blind Tell' : 'Feynman + Pub Test'}</span>
        <div class="row gap-1">
          <button onclick="app.toggleWarmSilent()" class="pill ${ui.warmSilent ? 'active' : ''} press">${ui.warmSilent ? 'Silent' : 'Voice / Type'}</button>
          <button onclick="app.closeModal(true)" class="icon-btn press" style="width:32px;height:32px">${IC.x}</button>
        </div>
      </div>
      <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>

      <div class="card-soft col gap-1">
        <div class="text-xs text-muted">${cur.col === 'stories' ? 'Tell this story from memory:' : 'Explain this in 20 seconds like you are at a pub:'}</div>
        <div class="fw-bold text-base">${esc(it.title)}</div>
        ${it.trigger ? `<div class="text-xs text-accent">Cue: ${esc(it.trigger)}</div>` : ''}
      </div>

      ${ui.warmLoading ? sparkLoader('Checking recall & Pub Test...') : ui.warmSilent ? (
        !ui.warmFlipped ? `
          <div class="text-sm text-muted text-center">Rehearse the hook and key beats silently in your head, then flip to check yourself.</div>
          <button onclick="app.warmUpFlip()" class="btn btn-primary w-full press">Reveal Card</button>
        ` : `
          <div class="card col gap-2">
            ${it.hook ? `<div class="text-sm"><b>Hook:</b> ${esc(it.hook)}</div>` : ''}
            ${cur.col === 'stories' ? `<div class="text-prose">${esc(it.compression?.tight || it.beats || '')}</div>` : `
              ${it.dropInAngle ? `<div class="text-xs text-accent"><b>Drop-in:</b> ${esc(it.dropInAngle)}</div>` : ''}
              <ul style="margin:0;padding-left:18px" class="text-sm col gap-1">${(it.takeaways || []).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`}
          </div>
          <div class="grid-3 gap-1">
            <button onclick="app.warmUpRate(1)" class="btn btn-danger-soft btn-sm press">Blanked</button>
            <button onclick="app.warmUpRate(3)" class="btn btn-warn-soft btn-sm press">Shaky</button>
            <button onclick="app.warmUpRate(5)" class="btn btn-ok-soft btn-sm press">Nailed It</button>
          </div>`
      ) : (
        ui.warmAudit ? `
          <div class="vibe-card vibe-good col gap-2">
            <div class="row-between">
              <span class="fw-bold text-sm">Recall + Pub Test</span>
              ${ui.selfAudioUrl ? `<button onclick="app.playSelfAudio()" class="btn btn-soft btn-xs press">${IC.play}<span>Hear Yourself</span></button>` : ''}
            </div>
            ${(ui.warmAudit.nailed || []).length ? `<div class="text-xs text-ok"><b>Nailed:</b> ${esc(ui.warmAudit.nailed.join(' · '))}</div>` : ''}
            ${(ui.warmAudit.missed || []).length ? `<div class="text-xs text-warn"><b>Missed:</b> ${esc(ui.warmAudit.missed.join(' · '))}</div>` : ''}
            <div class="card-soft text-sm"><b>Pub Test:</b> ${esc(ui.warmAudit.pubTest || '')}</div>
          </div>
          <div class="grid-3 gap-1">
            <button onclick="app.warmUpRate(1)" class="btn btn-danger-soft btn-sm press">Again (1d)</button>
            <button onclick="app.warmUpRate(3)" class="btn btn-warn-soft btn-sm press">Good</button>
            <button onclick="app.warmUpRate(5)" class="btn btn-ok-soft btn-sm press">Locked In</button>
          </div>` : isRec ? `
          <div class="card-danger row gap-2" style="padding:10px 12px">
            <button onclick="app.warmUpToggleMic()" class="btn btn-danger btn-sm mic-live press">${IC.stop}<span>Grade Voice</span></button>
            <div class="meter-track"><div id="warmMeter" class="meter-fill"></div></div>
            <span id="warmTimer" class="text-xs fw-bold tnum">${fmtSecs(ui.recSeconds)}</span>
          </div>` : `
          <div class="col gap-2">
            <button onclick="app.warmUpToggleMic()" class="btn btn-primary w-full press">${IC.mic}<span>Speak From Memory</span></button>
            <div class="row gap-1">
              <input id="warmTextInput" type="text" placeholder="Or type quick recall..." onkeydown="if(event.key==='Enter')app.warmUpSubmitText()" class="field field-sm flex-1" />
              <button onclick="app.warmUpSubmitText()" class="btn btn-soft btn-sm press">Check</button>
            </div>
          </div>`
      )}
    </div>
  `);
}

function renderHeadingOutModal() {
  const venue = VENUES.find((v) => v.id === ui.outingVenue) || VENUES[0];
  const people = store.getActive('people');
  const selectedPeople = people.filter((p) => ui.outingPeople.includes(p.id));
  const stories = store.getActive('stories')
    .filter((s) => !s.retired && venue.allowedCrowds.includes(s.crowd || 'Close Mates'))
    .slice(0, 3);
  const notes = store.getActive('pitches').slice(0, 2);

  openModal(`
    <div class="col gap-3">
      <div class="row-between">
        <span class="fw-bold text-base">Heading Out · Pocket Deck</span>
        <button onclick="app.closeModal(true)" class="icon-btn press" style="width:32px;height:32px">${IC.x}</button>
      </div>

      <div class="scroll-x">
        ${VENUES.map((v) => `<button onclick="app.setVenue('${v.id}')" class="pill ${v.id === ui.outingVenue ? 'active' : ''} press">${esc(v.label)}</button>`).join('')}
      </div>

      ${people.length ? `
        <div class="col gap-1">
          <span class="section-kicker">Who are you seeing?</span>
          <div class="row-wrap gap-1">
            ${people.map((p) => `
              <button onclick="app.toggleOutingPerson('${p.id}')" class="pill ${ui.outingPeople.includes(p.id) ? 'active' : ''} press">${esc(p.name)}</button>
            `).join('')}
          </div>
        </div>` : ''}

      ${selectedPeople.length ? `
        <div class="card-soft col gap-2">
          <span class="section-kicker">Open Threads for the Table</span>
          ${selectedPeople.map((p) => {
            const open = (p.threads || []).filter((t) => !t.resolved);
            return `<div><b class="text-sm">${esc(p.name)}:</b> <span class="text-sm text-muted">${esc(open.map((t) => t.text).join(' · ') || 'No open threads')}</span></div>`;
          }).join('')}
        </div>` : ''}

      <!-- CATCH-ME-UP -->
      <div class="card-soft col gap-2">
        <div class="row-between gap-2">
          <span class="section-kicker">"What have you been up to?"</span>
          <div class="row gap-1">
            <button onclick="app.runCatchMeUp(14)" class="btn btn-xs ${ui.outingCatchDays === 14 && ui.outingCatch ? 'btn-primary' : 'btn-soft'} press">14d</button>
            <button onclick="app.runCatchMeUp(30)" class="btn btn-xs ${ui.outingCatchDays === 30 && ui.outingCatch ? 'btn-primary' : 'btn-soft'} press">30d</button>
          </div>
        </div>
        ${ui.outingCatchLoading ? `<div class="text-xs text-accent animate-pulse">Building 3 quick bullets...</div>`
          : ui.outingCatch ? `<ul style="margin:0;padding-left:18px" class="text-sm col gap-1">${ui.outingCatch.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`
          : `<div class="text-xs text-muted">Tap 14d or 30d for 3 casual bullets from your recent recaps.</div>`}
      </div>

      <!-- POCKET STORIES -->
      <div class="col gap-2">
        <div class="row-between">
          <span class="section-kicker">Stories for ${esc(venue.label)}</span>
          ${stories.length ? `<button onclick="app.rehearseTopStory('${stories[0].id}')" class="text-xs fw-bold text-accent press">Rehearse Top (20s) →</button>` : ''}
        </div>
        ${!stories.length ? `<div class="text-xs text-muted">No stories matching this crowd yet.</div>` : stories.map((s) => `
          <div class="card-soft col gap-1">
            <div class="fw-bold text-sm">${esc(s.title)}</div>
            <div class="text-xs text-muted">${esc(s.compression?.oneLiner || s.hook || s.beats || '')}</div>
          </div>`).join('')}
      </div>

      ${notes.length ? `
        <div class="col gap-1">
          <span class="section-kicker">Fresh Ideas to Drop In</span>
          ${notes.map((n) => `<div class="text-xs"><b>${esc(n.title)}:</b> ${esc(n.dropInAngle || n.hook || '')}</div>`).join('')}
        </div>` : ''}

      <button onclick="app.playOutingBrief()" class="btn btn-primary w-full press">
        ${ui.outingPlaying ? IC.stop : IC.volume}<span>${ui.outingPlaying ? 'Stop Audio Brief' : 'Play 30-Second Audio Brief'}</span>
      </button>
    </div>
  `);
}

function renderSearchModal() {
  const hits = ui.searchQuery.trim() ? store.searchRelevant(ui.searchQuery, 15) : [];
  openModal(`
    <div class="col gap-3">
      <div class="row-between">
        <span class="fw-bold text-base">Search &amp; Ask My Bank</span>
        <button onclick="app.closeModal(true)" class="icon-btn press" style="width:32px;height:32px">${IC.x}</button>
      </div>
      <div class="row gap-1">
        <input id="searchInput" type="text" value="${esc(ui.searchQuery)}" placeholder="Search or ask (e.g., entries from January)..."
          oninput="app.runLocalSearch(this.value)" onkeydown="if(event.key==='Enter')app.runAskBank()" class="field flex-1" />
        <button onclick="app.runAskBank()" class="btn btn-primary press" ${ui.searchLoading ? 'disabled' : ''}>${ui.searchLoading ? '...' : 'Ask AI'}</button>
      </div>

      ${ui.searchLoading ? sparkLoader('Searching your archive...') : ui.searchAI ? `
        <div class="card-accent col gap-2">
          <div class="row gap-1 text-xs fw-bold">${IC.spark}<span>Ask My Bank</span></div>
          <div class="text-sm pre-wrap" style="color:var(--ink)">${esc(ui.searchAI.answer)}</div>
          ${(ui.searchAI.sources || []).length ? `
            <div class="row-wrap gap-1 pt-2 sep">
              ${ui.searchAI.sources.map((s) => `
                <button onclick="app.openDetail('${s.col}','${s.id}')" class="source-chip press">${esc(s.title)} · ${esc(s.date)}</button>
              `).join('')}
            </div>` : ''}
        </div>` : ''}

      <div id="searchLocalList" class="col gap-2">
        ${!ui.searchQuery.trim()
          ? `<div class="text-xs text-muted text-center">Try a month ("January 2027"), "this week", a person's name, or any topic.</div>`
          : !hits.length
            ? `<div class="empty-state">No local matches for "${esc(ui.searchQuery)}".</div>`
            : hits.map(({ col, item }) => `
                <div onclick="app.openDetail('${col}','${item.id}')" class="card-soft card-tap col gap-1 press">
                  <div class="row-between gap-2">
                    <span class="fw-bold text-sm truncate">${esc(item.title || item.name || item.text || 'Entry')}</span>
                    <span class="text-xs text-muted shrink-0">${esc(fmtDate(item.createdAt))}</span>
                  </div>
                  <div class="text-xs text-muted clamp-2">${esc(item.body || item.hook || item.beats || item.text || (item.threads || []).map((t) => t.text).join(' · '))}</div>
                </div>`).join('')}
      </div>
    </div>
  `);
  setTimeout(() => $('searchInput')?.focus(), 40);
}

// --- PUBLIC APP HANDLERS ---
window.app = {
  _pinClearTimer: null,
  _pinFailed: false,

  applyUpdate() {
    if (ui.waitingWorker) ui.waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    else location.reload();
  },

  onPinInput(el) {
    const digits = el.value.replace(/\D/g, '');
    if (this._pinClearTimer) {
      clearTimeout(this._pinClearTimer);
      this._pinClearTimer = null;
    }
    if (this._pinFailed) {
      this._pinFailed = false;
      el.classList.remove('pin-shake');
      el.value = digits.length > 4 ? digits.slice(4, 5) : digits.slice(0, 4);
    } else {
      el.value = digits.slice(0, 4);
    }
    $('pinError').classList.add('hidden');
    if (el.value.length === 4) this.unlockPin();
  },

  unlockPin() {
    const inp = $('pinInput');
    const val = (inp?.value || '').trim();
    if (this._pinClearTimer) {
      clearTimeout(this._pinClearTimer);
      this._pinClearTimer = null;
    }
    if (val === store.state.settings.pin) {
      this._pinFailed = false;
      inp?.classList.remove('pin-shake');
      $('pinOverlay').classList.add('hidden');
      $('pinError').classList.add('hidden');
      if (inp) inp.value = '';
    } else {
      this._pinFailed = true;
      $('pinError').classList.remove('hidden');
      if (inp) {
        inp.classList.remove('pin-shake');
        void inp.offsetWidth;
        inp.classList.add('pin-shake');
      }
      haptic(35);
      if (val.length === 4) {
        this._pinClearTimer = setTimeout(() => {
          this._pinClearTimer = null;
          this._pinFailed = false;
          if (inp) {
            inp.value = '';
            inp.classList.remove('pin-shake');
          }
        }, 350);
      }
    }
  },

  lockNow() {
    if (!store.state.settings.pin) return;
    $('pinOverlay').classList.remove('hidden');
    replaySparkVideo('pinSparkVideo');
    setTimeout(() => $('pinInput')?.focus(), 50);
  },

  switchTab(tab) {
    if (ui.walkMode && tab !== 'spar') this.toggleWalkMode();
    ui.tab = tab;
    ui.pendingRender = false;
    render();
  },

  markModalDirty() { ui.modalDirty = true; },

  closeModal(force = false) {
    if (!ui.modalOpen) return;
    if (!force && ui.modalDirty && !ui.modalDiscardPrompt) {
      ui.modalDiscardPrompt = true;
      refreshModalDirtyBar();
      return;
    }
    forceCloseModal(false);
  },

  confirmDiscard() { forceCloseModal(false); },
  cancelDiscard() { ui.modalDiscardPrompt = false; refreshModalDirtyBar(); },

  async dismissRestore() {
    store.state.dismissedRestoreBanner = true;
    await store.save({ skipSync: true });
    render();
  },

  // --- Story Workshop Handlers (v4.8) ---
  openWorkshop(tab = 'guide', storyId = '') {
    ui.wsTab = tab;
    ui.wsStoryId = storyId || '';
    ui.wsFeedback = null;
    ui.wsLoading = '';
    setSelfAudio(null);
    renderWorkshopModal();
  },

  setWorkshopTab(tab) {
    stopActiveRecording(true);
    ui.wsTab = tab;
    ui.wsLoading = '';
    renderWorkshopModal();
  },

  wsPullRecap(journalId) {
    const j = store.getActive('journal').find((x) => x.id === journalId);
    if (!j) return;
    ui.wsRaw = `${j.title ? `${j.title}: ` : ''}${j.body || ''}`.trim();
    ui.wsAngles = [];
    ui.wsDraft = null;
    renderWorkshopModal();
  },

  wsOnRawInput(val) { ui.wsRaw = val; },

  async wsToggleBuildMic() {
    if (ui.recTarget === 'ws_build' && ui.recCtrl) {
      haptic(10);
      const c = ui.recCtrl; ui.recCtrl = null; ui.recTarget = null;
      const blob = await c.stop();
      if (blob && blob.size > 0) await this.wsFindAngles(blob);
      else renderWorkshopModal();
      return;
    }
    try {
      haptic(10);
      ui.recTarget = 'ws_build'; ui.recSeconds = 0;
      ui.recCtrl = await startRecording({
        onLevel: (lvl) => { const m = $('wsMeter'); if (m) m.style.width = `${Math.max(4, Math.round(lvl * 100))}%`; },
        onTick: (sec) => { ui.recSeconds = sec; const t = $('wsTimer'); if (t) t.textContent = fmtSecs(sec); }
      });
      renderWorkshopModal();
    } catch (errInfo) {
      ui.recTarget = null; ui.recCtrl = null;
      showMicErrorModal(errInfo);
    }
  },

  async wsFindAngles(audioBlob = null) {
    const raw = ($('wsRawInput')?.value ?? ui.wsRaw).trim();
    ui.wsRaw = raw;
    if (!raw && !audioBlob) { showToast('Describe a moment or record a voice seed first.'); return; }
    ui.wsLoading = 'Finding 3 conversational story angles...';
    renderWorkshopModal();
    try {
      const res = await workshopFindAngles({ rawMoment: raw, audioBlob });
      if (res.rawTranscript) ui.wsRaw = res.rawTranscript;
      ui.wsAngles = Array.isArray(res.angles) ? res.angles : [];
      ui.wsSelectedAngleIdx = 0;
      ui.wsDraft = null;
    } catch (err) {
      showToast(err.message);
    }
    ui.wsLoading = '';
    renderWorkshopModal();
  },

  wsSelectAngle(idx) {
    ui.wsSelectedAngleIdx = idx;
    renderWorkshopModal();
  },

  async wsDraftBeats() {
    const angle = ui.wsAngles[ui.wsSelectedAngleIdx];
    if (!ui.wsRaw) { showToast('Add a raw moment first.'); return; }
    ui.wsLoading = 'Shaping your 4-beat story outline...';
    renderWorkshopModal();
    try {
      ui.wsDraft = await workshopDraftBeats({
        rawMoment: ui.wsRaw,
        angleLabel: angle?.label || '',
        openingHook: angle?.openingHook || ''
      });
    } catch (err) {
      showToast(err.message);
    }
    ui.wsLoading = '';
    renderWorkshopModal();
  },

  async wsSaveDraft(openRehearse = false) {
    const title = ($('wsTitle')?.value || ui.wsDraft?.title || 'Untitled Story').trim();
    const hook = ($('wsHook')?.value || ui.wsDraft?.hook || '').trim();
    const tension = ($('wsTension')?.value || ui.wsDraft?.tension || '').trim();
    const detail = ($('wsDetail')?.value || ui.wsDraft?.detail || '').trim();
    const button = ($('wsButton')?.value || ui.wsDraft?.button || '').trim();
    const trigger = ($('wsTrigger')?.value || ui.wsDraft?.trigger || '').trim();
    const crowd = $('wsCrowd')?.value || ui.wsDraft?.crowd || 'Close Mates';
    const fullBeats = [tension, detail].filter(Boolean).join(' ');
    const comp = ui.wsDraft?.compression || {};

    const created = await store.addItem('stories', {
      title,
      hook,
      beats: fullBeats || hook,
      punchline: button,
      trigger,
      crowd,
      retired: false,
      rawTranscript: ui.wsRaw || '',
      compression: {
        full: comp.full || [hook, tension, detail, button].filter(Boolean).join(' '),
        tight: comp.tight || [hook, detail, button].filter(Boolean).join(' '),
        oneLiner: comp.oneLiner || button || hook
      },
      tags: Array.isArray(ui.wsDraft?.tags) ? ui.wsDraft.tags : [],
      whisper: null,
      sr: defaultSR(),
      aiStatus: 'done'
    });

    haptic(10);
    if (openRehearse && created) {
      ui.wsStoryId = created.id;
      ui.wsTab = 'rehearse';
      ui.wsFeedback = null;
      renderWorkshopModal();
      showToast('Saved — ready to rehearse');
    } else {
      forceCloseModal(false);
      showToast('Saved to Stories');
    }
  },

  wsPickStory(storyId) {
    ui.wsStoryId = storyId;
    ui.wsFeedback = null;
    setSelfAudio(null);
    renderWorkshopModal();
  },

  async wsToggleRehearseMic() {
    if (ui.recTarget === 'ws_rehearse' && ui.recCtrl) {
      haptic(10);
      const c = ui.recCtrl; ui.recCtrl = null; ui.recTarget = null;
      const blob = await c.stop();
      if (blob && blob.size > 0) await this.wsCoachAudio(blob);
      else renderWorkshopModal();
      return;
    }
    try {
      haptic(10);
      ui.recTarget = 'ws_rehearse'; ui.recSeconds = 0;
      ui.recCtrl = await startRecording({
        onLevel: (lvl) => { const m = $('wsRehMeter'); if (m) m.style.width = `${Math.max(4, Math.round(lvl * 100))}%`; },
        onTick: (sec) => { ui.recSeconds = sec; const t = $('wsRehTimer'); if (t) t.textContent = fmtSecs(sec); }
      });
      renderWorkshopModal();
    } catch (errInfo) {
      ui.recTarget = null; ui.recCtrl = null;
      showMicErrorModal(errInfo);
    }
  },

  async wsCoachAudio(blob) {
    setSelfAudio(blob);
    const s = store.getActive('stories').find((x) => x.id === ui.wsStoryId);
    const title = s?.title || ui.wsDraft?.title || 'Rehearsed Story';
    const draftText = s ? [s.hook, s.beats, s.punchline].filter(Boolean).join('\n') : '';
    ui.wsLoading = 'Analyzing hook, pacing, cut list & button...';
    renderWorkshopModal();
    try {
      ui.wsFeedback = await workshopCoachStory({ title, draftText, audioBlob: blob });
    } catch (err) {
      showToast(err.message);
    }
    ui.wsLoading = '';
    renderWorkshopModal();
  },

  async wsCoachText() {
    const txt = ($('wsRehearseText')?.value || '').trim();
    const s = store.getActive('stories').find((x) => x.id === ui.wsStoryId);
    const fallback = s ? [s.hook, s.beats, s.punchline].filter(Boolean).join('\n') : '';
    const spokenText = txt || fallback;
    if (!spokenText) { showToast('Type your telling or select a story first.'); return; }
    ui.wsLoading = 'Analyzing hook, pacing, cut list & button...';
    renderWorkshopModal();
    try {
      ui.wsFeedback = await workshopCoachStory({
        title: s?.title || ui.wsDraft?.title || 'Story Draft',
        draftText: fallback,
        spokenText
      });
    } catch (err) {
      showToast(err.message);
    }
    ui.wsLoading = '';
    renderWorkshopModal();
  },

  async wsSavePolished() {
    const pol = ui.wsFeedback?.polished;
    if (!pol) return;
    const s = store.getActive('stories').find((x) => x.id === ui.wsStoryId);
    if (s) {
      await store.updateItem('stories', s.id, {
        hook: pol.hook || s.hook,
        beats: pol.beats || s.beats,
        punchline: pol.punchline || s.punchline,
        rawTranscript: ui.wsFeedback.transcript || s.rawTranscript || '',
        compression: {
          full: pol.beats || s.compression?.full || '',
          tight: pol.tight || s.compression?.tight || '',
          oneLiner: pol.oneLiner || s.compression?.oneLiner || ''
        }
      }, { saveRevision: true });
      forceCloseModal(false);
      showUndoToast('Polished cut saved to Story');
    } else {
      await store.addItem('stories', {
        title: ui.wsDraft?.title || 'Polished Story',
        hook: pol.hook || '',
        beats: pol.beats || '',
        punchline: pol.punchline || '',
        trigger: ui.wsDraft?.trigger || '',
        crowd: ui.wsDraft?.crowd || 'Close Mates',
        retired: false,
        rawTranscript: ui.wsFeedback.transcript || '',
        compression: {
          full: pol.beats || '',
          tight: pol.tight || pol.hook || '',
          oneLiner: pol.oneLiner || pol.punchline || ''
        },
        sr: defaultSR(),
        aiStatus: 'done'
      });
      forceCloseModal(false);
      showToast('Saved new polished story');
    }
  },

  wsResetFeedback() {
    ui.wsFeedback = null;
    setSelfAudio(null);
    renderWorkshopModal();
  },

  // --- Capture ---
  setCaptureMode(m) { ui.captureMode = m; render(); },
  onCaptureInput(el) {
    ui.captureDraft = el.value;
    sessionStorage.setItem('flint_draft', el.value);
    autoGrow(el);
  },

  async toggleCaptureMic() {
    if (ui.recTarget === 'capture' && ui.recCtrl) {
      haptic(12);
      const ctrl = ui.recCtrl;
      ui.recCtrl = null; ui.recTarget = null;
      const blob = await ctrl.stop();
      render();
      if (blob && blob.size > 0) await this.saveCapture(blob);
      return;
    }
    try {
      haptic(12);
      ui.recTarget = 'capture';
      ui.recSeconds = 0;
      ui.recWarn = false;
      ui.recCtrl = await startRecording({
        onLevel: (lvl) => { const m = $('capMeter'); if (m) m.style.width = `${Math.max(4, Math.round(lvl * 100))}%`; },
        onTick: (sec, warn) => {
          ui.recSeconds = sec; ui.recWarn = warn;
          const t = $('capTimer');
          if (t) { t.textContent = fmtSecs(sec); if (warn) t.classList.add('text-danger'); }
          if (sec === 270) showToast('4:30 elapsed — auto-saving at 5:00');
        },
        onAutoStop: async (blob) => {
          ui.recCtrl = null; ui.recTarget = null;
          showToast('5:00 safety cap reached — saving clip');
          render();
          if (blob && blob.size > 0) await this.saveCapture(blob);
        }
      });
      render();
    } catch (errInfo) {
      ui.recTarget = null; ui.recCtrl = null;
      showMicErrorModal(errInfo);
    }
  },

  cancelCaptureMic() {
    stopActiveRecording(true);
    render();
    showToast('Recording discarded');
  },

  async saveCapture(audioBlob = null) {
    const raw = (ui.captureDraft || '').trim();
    if (!raw && !audioBlob) { showToast('Type a note or tap Voice first.'); return; }
    const col = ui.captureMode;
    const textForItem = raw || '(Transcribing voice note...)';
    const hasKey = Boolean(store.state.settings.apiKey);
    const aiStatus = hasKey ? 'pending' : 'done';

    let item;
    if (col === 'journal') {
      item = await store.addItem('journal', { title: raw ? raw.slice(0, 42) : 'Voice Dump', body: textForItem, rawTranscript: '', extractions: [], whisper: null, aiStatus });
    } else if (col === 'stories') {
      item = await store.addItem('stories', { title: raw ? raw.slice(0, 42) : 'Voice Story', hook: '', beats: textForItem, punchline: '', trigger: '', crowd: 'Close Mates', retired: false, rawTranscript: '', compression: { full: textForItem, tight: textForItem, oneLiner: '' }, whisper: null, sr: defaultSR(), aiStatus });
    } else if (col === 'pitches') {
      item = await store.addItem('pitches', { title: raw ? raw.slice(0, 42) : 'Voice Note', source: '', hook: textForItem, dropInAngle: '', takeaways: [], trigger: '', rawTranscript: '', whisper: null, sr: defaultSR(), aiStatus });
    } else {
      const [name, ...rest] = textForItem.split(/[-–—:]/);
      const thread = rest.join('-').trim();
      item = await store.ensurePerson(name.trim() || 'New Person', thread);
    }

    ui.captureDraft = '';
    sessionStorage.removeItem('flint_draft');
    ui.capturePromptIdx = (ui.capturePromptIdx + 1) % RECAP_PROMPTS.length;
    haptic(10);
    render();

    if (hasKey && item && col !== 'people') {
      await enqueueAIJob({ col, id: item.id, text: raw, audioBlob });
      showToast(audioBlob ? 'Voice saved — transcribing...' : 'Saved — polishing...');
      processAIQueue({
        onStatus: (st) => {
          if (st === 'rate_limit') showToast('AI cooling down — will retry shortly');
          else if (st === 'failed') showToast('Saved locally — tap Retry when ready');
        }
      });
    } else {
      showToast('Saved locally');
    }
  },

  async retryAI(col, id) {
    const item = store.getActive(col).find((x) => x.id === id);
    if (!item) return;
    if (!store.state.settings.apiKey) { this.openSettings(); return; }
    const hasBlob = Boolean(await store.getAudioBlob(id));
    await store.updateItem(col, id, { aiStatus: 'pending' }, { saveRevision: false });
    const rawText = item.body || item.beats || item.hook || '';
    const existing = (store.state.aiQueue || []).find((j) => j.id === id);
    if (!existing) {
      store.state.aiQueue.push({ col, id, text: rawText, hasAudio: hasBlob, createdAt: Date.now() });
      await store.save({ skipSync: true, background: true });
    }
    showToast('Retrying AI polish...');
    processAIQueue({ onStatus: (st) => { if (st === 'rate_limit') showToast('AI cooling down — try again in a moment'); } });
  },

  async promoteExtraction(journalId, idx) {
    const j = store.getActive('journal').find((x) => x.id === journalId);
    const ext = j?.extractions?.[idx];
    if (!ext || ext.promoted) return;

    if (ext.type === 'story') {
      await store.addItem('stories', {
        title: ext.title || 'Story from Recap', hook: ext.hook || ext.summary || '',
        beats: ext.beats || ext.summary || '', punchline: ext.punchline || '',
        trigger: ext.trigger || '', crowd: 'Close Mates', retired: false, rawTranscript: '',
        compression: { full: ext.beats || ext.summary || '', tight: ext.hook || ext.summary || '', oneLiner: ext.punchline || ext.hook || '' },
        sr: defaultSR(), aiStatus: 'done'
      });
    } else if (ext.type === 'pitch') {
      await store.addItem('pitches', {
        title: ext.title || 'Note from Recap', source: ext.source || '',
        hook: ext.hook || ext.summary || '', dropInAngle: ext.dropInAngle || '',
        takeaways: Array.isArray(ext.takeaways) ? ext.takeaways : [ext.summary || ''],
        trigger: ext.trigger || '', rawTranscript: '', sr: defaultSR(), aiStatus: 'done'
      });
    } else {
      await store.addItem('vault', { text: ext.text || ext.summary || ext.title || '', style: ext.style || 'Deadpan', pinnedSOS: false });
    }

    const updated = j.extractions.map((e, i) => (i === idx ? { ...e, promoted: true } : e));
    await store.updateItem('journal', journalId, { extractions: updated }, { saveRevision: false });
    haptic(10);
    showToast(`Promoted to ${ext.type === 'story' ? 'Stories' : ext.type === 'pitch' ? 'Notes' : 'Quips'}`);
  },

  openFrozePrompt() {
    const draft = (ui.captureDraft || '').trim();
    if (draft) { this.submitFroze(draft); return; }
    openModal(`
      <div class="col gap-3">
        <div class="row-between">
          <span class="fw-bold text-base">I Froze Here</span>
          <button onclick="app.closeModal(true)" class="icon-btn press" style="width:32px;height:32px">${IC.x}</button>
        </div>
        <div class="text-sm text-muted">What did they say or what awkward moment caught you off guard?</div>
        <textarea id="frozeInput" rows="3" placeholder="e.g., Coworker teased me in front of the team about my lunch..." class="field-area"></textarea>
        <button onclick="app.submitFroze()" class="btn btn-primary w-full press">Save &amp; Drill Comeback →</button>
      </div>
    `);
    setTimeout(() => $('frozeInput')?.focus(), 40);
  },

  async submitFroze(directText = '') {
    const setup = (directText || $('frozeInput')?.value || '').trim();
    if (!setup) { showToast('Describe what happened first.'); return; }
    await store.addStaircase(setup);
    ui.captureDraft = '';
    sessionStorage.removeItem('flint_draft');
    if (ui.modalOpen) forceCloseModal(false);
    ui.tab = 'spar';
    ui.sparMode = 'snap';
    ui.snapCategory = 'My Froze Moments';
    ui.currentScenario = { category: 'My Froze Moments', setup };
    ui.snapFeedback = null;
    ui.snapIsSecondTake = false;
    setSelfAudio(null);
    render();
    showToast('Saved to My Froze Moments — take your shot');
  },

  // --- Bank & Details ---
  setBankTab(t) { ui.bankTab = t; render(); },
  setBankSort(s) { ui.bankSort = s; render(); },
  setStoryFilter(f) { ui.storyFilter = f; render(); },
  setJournalMonth(m) { ui.journalMonth = m; render(); },
  setStoryComp(id, mode) { ui.storyComp[id] = mode; render(); },

  openAddModal(col) {
    const labels = { stories: 'New Story', pitches: 'New Note', people: 'New Person', vault: 'New Quip' };
    openModal(`
      <div class="col gap-3">
        <div class="row-between">
          <span class="fw-bold text-base">${labels[col] || 'Add Item'}</span>
          <button onclick="app.closeModal(true)" class="icon-btn press" style="width:32px;height:32px">${IC.x}</button>
        </div>
        ${col === 'vault' ? `
          <div><label class="field-label">Line / Quip</label><textarea id="addMain" rows="3" placeholder="The line you want in your pocket..." class="field-area"></textarea></div>
          <div><label class="field-label">Style</label><input id="addSub" type="text" value="Deadpan" class="field field-sm" /></div>
        ` : col === 'people' ? `
          <div><label class="field-label">Name</label><input id="addTitle" type="text" placeholder="e.g., Dave" class="field" /></div>
          <div><label class="field-label">Context</label><input id="addSub" type="text" placeholder="Neighbour, coworker..." class="field field-sm" /></div>
          <div><label class="field-label">First Open Thread</label><input id="addMain" type="text" placeholder="Renovating his kitchen" class="field" /></div>
        ` : `
          <div><label class="field-label">Title</label><input id="addTitle" type="text" placeholder="Short memorable title" class="field" /></div>
          ${col === 'pitches' ? `<div><label class="field-label">Source (Optional)</label><input id="addSub" type="text" placeholder="Book, podcast, article..." class="field field-sm" /></div>` : ''}
          <div><label class="field-label">${col === 'stories' ? 'Story Beats' : 'Hook / Key Takeaways'}</label><textarea id="addMain" rows="4" class="field-area"></textarea></div>
        `}
        <button onclick="app.saveNewItem('${col}')" class="btn btn-primary w-full press">Save</button>
      </div>
    `);
  },

  async saveNewItem(col) {
    const title = ($('addTitle')?.value || '').trim();
    const sub = ($('addSub')?.value || '').trim();
    const main = ($('addMain')?.value || '').trim();

    if (col === 'vault') {
      if (!main) { showToast('Enter a quip first.'); return; }
      await store.addItem('vault', { text: main, style: sub || 'Deadpan', pinnedSOS: false });
    } else if (col === 'people') {
      if (!title) { showToast('Enter a name first.'); return; }
      const p = await store.ensurePerson(title, main);
      if (sub && p) await store.updateItem('people', p.id, { context: sub }, { saveRevision: false });
    } else if (col === 'stories') {
      if (!title && !main) { showToast('Add a title or story beats.'); return; }
      await store.addItem('stories', { title: title || main.slice(0, 40), hook: '', beats: main, punchline: '', trigger: '', crowd: 'Close Mates', retired: false, rawTranscript: '', compression: { full: main, tight: main, oneLiner: '' }, sr: defaultSR(), aiStatus: 'done' });
    } else if (col === 'pitches') {
      if (!title && !main) { showToast('Add a title or note.'); return; }
      const lines = main.split('\n').map((l) => l.trim()).filter(Boolean);
      await store.addItem('pitches', { title: title || main.slice(0, 40), source: sub, hook: lines[0] || '', dropInAngle: '', takeaways: lines, trigger: '', rawTranscript: '', sr: defaultSR(), aiStatus: 'done' });
    }
    forceCloseModal(false);
    showToast('Added to Bank');
  },

  openDetail(col, id) { renderDetailModal(col, id); },

  async saveDetail(col, id) {
    const dateStr = $('edDate')?.value;
    let createdAtPatch = {};
    if (dateStr) {
      const [y, m, d] = dateStr.split('-').map(Number);
      if (y && m && d) createdAtPatch = { createdAt: new Date(y, m - 1, d, 12, 0, 0).getTime() };
    }
    const tags = ($('edTags')?.value || '')
      .split(',')
      .map((t) => t.replace(/^#/, '').trim().toLowerCase())
      .filter(Boolean);

    let patch = { ...createdAtPatch, tags };
    if (col === 'vault') {
      patch = { ...patch, text: ($('edText')?.value || '').trim(), style: ($('edStyle')?.value || 'Deadpan').trim() };
    } else if (col === 'people') {
      patch = { ...patch, name: ($('edName')?.value || '').trim(), context: ($('edContext')?.value || '').trim() };
    } else if (col === 'journal') {
      patch = { ...patch, title: ($('edTitle')?.value || '').trim(), body: ($('edBody')?.value || '').trim() };
    } else if (col === 'stories') {
      const cur = store.getActive('stories').find((x) => x.id === id);
      const beats = ($('edBeats')?.value || '').trim();
      const oneLiner = ($('edOneLiner')?.value || '').trim();
      patch = {
        ...patch,
        title: ($('edTitle')?.value || '').trim(),
        hook: ($('edHook')?.value || '').trim(),
        beats,
        punchline: ($('edPunch')?.value || '').trim(),
        trigger: ($('edTrigger')?.value || '').trim(),
        crowd: $('edCrowd')?.value || 'Close Mates',
        compression: { ...(cur?.compression || {}), full: beats, oneLiner }
      };
    } else if (col === 'pitches') {
      const takeaways = ($('edTakeaways')?.value || '').split('\n').map((l) => l.trim()).filter(Boolean);
      patch = {
        ...patch,
        title: ($('edTitle')?.value || '').trim(),
        source: ($('edSource')?.value || '').trim(),
        hook: ($('edHook')?.value || '').trim(),
        dropInAngle: ($('edDropIn')?.value || '').trim(),
        takeaways,
        trigger: ($('edTrigger')?.value || '').trim()
      };
    }

    await store.updateItem(col, id, patch, { saveRevision: true });
    ui.modalDirty = false;
    forceCloseModal(false);
    showUndoToast('Changes saved');
  },

  async deleteItem(col, id) {
    await store.softDelete(col, id);
    ui.modalDirty = false;
    forceCloseModal(false);
    showUndoToast('Moved to Trash');
  },

  async toggleRetire(id) {
    const s = store.getActive('stories').find((x) => x.id === id);
    if (!s) return;
    await store.updateItem('stories', id, { retired: !s.retired }, { saveRevision: false });
    forceCloseModal(false);
    showToast(s.retired ? 'Restored to Active Stories' : 'Moved to Hall of Fame');
  },

  async revertRev(col, id, idx) {
    await store.revertRevision(col, id, idx);
    ui.modalDirty = false;
    renderDetailModal(col, id);
    showToast('Revision restored');
  },

  async toggleThread(personId, threadId, reopenDetail = false) {
    haptic(8);
    await store.togglePersonThread(personId, threadId);
    if (reopenDetail) renderDetailModal('people', personId);
  },

  async addThreadFromDetail(personId) {
    const inp = $('newThreadInput');
    const txt = (inp?.value || '').trim();
    if (!txt) return;
    await store.addPersonThread(personId, txt);
    renderDetailModal('people', personId);
  },

  async mergePerson(sourceId) {
    const targetId = $('mergeTargetSel')?.value;
    if (!targetId) { showToast('Pick a person to merge into.'); return; }
    const ok = await store.mergePeople(sourceId, targetId);
    if (ok) {
      ui.modalDirty = false;
      renderDetailModal('people', targetId);
      showToast('Profiles merged');
    }
  },

  async togglePinSOS(id) {
    haptic(8);
    await store.togglePinSOS(id);
    showToast('Updated SOS pins');
  },

  async copyText(txt) {
    try {
      await navigator.clipboard.writeText(txt);
      haptic(8);
      showToast('Copied to clipboard');
    } catch (_) {
      showToast('Copy unavailable in this browser');
    }
  },

  copyStoryLine(id) {
    const s = store.getActive('stories').find((x) => x.id === id);
    if (!s) return;
    const mode = ui.storyComp[id] || 'tight';
    const text = mode === 'oneLiner' ? (s.compression?.oneLiner || s.punchline || s.hook) : mode === 'full' ? (s.compression?.full || s.beats) : (s.compression?.tight || s.hook || s.beats);
    this.copyText(text || s.title);
  },

  copyQuip(id) {
    const v = store.getActive('vault').find((x) => x.id === id);
    if (v) this.copyText(v.text);
  },

  async shareItem(col, id) {
    const it = store.getActive(col).find((x) => x.id === id);
    if (!it) return;
    const title = it.title || it.name || 'Flint Note';
    const body = col === 'pitches'
      ? `${title}${it.source ? ` (${it.source})` : ''}\n\n${it.hook || ''}\n${(it.takeaways || []).map((t) => `• ${t}`).join('\n')}`
      : col === 'stories'
        ? `${title}\n\n${it.compression?.tight || it.beats || ''}`
        : col === 'people'
          ? `${it.name}\n${(it.threads || []).filter((t) => !t.resolved).map((t) => `• ${t.text}`).join('\n')}`
          : (it.body || it.text || '');

    if (navigator.share) {
      try { await navigator.share({ title, text: body }); return; } catch (_) {}
    }
    this.copyText(body);
  },

  // --- Warm-Up ---
  openWarmUp(customCards = null) {
    setSelfAudio(null);
    ui.warmAudit = null;
    ui.warmFlipped = false;
    ui.warmIdx = 0;
    if (customCards) {
      ui.warmCards = customCards;
    } else {
      const due = getDueWarmUpCards();
      ui.warmCards = due.length
        ? due
        : [
            ...store.getActive('stories').filter((s) => !s.retired).map((item) => ({ col: 'stories', item })),
            ...store.getActive('pitches').map((item) => ({ col: 'pitches', item }))
          ].slice(0, 5);
    }
    renderWarmUpModal();
  },

  toggleWarmSilent() { ui.warmSilent = !ui.warmSilent; ui.warmFlipped = false; renderWarmUpModal(); },
  warmUpFlip() { ui.warmFlipped = true; renderWarmUpModal(); },

  async warmUpToggleMic() {
    if (ui.recTarget === 'warmup' && ui.recCtrl) {
      const ctrl = ui.recCtrl;
      ui.recCtrl = null; ui.recTarget = null;
      const blob = await ctrl.stop();
      if (!blob) { renderWarmUpModal(); return; }
      setSelfAudio(blob);
      ui.warmLoading = true;
      renderWarmUpModal();
      try {
        const cur = ui.warmCards[ui.warmIdx];
        ui.warmAudit = await auditWarmUp({ col: cur.col, item: cur.item, audioBlob: blob });
      } catch (err) {
        showToast(err.message);
      }
      ui.warmLoading = false;
      renderWarmUpModal();
      return;
    }
    try {
      haptic(10);
      ui.recTarget = 'warmup'; ui.recSeconds = 0;
      ui.recCtrl = await startRecording({
        onLevel: (lvl) => { const m = $('warmMeter'); if (m) m.style.width = `${Math.max(4, Math.round(lvl * 100))}%`; },
        onTick: (sec) => { ui.recSeconds = sec; const t = $('warmTimer'); if (t) t.textContent = fmtSecs(sec); }
      });
      renderWarmUpModal();
    } catch (errInfo) {
      ui.recTarget = null; ui.recCtrl = null;
      showMicErrorModal(errInfo);
    }
  },

  async warmUpSubmitText() {
    const txt = ($('warmTextInput')?.value || '').trim();
    if (!txt) return;
    ui.warmLoading = true;
    renderWarmUpModal();
    try {
      const cur = ui.warmCards[ui.warmIdx];
      ui.warmAudit = await auditWarmUp({ col: cur.col, item: cur.item, userRecall: txt });
    } catch (err) {
      showToast(err.message);
    }
    ui.warmLoading = false;
    renderWarmUpModal();
  },

  async warmUpRate(quality) {
    const cur = ui.warmCards[ui.warmIdx];
    if (cur) await store.recordRecall(cur.col, cur.item.id, quality);
    haptic(10);
    setSelfAudio(null);
    ui.warmAudit = null;
    ui.warmFlipped = false;
    if (ui.warmIdx + 1 < ui.warmCards.length) {
      ui.warmIdx += 1;
      renderWarmUpModal();
    } else {
      ui.warmCards = [];
      renderWarmUpModal();
    }
  },

  // --- Heading Out ---
  openHeadingOut() { renderHeadingOutModal(); },
  setVenue(v) { ui.outingVenue = v; renderHeadingOutModal(); },
  toggleOutingPerson(id) {
    ui.outingPeople = ui.outingPeople.includes(id)
      ? ui.outingPeople.filter((x) => x !== id)
      : [...ui.outingPeople, id];
    renderHeadingOutModal();
  },

  async runCatchMeUp(days) {
    ui.outingCatchDays = days;
    ui.outingCatchLoading = true;
    renderHeadingOutModal();
    try {
      const res = await generateCatchMeUp(days);
      ui.outingCatch = res.bullets || [];
    } catch (err) {
      showToast(err.message);
    }
    ui.outingCatchLoading = false;
    renderHeadingOutModal();
  },

  rehearseTopStory(storyId) {
    const s = store.getActive('stories').find((x) => x.id === storyId);
    if (!s) return;
    this.openWarmUp([{ col: 'stories', item: s }]);
  },

  async playOutingBrief() {
    if (ui.outingPlaying) {
      stopSpeaking();
      ui.outingPlaying = false;
      renderHeadingOutModal();
      return;
    }
    const venue = VENUES.find((v) => v.id === ui.outingVenue) || VENUES[0];
    const selectedPeople = store.getActive('people').filter((p) => ui.outingPeople.includes(p.id));
    const stories = store.getActive('stories').filter((s) => !s.retired && venue.allowedCrowds.includes(s.crowd || 'Close Mates')).slice(0, 2);
    const parts = [`Pocket brief for ${venue.label}.`];
    for (const p of selectedPeople) {
      const open = (p.threads || []).filter((t) => !t.resolved).map((t) => t.text).slice(0, 2);
      if (open.length) parts.push(`Ask ${p.name} about: ${open.join(', ')}.`);
    }
    if (ui.outingCatch?.length) parts.push(`What you have been up to: ${ui.outingCatch.join('. ')}.`);
    for (const s of stories) parts.push(`Story in your pocket: ${s.title}. ${s.compression?.oneLiner || s.hook || ''}`);
    ui.outingPlaying = true;
    renderHeadingOutModal();
    await speakText(parts.join(' '));
    ui.outingPlaying = false;
    if (ui.modalOpen) renderHeadingOutModal();
  },

  // --- Weekly Digest & Monthly Snapshot ---
  async openWeeklyDigest() {
    openModal(sparkLoader('Synthesizing your last 7 days...'));
    try {
      const d = await generateWeeklyDigest();
      ui.lastDigestText = `Weekly Digest — ${d.headline}\n\n${(d.highlights || []).map((h) => `• ${h}`).join('\n')}${d.topLine ? `\n\nIn one line: "${d.topLine}"` : ''}`;
      openModal(`
        <div class="col gap-3">
          <div class="row-between">
            <span class="fw-bold text-base">${esc(d.headline || 'Weekly Digest')}</span>
            <div class="row gap-1">
              <button onclick="app.shareDigest()" class="icon-btn press">${IC.share}</button>
              <button onclick="app.closeModal(true)" class="icon-btn press">${IC.x}</button>
            </div>
          </div>
          <ul style="margin:0;padding-left:18px" class="text-prose col gap-1">${(d.highlights || []).map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
          ${(d.openLoops || []).length ? `<div class="card-soft text-xs"><b>Open loops:</b> ${esc(d.openLoops.join(' · '))}</div>` : ''}
          ${d.topLine ? `<div class="card-accent text-sm"><b>"How was your week?"</b><br/>"${esc(d.topLine)}"</div>` : ''}
        </div>
      `);
    } catch (err) {
      forceCloseModal(false);
      showToast(err.message);
    }
  },

  async openMonthlySnapshot(monthKey) {
    openModal(sparkLoader(`Building ${fmtMonthLabel(monthKey)} Snapshot...`));
    try {
      const s = await generateMonthlySnapshot(monthKey);
      ui.lastDigestText = `${fmtMonthLabel(monthKey)}: ${s.title}\n\n${(s.highlights || []).map((h) => `• ${h}`).join('\n')}${s.standoutLine ? `\n\nStandout: "${s.standoutLine}"` : ''}`;
      openModal(`
        <div class="col gap-3">
          <div class="row-between">
            <span class="fw-bold text-base">${esc(s.title || fmtMonthLabel(monthKey))}</span>
            <div class="row gap-1">
              <button onclick="app.shareDigest()" class="icon-btn press">${IC.share}</button>
              <button onclick="app.closeModal(true)" class="icon-btn press">${IC.x}</button>
            </div>
          </div>
          ${(s.themes || []).length ? `<div class="row-wrap gap-1">${s.themes.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}
          <ul style="margin:0;padding-left:18px" class="text-prose col gap-1">${(s.highlights || []).map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
          ${s.standoutLine ? `<div class="card-soft text-sm"><b>Standout line:</b> "${esc(s.standoutLine)}"</div>` : ''}
        </div>
      `);
    } catch (err) {
      forceCloseModal(false);
      showToast(err.message);
    }
  },

  async shareDigest() {
    if (!ui.lastDigestText) return;
    if (navigator.share) {
      try { await navigator.share({ title: 'Flint Digest', text: ui.lastDigestText }); return; } catch (_) {}
    }
    this.copyText(ui.lastDigestText);
  },

  // --- Spar (Snap, Rally, Walk Mode, Blitz 5) ---
  setSparMode(m) {
    if (ui.walkMode) this.toggleWalkMode();
    ui.sparMode = m;
    render();
  },
  setPersona(id) { ui.personaId = id; render(); },
  setSnapCategory(c) {
    ui.snapCategory = c;
    this.nextScenario();
  },
  nextScenario() {
    ui.currentScenario = pickSnapScenario(ui.snapCategory);
    ui.snapFeedback = null;
    ui.snapIsSecondTake = false;
    ui.hotTakeTurn = 1;
    ui.hotTakePushback = '';
    setSelfAudio(null);
    render();
  },

  async toggleSparMic() {
    if (ui.recTarget === 'spar' && ui.recCtrl) {
      haptic(10);
      const ctrl = ui.recCtrl;
      ui.recCtrl = null; ui.recTarget = null;
      const blob = await ctrl.stop();
      render();
      if (!blob) return;
      setSelfAudio(blob);
      if (ui.sparMode === 'snap') await this.sendSnap(blob);
      else if (ui.sparMode === 'rally') await this.sendRally(blob);
      return;
    }
    try {
      haptic(10);
      ui.recTarget = 'spar'; ui.recSeconds = 0;
      ui.recCtrl = await startRecording({
        onLevel: (lvl) => { const m = $('sparMeter'); if (m) m.style.width = `${Math.max(4, Math.round(lvl * 100))}%`; },
        onTick: (sec) => { ui.recSeconds = sec; const t = $('sparTimer'); if (t) t.textContent = fmtSecs(sec); }
      });
      render();
    } catch (errInfo) {
      ui.recTarget = null; ui.recCtrl = null;
      showMicErrorModal(errInfo);
    }
  },

  async sendSnap(audioBlob = null) {
    const line = ($('snapInput')?.value || '').trim();
    if (!line && !audioBlob) return;
    ui.snapLoading = true;
    render();
    try {
      const sc = ui.currentScenario;
      const crutch = getActiveCrutch();
      const muscle = getWeakestMuscle();
      const res = await auditSnap({
        category: sc.category || 'Volley',
        setup: sc.setup,
        userLine: line,
        audioBlob,
        personaId: ui.personaId,
        constraint: CRUTCH_CONSTRAINTS[crutch],
        muscleCue: `${muscle.id}: ${muscle.cue}`,
        scenarioMeta: sc,
        isSecondTake: ui.snapIsSecondTake,
        prevFeedback: ui.snapFeedback?.coachNote || '',
        hotTakeTurn: 1
      });
      ui.snapFeedback = res;
      ui.snapIsSecondTake = false;
      ui.hotTakeTurn = 1;
      ui.hotTakePushback = sc.category === 'Hot Take' ? (res.pushbackLine || '') : '';
      if (res.detectedCrutch && store.state.profile.crutches[res.detectedCrutch] !== undefined) {
        store.state.profile.crutches[res.detectedCrutch] += 1;
      }
      if (res.usedMuscle && store.state.profile.witMuscles[res.usedMuscle] !== undefined) {
        store.state.profile.witMuscles[res.usedMuscle] += 1;
      }
      if (sc.category === 'My Froze Moments' && res.verdict === 'good') {
        await store.addStaircase(sc.setup, res.transcript || line);
      }
      await store.save({ background: true });
    } catch (err) {
      showToast(err.message);
    }
    ui.snapLoading = false;
    render();
  },

  async sendHotTakeTurn2() {
    const line = ($('hotTake2Input')?.value || '').trim();
    if (!line) return;
    ui.snapLoading = true;
    render();
    try {
      const sc = ui.currentScenario;
      const res = await auditSnap({
        category: 'Hot Take',
        setup: sc.setup,
        userLine: line,
        personaId: ui.personaId,
        hotTakeTurn: 2,
        hotTakePushback: ui.hotTakePushback
      });
      ui.snapFeedback = res;
      ui.hotTakeTurn = 2;
      ui.hotTakePushback = '';
    } catch (err) {
      showToast(err.message);
    }
    ui.snapLoading = false;
    render();
  },

  startSecondTake() {
    haptic(10);
    ui.snapIsSecondTake = true;
    render();
    setTimeout(() => $('snapInput')?.focus(), 40);
  },

  playSelfAudio() {
    if (!ui.selfAudioUrl) return;
    const a = new Audio(ui.selfAudioUrl);
    a.play().catch(() => {});
  },

  async saveQuipQuick(source) {
    let text = '';
    let style = 'Deadpan';
    if (source === 'snap' && ui.snapFeedback) {
      text = ui.snapFeedback.tighterVersion || ui.snapFeedback.transcript || '';
      style = ui.snapFeedback.usedMuscle || ui.snapFeedback.structureTag || 'Deadpan';
    } else if (source === 'rally' && ui.rallyDebrief) {
      text = ui.rallyDebrief.saveableQuip || ui.rallyDebrief.bestLine || '';
      style = ui.rallyDebrief.usedMuscle || 'Callback';
    } else if (source === 'blitz' && ui.blitzResult) {
      text = ui.blitzResult.bestLine || '';
      style = 'Blitz Instinct';
    }
    if (!text) return;
    await store.addItem('vault', { text, style, pinnedSOS: false });
    haptic(10);
    showToast('Saved to Quips');
  },

  async sendRally(audioBlob = null) {
    const line = ($('rallyInput')?.value || '').trim();
    if (!line && !audioBlob) return;
    ui.rallyLoading = true;
    render();
    try {
      const res = await stepRally({
        setup: ui.rallyScenario.setup,
        history: ui.rallyHistory,
        userLine: line,
        audioBlob,
        personaId: ui.personaId,
        turnNumber: ui.rallyTurn
      });
      ui.rallyHistory.push({ role: 'user', text: res.transcript || line });
      if (res.partnerReply) ui.rallyHistory.push({ role: 'partner', text: res.partnerReply });
      ui.rallyMicroCue = res.microCue || '';
      if (res.debrief) {
        ui.rallyDebrief = res.debrief;
        if (res.debrief.usedMuscle && store.state.profile.witMuscles[res.debrief.usedMuscle] !== undefined) {
          store.state.profile.witMuscles[res.debrief.usedMuscle] += 1;
          await store.save({ background: true });
        }
      } else {
        ui.rallyTurn += 1;
      }
    } catch (err) {
      showToast(err.message);
    }
    ui.rallyLoading = false;
    render();
  },

  newRally() {
    ui.rallyScenario = pickRallyScenario();
    ui.rallyHistory = [];
    ui.rallyTurn = 1;
    ui.rallyMicroCue = '';
    ui.rallyDebrief = null;
    render();
  },

  // --- Walk Mode ---
  async toggleWalkMode() {
    if (ui.walkMode) {
      ui.walkMode = false;
      ui.walkState = 'idle';
      stopSpeaking();
      if (ui.walkCtrl) { ui.walkCtrl.cancel(); ui.walkCtrl = null; }
      render();
      return;
    }
    ui.walkMode = true;
    ui.walkState = 'speaking';
    render();
    await this._runWalkCycle();
  },

  async _runWalkCycle() {
    if (!ui.walkMode) return;
    ui.walkState = 'speaking';
    render();
    await speakText(ui.currentScenario.setup, { personaId: ui.personaId });
    if (!ui.walkMode) return;

    ui.walkState = 'listening';
    render();
    try {
      ui.walkCtrl = await startHandsFreeTurn({
        onAutoStop: async (blob) => {
          ui.walkCtrl = null;
          if (!ui.walkMode || !blob) return;
          ui.walkState = 'coaching';
          setSelfAudio(blob);
          render();
          await this.sendSnap(blob);
          if (!ui.walkMode) return;
          const spoken = [ui.snapFeedback?.coachNote, ui.snapFeedback?.tighterVersion ? `Tighter cut: ${ui.snapFeedback.tighterVersion}` : ''].filter(Boolean).join('. ');
          await speakText(spoken, { personaId: ui.personaId });
          if (!ui.walkMode) return;
          this.nextScenario();
          this._runWalkCycle();
        }
      });
    } catch (errInfo) {
      ui.walkState = 'idle';
      render();
      showMicErrorModal(errInfo);
    }
  },

  async walkManualTalk() {
    if (ui.walkCtrl) {
      const c = ui.walkCtrl; ui.walkCtrl = null;
      const blob = await c.stop();
      if (blob) {
        ui.walkState = 'coaching';
        setSelfAudio(blob);
        render();
        await this.sendSnap(blob);
      }
      return;
    }
    this._runWalkCycle();
  },

  // --- Blitz 5 ---
  setBlitzInput(mode) { if (ui.blitzPhase === 'idle') { ui.blitzInput = mode; render(); } },

  async startBlitz() {
    const shuffled = [...BANTER_SCENARIOS.rapid].sort(() => Math.random() - 0.5).slice(0, 5);
    ui.blitzPrompts = shuffled;
    ui.blitzIndex = 0;
    ui.blitzRecords = [];
    ui.blitzResult = null;
    ui.blitzPhase = 'running';
    await this._runBlitzStep();
  },

  async _runBlitzStep() {
    clearInterval(ui.blitzTimer);
    if (ui.blitzIndex >= ui.blitzPrompts.length) {
      await this._finishBlitz();
      return;
    }
    const maxT = ui.blitzInput === 'voice' ? 6 : 10;
    ui.blitzLeft = maxT;
    render();
    haptic(10);

    if (ui.blitzInput === 'voice') {
      try {
        ui.recTarget = 'blitz';
        ui.recCtrl = await startRecording({
          onLevel: (lvl) => { const m = $('blitzMeter'); if (m) m.style.width = `${Math.max(4, Math.round(lvl * 100))}%`; },
          maxSeconds: maxT + 2
        });
      } catch (errInfo) {
        ui.blitzInput = 'type';
        ui.recTarget = null; ui.recCtrl = null;
        showMicErrorModal(errInfo);
        render();
      }
    } else {
      setTimeout(() => $('blitzInput')?.focus(), 30);
    }

    ui.blitzTimer = setInterval(() => {
      ui.blitzLeft -= 1;
      const clk = $('blitzClock');
      const bar = $('blitzBar');
      if (clk) clk.textContent = `${Math.max(0, ui.blitzLeft)}s`;
      if (bar) bar.style.width = `${Math.max(0, Math.round((ui.blitzLeft / maxT) * 100))}%`;
      if (ui.blitzLeft <= 0) this.blitzSubmit();
    }, 1000);
  },

  async blitzSubmit(skipped = false) {
    clearInterval(ui.blitzTimer);
    const prompt = ui.blitzPrompts[ui.blitzIndex]?.setup || '';
    let answer = '';
    let blob = null;
    if (ui.blitzInput === 'voice' && ui.recCtrl) {
      const c = ui.recCtrl; ui.recCtrl = null; ui.recTarget = null;
      blob = skipped ? (c.cancel(), null) : await c.stop();
    } else {
      answer = skipped ? '' : ($('blitzInput')?.value || '').trim();
    }
    ui.blitzRecords.push({ prompt, answer, blob });
    ui.blitzIndex += 1;
    await this._runBlitzStep();
  },

  blitzSkip() { this.blitzSubmit(true); },

  async _finishBlitz() {
    ui.blitzPhase = 'grading';
    render();
    try {
      const pairs = [];
      for (const rec of ui.blitzRecords) {
        let ans = rec.answer;
        if (!ans && rec.blob && rec.blob.size > 0) {
          try { ans = await transcribeQuickAudio(rec.blob); } catch (_) { ans = ''; }
        }
        pairs.push({ prompt: rec.prompt, answer: ans });
      }
      ui.blitzResult = await gradeBlitz5({ pairs });
      ui.blitzPhase = 'done';
    } catch (err) {
      ui.blitzPhase = 'idle';
      showToast(err.message);
    }
    render();
  },

  resetBlitz() {
    clearInterval(ui.blitzTimer);
    stopActiveRecording(true);
    ui.blitzPhase = 'idle';
    ui.blitzResult = null;
    render();
  },

  // --- Header Modals: SOS, Search, Settings ---
  openSOS() {
    const pinned = store.getActive('vault').filter((v) => v.pinnedSOS);
    openModal(`
      <div class="col gap-3">
        <div class="row-between">
          <span class="fw-bold text-base">SOS · Pocket Rescue</span>
          <button onclick="app.closeModal(true)" class="icon-btn press" style="width:32px;height:32px">${IC.x}</button>
        </div>
        ${pinned.length ? `
          <div class="col gap-2">
            <span class="section-kicker text-accent">Your Pinned Quips</span>
            ${pinned.map((v) => `
              <div onclick="app.copyQuip('${v.id}')" class="card-accent card-tap row-between gap-2 press">
                <span class="text-sm fw-semi">"${esc(v.text)}"</span>
                ${IC.copy}
              </div>`).join('')}
          </div>` : ''}
        ${RESCUE_DRAWER.map((sec) => `
          <div class="card-soft col gap-1">
            <div class="text-xs fw-bold text-accent">${esc(sec.situation)}</div>
            ${sec.lines.map((l) => `<div class="text-sm">• ${esc(l)}</div>`).join('')}
          </div>`).join('')}
      </div>
    `);
  },

  openSearch() {
    ui.searchAI = null;
    renderSearchModal();
  },

  runLocalSearch(q) {
    ui.searchQuery = q;
    const list = $('searchLocalList');
    if (!list) return;
    const hits = q.trim() ? store.searchRelevant(q, 15) : [];
    list.innerHTML = !q.trim()
      ? `<div class="text-xs text-muted text-center">Try a month ("January 2027"), "this week", a person's name, or any topic.</div>`
      : !hits.length
        ? `<div class="empty-state">No local matches for "${esc(q)}".</div>`
        : hits.map(({ col, item }) => `
            <div onclick="app.openDetail('${col}','${item.id}')" class="card-soft card-tap col gap-1 press">
              <div class="row-between gap-2">
                <span class="fw-bold text-sm truncate">${esc(item.title || item.name || item.text || 'Entry')}</span>
                <span class="text-xs text-muted shrink-0">${esc(fmtDate(item.createdAt))}</span>
              </div>
              <div class="text-xs text-muted clamp-2">${esc(item.body || item.hook || item.beats || item.text || (item.threads || []).map((t) => t.text).join(' · '))}</div>
            </div>`).join('');
  },

  async runAskBank() {
    const q = ($('searchInput')?.value || ui.searchQuery || '').trim();
    if (!q) return;
    ui.searchQuery = q;
    ui.searchLoading = true;
    renderSearchModal();
    try {
      ui.searchAI = await askMyBank(q);
    } catch (err) {
      showToast(err.message);
    }
    ui.searchLoading = false;
    renderSearchModal();
  },

  openSettings() {
    const s = store.state.settings;
    const trash = store.getTrash();
    const nudge = store.needsBackupNudge();
    openModal(`
      <div class="col gap-3">
        <div class="row-between">
          <span class="fw-bold text-base">Settings</span>
          <button onclick="app.closeModal(true)" class="icon-btn press" style="width:32px;height:32px">${IC.x}</button>
        </div>

        ${nudge ? `<div class="card-warn text-xs"><b>Backup nudge:</b> You have ${store.getTotalActiveCount()} entries and no backup in 14+ days. Export JSON or connect Gist below.</div>` : ''}

        <div class="col gap-2">
          <label class="field-label">Gemini API Key</label>
          <div class="row gap-1">
            <input id="setApiKey" type="password" value="${esc(s.apiKey)}" placeholder="AIza..." class="field field-sm flex-1" />
            <button onclick="app.testApi()" class="btn btn-soft btn-sm press">Test</button>
          </div>
          <div id="apiTestOut" class="text-xs text-muted"></div>
        </div>

        <div class="col gap-2 sep">
          <label class="field-label">Appearance</label>
          <div class="seg">
            ${[['system', 'System'], ['light', 'Stone Light'], ['dark', 'Obsidian Dark']].map(([id, lbl]) => `
              <button onclick="app.setTheme('${id}')" class="seg-btn ${s.theme === id ? 'active' : ''}">${lbl}</button>
            `).join('')}
          </div>
        </div>

        <div class="col gap-2 sep">
          <label class="field-label">Voice &amp; Wit Calibration</label>
          <div class="row-wrap gap-1">
            ${VOICE_STYLES.map((v) => `
              <button onclick="app.setVoiceStyle('${v.id}')" class="pill ${s.voiceStyle === v.id ? 'active' : ''} press">${esc(v.label)}</button>
            `).join('')}
          </div>
          <label class="row-between card-soft text-xs mt-1" style="cursor:pointer">
            <span><b>Expressive AI Voice</b> (Walk Mode &amp; Briefings)<br/><span class="text-muted">Uses Gemini TTS (~$0.003/10s); falls back offline</span></span>
            <input type="checkbox" ${s.expressiveVoice ? 'checked' : ''} onchange="app.toggleExpressiveVoice(this.checked)" />
          </label>
        </div>

        <div class="col gap-2 sep">
          <span class="section-kicker">Private GitHub Gist Two-Way Sync</span>
          <input id="setGistToken" type="password" value="${esc(s.gistToken)}" placeholder="GitHub Personal Access Token (gist scope)" class="field field-sm" />
          <input id="setGistId" type="text" value="${esc(s.gistId)}" placeholder="Gist ID (auto-filled on first sync)" class="field field-sm" />
          <div class="grid-2 gap-1">
            <button onclick="app.syncGistNow()" class="btn btn-soft btn-sm press">Sync Now</button>
            <button onclick="app.pullGistNow()" class="btn btn-soft btn-sm press">Pull &amp; Merge</button>
          </div>
          ${s.lastSync ? `<div class="text-xs text-muted">Last synced: ${esc(fmtDate(s.lastSync))}</div>` : ''}
        </div>

        <div class="col gap-2 sep">
          <span class="section-kicker">Backups &amp; Recovery</span>
          <div class="grid-3 gap-1">
            <button onclick="app.exportJSON()" class="btn btn-soft btn-sm press">JSON</button>
            <button onclick="app.exportMD()" class="btn btn-soft btn-sm press">Markdown</button>
            <label class="btn btn-soft btn-sm press" style="cursor:pointer">
              Import
              <input type="file" accept=".json" class="hidden" onchange="app.importBackupFile(this.files[0])" />
            </label>
          </div>
          <button onclick="app.recoverV3()" class="btn btn-warn-soft btn-sm w-full press">Scan &amp; Recover v3.2 Data</button>
        </div>

        <div class="col gap-2 sep">
          <span class="section-kicker">Privacy</span>
          <div class="row gap-1">
            <input id="setPin" type="password" inputmode="numeric" maxlength="4" value="${esc(s.pin)}" placeholder="4-digit PIN (auto-locks after 5m)" class="field field-sm flex-1" />
          </div>
          <label class="row-between text-xs" style="cursor:pointer">
            <span>Blur Journal text previews</span>
            <input id="setBlur" type="checkbox" ${s.blurJournal ? 'checked' : ''} />
          </label>
        </div>

        ${trash.length ? `
          <details class="acc sep">
            <summary class="text-xs fw-semi text-muted"><span>Trash (${trash.length} · kept 30 days)</span>${IC.chev}</summary>
            <div class="col gap-1 mt-2">
              ${trash.map(({ collection, item }) => `
                <div class="row-between card-soft text-xs">
                  <span class="truncate">${esc(item.title || item.name || item.text || 'Item')}</span>
                  <button onclick="app.restoreTrash('${collection}','${item.id}')" class="text-accent fw-bold press">Restore</button>
                </div>`).join('')}
            </div>
          </details>` : ''}

        <button onclick="app.saveSettings()" class="btn btn-primary w-full press">Save Settings</button>
        <div class="row gap-2 text-xs text-muted" style="justify-content:center">
          <img src="./flint-icon-192.png" alt="" class="spark-gif spark-sm" onerror="this.style.display='none'" />
          <span>Flint ${APP_VERSION} · Local-First IndexedDB</span>
        </div>
      </div>
    `);
  },

  async saveSettings() {
    store.state.settings.apiKey = ($('setApiKey')?.value || '').trim();
    store.state.settings.gistToken = ($('setGistToken')?.value || '').trim();
    store.state.settings.gistId = ($('setGistId')?.value || '').trim();
    store.state.settings.pin = ($('setPin')?.value || '').replace(/\D/g, '').slice(0, 4);
    store.state.settings.blurJournal = Boolean($('setBlur')?.checked);
    await store.save({ skipSync: true });
    forceCloseModal(false);
    showToast('Settings saved');
    if (store.state.settings.apiKey) processAIQueue();
  },

  async testApi() {
    store.state.settings.apiKey = ($('setApiKey')?.value || '').trim();
    await store.save({ skipSync: true, background: true });
    const out = $('apiTestOut');
    if (out) out.textContent = 'Testing connection...';
    const res = await testConnection();
    if (out) {
      out.className = `text-xs fw-semi ${res.ok ? 'text-ok' : 'text-danger'}`;
      out.textContent = res.ok ? `Connected (${res.model} · ${res.latencyMs}ms)` : res.error;
    }
  },

  async setTheme(pref) {
    store.state.settings.theme = pref;
    store.applyTheme(pref);
    await store.save({ skipSync: true, background: true });
    this.openSettings();
  },

  async setVoiceStyle(id) {
    store.state.settings.voiceStyle = id;
    await store.save({ skipSync: true, background: true });
    this.openSettings();
  },

  async toggleExpressiveVoice(val) {
    store.state.settings.expressiveVoice = Boolean(val);
    await store.save({ skipSync: true, background: true });
  },

  async syncGistNow() {
    store.state.settings.gistToken = ($('setGistToken')?.value || '').trim();
    store.state.settings.gistId = ($('setGistId')?.value || '').trim();
    await store.save({ skipSync: true, background: true });
    showToast('Syncing with GitHub Gist...');
    const res = await store.syncToGist();
    showToast(res.ok ? 'Synced cleanly' : `Sync failed: ${res.error}`);
    if (res.ok) this.openSettings();
  },

  async pullGistNow() {
    store.state.settings.gistToken = ($('setGistToken')?.value || '').trim();
    store.state.settings.gistId = ($('setGistId')?.value || '').trim();
    await store.save({ skipSync: true, background: true });
    showToast('Pulling from GitHub Gist...');
    const res = await store.pullFromGist();
    showToast(res.ok ? 'Merged remote archive' : `Pull failed: ${res.error}`);
    if (res.ok) { forceCloseModal(false); render(); }
  },

  async exportJSON() {
    const blob = new Blob([JSON.stringify(store.getSanitizedBackup(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `flint-backup-${localDateKey()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    store.state.settings.lastExport = Date.now();
    await store.save({ skipSync: true, background: true });
    showToast('JSON backup downloaded');
  },

  async exportMD() {
    const blob = new Blob([store.exportMarkdown()], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `flint-archive-${localDateKey()}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
    store.state.settings.lastExport = Date.now();
    await store.save({ skipSync: true, background: true });
    showToast('Markdown archive downloaded');
  },

  async importBackupFile(file) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      await store.importBackup(data);
      forceCloseModal(false);
      render();
      showToast('Backup imported & merged');
    } catch (_) {
      showToast('Invalid JSON backup file');
    }
  },

  async recoverV3() {
    const res = await store.recoverLegacyLocalStorage();
    if (res.recovered > 0) {
      forceCloseModal(false);
      render();
      showToast(`Recovered ${res.recovered} items from v3.2!`);
    } else {
      showToast(`No v3 data found. Keys: ${res.keys.join(', ') || 'none'}`);
    }
  },

  async restoreTrash(col, id) {
    await store.restoreItem(col, id);
    this.openSettings();
    showToast('Restored from Trash');
  }
};

// --- BOOT SEQUENCE ---
async function boot() {
  await store.init();

  const params = new URLSearchParams(location.search);
  const shared = [params.get('title'), params.get('text'), params.get('url')].filter(Boolean).join(' — ');
  if (shared) {
    ui.captureDraft = shared;
    sessionStorage.setItem('flint_draft', shared);
    history.replaceState({}, '', location.pathname);
  }
  if (['today', 'bank', 'spar'].includes(params.get('tab'))) ui.tab = params.get('tab');

  if (store.state.settings.pin) {
    $('pinOverlay').classList.remove('hidden');
    replaySparkVideo('pinSparkVideo');
    setTimeout(() => $('pinInput')?.focus(), 80);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      ui.hiddenAt = Date.now();
    } else if (store.state.settings.pin && ui.hiddenAt && (Date.now() - ui.hiddenAt > 5 * 60 * 1000)) {
      $('pinOverlay').classList.remove('hidden');
      replaySparkVideo('pinSparkVideo');
      setTimeout(() => $('pinInput')?.focus(), 50);
    }
  });

  window.addEventListener('popstate', () => {
    if (!ui.modalOpen) return;
    if (ui.modalDirty) {
      history.pushState({ flintModal: true }, '');
      ui.modalDiscardPrompt = true;
      refreshModalDirtyBar();
      return;
    }
    forceCloseModal(true);
  });

  store.subscribe((_, meta) => {
    updateHeaderChrome();
    if (meta?.background && isTypingInApp()) {
      ui.pendingRender = true;
      return;
    }
    render();
  });

  appView.addEventListener('focusout', () => {
    if (!ui.pendingRender) return;
    setTimeout(() => {
      if (ui.pendingRender && !isTypingInApp()) {
        ui.pendingRender = false;
        render();
      }
    }, 120);
  });

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (store.state.settings.theme === 'system') store.applyTheme('system');
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      if (reg.waiting) { ui.waitingWorker = reg.waiting; $('updateBanner').classList.remove('hidden'); }
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            ui.waitingWorker = nw;
            $('updateBanner').classList.remove('hidden');
          }
        });
      });
    }).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload());
  }

  render();

  setTimeout(async () => {
    if (!navigator.onLine) return;
    if (store.state.settings.gistToken) await store.pullFromGist({ silent: true });
    if (store.state.settings.apiKey) {
      await processAIQueue();
      await refillScenarioCache();
    }
  }, 900);
}

boot();
