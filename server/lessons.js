import { db } from './db.js';
import { config } from './config.js';
import { chatJSON, bump, unbump } from './ollama.js';
import { LEVELS, getLevel, lessonMeta, levelGuide } from './curriculum.js';
import { hashInt, lerp } from './util.js';
import { langOrDefault, countUnits, badChars, hasRom, LANG_IDS } from './languages.js';

/*
 * Trường `en` trong nội dung bài = văn bản NGÔN NGỮ ĐÍCH (en/ko/zh); `vi` = tiếng Việt; `rom` = phiên âm (ko/zh).
 */
const systemFor = (lang) => `You are an expert ${langOrDefault(lang).engName} teacher who writes lesson material for Vietnamese learners.
Always answer with ONE valid JSON object that follows the requested structure. No markdown, no commentary.
Vietnamese text must be natural and correct, with full Vietnamese diacritics.`;

const str = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const arr = (v) => (Array.isArray(v) ? v : []);
const countWords = (s, lang = 'en') => countUnits(s, lang);

// ---------- JSON schemas gửi cho Ollama (structured output) ----------
const S = { type: 'string' };
const baseSchemas = {
  listening: {
    type: 'object',
    properties: {
      title: S, titleVi: S, emoji: S,
      sentences: { type: 'array', items: { type: 'object', properties: { en: S, vi: S }, required: ['en', 'vi'] } },
    },
    required: ['title', 'titleVi', 'emoji', 'sentences'],
  },
  writing: {
    type: 'object',
    properties: {
      title: S, titleVi: S, emoji: S,
      sentences: { type: 'array', items: { type: 'object', properties: { vi: S, en: S, alt: S }, required: ['vi', 'en'] } },
      glossary: { type: 'array', items: { type: 'object', properties: { vi: S, en: S }, required: ['vi', 'en'] } },
    },
    required: ['title', 'titleVi', 'emoji', 'sentences'],
  },
  speaking: {
    type: 'object',
    properties: {
      title: S, titleVi: S, emoji: S, scenario: S, scenarioVi: S, aiRole: S, userRole: S,
      turns: {
        type: 'array',
        items: {
          type: 'object',
          properties: { ai: S, aiVi: S, task: S, sample: S, starters: { type: 'array', items: S } },
          required: ['ai', 'aiVi', 'task', 'sample'],
        },
      },
      closing: S, closingVi: S,
    },
    required: ['title', 'titleVi', 'emoji', 'scenario', 'scenarioVi', 'aiRole', 'userRole', 'turns', 'closing'],
  },
  reading: {
    type: 'object',
    properties: {
      title: S, titleVi: S, emoji: S,
      sentences: { type: 'array', items: S },
      vocab: { type: 'array', items: { type: 'object', properties: { word: S, vi: S }, required: ['word', 'vi'] } },
      questions: {
        type: 'array',
        items: {
          type: 'object',
          properties: { q: S, qVi: S, options: { type: 'array', items: S }, answer: { type: 'integer' } },
          required: ['q', 'options', 'answer'],
        },
      },
    },
    required: ['title', 'titleVi', 'emoji', 'sentences', 'vocab', 'questions'],
  },
};

/** Thêm trường phiên âm (rom) vào schema cho ko/zh; tiếng Anh giữ nguyên schema cũ. */
function schemaFor(skill, lang) {
  const sch = JSON.parse(JSON.stringify(baseSchemas[skill]));
  if (!hasRom(lang)) return sch;
  const P = sch.properties;
  if (skill === 'listening' || skill === 'writing') P.sentences.items.properties.rom = S;
  if (skill === 'speaking') { P.turns.items.properties.aiRom = S; P.turns.items.properties.sampleRom = S; P.closingRom = S; }
  if (skill === 'reading') {
    P.rom = { type: 'array', items: S };
    P.vocab.items.properties.rom = S;
  }
  return sch;
}

