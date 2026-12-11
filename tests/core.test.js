import test from 'node:test';
import assert from 'node:assert/strict';
import { dictationDiff, readingCoverage, tokenF1, normWords } from '../server/scoring.js';
import { lessonMeta, difficultyOf, LEVELS, SKILLS, starsFor } from '../server/curriculum.js';
import { addDays, weekKey } from '../server/util.js';
import { streakBonusRate } from '../server/gamification.js';

test('normWords bỏ dấu câu, giữ nháy đơn', () => {
  assert.deepEqual(normWords("It’s a nice-day, isn't it?"), ["it's", 'a', 'nice', 'day', "isn't", 'it']);
});

test('dictation: đúng hoàn toàn = 100%', () => {
  const d = dictationDiff('The cat is on the mat.', 'the cat is on the mat');
  assert.equal(d.accuracy, 1);
  assert.ok(d.tokens.every((t) => t.t === 'ok'));
});

test('dictation: thiếu từ, sai từ, thừa từ', () => {
  const miss = dictationDiff('I like red apples', 'I like apples');
  assert.equal(miss.accuracy, 0.75);
  assert.ok(miss.tokens.some((t) => t.t === 'missing' && t.exp === 'red'));
  const wrong = dictationDiff('I like red apples', 'I like green apples');
  assert.equal(wrong.accuracy, 0.75);
  const extra = dictationDiff('I like apples', 'I really like apples');
  assert.ok(extra.tokens.some((t) => t.t === 'extra'));
});

test('dictation: gõ sai 1 ký tự bị trừ nhẹ (typo)', () => {
  const d = dictationDiff('My friend is kind', 'My frend is kind');
  assert.equal(d.accuracy, 0.875);
  assert.ok(d.tokens.some((t) => t.t === 'typo'));
});

test('reading coverage dùng LCS', () => {
  const r = readingCoverage('The sun is hot today', 'the sun is hot');
  assert.equal(r.coverage, 0.8);
  assert.deepEqual(r.matched, [true, true, true, true, false]);
  assert.equal(readingCoverage('hello world', '').coverage, 0);
});

test('tokenF1', () => {
  assert.equal(tokenF1('a b c', 'a b c'), 1);
  assert.equal(tokenF1('x', 'y'), 0);
});

test('giáo trình xác định: cùng tham số => cùng kết quả', () => {
  for (const l of LEVELS) for (const s of SKILLS) {
    assert.deepEqual(lessonMeta(s.id, l.id, 7), lessonMeta(s.id, l.id, 7));
  }
});

test('độ khó tăng dần từ dễ đến khó, không dồn khó ngay từ đầu', () => {
  for (const l of LEVELS) {
    const first = lessonMeta('listening', l.id, 1);
    const later = lessonMeta('listening', l.id, 24);
    assert.ok(first.sentences <= later.sentences);
    assert.ok(first.wmax <= later.wmax);
    assert.ok(first.maxXp <= later.maxXp);
  }
  assert.ok(difficultyOf(1) < difficultyOf(12));
  assert.ok(difficultyOf(5) > difficultyOf(4)); // bài thử thách
});

test('cấp cao hơn cho nhiều XP hơn ở cùng bài', () => {
  const xs = LEVELS.map((l) => lessonMeta('writing', l.id, 1).maxXp);
  assert.deepEqual(xs, [...xs].sort((a, b) => a - b));
});

test('sao & streak bonus', () => {
  assert.equal(starsFor(0.95), 3);
  assert.equal(starsFor(0.8), 2);
  assert.equal(starsFor(0.5), 1);
  assert.equal(starsFor(0.3), 0);
  assert.equal(streakBonusRate(1), 0);
  assert.equal(streakBonusRate(6), 0.1);
  assert.equal(streakBonusRate(100), 0.2);
});

test('ngày/tuần', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(weekKey('2026-12-11'), '2026-12-07'); // thứ Sáu -> thứ Hai
  assert.equal(weekKey('2026-12-07'), '2026-12-07');
});
