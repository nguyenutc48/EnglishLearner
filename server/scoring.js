/**
 * Chấm điểm THUẦN XÁC ĐỊNH (không dùng AI): chép chính tả, đọc to.
 * Server là nơi duy nhất tính điểm — client chỉ gửi câu trả lời.
 */

import { tokenize, langOrDefault } from './languages.js';

/** Tách từ theo ngôn ngữ: en = từ, ko = cụm từ cách nhau bởi khoảng trắng, zh = từng chữ Hán. */
export const normWords = (s, lang = 'en') => tokenize(s, lang);

export function charLev(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/** Chi phí thay thế từ: 0 nếu đúng, 0.5 nếu chỉ sai 1 ký tự (lỗi gõ), 1 nếu sai hẳn. */
function subCostMin(a, b, minLen = 4) {
  if (a === b) return 0;
  if (a.length >= minLen && b.length >= minLen && charLev(a, b) === 1) return 0.5;
  return 1;
}

/**
 * So khớp theo từ giữa câu mẫu và câu người học gõ.
 * Trả về accuracy (0..1) và danh sách token để hiển thị:
 *   { t:'ok'|'typo'|'wrong'|'extra'|'missing', got, exp }
 */
export function dictationDiff(expected, answer, lang = 'en') {
  const ref = normWords(expected, lang);
  const got = normWords(answer, lang);
  const minLen = langOrDefault(lang).typoMin;
  const subCost = (a, b) => subCostMin(a, b, minLen);
  const m = ref.length;
  const n = got.length;
  const d = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++) d[i][0] = i;
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + subCost(ref[i - 1], got[j - 1]));
    }
  }
  const tokens = [];
  let i = m;
  let j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && Math.abs(d[i][j] - (d[i - 1][j - 1] + subCost(ref[i - 1], got[j - 1]))) < 1e-9) {
      const c = subCost(ref[i - 1], got[j - 1]);
      tokens.push({ t: c === 0 ? 'ok' : c === 0.5 ? 'typo' : 'wrong', got: got[j - 1], exp: ref[i - 1] });
      i--; j--;
    } else if (i > 0 && Math.abs(d[i][j] - (d[i - 1][j] + 1)) < 1e-9) {
      tokens.push({ t: 'missing', exp: ref[i - 1] });
      i--;
    } else {
      tokens.push({ t: 'extra', got: got[j - 1] });
      j--;
    }
  }
  tokens.reverse();
  const cost = d[m][n];
  const accuracy = m === 0 ? 0 : Math.max(0, 1 - cost / m);
  return { accuracy: Math.round(accuracy * 1000) / 1000, tokens, refLen: m, gotLen: n };
}

/** Độ phủ khi đọc to: tỉ lệ từ của đoạn văn xuất hiện (theo thứ tự) trong lời nhận dạng được (LCS, cho phép gõ sai 1 ký tự). */
export function readingCoverage(passage, transcript, lang = 'en') {
  const ref = normWords(passage, lang);
  const got = normWords(transcript, lang);
  const minLen = langOrDefault(lang).typoMin;
  const m = ref.length;
  const n = got.length;
  if (!m || !n) return { coverage: 0, matched: new Array(m).fill(false), refLen: m };
  const eq = (a, b) => a === b || (a.length >= minLen && b.length >= minLen && charLev(a, b) <= 1);
  const l = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      l[i][j] = eq(ref[i - 1], got[j - 1]) ? l[i - 1][j - 1] + 1 : Math.max(l[i - 1][j], l[i][j - 1]);
    }
  }
  const matched = new Array(m).fill(false);
  let i = m;
  let j = n;
  while (i > 0 && j > 0) {
    if (eq(ref[i - 1], got[j - 1]) && l[i][j] === l[i - 1][j - 1] + 1) {
      matched[i - 1] = true;
      i--; j--;
    } else if (l[i - 1][j] >= l[i][j - 1]) i--;
    else j--;
  }
  return { coverage: l[m][n] / m, matched, refLen: m };
}

/** F1 theo tập từ (bag of words) giữa hai câu — dùng làm thành phần xác định khi chấm viết/nói. */
export function tokenF1(a, b, lang = 'en') {
  const A = normWords(a, lang);
  const B = normWords(b, lang);
  if (!A.length || !B.length) return 0;
  const cnt = new Map();
  for (const w of B) cnt.set(w, (cnt.get(w) || 0) + 1);
  let common = 0;
  for (const w of A) {
    if ((cnt.get(w) || 0) > 0) {
      common++;
      cnt.set(w, cnt.get(w) - 1);
    }
  }
  if (!common) return 0;
  const p = common / A.length;
  const r = common / B.length;
  return (2 * p * r) / (p + r);
}
