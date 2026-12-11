import { db } from './db.js';
import { config } from './config.js';
import { addDays, dayKey, monthKey, weekKey } from './util.js';
import { leagueOf, LEVELS, SKILLS } from './curriculum.js';

/* ------------------------------- STREAK ------------------------------- */

/** Streak hiển thị: còn hiệu lực nếu hoạt động gần nhất là hôm nay/hôm qua (hoặc có băng bảo vệ cho 1 ngày nghỉ). */
export function effectiveStreak(u, today = dayKey()) {
  if (!u.last_active || !u.streak) return 0;
  if (u.last_active === today || u.last_active === addDays(today, -1)) return u.streak;
  if (u.last_active === addDays(today, -2) && u.freezes > 0) return u.streak;
  return 0;
}

/** Ghi nhận hoạt động hôm nay, cập nhật streak. Trả về user đã cập nhật (trường streak/freezes/...). */
export function touchStreak(userId, today = dayKey()) {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(userId);
  if (u.last_active === today) return { streak: u.streak, freezes: u.freezes, usedFreeze: false, extended: false };
  let { streak, freezes } = u;
  let usedFreeze = false;
  if (u.last_active === addDays(today, -1)) streak += 1;
  else if (u.last_active === addDays(today, -2) && freezes > 0) {
    streak += 1;
    freezes -= 1;
    usedFreeze = true;
  } else streak = 1;
  // Mỗi mốc 7 ngày liên tiếp được tặng 1 "băng bảo vệ streak" (tối đa 2).
  if (streak % 7 === 0 && freezes < 2) freezes += 1;
  const best = Math.max(u.best_streak, streak);
  db.prepare('UPDATE users SET streak=?, best_streak=?, freezes=?, last_active=? WHERE id=?').run(streak, best, freezes, today, userId);
  return { streak, freezes, usedFreeze, extended: true };
}

/** Thưởng streak: +2%/ngày, tối đa +20%. Công thức công khai cho mọi người dùng. */
export const streakBonusRate = (streak) => Math.min(0.2, 0.02 * Math.max(0, streak - 1));

/* ------------------------------- XP ------------------------------- */

export function xpToday(userId, today = dayKey()) {
  return db.prepare('SELECT COALESCE(SUM(xp),0) AS x FROM xp_log WHERE user_id=? AND day=?').get(userId, today).x;
}

/** Cộng XP (đã áp dụng trần XP/ngày). Trả về số XP thực nhận. */
export function addXp(userId, { lessonId, skill, level, lang = 'en', base, bonus }, now = new Date()) {
  const today = dayKey(now);
  const room = Math.max(0, config.dailyXpCap - xpToday(userId, today));
  let b = Math.min(base, room);
  let bo = Math.min(bonus, Math.max(0, room - b));
  const total = b + bo;
  if (total <= 0) return { base: 0, bonus: 0, total: 0, capped: base + bonus > 0 };
  db.prepare('INSERT INTO xp_log (user_id, lesson_id, skill, level, lang, xp, bonus, ts, day, week, month) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
    userId, lessonId, skill, level, lang, total, bo, now.getTime(), today, weekKey(today), monthKey(today),
  );
  db.prepare('UPDATE users SET total_xp = total_xp + ? WHERE id=?').run(total, userId);
  return { base: b, bonus: bo, total, capped: total < base + bonus };
}

/* ------------------------------- BADGES ------------------------------- */

