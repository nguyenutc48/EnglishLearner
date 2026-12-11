import { db } from './db.js';
import { config } from './config.js';
import { chatJSON } from './ollama.js';
import { HttpError, sha256 } from './util.js';
import { LANGS, langOrDefault, hasRom } from './languages.js';

/**
 * Từ điển song ngữ Việt <-> Anh do AI (Ollama) tra cứu, kết quả được CACHE trong CSDL:
 * từ đã tra một lần sẽ có ngay cho mọi người dùng, không gọi lại AI.
 */

const VI_RE = /[àáảãạăắằẳẵặâấầẩẫậđèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵ]/i;

const HANGUL_RE = /[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/;
const HAN_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

/** Hướng dịch hợp lệ: "<ngôn ngữ>2vi" hoặc "vi2<ngôn ngữ>" với ngôn ngữ ∈ en|ko|zh. */
export function parseDir(dir) {
  const m = /^(?:(en|ko|zh)2vi|vi2(en|ko|zh))$/.exec(String(dir || ''));
  if (!m) return null;
  return m[1] ? { dir, lang: m[1], toVi: true } : { dir, lang: m[2], toVi: false };
}

/** Tự nhận hướng dịch: chữ Hàn → ko2vi, chữ Hán → zh2vi, có dấu tiếng Việt → vi2<ngôn ngữ đang học>, còn lại → en2vi. */
export function detectDir(q, defLang = 'en') {
  if (HANGUL_RE.test(q)) return 'ko2vi';
  if (HAN_RE.test(q)) return 'zh2vi';
  if (VI_RE.test(q)) return `vi2${LANGS[defLang] ? defLang : 'en'}`;
  return 'en2vi';
}

export function kindOf(q) {
  if (HAN_RE.test(q)) return q.length <= 8 && !/[，。！？、；：,.!?;:]/.test(q) ? 'word' : 'text';
  const tokens = q.trim().split(/\s+/).length;
  return tokens <= 4 && q.length <= 40 && !/[.!?;:,]/.test(q) ? 'word' : 'text';
}

const str = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const arr = (v) => (Array.isArray(v) ? v : []);
const S = { type: 'string' };

const wordSchema = {
  type: 'object',
  properties: {
    headword: S, inflection: S, phonetic: S, translation: S,
    senses: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          pos: S, meaning: S, note: S,
          examples: { type: 'array', items: { type: 'object', properties: { en: S, vi: S }, required: ['en', 'vi'] } },
        },
        required: ['pos', 'meaning'],
      },
    },
  },
  required: ['headword', 'translation', 'senses'],
};
const textSchema = { type: 'object', properties: { translation: S, note: S }, required: ['translation'] };

/** Tiếng Anh giữ nguyên schema cũ; ko/zh thêm phiên âm (rom) và dạng khác (alt: Hanja / phồn thể). */
function schemaFor(kind, lang) {
  const base = JSON.parse(JSON.stringify(kind === 'text' ? textSchema : wordSchema));
  if (lang === 'en') return base;
  if (kind === 'text') base.properties.rom = S;
  else {
    base.properties.alt = S;
    base.properties.senses.items.properties.examples.items.properties.rom = S;
    base.required = ['headword', 'phonetic', 'translation', 'senses'];
    base.properties.senses.items.properties.examples.items.required = ['en', 'rom', 'vi'];
  }
  return base;
}

const NAMES = { en: 'English', ko: 'Korean', zh: 'Chinese' };
const systemFor = (lang) => `You are a precise ${NAMES[lang]}–Vietnamese bilingual dictionary and translator for Vietnamese learners of ${NAMES[lang]}.
Always answer with ONE valid JSON object, no markdown. Vietnamese must be natural, with full diacritics.`;

