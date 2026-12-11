import express from 'express';
import { db, tx } from './db.js';
import { config } from './config.js';
import { health as ollamaHealth, queueStats } from './ollama.js';
import {
  authMiddleware, requireAuth, hashPassword, verifyPassword, createSession, setSessionCookie, clearSessionCookie,
  checkLoginRate, noteLoginFail, clearLoginFails,
} from './auth.js';
import {
  LEVELS, SKILLS, LEAGUES, PASS_SCORE, getLevel, getSkill, lessonMeta, starsFor, stepWeights, leagueOf,
} from './curriculum.js';
import { getLesson, findLesson, lessonById, lessonExists, prefetch, warmUp } from './lessons.js';
import { dictationDiff, readingCoverage } from './scoring.js';
import { evaluateSpeaking, evaluateWriting } from './evaluate.js';
import {
  addXp, BADGES, checkBadges, effectiveStreak, leaderboard, streakBonusRate, touchStreak, userStats, xpToday,
} from './gamification.js';
import { HttpError, clamp, dayKey, round2 } from './util.js';
import { build } from './build.js';
import { lookup, normalizeQuery, detectDir, parseDir } from './dict.js';
import { LANGS, LANG_IDS, DEFAULT_LANG } from './languages.js';
import { APP_NAME, APP_TAGLINE } from './brand.js';

const langOf = (u) => (LANGS[u?.lang] ? u.lang : DEFAULT_LANG);

export const api = express.Router();
// Mọi phản hồi API kèm mã build: client so sánh để biết server đã được nâng cấp và tự cập nhật.
api.use((_req, res, next) => { res.setHeader('X-App-Build', build.id); next(); });
api.use(express.json({ limit: '200kb' }));
api.use(authMiddleware);

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const AVATARS = ['🦊', '🐼', '🐯', '🦁', '🐸', '🐵', '🐙', '🦄', '🐧', '🐶', '🐱', '🐰', '🐨', '🦉', '🐢', '🦋', '🚀', '⭐', '🌈', '🎈'];

function publicUser(u) {
  const today = dayKey();
  return {
    id: u.id, username: u.username, displayName: u.display_name, avatar: u.avatar, level: u.level, lang: langOf(u), dailyGoal: u.daily_goal,
    totalXp: u.total_xp, streak: effectiveStreak(u, today), bestStreak: u.best_streak, freezes: u.freezes,
    activeToday: u.last_active === today, xpToday: xpToday(u.id, today), league: leagueOf(u.total_xp),
    nextLeague: LEAGUES.find((l) => l.min > u.total_xp) || null,
  };
}

/* ------------------------------- Hệ thống ------------------------------- */
api.get('/health', wrap(async (_req, res) => {
  const o = await ollamaHealth();
  res.json({ ok: true, ollama: o, queue: queueStats(), tz: config.tz, build: build.id, version: build.version });
}));

api.get('/curriculum', (_req, res) => {
  res.json({
    levels: LEVELS.map(({ guide, s, wmin, wmax, turns, wpm, ...rest }) => ({ ...rest, wpm })),
    langs: Object.values(LANGS).map(({ punct, ...rest }) => rest), app: { name: APP_NAME, tagline: APP_TAGLINE },
    skills: SKILLS, leagues: LEAGUES, badges: BADGES, avatars: AVATARS, dailyXpCap: config.dailyXpCap,
    allowRegister: config.allowRegister,
  });
});

