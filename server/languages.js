/**
 * NGÔN NGỮ ĐÍCH — mỗi ngôn ngữ có mã, tên, cách đọc (TTS/STT), cách tách từ để chấm điểm,
 * hướng dẫn trình độ cho AI và hệ số quy đổi độ dài/tốc độ đọc.
 *
 * Quy ước dữ liệu: trong nội dung bài học, trường `en` luôn là VĂN BẢN NGÔN NGỮ ĐÍCH (tên cũ giữ lại để
 * các bài tiếng Anh đã lưu vẫn dùng được), `vi` là tiếng Việt, `rom` là phiên âm (pinyin / romaja) nếu có.
 */

export const DEFAULT_LANG = 'en';

export const LANGS = {
  en: {
    id: 'en', name: 'Tiếng Anh', short: 'Anh', native: 'English', flag: '🇬🇧', engName: 'English',
    tts: 'en-US', stt: 'en-US', script: 'latin', romName: null,
    unit: 'từ', lenFactor: 1, speedFactor: 1, typoMin: 4,
    levelLabels: { kids: 'Pre-A1', a1: 'A1', a2: 'A2', b1: 'B1', b2: 'B2', c1: 'C1' },
    sample: 'Hello! This is how I sound. Let us practise English together.',
    punct: "Use ordinary punctuation only (. , ? ! '). No quotation marks, no abbreviations, no lists.",
  },
  ko: {
    id: 'ko', name: 'Tiếng Hàn', short: 'Hàn', native: '한국어', flag: '🇰🇷', engName: 'Korean',
    tts: 'ko-KR', stt: 'ko-KR', script: 'hangul', romName: 'romaja (Revised Romanization)',
    unit: 'cụm từ', lenFactor: 0.7, speedFactor: 0.8, typoMin: 3,
    levelLabels: { kids: 'Pre-TOPIK', a1: 'TOPIK 1', a2: 'TOPIK 2', b1: 'TOPIK 3', b2: 'TOPIK 4', c1: 'TOPIK 5–6' },
    sample: '안녕하세요! 저는 이렇게 말해요. 같이 한국어를 연습해요.',
    punct: 'Use ordinary punctuation only (. , ? !). Write Hangul only: no Hanja, no Latin letters, no quotation marks, no lists. Sentences are separated by spaces between words (띄어쓰기) as in standard Korean.',
  },
  zh: {
    id: 'zh', name: 'Tiếng Trung', short: 'Trung', native: '中文', flag: '🇨🇳', engName: 'Mandarin Chinese (Simplified characters)',
    tts: 'zh-CN', stt: 'zh-CN', script: 'han', romName: 'pinyin with tone marks',
    unit: 'chữ', lenFactor: 1.6, speedFactor: 2.0, typoMin: 99,
    levelLabels: { kids: 'Pre-HSK', a1: 'HSK 1', a2: 'HSK 2', b1: 'HSK 3–4', b2: 'HSK 5', c1: 'HSK 6' },
    sample: '你好！我就是这样说话的。我们一起练习中文吧。',
    punct: 'Write Simplified Chinese characters only, using full-width Chinese punctuation (，。？！). No Latin letters, no pinyin inside the sentence, no quotation marks, no lists, no spaces between characters.',
  },
};

export const LANG_IDS = Object.keys(LANGS);
export const getLang = (id) => LANGS[id] || null;
export const langOrDefault = (id) => LANGS[id] || LANGS[DEFAULT_LANG];
export const hasRom = (lang) => !!langOrDefault(lang).romName;

