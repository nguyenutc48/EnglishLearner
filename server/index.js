import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { config } from './config.js';
import './db.js';
import { api } from './routes.js';
import { health } from './ollama.js';
import { warmUp } from './lessons.js';
import { db } from './db.js';
import { build, renderIndex, renderSw, renderJs } from './build.js';
import { APP_NAME } from './brand.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  // Micro cho phép trên chính origin; PWA cần quyền microphone để ghi âm / nhận dạng giọng nói
  res.setHeader('Permissions-Policy', 'microphone=(self), camera=()');
  next();
});

app.use('/api', api, (req, res) => res.status(404).json({ error: 'Không tìm thấy API' }));

const pub = path.join(__dirname, '..', 'public');
const NO_STORE = 'no-store, max-age=0';

// Service worker được sinh động: nhúng mã build + danh sách file cần cache => đổi code là SW đổi byte => trình duyệt tự cập nhật
app.get('/sw.js', (_req, res) => {
  res.type('application/javascript').setHeader('Cache-Control', NO_STORE).setHeader('Service-Worker-Allowed', '/').send(renderSw());
});
// Client hỏi định kỳ để biết server đã nâng cấp chưa
app.get('/version.json', (_req, res) => {
  res.setHeader('Cache-Control', NO_STORE).json({ build: build.id, version: build.version });
});
const sendIndex = (_req, res) => res.type('html').setHeader('Cache-Control', NO_STORE).send(renderIndex());
app.get(['/', '/index.html'], sendIndex);
app.get(/^\/(js\/.+\.js)$/, (req, res, next) => {
  const src = renderJs(req.params[0]);
  if (src == null) return next();
  res.type('application/javascript').setHeader('Cache-Control', NO_STORE);
  res.send(src);
});

app.use(
  express.static(pub, {
    index: false,
    setHeaders(res, file) {
      // Code/giao diện luôn được kiểm tra lại với server (ETag, rất nhẹ) để không bao giờ kẹt phiên bản cũ
      if (/\.(js|css|html|webmanifest|json)$/.test(file)) res.setHeader('Cache-Control', 'no-cache');
      else res.setHeader('Cache-Control', 'public, max-age=86400');
    },
  }),
);
app.get('*', sendIndex);

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
  if (status >= 500 && status !== 503) console.error(err);
  res.status(status).json({ error: err.message || 'Lỗi máy chủ', code: err.code });
});

const server = app.listen(config.port, '0.0.0.0', async () => {
  console.log(`${APP_NAME} v${build.version} (build ${build.id}) chạy tại http://localhost:${config.port}  (model: ${config.ollamaModel}, ollama: ${config.ollamaUrl})`);
  const h = await health();
  if (!h.ok) console.warn(`⚠ Chưa kết nối được Ollama: ${h.error}`);
  else if (!h.modelInstalled) console.warn(`⚠ Model "${config.ollamaModel}" chưa có trong Ollama. Có: ${h.models.join(', ')}`);
  // Làm nóng: sinh sẵn bài đầu của các cấp độ người dùng đang dùng nhiều nhất
  const rows = db.prepare('SELECT lang, level, COUNT(*) AS n FROM users GROUP BY lang, level ORDER BY n DESC').all();
  warmUp(rows.length ? rows.map((r) => [r.lang, r.level]) : [['en', 'kids'], ['en', 'a1']]);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  });
}
