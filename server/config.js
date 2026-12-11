import path from 'node:path';

const num = (v, d) => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : d);

export const config = {
  port: num(process.env.PORT, 3000),
  dataDir: process.env.DATA_DIR || path.resolve('data'),
  ollamaUrl: (process.env.OLLAMA_URL || 'http://localhost:11434').replace(/\/$/, ''),
  ollamaModel: process.env.OLLAMA_MODEL || 'qwen3:14b',
  ollamaConcurrency: Math.max(1, num(process.env.OLLAMA_CONCURRENCY, 1)),
  ollamaTimeoutMs: num(process.env.OLLAMA_TIMEOUT_MS, 300000),
  tz: process.env.APP_TZ || 'Asia/Ho_Chi_Minh',
  prefetch: (process.env.PREFETCH || 'true') !== 'false',
  dailyXpCap: num(process.env.DAILY_XP_CAP, 1500),
  allowRegister: (process.env.ALLOW_REGISTER || 'true') !== 'false',
};
