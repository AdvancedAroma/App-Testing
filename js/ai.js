import { store } from './store.js';

export const FAST_MODEL = 'gemini-3.5-flash-lite';
export const DEEP_MODEL = 'gemini-helium';
const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

function parseSafeJSON(raw) {
  if (!raw || typeof raw !== 'string') throw new Error('Empty AI response');
  return JSON.parse(raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim());
}

async function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve((reader.result || '').split(',')[1] || '');
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// --- Core Gemini Call (Text or Multimodal Audio + Automatic Tier Fallback) ---
export async function callGemini(
  prompt,
  systemInstruction,
  { jsonSchema = null, tier = 'fast', timeoutMs = 18000, audioBlob = null } = {}
) {
  const apiKey = (store.state.settings.apiKey || '').trim();
  if (!apiKey) throw new Error('NO_API_KEY');

  const parts = [];
  if (audioBlob) {
    const b64 = await blobToBase64(audioBlob);
    const mimeType = (audioBlob.type || 'audio/webm').split(';')[0];
    parts.push({ inlineData: { mimeType, data: b64 } });
  }
  if (prompt) parts.push({ text: prompt });

  const payload = {
    contents: [{ parts }],
    systemInstruction: { parts: [{ text: systemInstruction }] }
  };
  if (jsonSchema) {
    payload.generationConfig = { responseMimeType: 'application/json', responseSchema: jsonSchema };
  }

  const runModel = async (model) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(`${BASE_URL}/${model}:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: ctrl.signal
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error('Empty response from Gemini');
      return jsonSchema ? parseSafeJSON(text) : text.trim();
    } catch (err) {
      if (err.name === 'AbortError') throw new Error(`AI timed out (${timeoutMs / 1000}s)`);
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };

  if (tier === 'deep') {
    try {
      return await runModel(DEEP_MODEL);
    } catch (err) {
      if (err.message === 'NO_API_KEY') throw err;
      return await runModel(FAST_MODEL);
    }
  }
  return runModel(FAST_MODEL);
}

// --- Streaming Gemini Call (SSE) ---
export async function streamGemini(prompt, systemInstruction, onChunk, { tier = 'fast', timeoutMs = 20000 } = {}) {
  const apiKey = (store.state.settings.apiKey || '').trim();
  if (!apiKey) throw new Error('NO_API_KEY');

  const model = tier === 'deep' ? DEEP_MODEL : FAST_MODEL;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);

  try {
    const res = await fetch(`${BASE_URL}/${model}:streamGenerateContent?alt=sse&key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        systemInstruction: { parts: [{ text: systemInstruction }] }
      }),
      signal: ctrl.signal
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData?.error?.message || `HTTP ${res.status}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '', fullText = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr || jsonStr === '[DONE]') continue;
        try {
          const chunk = JSON.parse(jsonStr)?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          if (chunk) { fullText += chunk; onChunk(fullText, chunk); }
        } catch (_) {}
      }
    }
    return fullText.trim();
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('Stream timed out');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function testConnection() {
  const start = performance.now();
  try {
    await callGemini('Reply OK', 'Respond with OK only.', { tier: 'fast', timeoutMs: 10000 });
    return { ok: true, ms: Math.round(performance.now() - start), model: FAST_MODEL };
  } catch (err) {
    return { ok: false, error: err.message, model: FAST_MODEL };
  }
}

function getVoiceDNA() {
  const quips = store.getActive('vault').slice(0, 6).map((q) => `"${q.text}"`).join(' | ');
  return quips
    ? `User's natural voice examples: ${quips}. Match this dry, understated, sharp tone.`
    : 'Style: Dry, sharp, conversational, UK/Aussie understated wit. Never cheesy.';
}

