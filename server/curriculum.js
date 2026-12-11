import { clamp, hashInt, lerp } from './util.js';
import { LEVEL_GUIDES, langOrDefault } from './languages.js';

/**
 * GIÁO TRÌNH — toàn bộ phần "độ khó" là hàm THUẦN của (kỹ năng, cấp độ, số thứ tự bài).
 * Vì vậy bài số N của cùng một cấp độ luôn có cùng chủ đề, độ dài, độ khó và điểm tối đa
 * với MỌI người dùng. Nội dung bài được AI sinh một lần rồi lưu lại (xem lessons.js).
 */

export const SKILLS = [
  { id: 'listening', name: 'Nghe chép chính tả', short: 'Nghe', emoji: '🎧', color: '#1cb0f6', desc: 'Nghe từng câu rồi gõ lại chính xác' },
  { id: 'writing', name: 'Viết - dịch Việt → Anh', short: 'Viết', emoji: '✍️', color: '#ff9600', desc: 'Dịch đoạn văn tiếng Việt, kiểm tra từng câu' },
  { id: 'speaking', name: 'Hội thoại', short: 'Nói', emoji: '🗣️', color: '#ce82ff', desc: 'Trò chuyện với AI bằng giọng nói hoặc gõ' },
  { id: 'reading', name: 'Đọc to', short: 'Đọc', emoji: '📖', color: '#58cc02', desc: 'Đọc theo đoạn văn trôi, ghi âm và nghe lại' },
];

export const LEVELS = [
  {
    id: 'kids', name: 'Basic · Bé', cefr: 'Pre-A1', emoji: '🧒', mult: 1.0,
    desc: 'Dành cho trẻ em 4–10 tuổi: từ vựng cực đơn giản, câu ngắn, vui nhộn.',
    guide: 'Pre-A1 for young children aged 4-9. Use only the ~300 most common words (animals, colours, family, food, toys, school, body, weather). Numbers must be written as words. Only very short, cheerful sentences in the present simple, e.g. "I like cats.", "This is my mom.", "The dog can run.". No difficult grammar.',
    s: [3, 7], wmin: [3, 5], wmax: [5, 9], turns: [3, 5], wpm: [45, 70],
  },
  {
    id: 'a1', name: 'Sơ cấp', cefr: 'A1', emoji: '🌱', mult: 1.1,
    desc: 'Người mới bắt đầu: câu đơn giản về cuộc sống hằng ngày.',
    guide: 'CEFR A1. Present simple, present continuous, "can", "there is/are", simple questions. About the 800 most common words. No idioms, no phrasal verbs.',
    s: [4, 8], wmin: [4, 7], wmax: [7, 12], turns: [3, 6], wpm: [60, 90],
  },
  {
    id: 'a2', name: 'Cơ bản', cefr: 'A2', emoji: '🌿', mult: 1.3,
    desc: 'Giao tiếp cơ bản: quá khứ, tương lai gần, so sánh, lý do.',
    guide: 'CEFR A2. Past simple, future with "going to"/"will", comparatives, conjunctions (and, but, because, so). About the 1500 most common words. Very few phrasal verbs.',
    s: [4, 9], wmin: [6, 10], wmax: [10, 16], turns: [4, 6], wpm: [75, 105],
  },
  {
    id: 'b1', name: 'Trung cấp', cefr: 'B1', emoji: '🌳', mult: 1.6,
    desc: 'Diễn đạt ý kiến, kể chuyện, công việc và đời sống.',
    guide: 'CEFR B1. Present perfect, first and second conditionals, relative clauses, modal verbs, common phrasal verbs. Everyday life, work, study and travel language with some opinions and reasons.',
    s: [5, 10], wmin: [9, 14], wmax: [14, 22], turns: [4, 7], wpm: [90, 125],
  },
  {
    id: 'b2', name: 'Trung cao cấp', cefr: 'B2', emoji: '🚀', mult: 1.9,
    desc: 'Chủ đề trừu tượng, ngữ pháp phức tạp, thành ngữ thông dụng.',
    guide: 'CEFR B2. Mixed tenses, passive voice, reported speech, third conditional, linking devices, common idioms and collocations. Abstract and professional topics, clear argumentation.',
    s: [5, 11], wmin: [12, 18], wmax: [18, 28], turns: [5, 8], wpm: [110, 145],
  },
  {
    id: 'c1', name: 'Nâng cao', cefr: 'C1', emoji: '👑', mult: 2.3,
    desc: 'Văn phong tinh tế, từ vựng học thuật, sắc thái và văn nói tự nhiên.',
    guide: 'CEFR C1. Sophisticated vocabulary, complex structures (inversion, subjunctive, cleft sentences, participle clauses), nuance, register, advanced collocations and idioms. Natural, fluent, native-like text.',
    s: [6, 12], wmin: [14, 22], wmax: [22, 34], turns: [5, 8], wpm: [130, 165],
  },
];