/* ------------------------------- Tài khoản ------------------------------- */
api.post('/register', wrap(async (req, res) => {
  if (!config.allowRegister) throw new HttpError(403, 'Hệ thống đang đóng đăng ký');
  const { username = '', password = '', displayName = '', avatar = '🦊', level = 'a1', lang = DEFAULT_LANG } = req.body || {};
  if (!/^[a-zA-Z0-9_.]{3,20}$/.test(username)) throw new HttpError(400, 'Tên đăng nhập 3-20 ký tự: chữ, số, _ hoặc .');
  if (String(password).length < 6) throw new HttpError(400, 'Mật khẩu tối thiểu 6 ký tự');
  const name = String(displayName).trim().slice(0, 24) || username;
  if (!getLevel(level)) throw new HttpError(400, 'Cấp độ không hợp lệ');
  if (!LANGS[lang]) throw new HttpError(400, 'Ngôn ngữ không hợp lệ');
  if (db.prepare('SELECT 1 FROM users WHERE username=?').get(username)) throw new HttpError(409, 'Tên đăng nhập đã tồn tại');
  const { salt, hash } = hashPassword(String(password));
  const r = db.prepare('INSERT INTO users (username, display_name, pass_hash, salt, avatar, level, lang, created_at) VALUES (?,?,?,?,?,?,?,?)').run(
    username, name, hash, salt, AVATARS.includes(avatar) ? avatar : '🦊', level, lang, Date.now(),
  );
  const id = Number(r.lastInsertRowid);
  setSessionCookie(req, res, createSession(id));
  warmUp([[lang, level]]);
  res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(id)) });
}));

api.post('/login', wrap(async (req, res) => {
  const { username = '', password = '' } = req.body || {};
  const key = `${req.ip}|${String(username).toLowerCase()}`;
  checkLoginRate(key);
  const u = db.prepare('SELECT * FROM users WHERE username=?').get(String(username));
  if (!u || !verifyPassword(String(password), u.salt, u.pass_hash)) {
    noteLoginFail(key);
    throw new HttpError(401, 'Sai tên đăng nhập hoặc mật khẩu');
  }
  clearLoginFails(key);
  setSessionCookie(req, res, createSession(u.id));
  res.json({ user: publicUser(u) });
}));

api.post('/logout', (req, res) => {
  if (req.token) db.prepare('DELETE FROM sessions WHERE token=?').run(req.token);
  clearSessionCookie(res);
  res.json({ ok: true });
});

api.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

api.patch('/me', requireAuth, (req, res) => {
  const { displayName, avatar, level, dailyGoal, lang } = req.body || {};
  const u = req.user;
  const name = displayName !== undefined ? String(displayName).trim().slice(0, 24) || u.display_name : u.display_name;
  const av = AVATARS.includes(avatar) ? avatar : u.avatar;
  const lv = level && getLevel(level) ? level : u.level;
  const goal = dailyGoal !== undefined ? clamp(Math.round(Number(dailyGoal) || u.daily_goal), 10, 500) : u.daily_goal;
  const lg = lang && LANGS[lang] ? lang : langOf(u);
  db.prepare('UPDATE users SET display_name=?, avatar=?, level=?, daily_goal=?, lang=? WHERE id=?').run(name, av, lv, goal, lg, u.id);
  if (lv !== u.level || lg !== langOf(u)) warmUp([[lg, lv]]);
  res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(u.id)) });
});

/* ------------------------------- Tiến độ & lộ trình ------------------------------- */

/** Bài đầu tiên chưa đạt (>=50%) của (skill, level) — bài kế tiếp được mở khoá. */
function passedSet(userId, lang, skill, level) {
  const rows = db
    .prepare(`SELECT l.idx, p.best_score FROM progress p JOIN lessons l ON l.id=p.lesson_id WHERE p.user_id=? AND l.lang=? AND l.skill=? AND l.level=?`)
    .all(userId, lang, skill, level);
  const map = new Map(rows.map((r) => [r.idx, r.best_score]));
  let next = 1;
  while ((map.get(next) ?? 0) >= PASS_SCORE) next++;
  return { map, next };
}

function checkSkillLevel(skill, level) {
  if (!getSkill(skill) || !getLevel(level)) throw new HttpError(404, 'Kỹ năng hoặc cấp độ không tồn tại');
}

api.get('/home', requireAuth, (req, res) => {
  const level = getLevel(req.query.level) ? req.query.level : req.user.level;
  const lang = langOf(req.user);
  const skills = SKILLS.map((s) => {
    const { map, next } = passedSet(req.user.id, lang, s.id, level);
    const meta = lessonMeta(s.id, level, next, lang);
    const done = [...map.values()].filter((v) => v >= PASS_SCORE).length;
    const row = db.prepare('SELECT content FROM lessons WHERE lang=? AND skill=? AND level=? AND idx=?').get(lang, s.id, level, next);
    const title = row ? JSON.parse(row.content).titleVi : null;
    return { skill: s.id, level, next, done, meta, ready: !!row, title };
  });
  res.json({ user: publicUser(req.user), level, lang, skills });
});

