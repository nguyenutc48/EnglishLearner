import { db } from './db.js';
import { config } from './config.js';
import { chatJSON } from './ollama.js';
import { getLevel } from './curriculum.js';
import { langOrDefault } from './languages.js';
import { tokenF1, normWords } from './scoring.js';
import { clamp, round2, sha256 } from './util.js';

/**
 * Chấm bài Viết / Nói bằng AI với temperature 0 + seed cố định + CACHE theo
 * (model, bài, bước, nội dung câu trả lời đã chuẩn hoá). Cùng một câu trả lời => luôn cùng điểm
 * cho mọi người dùng; điểm cuối còn pha thêm thành phần xác định (độ trùng từ với đáp án mẫu).
 */

const short = (lang) => ({ en: 'English', ko: 'Korean', zh: 'Chinese' }[lang] || 'English');
const systemFor = (lang) => `You are a kind, precise ${langOrDefault(lang).engName} teacher for Vietnamese learners. You give accurate, encouraging feedback.
Always answer with ONE valid JSON object, no markdown. Feedback for the learner is written in Vietnamese (${short(lang)} words may appear in quotes).`;
const levelLabel = (lang, level) => (lang === 'en' ? getLevel(level).cefr : langOrDefault(lang).levelLabels[level]);

const S = { type: 'string' };
const num = { type: 'number' };
const pair = { type: 'object', properties: { wrong: S, correct: S }, required: ['wrong', 'correct'] };
const note = { type: 'object', properties: { wrong: S, fix: S, why: S }, required: ['wrong', 'fix', 'why'] };

const writingSchema = {
  type: 'object',
  properties: {
    meaning: num, grammar: num, complete: { type: 'boolean' },
    spelling: { type: 'array', items: pair },
    grammarNotes: { type: 'array', items: note },
    feedbackVi: S, nextHint: S,
  },
  required: ['meaning', 'grammar', 'complete', 'spelling', 'grammarNotes', 'feedbackVi', 'nextHint'],
};
const speakingSchema = {
  type: 'object',
  properties: {
    relevance: num, grammar: num, corrected: S,
    mistakes: { type: 'array', items: note },
    better: S, feedbackVi: S,
  },
  required: ['relevance', 'grammar', 'corrected', 'mistakes', 'better', 'feedbackVi'],
};

function cached(key) {
  const row = db.prepare('SELECT result FROM eval_cache WHERE key=?').get(key);
  return row ? JSON.parse(row.result) : null;
}
function store(key, result) {
  db.prepare('INSERT OR REPLACE INTO eval_cache (key, result, ts) VALUES (?,?,?)').run(key, JSON.stringify(result), Date.now());
}

const pct = (x) => clamp(Number.isFinite(+x) ? +x : 0, 0, 100);
const str = (v) => (typeof v === 'string' ? v.trim() : '');

/** Chỉ giữ những lỗi mà cụm "wrong" thật sự có trong bài làm (chống AI bịa lỗi). */
function filterAgainst(text, items, wrongKey, fixKey) {
  const low = text.toLowerCase();
  return (Array.isArray(items) ? items : [])
    .map((x) => ({ ...x, [wrongKey]: str(x?.[wrongKey]), [fixKey]: str(x?.[fixKey]) }))
    .filter((x) => x[wrongKey] && x[fixKey] && x[wrongKey].toLowerCase() !== x[fixKey].toLowerCase() && low.includes(x[wrongKey].toLowerCase()))
    .slice(0, 4);
}

