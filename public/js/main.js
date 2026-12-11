import { api } from './api.js';
import { h, clear, toast, spinner } from './ui.js';
import { stopSpeak } from './speech.js';
import { initUpdates } from './update.js';
import { initLookup, closeLookup } from './lookup.js';
import { initLangs, setCurLang } from './lang.js';
import { watchViewport, keepFocusedVisible } from './keys.js';

/* ---------------- Trạng thái toàn cục ---------------- */
export const state = { user: null, cur: null, installEvent: null };

const appEl = document.getElementById('app');
const tabbar = document.getElementById('tabbar');

const routes = [
  [/^\/$/, () => import('./views/home.js'), { tabs: true, name: 'home' }],
  [/^\/auth$/, () => import('./views/auth.js'), { tabs: false, public: true }],
  [/^\/path\/(\w+)\/(\w+)$/, () => import('./views/path.js'), { tabs: true, name: 'home' }],
  [/^\/lesson\/(\w+)\/(\w+)\/(\d+)$/, () => import('./views/lesson.js'), { tabs: false, lesson: true }],
  [/^\/leaderboard$/, () => import('./views/board.js'), { tabs: true, name: 'board' }],
  [/^\/dict$/, () => import('./views/dict.js'), { tabs: true, name: 'dict' }],
  [/^\/profile$/, () => import('./views/profile.js'), { tabs: true, name: 'profile' }],
  [/^\/go\/(\w+)$/, () => import('./views/go.js'), { tabs: true, name: 'home' }],
];

let leaveFns = [];
let navToken = 0;

export function navigate(path) {
  if (location.hash === `#${path}`) route();
  else location.hash = `#${path}`;
}

function renderTabs(active) {
  clear(tabbar);
  const items = [
    ['home', '#/', '🏠', 'Học'],
    ['dict', '#/dict', '📚', 'Từ điển'],
    ['board', '#/leaderboard', '🏆', 'Xếp hạng'],
    ['profile', '#/profile', '👤', 'Hồ sơ'],
  ];
  for (const [id, href, ic, label] of items) {
    tabbar.append(h('a', { href, class: id === active ? 'on' : '', 'aria-current': id === active ? 'page' : null }, h('span', { class: 'ic' }, ic), label));
  }
}

async function route() {
  const token = ++navToken;
  for (const f of leaveFns.splice(0)) { try { f(); } catch { /* */ } }
  stopSpeak();
  document.getElementById('modal-root').replaceChildren();
  const [path, qs = ''] = (location.hash.replace(/^#/, '') || '/').split('?');
  const query = new URLSearchParams(qs);
  closeLookup();

  if (!state.cur) {
    try { state.cur = await api.get('/curriculum'); initLangs(state.cur.langs); } catch (e) {
      clear(appEl).append(h('div', { class: 'card center' }, h('h2', null, 'Không kết nối được máy chủ'), h('p', { class: 'muted' }, e.message),
        h('button', { class: 'btn', onclick: () => location.reload() }, 'Thử lại')));
      return;
    }
  }
  if (state.user === null) {
    try { state.user = (await api.get('/me')).user; } catch { state.user = false; }
  }
  if (state.user) setCurLang(state.user.lang);

  let match = null;
  for (const r of routes) { const m = path.match(r[0]); if (m) { match = { r, params: m.slice(1) }; break; } }
  if (!match) return navigate('/');
  const [, loader, opts] = match.r;

  if (!state.user && !opts.public) return navigate('/auth');
  if (state.user && opts.public) return navigate('/');

  document.body.classList.toggle('kids', !!state.user && (opts.lesson ? match.params[1] === 'kids' : state.user.level === 'kids'));
  appEl.classList.toggle('no-tabs', !opts.tabs);
  tabbar.classList.toggle('hidden', !opts.tabs || !state.user);
  if (opts.tabs) renderTabs(opts.name);
  clear(appEl).append(spinner());
  window.scrollTo(0, 0);

  try {
    const mod = await loader();
    if (token !== navToken) return;
    const root = h('div');
    const ctx = {
      show: () => { if (token === navToken) clear(appEl).append(root); },
      state, navigate, params: match.params, query,
      isCurrent: () => token === navToken,
      onLeave: (fn) => leaveFns.push(fn),
      setUser: (u) => { state.user = u; if (u) setCurLang(u.lang); },
    };
    await mod.default(root, ctx);
    if (token !== navToken) return;
    clear(appEl).append(root);
  } catch (e) {
    if (token !== navToken) return;
    console.error(e);
    clear(appEl).append(h('div', { class: 'card center col' }, h('h2', null, 'Có lỗi xảy ra'), h('p', { class: 'muted' }, e.message || String(e)),
      h('button', { class: 'btn', onclick: () => route() }, 'Thử lại'), h('a', { href: '#/' }, 'Về trang chủ')));
  }
}

watchViewport();
keepFocusedVisible();
window.addEventListener('hashchange', route);
window.addEventListener('unauthorized', () => {
  if (state.user) { state.user = false; toast('Phiên đăng nhập đã hết hạn', 'err'); navigate('/auth'); }
});
window.addEventListener('offline', () => toast('Bạn đang ngoại tuyến', 'err'));
window.addEventListener('online', () => toast('Đã có mạng trở lại', 'ok'));

/* ---------------- PWA ---------------- */
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  state.installEvent = e;
  window.dispatchEvent(new Event('installable'));
});
window.addEventListener('appinstalled', () => { state.installEvent = null; toast('Đã cài đặt ứng dụng 🎉', 'ok'); });

initUpdates();
initLookup();
route();