// --- 1. Ambient Smart Capture & Background Polish (Text OR Audio) ---
export async function polishCapturedItem(collection, itemId, rawText = '', audioBlob = null, onDone = null) {
  if (!navigator.onLine) {
    enqueueAI({ type: 'polish', collection, itemId, rawText, audioBlob });
    return null;
  }

  const schema = {
    type: 'OBJECT',
    properties: {
      transcript: { type: 'STRING' },
      routedCollection: { type: 'STRING' },
      title: { type: 'STRING' },
      hook: { type: 'STRING' },
      beats: { type: 'STRING' },
      punchline: { type: 'STRING' },
      oneLiner: { type: 'STRING' },
      trigger: { type: 'STRING' },
      source: { type: 'STRING' },
      takeaways: { type: 'ARRAY', items: { type: 'STRING' } },
      tags: { type: 'ARRAY', items: { type: 'STRING' } },
      peopleMentioned: { type: 'ARRAY', items: { type: 'STRING' } },
      whisper: { type: 'STRING' },
      extractions: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: { kind: { type: 'STRING' }, label: { type: 'STRING' }, text: { type: 'STRING' }, person: { type: 'STRING' } }
        }
      }
    },
    required: ['title', 'tags', 'whisper']
  };

  const sys = `You are Flint's ambient memory editor. ${getVoiceDNA()}
${audioBlob ? 'First transcribe the audio cleanly into "transcript".' : ''}
Current bucket: "${collection}".
Structure the entry:
- title: crisp 3-6 word title.
- hook: punchy 1-sentence opening.
- beats: concise 2-3 sentence body.
- punchline: crisp ending line.
- oneLiner: ultra-tight 1-sentence throwaway version.
- trigger: real-world conversational cue (e.g., "When someone complains about flights").
- source: podcast/book/course name if mentioned.
- takeaways: 2-4 crisp bullet points if it's a note/learning.
- tags: 2-3 lowercase subject tags without #.
- peopleMentioned: first names of any people mentioned.
- whisper: ONE actionable editor's note (max 14 words).
- extractions: for journal/recaps, up to 3 optional 1-tap actions (kind: "story"|"person"|"quip", label, text, person).`;

  try {
    const res = await callGemini(rawText || 'Transcribe and structure this voice dump.', sys, {
      jsonSchema: schema,
      tier: audioBlob ? 'deep' : 'fast',
      audioBlob
    });

    const finalText = res.transcript || rawText;
    if (Array.isArray(res.peopleMentioned)) {
      for (const name of res.peopleMentioned) {
        if (name && name.length > 1) await store.ensurePerson(name);
      }
    }

    const patch = {
      aiStatus: 'done',
      tags: (res.tags || []).slice(0, 3),
      whisper: res.whisper || null
    };

    if (collection === 'stories') {
      patch.title = res.title || 'Untitled Story';
      patch.hook = res.hook || finalText.slice(0, 120);
      patch.beats = res.beats || finalText;
      patch.punchline = res.punchline || '';
      patch.trigger = res.trigger || '';
      patch.compression = {
        full: res.beats || finalText,
        tight: res.hook || finalText.slice(0, 100),
        oneLiner: res.oneLiner || res.punchline || res.hook || ''
      };
    } else if (collection === 'pitches') {
      patch.title = res.title || 'Untitled Note';
      patch.source = res.source || '';
      patch.hook = res.hook || finalText.slice(0, 120);
      patch.takeaways = res.takeaways?.length ? res.takeaways : [finalText];
      patch.trigger = res.trigger || '';
    } else if (collection === 'journal') {
      patch.title = res.title || 'Daily Recap';
      patch.body = finalText;
      patch.extractions = (res.extractions || []).slice(0, 3);
    }

    await store.updateItem(collection, itemId, patch, { saveRevision: false });
    if (onDone) onDone(patch.title || 'Entry');
    return res;
  } catch (err) {
    await store.updateItem(collection, itemId, { aiStatus: 'error' }, { saveRevision: false });
    if (err.message !== 'NO_API_KEY') enqueueAI({ type: 'polish', collection, itemId, rawText, audioBlob });
    return null;
  }
}

