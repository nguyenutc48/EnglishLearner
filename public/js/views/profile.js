import { api } from '../api.js';
import { h, toast, prefs, savePrefs, modal } from '../ui.js';
import { sttSupported, recorderSupported } from '../speech.js';
import { audioSettings } from '../settings.js';
import { checkForUpdate } from '../update.js';
import { getLang, skillName, levelLabel, hasRom } from '../lang.js';
import { langPicker } from '../langpick.js';

export default async function profile(root, ctx) {
  const d = await api.get('/stats');
  const { cur } = ctx.state;
  ctx.setUser(d.user);
  const u = d.user;
  const max = Math.max(1, ...d.last14.map((x) => x.xp));
  const today = d.last14[d.last14.length - 1].day;
  const nextLg = u.nextLeague;

  const bars = h('div', { class: 'bars' }, d.last14.map((x) => h('div', { class: x.xp ? (x.day === today ? 'today' : 'on') : '', style: `height:${Math.max(4, (x.xp / max) * 100)}%`, title: `${x.day}: ${x.xp} XP` })));

  const name = h('input', { class: 'input', value: u.displayName, maxlength: 24 });
  const goal = h('select', { class: 'input' }, [20, 40, 60, 100, 150, 250].map((g) => h('option', { value: g, selected: g === u.dailyGoal }, `${g} XP / ngày${g === 20 ? ' (nhẹ nhàng)' : g === 40 ? ' (vừa)' : g === 100 ? ' (chăm chỉ)' : g >= 150 ? ' (thử thách)' : ''}`)));
  let avatar = u.avatar;
  const avs = h('div', { class: 'avatar-grid' });
  const drawAv = () => avs.replaceChildren(...cur.avatars.map((a) => h('button', { type: 'button', class: a === avatar ? 'on' : '', onclick: () => { avatar = a; drawAv(); } }, a)));
  drawAv();
  const level = h('select', { class: 'input' }, cur.levels.map((l) => h('option', { value: l.id, selected: l.id === u.level }, `${l.emoji} ${l.name} (${levelLabel(l, u.lang)})`)));
  const LG = getLang(u.lang);

  const sound = h('input', { type: 'checkbox', checked: prefs.sound, onchange: (e) => { prefs.sound = e.target.checked; savePrefs(); } });
  const tap = h('input', { type: 'checkbox', checked: prefs.tap, onchange: (e) => { prefs.tap = e.target.checked; savePrefs(); } });
  const rom = h('input', { type: 'checkbox', checked: prefs.rom, onchange: (e) => { prefs.rom = e.target.checked; savePrefs(); } });
  const ver = h('div', { class: 'small muted' }, 'Phiên bản: đang tải…');
  fetch('/version.json', { cache: 'no-store' }).then((r) => r.json()).then((v) => { ver.textContent = `Phiên bản ${v.version} · build ${v.build}${v.build === window.APP_BUILD ? '' : ' (có bản mới!)'}`; }).catch(() => { ver.textContent = `Build ${window.APP_BUILD || '?'}`; });

  root.append(
    h('div', { class: 'topbar' }, h('div', { class: 'title' }, '👤 Hồ sơ')),
    h('div', { class: 'card row' }, h('div', { class: 'avatar' }, u.avatar),
      h('div', { style: 'flex:1;min-width:0' }, h('h2', null, u.displayName), h('div', { class: 'small muted' }, `@${u.username}`)),
      h('span', { class: 'chip purple' }, `${u.league.emoji} ${u.league.name}`)),
    h('div', { style: 'height:12px' }),
    h('div', { class: 'kv' },
      h('div', { class: 'card' }, h('div', { class: 'v' }, `🔥 ${u.streak}`), h('div', { class: 'small muted' }, `Chuỗi ngày (kỷ lục ${u.bestStreak})`)),
      h('div', { class: 'card' }, h('div', { class: 'v' }, `⚡ ${u.totalXp}`), h('div', { class: 'small muted' }, nextLg ? `Còn ${nextLg.min - u.totalXp} XP lên ${nextLg.emoji} ${nextLg.name}` : 'Tổng XP')),
      h('div', { class: 'card' }, h('div', { class: 'v' }, `📅 ${d.weekXp}`), h('div', { class: 'small muted' }, 'XP tuần này')),
      h('div', { class: 'card' }, h('div', { class: 'v' }, `🧊 ${u.freezes}`), h('div', { class: 'small muted' }, 'Băng bảo vệ chuỗi'))),
    h('h3', { style: 'margin:18px 0 8px' }, 'XP 14 ngày gần đây'), h('div', { class: 'card' }, bars),
    h('h3', { style: 'margin:18px 0 8px' }, `Ngôn ngữ đang học`),
    langPicker(ctx, { onDone: () => ctx.navigate('/profile') }),
    h('div', { class: 'row wrap', style: 'margin-top:8px' }, cur.langs.map((l) => h('span', { class: 'chip' }, `${l.flag} ${l.short}: ${d.byLang?.[l.id] || 0} bài · ${d.xpByLang?.[l.id] || 0} XP`))),
    h('h3', { style: 'margin:18px 0 8px' }, `Kỹ năng · ${LG.flag} ${LG.name}`),
    h('div', { class: 'col' }, cur.skills.map((s) => { const b = d.bySkill[s.id]; return h('div', { class: 'card tight' }, h('div', { class: 'row' }, h('span', { style: 'font-size:1.5rem' }, s.emoji), h('b', null, skillName(s, u.lang)), h('span', { class: 'spacer' }), h('span', { class: 'small muted' }, `${b.done} bài · TB ${b.avg}%`)), h('div', { class: 'progress-bar', style: 'margin-top:8px' }, h('i', { style: `width:${Math.min(100, b.avg)}%;background:${s.color}` }))); })),
    h('h3', { style: 'margin:18px 0 8px' }, `Huy hiệu (${d.badges.filter((b) => b.earned).length}/${d.badges.length})`),
    h('div', { class: 'badge-grid' }, d.badges.map((b) => h('div', { class: `badge ${b.earned ? '' : 'off'}`, title: b.desc }, h('div', { class: 'em' }, b.emoji), h('div', { class: 'n' }, b.name), h('div', { class: 'small muted' }, b.desc)))),
    h('h3', { style: 'margin:18px 0 8px' }, 'Cài đặt'),
    h('div', { class: 'card col' },
      h('div', { class: 'field' }, h('label', null, 'Tên hiển thị'), name),
      h('div', { class: 'field' }, h('label', null, 'Ảnh đại diện'), avs),
      h('div', { class: 'field' }, h('label', null, 'Cấp độ chính'), level),
      h('div', { class: 'field' }, h('label', null, 'Mục tiêu hằng ngày'), goal),
      h('button', { class: 'btn block', onclick: async () => {
        try {
          const r = await api.patch('/me', { displayName: name.value, avatar, level: level.value, dailyGoal: Number(goal.value) });
          ctx.setUser(r.user); sessionStorage.removeItem('el_level'); toast('Đã lưu', 'ok');
          document.body.classList.toggle('kids', r.user.level === 'kids');
        } catch (e) { toast(e.message, 'err'); }
      } }, 'Lưu thay đổi')),
    h('div', { style: 'height:12px' }),
    h('div', { class: 'card col' },
      h('h3', null, '🔊 Giọng đọc & âm thanh'),
      h('div', { class: 'small muted' }, `Đang cài giọng cho ${LG.flag} ${LG.name}. Đổi ngôn ngữ ở trên để chỉnh giọng của ngôn ngữ khác.`),
      audioSettings({ lang: u.lang }),
      h('label', { class: 'row' }, sound, 'Âm thanh hiệu ứng'),
      h('label', { class: 'row' }, tap, 'Chạm vào từ để tra nghĩa (Anh, Hàn, Trung)'),
      h('label', { class: 'row' }, rom, 'Hiện phiên âm (pinyin / romaja) dưới câu tiếng Hàn, tiếng Trung'),
      h('div', { class: 'small muted' },
        `Ghi âm: ${recorderSupported ? '✅' : '❌'} · Nhận dạng giọng nói: ${sttSupported ? '✅' : '❌ (dùng Chrome/Edge để chấm bài Đọc & Nói bằng giọng)'} · Micro cần mở qua localhost hoặc HTTPS.`)),
    h('div', { class: 'card col', style: 'margin-top:12px' },
      h('h3', null, '🔄 Cập nhật'), ver,
      h('button', { class: 'btn ghost', onclick: async () => { const r = await checkForUpdate({ silent: false }); if (r.updated) toast('Có bản mới, đang cập nhật…', 'ok'); } }, 'Kiểm tra cập nhật')),
    h('div', { style: 'height:12px' }),
    h('div', { class: 'col' },
      h('button', { class: 'btn ghost', onclick: () => modal('Về ứng dụng', h('div', { class: 'small col' },
        h('p', null, 'LingoOwl học tiếng Anh, tiếng Hàn và tiếng Trung. Ứng dụng chạy hoàn toàn trên máy của bạn: AI Ollama tạo bài, chấm Viết/Nói và làm từ điển song ngữ; trình duyệt đọc và nhận dạng giọng nói.'),
        h('p', null, 'Các bài học được lưu lại sau khi tạo: mọi người học cùng một bài số N, nên xếp hạng công bằng.'))) }, 'ⓘ Về ứng dụng'),
      h('button', { class: 'btn red', onclick: async () => { await api.post('/logout'); ctx.setUser(false); ctx.navigate('/auth'); } }, 'Đăng xuất')),
  );
}
