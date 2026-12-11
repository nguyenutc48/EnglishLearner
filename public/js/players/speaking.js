import { h, toast, sfx } from '../ui.js';
import { speak, stopSpeak, startRecognition, sttSupported, ttsSupported } from '../speech.js';
import { firstMissing, scoreChip, romLine } from './common.js';
import { getLang } from '../lang.js';

export default async function speaking(body, lesson, attempt, H) {
  const c = lesson.content;
  const TL = lesson.lang || 'en';
  const LG = getLang(TL);
  const n = c.turns.length;
  let i = firstMissing(attempt.steps, n);
  H.setProgress(i, n);
  if (i >= n) return H.finish();
  const kids = lesson.level === 'kids';
  const aiAvatar = kids ? '🦉' : '🤖';
  let rec = null;
  H.ctx.onLeave(() => { rec?.abort(); stopSpeak(); });

  const chat = h('div', { class: 'chat' });
  const panel = h('div', { class: 'col', style: 'margin-top:14px' });
  body.append(
    h('div', { class: 'scenario' },
      h('div', { class: 'row' }, h('span', { style: 'font-size:1.8rem' }, c.emoji), h('b', null, c.title), h('span', { class: 'spacer' }),
        h('span', { class: 'chip purple' }, `Bạn: ${c.userRole}`)),
      h('div', { class: 'small' }, c.scenarioVi || c.scenario)),
    chat, panel);

  function bubble(who, text, vi, me = false, rom = '') {
    const el = h('div', { class: `msg ${me ? 'me' : ''}` },
      h('div', { class: 'avatar sm' }, me ? H.ctx.state.user.avatar : aiAvatar),
      h('div', null, h('div', { class: 'who' }, me ? 'Bạn' : who),
        h('div', { class: 'bub' }, h('div', { 'data-tap': TL, lang: TL }, text), romLine(rom), vi ? h('div', { class: 'vi hidden' }, vi) : null)));
    if (!me) {
      const row = h('div', { class: 'row', style: 'margin-top:4px' },
        h('button', { class: 'btn sm ghost', onclick: () => speak(text, { rate: kids ? 0.85 : 1, lang: TL }) }, '🔊'),
        vi ? h('button', { class: 'btn sm ghost', onclick: (e) => { el.querySelector('.vi').classList.toggle('hidden'); e.target.blur(); } }, 'VI') : null);
      el.lastChild.append(row);
    }
    chat.append(el);
    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return el;
  }

  function turn() {
    const t = c.turns[i];
    bubble(c.aiRole, t.ai, t.aiVi, false, t.aiRom);
    if (ttsSupported) speak(t.ai, { rate: kids ? 0.85 : 1, lang: TL });
    let hintUsed = false;
    let busy = false;
    let heard = '';
    const interim = h('div', { class: 'interim' });
    const input = h('textarea', { class: 'input', rows: 2, placeholder: 'Gõ câu trả lời của bạn hoặc bấm 🎤 để nói…', lang: TL, autocapitalize: TL === 'en' ? 'sentences' : 'off', spellcheck: 'false', autocorrect: 'off', 'aria-label': 'Câu trả lời' });
    const starters = h('div', { class: 'starters hidden' }, (t.starters || []).map((s) => h('button', { type: 'button', onclick: () => { input.value = `${s.replace(/\.\.\.$/, '').trim()} `; input.focus(); } }, s)));
    const hintBox = h('div', { class: 'info-box small hidden' }, '💡 Câu mẫu: ', h('b', { 'data-tap': TL, lang: TL }, t.sample), romLine(t.sampleRom));
    const hintBtn = h('button', { class: 'btn sm ghost', title: 'Trừ 10% điểm lượt này' }, '💡 Gợi ý');
    const micBtn = sttSupported ? h('button', { class: 'icon-btn rec', 'aria-label': 'Nói', title: 'Bấm để nói, bấm lần nữa để dừng' }, '🎤') : null;
    const sendBtn = h('button', { class: 'btn' }, 'Gửi');
    const skipBtn = h('button', { class: 'link-btn' }, 'Bỏ qua lượt này');
    const out = h('div');

    hintBtn.onclick = () => { hintUsed = true; starters.classList.remove('hidden'); hintBox.classList.remove('hidden'); hintBtn.disabled = true; };

    let micOn = false;
    async function toggleMic() {
      if (micOn) {
        micOn = false; micBtn.classList.remove('on'); micBtn.textContent = '🎤';
        const text = await rec.stop(); rec = null;
        interim.textContent = '';
        if (text) { input.value = text; heard = text; toast('Đã nhận dạng — kiểm tra lại rồi bấm Gửi', 'ok'); } else toast('Chưa nghe thấy gì, hãy thử lại', 'err');
        return;
      }
      stopSpeak();
      micOn = true; micBtn.classList.add('on'); micBtn.textContent = '⏹';
      interim.textContent = 'Đang nghe…';
      rec = startRecognition({
        continuous: true, lang: TL,
        onInterim: (x, fin) => { interim.textContent = `${fin} ${x}`.trim() || 'Đang nghe…'; },
        onError: (er) => { toast(er === 'not-allowed' ? 'Hãy cho phép dùng micro (cần localhost hoặc HTTPS)' : `Lỗi micro: ${er}`, 'err'); micOn = false; micBtn.classList.remove('on'); micBtn.textContent = '🎤'; },
      });
    }
    if (micBtn) micBtn.onclick = toggleMic;

    async function send() {
      if (busy) return;
      if (micOn) await toggleMic();
      const text = input.value.trim();
      if (text.length < 2) { toast('Hãy nói hoặc gõ câu trả lời trước nhé', 'err'); return; }
      busy = true; sendBtn.disabled = true; sendBtn.textContent = '⏳ AI đang nghe…';
      try {
        const r = await H.step(i, { text, hint: hintUsed });
        const me = bubble('', text, '', true);
        out.replaceChildren(feedbackCard(r));
        r.score >= 0.5 ? sfx.ok() : sfx.bad();
        panel.replaceChildren(out, h('div', { class: 'bottom-bar' },
          h('button', { class: 'btn ghost', onclick: () => { me.remove(); out.replaceChildren(); panel.replaceChildren(inputArea); input.focus(); sendBtn.textContent = 'Gửi lại (−10%)'; sendBtn.disabled = false; busy = false; } }, '🔁 Nói lại'),
          h('button', { class: 'btn', onclick: nextTurn }, i + 1 >= n ? 'Kết thúc' : 'Tiếp tục →')));
        out.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } catch (e) { toast(e.message, 'err'); sendBtn.disabled = false; sendBtn.textContent = 'Gửi'; busy = false; }
    }
    sendBtn.onclick = send;
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
    skipBtn.onclick = async () => {
      try {
        const r = await H.step(i, { skip: true });
        out.replaceChildren(h('div', { class: 'feedback info' }, h('div', { class: 'ft' }, '📖 Câu mẫu'), h('div', { style: 'font-weight:800', 'data-tap': TL, lang: TL }, r.sample), romLine(r.sampleRom)));
        panel.replaceChildren(out, h('div', { class: 'bottom-bar' }, h('button', { class: 'btn', onclick: nextTurn }, 'Tiếp tục →')));
      } catch (e) { toast(e.message, 'err'); }
    };

    function feedbackCard(r) {
      const cls = r.score >= 0.8 ? 'good' : r.score >= 0.5 ? 'mid' : 'bad';
      const box = h('div', { class: `feedback ${cls}` },
        h('div', { class: 'ft row' }, r.score >= 0.8 ? '🌟 Tuyệt vời!' : r.score >= 0.5 ? '👍 Khá tốt' : '💪 Thử lại nhé', h('span', { class: 'spacer' }), scoreChip(r.score)));
      if (r.feedbackVi) box.append(h('div', { class: 'fb' }, r.feedbackVi));
      if (r.corrected && r.corrected.trim().toLowerCase() !== r.original.trim().toLowerCase())
        box.append(h('div', { class: 'card tight small' }, h('div', { class: 'muted' }, 'Câu đã sửa'), h('div', { style: 'font-weight:800;color:var(--green-d)', 'data-tap': TL, lang: TL }, r.corrected)));
      if (r.mistakes?.length) box.append(h('div', { class: 'err-list' }, r.mistakes.map((x) => h('div', { class: 'err-item' }, h('b', { class: 'w' }, x.wrong), ' → ', h('b', { class: 'c' }, x.fix), x.why ? h('div', { class: 'small muted' }, x.why) : null))));
      if (r.better) box.append(h('div', { class: 'small' }, '✨ Cách nói tự nhiên hơn: ', h('b', { 'data-tap': TL, lang: TL }, r.better), ' ', h('button', { class: 'link-btn', onclick: () => speak(r.better, { lang: TL }) }, '🔊')));
      if (r.degraded) box.append(h('div', { class: 'small muted' }, '(AI bận — điểm tạm tính theo độ giống câu mẫu)'));
      return box;
    }

    const inputArea = h('div', { class: 'col' },
      h('div', { class: 'card tight' }, h('div', { class: 'small muted' }, '🎯 Nhiệm vụ của bạn'), h('div', { style: 'font-weight:800' }, t.task)),
      starters, hintBox,
      h('div', { class: 'mic-row' }, micBtn, h('div', { style: 'flex:1' }, input)),
      interim,
      h('div', { class: 'row wrap' }, hintBtn, h('span', { class: 'spacer' }), sendBtn),
      h('div', { class: 'center' }, skipBtn));
    panel.replaceChildren(inputArea);
    setTimeout(() => input.focus(), 200);
    if (!sttSupported && i === 0) toast('Trình duyệt chưa hỗ trợ nhận dạng giọng nói — bạn có thể gõ câu trả lời (dùng Chrome/Edge để nói)', '');
  }

  function nextTurn() {
    i++;
    H.setProgress(i, n);
    if (i >= n) {
      bubble(c.aiRole, c.closing, c.closingVi, false, c.closingRom);
      if (ttsSupported) speak(c.closing, { lang: TL });
      panel.replaceChildren(h('div', { class: 'bottom-bar' }, h('button', { class: 'btn block lg', onclick: () => H.finish() }, 'Xem kết quả 🎉')));
    } else turn();
  }
  turn();
}