// --- 2. Automatic Inline Banter Audit (Text OR Multimodal Audio) ---
export async function auditBanterLine(setup, userLine = '', { constraint = '', audioBlob = null } = {}) {
  const schema = {
    type: 'OBJECT',
    properties: {
      transcript: { type: 'STRING' },
      score: { type: 'INTEGER' },
      verdict: { type: 'STRING' },
      note: { type: 'STRING' },
      deliveryNote: { type: 'STRING' },
      trim: { type: 'STRING' },
      witMuscle: { type: 'STRING' },
      crutchDetected: { type: 'STRING' }
    },
    required: ['score', 'verdict', 'note', 'witMuscle']
  };

  const sys = `You are Flint's comedy & banter coach. ${getVoiceDNA()}
${audioBlob ? 'Transcribe the user audio into "transcript" AND evaluate their vocal delivery (pacing, deadpan tone, pauses, fillers) in "deliveryNote" (max 12 words).' : ''}
- score: 1-10.
- verdict: "Landed — No Notes" (>=8), "Almost — Tighten It" (5-7), or "Flat — 2nd Take" (<5).
- note: 1 crisp coaching sentence (max 16 words).
- trim: sharper 1-line rewrite if score < 8 (else "").
- witMuscle: one of ["Deadpan", "Escalation", "Callback", "Warm Pivot", "Self-Deprecation"].
- crutchDetected: one of ["None", "Over-explaining", "Filler words", "Burying the lead", "Playing it too safe"].`;

  const prompt = `Setup: ${setup}\nConstraint: ${constraint || 'None'}\n${userLine ? `User Line: ${userLine}` : 'Evaluate the spoken comeback in the audio.'}`;
  const res = await callGemini(prompt, sys, { jsonSchema: schema, tier: audioBlob ? 'deep' : 'fast', audioBlob });

  if (res.witMuscle && store.state.profile.witMuscles[res.witMuscle] !== undefined) {
    store.state.profile.witMuscles[res.witMuscle] += 1;
  }
  if (res.crutchDetected && res.crutchDetected !== 'None' && store.state.profile.crutches[res.crutchDetected] !== undefined) {
    store.state.profile.crutches[res.crutchDetected] += 1;
  }
  await store.save({ skipSync: true });
  return res;
}

// --- 3. Multi-Turn Partner Reply (Streaming) ---
export async function streamPartnerReply(persona, history, onChunk) {
  const sys = `Roleplay as "${persona.name}" (${persona.tone}) in a quick banter rally.
Reply in 1 short, natural, punchy sentence (max 18 words) that keeps the volley alive. No quotation marks.`;
  const prompt = history.map((m) => `${m.role === 'user' ? 'User' : persona.name}: ${m.text}`).join('\n');
  return streamGemini(prompt, sys, onChunk, { tier: 'fast' });
}

// --- 4. Contextual Scenario Pre-Generator (Background) ---
export async function refillScenarioCache() {
  if (!navigator.onLine || !store.state.settings.apiKey) return;
  if ((store.state.cachedScenarios || []).length >= 5) return;

  const recentTopics = store.getActive('journal').slice(0, 5).map((j) => j.title).join(', ');
  const schema = {
    type: 'ARRAY',
    items: {
      type: 'OBJECT',
      properties: { setup: { type: 'STRING' }, models: { type: 'ARRAY', items: { type: 'STRING' } } },
      required: ['setup', 'models']
    }
  };
  try {
    const fresh = await callGemini(
      `Recent user life topics: ${recentTopics || 'coffee, work, weekend plans, travel'}.`,
      `Generate 5 fresh, realistic everyday banter setups (1-2 sentences each) with 2 dry, witty model comebacks each. ${getVoiceDNA()}`,
      { jsonSchema: schema, tier: 'fast' }
    );
    if (Array.isArray(fresh) && fresh.length) {
      store.state.cachedScenarios = [...(store.state.cachedScenarios || []), ...fresh].slice(0, 10);
      await store.save({ skipSync: true });
    }
  } catch (_) {}
}

