import { h, toast, sfx, pct, fill } from '../ui.js';
import { speak, stopSpeak, startRecognition, startRecording, sttSupported, recorderSupported } from '../speech.js';
import { firstMissing, isDone, scoreChip } from './common.js';

const norm = (w) => w.toLowerCase().replace(/[’‘`]/g, "'").replace(/[^a-z0-9']/g, '').replace(/^'+|'+$/g, '');
const near = (a, b) => a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a)));

export default async function reading(body, lesson, attempt, H) {
  const c = lesson.content;
  const nQ = c.questions.length;
  const total = 1 + nQ;
  const kids = lesson.level === 'kids';
  const words = c.sentences.join(' ').split(/\s+/).filter(Boolean);
  const wpm = lesson.meta.wpm;
  let mic = null; let recog = null; let raf = 0; let url = null;
  H.ctx.onLeave(() => { cancelAnimationFrame(raf); recog?.abort(); mic?.cancel(); stopSpeak(); if (url) URL.revokeObjectURL(url); });

  const readDone = isDone(attempt.steps[0]);
  H.setProgress(readDone ? 1 : 0, total);

  /* ---------- 1. Xem trước ---------- */
  function preview() {
    fill(body, );
    const vocab = new Map(c.vocab.map((v) => [norm(v.word), v.vi]));
    const passage = h('div', { class: 'passage', 'data-tap': 'en' }, words.map((w, k) => {
      const vi = vocab.get(norm(w));
      return h('span', { class: `w ${vi ? 'v' : ''}`, title: vi || '' }, w, ' ');
    }));
    body.append(
      h('div', { class: 'card tight row' }, h('span', { style: 'font-size:2rem' }, c.emoji), h('div', null, h('b', null, c.title), h('div', { class: 'small muted' }, c.titleVi))),
      h('h2', { style: 'margin:14px 0 8px' }, kids ? '📖 Cùng đọc nào!' : '📖 Đọc to đoạn văn'),
      h('div', { class: 'card' }, passage),
      c.vocab.length ? h('div', { class: 'row wrap', style: 'margin-top:10px' }, c.vocab.map((v) => h('span', { class: 'chip blue' }, `${v.word} = ${v.vi}`))) : null,
      h('div', { class: 'info-box small', style: 'margin-top:12px' }, `Đoạn văn sẽ trôi lên với tốc độ ~${wpm} từ/phút. Hãy đọc to theo — ứng dụng ghi âm để bạn nghe lại và chấm độ chính xác bằng nhận dạng giọng nói.`),
      h('div', { class: 'bottom-bar' },
        h('button', { class: 'btn ghost', onclick: () => speak(c.sentences.join(' '), { rate: kids ? 0.8 : 0.95 }) }, '🔊 Nghe mẫu'),
        h('button', { class: 'btn', onclick: start }, readDone ? '🎤 Đọc lại' : '🎤 Bắt đầu đọc')));
  }

  /* ---------- 2. Đọc (teleprompter) ---------- */
  async function start() {
    stopSpeak();
    let hasMic = false;
    if (recorderSupported) {
      try { mic = await startRecording(); hasMic = true; } catch { toast('Không dùng được micro (cần cho phép + localhost/HTTPS). Chế độ tự đánh giá.', 'err'); }
    } else toast('Trình duyệt không ghi âm được — chế độ tự đánh giá', 'err');

    const hit = new Array(words.length).fill(false);
    const spans = words.map((w) => h('span', { class: 'w' }, w, ' '));
    const inner = h('div', { class: 'prompter-inner' }, spans);
    const prompter = h('div', { class: 'prompter' }, inner, h('div', { class: 'readline' }));
    const cd = h('div', { class: 'countdown' }, '3');
    const wrap = h('div', { class: 'prompter-wrap' }, prompter, cd);
    const status = h('div', { class: 'interim center' }, hasMic ? '🎙 Đang ghi âm…' : 'Đọc to theo đoạn văn');
    let speed = kids ? 0.9 : 1;
    let paused = false;
    let pos = 0;
    let finished = false;

    const pauseBtn = h('button', { class: 'btn ghost', onclick: () => { paused = !paused; pauseBtn.textContent = paused ? '▶ Tiếp' : '⏸ Tạm dừng'; } }, '⏸ Tạm dừng');
    const doneBtn = h('button', { class: 'btn', onclick: () => finish() }, '✓ Xong');
    const speedSel = h('input', { type: 'range', min: 0.6, max: 1.5, step: 0.1, value: speed, oninput: (e) => { speed = Number(e.target.value); sl.textContent = `×${speed.toFixed(1)}`; } });
    const sl = h('span', { class: 'small' }, `×${speed.toFixed(1)}`);
    fill(body, 
      h('div', { class: 'row' }, h('b', null, c.title), h('span', { class: 'spacer' }), h('span', { class: 'chip' }, `${words.length} từ`)),
      wrap, status,
      h('div', { class: 'speed' }, h('span', { class: 'small' }, '🐢'), speedSel, h('span', { class: 'small' }, '🐇'), sl),
      h('div', { class: 'bottom-bar' }, pauseBtn, doneBtn));

    for (let k = 3; k >= 1; k--) { cd.textContent = k; sfx.tick(); await new Promise((r) => setTimeout(r, 900)); if (!inner.isConnected) return; }
    cd.remove();

    if (hasMic && sttSupported) {
      let cursor = 0;
      const update = (text) => {
        // So khớp tuần tự, cho phép bỏ sót vài từ
        const heard = text.split(/\s+/).map(norm).filter(Boolean);
        hit.fill(false); cursor = 0;
        for (const hw of heard) {
          for (let look = 0; look < 6 && cursor + look < words.length; look++) {
            if (near(norm(words[cursor + look]), hw)) { hit[cursor + look] = true; cursor += look + 1; break; }
          }
        }
        spans.forEach((s, k) => s.classList.toggle('hit', hit[k]));
      };
      recog = startRecognition({
        continuous: true,
        onInterim: (x, fin) => update(`${fin} ${x}`),
        onFinal: (fin) => update(fin),
        onError: (er) => { status.textContent = er === 'network' ? '⚠ Nhận dạng giọng nói cần Internet (dịch vụ của trình duyệt)' : `⚠ Nhận dạng: ${er}`; },
      });
    }

    // Cuộn trôi: tổng quãng đường theo số từ và tốc độ
    const durationBase = Math.max(8, (words.length / wpm) * 60);
    let last = performance.now();
    const travel = () => Math.max(0, inner.scrollHeight - prompter.clientHeight * 0.95);
    let idleAtEnd = 0;
    const tick = (now) => {
      const dt = (now - last) / 1000; last = now;
      if (!paused && !finished) {
        pos += (travel() / (durationBase / speed)) * dt;
        if (pos >= travel()) { pos = travel(); idleAtEnd += dt; if (idleAtEnd > 2.5) return finish(); }
        inner.style.transform = `translateY(${-pos}px)`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    async function finish() {
      if (finished) return; finished = true;
      cancelAnimationFrame(raf);
      doneBtn.disabled = pauseBtn.disabled = true;
      body.append(h('div', { class: 'center muted' }, '⏳ Đang xử lý bản ghi…'));
      const transcript = recog ? await recog.stop() : '';
      recog = null;
      const blob = mic ? await mic.stop() : null;
      mic = null;
      review(blob, transcript, hasMic);
    }
  }

  /* ---------- 3. Xem lại & chấm ---------- */
  async function review(blob, transcript, hadMic) {
    fill(body, h('div', { class: 'loading-lesson' }, h('div', { class: 'spinner' }), h('div', { class: 'muted' }, 'Đang chấm…')));
    if (url) URL.revokeObjectURL(url);
    url = blob && blob.size > 1000 ? URL.createObjectURL(blob) : null;
    const audio = url ? h('div', { class: 'card tight' }, h('div', { class: 'small muted' }, '🎧 Nghe lại giọng đọc của bạn'), h('audio', { controls: true, src: url })) : null;

    async function show(r) {
      sfx.ok();
      const passage = h('div', { class: 'passage', 'data-tap': 'en' }, words.map((w, k) => h('span', { class: `w ${r.matched?.length ? (r.matched[k] ? 'hit' : 'miss') : ''}` }, w, ' ')));
      H.setProgress(1, total);
      fill(body, 
        h('div', { class: 'feedback ' + (r.score >= 0.8 ? 'good' : r.score >= 0.5 ? 'mid' : 'bad') },
          h('div', { class: 'ft row' }, r.self ? '📝 Tự đánh giá' : r.score >= 0.8 ? '🎤 Đọc rất rõ!' : r.score >= 0.5 ? '👍 Khá tốt' : '💪 Cần luyện thêm', h('span', { class: 'spacer' }), scoreChip(r.score)),
          h('div', { class: 'fb' }, r.self ? 'Không có nhận dạng giọng nói nên điểm tự đánh giá tối đa 60%.' : `Máy nghe được ${pct(r.coverage)} số từ của đoạn văn. Từ màu đỏ là chỗ chưa nghe rõ.`)),
        h('div', { class: 'card', style: 'margin:12px 0' }, passage),
        audio,
        h('div', { class: 'bottom-bar' },
          h('button', { class: 'btn ghost', onclick: start }, '🔁 Đọc lại (−5%)'),
          h('button', { class: 'btn', onclick: () => (nQ ? quiz(0) : H.finish()) }, nQ ? 'Câu hỏi đọc hiểu →' : 'Hoàn thành')));
    }
    async function selfEval() {
      fill(body, 
        audio, h('div', { class: 'feedback info' }, h('div', { class: 'ft' }, hadMic ? 'Chưa nhận dạng được giọng nói' : 'Tự đánh giá'),
          h('div', { class: 'fb' }, 'Hãy nghe lại (nếu có) và tự chấm phần đọc của bạn nhé.')),
        h('div', { class: 'bottom-bar' },
          h('button', { class: 'btn ghost', onclick: async () => show(await H.step(0, { self: 'again' })) }, 'Cần luyện thêm'),
          h('button', { class: 'btn', onclick: async () => show(await H.step(0, { self: 'ok' })) }, 'Mình đọc ổn ✓')),
        h('button', { class: 'link-btn', onclick: start }, '🔁 Đọc lại'));
    }
    try {
      if (transcript && transcript.split(/\s+/).length >= 2) show(await H.step(0, { transcript }));
      else selfEval();
    } catch (e) { toast(e.message, 'err'); selfEval(); }
  }

  /* ---------- 4. Đọc hiểu ---------- */
  function quiz(k) {
    if (k >= nQ) return H.finish();
    const q = c.questions[k];
    let answered = false;
    const opts = h('div', { class: 'opts' });
    const fb = h('div');
    q.options.forEach((o, idx) => {
      const b = h('button', { class: 'opt' }, o);
      b.onclick = async () => {
        if (answered) return; answered = true;
        try {
          const r = await H.step(k + 1, { choice: idx });
          opts.querySelectorAll('button').forEach((x, j) => { x.disabled = true; if (j === r.answer) x.classList.add('right'); });
          if (!r.correct) b.classList.add('wrong');
          r.correct ? sfx.ok() : sfx.bad();
          H.setProgress(2 + k, total);
          fb.replaceChildren(h('div', { class: `feedback ${r.correct ? 'good' : 'bad'}` }, h('div', { class: 'ft' }, r.correct ? '✅ Chính xác!' : `❌ Đáp án đúng: ${q.options[r.answer]}`)),
            h('div', { class: 'bottom-bar' }, h('button', { class: 'btn', onclick: () => quiz(k + 1) }, k + 1 >= nQ ? 'Hoàn thành' : 'Câu tiếp →')));
        } catch (e) { answered = false; toast(e.message, 'err'); }
      };
      opts.append(b);
    });
    fill(body, 
      h('div', { class: 'sentence-no' }, `Đọc hiểu ${k + 1} / ${nQ}`),
      h('div', { class: 'card', style: 'margin:8px 0 12px', 'data-tap': 'en' }, c.sentences.join(' ')),
      h('h2', { style: 'margin-bottom:4px', 'data-tap': 'en' }, q.q), q.qVi ? h('div', { class: 'vi-text', style: 'margin-bottom:10px' }, q.qVi) : null, opts, fb);
  }

  // Tiếp tục bài làm dở
  const firstQ = firstMissing(attempt.steps, total);
  if (readDone && firstQ < total && firstQ >= 1) quiz(firstQ - 1);
  else if (readDone && firstQ >= total) H.finish();
  else preview();
}
