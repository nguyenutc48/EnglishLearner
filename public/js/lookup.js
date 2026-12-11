import { api } from './api.js';
import { h, toast, prefs } from './ui.js';
import { speak } from './speech.js';

/* ---------- Lịch sử tra cứu (cục bộ) ---------- */
const HKEY = 'el_dict_history_v1';
export const history = {
  list: () => { try { return JSON.parse(localStorage.getItem(HKEY) || '[]'); } catch { return []; } },
  add(d) {
    const all = history.list().filter((x) => !(x.query === d.query && x.dir === d.dir));
    all.unshift({ query: d.query, dir: d.dir, translation: d.translation, kind: d.kind });
    localStorage.setItem(HKEY, JSON.stringify(all.slice(0, 60)));
  },
  clear: () => localStorage.removeItem(HKEY),
};

/** Phần tiếng Anh của một kết quả (để đọc bằng TTS). */
export const englishSide = (d) => (d.dir === 'en2vi' ? d.headword || d.query : d.translation);

const POS_VI = {
  noun: 'danh từ', verb: 'động từ', adjective: 'tính từ', adverb: 'trạng từ', preposition: 'giới từ', conjunction: 'liên từ',
  pronoun: 'đại từ', interjection: 'thán từ', phrase: 'cụm từ', idiom: 'thành ngữ', determiner: 'từ hạn định', article: 'mạo từ',
};

const speakBtn = (text, title = 'Nghe') => h('button', { class: 'icon-btn sm', type: 'button', title, 'aria-label': title, onclick: (e) => { e.stopPropagation(); speak(text, { rate: 0.9 }); } }, '🔊');

/** Vẽ một kết quả tra cứu (dùng cho popup và trang Từ điển). */
export function renderEntry(d, { onSave } = {}) {
  const dirLabel = d.dir === 'en2vi' ? 'Anh → Việt' : 'Việt → Anh';
  const star = onSave
    ? h('button', { class: `star-btn ${d.saved ? 'on' : ''}`, type: 'button', title: d.saved ? 'Bỏ khỏi sổ từ' : 'Lưu vào sổ từ', 'aria-label': 'Lưu vào sổ từ', onclick: async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { d.saved = await onSave(d); b.classList.toggle('on', d.saved); b.title = d.saved ? 'Bỏ khỏi sổ từ' : 'Lưu vào sổ từ'; toast(d.saved ? 'Đã lưu vào sổ từ ⭐' : 'Đã bỏ khỏi sổ từ', 'ok'); } catch (er) { toast(er.message, 'err'); } finally { b.disabled = false; }
    } }, '★')
    : null;

  if (d.kind === 'text') {
    const en = d.dir === 'en2vi' ? d.query : d.translation;
    return h('div', { class: 'entry col' },
      h('div', { class: 'row' }, h('span', { class: 'chip blue' }, dirLabel), h('span', { class: 'spacer' }), speakBtn(en, 'Nghe câu tiếng Anh'), star),
      h('div', { class: 'muted small' }, d.dir === 'en2vi' ? 'Câu gốc' : 'Câu gốc (tiếng Việt)'),
      h('div', { class: 'entry-q', 'data-tap': d.dir === 'en2vi' ? 'en' : null }, d.query),
      h('div', { class: 'muted small' }, 'Bản dịch'),
      h('div', { class: 'entry-tr', 'data-tap': d.dir === 'vi2en' ? 'en' : null }, d.translation),
      d.note ? h('div', { class: 'info-box small' }, '💡 ', d.note) : null);
  }

  return h('div', { class: 'entry col' },
    h('div', { class: 'row' },
      h('div', { style: 'flex:1;min-width:0' },
        h('div', { class: 'entry-head' }, d.headword),
        d.phonetic ? h('div', { class: 'muted' }, d.phonetic) : null),
      speakBtn(englishSide(d), 'Nghe phát âm'), star),
    h('div', { class: 'row wrap' },
      h('span', { class: 'chip blue' }, dirLabel),
      d.inflection ? h('span', { class: 'chip orange' }, d.inflection) : null,
      d.headword.toLowerCase() !== d.query.toLowerCase() && d.dir === 'en2vi' ? h('span', { class: 'chip' }, `từ gốc của “${d.query}”`) : null),
    h('div', { class: 'entry-tr' }, d.translation),
    d.senses.map((s) => h('div', { class: 'sense' },
      h('div', { class: 'row wrap' }, s.pos ? h('span', { class: 'chip purple' }, POS_VI[s.pos] ? `${s.pos} · ${POS_VI[s.pos]}` : s.pos) : null, h('b', null, s.meaning)),
      s.note ? h('div', { class: 'small muted' }, s.note) : null,
      (s.examples || []).map((ex) => h('div', { class: 'example' },
        h('div', { class: 'row' }, h('div', { style: 'flex:1', 'data-tap': 'en' }, ex.en), speakBtn(ex.en, 'Nghe ví dụ')),
        ex.vi ? h('div', { class: 'small muted' }, ex.vi) : null)))),
    h('div', { class: 'small muted' }, 'Kết quả do AI tạo — hãy đối chiếu khi cần độ chính xác cao.'));
}

