import { api } from './api.js';
import { h, toast, prefs } from './ui.js';
import { speak } from './speech.js';
import { getLang } from './lang.js';
import { romLine } from './players/common.js';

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

/** Phân tích hướng dịch: { lang: ngôn ngữ ngoại ngữ, toVi: dịch sang tiếng Việt? }. */
export function dirInfo(dir) {
  const m = /^(?:(en|ko|zh)2vi|vi2(en|ko|zh))$/.exec(dir || '');
  return m ? { lang: m[1] || m[2], toVi: !!m[1] } : { lang: 'en', toVi: true };
}
export const dirLabel = (dir) => { const { lang, toVi } = dirInfo(dir); const n = getLang(lang).short; return toVi ? `${n} → Việt` : `Việt → ${n}`; };
export const dirTag = (dir) => { const { lang, toVi } = dirInfo(dir); return toVi ? `${lang.toUpperCase()}→VI` : `VI→${lang.toUpperCase()}`; };

/** Phần ngoại ngữ của một kết quả (để đọc bằng TTS). */
export const targetSide = (d) => (dirInfo(d.dir).toVi ? d.headword || d.query : d.translation);
export const englishSide = targetSide;

const POS_VI = {
  noun: 'danh từ', verb: 'động từ', adjective: 'tính từ', adverb: 'trạng từ', preposition: 'giới từ', conjunction: 'liên từ',
  pronoun: 'đại từ', interjection: 'thán từ', phrase: 'cụm từ', idiom: 'thành ngữ', determiner: 'từ hạn định', article: 'mạo từ',
  particle: 'trợ từ', 'measure word': 'lượng từ', numeral: 'số từ', classifier: 'lượng từ',
};

const speakBtn = (text, title = 'Nghe', lang) => h('button', { class: 'icon-btn sm', type: 'button', title, 'aria-label': title, onclick: (e) => { e.stopPropagation(); speak(text, { rate: 0.9, lang }); } }, '🔊');

