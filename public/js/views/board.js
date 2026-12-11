import { api } from '../api.js';
import { h, modal } from '../ui.js';

const PERIODS = [['today', 'Hôm nay'], ['week', 'Tuần này'], ['month', 'Tháng này'], ['all', 'Mọi lúc']];

export default async function board(root, ctx) {
  let period = sessionStorage.getItem('el_lb_period') || 'week';
  let level = sessionStorage.getItem('el_lb_level') || '';
  let lang = sessionStorage.getItem('el_lb_lang') || '';
  const { cur } = ctx.state;
  const content = h('div', { class: 'col' });

  async function load() {
    const d = await api.get(`/leaderboard?period=${period}${level ? `&level=${level}` : ''}${lang ? `&lang=${lang}` : ''}`);
    content.replaceChildren();
    if (!d.top.length) {
      content.append(h('div', { class: 'card center col' }, h('div', { class: 'owl-talk' }, '🏁'), h('h3', null, 'Chưa có ai ghi điểm'), h('p', { class: 'muted' }, 'Hoàn thành một bài học để trở thành người đầu tiên trên bảng!')));
      return;
    }
    const top3 = d.top.slice(0, 3);
    if (top3.length >= 3) {
      const slot = (u, cls) => h('div', { class: `p ${cls}` }, h('div', { class: 'av' }, u.avatar), h('div', { class: 'name small', style: 'font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, u.name),
        h('div', { class: 'small' }, `${u.xp} XP`), h('div', { style: 'font-size:1.6rem' }, ['🥇', '🥈', '🥉'][u.rank - 1]));
      content.append(h('div', { class: 'podium' }, slot(top3[1], 'r2'), slot(top3[0], 'r1'), slot(top3[2], 'r3')));
    }
    const rows = d.top.slice(top3.length >= 3 ? 3 : 0);
    for (const u of rows.length ? rows : []) content.append(row(u));
    if (d.me && d.me.rank > d.top.length) {
      content.append(h('div', { class: 'center muted' }, '⋯'), row(d.me));
    }
    if (!d.me) content.append(h('div', { class: 'info-box' }, 'Bạn chưa có XP trong kỳ này. Làm một bài học để có tên trên bảng nhé!'));
    content.append(h('div', { class: 'small muted center' }, `${d.total} người học${d.periodStart && period === 'week' ? ` · tuần bắt đầu ${d.periodStart}` : ''}`));
  }

  function row(u) {
    return h('div', { class: `lb-row ${u.me ? 'me' : ''}` },
      h('div', { class: 'lb-rank' }, u.rank <= 3 ? ['🥇', '🥈', '🥉'][u.rank - 1] : u.rank),
      h('div', { class: 'avatar sm' }, u.avatar),
      h('div', { class: 'name' }, u.name, u.me ? ' (bạn)' : ''),
      h('span', { class: 'chip', title: `Hạng ${u.league.name}` }, u.league.emoji),
      u.streak ? h('span', { class: 'small', style: 'color:var(--orange)' }, `🔥${u.streak}`) : null,
      h('div', { class: 'xp' }, `${u.xp} XP`));
  }

  const tabs = h('div', { class: 'pill-tabs' }, PERIODS.map(([id, label]) => h('button', {
    class: id === period ? 'on' : '',
    onclick: async (e) => { period = id; sessionStorage.setItem('el_lb_period', id); tabs.querySelectorAll('button').forEach((b) => b.classList.remove('on')); e.target.classList.add('on'); await load(); },
  }, label)));
  const sel = h('select', { class: 'input', onchange: async (e) => { level = e.target.value; sessionStorage.setItem('el_lb_level', level); await load(); } },
    h('option', { value: '' }, 'Tất cả cấp độ'), cur.levels.map((l) => h('option', { value: l.id, selected: l.id === level }, `${l.emoji} ${l.name}`)));
  const langSel = h('select', { class: 'input', 'aria-label': 'Ngôn ngữ', onchange: async (e) => { lang = e.target.value; sessionStorage.setItem('el_lb_lang', lang); await load(); } },
    h('option', { value: '' }, '🌏 Tất cả ngôn ngữ'), cur.langs.map((l) => h('option', { value: l.id, selected: l.id === lang }, `${l.flag} ${l.name}`)));

  root.append(
    h('div', { class: 'topbar' }, h('div', { class: 'title' }, '🏆 Bảng xếp hạng'),
      h('button', { class: 'btn sm ghost', onclick: rules }, 'ⓘ Cách tính')),
    h('div', { class: 'col' }, tabs, h('div', { class: 'row' }, langSel, sel), content));
  await load();

  function rules() {
    modal('Xếp hạng công bằng như thế nào?', h('ul', { class: 'small' },
      h('li', null, h('b', null, 'Cùng một bài cho tất cả: '), 'bài số N của một cấp độ được AI tạo đúng một lần rồi lưu lại, ai cũng làm cùng nội dung, cùng độ dài, cùng điểm tối đa.'),
      h('li', null, h('b', null, 'Server chấm điểm: '), 'chép chính tả và đọc to được chấm bằng thuật toán cố định; viết & nói được AI chấm ở nhiệt độ 0 và lưu cache — cùng câu trả lời luôn ra cùng điểm.'),
      h('li', null, h('b', null, 'XP = điểm tối đa của bài × độ chính xác. '), `Cấp cao hơn có hệ số cao hơn (Bé ×1.0 … Nâng cao ×2.3). Bài thử thách 🏆 (mỗi 5 bài) ×1.5. Tiếng Anh, Hàn, Trung dùng chung hệ số nên XP ngang nhau; có thể lọc bảng theo từng ngôn ngữ.`),
      h('li', null, h('b', null, 'Không cày điểm: '), 'làm lại bài chỉ được cộng phần XP vượt kỷ lục cũ. Gợi ý, xem đáp án và thử lại nhiều lần đều bị trừ điểm.'),
      h('li', null, h('b', null, 'Chuỗi ngày học 🔥: '), 'thưởng +2% XP cho mỗi ngày liên tiếp, tối đa +20%. Mỗi mốc 7 ngày tặng 1 băng bảo vệ 🧊 (giữ chuỗi khi nghỉ 1 ngày).'),
      h('li', null, h('b', null, 'Trần XP/ngày: '), `tối đa ${cur.dailyXpCap} XP mỗi ngày để không ai thắng chỉ nhờ học thâu đêm.`),
      h('li', null, h('b', null, 'Đồng điểm: '), 'ai đạt mốc XP đó sớm hơn xếp trên.'),
      h('li', null, h('b', null, 'Hạng (league): '), cur.leagues.map((l) => `${l.emoji} ${l.name} từ ${l.min} XP`).join(' · '))));
  }
}
