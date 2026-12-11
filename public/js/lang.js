// Ngôn ngữ đang học (en / ko / zh) và các hàm tiện ích phụ thuộc ngôn ngữ — dùng chung cho mọi màn hình.

const FALLBACK = {
  id: 'en', name: 'Tiếng Anh', short: 'Anh', native: 'English', flag: '🇬🇧', tts: 'en-US', stt: 'en-US', script: 'latin',
  romName: null, unit: 'từ', levelLabels: {}, sample: 'Hello! This is how I sound.',
};

export const store = { langs: [], cur: 'en' };

export function initLangs(langs) { store.langs = langs || []; }
export function setCurLang(id) { if (store.langs.some((l) => l.id === id)) store.cur = id; }
export const getLang = (id = store.cur) => store.langs.find((l) => l.id === id) || store.langs[0] || FALLBACK;
export const curLangId = () => store.cur;

/** Tên kỹ năng theo ngôn ngữ (kỹ năng Viết ghi rõ dịch sang tiếng nào). */
export function skillName(sk, langId = store.cur) {
  return sk.id === 'writing' ? `Viết - dịch Việt → ${getLang(langId).short}` : sk.name;
}

/** Nhãn cấp độ theo ngôn ngữ: CEFR cho tiếng Anh, TOPIK cho tiếng Hàn, HSK cho tiếng Trung. */
export const levelLabel = (level, langId = store.cur) => getLang(langId).levelLabels[level.id] || level.cefr;

export const hasRom = (langId = store.cur) => !!getLang(langId).romName;
export const romLabel = (langId = store.cur) => (langId === 'zh' ? 'Pinyin' : langId === 'ko' ? 'Romaja' : 'Phiên âm');

/* ---------- Tách đơn vị hiển thị / so khớp cho bài Đọc to ---------- */
const isPunct = (ch) => /[\p{P}\p{S}]/u.test(ch);

/** Các "ô chữ" hiển thị trong teleprompter: từ (en), cụm từ (ko), từng chữ Hán kèm dấu câu (zh). */
export function displayUnits(sentences, lang) {
  if (lang === 'zh') {
    const out = [];
    for (const ch of Array.from(sentences.join(''))) {
      if (/\s/.test(ch)) continue;
      if (isPunct(ch) && out.length) out[out.length - 1] += ch;
      else out.push(ch);
    }
    return out;
  }
  return sentences.join(' ').split(/\s+/).filter(Boolean);
}

/** Khoá so sánh đã chuẩn hoá của một ô chữ. */
export function unitKey(u, lang) {
  const t = u.normalize('NFKC').toLowerCase();
  if (lang === 'en') return t.replace(/[’‘`]/g, "'").replace(/[^a-z0-9']/g, '').replace(/^'+|'+$/g, '');
  return t.replace(/[^\p{L}\p{N}]/gu, '');
}

/** Chuỗi nhận dạng giọng nói → danh sách khoá so sánh. */
export function heardKeys(text, lang) {
  const t = text.normalize('NFKC').toLowerCase();
  if (lang === 'zh') return Array.from(t).filter((c) => /[\p{L}\p{N}]/u.test(c));
  return t.split(/\s+/).map((w) => unitKey(w, lang)).filter(Boolean);
}

function lev1(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i);
}

export function unitsNear(a, b, lang) {
  if (a === b) return true;
  if (lang === 'zh') return false;
  if (lang === 'ko') return a.length >= 3 && b.length >= 3 && lev1(a, b);
  return a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a));
}

/** Số lượng đơn vị đọc / phút → nhãn đơn vị. */
export const unitLabel = (lang) => getLang(lang).unit;
