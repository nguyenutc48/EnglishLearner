import { config } from './config.js';
import { HttpError } from './util.js';

/**
 * Hàng đợi gọi Ollama có ưu tiên:
 *   0 = người dùng đang chờ (sinh bài / chấm bài)
 *   1 = bài tiếp theo của người dùng (làm nóng)
 *   2 = nền (sinh trước bài đầu tiên của mọi cấp độ)
 * Việc ưu tiên >0 chỉ chạy khi không còn việc ưu tiên 0 đang chạy, để không làm người học phải chờ.
 */
const queue = [];
const bumped = new Set();
const runningJobs = new Set();
let running = 0;

function pump() {
  while (queue.length && running < config.ollamaConcurrency) {
    queue.sort((a, b) => a.priority - b.priority || a.seq - b.seq);
    const job = queue[0];
    if (job.priority > 0 && running > 0) return; // chỉ chạy việc nền khi rảnh
    queue.shift();
    running++;
    runningJobs.add(job);
    job.ctrl = new AbortController();
    job
      .fn(job.ctrl.signal)
      .then(job.resolve, (err) => {
        if (job.preempted) {
          // bị ngắt để nhường người dùng: xếp lại hàng đợi, chạy lại sau
          job.preempted = false;
          queue.push(job);
        } else job.reject(err);
      })
      .finally(() => {
        running--;
        runningJobs.delete(job);
        pump();
      });
  }
}

/** Khi có việc ưu tiên 0 mà các "làn" đều bận việc nền, ngắt một việc nền để người dùng không phải chờ. */
function preemptIfNeeded() {
  if (running < config.ollamaConcurrency) return;
  if (!queue.some((j) => j.priority === 0)) return;
  const victim = [...runningJobs].find((j) => j.priority > 0 && !j.preempted);
  if (victim) {
    console.log(`[ollama] ngắt việc nền ${victim.tag || ''} để phục vụ người dùng`);
    victim.preempted = true;
    victim.ctrl.abort();
  }
}

let seq = 0;
function enqueue(fn, priority, tag) {
  if (tag && bumped.has(tag)) priority = 0;
  return new Promise((resolve, reject) => {
    queue.push({ fn, priority, tag, seq: seq++, resolve, reject });
    if (priority === 0) preemptIfNeeded();
    pump();
  });
}

/** Nâng ưu tiên cho các job đang chờ của một bài học vì người dùng vừa mở nó. */
export function bump(tag) {
  bumped.add(tag);
  for (const j of runningJobs) if (j.tag === tag) j.priority = 0;
  for (const j of queue) if (j.tag === tag) j.priority = 0;
  preemptIfNeeded();
  pump();
}
export const unbump = (tag) => bumped.delete(tag);

async function rawChat({ system, user, schema, temperature, seed, numPredict }, outer) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), config.ollamaTimeoutMs);
  const signal = outer ? AbortSignal.any([ctrl.signal, outer]) : ctrl.signal;
  try {
    const res = await fetch(`${config.ollamaUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        model: config.ollamaModel,
        stream: false,
        think: false,
        format: schema || 'json',
        keep_alive: '30m',
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        options: {
          temperature,
          seed,
          num_predict: numPredict,
          top_p: 0.9,
          num_ctx: 4096,
        },
      }),
    });
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new HttpError(503, `Ollama lỗi ${res.status}: ${t.slice(0, 200)}`, 'ollama_error');
    }
    const data = await res.json();
    return data?.message?.content || '';
  } catch (e) {
    if (e instanceof HttpError) throw e;
    const msg = e.name === 'AbortError' ? 'Ollama phản hồi quá lâu' : `Không kết nối được Ollama (${config.ollamaUrl})`;
    throw new HttpError(503, msg, 'ollama_unavailable');
  } finally {
    clearTimeout(timer);
  }
}

function parseJson(text) {
  let t = text.trim();
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a >= 0 && b > a) t = t.slice(a, b + 1);
  return JSON.parse(t);
}

/**
 * Gọi LLM và trả về JSON đã được `validate` (hàm validate ném lỗi nếu sai, trả về dữ liệu đã chuẩn hoá).
 * Tự thử lại tối đa `retries` lần (đổi seed) nếu JSON hỏng hoặc không đạt.
 */
export async function chatJSON({
  system,
  user,
  schema,
  validate = (x) => x,
  temperature = 0.7,
  seed = 1,
  numPredict = 1400,
  priority = 0,
  tag,
  retries = 2,
}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const text = await enqueue(
        (signal) => rawChat({ system, user, schema, temperature, seed: seed + attempt * 7919, numPredict }, signal),
        priority,
        tag,
      );
      return validate(parseJson(text));
    } catch (e) {
      lastErr = e;
      if (e instanceof HttpError) throw e; // Ollama không chạy: đừng thử lại vô ích
      console.warn(`[ollama] lần ${attempt + 1} không đạt: ${e.message}`);
      temperature = Math.max(0.2, temperature - 0.15);
    }
  }
  throw new HttpError(502, `AI trả về dữ liệu không hợp lệ: ${lastErr?.message}`, 'ollama_bad_output');
}

export async function health() {
  try {
    const r = await fetch(`${config.ollamaUrl}/api/tags`, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return { ok: false, error: `HTTP ${r.status}` };
    const d = await r.json();
    const names = (d.models || []).map((m) => m.name);
    const has = names.some((n) => n === config.ollamaModel || n.startsWith(`${config.ollamaModel}:`));
    return { ok: true, model: config.ollamaModel, modelInstalled: has, models: names };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

export const queueStats = () => ({ queued: queue.length, running });
