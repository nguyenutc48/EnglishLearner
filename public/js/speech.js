import { prefs } from './ui.js';

/* ============ Đọc (TTS) bằng Web Speech API ============ */
const synth = window.speechSynthesis;
let voices = [];
function loadVoices() { voices = synth ? synth.getVoices() : []; }
if (synth) { loadVoices(); synth.addEventListener?.('voiceschanged', loadVoices); }

export const ttsSupported = !!synth;
export const englishVoices = () => voices.filter((v) => /^en[-_]/i.test(v.lang));

/* ---- Phân loại giọng: Web Speech API không có trường "giới tính" nên đoán theo tên giọng phổ biến ---- */
const FEMALE_NAMES = /\b(zira|aria|jenny|hazel|susan|linda|sonia|libby|michelle|ana|emma|samantha|victoria|karen|moira|tessa|fiona|kate|serena|allison|ava|nicky|catherine|heera|natasha|clara|molly|olivia|joanna|salli|kimberly|ivy|amy|jessa|jane|siri|zoe|nora|google us english)\b/i;
const MALE_NAMES = /\b(david|mark|guy|ryan|george|james|richard|christopher|eric|roger|steffan|brian|andrew|alfie|thomas|daniel|alex|fred|tom|aaron|arthur|oliver|rishi|gordon|liam|sean|mitchell|william|ethan|connor|matthew|joey|justin|kevin|russell)\b/i;

export function voiceGender(v) {
  const s = `${v.name} ${v.voiceURI || ''}`;
  if (/female|#female/i.test(s)) return 'female';
  if (/\bmale\b|#male/i.test(s)) return 'male';
  if (FEMALE_NAMES.test(s)) return 'female';
  if (MALE_NAMES.test(s)) return 'male';
  return 'unknown';
}
export function voiceAccent(v) {
  if (/en[-_]GB/i.test(v.lang)) return 'uk';
  if (/en[-_]US/i.test(v.lang)) return 'us';
  return 'other';
}

const quality = (v) => (/natural|neural|online/i.test(v.name) ? 3 : /google/i.test(v.name) ? 2 : v.localService === false ? 1 : 0);
const bestOf = (list) => [...list].sort((a, b) => quality(b) - quality(a))[0] || null;

/** Chọn giọng theo cài đặt: giọng cụ thể > (giọng Anh/Mỹ) + (nam/nữ). Nếu máy không có giọng nam/nữ thì mô phỏng bằng cao độ. */
export function resolveVoice() {
  const en = englishVoices();
  if (prefs.voice) {
    const v = en.find((x) => x.voiceURI === prefs.voice);
    if (v) return { voice: v, pitch: 1, gender: voiceGender(v), simulated: false };
  }
  let pool = en;
  if (prefs.accent) {
    const f = pool.filter((v) => voiceAccent(v) === prefs.accent);
    if (f.length) pool = f;
  }
  if (prefs.gender) {
    const f = pool.filter((v) => voiceGender(v) === prefs.gender);
    if (f.length) {
      const us = prefs.accent ? [] : f.filter((v) => voiceAccent(v) === 'us'); // mặc định ưu tiên giọng Mỹ
      return { voice: bestOf(us.length ? us : f), pitch: 1, gender: prefs.gender, simulated: false };
    }
    // thử bỏ lọc giọng Anh/Mỹ trước khi mô phỏng
    const g = en.filter((v) => voiceGender(v) === prefs.gender);
    if (g.length) return { voice: bestOf(g), pitch: 1, gender: prefs.gender, simulated: false };
    const base = bestOf(pool) || bestOf(en);
    return { voice: base, pitch: prefs.gender === 'male' ? 0.7 : 1.3, gender: prefs.gender, simulated: true };
  }
  const us = pool.filter((v) => voiceAccent(v) === 'us');
  const v = bestOf(us.length ? us : pool);
  return { voice: v, pitch: 1, gender: v ? voiceGender(v) : 'unknown', simulated: false };
}

let current = null;
export function stopSpeak() { if (synth) synth.cancel(); current = null; }

/** Đọc một đoạn văn; trả về Promise kết thúc khi đọc xong (hoặc bị huỷ). */
export function speak(text, { rate = 1 } = {}) {
  return new Promise((resolve) => {
    if (!synth) return resolve(false);
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const { voice, pitch } = resolveVoice();
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-US';
    u.rate = Math.max(0.3, Math.min(1.6, rate * (prefs.rate || 1)));
    u.pitch = pitch;
    u.onend = () => resolve(true);
    u.onerror = () => resolve(false);
    current = u;
    // Chrome đôi khi kẹt hàng đợi sau cancel(): đẩy sang tick sau
    setTimeout(() => synth.speak(u), 30);
  });
}

/**
 * Phát một câu nhiều lần liên tiếp (times = 0 nghĩa là lặp mãi cho tới khi bấm dừng), nghỉ gapMs giữa các lần.
 * Trả về { stop(), done: Promise }.
 */
export function speakRepeat(text, { rate = 1, times = prefs.repeat, gapMs = (prefs.gap ?? 1.5) * 1000, onRound } = {}) {
  let cancelled = false;
  let timer;
  const done = (async () => {
    for (let i = 0; !cancelled && (times === 0 || i < times); i++) {
      onRound?.(i + 1, times);
      const ok = await speak(text, { rate });
      if (!ok && !cancelled) break; // TTS lỗi/không hỗ trợ: đừng lặp vô hạn
      if (cancelled || (times !== 0 && i >= times - 1)) break;
      await new Promise((r) => { timer = setTimeout(r, gapMs); });
    }
  })();
  return { stop() { cancelled = true; clearTimeout(timer); stopSpeak(); }, done };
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
