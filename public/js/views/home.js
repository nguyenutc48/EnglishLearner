import { api } from '../api.js';
import { h, toast } from '../ui.js';
import { getLang, skillName, levelLabel } from '../lang.js';
import { langPicker } from '../langpick.js';

export function ring(value, goal, color = 'var(--orange)') {
  const r = 34;
  const c = 2 * Math.PI * r;
  const p = Math.min(1, goal ? value / goal : 0);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', 84); svg.setAttribute('height', 84); svg.setAttribute('viewBox', '0 0 84 84');
  for (const [stroke, off] of [['var(--soft)', 0], [color, c * (1 - p)]]) {
    const el = document.createElementNS(ns, 'circle');
    el.setAttribute('cx', 42); el.setAttribute('cy', 42); el.setAttribute('r', r); el.setAttribute('fill', 'none');
    el.setAttribute('stroke', stroke); el.setAttribute('stroke-width', 9); el.setAttribute('stroke-linecap', 'round');
    el.setAttribute('stroke-dasharray', c); el.setAttribute('stroke-dashoffset', off);
    svg.append(el);
  }
  return h('div', { class: 'ring' }, svg, h('div', { class: 'num' }, h('span', null, `${value}`, h('div', { class: 'small muted' }, `/${goal}`))));
}

