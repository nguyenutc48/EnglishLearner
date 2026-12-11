import { prefs } from './ui.js';

/* ============ Đọc (TTS) bằng Web Speech API ============ */
const synth = window.speechSynthesis;
let voices = [];
function loadVoices() { voices = synth ? synth.getVoices() : []; }
if (synth) { loadVoices(); synth.addEventListener?.('voiceschanged', loadVoices); }

export const ttsSupported = !!synth;
export const englishVoices = () => voices.filter((v) => /^en[-_]/i.test(v.lang));

function pickVoice() {
  const en = englishVoices();
  if (prefs.voice) { const v = en.find((x) => x.voiceURI === prefs.voice); if (v) return v; }
  return (
    en.find((v) => /en[-_]US/i.test(v.lang) && /natural|neural|online|google|samantha|aria|jenny/i.test(v.name)) ||
    en.find((v) => /en[-_]US/i.test(v.lang)) || en[0] || null
  );
}

let current = null;
export function stopSpeak() { if (synth) synth.cancel(); current = null; }

/** Đọc một đoạn văn; trả về Promise kết thúc khi đọc xong (hoặc bị huỷ). */
export function speak(text, { rate = 1, pitch = 1 } = {}) {
  return new Promise((resolve) => {
    if (!synth) return resolve(false);
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-US';
    u.rate = Math.max(0.3, Math.min(1.6, rate * (prefs.rate || 1)));
    u.pitch = pitch;
    u.onend = () => resolve(true);
    u.onerror = () => resolve(false);
    current = u;
    // Chrome đôi khi kẹt hàng đợi sau cancel(): đẩy sang tick sau
    setTimeout(() => synth.speak(u), 30);
  });
}

/* ============ Nhận dạng giọng nói (STT) ============ */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const sttSupported = !!SR;

/**
 * Nhận dạng liên tục; tự khởi động lại khi trình duyệt tự dừng (im lặng).
 * Trả về { stop(): Promise<string>, getText() }.
 */
export function startRecognition({ onInterim, onFinal, onError, continuous = true } = {}) {
  if (!SR) throw new Error('unsupported');
  const rec = new SR();
  rec.lang = 'en-US';
  rec.continuous = continuous;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  let finalText = '';
  let stopped = false;
  let endResolve;
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) { finalText += `${r[0].transcript} `; onFinal?.(finalText.trim()); }
      else interim += r[0].transcript;
    }
    onInterim?.(interim, finalText);
  };
  rec.onerror = (e) => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    onError?.(e.error);
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') stopped = true;
  };
  rec.onend = () => {
    if (!stopped && continuous) { try { rec.start(); } catch { /* đang chạy */ } return; }
    endResolve?.(finalText.trim());
  };
  try { rec.start(); } catch (e) { onError?.(e.message); }
  return {
    getText: () => finalText.trim(),
    stop: () => new Promise((res) => {
      stopped = true;
      endResolve = res;
      try { rec.stop(); } catch { res(finalText.trim()); }
      setTimeout(() => res(finalText.trim()), 1500);
    }),
    abort: () => { stopped = true; try { rec.abort(); } catch { /* */ } },
  };
}

/* ============ Ghi âm bằng MediaRecorder ============ */
export const recorderSupported = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

export async function startRecording() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported?.(m));
  const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks = [];
  mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  mr.start(250);
  const release = () => stream.getTracks().forEach((t) => t.stop());
  return {
    stop: () => new Promise((resolve) => {
      mr.onstop = () => { release(); resolve(new Blob(chunks, { type: mr.mimeType || 'audio/webm' })); };
      try { mr.stop(); } catch { release(); resolve(null); }
    }),
    cancel: () => { try { mr.stop(); } catch { /* */ } release(); },
  };
}
