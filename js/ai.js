import { store, localDateKey, fmtDate, fmtMonthLabel } from './store.js';
import { PARTNER_PERSONAS, VOICE_STYLES } from './data.js';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const FAST_MODELS = ['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash'];
const DEEP_MODELS = ['gemini-helium', 'gemini-2.5-flash'];
const TTS_MODEL = 'gemini-3.8-flash-lite-tts';

let queueRunning = false;
let activeAudioEl = null;
let sharedAudioCtx = null;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function getApiKey() {
  return (store.state.settings.apiKey || '').trim();
}

function getVoiceStylePrompt() {
  const id = store.state.settings.voiceStyle || 'deadpan';
  const style = VOICE_STYLES.find((v) => v.id === id) || VOICE_STYLES[0];
  const sampleQuips = store.getActive('vault').slice(0, 4).map((q) => `"${q.text}"`).join(' | ');
  return `User Voice Style: ${style.label} — ${style.prompt}${sampleQuips ? ` Examples of lines they like: ${sampleQuips}` : ''}`;
}

function getPersona(personaId) {
  return PARTNER_PERSONAS.find((p) => p.id === personaId) || PARTNER_PERSONAS[0];
}

function getTodayContext() {
  const now = new Date();
  return `Today's local date: ${now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} (${localDateKey()}).`;
}

function parseJSONSafe(raw) {
  if (!raw) throw new Error('Empty AI response');
  const trimmed = raw.trim();
  try { return JSON.parse(trimmed); } catch (_) {}
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    try { return JSON.parse(fenced[1].trim()); } catch (_) {}
  }
  const firstObj = trimmed.indexOf('{');
  const lastObj = trimmed.lastIndexOf('}');
  if (firstObj !== -1 && lastObj > firstObj) {
    try { return JSON.parse(trimmed.slice(firstObj, lastObj + 1)); } catch (_) {}
  }
  const firstArr = trimmed.indexOf('[');
  const lastArr = trimmed.lastIndexOf(']');
  if (firstArr !== -1 && lastArr > firstArr) {
    try { return JSON.parse(trimmed.slice(firstArr, lastArr + 1)); } catch (_) {}
  }
  throw new Error('Could not parse structured AI response');
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Failed to read audio clip'));
    reader.readAsDataURL(blob);
  });
}

function supportsThinkingLevel(model) {
  return model.includes('helium') || model.includes('gemini-3') || model.includes('gemini-4');
}

async function callGemini({
  tier = 'fast',
  thinkingLevel = 'low',
  prompt,
  systemInstruction = '',
  audioBlob = null,
  expectJson = true,
  timeoutMs = 24000
}) {
  const apiKey = getApiKey();
  if (!apiKey) throw new Error('Add your Gemini API key in Settings first.');

  const parts = [{ text: prompt }];
  if (audioBlob) {
    const b64 = await blobToBase64(audioBlob);
    const mimeType = (audioBlob.type || 'audio/webm').split(';')[0];
    parts.push({ inlineData: { mimeType, data: b64 } });
  }

  const models = tier === 'deep' ? DEEP_MODELS : FAST_MODELS;
  let lastErr = new Error('AI request failed');

  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const generationConfig = {};
        if (expectJson) generationConfig.responseMimeType = 'application/json';
        if (thinkingLevel && supportsThinkingLevel(model) && attempt === 0) {
          generationConfig.thinkingConfig = { thinkingLevel };
        }

        const body = {
          contents: [{ role: 'user', parts }],
          generationConfig
        };
        if (systemInstruction) {
          body.systemInstruction = { parts: [{ text: systemInstruction }] };
        }

        const res = await fetch(`${API_BASE}/${model}:generateContent`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: JSON.stringify(body),
          signal: controller.signal
        });
        clearTimeout(timer);

        if (res.status === 429) {
          lastErr = new Error('RATE_LIMIT');
          if (attempt === 0) {
            await sleep(2200);
            continue;
          }
          break;
        }

        if (res.status === 401 || res.status === 403) {
          throw new Error('Gemini API key was rejected. Check Settings.');
        }

        if (res.status === 404 || res.status === 400) {
          const errJson = await res.json().catch(() => ({}));
          const msg = errJson?.error?.message || `HTTP ${res.status}`;
          lastErr = new Error(msg);
          if (res.status === 400 && attempt === 0 && generationConfig.thinkingConfig) {
            continue;
          }
          break;
        }

        if (!res.ok) {
          lastErr = new Error(`Gemini HTTP ${res.status}`);
          break;
        }

        const data = await res.json();
        const text = (data?.candidates?.[0]?.content?.parts || [])
          .filter((p) => typeof p.text === 'string' && !p.thought)
          .map((p) => p.text)
          .join('')
          .trim();

        if (!text) {
          lastErr = new Error('Empty response from Gemini');
          break;
        }
        return expectJson ? parseJSONSafe(text) : text;
      } catch (err) {
        clearTimeout(timer);
        if (err.name === 'AbortError') {
          lastErr = new Error('AI timed out. Try again.');
          break;
        }
        if (err.message.includes('API key was rejected')) throw err;
        lastErr = err;
        if (attempt === 0 && !navigator.onLine) throw new Error('Offline — saved locally.');
      }
    }
  }
  throw lastErr;
}