api.get('/path/:skill/:level', requireAuth, (req, res) => {
  const { skill, level } = req.params;
  checkSkillLevel(skill, level);
  const lang = langOf(req.user);
  const { map, next } = passedSet(req.user.id, lang, skill, level);
  const extra = clamp(parseInt(req.query.extra, 10) || 0, 0, 400);
  const last = Math.min(next + 7 + extra, 1000);
  const titles = new Map(
    db.prepare('SELECT idx, content FROM lessons WHERE lang=? AND skill=? AND level=? AND idx<=?').all(lang, skill, level, last)
      .map((r) => [r.idx, JSON.parse(r.content)]),
  );
  const lessons = [];
  for (let idx = 1; idx <= last; idx++) {
    const m = lessonMeta(skill, level, idx, lang);
    const best = map.get(idx);
    const c = titles.get(idx);
    lessons.push({
      idx, topic: m.topic, stars: starsFor(best ?? 0), best: best ?? null, challenge: m.challenge, difficulty: m.stars, maxXp: m.maxXp,
      status: idx < next ? 'done' : idx === next ? 'current' : 'locked', ready: !!c, title: c?.titleVi || null, emoji: c?.emoji || null,
    });
  }
  res.json({ skill, level, lang, next, lessons, hasMore: last < 1000 });
});

/* ------------------------------- Bài học & lượt làm ------------------------------- */

function publicLesson(lesson) {
  const m = lessonMeta(lesson.skill, lesson.level, lesson.idx, lesson.lang);
  return { id: lesson.id, lang: lesson.lang, skill: lesson.skill, level: lesson.level, idx: lesson.idx, topic: lesson.topic, meta: m, content: lesson.content };
}

api.get('/lesson/:skill/:level/:idx', requireAuth, wrap(async (req, res) => {
  const { skill, level } = req.params;
  const idx = parseInt(req.params.idx, 10);
  checkSkillLevel(skill, level);
  if (!Number.isInteger(idx) || idx < 1 || idx > 1000) throw new HttpError(400, 'Số bài không hợp lệ');
  const lang = langOf(req.user);
  const { next } = passedSet(req.user.id, lang, skill, level);
  if (idx > next) throw new HttpError(403, 'Hãy hoàn thành các bài trước để mở khoá bài này', 'locked');

  const lesson = await getLesson(lang, skill, level, idx, 0);
  prefetch(lang, skill, level, idx + 1, 1);
  prefetch(lang, skill, level, idx + 2, 2);

  // Tiếp tục lượt đang làm dở (trong 6 giờ) hoặc tạo lượt mới
  let at = db.prepare(`SELECT * FROM attempts WHERE user_id=? AND lesson_id=? AND status='open' AND started_at>? ORDER BY id DESC LIMIT 1`)
    .get(req.user.id, lesson.id, Date.now() - 6 * 3600 * 1000);
  if (!at) {
    const r = db.prepare('INSERT INTO attempts (user_id, lesson_id, started_at) VALUES (?,?,?)').run(req.user.id, lesson.id, Date.now());
    at = db.prepare('SELECT * FROM attempts WHERE id=?').get(Number(r.lastInsertRowid));
  }
  res.json({ lesson: publicLesson(lesson), attempt: { id: at.id, steps: JSON.parse(at.steps) } });
}));

function loadAttempt(req) {
  const at = db.prepare('SELECT * FROM attempts WHERE id=? AND user_id=?').get(parseInt(req.params.id, 10), req.user.id);
  if (!at) throw new HttpError(404, 'Không tìm thấy lượt làm bài');
  if (at.status !== 'open') throw new HttpError(409, 'Lượt làm bài này đã kết thúc');
  const lesson = lessonById(at.lesson_id);
  return { at, lesson, steps: JSON.parse(at.steps) };
}