/* ------------------------------ VIẾT ------------------------------ */
export async function evaluateWriting({ lesson, step, text, level }) {
  const s = lesson.content.sentences[step];
  const lang = lesson.lang || 'en';
  const Ts = short(lang);
  const L = getLevel(level);
  const norm = normWords(text, lang).join(' ');
  const key = `w|${config.ollamaModel}|${lesson.id}|${step}|${sha256(norm + '|' + text.trim())}`;
  const hit = cached(key);
  if (hit) return hit;

  const refs = [s.en, s.alt].filter(Boolean);
  const f1 = Math.max(...refs.map((r) => tokenF1(text, r, lang)));
  let result;
  try {
    const raw = await chatJSON({
      system: systemFor(lang),
      user: `Learner level: ${L.name} (${levelLabel(lang, level)}).
Vietnamese sentence to translate: "${s.vi}"
Reference translation(s): ${refs.map((r) => `"${r}"`).join(' | ')}
Learner's ${Ts} (may be unfinished): "${text}"
${lang === 'en' ? '' : `The learner writes in ${Ts}: judge ${lang === 'zh' ? 'characters, word choice, measure words, word order and particles' : 'particles, verb endings, honorific level, spacing and word choice'}. "spelling" means wrongly written ${lang === 'zh' ? 'characters (wrong or similar-looking characters, typos)' : 'words (wrong Hangul spelling)'}.
`}
Evaluate the learner's ${Ts}. Rules:
- "meaning": 0-100, how well it conveys the Vietnamese meaning. Any correct wording is fine, it need NOT match the reference. If unfinished but correct so far, score proportionally to the part written and set complete=false.
- "grammar": 0-100 for the grammar of what the learner wrote.
- "complete": true only if the whole Vietnamese sentence is expressed.
- "spelling": misspelled words exactly as the learner wrote them with correct spelling (real misspellings only, not grammar choices).
- "grammarNotes": up to 3 grammar problems: "wrong" = exact words copied from the learner's text, "fix" = correction, "why" = very short Vietnamese explanation.
- "feedbackVi": 1-2 short, encouraging Vietnamese sentences.
- "nextHint": DO NOT rewrite the learner's sentence and do not give the full reference. If their meaning is right so far, suggest in Vietnamese how to CONTINUE or improve THEIR OWN sentence, keeping their wording (you may quote a few ${Ts} words). Use an empty string if they are finished and correct.
Return JSON {"meaning","grammar","complete","spelling":[{"wrong","correct"}],"grammarNotes":[{"wrong","fix","why"}],"feedbackVi","nextHint"}.`,
      schema: writingSchema,
      temperature: 0,
      seed: 42,
      numPredict: 700,
      priority: 0,
      retries: 1,
    });
    const spelling = filterAgainst(text, raw.spelling, 'wrong', 'correct');
    const misspelled = new Set(spelling.map((x) => x.wrong.toLowerCase()));
    const grammarNotes = filterAgainst(text, raw.grammarNotes, 'wrong', 'fix').filter((x) => !misspelled.has(x.wrong.toLowerCase()));
    const meaning = pct(raw.meaning);
    const grammar = pct(raw.grammar);
    const llm = (0.65 * meaning + 0.35 * grammar) / 100;
    let score = 0.75 * llm + 0.25 * clamp(f1 * 1.25, 0, 1);
    score -= Math.min(0.15, spelling.length * 0.03);
    result = {
      score: round2(clamp(score, 0, 1)),
      meaning, grammar,
      complete: !!raw.complete,
      spelling, grammarNotes,
      feedbackVi: str(raw.feedbackVi),
      nextHint: str(raw.nextHint),
    };
  } catch (e) {
    if (e.code === 'ollama_unavailable') throw e;
    result = {
      score: round2(clamp(f1 * 1.2, 0, 1)), meaning: null, grammar: null, complete: f1 > 0.6,
      spelling: [], grammarNotes: [], feedbackVi: 'AI chưa chấm được câu này, điểm được tính theo độ giống đáp án mẫu.', nextHint: '', degraded: true,
    };
    return result; // không cache kết quả suy giảm
  }
  store(key, result);
  return result;
}

/* ------------------------------ NÓI ------------------------------ */
export async function evaluateSpeaking({ lesson, step, text, level }) {
  const c = lesson.content;
  const t = c.turns[step];
  const lang = lesson.lang || 'en';
  const Ts = short(lang);
  const L = getLevel(level);
  const norm = normWords(text, lang).join(' ');
  const key = `s|${config.ollamaModel}|${lesson.id}|${step}|${sha256(norm)}`;
  const hit = cached(key);
  if (hit) return { ...hit, original: text };

  const f1 = tokenF1(text, t.sample, lang);
  let result;
  try {
    const raw = await chatJSON({
      system: systemFor(lang),
      user: `Role-play practice. The AI plays "${c.aiRole}", the learner plays "${c.userRole}". Situation: ${c.scenario}
Learner level: ${L.name} (${levelLabel(lang, level)}).
The AI just said: "${t.ai}"
The learner was asked (Vietnamese): "${t.task}"
Example of a good reply: "${t.sample}"
The learner replied: "${text}"
(The reply may come from speech recognition: ignore capitalisation and punctuation.)

Evaluate and return JSON:
- "relevance": 0-100, does the reply fit the conversation and do what was asked (any reasonable reply is fine, it need not match the example).
- "grammar": 0-100, grammar and word choice.
- "corrected": the learner's reply with MINIMAL corrections, keeping their idea. Identical to the reply if already correct.
- "mistakes": up to 3 {"wrong" (exact words from the learner's reply), "fix", "why" (very short Vietnamese)}.
- "better": one more natural ${Ts} alternative reply.
- "feedbackVi": 1-2 short encouraging Vietnamese sentences.`,
      schema: speakingSchema,
      temperature: 0,
      seed: 42,
      numPredict: 600,
      priority: 0,
      retries: 1,
    });
    const relevance = pct(raw.relevance);
    const grammar = pct(raw.grammar);
    const mistakes = filterAgainst(text, raw.mistakes, 'wrong', 'fix');
    // chỉ khác dấu câu/hoa thường => coi như không có câu "đã sửa"
    const sameWords = normWords(raw.corrected, lang).join(' ') === norm;
    let score = (0.5 * relevance + 0.5 * grammar) / 100;
    score = 0.85 * score + 0.15 * clamp(f1 * 1.5, 0, 1);
    if (normWords(text, lang).length < (lang === 'zh' ? 3 : 2)) score *= 0.5;
    result = {
      score: round2(clamp(score, 0, 1)),
      relevance, grammar,
      corrected: sameWords ? text : str(raw.corrected) || text,
      mistakes: sameWords ? [] : mistakes,
      better: str(raw.better),
      feedbackVi: str(raw.feedbackVi),
    };
  } catch (e) {
    if (e.code === 'ollama_unavailable') throw e;
    return {
      score: round2(clamp(f1 * 1.3, 0, 1)), relevance: null, grammar: null, corrected: text, mistakes: [], better: t.sample,
      feedbackVi: 'AI chưa chấm được lượt này, điểm được tính theo độ giống câu mẫu.', degraded: true, original: text,
    };
  }
  store(key, result);
  return { ...result, original: text };
}