const KIDS_TOPICS = [
  'My family', 'Colours', 'Animals at the zoo', 'My pet', 'Fruits and food', 'My school bag', 'My toys', 'My body',
  'The weather', 'Counting numbers', 'At the playground', 'My house', 'Clothes', 'A birthday party', 'Farm animals',
  'Cars and buses', 'Shapes', 'The garden', 'Bedtime', 'Sea animals', 'Breakfast time', 'Little insects', 'My best friend', 'The four seasons',
];
const GENERAL_TOPICS = [
  'Daily routine', 'Family and friends', 'Food and cooking', 'Shopping', 'Travel and holidays', 'At the airport',
  'Hotel and accommodation', 'At a restaurant', 'Health and the doctor', 'Weather and seasons', 'Hobbies and free time',
  'Sports and fitness', 'School and studying', 'Jobs and careers', 'A job interview', 'Technology and phones', 'Social media',
  'City life', 'Life in the countryside', 'Public transport', 'The environment', 'Animals and nature', 'Music and movies',
  'Books and reading', 'Festivals and traditions', 'Money and banking', 'Neighbours and community', 'Home and furniture',
  'Fashion and clothes', 'Following a recipe', 'Space and science', 'History and culture', 'Volunteering', 'Online shopping',
  'Moving to a new city', 'Studying abroad', 'Making plans', 'Giving advice', 'Emergencies', 'Friendship',
];
const ADVANCED_TOPICS = [
  'Work-life balance', 'Artificial intelligence', 'Climate change', 'Mental health', 'Globalisation', 'Urban planning',
  'Media and misinformation', 'Starting a business', 'Ethics of technology', 'Cultural identity',
];

function topicsFor(level) {
  if (level === 'kids') return KIDS_TOPICS;
  if (level === 'a1' || level === 'a2') return GENERAL_TOPICS.slice(0, 30);
  if (level === 'b1') return GENERAL_TOPICS;
  return [...GENERAL_TOPICS, ...ADVANCED_TOPICS];
}

const FORMATS = {
  listening: {
    kids: ['a very short happy story', 'a description of a picture', 'a little adventure of an animal', 'a day with a friend'],
    default: ['a short story', 'a diary entry', 'a description of a place', 'a short news report', 'a letter to a friend', 'a funny story', 'a how-to guide', 'a personal anecdote'],
  },
  writing: {
    kids: ['a few simple sentences about my day', 'a short description of a person', 'a little story'],
    default: ['a short personal story', 'a description of a place', 'an email to a friend', 'a short opinion piece', 'a daily-life description', 'a brief news item', 'a travel memory'],
  },
  speaking: {
    kids: ['meeting a new friend', 'at the shop', 'talking about animals', 'at school', 'at home with mum'],
    default: ['a casual chat', 'a service encounter', 'asking for help', 'making plans together', 'a polite disagreement', 'solving a problem'],
  },
  reading: {
    kids: ['a very short story', 'a description of an animal', 'a little dialogue-free tale'],
    default: ['a short story', 'an informative article', 'a blog post', 'a biography snippet', 'a how-to text', 'a magazine feature'],
  },
};

export const SKILL_UNIT_XP = { listening: 4, writing: 6, speaking: 7, reading: 5 };
export const PASS_SCORE = 0.5;

export const isChallenge = (idx) => idx % 5 === 0;