// ---------- Prompt ----------
function lengthRule(m) {
  const LG = langOrDefault(m.lang);
  if (m.lang === 'zh') return `Each Chinese sentence must have between ${m.wmin} and ${m.wmax} Chinese characters (punctuation not counted). Do not use digits: write numbers with Chinese characters.`;
  if (m.lang === 'ko') return `Each Korean sentence must have between ${m.wmin} and ${m.wmax} space-separated words (어절). Do not use digits: write numbers in Hangul.`;
  return `Each English sentence must have between ${m.wmin} and ${m.wmax} words. Do not use digits: write numbers as words.`;
}

function buildPrompt(m) {
  const lang = m.lang || 'en';
  const LG = langOrDefault(lang);
  const L = getLevel(m.level);
  const T = LG.engName; // tên ngôn ngữ đích cho AI
  const Ts = { en: 'English', ko: 'Korean', zh: 'Chinese' }[lang];
  const rom = hasRom(lang);
  const lvName = lang === 'en' ? L.cefr : LG.levelLabels[m.level];
  const note = lang === 'en' ? '' : `
IMPORTANT: the JSON keys such as "en", "title", "ai", "sample", "q" are only field names. Every value described as ${Ts} text MUST really be written in ${T}, never in English. Vietnamese fields ("vi", "titleVi", "aiVi", "task", "scenarioVi", "feedback"...) are in Vietnamese.`;
  const romRule = rom ? ` Every ${Ts} text also needs its romanization in the "rom"-type field next to it: ${LG.romName}, written in lowercase Latin letters (proper nouns capitalised), with correct syllable spacing; never put Hangul/Chinese characters in it.` : '';
  const head = `Level: ${L.name} (${lvName}). ${levelGuide(m.level, lang)}\nTopic: "${m.topic}". Text type: ${m.format}.\nThis is lesson number ${m.idx} of this level, so it must be ${m.idx <= 3 ? 'very gentle, an easy start' : m.idx < 10 ? 'easy' : 'a bit more demanding than earlier lessons'}.${note}`;
  const viLen = (k) => Math.round(lerp(L.wmin[0], L.wmin[1], m.difficulty) * k);
  switch (m.skill) {
    case 'listening':
      return `${head}
Write ONE coherent mini text of exactly ${m.sentences} sentences for a dictation exercise (the learner listens to each sentence and types it). Sentences must be read aloud easily and make sense on their own in order (a continuous story or description).
${lengthRule(m)}
${LG.punct}${romRule}
Return JSON: {"title": short ${Ts} title, "titleVi": Vietnamese title, "emoji": one emoji, "sentences": [{"en": ${Ts} sentence,${rom ? ' "rom": its romanization,' : ''} "vi": Vietnamese translation}] }.`;
    case 'writing':
      return `${head}
Write ONE natural, coherent Vietnamese paragraph of exactly ${m.sentences} sentences about the topic (${m.format}) for a translation exercise Vietnamese→${Ts}. The Vietnamese must be easy to translate at this level. Vietnamese sentences should be ${Math.max(5, viLen(0.9))}-${Math.max(8, Math.round(lerp(L.wmax[0], L.wmax[1], m.difficulty) * 1.1))} words long.
For each sentence give "vi" (Vietnamese), "en" (the best natural ${Ts} translation at this level${rom ? ', follow ' + LG.punct.split('.')[0].toLowerCase() : ''}), ${rom ? '"rom" (romanization of that translation), ' : ''}and "alt" (a second acceptable ${Ts} translation using different wording, or an empty string).
Also give a "glossary" of ${m.level === 'kids' || m.level === 'a1' ? '4-6' : m.level === 'a2' ? '3-5' : '0-3'} useful words/phrases: [{"vi","en"${rom ? ',"rom"' : ''}}] ("en" = the ${Ts} word).
${lang === 'en' ? 'Do not use digits in the English text.' : `Do not use digits or Latin letters in the ${Ts} text.`}${romRule}
Return JSON: {"title","titleVi","emoji","sentences":[{"vi","en",${rom ? '"rom",' : ''}"alt"}],"glossary":[{"vi","en"${rom ? ',"rom"' : ''}}]}.`;
    case 'speaking':
      return `${head}
Write a realistic ${T} role-play dialogue between an AI character and a learner (a ${m.format} situation). The AI speaks first and opens the conversation. There are exactly ${m.turns} turns; in each turn the AI says a line ("ai"), then the learner replies.
Fields per turn: "ai" (what the AI says, ${m.level === 'kids' ? '3-8' : `${Math.max(5, m.wmin - 2)}-${m.wmax}`} ${lang === 'zh' ? 'characters' : 'words'}), ${rom ? '"aiRom" (romanization), ' : ''}"aiVi" (Vietnamese translation), "task" (a Vietnamese instruction telling the learner what to say, e.g. "Hãy chào và nói tên của bạn"), "sample" (a good model reply in ${Ts}, ${m.wmin}-${m.wmax} ${lang === 'zh' ? 'characters' : 'words'}), ${rom ? '"sampleRom" (romanization of the sample), ' : ''}"starters" (2-3 short ${Ts} sentence beginnings the learner can start with).
Each AI line must follow naturally from the previous learner's model reply. Add a final "closing" line from the AI (${rom ? 'with "closingRom", ' : ''}and "closingVi"). ${lang === 'en' ? 'Do not use digits.' : `Do not use digits or Latin letters in ${Ts} text.`}
Also give "scenario" (one ${Ts} sentence describing the situation), "scenarioVi" (Vietnamese), "aiRole" and "userRole" (short ${Ts} words, e.g. waiter / customer).${romRule}
Return JSON: {"title","titleVi","emoji","scenario","scenarioVi","aiRole","userRole","turns":[{"ai",${rom ? '"aiRom",' : ''}"aiVi","task","sample",${rom ? '"sampleRom",' : ''}"starters":[]}],"closing",${rom ? '"closingRom",' : ''}"closingVi"}.`;
    case 'reading':
      return `${head}
Write ONE engaging text of exactly ${m.sentences} sentences to be READ ALOUD by the learner. The sentences form a continuous passage. ${lengthRule(m)}
${LG.punct}
Also give "vocab": ${m.level === 'kids' ? '3-4' : '4-6'} key words from the text with Vietnamese meanings${rom ? ' (and their romanization)' : ''}, and exactly ${m.questions} multiple-choice reading-comprehension questions in ${Ts} (field "q", plus "qVi" Vietnamese), each with exactly 4 short "options" in ${Ts} and "answer" = index (0-3) of the single correct option. The answer must be clearly supported by the text.${rom ? ' Also give "rom": an array with the romanization of each sentence, in the same order and with the same length as "sentences".' : ''}${romRule}
Return JSON: {"title","titleVi","emoji","sentences":[string],${rom ? '"rom":[string],' : ''}"vocab":[{"word",${rom ? '"rom",' : ''}"vi"}],"questions":[{"q","qVi","options":[4 strings],"answer":0}]}.`;
    default:
      throw new Error('skill?');
  }
}