/** Prompt cho ko / zh (tiếng Anh dùng prompt gốc bên dưới). */
function promptAsian(lang, toVi, kind, q) {
  const Ts = NAMES[lang];
  const LG = LANGS[lang];
  const script = lang === 'ko' ? 'Hangul' : 'Simplified Chinese characters';
  if (kind === 'text') {
    return toVi
      ? `Translate this ${Ts} text into natural Vietnamese. Keep the meaning faithful.\nText: "${q}"\nReturn JSON {"translation": Vietnamese translation, "rom": the ${LG.romName} of the ${Ts} source text, "note": optional short Vietnamese note about an idiom, particle, register or tricky grammar, else empty string}.`
      : `Translate this Vietnamese text into natural, correct ${Ts} (${script}).\nText: "${q}"\nReturn JSON {"translation": ${Ts} translation in ${script}, "rom": the ${LG.romName} of that translation, "note": optional short Vietnamese note about word choice, politeness level or an alternative, else empty string}.`;
  }
  const exs = `"examples": 1-2 items {"en": a simple ${Ts} example sentence in ${script}, "rom": its ${LG.romName}, "vi": its Vietnamese translation}`;
  if (toVi) {
    return `Dictionary entry for the ${Ts} word or phrase: "${q}" (${Ts} → Vietnamese).
Return JSON:
- "headword": the dictionary form of the entry${lang === 'ko' ? ' (for verbs and adjectives the basic form ending in 다, e.g. "가다"; remove particles)' : ' in Simplified characters (if the query is in Traditional characters, convert it to Simplified)'}.
- "inflection": if the query is a conjugated or variant form, a very short Vietnamese note (e.g. "${lang === 'ko' ? 'dạng -아요 của 가다' : 'dạng phồn thể'}"), else "".
- "alt": ${lang === 'ko' ? 'the Hanja (Sino-Korean characters) if the word has one, else ""' : 'the Traditional-character form if it differs, else ""'}.
- "phonetic": REQUIRED, never empty: the ${LG.romName} of the headword${lang === 'zh' ? ' with tone marks, e.g. "xuéxiào"' : ', e.g. "hakgyo"'}.
- "translation": the most common Vietnamese meaning, very short.
- "senses": 1 to 4 senses, each {"pos": part of speech in English (noun, verb, adjective, adverb, particle, measure word, conjunction, pronoun, phrase, idiom...), "meaning": the Vietnamese meaning(s), "note": optional short Vietnamese usage note (register/politeness${lang === 'zh' ? ', measure word for nouns' : ', typical particles or conjugation'}) or "", ${exs}}.`;
  }
  return `Dictionary entry for the Vietnamese word or phrase: "${q}" (Vietnamese → ${Ts}).
Return JSON:
- "headword": the Vietnamese entry as given.
- "inflection": "".
- "alt": "".
- "phonetic": REQUIRED, never empty: the ${LG.romName} of the main ${Ts} equivalent given in "translation".
- "translation": the best common ${Ts} equivalent written in ${script}, very short.
- "senses": 1 to 4 senses, each {"pos": part of speech in English, "meaning": ${Ts} equivalent word(s)/phrase(s) for this sense written in ${script}, "note": short Vietnamese note on usage, politeness level or nuance (or ""), ${exs} using that equivalent}.`;
}

function prompt(dir, kind, q) {
  const pd = parseDir(dir);
  if (pd.lang !== 'en') return promptAsian(pd.lang, pd.toVi, kind, q);
  if (kind === 'text') {
    return dir === 'en2vi'
      ? `Translate this English text into natural Vietnamese. Keep the meaning faithful.\nText: "${q}"\nReturn JSON {"translation": Vietnamese translation, "note": optional short Vietnamese note about an idiom or tricky grammar, else empty string}.`
      : `Translate this Vietnamese text into natural, correct English.\nText: "${q}"\nReturn JSON {"translation": English translation, "note": optional short Vietnamese note about word choice or an alternative, else empty string}.`;
  }
  if (dir === 'en2vi') {
    return `Dictionary entry for the English word or phrase: "${q}".
Return JSON:
- "headword": the base form (lemma) of the entry. If the query is an inflected form (e.g. "went", "children"), give the base form ("go", "child"); otherwise the same as the query.
- "inflection": if the query is inflected, a very short Vietnamese note (e.g. "quá khứ của go"), else "".
- "phonetic": IPA of the query, e.g. "/ɡoʊ/".
- "translation": the most common Vietnamese meaning, very short.
- "senses": 1 to 4 senses, each {"pos": part of speech in English (noun, verb, adjective, adverb, preposition, conjunction, pronoun, interjection, phrase, idiom), "meaning": the Vietnamese meaning(s), "note": optional short Vietnamese usage note (or ""), "examples": 1-2 items {"en": a simple English example sentence using the word, "vi": its Vietnamese translation}}.`;
  }
  return `Dictionary entry for the Vietnamese word or phrase: "${q}" (Vietnamese → English).
Return JSON:
- "headword": the Vietnamese entry as given.
- "inflection": "".
- "phonetic": "".
- "translation": the best common English equivalent, very short.
- "senses": 1 to 4 senses, each {"pos": part of speech in English (noun, verb, adjective, adverb, phrase, idiom…), "meaning": English equivalent word(s)/phrase(s) for this sense, "note": short Vietnamese note on usage or nuance (or ""), "examples": 1-2 items {"en": a simple English example sentence using the English equivalent, "vi": Vietnamese translation}}.`;
}

