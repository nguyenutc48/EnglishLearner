import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Mã phiên bản (build id) = băm toàn bộ file trong /public. Mỗi lần build lại Docker image
 * với code mới, mã này đổi => mọi client biết có bản mới và tự cập nhật (xem public/js/update.js, sw.js).
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const pub = path.join(here, '..', 'public');

function walk(dir, base = '') {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = path.posix.join(base, e.name);
    if (e.isDirectory()) out.push(...walk(path.join(dir, e.name), rel));
    else out.push(rel);
  }
  return out.sort();
}

function compute() {
  const files = walk(pub);
  const h = crypto.createHash('sha1');
  for (const f of files) {
    h.update(f);
    h.update(fs.readFileSync(path.join(pub, f)));
  }
  let version = '0.0.0';
  try { version = JSON.parse(fs.readFileSync(path.join(here, '..', 'package.json'), 'utf8')).version; } catch { /* */ }
  const shell = ['/', ...files.filter((f) => f !== 'sw.js' && f !== 'index.html').map((f) => `/${f}`)];
  return {
    id: process.env.BUILD_ID || h.digest('hex').slice(0, 10),
    version,
    shell,
    startedAt: new Date().toISOString(),
    indexHtml: fs.readFileSync(path.join(pub, 'index.html'), 'utf8'),
    swTemplate: fs.readFileSync(path.join(pub, 'sw.js'), 'utf8'),
  };
}

export const build = compute();

export const renderIndex = () => build.indexHtml.replaceAll('__BUILD__', build.id).replaceAll('__VERSION__', build.version);
export const renderSw = () =>
  build.swTemplate.replaceAll('__BUILD__', build.id).replace('__SHELL__', JSON.stringify(build.shell));