export async function fetchEntry(q, dir) {
  const d = await api.get(`/dict?q=${encodeURIComponent(q)}${dir ? `&dir=${dir}` : ''}`);
  history.add(d);
  return d;
}

/** Lưu / bỏ lưu trong sổ từ trên server; trả về trạng thái mới. */
export async function setSaved(d) {
  if (d.saved) {
    await api.del('/words', { q: d.query, dir: d.dir });
    return false;
  }
  await api.post('/words', { q: d.query, dir: d.dir });
  return true;
}

/* ---------- Popup tra nhanh (bottom sheet) ---------- */
let sheet = null;
export function closeLookup() { sheet?.remove(); sheet = null; }

export function openLookup(q, { dir } = {}) {
  closeLookup();
  const body = h('div', { class: 'sheet-body' }, h('div', { class: 'row center', style: 'justify-content:center;padding:20px' }, h('div', { class: 'spinner sm' }), h('span', { class: 'muted' }, 'AI đang tra…')));
  const title = h('div', { class: 'sheet-title' }, q.length > 40 ? `${q.slice(0, 40)}…` : q);
  const openFull = h('a', { class: 'small', href: `#/dict?q=${encodeURIComponent(q)}${dir ? `&dir=${dir}` : ''}`, onclick: closeLookup }, 'Mở trong Từ điển ↗');
  sheet = h('div', { class: 'sheet-bg', onclick: (e) => e.target === sheet && closeLookup() },
    h('div', { class: 'sheet', role: 'dialog', 'aria-label': 'Tra từ' },
      h('div', { class: 'sheet-handle' }),
      h('div', { class: 'row' }, title, h('span', { class: 'spacer' }), openFull, h('button', { class: 'back', type: 'button', 'aria-label': 'Đóng', onclick: closeLookup }, '✕')),
      body));
  document.body.append(sheet);
  const mine = sheet;
  const run = async () => {
    try {
      const d = await fetchEntry(q, dir);
      if (sheet !== mine) return;
      body.replaceChildren(renderEntry(d, { onSave: setSaved }));
      title.textContent = d.kind === 'text' ? title.textContent : d.headword;
    } catch (e) {
      if (sheet !== mine) return;
      body.replaceChildren(h('div', { class: 'error-box' }, e.message), h('button', { class: 'btn sm', style: 'margin-top:10px', onclick: () => { body.replaceChildren(h('div', { class: 'spinner sm' })); run(); } }, 'Thử lại'));
    }
  };
  run();
}

/* ---------- Chạm vào từ / bôi đen đoạn văn để dịch ---------- */
function wordAtPoint(x, y) {
  let node; let offset;
  if (document.caretPositionFromPoint) {
    const p = document.caretPositionFromPoint(x, y);
    if (!p) return null;
    node = p.offsetNode; offset = p.offset;
  } else if (document.caretRangeFromPoint) {
    const r = document.caretRangeFromPoint(x, y);
    if (!r) return null;
    node = r.startContainer; offset = r.startOffset;
  }
  if (!node || node.nodeType !== 3) return null;
  const re = /[A-Za-z]+(?:['’-][A-Za-z]+)*/g;
  const text = node.textContent;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (offset >= m.index && offset <= m.index + m[0].length) {
      // phải chạm đúng vào chữ, không phải khoảng trống gần đó
      const range = document.createRange();
      range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
      const hit = [...range.getClientRects()].some((r) => x >= r.left - 3 && x <= r.right + 3 && y >= r.top - 3 && y <= r.bottom + 3);
      return hit ? m[0].replace(/^['’-]+|['’-]+$/g, '') : null;
    }
  }
  return null;
}

let selBtn = null;
function hideSelBtn() { selBtn?.remove(); selBtn = null; }

export function initLookup() {
  document.addEventListener('click', (e) => {
    if (!prefs.tap) return;
    if (e.target.closest('button, a, input, textarea, select, label, .sheet, .modal, [data-notap]')) return;
    const host = e.target.closest('[data-tap]');
    if (!host) return;
    if (window.getSelection()?.toString().trim()) return;
    const w = wordAtPoint(e.clientX, e.clientY);
    if (w && w.length > 1) openLookup(w, { dir: 'en2vi' });
  });

  let t;
  document.addEventListener('selectionchange', () => {
    clearTimeout(t);
    t = setTimeout(() => {
      const sel = window.getSelection();
      const text = sel ? sel.toString().replace(/\s+/g, ' ').trim() : '';
      const ae = document.activeElement;
      const el = sel?.anchorNode && (sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode);
      if (!text || text.length > 300 || sheet || (ae && /^(TEXTAREA|INPUT)$/.test(ae.tagName)) || el?.closest?.('.sheet, .modal, [data-notap], .prompter')) return hideSelBtn();
      hideSelBtn();
      selBtn = h('button', { class: 'sel-btn', type: 'button', onpointerdown: (e) => e.preventDefault(), onclick: () => { hideSelBtn(); window.getSelection()?.removeAllRanges(); openLookup(text); } },
        `🔎 Dịch “${text.length > 28 ? `${text.slice(0, 28)}…` : text}”`);
      document.body.append(selBtn);
    }, 250);
  });
}
