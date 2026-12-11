import { db } from './db.js';
import { config } from './config.js';
import { chatJSON } from './ollama.js';
import { HttpError, sha256 } from './util.js';

/**
 * Từ điển song ngữ Việt <-> Anh do AI (Ollama) tra cứu, kết quả được CACHE trong CSDL:
 * từ đã tra một lần sẽ có ngay cho mọi người dùng, không gọi lại AI.
 */

const VI_RE = /[àáảãạăắằẳẵặâấầẩẫậđèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵ]/i;

export const detectDir = (q) => (VI_RE.test(q) ? 'vi2en' : 'en2vi');

export function kindOf(q) {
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

const SYSTEM = `You are a precise English–Vietnamese bilingual dictionary and translator for Vietnamese learners of English.
Always answer with ONE valid JSON object, no markdown. Vietnamese must be natural, with full diacritics.`;

function prompt(dir, kind, q) {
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
  if (kind === 'text') {
    const translation = str(raw.translation);
    if (!translation) throw new Error('thiếu bản dịch');
    return { dir, kind, query: q, translation, note: str(raw.note) };
  }
  const senses = arr(raw.senses)
    .map((s) => ({
      pos: str(s?.pos).toLowerCase(),
      meaning: str(s?.meaning),
      note: str(s?.note),
      examples: arr(s?.examples).map((e) => ({ en: str(e?.en), vi: str(e?.vi) })).filter((e) => e.en).slice(0, 2),
    }))
    .filter((s) => s.meaning)
    .slice(0, 4);
  const translation = str(raw.translation) || senses[0]?.meaning;
  if (!translation) throw new Error('thiếu nghĩa');
  return {
    dir, kind, query: q,
    headword: str(raw.headword) || q,
    inflection: str(raw.inflection),
    phonetic: dir === 'en2vi' ? cleanIpa(raw.phonetic) : '',
    translation, senses,
  };
}

export function normalizeQuery(q) {
  const s = String(q ?? '').replace(/\s+/g, ' ').trim();
  if (!s) throw new HttpError(400, 'Hãy nhập từ hoặc câu cần tra');
  if (s.length > 300) throw new HttpError(400, 'Tối đa 300 ký tự');
  return s;
}

export async function lookup(rawQuery, dirParam) {
  const q0 = normalizeQuery(rawQuery);
  const dir = dirParam === 'en2vi' || dirParam === 'vi2en' ? dirParam : detectDir(q0);
  const kind = kindOf(q0);
  const q = kind === 'word' ? q0.toLowerCase() : q0;
  const key = `d2|${config.ollamaModel}|${dir}|${kind}|${sha256(q)}`;
  const hit = db.prepare('SELECT result FROM dict_cache WHERE key=?').get(key);
  if (hit) return { ...JSON.parse(hit.result), cached: true };

  const data = await chatJSON({
    system: SYSTEM,
    user: prompt(dir, kind, q),
    schema: kind === 'text' ? textSchema : wordSchema,
    validate: (raw) => normalize(raw, dir, kind, q),
    temperature: 0,
    seed: 7,
    numPredict: kind === 'text' ? 500 : 800,
    priority: 0,
    retries: 1,
  });
  db.prepare('INSERT OR REPLACE INTO dict_cache (key, result, ts) VALUES (?,?,?)').run(key, JSON.stringify(data), Date.now());
  return data;
}