export const BADGES = [
  { code: 'first_lesson', name: 'Bước đầu tiên', emoji: '🌟', desc: 'Hoàn thành bài học đầu tiên' },
  { code: 'lessons_10', name: 'Chăm chỉ', emoji: '📚', desc: 'Hoàn thành 10 bài học' },
  { code: 'lessons_50', name: 'Học bá', emoji: '🎓', desc: 'Hoàn thành 50 bài học' },
  { code: 'lessons_200', name: 'Bất tận', emoji: '♾️', desc: 'Hoàn thành 200 bài học' },
  { code: 'perfect', name: 'Hoàn hảo', emoji: '💯', desc: 'Đạt 100% một bài học' },
  { code: 'challenge', name: 'Vượt thử thách', emoji: '🏆', desc: 'Vượt qua một bài thử thách' },
  { code: 'streak_3', name: '3 ngày liên tiếp', emoji: '🔥', desc: 'Học 3 ngày liên tiếp' },
  { code: 'streak_7', name: 'Tuần lửa', emoji: '🚒', desc: 'Học 7 ngày liên tiếp' },
  { code: 'streak_30', name: 'Tháng bền bỉ', emoji: '🌋', desc: 'Học 30 ngày liên tiếp' },
  { code: 'xp_100', name: '100 XP', emoji: '⭐', desc: 'Đạt 100 XP' },
  { code: 'xp_1000', name: '1.000 XP', emoji: '🌠', desc: 'Đạt 1.000 XP' },
  { code: 'xp_5000', name: '5.000 XP', emoji: '🚀', desc: 'Đạt 5.000 XP' },
  { code: 'all_skills', name: 'Đủ 4 kỹ năng', emoji: '🧩', desc: 'Hoàn thành bài ở cả Nghe, Nói, Đọc, Viết' },
  { code: 'polyglot', name: 'Leo cấp', emoji: '🪜', desc: 'Hoàn thành bài ở 3 cấp độ khác nhau' },
  { code: 'multilingual', name: 'Đa ngữ', emoji: '🌏', desc: 'Hoàn thành bài ở 2 ngôn ngữ khác nhau' },
  { code: 'trilingual', name: 'Ba thứ tiếng', emoji: '🗺️', desc: 'Hoàn thành bài ở cả tiếng Anh, Hàn và Trung' },
];

export function checkBadges(userId, ctx = {}) {
  const have = new Set(db.prepare('SELECT code FROM badges WHERE user_id=?').all(userId).map((r) => r.code));
  const u = db.prepare('SELECT total_xp, streak, best_streak FROM users WHERE id=?').get(userId);
  const done = db.prepare('SELECT COUNT(*) AS n FROM progress WHERE user_id=? AND best_score>=0.5').get(userId).n;
  const skills = db.prepare(`SELECT COUNT(DISTINCT l.skill) AS n FROM progress p JOIN lessons l ON l.id=p.lesson_id WHERE p.user_id=? AND p.best_score>=0.5`).get(userId).n;
  const levels = db.prepare(`SELECT COUNT(DISTINCT l.level) AS n FROM progress p JOIN lessons l ON l.id=p.lesson_id WHERE p.user_id=? AND p.best_score>=0.5`).get(userId).n;
  const langs = db.prepare(`SELECT COUNT(DISTINCT l.lang) AS n FROM progress p JOIN lessons l ON l.id=p.lesson_id WHERE p.user_id=? AND p.best_score>=0.5`).get(userId).n;
  const best = Math.max(u.streak, u.best_streak);
  const rules = {
    first_lesson: done >= 1,
    lessons_10: done >= 10,
    lessons_50: done >= 50,
    lessons_200: done >= 200,
    perfect: !!ctx.perfect,
    challenge: !!ctx.challengePassed,
    streak_3: best >= 3,
    streak_7: best >= 7,
    streak_30: best >= 30,
    xp_100: u.total_xp >= 100,
    xp_1000: u.total_xp >= 1000,
    xp_5000: u.total_xp >= 5000,
    all_skills: skills >= 4,
    polyglot: levels >= 3,
    multilingual: langs >= 2,
    trilingual: langs >= 3,
  };
  const fresh = [];
  for (const b of BADGES) {
    if (rules[b.code] && !have.has(b.code)) {
      db.prepare('INSERT OR IGNORE INTO badges (user_id, code, ts) VALUES (?,?,?)').run(userId, b.code, Date.now());
      fresh.push(b);
    }
  }
  return fresh;
}

/* ------------------------------- LEADERBOARD ------------------------------- */

/**
 * Xếp hạng theo tổng XP trong kỳ (tuần/tháng/mọi lúc), có thể lọc theo cấp độ.
 * Đồng điểm: ai đạt mốc đó sớm hơn (lần cộng XP cuối cùng sớm hơn) xếp trên.
 * XP chỉ được tính khi cải thiện điểm tốt nhất của một bài, và bị giới hạn XP/ngày => không thể "cày" lặp lại 1 bài.
 */
