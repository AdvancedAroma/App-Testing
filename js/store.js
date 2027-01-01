export const APP_VERSION = 'v4.3';

const DB_NAME = 'WitAndBankDB';
const DB_VERSION = 2;
const STORE_NAME = 'kv';
const STATE_KEY = 'appState';
const TRASH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function defaultState() {
  return {
    version: APP_VERSION,
    stories: [],
    pitches: [],
    people: [],
    journal: [],
    vault: [],
    aiQueue: [],
    cachedScenarios: [],
    activeOuting: null,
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
      pin: '',
      blurJournal: false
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

  notify() {
    this.listeners.forEach((fn) => { try { fn(this.state); } catch (e) { console.error(e); } });
  }

  async openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async idbGet(key) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async idbSet(key, val) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).put(val, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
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
    this.notify();
    return this.state;
  }

  mergeDefaults(raw) {
    const base = defaultState();
    return {
      ...base,
      ...raw,
      version: APP_VERSION,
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
        const now = Date.now();
        const next = defaultState();
        next.settings.apiKey = old.settings?.apiKey || '';
        next.stories = (old.stories || []).map((s) => ({
          id: s.id || uid('st'), title: s.title || 'Untitled Story', hook: s.hook || '',
          beats: s.beats || s.body || '', punchline: s.punchline || '', trigger: s.trigger || '',
          crowd: s.crowd || 'Close Mates', tags: s.tags || [], toldTo: s.toldTo || [],
          retired: false, compression: { full: s.beats || '', tight: s.hook || '', oneLiner: s.punchline || '' },
          whisper: null, aiStatus: 'done', sr: s.sr || { interval: 1, ease: 2.5, due: now, reps: 0 },
          revisions: [], createdAt: s.createdAt || now, updatedAt: now, deletedAt: null
        }));
        next.pitches = (old.pitches || []).map((p) => ({
          id: p.id || uid('pt'), title: p.title || 'Untitled Note', source: p.source || '',
          hook: p.hook || p.oneLiner || '', takeaways: Array.isArray(p.takeaways) ? p.takeaways : (p.detail ? [p.detail] : []),
          trigger: p.trigger || '', tags: p.tags || [], whisper: null, aiStatus: 'done',
          sr: p.sr || { interval: 1, ease: 2.5, due: now, reps: 0 },
          revisions: [], createdAt: p.createdAt || now, updatedAt: now, deletedAt: null
        }));
        next.people = (old.people || []).map((per) => ({
          id: per.id || uid('pe'), name: per.name || 'Friend', context: per.context || '',
          threads: Array.isArray(per.threads) ? per.threads : (per.notes ? [per.notes] : []),
          tags: per.tags || [], createdAt: per.createdAt || now, updatedAt: now, deletedAt: null
        }));
        next.vault = (old.vault || old.quips || []).map((v) => ({
          id: v.id || uid('vq'), text: v.text || v.line || '', style: v.style || 'Deadpan',
          tags: v.tags || [], createdAt: v.createdAt || now, updatedAt: now, deletedAt: null
        }));
        return next;
      } catch (_) {}
    }
    return null;
  }

  async save({ skipSync = false } = {}) {
    this.recordActivityDay();
    await this.idbSet(STATE_KEY, this.state);
    this.notify();
    if (!skipSync && this.state.settings.gistToken) this.scheduleGistSync();
  }

  recordActivityDay() {
    const today = new Date().toISOString().slice(0, 10);
    const days = this.state.profile.activeDays || [];
    if (!days.includes(today)) {
      days.push(today);
      if (days.length > 30) days.splice(0, days.length - 30);
      this.state.profile.activeDays = days;
    }
  }

  getWeeklyMomentum() {
    const cutoff = Date.now() - 7 * 86400000;
    return (this.state.profile.activeDays || []).filter((d) => new Date(d).getTime() >= cutoff).length;
  }

  isEmptyBank() {
    return ['stories', 'pitches', 'people', 'journal', 'vault'].every((c) => !this.getActive(c).length);
  }

  getActive(col) {
    return (this.state[col] || []).filter((i) => !i.deletedAt);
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

  async addItem(col, data) {
    const now = Date.now();
    const item = { id: uid(col.slice(0, 2)), tags: [], revisions: [], createdAt: now, updatedAt: now, deletedAt: null, ...data };
    this.state[col].unshift(item);
    await this.save();
    return item;
  }

  async updateItem(col, id, patch, { saveRevision = true } = {}) {
    const list = this.state[col] || [];
    const idx = list.findIndex((i) => i.id === id);
    if (idx === -1) return null;
    const cur = list[idx];
    const snap = structuredClone(cur);
    delete snap.revisions;

    this.lastUndo = {
      label: 'Edit reverted',
      run: async () => { list[idx] = { ...snap, revisions: cur.revisions || [], updatedAt: Date.now() }; await this.save(); }
    };

    const revisions = Array.isArray(cur.revisions) ? [...cur.revisions] : [];
    if (saveRevision) {
      revisions.unshift({ savedAt: Date.now(), data: snap });
      if (revisions.length > 5) revisions.length = 5;
    }
    list[idx] = { ...cur, ...patch, revisions, updatedAt: Date.now() };
    await this.save();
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

  // --- Linked Memory Graph & Hall of Fame ---
  async ensurePerson(name, newThread = '') {
    const clean = (name || '').trim();
    if (!clean) return null;
    const existing = this.getActive('people').find((p) => p.name.toLowerCase() === clean.toLowerCase());
    if (existing) {
      if (newThread && !existing.threads.includes(newThread)) {
        await this.updateItem('people', existing.id, { threads: [newThread, ...existing.threads] }, { saveRevision: false });
      }
      return existing;
    }
    return this.addItem('people', { name: clean, context: '', threads: newThread ? [newThread] : [] });
  }

  async markStoryToldTo(storyId, personName) {
    const story = this.getActive('stories').find((s) => s.id === storyId);
    if (!story) return;
    const person = await this.ensurePerson(personName);
    if (!person) return;
    const toldTo = Array.from(new Set([...(story.toldTo || []), person.name]));
    await this.updateItem('stories', story.id, { toldTo }, { saveRevision: false });
  }

  // --- SM-2 Spaced Repetition ---
  async recordRecall(col, id, quality) {
    const item = this.getActive(col).find((i) => i.id === id);
    if (!item) return;
    const sr = item.sr || { interval: 1, ease: 2.5, due: Date.now(), reps: 0 };
    let { interval, ease, reps } = sr;
    if (quality < 3) { reps = 0; interval = 1; }
    else { reps += 1; interval = reps === 1 ? 1 : reps === 2 ? 6 : Math.round(interval * ease); }
    ease = Math.max(1.3, ease + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));
    await this.updateItem(col, id, { sr: { interval, ease, due: Date.now() + interval * 86400000, reps } }, { saveRevision: false });
  }

  // --- Scalable Local Ranker for "Ask My Bank" ---
  searchRelevant(query, limit = 12) {
    const terms = query.toLowerCase().split(/\W+/).filter((t) => t.length > 2);
    const scored = [];
    for (const col of ['journal', 'stories', 'pitches', 'people', 'vault']) {
      for (const item of this.getActive(col)) {
        const text = `${item.title || ''} ${item.name || ''} ${item.hook || ''} ${item.beats || ''} ${item.body || ''} ${item.text || ''} ${(item.takeaways || []).join(' ')} ${(item.threads || []).join(' ')} ${(item.tags || []).join(' ')}`.toLowerCase();
        let score = 0;
        for (const t of terms) {
          if (text.includes(t)) score += 2;
          if ((item.tags || []).some((tg) => tg.toLowerCase() === t)) score += 3;
        }
        score += Math.max(0, 1 - (Date.now() - (item.createdAt || 0)) / (365 * 86400000)) * 0.5;
        if (score > 0.5 || !terms.length) scored.push({ col, item, score });
      }
    }
    return scored.sort((a, b) => b.score - a.score).slice(0, limit);
  }

  // --- Safe Export (Strips Secrets & Audio Blobs) ---
  getSanitizedBackup() {
    const copy = structuredClone(this.state);
    copy.settings.apiKey = '';
    copy.settings.gistToken = '';
    copy.aiQueue = [];
    return copy;
  }

  async importBackup(remote) {
    for (const col of ['stories', 'pitches', 'people', 'journal', 'vault']) {
      const map = new Map();
      for (const item of (this.state[col] || [])) map.set(item.id, item);
      for (const item of (remote[col] || [])) {
        const local = map.get(item.id);
        if (!local || (item.updatedAt || 0) > (local.updatedAt || 0)) map.set(item.id, item);
      }
      this.state[col] = Array.from(map.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }
    if (remote.profile) {
      this.state.profile = { ...this.state.profile, ...remote.profile };
    }
    await this.save({ skipSync: true });
  }

  // --- Private GitHub Gist Auto-Sync ---
  scheduleGistSync() {
    clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => { this.syncToGist().catch(() => {}); }, 3000);
  }

  async syncToGist() {
    const token = (this.state.settings.gistToken || '').trim();
    if (!token) return { ok: false, error: 'No Gist token configured' };
    this.syncStatus = 'syncing';
    this.notify();
    try {
      const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' };
      const body = {
        description: 'Flint v4.3 Automatic Private Backup',
        public: false,
        files: { 'flint-backup.json': { content: JSON.stringify(this.getSanitizedBackup(), null, 2) } }
      };
      const gistId = (this.state.settings.gistId || '').trim();
      const res = await fetch(gistId ? `https://api.github.com/gists/${gistId}` : 'https://api.github.com/gists', {
        method: gistId ? 'PATCH' : 'POST', headers, body: JSON.stringify(body)
      });
      if (!res.ok) throw new Error(`GitHub HTTP ${res.status}`);
      const data = await res.json();
      this.state.settings.gistId = data.id;
      this.state.settings.lastSync = Date.now();
      this.syncStatus = 'synced';
      await this.save({ skipSync: true });
      return { ok: true, gistId: data.id };
    } catch (err) {
      this.syncStatus = 'error';
      this.notify();
      return { ok: false, error: err.message };
    }
  }

  async restoreFromGist() {
    const token = (this.state.settings.gistToken || '').trim();
    let gistId = (this.state.settings.gistId || '').trim();
    if (!token) return { ok: false, error: 'Enter your GitHub Gist token first.' };
    const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' };
    try {
      if (!gistId) {
        const listRes = await fetch('https://api.github.com/gists', { headers });
        if (!listRes.ok) throw new Error(`GitHub HTTP ${listRes.status}`);
        const found = (await listRes.json()).find(
          (g) => g.files?.['flint-backup.json'] || g.files?.['wit-and-bank-backup.json']
        );
        if (!found) throw new Error('No Flint backup Gist found.');
        gistId = found.id;
      }
      const res = await fetch(`https://api.github.com/gists/${gistId}`, { headers });
      if (!res.ok) throw new Error(`GitHub HTTP ${res.status}`);
      const files = (await res.json()).files || {};
      const content = (files['flint-backup.json'] || files['wit-and-bank-backup.json'])?.content;
      if (!content) throw new Error('Backup file missing in Gist.');
      await this.importBackup(JSON.parse(content));
      this.state.settings.gistId = gistId;
      this.state.settings.lastSync = Date.now();
      await this.save({ skipSync: true });
      return { ok: true, gistId };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }
}

export const store = new Store();