export async function testConnection() {
  const start = performance.now();
  const apiKey = getApiKey();
  if (!apiKey) return { ok: false, error: 'Enter a Gemini API key first.' };

  for (const model of FAST_MODELS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(`${API_BASE}/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }] }),
        signal: controller.signal
      });
      clearTimeout(timer);
      if (res.ok) {
        return { ok: true, model, latencyMs: Math.round(performance.now() - start) };
      }
      if (res.status === 401 || res.status === 403) {
        return { ok: false, error: 'Invalid API key (403).' };
      }
    } catch (err) {
      clearTimeout(timer);
      return { ok: false, error: err.name === 'AbortError' ? 'Timed out.' : err.message };
    }
  }
  return { ok: false, error: 'Could not reach Gemini models.' };
}

// --- Microphone Diagnostics, Live Volume Meter & Pocket-Safe Recording ---

export async function checkMicPermission() {
  try {
    if (!navigator.permissions?.query) return 'unknown';
    const status = await navigator.permissions.query({ name: 'microphone' });
    return status.state || 'unknown';
  } catch (_) {
    return 'unknown';
  }
}

export function describeMicError(err, permState = 'unknown') {
  const name = err?.name || '';
  if (permState === 'denied' || name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      code: 'NotAllowedError',
      title: 'Microphone Blocked',
      steps: [
        'In Chrome: tap the tune/lock icon in the address bar → Permissions → Microphone → Allow.',
        'If using the installed app: Android Settings → Apps → Chrome (or Flint) → Permissions → Microphone → Allow.'
      ]
    };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      code: 'NotFoundError',
      title: 'No Microphone Found',
      steps: ['Check that no other app is holding the mic or reconnect your headset.']
    };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      code: 'NotReadableError',
      title: 'Microphone Busy',
      steps: ['Another app (call, recorder, or voice assistant) is currently using the microphone.']
    };
  }
  if (name === 'SecurityError' || !window.isSecureContext) {
    return {
      code: 'SecurityError',
      title: 'HTTPS Required',
      steps: ['Microphone capture requires a secure HTTPS page (GitHub Pages).']
    };
  }
  return {
    code: name || 'MicError',
    title: 'Could Not Start Microphone',
    steps: [err?.message || 'Try reloading Flint or use your keyboard microphone button.']
  };
}

function getAudioContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') sharedAudioCtx = new Ctx();
  if (sharedAudioCtx.state === 'suspended') sharedAudioCtx.resume().catch(() => {});
  return sharedAudioCtx;
}

export function playChime(freq = 640, durationMs = 110) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000 + 0.02);
  } catch (_) {}
}

function pickRecorderMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const m of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']) {
    if (MediaRecorder.isTypeSupported?.(m)) return m;
  }
  return '';
}

export async function startRecording({
  onLevel = () => {},
  onTick = () => {},
  onAutoStop = () => {},
  maxSeconds = 300,
  warnSeconds = 270
} = {}) {
  const permState = await checkMicPermission();
  if (!navigator.mediaDevices?.getUserMedia) {
    throw describeMicError(new Error('MediaDevices unavailable'), permState);
  }

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });
  } catch (err) {
    throw describeMicError(err, permState);
  }

  const mimeType = pickRecorderMime();
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };

  // Live level meter
  let rafId = null;
  let sourceNode = null;
  try {
    const ctx = getAudioContext();
    if (ctx) {
      sourceNode = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      sourceNode.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const loop = () => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        onLevel(Math.min(1, rms * 4.5));
        rafId = requestAnimationFrame(loop);
      };
      rafId = requestAnimationFrame(loop);
    }
  } catch (_) {}

  let elapsed = 0;
  let stopped = false;
  let resolveStop = null;
  const donePromise = new Promise((resolve) => { resolveStop = resolve; });

  const cleanup = () => {
    if (rafId) cancelAnimationFrame(rafId);
    clearInterval(tickTimer);
    try { sourceNode?.disconnect(); } catch (_) {}
    stream.getTracks().forEach((t) => t.stop());
  };

  recorder.onstop = () => {
    cleanup();
    const blob = new Blob(chunks, { type: mimeType || recorder.mimeType || 'audio/webm' });
    resolveStop(blob);
  };

  const tickTimer = setInterval(() => {
    elapsed += 1;
    onTick(elapsed, elapsed >= warnSeconds);
    if (elapsed >= maxSeconds && !stopped) {
      stopped = true;
      try { recorder.stop(); } catch (_) {}
      donePromise.then((blob) => onAutoStop(blob));
    }
  }, 1000);

  recorder.start(250);
  onTick(0, false);

  return {
    stop() {
      if (stopped) return donePromise;
      stopped = true;
      try { recorder.stop(); } catch (_) { cleanup(); resolveStop(null); }
      return donePromise;
    },
    cancel() {
      if (stopped) return;
      stopped = true;
      recorder.onstop = () => { cleanup(); resolveStop(null); };
      try { recorder.stop(); } catch (_) { cleanup(); resolveStop(null); }
    }
  };
}

// Bluetooth-safe Walk Mode auto-silence recorder
export async function startHandsFreeTurn({
  onLevel = () => {},
  onAutoStop = () => {},
  maxSeconds = 18,
  silenceMs = 1700
} = {}) {
  playChime(660, 100);
  await sleep(600); // Allow Bluetooth HFP profile switch before capturing audio

  let heardSpeech = false;
  let silenceStart = null;
  let ctrl = null;
  let autoTriggered = false;

  ctrl = await startRecording({
    maxSeconds,
    warnSeconds: maxSeconds,
    onLevel: (lvl) => {
      onLevel(lvl);
      if (lvl > 0.14) {
        heardSpeech = true;
        silenceStart = null;
      } else if (heardSpeech && !autoTriggered) {
        if (!silenceStart) silenceStart = Date.now();
        else if (Date.now() - silenceStart >= silenceMs) {
          autoTriggered = true;
          playChime(440, 90);
          ctrl.stop().then((blob) => onAutoStop(blob));
        }
      }
    },
    onAutoStop: (blob) => {
      if (!autoTriggered) {
        autoTriggered = true;
        playChime(440, 90);
        onAutoStop(blob);
      }
    }
  });

  return ctrl;
}

// --- Speech Synthesis (Optional Expressive Gemini TTS + Instant Browser Fallback) ---

function pcm16ToWavBlob(pcmBytes, sampleRate = 24000) {
  const buf = new ArrayBuffer(44 + pcmBytes.length);
  const view = new DataView(buf);
  const writeStr = (off, str) => { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes.length, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcmBytes.length, true);
  new Uint8Array(buf, 44).set(pcmBytes);
  return new Blob([buf], { type: 'audio/wav' });
}

export function stopSpeaking() {
  try { window.speechSynthesis?.cancel(); } catch (_) {}
  if (activeAudioEl) {
    try { activeAudioEl.pause(); activeAudioEl.src = ''; } catch (_) {}
    activeAudioEl = null;
  }
}

async function speakExpressive(text, persona) {
  const apiKey = getApiKey();
  if (!apiKey || !navigator.onLine) throw new Error('No key or offline');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 11000);
  try {
    const prompt = persona?.ttsStyle ? `${persona.ttsStyle}\n\nSay naturally:\n${text}` : text;
    const res = await fetch(`${API_BASE}/${TTS_MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } } }
        }
      }),
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
    const data = await res.json();
    const part = (data?.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData?.data);
    if (!part) throw new Error('No audio returned');

    const raw = atob(part.inlineData.data);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    const mime = part.inlineData.mimeType || 'audio/wav';
    const blob = mime.includes('L16') || mime.includes('pcm')
      ? pcm16ToWavBlob(bytes, 24000)
      : new Blob([bytes], { type: mime });

    const url = URL.createObjectURL(blob);
    return await new Promise((resolve, reject) => {
      const audio = new Audio(url);
      activeAudioEl = audio;
      audio.onended = () => { URL.revokeObjectURL(url); activeAudioEl = null; resolve(); };
      audio.onerror = () => { URL.revokeObjectURL(url); activeAudioEl = null; reject(new Error('Audio playback failed')); };
      audio.play().catch((err) => { URL.revokeObjectURL(url); activeAudioEl = null; reject(err); });
    });
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