const saveSteps = (id, steps) => db.prepare('UPDATE attempts SET steps=? WHERE id=?').run(JSON.stringify(steps), id);
const maxLen = (s, n) => String(s ?? '').slice(0, n);

/** Điểm cuối của một bước (áp dụng mức trần khi xem đáp án). */
const stepFinal = (st) => (!st ? 0 : st.revealed ? Math.min(st.best || 0, st.cap ?? 0.4) : st.best || 0);

api.post('/attempts/:id/step', requireAuth, wrap(async (req, res) => {
  const { at, lesson, steps } = loadAttempt(req);
  const b = req.body || {};
  const step = parseInt(b.step, 10);
  const weights = stepWeights(lesson.skill, lesson.content);
  if (!Number.isInteger(step) || step < 0 || step >= weights.length) throw new HttpError(400, 'Bước không hợp lệ');
  const st = steps[step] || { tries: 0, best: 0 };
  const c = lesson.content;
  let out;

  if (lesson.skill === 'listening') {
    const expected = c.sentences[step].en;
    if (b.reveal) {
      st.revealed = true;
      st.done = true;
      st.cap = 0.5;
      out = { expected, vi: c.sentences[step].vi, rom: c.sentences[step].rom, score: stepFinal(st) };
    } else {
      const d = dictationDiff(expected, maxLen(b.answer, 400), lesson.lang);
      st.tries += 1;
      st.hints = Math.max(st.hints || 0, clamp(parseInt(b.hints, 10) || 0, 0, 3));
      st.answer = maxLen(b.answer, 400);
      const pen = Math.min(0.3, 0.1 * st.hints) + Math.min(0.2, 0.05 * (st.tries - 1));
      const score = round2(Math.max(0, d.accuracy - pen));
      st.best = Math.max(st.best, score);
      const perfect = d.accuracy >= 0.999;
      if (perfect) st.done = true; // câu chỉ "xong" khi gõ đúng hoặc xem đáp án; sai thì vào lại vẫn ở câu này
      out = { accuracy: d.accuracy, tokens: d.tokens, perfect, score: stepFinal(st), tries: st.tries };
      if (perfect) { out.expected = expected; out.vi = c.sentences[step].vi; out.rom = c.sentences[step].rom; }
    }
  } else if (lesson.skill === 'writing') {
    const s = c.sentences[step];
    if (b.reveal) {
      st.revealed = true;
      st.done = true;
      st.cap = 0.2;
      out = { reference: s.en, alt: s.alt, rom: s.rom, score: stepFinal(st) };
    } else {
      const text = maxLen(b.text, 400).trim();
      if (text.length < 2) throw new HttpError(400, 'Hãy viết câu trả lời trước khi kiểm tra');
      const ev = await evaluateWriting({ lesson, step, text, level: lesson.level });
      if (b.mode === 'submit') {
        st.tries += 1;
        st.done = true;
        const score = round2(Math.max(0, ev.score - Math.min(0.15, 0.05 * (st.tries - 1))));
        if (score >= st.best) st.text = text;
        st.best = Math.max(st.best, score);
        out = { ...ev, reference: s.en, alt: s.alt, rom: s.rom, score: stepFinal(st), submitted: true };
      } else {
        const { score, ...rest } = ev; // khi chỉ kiểm tra: không lộ điểm hay đáp án
        out = { ...rest, checked: true };
      }
    }
  } else if (lesson.skill === 'speaking') {
    const t = c.turns[step];
    if (b.skip) {
      st.revealed = true;
      st.done = true;
      st.cap = 0.1;
      out = { sample: t.sample, sampleRom: t.sampleRom, score: stepFinal(st) };
    } else {
      const text = maxLen(b.text, 300).trim();
      if (text.length < 2) throw new HttpError(400, 'Hãy nói hoặc gõ câu trả lời của bạn');
      const ev = await evaluateSpeaking({ lesson, step, text, level: lesson.level });
      st.tries += 1;
      st.done = true;
      st.answer = text;
      st.hint = st.hint || !!b.hint;
      const pen = (st.hint ? 0.1 : 0) + Math.min(0.2, 0.1 * (st.tries - 1));
      const score = round2(Math.max(0, ev.score - pen));
      st.best = Math.max(st.best, score);
      out = { ...ev, sample: t.sample, sampleRom: t.sampleRom, score: stepFinal(st), thisScore: score };
    }
  } else if (lesson.skill === 'reading') {
    if (step === 0) {
      let cov = 0;
      let matched = [];
      if (typeof b.transcript === 'string' && b.transcript.trim()) {
        const r = readingCoverage(c.sentences.join(lesson.lang === 'zh' ? '' : ' '), maxLen(b.transcript, 4000), lesson.lang);
        cov = r.coverage;
        matched = r.matched;
      } else if (b.self) {
        // Không có nhận dạng giọng nói: tự đánh giá, tối đa 60% để công bằng với người được máy chấm
        cov = b.self === 'ok' ? 0.6 : 0.35;
        st.self = true;
      } else throw new HttpError(400, 'Thiếu bản ghi giọng đọc');
      st.tries += 1;
      st.done = true;
      const score = round2(Math.max(0, Math.min(st.self ? 0.6 : 1, cov) - Math.min(0.15, 0.05 * (st.tries - 1))));
      st.best = Math.max(st.best, score);
      out = { coverage: round2(cov), matched, score: stepFinal(st), self: !!st.self, tries: st.tries };
    } else {
      const q = c.questions[step - 1];
      if (st.answered) throw new HttpError(409, 'Câu hỏi này đã được trả lời');
      const choice = parseInt(b.choice, 10);
      st.answered = true;
      st.done = true;
      st.choice = choice;
      st.best = choice === q.answer ? 1 : 0;
      out = { correct: choice === q.answer, answer: q.answer, score: st.best };
    }
  }

  steps[step] = st;
  saveSteps(at.id, steps);
  res.json(out);
}));