export function getLevel(id) {
  return LEVELS.find((l) => l.id === id);
}
/** Hướng dẫn trình độ gửi cho AI theo ngôn ngữ (tiếng Anh dùng CEFR có sẵn). */
export function levelGuide(level, lang = 'en') {
  return LEVEL_GUIDES[lang]?.[level] || getLevel(level).guide;
}
export function getSkill(id) {
  return SKILLS.find((s) => s.id === id);
}

/** Tham số độ khó (0..1) tăng dần theo số thứ tự bài; bài thử thách (mỗi 5 bài) khó hơn một chút. */
export function difficultyOf(idx) {
  const t = clamp((idx - 1) / 24, 0, 1);
  return isChallenge(idx) ? clamp(t + 0.12, 0, 1) : t;
}

/**
 * Metadata xác định (deterministic) của một bài — không cần AI.
 * Độ dài câu và tốc độ đọc được quy đổi theo ngôn ngữ (ko: cụm từ, zh: chữ); tiếng Anh giữ nguyên như cũ.
 */
export function lessonMeta(skill, level, idx, lang = 'en') {
  const LG = langOrDefault(lang);
  const L = getLevel(level);
  const t = difficultyOf(idx);
  const topics = topicsFor(level);
  const off = hashInt(lang === 'en' ? `${skill}|${level}` : `${lang}|${skill}|${level}`);
  const topic = topics[(off + idx * 7) % topics.length];
  const fm = FORMATS[skill];
  const formats = level === 'kids' ? fm.kids : fm.default;
  const format = formats[(off + idx * 3) % formats.length];

  let sentences = Math.round(lerp(L.s[0], L.s[1], t));
  if (skill === 'writing') sentences = Math.max(2, Math.round(sentences * 0.75));
  if (skill === 'reading') sentences = sentences + 1;
  const turns = Math.round(lerp(L.turns[0], L.turns[1], t));
  const wmin = Math.max(2, Math.round(lerp(L.wmin[0], L.wmin[1], t) * LG.lenFactor));
  const wmax = Math.max(wmin + 1, Math.round(lerp(L.wmax[0], L.wmax[1], t) * LG.lenFactor));
  const wpm = Math.round(lerp(L.wpm[0], L.wpm[1], t) * LG.speedFactor);
  const units = skill === 'speaking' ? turns : sentences;
  const challenge = isChallenge(idx);
  const questions = skill === 'reading' ? (t < 0.3 ? 2 : 3) : 0;
  let maxXp = L.mult * (units * SKILL_UNIT_XP[skill] + questions * 4);
  if (challenge) maxXp *= 1.5;
  maxXp = Math.max(10, Math.round(maxXp));

  return {
    lang, skill, level, idx, topic, format, sentences, turns, wmin, wmax, wpm, questions,
    difficulty: Math.round(t * 100) / 100,
    stars: 1 + Math.min(4, Math.floor(t * 5)), // độ khó hiển thị 1..5
    challenge, maxXp,
  };
}

export const starsFor = (score) => (score >= 0.9 ? 3 : score >= 0.75 ? 2 : score >= PASS_SCORE ? 1 : 0);

/** Số bước chấm điểm và trọng số của từng bước trong một bài. */
export function stepWeights(skill, content) {
  switch (skill) {
    case 'listening': return content.sentences.map(() => 1);
    case 'writing': return content.sentences.map(() => 1);
    case 'speaking': return content.turns.map(() => 1);
    case 'reading': return [3, ...(content.questions || []).map(() => 1)];
    default: return [1];
  }
}

export const LEAGUES = [
  { id: 'bronze', name: 'Đồng', emoji: '🥉', min: 0 },
  { id: 'silver', name: 'Bạc', emoji: '🥈', min: 300 },
  { id: 'gold', name: 'Vàng', emoji: '🥇', min: 1200 },
  { id: 'platinum', name: 'Bạch kim', emoji: '💠', min: 4000 },
  { id: 'diamond', name: 'Kim cương', emoji: '💎', min: 10000 },
];
export function leagueOf(totalXp) {
  let cur = LEAGUES[0];
  for (const l of LEAGUES) if (totalXp >= l.min) cur = l;
  return cur;
}