export async function speakText(text, { personaId = null, forceBrowser = false } = {}) {
  stopSpeaking();
  const clean = (text || '').trim();
  if (!clean) return;

  if (!forceBrowser && store.state.settings.expressiveVoice && getApiKey() && navigator.onLine) {
    try {
      await speakExpressive(clean, personaId ? getPersona(personaId) : null);
      return;
    } catch (_) {
      // Seamless fallback to offline browser TTS
    }
  }

  return new Promise((resolve) => {
    if (!window.speechSynthesis) { resolve(); return; }
    const u = new SpeechSynthesisUtterance(clean);
    u.rate = 1.03;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    window.speechSynthesis.speak(u);
  });
}

// --- Associative "Connect the Dots" Memory Whisper ---

function findMemoryWhisper(col, currentId, text) {
  const hits = store
    .searchRelevant(text, 6)
    .filter((h) => !(h.col === col && h.item.id === currentId) && h.score >= 5);
  if (!hits.length) return null;
  const top = hits[0];
  const label = top.item.title || top.item.name || (top.item.text || '').slice(0, 40);
  const when = fmtDate(top.item.createdAt);
  const kind = top.col === 'pitches' ? 'note' : top.col === 'stories' ? 'story' : top.col === 'journal' ? 'recap' : 'entry';
  return {
    col: top.col,
    id: top.item.id,
    text: `Links to your ${kind} "${label}" (${when})`
  };
}

// --- Capture Polishing & Background Queue ---

export async function polishCapturedItem({ col, text = '', audioBlob = null }) {
  const topTags = store.getTopTags(20);
  const tagGuide = topTags.length
    ? `Prefer reusing matching tags from this existing list when relevant (lowercase, no #): ${topTags.join(', ')}. Add new tags only if truly needed (max 4 tags total).`
    : 'Return 2 to 4 concise lowercase tags (no #).';

  const voiceRule = `${getVoiceStylePrompt()} Preserve the user's natural phrasing and personality—never turn their voice into generic corporate or LinkedIn speak.`;
  const inputNote = audioBlob
    ? `Listen carefully to the attached voice recording${text ? ` (plus user note: "${text}")` : ''}. First capture an accurate verbatim rawTranscript, then structure it.`
    : `User input:\n"""${text}"""`;

  if (col === 'journal') {
    const prompt = `${getTodayContext()}
${voiceRule}
${tagGuide}
${inputNote}

Return JSON with this exact shape:
{
  "title": "Short 3-6 word memorable title",
  "body": "Clean, faithful, readable recap preserving their authentic voice",
  "rawTranscript": "Exact verbatim transcript if audio was provided, else empty string",
  "tags": ["tag1", "tag2"],
  "peopleUpdates": [
    { "name": "Person's First Name", "thread": "Specific update or open follow-up to ask them next time" }
  ],
  "extractions": [
    {
      "type": "story" | "pitch" | "quip",
      "title": "Short title",
      "summary": "1-sentence preview",
      "hook": "Opening line",
      "beats": "2-4 sentence story beats (if story)",
      "punchline": "Closing button (if story)",
      "dropInAngle": "1-line conversational bridge (if pitch/note)",
      "takeaways": ["bullet 1", "bullet 2"],
      "trigger": "Real-world topic that cues this",
      "text": "The standalone quip line (if quip)",
      "style": "Deadpan"
    }
  ]
}
Only include peopleUpdates if specific real people were mentioned. Only include extractions if the dump genuinely contains a tellable story, a notable book/podcast/article learning (pitch), or a sharp standalone quip.`;
    return callGemini({ tier: 'fast', thinkingLevel: 'low', prompt, audioBlob, expectJson: true });
  }

  if (col === 'stories') {
    const prompt = `${getTodayContext()}
${voiceRule}
${tagGuide}
${inputNote}

Structure this as a tellable conversational story. Return JSON:
{
  "title": "Short punchy title",
  "hook": "1-sentence opening line that pulls a table in",
  "beats": "Clean 3-5 sentence story body keeping their voice intact",
  "punchline": "Crisp final button or callback",
  "trigger": "What everyday topic naturally cues this story",
  "crowd": "Close Mates" | "Safe for Work" | "Parents",
  "compression": {
    "full": "Full 45-60s version",
    "tight": "Crisp 20s pub version (2-3 sentences)",
    "oneLiner": "Single killer 1-liner version"
  },
  "rawTranscript": "Exact verbatim transcript if audio was provided, else empty string",
  "tags": ["tag1", "tag2"]
}`;
    return callGemini({ tier: 'fast', thinkingLevel: 'low', prompt, audioBlob, expectJson: true });
  }

  if (col === 'pitches') {
    const prompt = `${getTodayContext()}
${voiceRule}
${tagGuide}
${inputNote}

Structure this as a crisp conversational learning note (book, podcast, article, or idea). Return JSON:
{
  "title": "Clear 3-7 word concept title",
  "source": "Book, podcast, or person if mentioned, else empty string",
  "hook": "1-sentence 'why this is fascinating' hook",
  "dropInAngle": "Natural 1-line way to drop this into casual conversation without sounding like a lecture",
  "takeaways": ["Key takeaway 1", "Key takeaway 2", "Key takeaway 3"],
  "trigger": "Everyday topic that cues this note",
  "rawTranscript": "Exact verbatim transcript if audio was provided, else empty string",
  "tags": ["tag1", "tag2"]
}`;
    return callGemini({ tier: 'fast', thinkingLevel: 'low', prompt, audioBlob, expectJson: true });
  }

  if (col === 'people') {
    const prompt = `${getTodayContext()}
${inputNote}

Extract a person profile. Return JSON:
{
  "name": "Person's name",
  "context": "Short context (e.g., Coworker, Neighbour, Friend from school)",
  "threads": ["Specific open thread or detail to remember"],
  "tags": ["tag1"]
}`;
    return callGemini({ tier: 'fast', thinkingLevel: 'minimal', prompt, audioBlob, expectJson: true });
  }

  return null;
}

