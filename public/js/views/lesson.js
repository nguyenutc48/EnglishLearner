import { api } from '../api.js';
import { h, modal, spinner, starsEl, confetti, sfx, pct } from '../ui.js';
import { stopSpeak } from '../speech.js';
import { skillName, getLang } from '../lang.js';
import { lessonKeys } from '../keys.js';

const PLAYERS = {
  listening: () => import('../players/listening.js'),
  writing: () => import('../players/writing.js'),
  speaking: () => import('../players/speaking.js'),
  reading: () => import('../players/reading.js'),
};

const WAIT_MSGS = [
  'AI đang soạn bài riêng cho bạn… ✨', 'Bài này sẽ được lưu lại để mọi người cùng học một bài 📚',
  'Chọn từ vựng phù hợp trình độ của bạn…', 'Sắp xong rồi, chờ chút nhé 🦉',
];

export default async function lessonView(root, ctx) {
  const [skill, level, idxStr] = ctx.params;
  const idx = Number(idxStr);
  const sk = ctx.state.cur.skills.find((s) => s.id === skill);

  // Màn hình chờ khi AI đang sinh bài
  let msgI = 0;
  const waitText = h('div', { class: 'muted' }, WAIT_MSGS[0]);
  const timer = setInterval(() => { waitText.textContent = WAIT_MSGS[++msgI % WAIT_MSGS.length]; }, 4500);
  ctx.onLeave(() => clearInterval(timer));
  root.append(h('div', { class: 'loading-lesson' }, h('div', { class: 'owl-talk' }, '🦉'), h('h2', null, `${sk.emoji} ${skillName(sk, ctx.state.user.lang)} · Bài ${idx}`), h('div', { class: 'spinner' }), waitText));

  ctx.show();

  let data;
  try {
    data = await api.get(`/lesson/${skill}/${level}/${idx}`);
  } catch (e) {
    clearInterval(timer);
    root.replaceChildren(h('div', { class: 'card col center' },
      h('div', { class: 'owl-talk' }, '😵'), h('h2', null, e.code === 'locked' ? 'Bài này chưa mở khoá' : 'Chưa tải được bài học'),
      h('p', { class: 'muted' }, e.message),
      e.code === 'locked' ? null : h('button', { class: 'btn', onclick: () => ctx.navigate(`/lesson/${skill}/${level}/${idx}`) }, 'Thử lại'),
      h('button', { class: 'btn ghost', onclick: () => ctx.navigate(`/path/${skill}/${level}`) }, 'Về lộ trình')));
    return;
  }
  clearInterval(timer);
  if (!ctx.isCurrent()) return;

  const { lesson, attempt } = data;
  const mod = await PLAYERS[skill]();
  const bar = h('i', { style: 'width:0%' });
  const body = h('div', { class: 'player-body' });
  const exit = () => modal('Thoát bài học?', h('p', { class: 'muted' }, 'Tiến độ bài này được giữ trong 6 giờ, bạn có thể quay lại làm tiếp.'),
    (close) => [
      h('button', { class: 'btn ghost', onclick: close }, 'Ở lại'),
      h('button', { class: 'btn red', onclick: () => { close(); stopSpeak(); ctx.navigate(`/path/${skill}/${level}`); } }, 'Thoát'),
    ]);

  root.replaceChildren(
    h('div', { class: 'player-top' }, h('button', { class: 'x', onclick: exit, 'aria-label': 'Thoát' }, '✕'), h('div', { class: 'progress-bar' }, bar),
      h('span', { class: 'chip blue' }, `${getLang(lesson.lang).flag} ${sk.emoji} Bài ${idx}`)),
    body,
  );

  const helpers = {
    setProgress: (done, total) => { bar.style.width = `${Math.round((done / total) * 100)}%`; },
    step: (step, payload, opts) => api.post(`/attempts/${attempt.id}/step`, { step, ...payload }, opts),
    async finish() {
      stopSpeak();
      body.replaceChildren(spinner('Đang tính điểm…'));
      try {
        const res = await api.post(`/attempts/${attempt.id}/finish`);
        ctx.setUser(res.user);
        renderResult(body, res, lesson, ctx);
      } catch (e) {
        body.replaceChildren(h('div', { class: 'card col center' }, h('h2', null, 'Không tính được điểm'), h('p', { class: 'muted' }, e.message),
          h('button', { class: 'btn', onclick: () => helpers.finish() }, 'Thử lại')));
      }
    },
    ctx,
  };
  ctx.onLeave(lessonKeys()); // Enter = nút chính, 1–9 = chọn đáp án
  await mod.default(body, lesson, attempt, helpers);
}