export default async function home(root, ctx) {
  const wanted = sessionStorage.getItem('el_level');
  const data = await api.get(`/home${wanted ? `?level=${wanted}` : ''}`);
  const { cur } = ctx.state;
  ctx.setUser(data.user);
  const u = data.user;
  const level = cur.levels.find((l) => l.id === data.level);
  const LG = getLang(data.lang);

  const levelBar = h('div', { class: 'levels-scroll' }, cur.levels.map((l) => h('button', {
    class: `lvl-chip ${l.id === data.level ? 'on' : ''}`,
    onclick: () => { sessionStorage.setItem('el_level', l.id); ctx.navigate('/'); },
  }, h('span', null, l.emoji), `${l.name}`, h('span', { class: 'small muted' }, levelLabel(l, data.lang)))));

  const cards = data.skills.map((s) => {
    const sk = cur.skills.find((x) => x.id === s.skill);
    const m = s.meta;
    const go = () => ctx.navigate(`/lesson/${s.skill}/${s.level}/${s.next}`);
    return h('div', { class: 'card skill-card', style: `--c:${sk.color}`, onclick: go, role: 'button', tabindex: 0, onkeydown: (e) => e.key === 'Enter' && go() },
      h('div', { class: 'head' },
        h('div', { class: 'ico' }, sk.emoji),
        h('div', { style: 'flex:1;min-width:0' }, h('h3', null, skillName(sk, data.lang)), h('div', { class: 'small muted' }, sk.desc))),
      h('div', { class: 'row wrap' },
        h('span', { class: 'chip' }, `Bài ${s.next}`),
        m.challenge ? h('span', { class: 'chip orange' }, '🏆 Thử thách') : null,
        h('span', { class: 'chip blue' }, `+${m.maxXp} XP`),
        s.ready ? h('span', { class: 'chip green' }, 'Sẵn sàng') : h('span', { class: 'chip' }, '✨ AI soạn khi mở')),
      h('div', { class: 'small' }, h('b', null, s.title || m.topic), s.title ? h('span', { class: 'muted' }, ` · ${m.topic}`) : null),
      h('div', { class: 'row' },
        h('span', { class: 'small muted' }, `Đã xong ${s.done} bài`), h('span', { class: 'spacer' }),
        h('span', { class: 'dots', title: 'Độ khó' }, Array.from({ length: 5 }, (_, i) => h('i', { class: i < m.stars ? 'on' : '' })))),
      h('div', { class: 'row' },
        h('button', { class: 'btn sm', onclick: (e) => { e.stopPropagation(); go(); } }, s.done ? 'Tiếp tục' : 'Bắt đầu'),
        h('button', { class: 'btn sm ghost', onclick: (e) => { e.stopPropagation(); ctx.navigate(`/path/${s.skill}/${s.level}`); } }, 'Lộ trình')));
  });

  const goalMet = u.xpToday >= u.dailyGoal;
  const install = state_installBar(ctx);

  root.append(
    h('div', { class: 'topbar' },
      h('div', { class: 'hello', style: 'flex:1;min-width:0' },
        h('div', { class: 'avatar' }, u.avatar),
        h('div', { style: 'min-width:0' }, h('div', { class: 'small muted' }, 'Xin chào,'), h('h2', { style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, u.displayName))),
      h('div', { class: 'stat-pills' },
        h('div', { class: 'stat-pill fire', title: 'Chuỗi ngày học' }, '🔥', u.streak),
        h('div', { class: 'stat-pill xp', title: 'Tổng XP' }, '⚡', u.totalXp))),
    install,
    langPicker(ctx),
    h('div', { class: 'card goal-card' },
      ring(Math.min(u.xpToday, u.dailyGoal), u.dailyGoal, goalMet ? 'var(--green)' : 'var(--orange)'),
      h('div', { style: 'flex:1' },
        h('h3', null, goalMet ? '🎉 Đạt mục tiêu hôm nay!' : 'Mục tiêu hôm nay'),
        h('div', { class: 'small muted' }, goalMet ? 'Tuyệt vời! Tiếp tục để leo hạng nhé.' : `Còn ${u.dailyGoal - u.xpToday} XP nữa. Học mỗi ngày để giữ chuỗi 🔥 và nhận thưởng XP.`),
        h('div', { class: 'row wrap', style: 'margin-top:8px' },
          h('span', { class: 'chip' }, `${u.league.emoji} Hạng ${u.league.name}`),
          u.freezes ? h('span', { class: 'chip blue', title: 'Băng bảo vệ chuỗi: tự dùng khi bạn lỡ 1 ngày' }, `🧊 ×${u.freezes}`) : null))),
    h('div', { style: 'height:12px' }),
    h('div', { class: 'row' }, h('h2', null, `Cấp độ ${LG.short}`), h('span', { class: 'spacer' }), h('span', { class: 'small muted' }, level.desc.split(':')[0])),
    levelBar,
    h('p', { class: 'small muted', style: 'margin:-4px 0 12px' }, level.desc),
    h('div', { class: 'skill-grid' }, cards),
    h('div', { class: 'card tight', style: 'margin-top:14px' },
      h('div', { class: 'small' }, '💡 ', h('b', null, 'Mẹo: '), `Mỗi ngôn ngữ × cấp độ có bài học vô hạn, tăng dần từ dễ đến khó (tiếng Hàn theo TOPIK, tiếng Trung theo HSK). Cứ 5 bài có 1 bài 🏆 thử thách thưởng thêm 50% XP. Mọi người học cùng một bài số N nên điểm số luôn công bằng.`)),
  );
  if (u.level !== data.level) {
    root.append(h('div', { style: 'margin-top:12px' }, h('button', { class: 'btn ghost block', onclick: async () => {
      await api.patch('/me', { level: data.level }); toast(`Đã đặt ${level.name} làm cấp độ chính`, 'ok'); ctx.navigate('/');
    } }, `Đặt ${level.emoji} ${level.name} làm cấp chính của tôi`)));
  }
}

function state_installBar(ctx) {
  const bar = h('div', { class: 'install-bar hidden' },
    h('span', null, '📲'), h('div', { style: 'flex:1' }, h('b', null, 'Cài ứng dụng'), h('div', { class: 'small' }, 'Học nhanh hơn từ màn hình chính, dùng được như app.')),
    h('button', { class: 'btn sm blue', onclick: async () => {
      const ev = ctx.state.installEvent; if (!ev) return; ev.prompt(); await ev.userChoice; ctx.state.installEvent = null; bar.classList.add('hidden');
    } }, 'Cài đặt'));
  const show = () => ctx.state.installEvent && bar.classList.remove('hidden');
  show();
  window.addEventListener('installable', show);
  ctx.onLeave(() => window.removeEventListener('installable', show));
  return bar;
}