export async function enqueueAIJob({ col, id, text = '', audioBlob = null }) {
  if (audioBlob) await store.saveAudioBlob(id, audioBlob);
  store.state.aiQueue = (store.state.aiQueue || []).filter((j) => j.id !== id);
  store.state.aiQueue.push({ col, id, text, hasAudio: Boolean(audioBlob), createdAt: Date.now() });
  await store.save({ skipSync: true, background: true });
}

export async function processAIQueue({ onStatus = () => {} } = {}) {
  if (queueRunning || !getApiKey() || !navigator.onLine) return;
  const jobs = [...(store.state.aiQueue || [])];
  if (!jobs.length) return;

  queueRunning = true;
  try {
    for (const job of jobs) {
      const item = store.getActive(job.col).find((x) => x.id === job.id);
      if (!item) {
        await store.deleteAudioBlob(job.id);
        store.state.aiQueue = store.state.aiQueue.filter((j) => j.id !== job.id);
        await store.save({ skipSync: true, background: true });
        continue;
      }

      const audioBlob = job.hasAudio ? await store.getAudioBlob(job.id) : null;
      const effectiveText = job.text && job.text !== '(Transcribing voice note...)' ? job.text : '';
      if (!audioBlob && !effectiveText) {
        await store.updateItem(job.col, job.id, { aiStatus: 'failed' }, { saveRevision: false, background: true });
        store.state.aiQueue = store.state.aiQueue.filter((j) => j.id !== job.id);
        await store.save({ skipSync: true, background: true });
        continue;
      }

      try {
        const res = await polishCapturedItem({ col: job.col, text: effectiveText, audioBlob });
        if (!res) continue;

        if (job.col === 'journal') {
          const whisper = findMemoryWhisper('journal', job.id, `${res.title || ''} ${res.body || ''}`);
          await store.updateItem('journal', job.id, {
            title: res.title || item.title,
            body: res.body || effectiveText || item.body,
            rawTranscript: res.rawTranscript || item.rawTranscript || '',
            tags: Array.isArray(res.tags) ? res.tags.slice(0, 4) : item.tags,
            extractions: Array.isArray(res.extractions) ? res.extractions : [],
            whisper,
            aiStatus: 'done'
          }, { saveRevision: false, background: true });

          if (Array.isArray(res.peopleUpdates)) {
            for (const pu of res.peopleUpdates) {
              if (pu?.name) await store.ensurePerson(pu.name, pu.thread || '', { background: true });
            }
          }
        } else if (job.col === 'stories') {
          const whisper = findMemoryWhisper('stories', job.id, `${res.title || ''} ${res.beats || ''}`);
          await store.updateItem('stories', job.id, {
            title: res.title || item.title,
            hook: res.hook || '',
            beats: res.beats || effectiveText || item.beats,
            punchline: res.punchline || '',
            trigger: res.trigger || '',
            crowd: res.crowd || 'Close Mates',
            compression: res.compression || { full: res.beats || '', tight: res.hook || '', oneLiner: res.punchline || '' },
            rawTranscript: res.rawTranscript || item.rawTranscript || '',
            tags: Array.isArray(res.tags) ? res.tags.slice(0, 4) : item.tags,
            whisper,
            aiStatus: 'done'
          }, { saveRevision: false, background: true });
        } else if (job.col === 'pitches') {
          const whisper = findMemoryWhisper('pitches', job.id, `${res.title || ''} ${res.hook || ''}`);
          await store.updateItem('pitches', job.id, {
            title: res.title || item.title,
            source: res.source || '',
            hook: res.hook || '',
            dropInAngle: res.dropInAngle || '',
            takeaways: Array.isArray(res.takeaways) ? res.takeaways : [],
            trigger: res.trigger || '',
            rawTranscript: res.rawTranscript || item.rawTranscript || '',
            tags: Array.isArray(res.tags) ? res.tags.slice(0, 4) : item.tags,
            whisper,
            aiStatus: 'done'
          }, { saveRevision: false, background: true });
        } else if (job.col === 'people') {
          const newThreads = Array.isArray(res.threads)
            ? res.threads.map((t) => ({ id: `th_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`, text: String(t), date: localDateKey(), resolved: false }))
            : item.threads;
          await store.updateItem('people', job.id, {
            name: res.name || item.name,
            context: res.context || item.context,
            threads: newThreads,
            tags: Array.isArray(res.tags) ? res.tags.slice(0, 4) : item.tags,
            aiStatus: 'done'
          }, { saveRevision: false, background: true });
        }

        // Only delete blob & queue entry once AI genuinely succeeded
        await store.deleteAudioBlob(job.id);
        store.state.aiQueue = store.state.aiQueue.filter((j) => j.id !== job.id);
        await store.save({ skipSync: true, background: true });
        onStatus('updated', job);
        await sleep(600);
      } catch (err) {
        if (err.message === 'RATE_LIMIT') {
          onStatus('rate_limit', job);
          break; // Keep blob & job queued for retry
        }
        await store.updateItem(job.col, job.id, { aiStatus: 'failed' }, { saveRevision: false, background: true });
        onStatus('failed', job, err.message);
        break;
      }
    }
  } finally {
    queueRunning = false;
  }
}

