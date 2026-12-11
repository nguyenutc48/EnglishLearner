import { h, prefs } from '../ui.js';

/** Bước đã hoàn thành (không tính bước mới chỉ "kiểm tra" nhưng chưa xong). */
export const isDone = (st) => !!st && !!(st.done || st.revealed || st.answered || st.text);

/** Bước đầu tiên chưa hoàn thành (để tiếp tục bài làm dở). */
export function firstMissing(steps, n) {
  for (let i = 0; i < n; i++) if (!isDone(steps[i])) return i;
  return n;
}

/**
 * Gợi ý chép chính tả: mức 1 = số chữ/âm tiết từng từ, 2 = chữ đầu (tiếng Trung: phiên âm pinyin), 3 = hai chữ đầu.
 */
export function maskHint(text, level, lang = 'en', rom = '') {
  if (lang === 'zh') {
    const chars = Array.from(text).filter((ch) => /[\p{L}\p{N}]/u.test(ch));
    if (level === 1) return chars.map(() => '＿').join(' ');
    if (level === 2 && rom) return rom;
    const keep = level >= 3 ? 2 : 1;
    return chars.map((ch, i) => (i < keep ? ch : '＿')).join(' ');
  }
  return text
    .split(/\s+/)
    .map((w) => {
      const core = w.replace(/[^\p{L}\p{N}'’]/gu, '');
      if (!core) return w;
      const letters = Array.from(core);
      const keep = level >= 3 ? 2 : level === 2 ? 1 : 0;
      return letters.slice(0, keep).join('') + '_'.repeat(Math.max(1, letters.length - keep));
    })
    .join('  ');
}

/** Dòng phiên âm (pinyin / romaja) nếu bài có và người học bật hiển thị. */
export function romLine(rom, cls = 'rom') {
  return rom && prefs.rom ? h('div', { class: cls }, rom) : null;
}

export function scoreChip(score) {
  const p = Math.round(score * 100);
  const cls = p >= 85 ? 'green' : p >= 60 ? 'orange' : 'red';
  return h('span', { class: `score-badge chip ${cls}` }, `${p}%`);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Bọc hàm async để chặn bấm đúp. */
export function once(btn, fn) {
  return async (...a) => {
    if (btn.disabled) return;
    btn.disabled = true;
    try { return await fn(...a); } finally { btn.disabled = false; }
  };
}
