import { h } from '../ui.js';

/** Bước đã hoàn thành (không tính bước mới chỉ "kiểm tra" nhưng chưa xong). */
export const isDone = (st) => !!st && !!(st.done || st.revealed || st.answered || st.text);

/** Bước đầu tiên chưa hoàn thành (để tiếp tục bài làm dở). */
export function firstMissing(steps, n) {
  for (let i = 0; i < n; i++) if (!isDone(steps[i])) return i;
  return n;
}

/** Gợi ý chép chính tả: mức 1 = số chữ cái từng từ, 2 = chữ đầu, 3 = hai chữ đầu. */
export function maskHint(text, level) {
  return text
    .split(/\s+/)
    .map((w) => {
      const core = w.replace(/[^A-Za-z'’]/g, '');
      if (!core) return w;
      const keep = level >= 3 ? 2 : level === 2 ? 1 : 0;
      return core.slice(0, keep) + '_'.repeat(Math.max(1, core.length - keep));
    })
    .join('  ');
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