// --- Memory Search, Weekly Digest, Monthly Snapshot, Catch-Me-Up ---

export async function askMyBank(question) {
  const ranked = store.searchRelevant(question, 25);
  if (!ranked.length) {
    return {
      answer: 'No matching entries found in your archive for that query or timeframe.',
      sources: []
    };
  }

  const contextLines = ranked.map(({ col, item }, i) => {
    const dt = fmtDate(item.createdAt);
    const label = item.title || item.name || 'Quip';
    const body = item.body || item.beats || item.hook || item.text || (item.threads || []).map((t) => `${t.resolved ? '[Done] ' : ''}${t.text}`).join('; ');
    const extra = item.takeaways?.length ? ` Takeaways: ${item.takeaways.join('; ')}` : '';
    return `[${i + 1}] (${col}, ${dt}, id:${item.id}) ${label}: ${String(body).slice(0, 320)}${extra}`;
  }).join('\n');

  const prompt = `${getTodayContext()}
Answer the user's question using ONLY the personal archive entries below. Be concise, specific, and cite exact dates when relevant. Never invent memories.

User question: "${question}"

Archive entries:
${contextLines}

Return JSON:
{
  "answer": "Clear, helpful direct answer in plain text (short paragraphs or bullet points)",
  "usedIndexes": [1, 3]
}`;

  const res = await callGemini({ tier: 'deep', thinkingLevel: 'low', prompt, expectJson: true });
  const used = Array.isArray(res.usedIndexes) ? res.usedIndexes : [];
  const sources = used
    .map((idx) => ranked[idx - 1])
    .filter(Boolean)
    .slice(0, 6)
    .map(({ col, item }) => ({
      col,
      id: item.id,
      title: item.title || item.name || (item.text || '').slice(0, 38),
      date: fmtDate(item.createdAt)
    }));

  return { answer: res.answer || 'No clear answer found.', sources };
}

export async function generateWeeklyDigest() {
  const cutoff = Date.now() - 7 * 86400000;
  const recent = ['journal', 'stories', 'pitches', 'people']
    .flatMap((col) => store.getActive(col).filter((i) => (i.createdAt || 0) >= cutoff).map((item) => ({ col, item })));

  if (!recent.length) {
    return { headline: 'Quiet Week', highlights: ['Log a couple of recaps or notes to unlock your Weekly Digest.'], openLoops: [], topLine: '' };
  }

  const dump = recent.map(({ col, item }) =>
    `- [${col} | ${fmtDate(item.createdAt)}] ${item.title || item.name}: ${item.body || item.beats || item.hook || (item.threads || []).map((t) => t.text).join('; ')}`
  ).join('\n');

  const prompt = `${getTodayContext()}
${getVoiceStylePrompt()}
Synthesize the user's last 7 days into a sharp, grounded Weekly Digest.

Entries:
${dump}

Return JSON:
{
  "headline": "3-6 word summary of the week's vibe",
  "highlights": ["Standout moment or learning 1", "Standout moment or learning 2", "Standout moment or learning 3"],
  "openLoops": ["Person or thread worth following up on next week"],
  "topLine": "One crisp, shareable summary line for when someone asks 'How was your week?'"
}`;
  return callGemini({ tier: 'deep', thinkingLevel: 'medium', prompt, expectJson: true });
}

export async function generateMonthlySnapshot(monthKey) {
  const entries = ['journal', 'stories', 'pitches', 'vault']
    .flatMap((col) => store.getActive(col)
      .filter((i) => localDateKey(i.createdAt).startsWith(monthKey))
      .map((item) => ({ col, item })));

  if (!entries.length) {
    return { title: fmtMonthLabel(monthKey), themes: [], highlights: ['No entries logged in this month yet.'], standoutLine: '' };
  }

  const dump = entries.slice(0, 40).map(({ col, item }) =>
    `- [${col} | ${fmtDate(item.createdAt)}] ${item.title || ''}: ${(item.body || item.beats || item.hook || item.text || '').slice(0, 220)}`
  ).join('\n');

  const prompt = `${getTodayContext()}
Create a warm, concise Monthly Snapshot life-ledger summary for ${fmtMonthLabel(monthKey)}.

Entries:
${dump}

Return JSON:
{
  "title": "Memorable 3-6 word chapter title for ${fmtMonthLabel(monthKey)}",
  "themes": ["Theme 1", "Theme 2", "Theme 3"],
  "highlights": ["Key moment, story, or learning 1", "Key moment 2", "Key moment 3", "Key moment 4"],
  "standoutLine": "Best quote, insight, or recurring joke from the month"
}`;
  return callGemini({ tier: 'deep', thinkingLevel: 'medium', prompt, expectJson: true });
}