api.post('/attempts/:id/finish', requireAuth, wrap(async (req, res) => {
  const { at, lesson, steps } = loadAttempt(req);
  const weights = stepWeights(lesson.skill, lesson.content);
  const answered = weights.filter((_, i) => steps[i]).length;
  if (answered === 0) throw new HttpError(400, 'Bạn chưa làm câu nào');
  const total = weights.reduce((a, b) => a + b, 0);
  const sum = weights.reduce((a, w, i) => a + w * stepFinal(steps[i]), 0);
  const score = round2(sum / total);
  const m = lessonMeta(lesson.skill, lesson.level, lesson.idx, lesson.lang);
  const u = req.user;

  const result = tx(() => {
    const prev = db.prepare('SELECT * FROM progress WHERE user_id=? AND lesson_id=?').get(u.id, lesson.id);
    const baseXp = Math.round(m.maxXp * score);
    const prevXp = prev?.best_xp || 0;
    const delta = Math.max(0, baseXp - prevXp); // chỉ tính phần cải thiện: không thể cày lặp một bài
    const passed = score >= PASS_SCORE;

    const streakInfo = passed ? touchStreak(u.id) : { streak: effectiveStreak(db.prepare('SELECT * FROM users WHERE id=?').get(u.id)), extended: false };
    const rate = streakBonusRate(streakInfo.streak);
    const bonus = Math.round(delta * rate);
    const gained = delta > 0 ? addXp(u.id, { lessonId: lesson.id, skill: lesson.skill, level: lesson.level, lang: lesson.lang, base: delta, bonus }) : { base: 0, bonus: 0, total: 0, capped: false };

    const now = Date.now();
    if (prev) {
      db.prepare('UPDATE progress SET best_score=MAX(best_score,?), best_xp=MAX(best_xp,?), attempts=attempts+1, last_at=?, first_done_at=COALESCE(first_done_at, ?) WHERE user_id=? AND lesson_id=?')
        .run(score, baseXp, now, passed ? now : null, u.id, lesson.id);
    } else {
      db.prepare('INSERT INTO progress (user_id, lesson_id, best_score, best_xp, attempts, first_done_at, last_at) VALUES (?,?,?,?,1,?,?)')
        .run(u.id, lesson.id, score, baseXp, passed ? now : null, now);
    }
    db.prepare(`UPDATE attempts SET status='done', score=?, finished_at=? WHERE id=?`).run(score, now, at.id);
    const newBadges = checkBadges(u.id, { perfect: score >= 0.999, challengePassed: m.challenge && passed });
    return { gained, baseXp, delta, bonusRate: rate, streak: streakInfo.streak, passed, newBadges, firstTime: !prev || (prev.first_done_at == null && passed) };
  });

  const { next } = passedSet(u.id, lesson.lang, lesson.skill, lesson.level);
  prefetch(lesson.lang, lesson.skill, lesson.level, next, 1);
  const fresh = db.prepare('SELECT * FROM users WHERE id=?').get(u.id);
  res.json({
    score, stars: starsFor(score), passed: result.passed, maxXp: m.maxXp, baseXp: result.baseXp, previousBestXp: result.baseXp - result.delta,
    xp: result.gained.total, xpBase: result.gained.base, xpBonus: result.gained.bonus, bonusRate: result.bonusRate, capped: result.gained.capped,
    streak: result.streak, newBadges: result.newBadges, nextIdx: next, user: publicUser(fresh),
    steps: weights.map((w, i) => ({ weight: w, score: stepFinal(steps[i]) })),
  });
}));