function renderResult(body, r, lesson, ctx) {
  const { skill, level, idx } = lesson;
  const great = r.score >= 0.9;
  if (r.passed) { sfx.win(); confetti(great ? 220 : 120); } else sfx.bad();
  const msg = great ? 'Xuất sắc!' : r.score >= 0.75 ? 'Rất tốt!' : r.passed ? 'Hoàn thành bài học!' : 'Cố lên, thử lại nhé!';
  const emoji = great ? '🏆' : r.passed ? '🎉' : '💪';
  const retry = () => ctx.navigate(`/lesson/${skill}/${level}/${idx}`);

  body.replaceChildren(h('div', { class: 'result' },
    h('div', { class: 'big-emoji' }, emoji),
    h('h1', null, msg),
    h('div', { class: 'stars-big' }, starsEl(r.stars)),
    h('div', { class: 'result-grid' },
      h('div', { class: 'rcard xp' }, h('div', { class: 'h' }, 'XP nhận'), h('div', { class: 'v' }, `+${r.xp}`)),
      h('div', { class: 'rcard acc' }, h('div', { class: 'h' }, 'Điểm'), h('div', { class: 'v' }, pct(r.score))),
      h('div', { class: 'rcard st' }, h('div', { class: 'h' }, 'Chuỗi'), h('div', { class: 'v' }, `🔥 ${r.streak}`))),
    h('div', { class: 'card tight small', style: 'text-align:left' },
      h('div', null, `Điểm bài: ${r.baseXp}/${r.maxXp} XP`, r.previousBestXp ? ` · kỷ lục trước: ${r.previousBestXp} XP` : ''),
      r.xpBonus ? h('div', null, `🔥 Thưởng chuỗi ngày học: +${r.xpBonus} XP (+${Math.round(r.bonusRate * 100)}%)`) : null,
      r.xp === 0 && r.passed ? h('div', { class: 'muted' }, 'Bạn chỉ nhận thêm XP khi vượt điểm cao nhất cũ — nên không thể "cày" một bài để leo hạng.') : null,
      r.capped ? h('div', { class: 'muted' }, `Đã chạm trần XP/ngày (${ctx.state.cur.dailyXpCap}).`) : null,
      !r.passed ? h('div', { style: 'color:var(--red-d)' }, 'Cần đạt từ 50% để mở khoá bài tiếp theo.') : null),
    ...r.newBadges.map((b) => h('div', { class: 'badge-pop' }, h('div', { class: 'em' }, b.emoji), h('div', null, h('b', null, `Huy hiệu mới: ${b.name}`), h('div', { class: 'small muted' }, b.desc)))),
    h('div', { class: 'col' },
      r.passed ? h('button', { class: 'btn block lg', onclick: () => ctx.navigate(`/lesson/${skill}/${level}/${r.nextIdx}`) }, `Bài ${r.nextIdx} →`) : null,
      h('button', { class: `btn block ${r.passed ? 'ghost' : 'lg'}`, onclick: retry }, 'Làm lại bài này'),
      h('div', { class: 'row' },
        h('button', { class: 'btn ghost', style: 'flex:1', onclick: () => ctx.navigate(`/path/${skill}/${level}`) }, 'Lộ trình'),
        h('button', { class: 'btn ghost', style: 'flex:1', onclick: () => ctx.navigate('/leaderboard') }, '🏆 Xếp hạng')))));
}