// ---------- Validation / chuẩn hoá ----------
function needText(s, what) {
  if (!s) throw new Error(`thiếu ${what}`);
  return s;
}

function finishHead(raw) {
  return {
    title: needText(str(raw.title), 'title').slice(0, 80),
    titleVi: str(raw.titleVi).slice(0, 80) || str(raw.title),
    emoji: (str(raw.emoji) || '📘').slice(0, 4),
  };
}

const withRom = (lang, obj, rom) => (hasRom(lang) ? { ...obj, rom: str(rom) } : obj);

function validators(m) {
  const lang = m.lang || 'en';
  const rom = hasRom(lang);
  const minCount = Math.max(2, m.sentences - 2);
  const okText = (t) => t && !badChars(t, lang);
  const cnt = (t) => countWords(t, lang);
  const slack = lang === 'zh' ? 10 : 8;
  return {
    listening(raw) {
      const sentences = arr(raw.sentences)
        .map((x) => withRom(lang, { en: str(x?.en ?? x), vi: str(x?.vi) }, x?.rom))
        .filter((x) => okText(x.en) && cnt(x.en) <= m.wmax + slack && cnt(x.en) >= 2);
      if (sentences.length < minCount) throw new Error(`chỉ có ${sentences.length} câu hợp lệ`);
      return { ...finishHead(raw), sentences: sentences.slice(0, m.sentences) };
    },
    writing(raw) {
      const sentences = arr(raw.sentences)
        .map((x) => withRom(lang, { vi: str(x?.vi), en: str(x?.en), alt: str(x?.alt) }, x?.rom))
        .filter((x) => x.vi && x.en && cnt(x.en) >= 2 && !badChars(x.en, lang));
      if (sentences.length < minCount) throw new Error(`chỉ có ${sentences.length} câu hợp lệ`);
      const glossary = arr(raw.glossary)
        .map((g) => withRom(lang, { vi: str(g?.vi), en: str(g?.en) }, g?.rom))
        .filter((g) => g.vi && g.en)
        .slice(0, 6);
      return { ...finishHead(raw), sentences: sentences.slice(0, m.sentences), glossary };
    },
    speaking(raw) {
      const turns = arr(raw.turns)
        .map((t) => {
          const o = {
            ai: str(t?.ai), aiVi: str(t?.aiVi), task: str(t?.task), sample: str(t?.sample),
            starters: arr(t?.starters).map(str).filter(Boolean).slice(0, 3),
          };
          return rom ? { ...o, aiRom: str(t?.aiRom), sampleRom: str(t?.sampleRom) } : o;
        })
        .filter((t) => t.ai && t.task && t.sample);
      if (turns.length < Math.max(2, m.turns - 1)) throw new Error(`chỉ có ${turns.length} lượt thoại hợp lệ`);
      const out = {
        ...finishHead(raw),
        scenario: needText(str(raw.scenario), 'scenario'),
        scenarioVi: str(raw.scenarioVi),
        aiRole: str(raw.aiRole) || (lang === 'en' ? 'Partner' : lang === 'ko' ? '상대방' : '对方'),
        userRole: str(raw.userRole) || (lang === 'en' ? 'You' : lang === 'ko' ? '나' : '我'),
        turns: turns.slice(0, m.turns),
        closing: str(raw.closing) || (lang === 'en' ? 'Great talking to you. See you soon!' : lang === 'ko' ? '이야기해서 즐거웠어요. 또 만나요!' : '很高兴和你聊天，下次见！'),
        closingVi: str(raw.closingVi),
      };
      return rom ? { ...out, closingRom: str(raw.closingRom) } : out;
    },
    reading(raw) {
      const romArr = arr(raw.rom);
      const pairs = arr(raw.sentences).map((x, k) => ({ en: str(x), rom: str(romArr[k]) }))
        .filter((p) => p.en && cnt(p.en) >= 2 && !badChars(p.en, lang));
      if (pairs.length < minCount) throw new Error(`chỉ có ${pairs.length} câu hợp lệ`);
      const use = pairs.slice(0, m.sentences);
      const vocab = arr(raw.vocab).map((v) => withRom(lang, { word: str(v?.word), vi: str(v?.vi) }, v?.rom)).filter((v) => v.word && v.vi).slice(0, 6);
      const questions = arr(raw.questions)
        .map((q) => ({
          q: str(q?.q), qVi: str(q?.qVi), options: arr(q?.options).map(str).filter(Boolean).slice(0, 4),
          answer: Number.isInteger(q?.answer) ? q.answer : -1,
        }))
        .filter((q) => q.q && q.options.length === 4 && q.answer >= 0 && q.answer < 4 && new Set(q.options).size === 4)
        .slice(0, m.questions);
      const out = { ...finishHead(raw), sentences: use.map((p) => p.en), vocab, questions };
      return rom ? { ...out, rom: use.map((p) => p.rom) } : out;
    },
  };
}

