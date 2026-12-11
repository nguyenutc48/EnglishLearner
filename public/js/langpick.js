import { api } from './api.js';
import { h, toast } from './ui.js';
import { getLang } from './lang.js';

/**
 * Thanh chọn ngôn ngữ đang học (Anh / Hàn / Trung). Đổi ngôn ngữ = lưu vào hồ sơ (đồng bộ mọi thiết bị),
 * mỗi ngôn ngữ có lộ trình bài học riêng; XP và chuỗi ngày học dùng chung.
 */
export function langPicker(ctx, { compact = false, onDone } = {}) {
  const { cur, user } = ctx.state;
  const stats = ctx.state.langStats || {};
  return h('div', { class: `lang-pick ${compact ? 'compact' : ''}`, role: 'group', 'aria-label': 'Ngôn ngữ đang học' }, cur.langs.map((l) => h('button', {
    type: 'button', class: `lang-opt ${l.id === user.lang ? 'on' : ''}`, 'aria-pressed': l.id === user.lang ? 'true' : 'false',
    onclick: async (e) => {
      if (l.id === ctx.state.user.lang) return;
      const b = e.currentTarget; b.disabled = true;
      try {
        const r = await api.patch('/me', { lang: l.id });
        ctx.setUser(r.user);
        toast(`Đang học ${getLang(l.id).name} ${l.flag}`, 'ok');
        if (onDone) onDone(r.user); else ctx.navigate('/');
      } catch (er) { toast(er.message, 'err'); b.disabled = false; }
    },
  }, h('span', { class: 'flag' }, l.flag), h('span', { class: 'nm' }, h('b', null, l.short), compact ? null : h('small', null, l.native)),
  stats[l.id] ? h('span', { class: 'cnt' }, stats[l.id]) : null)));
}
