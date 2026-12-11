/* Service worker: cache app shell để mở nhanh & dùng được khi mất mạng (phần học cần máy chủ + AI). */
const VERSION = 'el-v1.0.0';
const SHELL = [
  '/', '/css/app.css', '/manifest.webmanifest', '/icons/icon.svg', '/icons/icon-192.png',
  '/js/main.js', '/js/api.js', '/js/ui.js', '/js/speech.js',
  '/js/views/auth.js', '/js/views/home.js', '/js/views/path.js', '/js/views/lesson.js', '/js/views/board.js', '/js/views/profile.js', '/js/views/go.js',
  '/js/players/common.js', '/js/players/listening.js', '/js/players/writing.js', '/js/players/speaking.js', '/js/players/reading.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // API: luôn lấy từ mạng (dữ liệu người dùng không được cache); chỉ giáo trình được dùng dự phòng khi offline
  if (url.pathname.startsWith('/api/')) {
    if (url.pathname === '/api/curriculum') {
      e.respondWith(fetch(req).then((r) => { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); return r; }).catch(() => caches.match(req)));
    }
    return;
  }

  // Điều hướng: ưu tiên mạng, rơi về shell đã cache
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('/')));
    return;
  }

  // Tài nguyên tĩnh: stale-while-revalidate
  e.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req).then((r) => {
        if (r.ok) { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
        return r;
      }).catch(() => hit);
      return hit || net;
    }),
  );
});
