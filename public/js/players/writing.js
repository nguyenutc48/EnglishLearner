import { h, toast, sfx, add } from '../ui.js';
import { firstMissing, scoreChip, romLine } from './common.js';
import { getLang } from '../lang.js';
import { onEnter } from '../keys.js';

export default async function writing(body, lesson, attempt, H) {
  const c = lesson.content;
  const TL = lesson.lang || 'en';
  const LG = getLang(TL);
  const n = c.sentences.length;
  const mine = []; // câu ngoại ngữ người học đã nộp
  for (let k = 0; k < n; k++) if (attempt.steps[k]?.text) mine[k] = attempt.steps[k].text;
  let frontier = firstMissing(attempt.steps, n); // câu đầu tiên chưa xong
  let i = frontier; // câu đang xem (có thể quay lại các câu đã làm)
  H.setProgress(frontier, n);
  if (i >= n) return H.finish();

  function draw() {
    const s = c.sentences[i];
    let busy = false;
    let submitted = false;
    const review = i < frontier;

    const para = h('div', { class: 'vi-paragraph' }, c.sentences.map((x, k) => h('span', { class: `s ${k === i ? 'cur' : k < i ? 'done' : ''}` }, x.vi, ' ')));
    const input = h('textarea', {
      class: 'input', rows: 3, placeholder: `Viết câu ${LG.name.toLowerCase()} của bạn… (AI sẽ không tự sửa, chỉ gợi ý khi bạn bấm Kiểm tra)`, lang: TL,
      spellcheck: TL === 'en' ? 'true' : 'false', autocorrect: 'off', autocomplete: 'off', autocapitalize: TL === 'en' ? 'sentences' : 'off', 'aria-label': `Bản dịch ${LG.name.toLowerCase()}`,
    });
    if (mine[i]) input.value = mine[i];
    const out = h('div');
    const checkBtn = h('button', { class: 'btn blue' }, '🔍 Kiểm tra');
    const submitBtn = h('button', { class: 'btn' }, 'Nộp câu này');
    const skipBtn = h('button', { class: 'link-btn' }, 'Xem đáp án mẫu (không có điểm)');
    const bottom = h('div', { class: 'bottom-bar' }, checkBtn, submitBtn);

    // Enter = Kiểm tra (gợi ý, không chấm điểm); nút "Nộp câu" vẫn bấm riêng để chấm
    onEnter(input, () => run('check'), 'send');

    const gl = c.glossary?.length
      ? h('div', { class: 'col kb-hide', style: 'gap:6px' }, h('div', { class: 'small muted' }, '📌 Từ gợi ý'),
        h('div', { class: 'glossary' }, c.glossary.map((g) => h('span', { class: 'chip blue', title: g.en }, `${g.vi} = ${g.en}${g.rom ? ` (${g.rom})` : ''}`))))
      : null;

    const mineBox = h('div', { class: 'mine small' });
    function drawMine() {
      const parts = mine.slice(0, i).filter(Boolean);
      mineBox.classList.toggle('hidden', !parts.length);
      mineBox.replaceChildren(h('div', { class: 'muted' }, '✍️ Bản dịch của bạn đến giờ'), h('div', { 'data-tap': TL, lang: TL }, parts.join(TL === 'zh' ? '' : ' ')));
    }
    drawMine();

    function feedbackNodes(r, final) {
      const nodes = [];
      const cls = final ? (r.score >= 0.8 ? 'good' : r.score >= 0.5 ? 'mid' : 'bad') : (r.complete ? 'good' : 'info');
      const head = final
        ? h('div', { class: 'ft row' }, r.score >= 0.8 ? '🎉 Rất tốt!' : r.score >= 0.5 ? '👍 Khá ổn' : '💪 Cần cải thiện', h('span', { class: 'spacer' }), scoreChip(r.score))
        : h('div', { class: 'ft' }, r.complete ? '✅ Câu đã đủ ý' : '📝 Bạn đang đi đúng hướng?');
      const box = h('div', { class: `feedback ${cls}` }, head);
      if (r.feedbackVi) box.append(h('div', { class: 'fb' }, r.feedbackVi));
      if (r.spelling?.length) box.append(h('div', { class: 'err-list' }, h('div', { class: 'small' }, '🔤 Chính tả'),
        r.spelling.map((x) => h('div', { class: 'err-item' }, h('b', { class: 'w' }, x.wrong), ' → ', h('b', { class: 'c' }, x.correct)))));
      if (r.grammarNotes?.length) box.append(h('div', { class: 'err-list' }, h('div', { class: 'small' }, '📐 Ngữ pháp'),
        r.grammarNotes.map((x) => h('div', { class: 'err-item' }, h('b', { class: 'w' }, x.wrong), ' → ', h('b', { class: 'c' }, x.fix), x.why ? h('div', { class: 'small muted' }, x.why) : null))));
      if (!final && r.nextHint) box.append(h('div', { class: 'info-box small' }, '💡 Gợi ý tiếp theo: ', r.nextHint));
      if (r.degraded) box.append(h('div', { class: 'small muted' }, '(AI bận — điểm tạm tính theo độ giống đáp án mẫu)'));
      nodes.push(box);
      if (final) {
        nodes.push(h('div', { class: 'card tight small', style: 'margin-top:10px' }, h('div', { class: 'muted' }, 'Câu mẫu (tham khảo)'),
          h('div', { style: 'font-weight:800', 'data-tap': TL, lang: TL }, r.reference), romLine(r.rom), r.alt ? h('div', { class: 'muted', 'data-tap': TL, lang: TL }, `hoặc: ${r.alt}`) : null));
      }
      return nodes;
    }

    function next() {
      i++;
      if (i >= n) H.finish(); else { body.replaceChildren(); draw(); }
    }
    function back() { i--; body.replaceChildren(); draw(); }
    function markDone() { frontier = Math.max(frontier, i + 1); H.setProgress(frontier, n); }
    const nextLabel = () => (i + 1 >= n ? 'Hoàn thành' : 'Câu tiếp theo →');
    const editAgain = () => { submitted = true; out.replaceChildren(); input.disabled = false; input.focus(); bottom.replaceChildren(checkBtn, submitBtn); submitBtn.textContent = 'Nộp lại (−5%)'; };

    async function run(mode) {
      const text = input.value.trim();
      if (text.length < 2) { toast(`Hãy viết câu ${LG.name.toLowerCase()} trước nhé`, 'err'); input.focus(); return; }
      if (busy) return;
      busy = true; checkBtn.disabled = submitBtn.disabled = true;
      const orig = (mode === 'check' ? checkBtn : submitBtn).textContent;
      (mode === 'check' ? checkBtn : submitBtn).textContent = '⏳ AI đang đọc…';
      try {
        const r = await H.step(i, { text, mode });
        out.replaceChildren(...feedbackNodes(r, mode === 'submit'));
        if (mode === 'submit') {
          submitted = true;
          mine[i] = text;
          markDone();
          r.score >= 0.5 ? sfx.ok() : sfx.bad();
          skipBtn.classList.add('hidden');
          bottom.replaceChildren(
            h('button', { class: 'btn ghost', onclick: () => { submitted = false; out.replaceChildren(); input.focus(); bottom.replaceChildren(checkBtn, submitBtn); submitBtn.textContent = 'Nộp lại (−5%)'; skipBtn.classList.remove('hidden'); } }, '✏️ Sửa & nộp lại'),
            h('button', { class: 'btn', onclick: next }, nextLabel()));
        }
      } catch (e) { toast(e.message, 'err'); } finally {
        busy = false; checkBtn.disabled = submitBtn.disabled = false;
        (mode === 'check' ? checkBtn : submitBtn).textContent = mode === 'check' ? '🔍 Kiểm tra' : (submitted ? 'Nộp lại (−5%)' : orig);
      }
    }
    checkBtn.onclick = () => run('check');
    submitBtn.onclick = () => run('submit');
    let sampleShown = false;
    input.addEventListener('input', () => {
      if (!sampleShown) return;
      sampleShown = false;
      out.replaceChildren();
      skipBtn.classList.remove('hidden');
    });
    skipBtn.onclick = async () => {
      try {
        const r = await H.step(i, { reveal: true });
        out.replaceChildren(h('div', { class: 'feedback info' }, h('div', { class: 'ft' }, '📖 Câu mẫu'), h('div', { style: 'font-weight:800', 'data-tap': TL, lang: TL }, r.reference), romLine(r.rom), r.alt ? h('div', { class: 'muted', 'data-tap': TL, lang: TL }, `hoặc: ${r.alt}`) : null));
        markDone();
        sampleShown = true;
        skipBtn.classList.add('hidden');
        out.append(h('div', { class: 'small muted', style: 'margin-top:6px' }, '✏️ Bắt đầu gõ để thử viết lại — câu mẫu sẽ được ẩn đi (điểm câu này tối đa 20%).'));
        bottom.replaceChildren(checkBtn, submitBtn, h('button', { class: 'btn ghost', onclick: next }, nextLabel()));
      } catch (e) { toast(e.message, 'err'); }
    };

    add(body,
      h('div', { class: 'row' }, h('div', { class: 'sentence-no' }, `Câu ${i + 1} / ${n} · ${c.emoji} ${c.titleVi}`), h('span', { class: 'spacer' }),
        i > 0 ? h('button', { class: 'btn sm ghost', onclick: back, 'aria-label': 'Quay lại câu trước' }, '‹ Câu trước') : null),
      h('div', { class: 'card', style: 'margin:8px 0 12px' }, para),
      gl,
      h('h3', { style: 'margin:12px 0 6px' }, `Dịch sang ${LG.name.toLowerCase()}: `, h('span', { style: 'color:var(--orange-d)' }, `“${s.vi}”`)),
      input,
      h('div', { class: 'small muted', style: 'margin:4px 0 10px' }, '🔍 Kiểm tra: chỉ ra lỗi chính tả & hướng đi, không tự sửa câu của bạn. Nộp câu: tính điểm và hiện câu mẫu.'),
      h('div', { class: 'center', style: 'margin-top:6px' }, skipBtn), out, h('div', { style: 'height:10px' }), mineBox, bottom);
    if (review) {
      // câu đã làm: xem lại bản của mình, có thể sửa & nộp lại hoặc đi tiếp
      submitted = true;
      input.disabled = true;
      skipBtn.classList.add('hidden');
      bottom.replaceChildren(h('button', { class: 'btn ghost', onclick: editAgain }, '✏️ Sửa & nộp lại'), h('button', { class: 'btn', onclick: next }, nextLabel()));
    } else input.focus();
  }
  draw();
}
