import { prefs } from './ui.js';
import { getLang, curLangId } from './lang.js';

/* ============ Đọc (TTS) bằng Web Speech API ============ */
const synth = window.speechSynthesis;
let voices = [];
function loadVoices() { voices = synth ? synth.getVoices() : []; }
if (synth) { loadVoices(); synth.addEventListener?.('voiceschanged', loadVoices); }

export const ttsSupported = !!synth;

/** Giọng đọc của thiết bị theo ngôn ngữ (en / ko / zh). Tiếng Quảng Đông (zh-HK, yue) không tính là tiếng Trung phổ thông. */
export function voicesFor(lang) {
  return voices.filter((v) => {
    const l = String(v.lang || '').replace('_', '-').toLowerCase();
    if (lang === 'ko') return l.startsWith('ko');
    if (lang === 'zh') return /^(zh|cmn)/.test(l) && !/hk|yue/.test(l);
    return l.startsWith('en');
  });
}
export const englishVoices = () => voicesFor('en');

/* ---- Phân loại giọng: Web Speech API không có trường "giới tính" nên đoán theo tên giọng phổ biến ---- */
const FEMALE_NAMES = /\b(zira|aria|jenny|hazel|susan|linda|sonia|libby|michelle|ana|emma|samantha|victoria|karen|moira|tessa|fiona|kate|serena|allison|ava|nicky|catherine|heera|natasha|clara|molly|olivia|joanna|salli|kimberly|ivy|amy|jessa|jane|siri|zoe|nora|google us english|sunhi|sun-hi|heami|yuna|seoyeon|sora|jimin|xiaoxiao|xiaoyi|xiaochen|xiaohan|xiaomeng|xiaomo|xiaoqiu|xiaorui|xiaoshuang|xiaoxuan|xiaoyan|xiaozhen|huihui|yaoyao|hsiaochen|hsiaoyu|tingting|meijia|mei-jia|lili)\b/i;
const MALE_NAMES = /\b(david|mark|guy|ryan|george|james|richard|christopher|eric|roger|steffan|brian|andrew|alfie|thomas|daniel|alex|fred|tom|aaron|arthur|oliver|rishi|gordon|liam|sean|mitchell|william|ethan|connor|matthew|joey|justin|kevin|russell|injoon|in-joon|bongjin|gookmin|hyunsu|yunxi|yunyang|yunjian|yunfeng|yunhao|yunxia|yunze|yunjie|kangkang|zhiwei|yunyi|wanlung|danny)\b/i;

export function voiceGender(v) {
  const s = `${v.name} ${v.voiceURI || ''}`;
  if (/female|#female|여성|女/i.test(s)) return 'female';
  if (/\bmale\b|#male|남성|男/i.test(s)) return 'male';
  if (/google (한국의|普通话|國語|国语)/i.test(s)) return 'female'; // giọng Google ko/zh chỉ có bản nữ
  if (FEMALE_NAMES.test(s)) return 'female';
  if (MALE_NAMES.test(s)) return 'male';
  return 'unknown';
}
export function voiceAccent(v) {
  if (/en[-_]GB/i.test(v.lang)) return 'uk';
  if (/en[-_]US/i.test(v.lang)) return 'us';
  if (/zh[-_](CN|Hans)|cmn[-_]Hans/i.test(v.lang)) return 'cn';
  if (/zh[-_](TW|Hant)/i.test(v.lang)) return 'tw';
  return 'other';
}

const quality = (v) => (/natural|neural|online/i.test(v.name) ? 3 : /google/i.test(v.name) ? 2 : v.localService === false ? 1 : 0);
const bestOf = (list) => [...list].sort((a, b) => quality(b) - quality(a))[0] || null;

/** Giọng cụ thể người dùng đã chọn cho một ngôn ngữ (tiếng Anh dùng khoá cũ prefs.voice). */
export const chosenVoiceId = (lang) => prefs.voices?.[lang] || (lang === 'en' ? prefs.voice : '') || '';

/**
 * Chọn giọng theo cài đặt: giọng cụ thể > (giọng Anh/Mỹ, chỉ tiếng Anh) + (nam/nữ).
 * Nếu máy không có giọng nam/nữ phù hợp thì mô phỏng bằng cao độ.
 */
export function resolveVoice(lang = curLangId()) {
  const all = voicesFor(lang);
  const id = chosenVoiceId(lang);
  if (id) {
    const v = all.find((x) => x.voiceURI === id);
    if (v) return { voice: v, pitch: 1, gender: voiceGender(v), simulated: false };
  }
  let pool = all;
  if (lang === 'en' && prefs.accent) {
    const f = pool.filter((v) => voiceAccent(v) === prefs.accent);
    if (f.length) pool = f;
  }
  const fav = (list) => { // ưu tiên giọng Mỹ (en) / Phổ thông Trung Quốc đại lục (zh)
    const want = lang === 'zh' ? 'cn' : 'us';
    const x = list.filter((v) => voiceAccent(v) === want);
    return x.length && !(lang === 'en' && prefs.accent) ? x : list;
  };
  if (prefs.gender) {
    const f = pool.filter((v) => voiceGender(v) === prefs.gender);
    if (f.length) return { voice: bestOf(fav(f)), pitch: 1, gender: prefs.gender, simulated: false };
    const g = all.filter((v) => voiceGender(v) === prefs.gender);
    if (g.length) return { voice: bestOf(fav(g)), pitch: 1, gender: prefs.gender, simulated: false };
    const base = bestOf(fav(pool)) || bestOf(all);
    return { voice: base, pitch: prefs.gender === 'male' ? 0.7 : 1.3, gender: prefs.gender, simulated: true };
  }
  const v = bestOf(fav(pool));
  return { voice: v, pitch: 1, gender: v ? voiceGender(v) : 'unknown', simulated: false };
}

let current = null;
export function stopSpeak() { if (synth) synth.cancel(); current = null; }

/** Đọc một đoạn văn; trả về Promise kết thúc khi đọc xong (hoặc bị huỷ). lang = en | ko | zh. */
export function speak(text, { rate = 1, lang = curLangId() } = {}) {
  return new Promise((resolve) => {
    if (!synth) return resolve(false);
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const { voice, pitch } = resolveVoice(lang);
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = getLang(lang).tts;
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
export function speakRepeat(text, { rate = 1, lang = curLangId(), times = prefs.repeat, gapMs = (prefs.gap ?? 1.5) * 1000, onRound } = {}) {
  let cancelled = false;
  let timer;
  const done = (async () => {
    for (let i = 0; !cancelled && (times === 0 || i < times); i++) {
      onRound?.(i + 1, times);
      const ok = await speak(text, { rate, lang });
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
export function startRecognition({ onInterim, onFinal, onError, continuous = true, lang = curLangId() } = {}) {
  if (!SR) throw new Error('unsupported');
  const rec = new SR();
  rec.lang = getLang(lang).stt;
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
