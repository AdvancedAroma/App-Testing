export const APP_VERSION = 'v4.7';

const DB_NAME = 'WitAndBankDB';
const DB_VERSION = 3;
const STORE_NAME = 'kv';
const AUDIO_STORE = 'audioBlobs';
const STATE_KEY = 'appState';
const TRASH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'from', 'with', 'what', 'did', 'about', 'entries', 'entry',
  'show', 'find', 'tell', 'that', 'this', 'have', 'been', 'were', 'into', 'your',
  'all', 'any', 'how', 'when', 'where', 'who', 'why', 'was', 'are', 'you', 'can',
  'get', 'log', 'logged', 'notes', 'note', 'stories', 'story', 'recaps', 'recap',
  'anything', 'something', 'during', 'in', 'on', 'at', 'to', 'of', 'my', 'me', 'i'
]);

const MONTHS = [
  ['january', 'jan'], ['february', 'feb'], ['march', 'mar'], ['april', 'apr'],
  ['may'], ['june', 'jun'], ['july', 'jul'], ['august', 'aug'],
  ['september', 'sept', 'sep'], ['october', 'oct'], ['november', 'nov'], ['december', 'dec']
];

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function localDateKey(ts = Date.now()) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function localMonthKey(ts = Date.now()) {
  return localDateKey(ts).slice(0, 7);
}