export async function generateCatchMeUp(days = 14) {
  const cutoff = Date.now() - days * 86400000;
  const recent = ['journal', 'stories', 'pitches']
    .flatMap((col) => store.getActive(col).filter((i) => (i.createdAt || 0) >= cutoff).map((item) => ({ col, item })));

  if (!recent.length) {
    return { bullets: [`No recaps logged in the last ${days} days yet.`] };
  }

  const dump = recent.slice(0, 25).map(({ col, item }) =>
    `- [${col} | ${fmtDate(item.createdAt)}] ${item.title}: ${(item.body || item.hook || item.beats || '').slice(0, 200)}`
  ).join('\n');

  const prompt = `${getTodayContext()}
${getVoiceStylePrompt()}
Someone just asked the user: "So what have you been up to lately?"
Turn their last ${days} days into 3 effortless, casual, non-braggy conversational bullets they can riff on in 10 seconds.

Entries:
${dump}

Return JSON:
{
  "bullets": ["Casual bullet 1", "Casual bullet 2", "Casual bullet 3"]
}`;
  return callGemini({ tier: 'fast', thinkingLevel: 'low', prompt, expectJson: true });
}

// --- Sparring & Warm-Up Engines ---

export async function auditSnap({
  category = 'Volley',
  setup,
  userLine = '',
  audioBlob = null,
  personaId = 'mate',
  constraint = '',
  muscleCue = '',
  scenarioMeta = null,
  isSecondTake = false,
  prevFeedback = '',
  hotTakeTurn = 1,
  hotTakePushback = ''
}) {
  const persona = getPersona(personaId);
  const voiceRule = getVoiceStylePrompt();

  let categoryRules = '';
  if (category === 'Hook Spotter' && scenarioMeta) {
    categoryRules = `This is a HOOK SPOTTER drill. Boring bait: "${scenarioMeta.boringBait}". Hidden playful hooks: ${(scenarioMeta.hiddenHooks || []).join(' | ')}. Explicitly tell them if they fell for the boring bait, and reveal which hidden hook(s) would spark a better conversation.`;
  } else if (category === 'The Drop-In' && scenarioMeta) {
    categoryRules = `This is a BANK-CONNECTED DROP-IN drill. They are practicing a natural 1-sentence bridge from small talk into their own saved story/note ("${scenarioMeta.targetTitle || ''}"). Judge whether the segue feels effortless vs. rehearsed/forced.`;
  } else if (category === 'Hot Take' && hotTakeTurn === 1) {
    categoryRules = `This is HOT TAKE Turn 1. After evaluating their opening opinion, include a witty, skeptical 1-sentence "pushbackLine" from the partner so the user can double down deadpan in Turn 2.`;
  } else if (category === 'Hot Take' && hotTakeTurn === 2) {
    categoryRules = `This is HOT TAKE Turn 2. Partner pushed back with: "${hotTakePushback}". Evaluate how smoothly the user doubled down deadpan without getting defensive or preachy. Set pushbackLine to empty string.`;
  }

  const prompt = `${voiceRule}
Partner Persona: ${persona.name} (${persona.tone})
Drill Category: ${category}
Scenario: ${setup}
Active Constraint: ${constraint || 'Keep it crisp and natural.'}
Muscle Cue: ${muscleCue || 'Any natural wit angle.'}
${categoryRules}
${isSecondTake ? `This is their 2ND TAKE after your previous note: "${prevFeedback}". Acknowledge specifically whether they tightened it up.` : ''}
${audioBlob ? `User spoke their line in the attached audio${userLine ? ` (text hint: "${userLine}")` : ''}. Transcribe it verbatim and also note pacing, rushing, or filler words in deliveryNote.` : `User's line: "${userLine}"`}

Grade like a sharp, warm social coach who hates try-hard sitcom jokes and loves effortless real-life charisma.
Return JSON:
{
  "transcript": "Verbatim transcript if audio, else user's line",
  "verdict": "good" | "mid" | "retry",
  "naturalness": "Effortless" | "Solid" | "Try-Hard",
  "economy": "Tight" | "Balanced" | "Wordy",
  "calibration": "Spot On" | "Warm & Playful" | "Too Safe" | "Too Sharp",
  "structureTag": "Misdirection" | "Literal Take" | "Fake Agreement" | "Self-Own" | "Rule of Three" | "Callback" | "Clean Bridge" | "Deadpan Escalation" | "Hook Pull",
  "coachNote": "1-2 direct, useful sentences on what worked or how to sharpen it.",
  "deliveryNote": "Brief vocal pacing/filler note if audio was provided, else empty string",
  "tighterVersion": "One sharper, effortless rewrite matching the user's voice style",
  "detectedCrutch": "" | "Over-explaining" | "Filler words" | "Burying the lead" | "Playing it too safe",
  "usedMuscle": "" | "Deadpan" | "Escalation" | "Callback" | "Warm Pivot" | "Self-Deprecation",
  "pushbackLine": "1-sentence skeptical partner pushback ONLY for Hot Take Turn 1, else empty string"
}`;

  return callGemini({
    tier: 'deep',
    thinkingLevel: audioBlob ? 'minimal' : 'low',
    prompt,
    audioBlob,
    expectJson: true
  });
}

export async function stepRally({ setup, history = [], userLine = '', audioBlob = null, personaId = 'mate', turnNumber = 1 }) {
  const persona = getPersona(personaId);
  const voiceRule = getVoiceStylePrompt();
  const transcriptLog = history.map((m) => `${m.role === 'user' ? 'User' : persona.name}: ${m.text}`).join('\n');
  const isFinal = turnNumber >= 3;

  const prompt = `${voiceRule}
Partner Persona: ${persona.name} (${persona.tone})
Scenario: ${setup}
Conversation so far:
${transcriptLog || '(Opening turn)'}

This is Turn ${turnNumber} of 3.
${audioBlob ? 'User spoke their reply in the attached audio. Transcribe it first.' : `User's reply: "${userLine}"`}
${turnNumber === 2 ? 'Reply in character and in microCue nudge the user to land a Turn-3 callback to a detail from Turn 1 or exit smoothly.' : ''}
${isFinal ? 'Give a quick closing in-character reaction AND a crisp 3-part debrief of the full rally.' : 'Reply in character in 1-2 crisp sentences that keep the playful momentum going.'}

Return JSON:
{
  "transcript": "Verbatim transcript if audio, else user's line",
  "partnerReply": "1-2 sentence in-character reply",
  "microCue": "${isFinal ? '' : 'Short 6-10 word coaching nudge for the next turn'}",
  "debrief": ${isFinal ? `{
    "bestLine": "The user's sharpest line from the rally",
    "callbackNote": "1-sentence note on how their callback landed or one callback angle they could have hit",
    "saveableQuip": "Cleanest 1-line version worth saving to their Quips bank",
    "usedMuscle": "Deadpan" | "Escalation" | "Callback" | "Warm Pivot" | "Self-Deprecation"
  }` : 'null'}
}`;

  return callGemini({
    tier: 'deep',
    thinkingLevel: 'minimal',
    prompt,
    audioBlob,
    expectJson: true
  });
}

export async function transcribeQuickAudio(audioBlob) {
  const prompt = 'Transcribe the spoken line verbatim in plain text. Return ONLY the transcript, no quotes or commentary.';
  return callGemini({ tier: 'fast', thinkingLevel: 'minimal', prompt, audioBlob, expectJson: false, timeoutMs: 14000 });
}

export async function gradeBlitz5({ pairs }) {
  const voiceRule = getVoiceStylePrompt();
  const formatted = pairs.map((p, i) => `${i + 1}. Prompt: "${p.prompt}" -> Answer: "${p.answer || '(skipped)'}"`).join('\n');

  const prompt = `${voiceRule}
Review this 5-prompt Rapid-Fire Blitz session in one shot.

${formatted}

Return JSON:
{
  "bestIndex": 0,
  "bestLine": "The user's strongest answer (cleaned up slightly if needed)",
  "bestWhy": "1 crisp sentence on why this instinct worked",
  "habitCallout": "1 honest observation on their default reflex pattern across the 5 prompts",
  "quickUpgrade": "Pick their weakest/skipped prompt and give one effortless deadpan answer as a model"
}`;

  return callGemini({ tier: 'fast', thinkingLevel: 'low', prompt, expectJson: true });
}

export async function auditWarmUp({ col, item, userRecall = '', audioBlob = null }) {
  const voiceRule = getVoiceStylePrompt();

  if (col === 'stories') {
    const prompt = `${voiceRule}
Blind Tell story recall check.
Saved Story:
Title: ${item.title}
Hook: ${item.hook || ''}
Beats: ${item.beats || ''}
Punchline: ${item.punchline || ''}

${audioBlob ? 'User told the story from memory in the attached audio.' : `User's recall: "${userRecall}"`}

Return JSON:
{
  "transcript": "Verbatim transcript if audio, else user's text",
  "nailed": ["What they remembered or landed well"],
  "missed": ["Important beat or punchline detail they forgot"],
  "pubTest": "1 concise delivery tip (pacing, trimming setup, or landing the punchline tighter)"
}`;
    return callGemini({ tier: 'fast', thinkingLevel: 'low', prompt, audioBlob, expectJson: true });
  }

  const prompt = `${voiceRule}
Feynman Teach-Back + Pub Test check on a saved learning note.
Saved Note:
Title: ${item.title} (${item.source || 'Personal note'})
Hook: ${item.hook || ''}
Takeaways: ${(item.takeaways || []).join(' | ')}

${audioBlob ? 'User explained this concept from memory in the attached audio.' : `User's explanation: "${userRecall}"`}

Return JSON:
{
  "transcript": "Verbatim transcript if audio, else user's text",
  "nailed": ["Key concept(s) explained accurately"],
  "missed": ["Important takeaway they missed or muddled"],
  "pubTest": "1 crisp tip to hook a friend in the first 5 seconds so it feels conversational, not like a lecture"
}`;
  return callGemini({ tier: 'fast', thinkingLevel: 'low', prompt, audioBlob, expectJson: true });
}

// --- Life-Seeded Scenario Pre-Generator ---

export async function refillScenarioCache() {
  if (!getApiKey() || !navigator.onLine) return;
  if ((store.state.cachedScenarios || []).length >= 6) return;

  const recentThemes = [
    ...store.getActive('journal').slice(0, 5).map((j) => `${j.title}: ${(j.tags || []).join(', ')}`),
    ...store.getActive('pitches').slice(0, 3).map((p) => p.title)
  ].filter(Boolean);

  const themeLine = recentThemes.length
    ? `Subtly seed 2 of the setups with everyday themes loosely inspired by the user's recent week (without feeling creepy or overly literal): ${recentThemes.join(' | ')}`
    : 'Use relatable everyday social moments (coffee, pub, dinner, work, weekend errands).';

  const prompt = `${getVoiceStylePrompt()}
${themeLine}
Generate 4 fresh, realistic banter scenarios for Flint:
- 1 Volley (teasing 1-liner setup)
- 1 Bomb Recovery (mildly awkward social recovery)
- 1 Hook Spotter (mundane 2-3 sentence update with 1 boringBait and 2 hiddenHooks)
- 1 Hot Take (playful, low-stakes opinion prompt)

Return JSON:
{
  "scenarios": [
    { "category": "Volley", "setup": "..." },
    { "category": "Bomb Recovery", "setup": "..." },
    { "category": "Hook Spotter", "setup": "...", "boringBait": "...", "hiddenHooks": ["...", "..."] },
    { "category": "Hot Take", "setup": "Drop your opening take (1-2 crisp sentences): '...'" }
  ]
}`;

  try {
    const res = await callGemini({ tier: 'fast', thinkingLevel: 'minimal', prompt, expectJson: true });
    if (Array.isArray(res?.scenarios) && res.scenarios.length) {
      store.state.cachedScenarios = [...(store.state.cachedScenarios || []), ...res.scenarios].slice(0, 12);
      await store.save({ skipSync: true, background: true });
    }
  } catch (_) {}
}

