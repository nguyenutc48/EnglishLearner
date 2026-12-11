import { h, prefs, savePrefs } from './ui.js';
import { speak, voicesFor, resolveVoice, voiceGender, voiceAccent, chosenVoiceId, ttsSupported } from './speech.js';
import { getLang, curLangId } from './lang.js';

const seg = (label, options, get, set) => {
  const box = h('div', { class: 'pill-tabs seg', role: 'group', 'aria-label': label });
  const draw = () => box.replaceChildren(...options.map(([v, text]) => h('button', {
    type: 'button', class: get() === v ? 'on' : '',
    onclick: () => { set(v); savePrefs(); draw(); },
  }, text)));
  draw();
  return box;
};

const GENDER_ICON = { female: '👩', male: '👨', unknown: '🔈' };

/**
 * Bảng cài đặt âm thanh dùng chung (trang Hồ sơ và ngay trong bài Nghe):
 * giọng nam/nữ, giọng Mỹ/Anh, tốc độ, số lần lặp liên tiếp và khoảng nghỉ.
 */
export function audioSettings({ onChange, showRepeat = true, lang = curLangId() } = {}) {
  const LG = getLang(lang);
  const info = h('div', { class: 'small muted' });
  const changed = () => { updateInfo(); onChange?.(); };

  function updateInfo() {
    if (!ttsSupported) { info.textContent = 'Trình duyệt này không hỗ trợ đọc giọng nói.'; return; }
    const { voice, simulated } = resolveVoice(lang);
    info.replaceChildren(
      voice ? `Đang dùng: ${GENDER_ICON[voiceGender(voice)]} ${voice.name} (${voice.lang})` : `Chưa có giọng ${LG.name.toLowerCase()} nào trên thiết bị này. Hãy cài thêm giọng ${LG.short} trong cài đặt hệ điều hành (Chuyển văn bản thành giọng nói).`,
      simulated ? h('div', { style: 'color:var(--orange-d)' }, `⚠ Thiết bị chưa có giọng ${prefs.gender === 'male' ? 'nam' : 'nữ'} ${LG.name.toLowerCase()}, đang mô phỏng bằng cách đổi cao độ. Cài thêm giọng trong cài đặt hệ điều hành để tự nhiên hơn.`) : null);
  }

  const voiceSel = h('select', { class: 'input', 'aria-label': 'Chọn giọng cụ thể', onchange: (e) => { prefs.voices[lang] = e.target.value; if (lang === 'en') prefs.voice = e.target.value; savePrefs(); changed(); } });
  const fillVoices = () => {
    voiceSel.replaceChildren(
      h('option', { value: '' }, 'Tự chọn theo lựa chọn ở trên'),
      ...voicesFor(lang).map((v) => h('option', { value: v.voiceURI, selected: v.voiceURI === chosenVoiceId(lang) }, `${GENDER_ICON[voiceGender(v)]} ${v.name} · ${{ us: 'Mỹ', uk: 'Anh', cn: 'Đại lục', tw: 'Đài Loan' }[voiceAccent(v)] || v.lang}`)));
    updateInfo();
  };
  fillVoices();
  window.speechSynthesis?.addEventListener?.('voiceschanged', fillVoices);

  const rate = h('input', { type: 'range', min: 0.6, max: 1.3, step: 0.05, value: prefs.rate, 'aria-label': 'Tốc độ đọc' });
  const rateLbl = h('b', null, `×${(+prefs.rate).toFixed(2)}`);
  rate.oninput = () => { prefs.rate = Number(rate.value); rateLbl.textContent = `×${prefs.rate.toFixed(2)}`; savePrefs(); };

  const repeatSel = h('select', { class: 'input', 'aria-label': 'Số lần phát liên tiếp', onchange: (e) => { prefs.repeat = Number(e.target.value); savePrefs(); onChange?.(); } },
    [1, 2, 3, 4, 5, 8, 10, 0].map((n) => h('option', { value: n, selected: n === prefs.repeat }, n === 0 ? '∞ Lặp mãi đến khi bấm dừng' : n === 1 ? '1 lần' : `${n} lần liên tiếp`)));
  const gap = h('input', { type: 'range', min: 0.5, max: 6, step: 0.5, value: prefs.gap, 'aria-label': 'Khoảng nghỉ giữa các lần' });
  const gapLbl = h('b', null, `${(+prefs.gap).toFixed(1)} giây`);
  gap.oninput = () => { prefs.gap = Number(gap.value); gapLbl.textContent = `${prefs.gap.toFixed(1)} giây`; savePrefs(); };

  const root = h('div', { class: 'col audio-settings' },
    h('div', { class: 'field' }, h('label', null, 'Giọng đọc'),
      seg('Giới tính giọng', [['', 'Tự động'], ['female', '👩 Nữ'], ['male', '👨 Nam']], () => prefs.gender, (v) => { prefs.gender = v; prefs.voice = ''; prefs.voices = {}; voiceSel.value = ''; changed(); })),
    lang === 'en' ? h('div', { class: 'field' }, h('label', null, 'Giọng vùng miền'),
      seg('Giọng vùng miền', [['', 'Tự động'], ['us', '🇺🇸 Mỹ'], ['uk', '🇬🇧 Anh']], () => prefs.accent, (v) => { prefs.accent = v; prefs.voice = ''; voiceSel.value = ''; changed(); })) : null,
    h('details', null, h('summary', { class: 'small' }, 'Chọn giọng cụ thể trên thiết bị'), voiceSel),
    h('div', { class: 'field' }, h('label', null, 'Tốc độ đọc ', rateLbl), rate),
    showRepeat ? h('div', { class: 'field' }, h('label', null, 'Phát lặp lại khi nghe chép'), repeatSel) : null,
    showRepeat ? h('div', { class: 'field' }, h('label', null, 'Nghỉ giữa các lần ', gapLbl), gap) : null,
    h('button', { type: 'button', class: 'btn ghost', onclick: () => speak(LG.sample, { lang }) }, `▶ Nghe thử giọng ${LG.short}`),
    info);
  updateInfo();
  setTimeout(updateInfo, 600); // danh sách giọng của trình duyệt có thể nạp trễ
  return root;
}