/** Hướng dẫn trình độ (viết bằng tiếng Anh, gửi cho AI) theo ngôn ngữ × cấp độ. Tiếng Anh nằm trong curriculum.js. */
export const LEVEL_GUIDES = {
  ko: {
    kids: 'Pre-TOPIK for young children aged 4-9. Use only the ~150 most common words (animals, colours, family, food, body, school, weather). Numbers must be written in Hangul words. Only very short, cheerful sentences in polite -아요/어요 style, e.g. "저는 고양이를 좋아해요.", "이것은 우리 엄마예요.", "강아지가 달려요.". No Hanja, no difficult grammar.',
    a1: 'TOPIK 1 (A1). About the 800 most common words. Polite -아요/어요 and -ㅂ니다/습니다 endings, 이에요/예요, 있어요/없어요, past -았/었어요, -고 싶어요, -(으)세요, basic particles (은/는, 이/가, 을/를, 에, 에서, 도, 와/과). No idioms.',
    a2: 'TOPIK 2 (A2). About the 1500 most common words. Future -(으)ㄹ 거예요, -아/어서, -(으)니까, -(으)ㄹ 수 있다/없다, -지만, -는 것, comparison with 보다, simple connectors (그리고, 그래서, 하지만). Very few idioms.',
    b1: 'TOPIK 3 (B1). Noun-modifying forms -(으)ㄴ/는/(으)ㄹ, -(으)면, -는데/(으)ㄴ데, -(으)려고, -기 때문에, -게 되다, simple indirect speech, honorifics (-(으)시-). Everyday life, work, study and travel topics with opinions and reasons.',
    b2: 'TOPIK 4 (B2). Passive and causative forms, -다고 하다 reported speech, -(으)ㄹ 뿐만 아니라, -도록, -는 바람에, common idioms (관용 표현) and Sino-Korean vocabulary. Abstract and professional topics, clear argumentation.',
    c1: 'TOPIK 5-6 (C1). Formal and written registers (-ㅂ니다 / -다 plain written style), sophisticated Sino-Korean vocabulary, proverbs and four-character idioms, complex connectors and nuance. Natural, fluent, native-like text.',
  },
  zh: {
    kids: 'Pre-HSK for young children aged 4-9. Use only the ~100 most common characters/words (animals, colours, family, food, body, school, weather). Numbers written as Chinese characters. Only very short, cheerful sentences such as "我喜欢猫。", "这是我的妈妈。", "小狗会跑。". No difficult grammar.',
    a1: 'HSK 1 (A1). Only the 150 HSK 1 words. Simple sentences with 是, 有, 在, 很, 不, 吗, 的; 想, 喜欢, 要; numbers and measure words. No idioms.',
    a2: 'HSK 2 (A2). HSK 1-2 vocabulary (300 words). 了, 过, 正在/在, 比, 因为…所以, 可以/会/能, 一边…一边, simple comparison and time expressions.',
    b1: 'HSK 3-4 (B1). HSK 3-4 vocabulary (600-1200 words). 把 and 被 sentences, 虽然…但是, 如果…就, 越来越, result complements, 着, 一…就. Everyday life, work, study and travel with opinions and reasons.',
    b2: 'HSK 5 (B2). HSK 5 vocabulary (about 2500 words). 即使…也, 不仅…而且, 与其…不如, 对…来说, common chengyu (成语) and collocations. Abstract and professional topics, clear argumentation.',
    c1: 'HSK 6 (C1). HSK 6 vocabulary (5000 words), formal and written registers, chengyu (成语), literary expressions, complex sentence structures and nuance. Natural, fluent, native-like text.',
  },
};

/* ---------------------------------------------------------------------------------------------
 * Tách từ / ký tự để so khớp (chép chính tả, đọc to). Mỗi ngôn ngữ một cách:
 *  - en: từ chữ Latin, bỏ dấu câu, giữ dấu ' (don't)
 *  - ko: tách theo khoảng trắng, bỏ dấu câu (NFKC gộp jamo thành âm tiết)
 *  - zh: mỗi chữ Hán là một đơn vị (tiếng Trung không có khoảng trắng); chữ Latin/số đi liền là một đơn vị
 * ------------------------------------------------------------------------------------------- */
export function tokenize(s, lang = 'en') {
  const t = String(s || '').normalize('NFKC').toLowerCase();
  if (lang === 'zh') return t.match(/[㐀-䶿一-鿿豈-﫿]|[a-z0-9]+/g) || [];
  if (lang === 'ko') return t.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  return t
    .replace(/[’‘`´]/g, "'")
    .replace(/[-–—]/g, ' ')
    .replace(/[^a-z0-9'\s]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^'+|'+$/g, ''))
    .filter(Boolean);
}

/** Đếm "đơn vị" dùng để kiểm tra độ dài câu: từ (en), cụm từ (ko), chữ (zh). */
export function countUnits(s, lang = 'en') {
  const t = String(s || '').normalize('NFKC');
  if (lang === 'zh') return (t.match(/[㐀-䶿一-鿿豈-﫿]|[A-Za-z0-9]+/g) || []).length;
  return t.split(/\s+/).filter(Boolean).length;
}

/** Ký tự không mong muốn trong văn bản đích (chữ số; với ko/zh thì cả chữ Latin lẫn). */
export function badChars(s, lang = 'en') {
  if (/\d/.test(s)) return true;
  if (lang === 'ko') return /[A-Za-z一-鿿]/.test(s);
  if (lang === 'zh') return /[A-Za-z]/.test(s) || /[가-힯]/.test(s);
  return false;
}
