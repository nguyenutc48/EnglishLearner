import { api } from '../api.js';
import { h, toast } from '../ui.js';
import { levelLabel } from '../lang.js';

const WHO = {
  kids: 'Bé 4–10 tuổi',
  a1: 'Mới bắt đầu',
  a2: 'Đã biết chút ít',
  b1: 'Giao tiếp được cơ bản',
  b2: 'Khá tốt, muốn tinh chỉnh',
  c1: 'Rất tốt, luyện nâng cao',
};

export default async function auth(root, ctx) {
  const { cur } = ctx.state;
  let mode = 'login';
  let avatar = cur.avatars[0];
  let level = 'a1';
  let lang = 'en';
  const box = h('div', { class: 'col' });

  function draw() {
    box.replaceChildren();
    const err = h('div', { class: 'error-box hidden' });
    const username = h('input', { class: 'input', placeholder: 'ten_dang_nhap', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' });
    const password = h('input', { class: 'input', type: 'password', placeholder: '••••••', autocomplete: mode === 'login' ? 'current-password' : 'new-password' });
    const name = h('input', { class: 'input', placeholder: 'Tên hiển thị trên bảng xếp hạng', maxlength: 24 });

    const submit = h('button', { class: 'btn block lg' }, mode === 'login' ? 'Đăng nhập' : 'Bắt đầu học');
    async function go() {
      err.classList.add('hidden');
      submit.disabled = true;
      try {
        const body = mode === 'login'
          ? { username: username.value.trim(), password: password.value }
          : { username: username.value.trim(), password: password.value, displayName: name.value, avatar, level, lang };
        const r = await api.post(mode === 'login' ? '/login' : '/register', body);
        ctx.setUser(r.user);
        toast(mode === 'login' ? `Chào mừng trở lại, ${r.user.displayName}!` : `Chào mừng bạn đến với ${cur.app?.name || 'LingoOwl'}! 🎉`, 'ok');
        ctx.navigate('/');
      } catch (e) {
        err.textContent = e.message;
        err.classList.remove('hidden');
        submit.disabled = false;
      }
    }
    submit.onclick = go;
    [username, password, name].forEach((i) => i.addEventListener('keydown', (e) => e.key === 'Enter' && go()));

    box.append(
      h('div', { class: 'pill-tabs' },
        h('button', { class: mode === 'login' ? 'on' : '', onclick: () => { mode = 'login'; draw(); } }, 'Đăng nhập'),
        cur.allowRegister ? h('button', { class: mode === 'register' ? 'on' : '', onclick: () => { mode = 'register'; draw(); } }, 'Tạo tài khoản') : null),
      h('div', { class: 'field' }, h('label', null, 'Tên đăng nhập'), username),
      h('div', { class: 'field' }, h('label', null, 'Mật khẩu'), password),
    );
    if (mode === 'register') {
      box.append(
        h('div', { class: 'field' }, h('label', null, 'Tên hiển thị'), name),
        h('div', { class: 'field' }, h('label', null, 'Chọn ảnh đại diện'),
          h('div', { class: 'avatar-grid' }, cur.avatars.map((a) => h('button', { type: 'button', class: a === avatar ? 'on' : '', onclick: () => { avatar = a; draw(); } }, a)))),
        h('div', { class: 'field' }, h('label', null, 'Ngôn ngữ muốn học trước'),
          h('div', { class: 'lang-pick' }, cur.langs.map((l) => h('button', { type: 'button', class: `lang-opt ${l.id === lang ? 'on' : ''}`, onclick: () => { lang = l.id; draw(); } },
            h('span', { class: 'flag' }, l.flag), h('span', { class: 'nm' }, h('b', null, l.short), h('small', null, l.native)))))),
        h('div', { class: 'field' }, h('label', null, 'Trình độ hiện tại của bạn'),
          h('div', { class: 'level-pick' }, cur.levels.map((l) => h('button', { type: 'button', class: `level-opt ${l.id === level ? 'on' : ''}`, onclick: () => { level = l.id; draw(); } },
            h('span', { class: 'em' }, l.emoji),
            h('span', null, h('b', null, `${l.name} · ${levelLabel(l, lang)}`), h('div', { class: 'small muted' }, WHO[l.id])))))),
        h('p', { class: 'small muted' }, 'Bài học bắt đầu từ rất dễ ở mọi cấp độ và tăng dần. Bạn có thể học thêm ngôn ngữ khác và đổi cấp bất cứ lúc nào.'),
      );
    }
    box.append(err, submit);
    setTimeout(() => username.focus(), 50);
  }
  draw();

  root.append(h('div', { class: 'auth' },
    h('div', { class: 'hero' }, h('div', { class: 'logo' }, '🦉'), h('h1', null, cur.app?.name || 'LingoOwl'),
      h('p', { class: 'muted' }, cur.app?.tagline || 'Học ngoại ngữ cùng AI: Anh · Hàn · Trung'), h('p', { class: 'small muted' }, 'Luyện Nghe · Nói · Đọc · Viết — mỗi ngày một chút, tiến bộ mỗi ngày!')),
    h('div', { class: 'card' }, box)));
}