// --- Story Workshop Engines (v4.8) ---

export async function workshopFindAngles({ rawMoment = '', audioBlob = null }) {
  const voiceRule = getVoiceStylePrompt();
  const inputNote = audioBlob
    ? `Listen to the user's voice note describing a raw real-life moment${rawMoment ? ` (extra note: "${rawMoment}")` : ''}. First transcribe it verbatim into rawTranscript.`
    : `User's raw moment:\n"""${rawMoment}"""`;

  const prompt = `${voiceRule}
${inputNote}

Suggest 3 distinct, natural conversational storytelling angles for this exact same moment (e.g., Deadpan Absurdity, Relatable Self-Own, Quiet Twist, Escalating Friction). Never invent facts that didn't happen—just change the framing and where the story starts ("Start Late").

Return JSON:
{
  "rawTranscript": "Exact verbatim transcript if audio was provided, else empty string",
  "angles": [
    {
      "label": "Short 2-3 word angle name",
      "premise": "1 crisp sentence explaining what the 5-second shift is in this framing",
      "openingHook": "A punchy first-5-second opening line that drops straight into the action"
    }
  ]
}`;
  return callGemini({ tier: 'fast', thinkingLevel: 'low', prompt, audioBlob, expectJson: true });
}

export async function workshopDraftBeats({ rawMoment, angleLabel = '', openingHook = '' }) {
  const topTags = store.getTopTags(20);
  const tagGuide = topTags.length
    ? `Prefer matching tags from: ${topTags.join(', ')} (max 4 lowercase tags, no #).`
    : 'Return 2-4 concise lowercase tags (no #).';

  const prompt = `${getVoiceStylePrompt()}
${tagGuide}
Turn this raw moment into a tight, tellable 4-beat conversational story using these rules: Start Late, Find the 5-Second Shift, Trade Adjectives for One Specific Detail, Land on the Button. Keep the user's authentic voice and facts—no corny sitcom exaggeration.

Raw moment:
"""${rawMoment}"""
${angleLabel ? `Chosen angle: ${angleLabel}` : ''}
${openingHook ? `Preferred opening hook: "${openingHook}"` : ''}

Return JSON:
{
  "title": "Short 3-6 word memorable title",
  "hook": "First 5-second opening line that creates immediate curiosity",
  "tension": "2-3 crisp sentences of setup/escalation without boring logistics",
  "detail": "The single sharpest specific visual detail or quoted line in the story",
  "button": "The exact closing line to stop on—no trailing summary",
  "trigger": "Everyday conversation topic that naturally cues this story",
  "crowd": "Close Mates" | "Safe for Work" | "Parents",
  "compression": {
    "full": "Full 45-60s tellable version combining the 4 beats smoothly",
    "tight": "Crisp 20s pub version (2-3 sentences)",
    "oneLiner": "Single killer 1-liner version"
  },
  "tags": ["tag1", "tag2"]
}`;
  return callGemini({ tier: 'deep', thinkingLevel: 'low', prompt, expectJson: true });
}

