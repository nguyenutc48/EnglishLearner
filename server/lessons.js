import { db } from './db.js';
import { config } from './config.js';
import { chatJSON, bump, unbump } from './ollama.js';
import { LEVELS, getLevel, lessonMeta } from './curriculum.js';
import { hashInt } from './util.js';

const SYSTEM = `You are an expert English teacher who writes lesson material for Vietnamese learners.
Always answer with ONE valid JSON object that follows the requested structure. No markdown, no commentary.
Vietnamese text must be natural and correct, with full Vietnamese diacritics.`;

const str = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const arr = (v) => (Array.isArray(v) ? v : []);
const countWords = (s) => s.split(/\s+/).filter(Boolean).length;

// ---------- JSON schemas gửi cho Ollama (structured output) ----------
const S = { type: 'string' };
const schemas = {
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

// ---------- Prompt ----------
function lengthRule(m) {
  return `Each English sentence must have between ${m.wmin} and ${m.wmax} words. Do not use digits: write numbers as words.`;
}

function buildPrompt(m) {
  const L = getLevel(m.level);
  const head = `Level: ${L.name} (${L.cefr}). ${L.guide}\nTopic: "${m.topic}". Text type: ${m.format}.\nThis is lesson number ${m.idx} of this level, so it must be ${m.idx <= 3 ? 'very gentle, an easy start' : m.idx < 10 ? 'easy' : 'a bit more demanding than earlier lessons'}.`;
  switch (m.skill) {
    case 'listening':
      return `${head}
Write ONE coherent mini text of exactly ${m.sentences} sentences for a dictation exercise (the learner listens to each sentence and types it). Sentences must be read aloud easily and make sense on their own in order (a continuous story or description).
${lengthRule(m)}
Use ordinary punctuation only (. , ? ! '). No quotation marks, no abbreviations, no lists.
Return JSON: {"title": short English title, "titleVi": Vietnamese title, "emoji": one emoji, "sentences": [{"en": English sentence, "vi": Vietnamese translation}] }.`;
    case 'writing':
      return `${head}
Write ONE natural, coherent Vietnamese paragraph of exactly ${m.sentences} sentences about the topic (${m.format}) for a translation exercise Vietnamese→English. The Vietnamese must be easy to translate at this level. Vietnamese sentences should be ${Math.max(5, Math.round(m.wmin * 0.9))}-${Math.round(m.wmax * 1.1)} words long.
For each sentence give "vi" (Vietnamese), "en" (the best natural English translation at this level) and "alt" (a second acceptable English translation using different wording, or an empty string).
Also give a "glossary" of ${m.level === 'kids' || m.level === 'a1' ? '4-6' : m.level === 'a2' ? '3-5' : '0-3'} useful words/phrases: [{"vi","en"}].
Do not use digits in the English text.
Return JSON: {"title","titleVi","emoji","sentences":[{"vi","en","alt"}],"glossary":[{"vi","en"}]}.`;
    case 'speaking':
      return `${head}
Write a realistic English role-play dialogue between an AI character and a learner (a ${m.format} situation). The AI speaks first and opens the conversation. There are exactly ${m.turns} turns; in each turn the AI says a line ("ai"), then the learner replies.
Fields per turn: "ai" (what the AI says, ${m.level === 'kids' ? '3-8' : `${Math.max(5, m.wmin - 2)}-${m.wmax}`} words), "aiVi" (Vietnamese translation), "task" (a Vietnamese instruction telling the learner what to say, e.g. "Hãy chào và nói tên của bạn"), "sample" (a good model reply in English, ${m.wmin}-${m.wmax} words), "starters" (2-3 short English sentence beginnings the learner can start with, e.g. "I would like...").
Each AI line must follow naturally from the previous learner's model reply. Add a final "closing" line from the AI (and "closingVi"). Do not use digits.
Also give "scenario" (one English sentence describing the situation), "scenarioVi", "aiRole" and "userRole" (short, e.g. "Waiter", "Customer").
Return JSON: {"title","titleVi","emoji","scenario","scenarioVi","aiRole","userRole","turns":[{"ai","aiVi","task","sample","starters":[]}],"closing","closingVi"}.`;
    case 'reading':
      return `${head}
Write ONE engaging text of exactly ${m.sentences} sentences to be READ ALOUD by the learner. The sentences form a continuous passage. ${lengthRule(m)}
Use simple punctuation only (. , ? ! '). No quotation marks, no lists, no headings.
Also give "vocab": ${m.level === 'kids' ? '3-4' : '4-6'} key words from the text with Vietnamese meanings, and exactly ${m.questions} multiple-choice reading-comprehension questions in English (field "q", plus "qVi" Vietnamese), each with exactly 4 short "options" and "answer" = index (0-3) of the single correct option. The answer must be clearly supported by the text.
Return JSON: {"title","titleVi","emoji","sentences":[string],"vocab":[{"word","vi"}],"questions":[{"q","qVi","options":[4 strings],"answer":0}]}.`;
    default:
      throw new Error('skill?');
  }
}

// ---------- Validation / chuẩn hoá ----------
function needText(s, what) {
  if (!s) throw new Error(`thiếu ${what}`);
  return s;
}

function finishHead(raw, m) {
  return {
    title: needText(str(raw.title), 'title').slice(0, 80),
    titleVi: str(raw.titleVi).slice(0, 80) || str(raw.title),
    emoji: (str(raw.emoji) || '📘').slice(0, 4),
  };
}

const hasDigit = (s) => /\d/.test(s);

function validators(m) {
  const minCount = Math.max(2, m.sentences - 2);
  return {
    listening(raw) {
      const sentences = arr(raw.sentences)
        .map((x) => ({ en: str(x?.en ?? x), vi: str(x?.vi) }))
        .filter((x) => x.en && !hasDigit(x.en) && countWords(x.en) <= m.wmax + 8 && countWords(x.en) >= 2);
      if (sentences.length < minCount) throw new Error(`chỉ có ${sentences.length} câu hợp lệ`);
      return { ...finishHead(raw, m), sentences: sentences.slice(0, m.sentences) };
    },
    writing(raw) {
      const sentences = arr(raw.sentences)
        .map((x) => ({ vi: str(x?.vi), en: str(x?.en), alt: str(x?.alt) }))
        .filter((x) => x.vi && x.en && countWords(x.en) >= 2);
      if (sentences.length < minCount) throw new Error(`chỉ có ${sentences.length} câu hợp lệ`);
      const glossary = arr(raw.glossary)
        .map((g) => ({ vi: str(g?.vi), en: str(g?.en) }))
        .filter((g) => g.vi && g.en)
        .slice(0, 6);
      return { ...finishHead(raw, m), sentences: sentences.slice(0, m.sentences), glossary };
    },
    speaking(raw) {
      const turns = arr(raw.turns)
        .map((t) => ({
          ai: str(t?.ai), aiVi: str(t?.aiVi), task: str(t?.task), sample: str(t?.sample),
          starters: arr(t?.starters).map(str).filter(Boolean).slice(0, 3),
        }))
        .filter((t) => t.ai && t.task && t.sample);
      if (turns.length < Math.max(2, m.turns - 1)) throw new Error(`chỉ có ${turns.length} lượt thoại hợp lệ`);
      return {
        ...finishHead(raw, m),
        scenario: needText(str(raw.scenario), 'scenario'),
        scenarioVi: str(raw.scenarioVi),
        aiRole: str(raw.aiRole) || 'Partner',
        userRole: str(raw.userRole) || 'You',
        turns: turns.slice(0, m.turns),
        closing: str(raw.closing) || 'Great talking to you. See you soon!',
        closingVi: str(raw.closingVi),
      };
    },
    reading(raw) {
      const sentences = arr(raw.sentences).map(str).filter((s) => s && countWords(s) >= 2 && !hasDigit(s));
      if (sentences.length < minCount) throw new Error(`chỉ có ${sentences.length} câu hợp lệ`);
      const vocab = arr(raw.vocab).map((v) => ({ word: str(v?.word), vi: str(v?.vi) })).filter((v) => v.word && v.vi).slice(0, 6);
      const questions = arr(raw.questions)
        .map((q) => ({
          q: str(q?.q), qVi: str(q?.qVi), options: arr(q?.options).map(str).filter(Boolean).slice(0, 4),
          answer: Number.isInteger(q?.answer) ? q.answer : -1,
        }))
        .filter((q) => q.q && q.options.length === 4 && q.answer >= 0 && q.answer < 4 && new Set(q.options).size === 4)
        .slice(0, m.questions);
      return { ...finishHead(raw, m), sentences: sentences.slice(0, m.sentences), vocab, questions };
    },
  };
}

// ---------- Lưu trữ + sinh ----------
const inflight = new Map();

function parseRow(row) {
  return { id: row.id, skill: row.skill, level: row.level, idx: row.idx, topic: row.topic, model: row.model, content: JSON.parse(row.content) };
}

export function findLesson(skill, level, idx) {
  const row = db.prepare('SELECT * FROM lessons WHERE skill=? AND level=? AND idx=?').get(skill, level, idx);
  return row ? parseRow(row) : null;
}

export function lessonById(id) {
  const row = db.prepare('SELECT * FROM lessons WHERE id=?').get(id);
  return row ? parseRow(row) : null;
}

export const lessonExists = (skill, level, idx) =>
  !!db.prepare('SELECT 1 FROM lessons WHERE skill=? AND level=? AND idx=?').get(skill, level, idx);

async function generate(skill, level, idx, priority) {
  const m = lessonMeta(skill, level, idx);
  const tag = `${skill}:${level}:${idx}`;
  const t0 = Date.now();
  const content = await chatJSON({
    system: SYSTEM,
    user: buildPrompt(m),
    schema: schemas[skill],
    validate: validators(m)[skill],
    temperature: 0.8,
    seed: hashInt(tag),
    numPredict: skill === 'speaking' ? 2200 : 1600,
    priority,
    tag,
  });
  // INSERT OR IGNORE + select: nếu hai tiến trình cùng sinh, bản được lưu trước sẽ thắng => mọi người cùng một bài.
  db.prepare('INSERT OR IGNORE INTO lessons (skill, level, idx, topic, content, model, created_at) VALUES (?,?,?,?,?,?,?)').run(
    skill, level, idx, m.topic, JSON.stringify(content), config.ollamaModel, Date.now(),
  );
  console.log(`[lesson] ${tag} (${m.topic}) sinh xong sau ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  return findLesson(skill, level, idx);
}

/** Lấy bài (sinh bằng AI nếu chưa có). priority 0 = người dùng đang chờ. */
export function getLesson(skill, level, idx, priority = 0) {
  const existing = findLesson(skill, level, idx);
  if (existing) return Promise.resolve(existing);
  const key = `${skill}:${level}:${idx}`;
  if (inflight.has(key)) {
    if (priority === 0) bump(key);
    return inflight.get(key);
  }
  const p = generate(skill, level, idx, priority).finally(() => {
    inflight.delete(key);
    unbump(key);
  });
  inflight.set(key, p);
  return p;
}

/** Sinh trước trong nền (lỗi được bỏ qua). */
export function prefetch(skill, level, idx, priority = 2) {
  if (!config.prefetch || lessonExists(skill, level, idx) || inflight.has(`${skill}:${level}:${idx}`)) return;
  getLesson(skill, level, idx, priority).catch((e) => console.warn(`[prefetch] ${skill}:${level}:${idx} lỗi: ${e.message}`));
}

/** Làm nóng bài đầu của 4 kỹ năng ở các cấp độ người dùng đang dùng (không sinh thừa các cấp chưa ai học). */
export function warmUp(levels = ['kids', 'a1']) {
  if (!config.prefetch) return;
  for (const level of new Set(levels)) {
    if (!LEVELS.some((l) => l.id === level)) continue;
    for (const skill of ['listening', 'writing', 'speaking', 'reading']) prefetch(skill, level, 1, 1);
  }
}