// --- 5. Blind Tell & Feynman Teach-Back (Multimodal Audio) ---
export async function evaluateBlindTell(story, audioBlob, durationSec) {
  const schema = {
    type: 'OBJECT',
    properties: { transcript: { type: 'STRING' }, wpm: { type: 'INTEGER' }, fillers: { type: 'INTEGER' }, coachNote: { type: 'STRING' } },
    required: ['transcript', 'wpm', 'fillers', 'coachNote']
  };
  return callGemini(
    `Story Hook: ${story.hook}\nPunchline: ${story.punchline}\nDuration: ${durationSec}s. Transcribe, estimate WPM, count filler words, and give 1 crisp vocal delivery & tightness note (max 18 words).`,
    'You are a storytelling delivery coach. Be direct and encouraging.',
    { jsonSchema: schema, tier: 'deep', audioBlob }
  );
}

export async function evaluateFeynman(pitch, audioBlob) {
  const schema = {
    type: 'OBJECT',
    properties: { nailed: { type: 'ARRAY', items: { type: 'STRING' } }, missed: { type: 'ARRAY', items: { type: 'STRING' } }, coachNote: { type: 'STRING' } },
    required: ['nailed', 'missed', 'coachNote']
  };
  return callGemini(
    `Topic: ${pitch.title} (${pitch.source || 'Note'})\nSaved Takeaways: ${(pitch.takeaways || []).join(' | ')}\nCompare the user's spoken explanation in the audio against their saved takeaways.`,
    'Return concise bullets of what they nailed, what they missed, and 1 crisp coaching sentence.',
    { jsonSchema: schema, tier: 'deep', audioBlob }
  );
}

// --- 6. Scalable "Ask My Bank" (Local Ranker + Streaming Deep Tier) ---
export async function askMyBank(question, onChunk) {
  const topHits = store.searchRelevant(question, 12);
  const corpus = topHits.map(({ col, item }) => {
    const dt = new Date(item.createdAt).toLocaleDateString();
    if (col === 'journal') return `[Journal ${dt}] ${item.title}: ${item.body}`;
    if (col === 'stories') return `[Story] ${item.title} | Hook: ${item.hook} | Beats: ${item.beats} | Told to: ${(item.toldTo || []).join(', ')}`;
    if (col === 'pitches') return `[Note: ${item.source || 'Note'}] ${item.title} | Hook: ${item.hook} | Takeaways: ${(item.takeaways || []).join('; ')}`;
    if (col === 'people') return `[Person] ${item.name}: ${(item.threads || []).join('; ')}`;
    return `[Quip] ${item.text}`;
  }).join('\n');

  const sys = `You are searching the user's personal Flint archive. Answer directly using ONLY the entries below, citing titles/dates in brackets. If nothing matches, say so briefly.`;
  return streamGemini(`Archive:\n${corpus || '(Empty)'}\n\nQuestion: ${question}`, sys, onChunk, { tier: 'deep' });
}

// --- 7. Weekly Memory Digest ---
export async function generateWeeklyDigest() {
  const weekAgo = Date.now() - 7 * 86400000;
  const lines = [
    ...store.getActive('journal').filter((j) => j.createdAt >= weekAgo).map((j) => `Journal: ${j.title} - ${j.body}`),
    ...store.getActive('pitches').filter((p) => p.createdAt >= weekAgo).map((p) => `Note: ${p.title} - ${(p.takeaways || []).join('; ')}`),
    ...store.getActive('stories').filter((s) => s.createdAt >= weekAgo).map((s) => `Story: ${s.title} - ${s.hook}`)
  ].join('\n');
  if (!lines) return 'Log a few daily recaps, stories, or notes this week to unlock your Weekly Digest.';
  return callGemini(lines, 'Write a crisp 3-bullet Weekly Memory Digest: (1) Top moments, (2) Key learnings, (3) One raw moment worth promoting to a Story.', { tier: 'deep' });
}

