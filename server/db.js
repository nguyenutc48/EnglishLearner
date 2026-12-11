import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

fs.mkdirSync(config.dataDir, { recursive: true });

export const db = new DatabaseSync(path.join(config.dataDir, 'app.db'));

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  pass_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  avatar TEXT NOT NULL DEFAULT '🦊',
  level TEXT NOT NULL DEFAULT 'a1',
  daily_goal INTEGER NOT NULL DEFAULT 40,
  total_xp INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  last_active TEXT,
  freezes INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);

-- Bài học được sinh MỘT LẦN rồi lưu lại: mọi người dùng nhận đúng cùng một bài (idx) => chấm điểm công bằng.
CREATE TABLE IF NOT EXISTS lessons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lang TEXT NOT NULL DEFAULT 'en',
  skill TEXT NOT NULL,
  level TEXT NOT NULL,
  idx INTEGER NOT NULL,
  topic TEXT NOT NULL,
  content TEXT NOT NULL,
  model TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE (lang, skill, level, idx)
);

CREATE TABLE IF NOT EXISTS attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  steps TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'open',
  score REAL,
  started_at INTEGER NOT NULL,
  finished_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_attempts_user_lesson ON attempts(user_id, lesson_id, status);

CREATE TABLE IF NOT EXISTS progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  best_score REAL NOT NULL DEFAULT 0,
  best_xp INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  first_done_at INTEGER,
  last_at INTEGER,
  PRIMARY KEY (user_id, lesson_id)
);

CREATE TABLE IF NOT EXISTS xp_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id INTEGER,
  skill TEXT,
  level TEXT,
  xp INTEGER NOT NULL,
  bonus INTEGER NOT NULL DEFAULT 0,
  ts INTEGER NOT NULL,
  day TEXT NOT NULL,
  week TEXT NOT NULL,
  month TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_xp_user_day ON xp_log(user_id, day);
CREATE INDEX IF NOT EXISTS idx_xp_week ON xp_log(week, user_id);
CREATE INDEX IF NOT EXISTS idx_xp_month ON xp_log(month, user_id);

CREATE TABLE IF NOT EXISTS badges (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  ts INTEGER NOT NULL,
  PRIMARY KEY (user_id, code)
);

-- Từ điển AI: cache theo (model, hướng, từ) và sổ từ cá nhân
CREATE TABLE IF NOT EXISTS dict_cache (
  key TEXT PRIMARY KEY,
  result TEXT NOT NULL,
  ts INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS saved_words (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dir TEXT NOT NULL,
  q TEXT NOT NULL,
  data TEXT NOT NULL,
  ts INTEGER NOT NULL,
  PRIMARY KEY (user_id, dir, q)
);

-- Kết quả chấm bằng AI được cache theo (bài, câu, nội dung trả lời) => cùng câu trả lời luôn ra cùng điểm.
CREATE TABLE IF NOT EXISTS eval_cache (
  key TEXT PRIMARY KEY,
  result TEXT NOT NULL,
  ts INTEGER NOT NULL
);
`);

/* ---------------- Di trú CSDL cũ (chỉ có tiếng Anh) lên bản đa ngôn ngữ ---------------- */
const hasCol = (table, col) => db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);

if (!hasCol('lessons', 'lang')) {
  // UNIQUE(skill, level, idx) -> UNIQUE(lang, skill, level, idx) cần dựng lại bảng. Giữ nguyên id để tiến độ/lượt làm còn nguyên.
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    db.exec(`
      BEGIN;
      CREATE TABLE lessons_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lang TEXT NOT NULL DEFAULT 'en',
        skill TEXT NOT NULL,
        level TEXT NOT NULL,
        idx INTEGER NOT NULL,
        topic TEXT NOT NULL,
        content TEXT NOT NULL,
        model TEXT,
        created_at INTEGER NOT NULL,
        UNIQUE (lang, skill, level, idx)
      );
      INSERT INTO lessons_new (id, lang, skill, level, idx, topic, content, model, created_at)
        SELECT id, 'en', skill, level, idx, topic, content, model, created_at FROM lessons;
      DROP TABLE lessons;
      ALTER TABLE lessons_new RENAME TO lessons;
      COMMIT;
    `);
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch { /* chưa bắt đầu giao dịch */ }
    throw e;
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
  console.log('[db] đã nâng cấp bảng lessons: thêm cột lang');
}
if (!hasCol('users', 'lang')) db.exec("ALTER TABLE users ADD COLUMN lang TEXT NOT NULL DEFAULT 'en'");
if (!hasCol('xp_log', 'lang')) db.exec("ALTER TABLE xp_log ADD COLUMN lang TEXT NOT NULL DEFAULT 'en'");
db.exec('CREATE INDEX IF NOT EXISTS idx_lessons_lookup ON lessons(lang, skill, level, idx)');

/** Run fn inside a write transaction. */
export function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
