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

/* ---------------- Đa ngôn ngữ: en / ko / zh ---------------- */
const { tokenize, countUnits, badChars } = await import('../server/languages.js');
const { dictationDiff, readingCoverage, tokenF1 } = await import('../server/scoring.js');
const { lessonMeta } = await import('../server/curriculum.js');
const { parseDir } = await import('../server/dict.js');
const { buildPrompt, validators, schemaFor } = await import('../server/lessons.js');

test('tách từ theo ngôn ngữ', () => {
  assert.deepEqual(tokenize("Don't stop!", 'en'), ["don't", 'stop']);
  assert.deepEqual(tokenize('저는 학교에 가요.', 'ko'), ['저는', '학교에', '가요']);
  assert.deepEqual(tokenize('我喜欢学习中文。', 'zh'), ['我', '喜', '欢', '学', '习', '中', '文']);
  assert.deepEqual(tokenize('我爱ABC！', 'zh'), ['我', '爱', 'abc']); // dấu toàn chiều rộng bị bỏ
  assert.equal(countUnits('我喜欢学习中文。', 'zh'), 7);
  assert.equal(countUnits('저는 학교에 가요.', 'ko'), 3);
});

test('chép chính tả tiếng Trung / Hàn chấm theo chữ / cụm từ', () => {
  const zh = dictationDiff('我喜欢学习中文。', '我喜欢学习中文', 'zh');
  assert.equal(zh.accuracy, 1);
  const bad = dictationDiff('我喜欢学习中文。', '我喜欢学习中国', 'zh');
  assert.ok(bad.accuracy > 0.8 && bad.accuracy < 1);
  assert.equal(bad.tokens.filter((t) => t.t === 'wrong').length, 1); // không có "typo" 0.5 với chữ Hán
  const ko = dictationDiff('저는 학교에 가요.', '저는 학교에 가요', 'ko');
  assert.equal(ko.accuracy, 1);
  const ko2 = dictationDiff('저는 학교에 가요.', '저는 학교에 갑니다', 'ko');
  assert.ok(ko2.accuracy < 1);
  assert.equal(dictationDiff('Hello there', 'hello  there!', 'en').accuracy, 1);
});

test('độ phủ khi đọc to với tiếng Trung', () => {
  const r = readingCoverage('我喜欢猫。它很可爱。', '我喜欢猫它很可爱', 'zh');
  assert.equal(r.coverage, 1);
  const half = readingCoverage('我喜欢猫。它很可爱。', '我喜欢猫', 'zh');
  assert.ok(half.coverage > 0.4 && half.coverage < 0.6);
  assert.ok(tokenF1('我喜欢猫', '我喜欢狗', 'zh') > 0.5);
});

test('độ dài bài học quy đổi theo ngôn ngữ, tiếng Anh không đổi', () => {
  const en = lessonMeta('listening', 'a1', 5);
  const enExplicit = lessonMeta('listening', 'a1', 5, 'en');
  assert.deepEqual(en, enExplicit);
  const zh = lessonMeta('listening', 'a1', 5, 'zh');
  const ko = lessonMeta('listening', 'a1', 5, 'ko');
  assert.ok(zh.wmax > en.wmax);   // chữ Hán nhiều hơn số từ
  assert.ok(ko.wmax <= en.wmax);  // cụm từ tiếng Hàn ít hơn
  assert.ok(zh.wpm > en.wpm);
  assert.equal(zh.sentences, en.sentences);
  assert.equal(zh.maxXp, en.maxXp); // cùng độ khó => cùng XP ở mọi ngôn ngữ
  assert.equal(lessonMeta('listening', 'a1', 5, 'zh').topic, zh.topic); // xác định
});

test('hướng dịch từ điển', () => {
  assert.deepEqual(parseDir('ko2vi'), { dir: 'ko2vi', lang: 'ko', toVi: true });
  assert.deepEqual(parseDir('vi2zh'), { dir: 'vi2zh', lang: 'zh', toVi: false });
  assert.equal(parseDir('zh2en'), null);
  assert.equal(detectDir('학교'), 'ko2vi');
  assert.equal(detectDir('学校'), 'zh2vi');
  assert.equal(detectDir('trường học', 'ko'), 'vi2ko');
  assert.equal(detectDir('trường học'), 'vi2en');
  assert.equal(detectDir('school', 'zh'), 'en2vi');
  assert.equal(kindOf('学校'), 'word');
  assert.equal(kindOf('我今天去学校学习汉语。'), 'text');
  assert.equal(kindOf('학교'), 'word');
});

test('prompt & schema bài học cho từng ngôn ngữ', () => {
  for (const lang of ['en', 'ko', 'zh']) {
    for (const skill of ['listening', 'writing', 'speaking', 'reading']) {
      const m = lessonMeta(skill, 'a2', 3, lang);
      const p = buildPrompt(m);
      assert.ok(p.length > 300, `${lang}/${skill}`);
      const sch = schemaFor(skill, lang);
      assert.equal(sch.type, 'object');
      if (lang === 'en') assert.ok(!p.includes('"rom"') && !JSON.stringify(sch).includes('"rom"'));
      else assert.ok(p.includes('romanization') && /rom/i.test(JSON.stringify(sch)));
    }
  }
  assert.ok(buildPrompt(lessonMeta('listening', 'a1', 1, 'zh')).includes('pinyin'));
  assert.ok(buildPrompt(lessonMeta('listening', 'a1', 1, 'ko')).includes('romaja'));
  assert.ok(buildPrompt(lessonMeta('listening', 'a1', 1, 'ko')).includes('TOPIK 1'));
});

test('kiểm tra hợp lệ nội dung bài tiếng Hàn / Trung', () => {
  const mz = lessonMeta('listening', 'a1', 1, 'zh');
  const vz = validators(mz).listening;
  const good = { title: '我的家', titleVi: 'Nhà tôi', emoji: '🏠', sentences: Array.from({ length: mz.sentences }, (_, k) => ({ en: `我家有${['爸爸', '妈妈', '哥哥', '姐姐', '弟弟', '妹妹', '爷爷', '奶奶'][k % 8]}。`, rom: 'wǒ jiā yǒu', vi: 'Nhà tôi có người thân.' })) };
  const out = vz(good);
  assert.equal(out.sentences[0].rom, 'wǒ jiā yǒu');
  assert.throws(() => vz({ ...good, sentences: good.sentences.map((s) => ({ ...s, en: 'I have a home.' })) })); // chữ Latin bị loại
  assert.equal(badChars('我有3本书', 'zh'), true);
  assert.equal(badChars('학교에 가요', 'ko'), false);
  const mk = lessonMeta('reading', 'a1', 1, 'ko');
  const rk = validators(mk).reading({
    title: '내 고양이', titleVi: 'Mèo của tôi', emoji: '🐱',
    sentences: ['저는 고양이가 있어요.', '고양이는 아주 귀여워요.', '매일 같이 놀아요.'], rom: ['jeoneun goyangiga isseoyo', 'goyangineun aju gwiyeowoyo', 'maeil gachi norayo'],
    vocab: [{ word: '고양이', rom: 'goyangi', vi: 'con mèo' }],
    questions: [{ q: '무엇이 있어요?', qVi: 'Có gì?', options: ['고양이', '강아지', '새', '물고기'], answer: 0 }, { q: '고양이는 어때요?', options: ['귀여워요', '커요', '무서워요', '느려요'], answer: 0 }],
  });
  assert.equal(rk.rom.length, rk.sentences.length);
  assert.equal(rk.vocab[0].rom, 'goyangi');
});
