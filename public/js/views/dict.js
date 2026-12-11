import { api } from '../api.js';
import { h, toast } from '../ui.js';
import { fetchEntry, history, renderEntry, setSaved, dirInfo, dirTag } from '../lookup.js';
import { getLang } from '../lang.js';

const VI_RE = /[àáảãạăắằẳẵặâấầẩẫậđèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵ]/i;

export default async function dict(root, ctx) {
  let dir = ctx.query.get('dir') || '';
  // ngôn ngữ của từ điển: mặc định là ngôn ngữ đang học (hoặc theo hướng dịch được truyền vào)
  let L = dir ? dirInfo(dir).lang : ctx.state.user.lang;
  let tab = 'history';
  const input = h('input', {
    class: 'input', type: 'search', placeholder: 'Nhập từ hoặc câu (Anh · Hàn · Trung · Việt)…', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false',
    'aria-label': 'Từ cần tra', value: ctx.query.get('q') || '',
  });
  const result = h('div', { class: 'card hidden' });
  const list = h('div', { class: 'col' });
  const dirBox = h('div', { class: 'pill-tabs seg' });
  const langBox = h('div', { class: 'lang-pick compact' });

  const drawDir = () => {
    const n = getLang(L).short;
    dirBox.replaceChildren(...[['', 'Tự nhận'], [`${L}2vi`, `${n} → Việt`], [`vi2${L}`, `Việt → ${n}`]].map(([v, t]) => h('button', { type: 'button', class: dir === v ? 'on' : '', onclick: () => { dir = v; drawDir(); if (input.value.trim()) search(); } }, t)));
    langBox.replaceChildren(...ctx.state.cur.langs.map((l) => h('button', { type: 'button', class: `lang-opt ${l.id === L ? 'on' : ''}`, onclick: () => { L = l.id; if (dir) dir = dirInfo(dir).toVi ? `${L}2vi` : `vi2${L}`; drawDir(); if (input.value.trim()) search(); } }, h('span', { class: 'flag' }, l.flag), h('span', { class: 'nm' }, h('b', null, l.short)))));
  };
  drawDir();
  // "Tự nhận": gõ tiếng Việt có dấu thì dịch sang ngôn ngữ đang chọn; chữ Hàn/Hán/Latin do máy chủ nhận ra
  const dirFor = (q) => dir || (VI_RE.test(q) ? `vi2${L}` : '');

  async function search(q = input.value.trim(), d = dir) {
    if (!q) { input.focus(); return; }
    input.value = q;
    result.classList.remove('hidden');
    result.replaceChildren(h('div', { class: 'row', style: 'justify-content:center;padding:18px' }, h('div', { class: 'spinner sm' }), h('span', { class: 'muted' }, 'AI đang tra…')));
    try {
      const data = await fetchEntry(q, d || dirFor(q));
      result.replaceChildren(renderEntry(data, { onSave: async (x) => { const s = await setSaved(x); if (tab === 'saved') drawList(); return s; } }));
      if (tab === 'history') drawList();
    } catch (e) {
      result.replaceChildren(h('div', { class: 'error-box' }, e.message), h('button', { class: 'btn sm', style: 'margin-top:10px', onclick: () => search(q, d) }, 'Thử lại'));
    }
  }

  async function drawList() {
    list.replaceChildren();
    if (tab === 'history') {
      const items = history.list();
      if (!items.length) { list.append(h('div', { class: 'muted center small', style: 'padding:14px' }, 'Chưa có từ nào. Hãy tra thử một từ!')); return; }
      list.append(...items.map((x) => wordRow(x, () => search(x.query, x.dir))));
      list.append(h('button', { class: 'link-btn', onclick: () => { history.clear(); drawList(); } }, 'Xoá lịch sử'));
    } else {
      list.append(h('div', { class: 'spinner sm' }));
      try {
        const { words } = await api.get('/words');
        list.replaceChildren();
        if (!words.length) { list.append(h('div', { class: 'muted center small', style: 'padding:14px' }, 'Sổ từ trống. Bấm ★ ở kết quả tra để lưu từ cần ôn.')); return; }
        list.append(...words.map((x) => wordRow(x, () => search(x.query, x.dir), async () => { await api.del('/words', { q: x.query, dir: x.dir }); toast('Đã xoá khỏi sổ từ', 'ok'); drawList(); })));
      } catch (e) { list.replaceChildren(h('div', { class: 'error-box' }, e.message)); }
    }
  }

  function wordRow(x, open, remove) {
    return h('div', { class: 'lb-row', role: 'button', tabindex: 0, style: 'cursor:pointer', onclick: open, onkeydown: (e) => e.key === 'Enter' && open() },
      h('span', { class: 'chip blue' }, dirTag(x.dir)),
      h('div', { style: 'flex:1;min-width:0' },
        h('div', { class: 'name', style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, x.headword && x.kind !== 'text' ? x.headword : x.query),
        h('div', { class: 'small muted', style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, x.translation)),
      remove ? h('button', { class: 'back', type: 'button', title: 'Xoá', 'aria-label': 'Xoá', onclick: (e) => { e.stopPropagation(); remove(); } }, '🗑') : null);
  }

  const tabs = h('div', { class: 'pill-tabs' },
    h('button', { class: 'on', onclick: (e) => switchTab('history', e.target) }, '🕘 Gần đây'),
    h('button', { onclick: (e) => switchTab('saved', e.target) }, '⭐ Sổ từ'));
  function switchTab(t, btn) { tab = t; tabs.querySelectorAll('button').forEach((b) => b.classList.remove('on')); btn.classList.add('on'); drawList(); }

  input.addEventListener('keydown', (e) => e.key === 'Enter' && search());
  root.append(
    h('div', { class: 'topbar' }, h('div', { class: 'title' }, '📚 Từ điển Anh · Hàn · Trung ⇄ Việt')),
    h('div', { class: 'col' },
      h('div', { class: 'row' }, input, h('button', { class: 'btn', onclick: () => search() }, 'Tra')),
      langBox, dirBox,
      h('div', { class: 'small muted' }, '💡 Trong lúc học: chạm vào một từ (Anh, Hàn, Trung), hoặc bôi đen cả đoạn rồi bấm “Dịch” để tra ngay.'),
      result, tabs, list));
  drawList();
  if (input.value.trim()) search();
}