// ---------- Lưu trữ + sinh ----------
const inflight = new Map();

function parseRow(row) {
  return { id: row.id, lang: row.lang || 'en', skill: row.skill, level: row.level, idx: row.idx, topic: row.topic, model: row.model, content: JSON.parse(row.content) };
}

export function findLesson(lang, skill, level, idx) {
  const row = db.prepare('SELECT * FROM lessons WHERE lang=? AND skill=? AND level=? AND idx=?').get(lang, skill, level, idx);
  return row ? parseRow(row) : null;
}

export function lessonById(id) {
  const row = db.prepare('SELECT * FROM lessons WHERE id=?').get(id);
  return row ? parseRow(row) : null;
}

export const lessonExists = (lang, skill, level, idx) =>
  !!db.prepare('SELECT 1 FROM lessons WHERE lang=? AND skill=? AND level=? AND idx=?').get(lang, skill, level, idx);

async function generate(lang, skill, level, idx, priority) {
  const m = lessonMeta(skill, level, idx, lang);
  const tag = `${lang}:${skill}:${level}:${idx}`;
  const t0 = Date.now();
  const heavy = lang === 'en' ? 1 : hasRom(lang) ? 1.9 : 1.5; // chữ Hàn/Hán tốn nhiều token hơn + phiên âm
  const content = await chatJSON({
    system: systemFor(lang),
    user: buildPrompt(m),
    schema: schemaFor(skill, lang),
    validate: validators(m)[skill],
    temperature: 0.8,
    seed: hashInt(lang === 'en' ? `${skill}:${level}:${idx}` : tag),
    numPredict: Math.round((skill === 'speaking' ? 2200 : 1600) * heavy),
    priority,
    tag,
  });
  // INSERT OR IGNORE + select: nếu hai tiến trình cùng sinh, bản được lưu trước sẽ thắng => mọi người cùng một bài.
  db.prepare('INSERT OR IGNORE INTO lessons (lang, skill, level, idx, topic, content, model, created_at) VALUES (?,?,?,?,?,?,?,?)').run(
    lang, skill, level, idx, m.topic, JSON.stringify(content), config.ollamaModel, Date.now(),
  );
  console.log(`[lesson] ${tag} (${m.topic}) sinh xong sau ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  return findLesson(lang, skill, level, idx);
}

/** Lấy bài (sinh bằng AI nếu chưa có). priority 0 = người dùng đang chờ. */
export function getLesson(lang, skill, level, idx, priority = 0) {
  const existing = findLesson(lang, skill, level, idx);
  if (existing) return Promise.resolve(existing);
  const key = `${lang}:${skill}:${level}:${idx}`;
  if (inflight.has(key)) {
    if (priority === 0) bump(key);
    return inflight.get(key);
  }
  const p = generate(lang, skill, level, idx, priority).finally(() => {
    inflight.delete(key);
    unbump(key);
  });
  inflight.set(key, p);
  return p;
}

/** Sinh trước trong nền (lỗi được bỏ qua). */
export function prefetch(lang, skill, level, idx, priority = 2) {
  if (!config.prefetch || lessonExists(lang, skill, level, idx) || inflight.has(`${lang}:${skill}:${level}:${idx}`)) return;
  getLesson(lang, skill, level, idx, priority).catch((e) => console.warn(`[prefetch] ${lang}:${skill}:${level}:${idx} lỗi: ${e.message}`));
}

/** Làm nóng bài đầu của 4 kỹ năng ở các (ngôn ngữ, cấp độ) người dùng đang dùng (không sinh thừa những thứ chưa ai học). */
export function warmUp(pairs = [['en', 'kids'], ['en', 'a1']]) {
  if (!config.prefetch) return;
  const seen = new Set();
  for (const [lang, level] of pairs) {
    const k = `${lang}:${level}`;
    if (seen.has(k) || !LANG_IDS.includes(lang) || !LEVELS.some((l) => l.id === level)) continue;
    seen.add(k);
    for (const skill of ['listening', 'writing', 'speaking', 'reading']) prefetch(lang, skill, level, 1, 1);
  }
}

/** Xuất để kiểm thử. */
export { buildPrompt, validators, schemaFor };