/** AI đôi khi viết cả câu giải thích quanh phiên âm: chỉ giữ tối đa 2 đoạn IPA dạng /.../ */
export function cleanIpa(v) {
  const found = String(v ?? '').match(/\/[^/\s][^/]{0,40}\//g) || [];
  return [...new Set(found)].slice(0, 2).join('  ·  ');
}

function normalize(raw, dir, kind, q) {
  const lang = parseDir(dir).lang;
  const romOn = hasRom(lang);
  if (kind === 'text') {
    const translation = str(raw.translation);
    if (!translation) throw new Error('thiếu bản dịch');
    return { dir, lang, kind, query: q, translation, note: str(raw.note), ...(romOn ? { rom: str(raw.rom) } : {}) };
  }
  const senses = arr(raw.senses)
    .map((s) => ({
      pos: str(s?.pos).toLowerCase(),
      meaning: str(s?.meaning),
      note: str(s?.note),
      examples: arr(s?.examples).map((e) => ({ en: str(e?.en), vi: str(e?.vi), ...(romOn ? { rom: str(e?.rom) } : {}) })).filter((e) => e.en).slice(0, 2),
    }))
    .filter((s) => s.meaning)
    .slice(0, 4);
  const translation = str(raw.translation) || senses[0]?.meaning;
  if (!translation) throw new Error('thiếu nghĩa');
  return {
    dir, lang, kind, query: q,
    headword: str(raw.headword) || q,
    inflection: str(raw.inflection),
    phonetic: lang === 'en' ? (dir === 'en2vi' ? cleanIpa(raw.phonetic) : '') : str(raw.phonetic).slice(0, 80),
    ...(lang !== 'en' ? { alt: str(raw.alt).slice(0, 40) } : {}),
    translation, senses,
  };
}

export function normalizeQuery(q) {
  const s = String(q ?? '').replace(/\s+/g, ' ').trim();
  if (!s) throw new HttpError(400, 'Hãy nhập từ hoặc câu cần tra');
  if (s.length > 300) throw new HttpError(400, 'Tối đa 300 ký tự');
  return s;
}

export async function lookup(rawQuery, dirParam, defLang = 'en') {
  const q0 = normalizeQuery(rawQuery);
  const dir = parseDir(dirParam) ? dirParam : detectDir(q0, defLang);
  const lang = parseDir(dir).lang;
  const kind = kindOf(q0);
  const q = kind === 'word' ? q0.toLowerCase() : q0;
  const key = `${parseDir(dir).lang === 'en' ? 'd2' : 'd4'}|${config.ollamaModel}|${dir}|${kind}|${sha256(q)}`;
  const hit = db.prepare('SELECT result FROM dict_cache WHERE key=?').get(key);
  if (hit) return { lang, ...JSON.parse(hit.result), cached: true };

  const data = await chatJSON({
    system: systemFor(lang),
    user: prompt(dir, kind, q),
    schema: schemaFor(kind, lang),
    validate: (raw) => normalize(raw, dir, kind, q),
    temperature: 0,
    seed: 7,
    numPredict: (kind === 'text' ? 500 : 800) * (lang === 'en' ? 1 : 2),
    priority: 0,
    retries: 1,
  });
  db.prepare('INSERT OR REPLACE INTO dict_cache (key, result, ts) VALUES (?,?,?)').run(key, JSON.stringify(data), Date.now());
  return data;
}
