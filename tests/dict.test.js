import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = path.join(os.tmpdir(), `el-test-${process.pid}`);
const { detectDir, kindOf, normalizeQuery } = await import('../server/dict.js');
const { build, renderSw, renderIndex } = await import('../server/build.js');

test('tự nhận hướng dịch Anh→Việt / Việt→Anh', () => {
  assert.equal(detectDir('apple'), 'en2vi');
  assert.equal(detectDir('Xin chào'), 'vi2en');
  assert.equal(detectDir('quả táo'), 'vi2en');
  assert.equal(detectDir('I would like a coffee, please.'), 'en2vi');
});

test('phân biệt tra từ và dịch cả câu', () => {
  assert.equal(kindOf('go'), 'word');
  assert.equal(kindOf('look forward to'), 'word');
  assert.equal(kindOf('I am going to the market tomorrow'), 'text');
  assert.equal(kindOf('Hello, world'), 'text');
});

test('chuẩn hoá & giới hạn truy vấn', () => {
  assert.equal(normalizeQuery('  hello   world '), 'hello world');
  assert.throws(() => normalizeQuery('   '));
  assert.throws(() => normalizeQuery('a'.repeat(301)));
});

test('build id nhúng vào index.html và service worker', () => {
  assert.match(build.id, /^[a-z0-9]{6,}$/);
  const sw = renderSw();
  assert.ok(sw.includes(`const BUILD = '${build.id}'`));
  assert.ok(!sw.includes('__SHELL__') && !sw.includes('__BUILD__'));
  assert.ok(sw.includes('/js/main.js'));
  assert.doesNotThrow(() => new Function(sw)); // cú pháp hợp lệ sau khi thay
  const html = renderIndex();
  assert.ok(html.includes(build.id) && !html.includes('__BUILD__'));
});

test('lọc phiên âm IPA lan man của AI', async () => {
  const { cleanIpa } = await import('../server/dict.js');
  assert.equal(cleanIpa('/goʊ/, /gəʊ/ (tùy theo phương ngữ Anh-Mỹ và Anh-Anh respectively).'), '/goʊ/  ·  /gəʊ/');
  assert.equal(cleanIpa('no ipa here'), '');
  assert.equal(cleanIpa('/æp.əl/'), '/æp.əl/');
});

test('index.html giữ nguyên tên biến window.APP_BUILD (không bị thay nhầm)', () => {
  const html = renderIndex();
  assert.ok(html.includes(`window.APP_BUILD = B;`));
  assert.ok(html.includes(`var B = '${build.id}';`));
  assert.ok(!html.includes(`window.${build.id}`));
});

test('import tương đối trong module JS được gắn ?v=build (chống trộn file cũ/mới)', async () => {
  const { renderJs } = await import('../server/build.js');
  const main = renderJs('js/main.js');
  assert.match(main, new RegExp(`from '\\./ui\\.js\\?v=${build.id}'`));
  assert.match(main, new RegExp(`import\\('\\./views/dict\\.js\\?v=${build.id}'\\)`));
  assert.equal(renderJs('js/../server/db.js'), null);
  assert.ok(renderSw().includes(`/js/speech.js?v=${build.id}`));
});
