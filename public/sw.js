/*
 * Service worker — file này là MẪU: server thay mã build và danh sách file cần cache khi phục vụ /sw.js.
 * Mỗi lần server được build lại với code mới, mã build đổi => sw.js đổi byte => trình duyệt cài SW mới,
 * xoá cache cũ và client tự nạp phiên bản mới (xem js/update.js).
 *
 * Chiến lược: code/giao diện = NETWORK-FIRST (luôn lấy bản mới nhất khi có mạng, cache chỉ để dùng offline),
 * icon/ảnh = cache-first. API không bao giờ được cache (trừ giáo trình để mở app khi offline).
 */
const BUILD = '__BUILD__';
const CACHE = `el-${BUILD}`;
const SHELL = __SHELL__;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      // cache: 'reload' bỏ qua cache HTTP để chắc chắn lấy file mới nhất từ server
      .then((c) => Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((clients) => clients.forEach((c) => c.postMessage({ type: 'SW_ACTIVATED', build: BUILD }))),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

const isCode = (url) => /\.(js|css|html|webmanifest|json)$/.test(url.pathname) || url.pathname === '/';

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (url.pathname.startsWith('/api/')) {
    if (url.pathname === '/api/curriculum') {
      e.respondWith(
        fetch(req).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return r; }).catch(() => caches.match(req)),
      );
    }
    return;
  }
  if (url.pathname === '/sw.js' || url.pathname === '/version.json') return;

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('/')));
    return;
  }

  if (isCode(url)) {
    e.respondWith(
      fetch(req)
        .then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return r; })
        .catch(() => caches.match(req)),
    );
    return;
  }

  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return r;
    })),
  );
});