export function leaderboard({ period = 'week', level = null, lang = null, userId = null, limit = 50 }) {
  const today = dayKey();
  let where = '1=1';
  const params = [];
  if (period === 'week') { where += ' AND x.week=?'; params.push(weekKey(today)); }
  else if (period === 'month') { where += ' AND x.month=?'; params.push(monthKey(today)); }
  else if (period === 'today') { where += ' AND x.day=?'; params.push(today); }
  if (level && LEVELS.some((l) => l.id === level)) { where += ' AND x.level=?'; params.push(level); }
  if (lang) { where += ' AND x.lang=?'; params.push(lang); }

  const rows = db.prepare(`
    SELECT u.id, u.display_name AS name, u.avatar, u.streak, u.last_active, u.freezes, u.total_xp,
           SUM(x.xp) AS xp, MAX(x.ts) AS last_ts
    FROM xp_log x JOIN users u ON u.id = x.user_id
    WHERE ${where}
    GROUP BY u.id
    ORDER BY xp DESC, last_ts ASC, u.id ASC`).all(...params);

  const list = rows.map((r, i) => ({
    rank: i + 1, id: r.id, name: r.name, avatar: r.avatar, xp: r.xp,
    streak: effectiveStreak(r, today), league: leagueOf(r.total_xp), me: r.id === userId,
  }));
  const me = list.find((r) => r.me) || null;
  return { period, level, lang, total: list.length, top: list.slice(0, limit), me, periodStart: period === 'week' ? weekKey(today) : period === 'month' ? monthKey(today) : null };
}

/* ------------------------------- THỐNG KÊ ------------------------------- */

export function userStats(userId, lang = null) {
  const langWhere = lang ? ' AND l.lang=?' : '';
  const lp = lang ? [userId, lang] : [userId];
  const today = dayKey();
  const last14 = [];
  const rows = db.prepare('SELECT day, SUM(xp) AS xp FROM xp_log WHERE user_id=? AND day>=? GROUP BY day').all(userId, addDays(today, -13));
  const map = new Map(rows.map((r) => [r.day, r.xp]));
  for (let i = 13; i >= 0; i--) {
    const d = addDays(today, -i);
    last14.push({ day: d, xp: map.get(d) || 0 });
  }
  const bySkill = {};
  for (const s of SKILLS) bySkill[s.id] = { done: 0, avg: 0 };
  for (const r of db.prepare(`SELECT l.skill, COUNT(*) AS n, AVG(p.best_score) AS avg FROM progress p JOIN lessons l ON l.id=p.lesson_id WHERE p.user_id=? AND p.best_score>=0.5${langWhere} GROUP BY l.skill`).all(...lp)) {
    bySkill[r.skill] = { done: r.n, avg: Math.round(r.avg * 100) };
  }
  const byLevel = {};
  for (const l of LEVELS) byLevel[l.id] = 0;
  for (const r of db.prepare(`SELECT l.level, COUNT(*) AS n FROM progress p JOIN lessons l ON l.id=p.lesson_id WHERE p.user_id=? AND p.best_score>=0.5${langWhere} GROUP BY l.level`).all(...lp)) byLevel[r.level] = r.n;
  const byLang = {};
  for (const r of db.prepare(`SELECT l.lang, COUNT(*) AS n FROM progress p JOIN lessons l ON l.id=p.lesson_id WHERE p.user_id=? AND p.best_score>=0.5 GROUP BY l.lang`).all(userId)) byLang[r.lang] = r.n;
  const xpByLang = {};
  for (const r of db.prepare('SELECT lang, SUM(xp) AS x FROM xp_log WHERE user_id=? GROUP BY lang').all(userId)) xpByLang[r.lang] = r.x;
  const week = db.prepare('SELECT COALESCE(SUM(xp),0) AS x FROM xp_log WHERE user_id=? AND week=?').get(userId, weekKey(today)).x;
  const earned = db.prepare('SELECT code, ts FROM badges WHERE user_id=?').all(userId);
  return { last14, bySkill, byLevel, byLang, xpByLang, weekXp: week, badges: BADGES.map((b) => ({ ...b, earned: earned.find((e) => e.code === b.code)?.ts || null })) };
}