export async function workshopCoachStory({ title = '', draftText = '', spokenText = '', audioBlob = null }) {
  const voiceRule = getVoiceStylePrompt();
  const inputNote = audioBlob
    ? `User rehearsed their story out loud in the attached audio${spokenText ? ` (extra text: "${spokenText}")` : ''}. Transcribe it verbatim and note vocal pacing, rushing, or filler words in deliveryNote.`
    : `User's story draft / telling:\n"""${spokenText || draftText}"""`;

  const prompt = `${voiceRule}
Story title: ${title || 'Untitled Story'}
${draftText && (audioBlob || spokenText) ? `Reference outline:\n"""${draftText}"""` : ''}
${inputNote}

Coach this like a sharp, grounded conversational storytelling editor (targeting a tight 30-60 second real-life telling). Be specific—quote their own words when pointing out what to cut or sharpen.

Return JSON:
{
  "transcript": "Verbatim transcript if audio was provided, else empty string",
  "pacingVerdict": "Snappy (30-60s)" | "Trim 30%" | "Rushed",
  "hookCheck": "1-2 sentences: did the first line pull the table in or burn time on logistics?",
  "cutList": ["Specific filler beat or tangent to drop", "Another phrase or setup detail to trim"],
  "vividnessUpgrade": "1 specific spot where a summary or adjective can become a sharper quote or concrete image",
  "buttonCheck": "1-2 sentences: did they stop on the punchiest line or talk past the ending? Suggest a cleaner closing line.",
  "deliveryNote": "Brief vocal pacing/filler/pause note if audio was provided, else empty string",
  "polished": {
    "hook": "Sharpened opening line",
    "beats": "Tightened, vivid 3-5 sentence story body keeping their natural voice",
    "punchline": "Cleanest closing button",
    "tight": "Crisp 20s pub version",
    "oneLiner": "1-liner version"
  }
}`;
  return callGemini({
    tier: 'deep',
    thinkingLevel: audioBlob ? 'minimal' : 'low',
    prompt,
    audioBlob,
    expectJson: true
  });
}
