import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { config } from './config.js';
import './db.js';
import { api } from './routes.js';
import { health } from './ollama.js';
import { warmUp } from './lessons.js';
import { db } from './db.js';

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
app.use(
  express.static(pub, {
    extensions: ['html'],
    setHeaders(res, file) {
      // Service worker & manifest luôn kiểm tra lại, để cập nhật PWA nhanh
      if (file.endsWith('sw.js') || file.endsWith('manifest.webmanifest')) res.setHeader('Cache-Control', 'no-cache');
    },
  }),
);
app.get('*', (_req, res) => res.sendFile(path.join(pub, 'index.html')));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
  if (status >= 500 && status !== 503) console.error(err);
  res.status(status).json({ error: err.message || 'Lỗi máy chủ', code: err.code });
});

const server = app.listen(config.port, '0.0.0.0', async () => {
  console.log(`English Learner chạy tại http://localhost:${config.port}  (model: ${config.ollamaModel}, ollama: ${config.ollamaUrl})`);
  const h = await health();
  if (!h.ok) console.warn(`⚠ Chưa kết nối được Ollama: ${h.error}`);
  else if (!h.modelInstalled) console.warn(`⚠ Model "${config.ollamaModel}" chưa có trong Ollama. Có: ${h.models.join(', ')}`);
  // Làm nóng: sinh sẵn bài đầu của các cấp độ người dùng đang dùng nhiều nhất
  const rows = db.prepare('SELECT level, COUNT(*) AS n FROM users GROUP BY level ORDER BY n DESC').all();
  warmUp(rows.length ? rows.map((r) => r.level) : ['kids', 'a1']);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  });
}