/* ------------------------------- Từ điển Việt <-> Anh / Hàn / Trung ------------------------------- */
api.get('/dict', requireAuth, wrap(async (req, res) => {
  const data = await lookup(req.query.q, req.query.dir, langOf(req.user));
  const saved = !!db.prepare('SELECT 1 FROM saved_words WHERE user_id=? AND dir=? AND q=?').get(req.user.id, data.dir, data.query);
  res.json({ ...data, saved });
}));

api.get('/words', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT dir, q, data, ts FROM saved_words WHERE user_id=? ORDER BY ts DESC LIMIT 500').all(req.user.id);
  res.json({ words: rows.map((r) => ({ ...JSON.parse(r.data), saved: true, savedAt: r.ts })) });
});

api.post('/words', requireAuth, wrap(async (req, res) => {
  const data = await lookup(req.body?.q, req.body?.dir, langOf(req.user));
  db.prepare('INSERT OR REPLACE INTO saved_words (user_id, dir, q, data, ts) VALUES (?,?,?,?,?)').run(req.user.id, data.dir, data.query, JSON.stringify(data), Date.now());
  res.json({ ok: true, ...data, saved: true });
}));

api.delete('/words', requireAuth, (req, res) => {
  const q = normalizeQuery(req.body?.q ?? req.query.q);
  const dir = req.body?.dir || req.query.dir || detectDir(q, langOf(req.user));
  db.prepare('DELETE FROM saved_words WHERE user_id=? AND dir=? AND (q=? OR q=?)').run(req.user.id, dir, q, q.toLowerCase());
  res.json({ ok: true });
});

/* ------------------------------- Xếp hạng & hồ sơ ------------------------------- */
api.get('/leaderboard', requireAuth, (req, res) => {
  const period = ['today', 'week', 'month', 'all'].includes(req.query.period) ? req.query.period : 'week';
  const level = getLevel(req.query.level) ? req.query.level : null;
  const lang = LANGS[req.query.lang] ? req.query.lang : null;
  res.json(leaderboard({ period, level, lang, userId: req.user.id }));
});

api.get('/stats', requireAuth, (req, res) => {
  const lang = LANGS[req.query.lang] ? req.query.lang : langOf(req.user);
  res.json({ user: publicUser(req.user), lang, ...userStats(req.user.id, lang) });
});

// Đã hoàn thành bao nhiêu bài trong từng cấp (để gợi ý lên cấp)
api.get('/levels/progress', requireAuth, (req, res) => {
  const rows = db.prepare(`SELECT l.lang, l.level, l.skill, COUNT(*) AS n FROM progress p JOIN lessons l ON l.id=p.lesson_id WHERE p.user_id=? AND p.best_score>=? GROUP BY l.lang, l.level, l.skill`)
    .all(req.user.id, PASS_SCORE);
  res.json({ rows });
});

export { lessonExists, findLesson };
