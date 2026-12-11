import { h, toast, sfx, add, prefs } from '../ui.js';
import { speak, speakRepeat, stopSpeak, ttsSupported } from '../speech.js';
import { audioSettings } from '../settings.js';
import { firstMissing, maskHint, romLine } from './common.js';
import { getLang } from '../lang.js';
import { onEnter } from '../keys.js';

export default async function listening(body, lesson, attempt, H) {
  const { sentences, title, titleVi, emoji } = lesson.content;
  const n = sentences.length;
  const kids = lesson.level === 'kids';
  const TL = lesson.lang || 'en'; // ngôn ngữ đang học
  const LG = getLang(TL);
  const baseRate = kids ? 0.85 : 1;
  // frontier = câu đầu tiên CHƯA xong; i = câu đang xem (có thể quay lại xem các câu đã làm)
  let frontier = firstMissing(attempt.steps, n);
  let i = frontier;
  const mine = {};
  for (let k = 0; k < n; k++) if (attempt.steps[k]?.answer) mine[k] = attempt.steps[k].answer;
  H.setProgress(frontier, n);
  if (i >= n) return H.finish();

  function draw() {
    const s = sentences[i];
    const review = i < frontier; // câu đã làm xong: chỉ xem lại
    let hints = 0;
    let busy = false;
    let finished = false;

    const input = h('textarea', {
      class: 'input', rows: kids ? 2 : 3, placeholder: 'Gõ lại câu bạn nghe được…', autocomplete: 'off', autocapitalize: 'off', lang: TL,
      autocorrect: 'off', spellcheck: 'false', 'aria-label': 'Câu bạn nghe được', style: kids ? 'font-size:1.3rem' : '',
    });
    // Phát lặp lại liên tiếp theo cài đặt (số lần + khoảng nghỉ); bấm lần nữa để dừng
    const roundInfo = h('div', { class: 'small muted kb-hide' });
    const playBtn = h('button', { class: 'icon-btn big', 'aria-label': 'Nghe câu' }, '🔊');
    const slowBtn = h('button', { class: 'icon-btn slow', 'aria-label': 'Nghe chậm', title: 'Nghe chậm' }, '🐢');
    const idleText = () => (prefs.repeat === 1 ? 'Nghe bao nhiêu lần tuỳ thích — không bị trừ điểm' : `Mỗi lần bấm sẽ phát ${prefs.repeat === 0 ? 'lặp mãi' : `${prefs.repeat} lần liên tiếp`}, nghỉ ${prefs.gap}s`);
    roundInfo.textContent = idleText();
    let player = null;
    const stopPlay = () => { player?.stop(); player = null; playBtn.textContent = '🔊'; slowBtn.textContent = '🐢'; roundInfo.textContent = idleText(); };
    H.ctx.onLeave(stopPlay);
    const play = (rate, btn) => {
      if (!ttsSupported) return toast('Trình duyệt không hỗ trợ đọc giọng nói', 'err');
      const wasThis = player && player.btn === btn;
      stopPlay();
      if (wasThis) return;
      btn.textContent = '⏹';
      const p = speakRepeat(s.en, {
        rate, lang: TL,
        onRound: (k, total) => { roundInfo.textContent = total === 0 ? `🔁 Lần ${k} (bấm ⏹ để dừng)` : `🔁 Lần ${k}/${total}`; },
      });
      p.btn = btn;
      player = p;
      p.done.then(() => { if (player === p) stopPlay(); });
      input.focus();
    };
    playBtn.onclick = () => play(baseRate, playBtn);
    slowBtn.onclick = () => play(0.55, slowBtn);
    const settingsBox = h('details', { class: 'card tight kb-hide', style: 'margin-top:10px' },
      h('summary', { class: 'small', style: 'cursor:pointer;font-weight:800' }, '⚙ Cài đặt phát: lặp lại, giọng nam/nữ, tốc độ'),
      h('div', { style: 'margin-top:10px' }, audioSettings({ lang: TL, onChange: () => { if (!player) roundInfo.textContent = idleText(); } })));
    const feedback = h('div');
    const hintBox = h('div', { class: 'hint-mask hidden' });
    const checkBtn = h('button', { class: 'btn block lg' }, 'Kiểm tra');
    const hintBtn = h('button', { class: 'btn ghost', title: 'Gợi ý (trừ 10% điểm câu này)' }, '💡 Gợi ý');
    const revealBtn = h('button', { class: 'btn ghost hidden' }, 'Xem đáp án');
    const bottom = h('div', { class: 'bottom-bar' }, checkBtn);
    const sub = h('div', { class: 'row wrap' }, hintBtn, revealBtn);

    hintBtn.onclick = () => {
      if (hints >= 3) return;
      hints++;
      hintBox.textContent = maskHint(s.en, hints, TL, s.rom);
      hintBox.classList.remove('hidden');
      hintBtn.textContent = hints >= 3 ? '💡 Hết gợi ý' : `💡 Gợi ý (${hints}/3)`;
      if (hints >= 3) hintBtn.disabled = true;
    };

    function next() {
      stopPlay();
      i++;
      if (i >= n) H.finish(); else { body.replaceChildren(); draw(); }
    }
    function back() { stopPlay(); i--; body.replaceChildren(); draw(); }
    function showDone(expected, vi, good, rom) {
      finished = true;
      if (!review) { frontier = Math.max(frontier, i + 1); H.setProgress(frontier, n); }
      input.disabled = true;
      hintBtn.classList.add('hidden'); revealBtn.classList.add('hidden'); hintBox.classList.add('hidden');
      bottom.classList.remove('warn'); bottom.classList.add(good ? 'ok' : 'info');
      input.blur();
      bottom.replaceChildren(h('button', { class: 'btn block lg', onclick: next }, i + 1 >= n ? 'Hoàn thành' : 'Tiếp tục'));
      return h('div', { class: `feedback ${good ? 'good' : 'info'}` },
        h('div', { class: 'ft' }, review ? '📖 Câu bạn đã làm' : good ? (kids ? '🎉 Giỏi quá!' : '✅ Chính xác!') : '📖 Đáp án'),
        h('div', { class: 'fb cjk', style: 'font-size:1.15rem;font-weight:800', 'data-tap': TL, lang: TL }, expected),
        romLine(rom),
        vi ? h('div', { class: 'vi-text' }, vi) : null,
        h('div', { class: 'row' }, h('button', { class: 'btn sm ghost', onclick: () => speak(expected, { rate: baseRate, lang: TL }) }, '🔊 Nghe lại')));
    }

    async function check() {
      if (busy || finished) return;
      const answer = input.value.trim();
      if (!answer) { input.classList.add('shake'); setTimeout(() => input.classList.remove('shake'), 400); return; }
      busy = true; checkBtn.disabled = true;
      try {
        const r = await H.step(i, { answer, hints });
        mine[i] = answer;
        feedback.replaceChildren();
        if (r.perfect) {
          sfx.ok();
          feedback.append(showDone(r.expected, r.vi, true, r.rom));
        } else {
          sfx.bad();
          const diff = h('div', { class: 'diff' }, r.tokens.map((t) => {
            if (t.t === 'ok') return h('span', { class: 'ok' }, t.got);
            if (t.t === 'typo') return h('span', { class: 'typo' }, t.got, h('small', null, `→ ${t.exp}`));
            if (t.t === 'wrong') return h('span', { class: 'wrong' }, t.got, h('small', null, '✗'));
            if (t.t === 'extra') return h('span', { class: 'extra' }, t.got);
            return h('span', { class: 'missing' }, '＿＿');
          }));
          const miss = r.tokens.filter((t) => t.t === 'missing').length;
          feedback.append(h('div', { class: 'feedback mid' },
            h('div', { class: 'ft' }, `Gần đúng rồi! ${Math.round(r.accuracy * 100)}%`),
            diff,
            h('div', { class: 'small' }, `🟩 đúng · 🟧 sai chính tả · 🟥 sai/thừa${miss ? ` · ⬜ thiếu ${miss} từ` : ''}. Nghe lại và sửa nhé!`)));
          revealBtn.classList.remove('hidden');
          bottom.classList.add('warn');
          checkBtn.textContent = 'Kiểm tra lại';
          input.focus();
        }
      } catch (e) { toast(e.message, 'err'); } finally { busy = false; checkBtn.disabled = false; }
    }
    checkBtn.onclick = check;
    // Xem đáp án nhưng chưa "xong": vẫn cho sửa tiếp câu của mình; đáp án tự ẩn khi bắt đầu gõ lại
    let answerShown = false;
    revealBtn.onclick = async () => {
      if (review) { feedback.replaceChildren(showDone(s.en, s.vi, false, s.rom)); return; }
      try {
        const r = await H.step(i, { reveal: true });
        sfx.bad();
        answerShown = true;
        frontier = Math.max(frontier, i + 1); H.setProgress(frontier, n);
        hintBox.classList.add('hidden'); hintBtn.classList.add('hidden'); revealBtn.classList.add('hidden');
        feedback.replaceChildren(h('div', { class: 'feedback info' },
          h('div', { class: 'ft' }, '📖 Đáp án'),
          h('div', { class: 'fb cjk', style: 'font-size:1.15rem;font-weight:800', 'data-tap': TL, lang: TL }, r.expected),
          romLine(r.rom),
          r.vi ? h('div', { class: 'vi-text' }, r.vi) : null,
          h('div', { class: 'small muted' }, '✏️ Bắt đầu gõ lại để thử sửa câu của bạn — đáp án sẽ được ẩn đi (điểm câu này tối đa 50%).'),
          h('div', { class: 'row' }, h('button', { class: 'btn sm ghost', onclick: () => speak(r.expected, { rate: baseRate, lang: TL }) }, '🔊 Nghe lại'))));
        checkBtn.textContent = 'Kiểm tra lại';
        bottom.replaceChildren(checkBtn, h('button', { class: 'btn ghost', onclick: next }, i + 1 >= n ? 'Hoàn thành' : 'Tiếp tục →'));
      } catch (e) { toast(e.message, 'err'); }
    };
    input.addEventListener('input', () => {
      if (!answerShown) return;
      answerShown = false;
      feedback.replaceChildren();
      revealBtn.classList.remove('hidden');
    });
    // Enter trên bàn phím (kể cả bàn phím ảo điện thoại) = Kiểm tra; đã xong thì Enter = Tiếp tục
    onEnter(input, () => (finished ? next() : check()), 'send');

    add(body,
      i === 0 && !Object.keys(attempt.steps).length
        ? h('div', { class: 'card tight row kb-hide', style: 'margin-bottom:12px' }, h('span', { style: 'font-size:2rem' }, emoji), h('div', null, h('b', null, title), h('div', { class: 'small muted' }, titleVi)))
        : null,
      h('div', { class: 'row' }, h('div', { class: 'sentence-no' }, `Câu ${i + 1} / ${n}`), h('span', { class: 'spacer' }),
        i > 0 ? h('button', { class: 'btn sm ghost', onclick: back, 'aria-label': 'Quay lại câu trước' }, '‹ Câu trước') : null),
      h('h2', { class: 'kb-hide', style: 'margin:4px 0 6px' }, kids ? '👂 Nghe và gõ lại' : 'Nghe và gõ lại câu bạn nghe được'),
      h('div', { class: 'listen-box' },
        h('div', { class: 'listen-buttons' }, playBtn, slowBtn),
        roundInfo),
      hintBox, input, TL === 'en' ? null : h('div', { class: 'small muted kb-hide', style: 'margin-top:4px' }, `⌨ Bật bàn phím ${LG.name.toLowerCase()} (${TL === 'zh' ? 'gõ pinyin ra chữ Hán' : 'Hangul'}) trên thiết bị để gõ đáp án.`), sub, feedback, settingsBox, bottom);
    if (review) {
      input.value = mine[i] || '';
      feedback.append(showDone(s.en, s.vi, true, s.rom));
    } else {
      setTimeout(() => { play(baseRate, playBtn); }, 350);
    }
  }
  draw();
}