/** Vẽ một kết quả tra cứu (dùng cho popup và trang Từ điển). */
export function renderEntry(d, { onSave } = {}) {
  const { lang: TL, toVi } = dirInfo(d.dir);
  const LG = getLang(TL);
  const label = dirLabel(d.dir);
  const star = onSave
    ? h('button', { class: `star-btn ${d.saved ? 'on' : ''}`, type: 'button', title: d.saved ? 'Bỏ khỏi sổ từ' : 'Lưu vào sổ từ', 'aria-label': 'Lưu vào sổ từ', onclick: async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { d.saved = await onSave(d); b.classList.toggle('on', d.saved); b.title = d.saved ? 'Bỏ khỏi sổ từ' : 'Lưu vào sổ từ'; toast(d.saved ? 'Đã lưu vào sổ từ ⭐' : 'Đã bỏ khỏi sổ từ', 'ok'); } catch (er) { toast(er.message, 'err'); } finally { b.disabled = false; }
    } }, '★')
    : null;

  if (d.kind === 'text') {
    const tgt = toVi ? d.query : d.translation;
    return h('div', { class: 'entry col' },
      h('div', { class: 'row' }, h('span', { class: 'chip blue' }, label), h('span', { class: 'spacer' }), speakBtn(tgt, `Nghe câu ${LG.name.toLowerCase()}`, TL), star),
      h('div', { class: 'muted small' }, toVi ? 'Câu gốc' : 'Câu gốc (tiếng Việt)'),
      h('div', { class: 'entry-q', 'data-tap': toVi ? TL : null, lang: toVi ? TL : 'vi' }, d.query),
      toVi && prefs.rom ? romLine(d.rom) : null,
      h('div', { class: 'muted small' }, 'Bản dịch'),
      h('div', { class: 'entry-tr', 'data-tap': toVi ? null : TL, lang: toVi ? 'vi' : TL }, d.translation),
      !toVi && prefs.rom ? romLine(d.rom) : null,
      d.note ? h('div', { class: 'info-box small' }, '💡 ', d.note) : null);
  }

  const phon = d.phonetic ? h('div', { class: 'muted rom-inline' }, d.phonetic) : null;
  return h('div', { class: 'entry col' },
    h('div', { class: 'row' },
      h('div', { style: 'flex:1;min-width:0' },
        h('div', { class: 'entry-head', lang: toVi ? TL : 'vi' }, d.headword),
        toVi ? phon : null),
      speakBtn(targetSide(d), 'Nghe phát âm', TL), star),
    h('div', { class: 'row wrap' },
      h('span', { class: 'chip blue' }, label),
      d.inflection ? h('span', { class: 'chip orange' }, d.inflection) : null,
      d.alt ? h('span', { class: 'chip', lang: TL, title: TL === 'ko' ? 'Hanja (Hán tự)' : 'Phồn thể' }, `${TL === 'ko' ? '漢' : '繁'} ${d.alt}`) : null,
      toVi && d.headword.toLowerCase() !== d.query.toLowerCase() ? h('span', { class: 'chip' }, `từ gốc của “${d.query}”`) : null),
    h('div', { class: 'entry-tr', lang: toVi ? 'vi' : TL }, d.translation),
    toVi ? null : phon,
    d.senses.map((s) => h('div', { class: 'sense' },
      h('div', { class: 'row wrap' }, s.pos ? h('span', { class: 'chip purple' }, POS_VI[s.pos] ? `${s.pos} · ${POS_VI[s.pos]}` : s.pos) : null, h('b', { lang: toVi ? 'vi' : TL }, s.meaning)),
      s.note ? h('div', { class: 'small muted' }, s.note) : null,
      (s.examples || []).map((ex) => h('div', { class: 'example' },
        h('div', { class: 'row' }, h('div', { style: 'flex:1', 'data-tap': TL, lang: TL }, ex.en), speakBtn(ex.en, 'Nghe ví dụ', TL)),
        romLine(ex.rom, 'rom small'),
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
const RE = { en: /[A-Za-z]+(?:['’-][A-Za-z]+)*/g, ko: /[가-힯]+/g };
const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('zh', { granularity: 'word' }) : null;

/** Từ/cụm tại điểm chạm. en: từ Latin; ko: cụm Hangul (AI tự quy về dạng gốc); zh: dùng Intl.Segmenter tách cụm từ, không có thì lấy 1 chữ. */
function wordAtPoint(x, y, lang = 'en') {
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
  const text = node.textContent;
  const spans = [];
  if (lang === 'zh') {
    const HAN = /[㐀-䶿一-鿿豈-﫿]/;
    if (seg) {
      for (const sg of seg.segment(text)) if (sg.isWordLike && HAN.test(sg.segment)) spans.push([sg.index, sg.index + sg.segment.length]);
    }
    if (!spans.length || !spans.some(([a, b]) => offset >= a && offset <= b)) {
      const i = Math.min(Math.max(offset, 0), text.length - 1);
      const j = HAN.test(text[i]) ? i : (i > 0 && HAN.test(text[i - 1]) ? i - 1 : -1);
      if (j >= 0) spans.push([j, j + 1]);
    }
  } else {
    const re = new RegExp((RE[lang] || RE.en).source, 'g');
    for (let m = re.exec(text); m; m = re.exec(text)) spans.push([m.index, m.index + m[0].length]);
  }
  for (const [a, b] of spans) {
    if (offset >= a && offset <= b) {
      // phải chạm đúng vào chữ, không phải khoảng trống gần đó
      const range = document.createRange();
      range.setStart(node, a); range.setEnd(node, b);
      const hit = [...range.getClientRects()].some((r) => x >= r.left - 3 && x <= r.right + 3 && y >= r.top - 3 && y <= r.bottom + 3);
      return hit ? text.slice(a, b).replace(/^['’-]+|['’-]+$/g, '') : null;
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
    const lang = ['ko', 'zh'].includes(host.dataset.tap) ? host.dataset.tap : 'en';
    const w = wordAtPoint(e.clientX, e.clientY, lang);
    if (w && (w.length > 1 || lang === 'zh')) openLookup(w, { dir: `${lang}2vi` });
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