// --- Offline AI Queue (Handles Text + Temporary Audio Blobs) ---
export function enqueueAI(job) {
  store.state.aiQueue = store.state.aiQueue || [];
  store.state.aiQueue.push({ ...job, queuedAt: Date.now() });
  store.save({ skipSync: true });
}

export async function processAIQueue(onPolished = null) {
  if (!navigator.onLine || !store.state.settings.apiKey) return 0;
  const queue = store.state.aiQueue || [];
  if (!queue.length) return 0;
  const remaining = [];
  let count = 0;
  for (const job of queue) {
    try {
      if (job.type === 'polish') {
        const res = await polishCapturedItem(job.collection, job.itemId, job.rawText, job.audioBlob, onPolished);
        if (res) count++;
        else remaining.push(job);
      }
    } catch (_) {
      remaining.push(job);
    }
  }
  store.state.aiQueue = remaining;
  await store.save({ skipSync: true });
  return count;
}

// --- 32kbps MediaRecorder + Auto-Calibrated Silence Detection ---
export async function createAudioRecorder({ autoStopSilence = false, onAutoStop = null } = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : (MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : '');

  const recorder = new MediaRecorder(stream, {
    ...(mimeType ? { mimeType } : {}),
    audioBitsPerSecond: 32000
  });

  const chunks = [];
  const startedAt = Date.now();
  let cancelled = false;
  let audioCtx = null;
  let rafId = null;

  recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };

  const cleanup = () => {
    if (rafId) cancelAnimationFrame(rafId);
    if (audioCtx) audioCtx.close().catch(() => {});
    stream.getTracks().forEach((t) => t.stop());
  };

  const stopPromise = new Promise((resolve) => {
    recorder.onstop = () => {
      cleanup();
      if (cancelled) return resolve(null);
      const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
      resolve({ blob, durationSec: Math.max(1, Math.round((Date.now() - startedAt) / 1000)) });
    };
  });

  recorder.start();

  // Auto-calibrated ambient silence detector for Hands-Free Walk Mode
  if (autoStopSilence && (window.AudioContext || window.webkitAudioContext)) {
    const AC = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AC();
    const src = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    src.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);

    let baseline = 0, samples = 0, spoke = false, quietSince = null;
    const monitor = () => {
      if (recorder.state !== 'recording') return;
      analyser.getByteFrequencyData(data);
      const avg = data.reduce((a, b) => a + b, 0) / data.length;
      if (samples < 18) { // ~300ms ambient calibration
        baseline = (baseline * samples + avg) / (samples + 1);
        samples++;
      } else {
        const threshold = Math.max(12, baseline + 8);
        if (avg > threshold) { spoke = true; quietSince = null; }
        else if (spoke) {
          if (!quietSince) quietSince = Date.now();
          if (Date.now() - quietSince > 1500) {
            recorder.stop();
            if (onAutoStop) onAutoStop();
            return;
          }
        }
      }
      rafId = requestAnimationFrame(monitor);
    };
    rafId = requestAnimationFrame(monitor);
  }

  return {
    stop: () => { if (recorder.state === 'recording') recorder.stop(); return stopPromise; },
    cancel: () => { cancelled = true; if (recorder.state === 'recording') recorder.stop(); else cleanup(); }
  };
}

// --- Wake Lock & TTS ---
let wakeLock = null;
export async function acquireWakeLock() {
  try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch (_) {}
}
export async function releaseWakeLock() {
  try { if (wakeLock) { await wakeLock.release(); wakeLock = null; } } catch (_) {}
}
export function speakText(text) {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) return resolve();
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.05;
    u.onend = () => setTimeout(resolve, 350);
    u.onerror = () => resolve();
    window.speechSynthesis.speak(u);
  });
}
