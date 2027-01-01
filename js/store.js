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
