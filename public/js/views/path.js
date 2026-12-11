import { api } from '../api.js';
import { h, starsEl } from '../ui.js';
import { skillName, getLang, levelLabel } from '../lang.js';

export default async function path(root, ctx) {
  const [skill, level] = ctx.params;
  const { cur } = ctx.state;
  const sk = cur.skills.find((s) => s.id === skill);
  const lv = cur.levels.find((l) => l.id === level);
  if (!sk || !lv) return ctx.navigate('/');
  let extra = 0;
  const list = h('div', { class: 'path' });
  const more = h('button', { class: 'btn ghost block' }, 'Xem thêm bài phía sau');

  async function load() {
    const d = await api.get(`/path/${skill}/${level}?extra=${extra}`);
    list.replaceChildren();
    d.lessons.forEach((l, i) => {
      const pos = ['c', 'r', 'c', 'l'][i % 4];
      const locked = l.status === 'locked';
      const node = h('div', {
        class: `node ${l.status} ${l.challenge ? 'challenge' : ''} ${pos}`,
        role: 'button', tabindex: locked ? -1 : 0,
        onclick: () => (locked ? null : ctx.navigate(`/lesson/${skill}/${level}/${l.idx}`)),
      },
        h('div', { class: 'bubble' }, l.status === 'done' ? '✓' : locked ? '🔒' : l.challenge ? '🏆' : l.idx),
        h('div', { class: 'info' },
          h('div', { class: 't' }, `${l.idx}. ${l.title || l.topic}`),
          h('div', { class: 'small muted' }, `${l.title ? `${l.topic} · ` : ''}Độ khó ${'●'.repeat(l.difficulty)}${'○'.repeat(5 - l.difficulty)}`),
          h('div', { class: 'row small' },
            l.status === 'done' ? starsEl(l.stars) : null,
            l.best != null ? h('span', { class: 'muted' }, `${Math.round(l.best * 100)}%`) : null,
            h('span', { class: 'chip blue' }, `${l.maxXp} XP`),
            l.challenge ? h('span', { class: 'chip orange' }, 'Thử thách ×1.5') : null)));
      list.append(node);
    });
    list.append(h('div', { class: 'small muted center' }, 'Bài học không giới hạn – AI luôn tạo bài mới 🚀'), more);
    const cur = list.querySelector('.node.current');
    if (cur && !extra) setTimeout(() => cur.scrollIntoView({ block: 'center', behavior: 'smooth' }), 100);
  }
  more.onclick = async () => { extra += 10; await load(); };
  await load();

  root.append(
    h('div', { class: 'topbar' },
      h('button', { class: 'back', onclick: () => ctx.navigate('/'), 'aria-label': 'Quay lại' }, '←'),
      h('div', { class: 'title' }, `${sk.emoji} ${skillName(sk, ctx.state.user.lang)}`),
      h('span', { class: 'chip' }, getLang(ctx.state.user.lang).flag),
      h('span', { class: 'chip green' }, `${lv.emoji} ${lv.name} · ${levelLabel(lv, ctx.state.user.lang)}`)),
    list,
  );
}
