import { h, toast } from './ui.js';

/**
 * Tự cập nhật PWA khi server được build lại:
 *  - phát hiện qua: header X-App-Build của API, /version.json (định kỳ + khi quay lại app), service worker mới.
 *  - đang học bài thì chỉ hiện banner; rời bài học (hoặc bấm nút) mới tải bản mới → không mất tiến độ.
 */
const current = () => window.APP_BUILD || '';
let pending = null; // build mới đang chờ áp dụng
let banner = null;
let timer = null;

const inLesson = () => /^#\/lesson\//.test(location.hash);

export async function applyUpdate(newBuild) {
  try {
    if (newBuild) localStorage.setItem('el_build', newBuild); // tránh reset lần 2 khi index.html tải lại
    const regs = (await navigator.serviceWorker?.getRegistrations?.()) || [];
    await Promise.all(regs.map((r) => r.unregister()));
    if (window.caches) await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
  } catch { /* vẫn tải lại */ }
  location.reload();
}

function showBanner() {
  if (banner) return;
  banner = h('div', { class: 'update-bar', role: 'status' },
    h('span', null, '🎉 Có phiên bản mới với tính năng mới!'),
    h('button', { class: 'btn sm', onclick: () => applyUpdate(pending) }, 'Cập nhật ngay'));
  document.body.append(banner);
}

function onNewBuild(build) {
  if (!build || build === current() || build === pending) return;
  pending = build;
  if (inLesson()) {
    showBanner();
    const onNav = () => { if (!inLesson()) { window.removeEventListener('hashchange', onNav); toast('Đang cập nhật phiên bản mới…', 'ok'); setTimeout(() => applyUpdate(pending), 800); } };
    window.addEventListener('hashchange', onNav);
  } else {
    showBanner();
    toast('Có phiên bản mới — đang cập nhật…', 'ok');
    clearTimeout(timer);
    timer = setTimeout(() => !inLesson() && applyUpdate(pending), 2500);
  }
}

export async function checkForUpdate({ silent = true } = {}) {
  try {
    const r = await fetch('/version.json', { cache: 'no-store' });
    const { build } = await r.json();
    if (build && build !== current()) { onNewBuild(build); return { updated: true, build }; }
    if (!silent) toast('Bạn đang dùng phiên bản mới nhất ✅', 'ok');
    return { updated: false, build };
  } catch {
    if (!silent) toast('Không kiểm tra được (đang ngoại tuyến?)', 'err');
    return { updated: false };
  }
}

export function initUpdates() {
  // 1) API báo build khác
  window.addEventListener('newbuild', (e) => onNewBuild(e.detail));
  // 2) kiểm tra định kỳ + khi người dùng quay lại app
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && checkForUpdate());
  window.addEventListener('focus', () => checkForUpdate());
  window.addEventListener('online', () => checkForUpdate());
  setInterval(checkForUpdate, 15 * 60 * 1000);

  // 3) service worker
  if ('serviceWorker' in navigator && !window.__RESETTING__) {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((reg) => {
      reg.update().catch(() => {});
      setInterval(() => reg.update().catch(() => {}), 15 * 60 * 1000);
    }).catch((e) => console.warn('SW lỗi', e));
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data?.type === 'SW_ACTIVATED' && e.data.build && e.data.build !== current()) onNewBuild(e.data.build);
    });
  }
}