export function fmtDate(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function fmtMonthLabel(monthKey) {
  const [y, m] = String(monthKey).split('-').map(Number);
  if (!y || !m) return monthKey;
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

export function defaultSR() {
  return { interval: 1, ease: 2.5, due: Date.now() + 86400000, reps: 0 };
}

function normalizeThread(t) {
  if (t && typeof t === 'object' && typeof t.text === 'string') {
    return {
      id: t.id || uid('th'),
      text: t.text.trim(),
      date: t.date || localDateKey(),
      resolved: Boolean(t.resolved)
    };
  }
  const str = String(t || '').trim();
  if (!str) return null;
  return { id: uid('th'), text: str, date: localDateKey(), resolved: false };
}

function normalizePeopleList(list) {
  return (list || []).map((p) => ({
    ...p,
    threads: (p.threads || []).map(normalizeThread).filter(Boolean)
  }));
}

export function defaultState() {
  return {
    version: APP_VERSION,
    stories: [],
    pitches: [],
    people: [],
    journal: [],
    vault: [],
    staircase: [],
    aiQueue: [],
    cachedScenarios: [],
    dismissedRestoreBanner: false,
    profile: {
      crutches: {
        'Over-explaining': 0,
        'Filler words': 0,
        'Burying the lead': 0,
        'Playing it too safe': 0
      },
      witMuscles: {
        'Deadpan': 0,
        'Escalation': 0,
        'Callback': 0,
        'Warm Pivot': 0,
        'Self-Deprecation': 0
      },
      activeDays: []
    },
    settings: {
      apiKey: '',
      gistToken: '',
      gistId: '',
      lastSync: null,
      lastExport: null,
      pin: '',
      blurJournal: false,
      theme: 'system',
      voiceStyle: 'deadpan',
      expressiveVoice: false
    }
  };
}

class Store {
  constructor() {
    this.db = null;
    this.state = defaultState();
    this.listeners = new Set();
    this.lastUndo = null;
    this.syncTimer = null;
    this.syncStatus = 'idle';
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify(meta = {}) {
    this.listeners.forEach((fn) => { try { fn(this.state, meta); } catch (e) { console.error(e); } });
  }

  async openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
        if (!db.objectStoreNames.contains(AUDIO_STORE)) db.createObjectStore(AUDIO_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async idbGet(key, storeName = STORE_NAME) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async idbSet(key, val, storeName = STORE_NAME) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).put(val, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async idbDelete(key, storeName = STORE_NAME) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async saveAudioBlob(id, blob) {
    if (!this.db || !blob) return;
    await this.idbSet(id, blob, AUDIO_STORE);
  }

  async getAudioBlob(id) {
    if (!this.db || !id) return null;
    return this.idbGet(id, AUDIO_STORE);
  }

  async deleteAudioBlob(id) {
    if (!this.db || !id) return;
    await this.idbDelete(id, AUDIO_STORE).catch(() => {});
  }

  async init() {
    this.db = await this.openDB();
    if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});

    const saved = await this.idbGet(STATE_KEY);
    if (saved) {
      this.state = this.mergeDefaults(saved);
    } else {
      const migrated = this.tryMigrateV3();
      this.state = migrated ? this.mergeDefaults(migrated) : defaultState();
      await this.idbSet(STATE_KEY, this.state);
    }
    this.purgeOldTrash();
    this.applyTheme(this.state.settings.theme);
    this.notify({ source: 'init' });
    return this.state;
  }

  applyTheme(pref = 'system') {
    const val = ['system', 'light', 'dark'].includes(pref) ? pref : 'system';
    document.documentElement.dataset.theme = val;
    localStorage.setItem('flint_theme', val);
    const dark = val === 'dark' || (val === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const meta = document.getElementById('themeMeta');
    if (meta) meta.content = dark ? '#111110' : '#F5F4F0';
  }

  mergeDefaults(raw) {
    const base = defaultState();
    const cleanedQueue = (raw.aiQueue || []).map((j) => ({
      col: j.col, id: j.id, text: j.text || '', hasAudio: Boolean(j.hasAudio), createdAt: j.createdAt || Date.now()
    }));
    return {
      ...base,
      ...raw,
      version: APP_VERSION,
      people: normalizePeopleList(raw.people),
      staircase: Array.isArray(raw.staircase) ? raw.staircase : [],
      aiQueue: cleanedQueue,
      dismissedRestoreBanner: Boolean(raw.dismissedRestoreBanner),
      profile: {
        ...base.profile,
        ...(raw.profile || {}),
        crutches: { ...base.profile.crutches, ...(raw.profile?.crutches || {}) },
        witMuscles: { ...base.profile.witMuscles, ...(raw.profile?.witMuscles || {}) },
        activeDays: Array.isArray(raw.profile?.activeDays) ? raw.profile.activeDays : []
      },
      settings: { ...base.settings, ...(raw.settings || {}) }
    };
  }

  tryMigrateV3() {
    for (const key of ['witAndBankData', 'witBankData', 'wit_bank_v3', 'appData']) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const old = JSON.parse(raw);
        if (!old || typeof old !== 'object') continue;
        return this.convertLegacyObject(old);
      } catch (_) {}
    }
    return null;
  }

  convertLegacyObject(old) {
    const now = Date.now();
    const next = defaultState();
    next.settings.apiKey = old.settings?.apiKey || '';
    next.stories = (old.stories || []).map((s) => ({
      id: s.id || uid('st'), title: s.title || 'Untitled Story', hook: s.hook || '',
      beats: s.beats || s.body || '', punchline: s.punchline || '', trigger: s.trigger || '',
      crowd: s.crowd || 'Close Mates', tags: s.tags || [], retired: false,
      rawTranscript: s.rawTranscript || '',
      compression: { full: s.beats || '', tight: s.hook || '', oneLiner: s.punchline || '' },
      whisper: null, aiStatus: 'done', sr: s.sr || defaultSR(),
      revisions: [], createdAt: s.createdAt || now, updatedAt: now, deletedAt: null
    }));
    next.pitches = (old.pitches || []).map((p) => ({
      id: p.id || uid('pt'), title: p.title || 'Untitled Note', source: p.source || '',
      hook: p.hook || p.oneLiner || '', dropInAngle: p.dropInAngle || '',
      takeaways: Array.isArray(p.takeaways) ? p.takeaways : (p.detail ? [p.detail] : []),
      trigger: p.trigger || '', tags: p.tags || [], rawTranscript: '', whisper: null, aiStatus: 'done',
      sr: p.sr || defaultSR(), revisions: [], createdAt: p.createdAt || now, updatedAt: now, deletedAt: null
    }));
    next.people = normalizePeopleList((old.people || []).map((per) => ({
      id: per.id || uid('pe'), name: per.name || 'Friend', context: per.context || '',
      threads: Array.isArray(per.threads) ? per.threads : (per.notes ? [per.notes] : []),
      tags: per.tags || [], createdAt: per.createdAt || now, updatedAt: now, deletedAt: null
    })));
    next.journal = (old.journal || []).map((j) => ({
      id: j.id || uid('jn'), title: j.title || 'Daily Recap', body: j.body || j.text || '',
      rawTranscript: '', tags: j.tags || [], extractions: [], aiStatus: 'done',
      revisions: [], createdAt: j.createdAt || now, updatedAt: now, deletedAt: null
    }));
    next.vault = (old.vault || old.quips || []).map((v) => ({
      id: v.id || uid('vq'), text: v.text || v.line || '', style: v.style || 'Deadpan',
      pinnedSOS: false, tags: v.tags || [], createdAt: v.createdAt || now, updatedAt: now, deletedAt: null
    }));
    return next;
  }

  async save({ skipSync = false, background = false } = {}) {
    this.recordActivityDay();
    await this.idbSet(STATE_KEY, this.state);
    this.notify({ background });
    if (!skipSync && this.state.settings.gistToken) this.scheduleGistSync();
  }

  recordActivityDay() {
    const today = localDateKey();
    const days = this.state.profile.activeDays || [];
    if (!days.includes(today)) {
      days.push(today);
      days.sort();
      if (days.length > 60) days.splice(0, days.length - 60);
      this.state.profile.activeDays = days;
    }
  }

  getWeeklyMomentum() {
    const valid = new Set();
    for (let i = 0; i < 7; i++) valid.add(localDateKey(Date.now() - i * 86400000));
    return (this.state.profile.activeDays || []).filter((d) => valid.has(d)).length;
  }

  getTotalActiveCount() {
    return ['stories', 'pitches', 'people', 'journal', 'vault'].reduce((n, c) => n + this.getActive(c).length, 0);
  }

  isEmptyBank() {
    return this.getTotalActiveCount() === 0;
  }

  needsBackupNudge() {
    if (this.getTotalActiveCount() < 5) return false;
    const last = Math.max(this.state.settings.lastSync || 0, this.state.settings.lastExport || 0);
    return !last || (Date.now() - last > 14 * 86400000);
  }

  getActive(col) {
    return (this.state[col] || []).filter((i) => !i.deletedAt);
  }

  getTopTags(limit = 20) {
    const counts = new Map();
    for (const col of ['journal', 'stories', 'pitches', 'people', 'vault']) {
      for (const item of this.getActive(col)) {
        for (const t of (item.tags || [])) {
          const clean = String(t).toLowerCase().replace(/^#/, '').trim();
          if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
        }
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([tag]) => tag);
  }

  getJournalMonths() {
    const set = new Set(this.getActive('journal').map((j) => localMonthKey(j.createdAt)));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }

  getMemorySpark() {
    const cutoff = Date.now() - 7 * 86400000;
    const pool = [
      ...this.getActive('stories').filter((s) => !s.retired).map((item) => ({ col: 'stories', item })),
      ...this.getActive('pitches').map((item) => ({ col: 'pitches', item })),
      ...this.getActive('journal').map((item) => ({ col: 'journal', item }))
    ];
    if (pool.length < 3) return null;
    const older = pool.filter((x) => (x.item.createdAt || 0) < cutoff);
    const list = older.length ? older : pool;
    const daySeed = Number(localDateKey().replace(/-/g, ''));
    return list[daySeed % list.length];
  }

  getTrash() {
    const out = [];
    for (const col of ['stories', 'pitches', 'people', 'journal', 'vault']) {
      for (const item of (this.state[col] || [])) {
        if (item.deletedAt) out.push({ collection: col, item });
      }
    }
    return out.sort((a, b) => b.item.deletedAt - a.item.deletedAt);
  }

  async addItem(col, data, opts = {}) {
    const now = Date.now();
    const item = { id: uid(col.slice(0, 2)), tags: [], revisions: [], createdAt: now, updatedAt: now, deletedAt: null, ...data };
    this.state[col].unshift(item);
    await this.save(opts);
    return item;
  }

  async updateItem(col, id, patch, { saveRevision = true, background = false } = {}) {
    const list = this.state[col] || [];
    const idx = list.findIndex((i) => i.id === id);
    if (idx === -1) return null;
    const cur = list[idx];
    const snap = structuredClone(cur);
    delete snap.revisions;

    if (!background) {
      this.lastUndo = {
        label: 'Edit reverted',
        run: async () => { list[idx] = { ...snap, revisions: cur.revisions || [], updatedAt: Date.now() }; await this.save(); }
      };
    }

    const revisions = Array.isArray(cur.revisions) ? [...cur.revisions] : [];
    if (saveRevision) {
      revisions.unshift({ savedAt: Date.now(), data: snap });
      if (revisions.length > 5) revisions.length = 5;
    }
    list[idx] = { ...cur, ...patch, revisions, updatedAt: Date.now() };
    await this.save({ background });
    return list[idx];
  }

  async revertRevision(col, id, revIndex) {
    const list = this.state[col] || [];
    const idx = list.findIndex((i) => i.id === id);
    if (idx === -1 || !list[idx].revisions?.[revIndex]) return null;
    const rev = list[idx].revisions[revIndex];
    list[idx] = { ...rev.data, revisions: list[idx].revisions, updatedAt: Date.now() };
    await this.save();
    return list[idx];
  }

  async softDelete(col, id) {
    const item = (this.state[col] || []).find((i) => i.id === id);
    if (!item) return;
    item.deletedAt = Date.now();
    item.updatedAt = Date.now();
    this.lastUndo = {
      label: 'Restored',
      run: async () => { item.deletedAt = null; item.updatedAt = Date.now(); await this.save(); }
    };
    await this.save();
  }

  async restoreItem(col, id) {
    const item = (this.state[col] || []).find((i) => i.id === id);
    if (!item) return;
    item.deletedAt = null;
    item.updatedAt = Date.now();
    await this.save();
  }

  async undoLast() {
    if (!this.lastUndo) return false;
    const fn = this.lastUndo;
    this.lastUndo = null;
    await fn.run();
    return fn.label;
  }

  purgeOldTrash() {
    const cutoff = Date.now() - TRASH_TTL_MS;
    for (const col of ['stories', 'pitches', 'people', 'journal', 'vault']) {
      this.state[col] = (this.state[col] || []).filter((i) => !i.deletedAt || i.deletedAt > cutoff);
    }
  }

  // --- People Memory Graph (Resolvable, Auto-Dated Threads + Merge) ---
  async ensurePerson(name, newThread = '', { background = false } = {}) {
    const clean = (name || '').trim();
    if (!clean) return null;
    const threadText = (newThread || '').trim();
    const existing = this.getActive('people').find((p) => p.name.toLowerCase() === clean.toLowerCase());
    if (existing) {
      if (threadText && !existing.threads.some((t) => t.text.toLowerCase() === threadText.toLowerCase())) {
        const nextThread = { id: uid('th'), text: threadText, date: localDateKey(), resolved: false };
        await this.updateItem('people', existing.id, { threads: [nextThread, ...existing.threads] }, { saveRevision: false, background });
      }
      return existing;
    }
    const threads = threadText ? [{ id: uid('th'), text: threadText, date: localDateKey(), resolved: false }] : [];
    return this.addItem('people', { name: clean, context: '', threads }, { background });
  }

  async addPersonThread(personId, text) {
    const p = this.getActive('people').find((x) => x.id === personId);
    const clean = (text || '').trim();
    if (!p || !clean) return;
    const next = { id: uid('th'), text: clean, date: localDateKey(), resolved: false };
    await this.updateItem('people', personId, { threads: [next, ...(p.threads || [])] }, { saveRevision: false });
  }

  async togglePersonThread(personId, threadId) {
    const p = this.getActive('people').find((x) => x.id === personId);
    if (!p) return;
    const threads = (p.threads || []).map((t) => (t.id === threadId ? { ...t, resolved: !t.resolved } : t));
    await this.updateItem('people', personId, { threads }, { saveRevision: false });
  }

  async mergePeople(sourceId, targetId) {
    if (!sourceId || !targetId || sourceId === targetId) return false;
    const src = this.getActive('people').find((p) => p.id === sourceId);
    const dst = this.getActive('people').find((p) => p.id === targetId);
    if (!src || !dst) return false;

    const existingTexts = new Set((dst.threads || []).map((t) => t.text.toLowerCase()));
    const mergedThreads = [...(dst.threads || [])];
    for (const t of (src.threads || [])) {
      if (!existingTexts.has(t.text.toLowerCase())) mergedThreads.push(t);
    }
    const mergedTags = Array.from(new Set([...(dst.tags || []), ...(src.tags || [])]));
    const mergedContext = [dst.context, src.context].filter(Boolean).join(' · ');

    await this.updateItem('people', targetId, { threads: mergedThreads, tags: mergedTags, context: mergedContext }, { saveRevision: true });
    await this.softDelete('people', sourceId);
    return true;
  }

  async togglePinSOS(vaultId) {
    const item = this.getActive('vault').find((v) => v.id === vaultId);
    if (!item) return;
    await this.updateItem('vault', vaultId, { pinnedSOS: !item.pinnedSOS }, { saveRevision: false });
  }

  async addStaircase(setup, bestLine = '') {
    const clean = (setup || '').trim();
    if (!clean) return null;
    const existing = this.getActive('staircase').find((s) => s.setup.toLowerCase() === clean.toLowerCase());
    if (existing) {
      if (bestLine) await this.updateItem('staircase', existing.id, { bestLine }, { saveRevision: false });
      return existing;
    }
    return this.addItem('staircase', { setup: clean, bestLine, category: 'My Froze Moments' });
  }

  // --- SM-2 Spaced Repetition ---
  async recordRecall(col, id, quality) {
    const item = this.getActive(col).find((i) => i.id === id);
    if (!item) return;
    const sr = item.sr || defaultSR();
    let { interval, ease, reps } = sr;
    if (quality < 3) { reps = 0; interval = 1; }
    else { reps += 1; interval = reps === 1 ? 1 : reps === 2 ? 6 : Math.round(interval * ease); }
    ease = Math.max(1.3, ease + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));
    await this.updateItem(col, id, { sr: { interval, ease, due: Date.now() + interval * 86400000, reps } }, { saveRevision: false });
  }

  // --- Date-Aware Local Search & "Ask My Bank" Ranker ---
  parseDateFilter(q) {
    const now = new Date();
    const filter = { month: null, year: null, minTs: null, maxTs: null, dateWords: new Set() };
    const tokens = q.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

    for (let m = 0; m < MONTHS.length; m++) {
      for (const alias of MONTHS[m]) {
        if (tokens.includes(alias)) {
          filter.month = m;
          filter.dateWords.add(alias);
        }
      }
    }
    const yearMatch = q.match(/\b(202[0-9]|203[0-5])\b/);
    if (yearMatch) {
      filter.year = Number(yearMatch[1]);
      filter.dateWords.add(yearMatch[1]);
    }
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (q.includes('today')) {
      filter.minTs = startOfToday;
      filter.maxTs = startOfToday + 86400000 - 1;
      filter.dateWords.add('today');
    } else if (q.includes('yesterday')) {
      filter.minTs = startOfToday - 86400000;
      filter.maxTs = startOfToday - 1;
      filter.dateWords.add('yesterday');
    } else if (q.includes('this week')) {
      filter.minTs = startOfToday - 6 * 86400000;
      filter.dateWords.add('week');
    } else if (q.includes('last week')) {
      filter.minTs = startOfToday - 14 * 86400000;
      filter.maxTs = startOfToday - 6 * 86400000;
      filter.dateWords.add('last');
      filter.dateWords.add('week');
    } else if (q.includes('this month')) {
      filter.month = now.getMonth();
      filter.year = now.getFullYear();
      filter.dateWords.add('month');
    } else if (q.includes('last month')) {
      const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      filter.month = lm.getMonth();
      filter.year = lm.getFullYear();
      filter.dateWords.add('last');
      filter.dateWords.add('month');
    }
    filter.active = filter.month !== null || filter.year !== null || filter.minTs !== null;
    return filter;
  }

  searchRelevant(query, limit = 25) {
    const q = (query || '').toLowerCase().trim();
    const df = this.parseDateFilter(q);
    const terms = q
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 2 && !STOP_WORDS.has(t) && !df.dateWords.has(t));

    const scored = [];
    for (const col of ['journal', 'stories', 'pitches', 'people', 'vault']) {
      for (const item of this.getActive(col)) {
        const ts = item.createdAt || 0;
        const dt = new Date(ts);

        if (df.active) {
          if (df.month !== null && dt.getMonth() !== df.month) continue;
          if (df.year !== null && dt.getFullYear() !== df.year) continue;
          if (df.minTs !== null && ts < df.minTs) continue;
          if (df.maxTs !== null && ts > df.maxTs) continue;
        }

        const dateTokens = [
          dt.toLocaleDateString('en-US', { month: 'long' }),
          dt.toLocaleDateString('en-US', { month: 'short' }),
          dt.toLocaleDateString('en-US', { weekday: 'long' }),
          String(dt.getFullYear()),
          localDateKey(ts)
        ].join(' ').toLowerCase();

        const threadText = (item.threads || []).map((t) => (typeof t === 'string' ? t : t.text)).join(' ');
        const text = `${item.title || ''} ${item.name || ''} ${item.source || ''} ${item.hook || ''} ${item.beats || ''} ${item.body || ''} ${item.text || ''} ${item.dropInAngle || ''} ${(item.takeaways || []).join(' ')} ${threadText} ${(item.tags || []).join(' ')} ${dateTokens}`.toLowerCase();

        let score = df.active ? 5 : 0;
        let termHits = 0;
        for (const t of terms) {
          if (text.includes(t)) { score += 2.5; termHits++; }
          if ((item.tags || []).some((tg) => tg.toLowerCase() === t)) score += 3;
          if ((item.title || item.name || '').toLowerCase().includes(t)) score += 2;
        }

        if (terms.length > 0 && termHits === 0 && !df.active) continue;
        score += Math.max(0, 1 - (Date.now() - ts) / (365 * 86400000)) * 0.4;
        scored.push({ col, item, score });
      }
    }
    return scored
      .sort((a, b) => (b.score - a.score) || ((b.item.createdAt || 0) - (a.item.createdAt || 0)))
      .slice(0, limit);
  }

  // --- Safe Export (JSON + Readable Markdown) & Proper Merge ---
  getSanitizedBackup() {
    const copy = structuredClone(this.state);
    copy.settings.apiKey = '';
    copy.settings.gistToken = '';
    copy.aiQueue = [];
    return copy;
  }

  exportMarkdown() {
    const lines = [`# Flint Archive — Exported ${fmtDate(Date.now())}`, ''];
    const addSec = (title, items, fmt) => {
      if (!items.length) return;
      lines.push(`## ${title} (${items.length})`, '');
      for (const it of items) lines.push(fmt(it), '');
    };
    addSec('Daily Recaps', this.getActive('journal'), (j) =>
      `### ${j.title || 'Recap'} — ${fmtDate(j.createdAt)}\n${j.body || ''}${(j.tags || []).length ? `\n*Tags: ${j.tags.map((t) => '#' + t).join(' ')}*` : ''}`
    );
    addSec('Stories', this.getActive('stories'), (s) =>
      `### ${s.title} (${fmtDate(s.createdAt)})${s.retired ? ' [Hall of Fame]' : ''}\n${s.trigger ? `**Cue:** ${s.trigger}\n` : ''}${s.hook ? `**Hook:** ${s.hook}\n` : ''}${s.beats || ''}${s.compression?.oneLiner ? `\n**1-Liner:** ${s.compression.oneLiner}` : ''}`
    );
    addSec('Notes & Learnings', this.getActive('pitches'), (p) =>
      `### ${p.title}${p.source ? ` — ${p.source}` : ''} (${fmtDate(p.createdAt)})\n${p.hook ? `**Hook:** ${p.hook}\n` : ''}${p.dropInAngle ? `**Drop-In:** ${p.dropInAngle}\n` : ''}${(p.takeaways || []).map((t) => `- ${t}`).join('\n')}`
    );
    addSec('People', this.getActive('people'), (p) => {
      const open = (p.threads || []).filter((t) => !t.resolved).map((t) => `- [ ] (${t.date}) ${t.text}`);
      const done = (p.threads || []).filter((t) => t.resolved).map((t) => `- [x] (${t.date}) ${t.text}`);
      return `### ${p.name}\n${[...open, ...done].join('\n') || '*(No threads)*'}`;
    });
    addSec('Pocket Quips', this.getActive('vault'), (v) =>
      `- "${v.text}" *(${v.style || 'Deadpan'}, ${fmtDate(v.createdAt)})*${v.pinnedSOS ? ' [SOS]' : ''}`
    );
    addSec('Staircase Wit ("I Froze Here")', this.getActive('staircase'), (s) =>
      `- **Setup:** ${s.setup}${s.bestLine ? `\n  - **Best Comeback:** ${s.bestLine}` : ''}`
    );
    return lines.join('\n');
  }

  mergeRemoteState(remote) {
    if (!remote || typeof remote !== 'object') return;
    for (const col of ['stories', 'pitches', 'people', 'journal', 'vault', 'staircase']) {
      const map = new Map();
      for (const item of (this.state[col] || [])) map.set(item.id, item);
      for (const item of (remote[col] || [])) {
        const local = map.get(item.id);
        if (!local || (item.updatedAt || 0) > (local.updatedAt || 0)) map.set(item.id, item);
      }
      const merged = Array.from(map.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      this.state[col] = col === 'people' ? normalizePeopleList(merged) : merged;
    }
    if (remote.profile) {
      const days = new Set([...(this.state.profile.activeDays || []), ...(remote.profile.activeDays || [])]);
      this.state.profile.activeDays = Array.from(days).sort().slice(-60);
      for (const key of Object.keys(this.state.profile.witMuscles)) {
        this.state.profile.witMuscles[key] = Math.max(
          this.state.profile.witMuscles[key] || 0,
          remote.profile.witMuscles?.[key] || 0
        );
      }
      for (const key of Object.keys(this.state.profile.crutches)) {
        this.state.profile.crutches[key] = Math.max(
          this.state.profile.crutches[key] || 0,
          remote.profile.crutches?.[key] || 0
        );
      }
    }
  }

  async importBackup(remote) {
    this.mergeRemoteState(remote);
    await this.save({ skipSync: true });
  }

  async recoverLegacyLocalStorage() {
    const keys = Object.keys(localStorage);
    let recovered = 0;
    for (const key of keys) {
      try {
        const old = JSON.parse(localStorage.getItem(key));
        if (!old || typeof old !== 'object') continue;
        const hasData = ['stories', 'pitches', 'people', 'vault', 'quips', 'journal'].some(
          (k) => Array.isArray(old[k]) && old[k].length > 0
        );
        if (!hasData && !old.settings?.apiKey) continue;
        const converted = this.convertLegacyObject(old);
        if (!this.state.settings.apiKey && converted.settings.apiKey) {
          this.state.settings.apiKey = converted.settings.apiKey;
        }
        recovered += converted.stories.length + converted.pitches.length + converted.people.length + converted.journal.length + converted.vault.length;
        await this.importBackup(converted);
      } catch (_) {}
    }
    return { recovered, keys };
  }

  // --- Safe Two-Way Private GitHub Gist Sync (Fetch -> Merge -> Patch) ---
  scheduleGistSync() {
    clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => { this.syncToGist().catch(() => {}); }, 3500);
  }

  async findBackupGistId(headers) {
    const listRes = await fetch('https://api.github.com/gists', { headers });
    if (!listRes.ok) throw new Error(`GitHub HTTP ${listRes.status}`);
    const found = (await listRes.json()).find(
      (g) => g.files?.['flint-backup.json'] || g.files?.['wit-and-bank-backup.json']
    );
    return found?.id || '';
  }

  async pullFromGist({ silent = false } = {}) {
    const token = (this.state.settings.gistToken || '').trim();
    if (!token) return { ok: false, error: 'Enter your GitHub Gist token first.' };
    const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' };
    try {
      let gistId = (this.state.settings.gistId || '').trim();
      if (!gistId) gistId = await this.findBackupGistId(headers);
      if (!gistId) return { ok: false, error: 'No Flint backup Gist found.' };
      const res = await fetch(`https://api.github.com/gists/${gistId}`, { headers });
      if (!res.ok) throw new Error(`GitHub HTTP ${res.status}`);
      const files = (await res.json()).files || {};
      const content = (files['flint-backup.json'] || files['wit-and-bank-backup.json'])?.content;
      if (!content) throw new Error('Backup file missing in Gist.');
      this.mergeRemoteState(JSON.parse(content));
      this.state.settings.gistId = gistId;
      this.state.settings.lastSync = Date.now();
      this.syncStatus = 'synced';
      await this.save({ skipSync: true, background: silent });
      return { ok: true, gistId };
    } catch (err) {
      if (!silent) { this.syncStatus = 'error'; this.notify({ background: true }); }
      return { ok: false, error: err.message };
    }
  }

  async syncToGist() {
    const token = (this.state.settings.gistToken || '').trim();
    if (!token) return { ok: false, error: 'No Gist token configured' };
    this.syncStatus = 'syncing';
    this.notify({ background: true });
    try {
      const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' };
      let gistId = (this.state.settings.gistId || '').trim();
      if (!gistId) gistId = await this.findBackupGistId(headers).catch(() => '');

      // Fetch & merge remote first so another device's edits are never overwritten
      if (gistId) {
        const pullRes = await fetch(`https://api.github.com/gists/${gistId}`, { headers });
        if (pullRes.ok) {
          const files = (await pullRes.json()).files || {};
          const raw = (files['flint-backup.json'] || files['wit-and-bank-backup.json'])?.content;
          if (raw) { try { this.mergeRemoteState(JSON.parse(raw)); } catch (_) {} }
        }
      }

      const body = {
        description: `Flint ${APP_VERSION} Automatic Private Backup`,
        public: false,
        files: { 'flint-backup.json': { content: JSON.stringify(this.getSanitizedBackup(), null, 2) } }
      };
      const res = await fetch(gistId ? `https://api.github.com/gists/${gistId}` : 'https://api.github.com/gists', {
        method: gistId ? 'PATCH' : 'POST', headers, body: JSON.stringify(body)
      });
      if (!res.ok) throw new Error(`GitHub HTTP ${res.status}`);
      const data = await res.json();
      this.state.settings.gistId = data.id;
      this.state.settings.lastSync = Date.now();
      this.syncStatus = 'synced';
      await this.save({ skipSync: true, background: true });
      return { ok: true, gistId: data.id };
    } catch (err) {
      this.syncStatus = 'error';
      this.notify({ background: true });
      return { ok: false, error: err.message };
    }
  }
}

export const store = new Store();
