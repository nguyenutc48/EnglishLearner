// Tiện ích dựng DOM, toast, modal, âm thanh và pháo giấy — không phụ thuộc thư viện.

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'style') el.setAttribute('style', v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  append(el, kids);
  return el;
}

export function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}

export const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };
export const $ = (sel, root = document) => root.querySelector(sel);

export function spinner(text) {
  return h('div', { class: 'loading-lesson' }, h('div', { class: 'spinner' }), text ? h('div', { class: 'muted' }, text) : null);
}

export function toast(msg, type = '') {
  const t = h('div', { class: `toast ${type}` }, msg);
  document.getElementById('toasts').append(t);
  setTimeout(() => t.remove(), type === 'err' ? 5000 : 2600);
}

export function modal(title, body, actions) {
  const root = document.getElementById('modal-root');
  const close = () => bg.remove();
  const bg = h('div', { class: 'modal-bg', onclick: (e) => e.target === bg && close() },
    h('div', { class: 'modal', role: 'dialog', 'aria-label': title },
      h('h2', null, title), body,
      h('div', { class: 'row' }, ...(actions ? actions(close) : [h('button', { class: 'btn block', onclick: close }, 'Đã hiểu')]))));
  root.append(bg);
  return close;
}

export const pct = (x) => `${Math.round((x || 0) * 100)}%`;

export function starsEl(n, total = 3) {
  const w = h('span', { class: 'stars' });
  for (let i = 0; i < total; i++) w.append(h('span', { class: i < n ? '' : 'off' }, '⭐'));
  return w;
}

/* -------- âm thanh phản hồi (WebAudio, không cần file) -------- */
let ac;
function tone(freq, t0, dur, type = 'sine', vol = 0.12) {
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, ac.currentTime + t0);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t0 + dur);
    o.connect(g).connect(ac.destination);
    o.start(ac.currentTime + t0); o.stop(ac.currentTime + t0 + dur + 0.02);
  } catch { /* bỏ qua */ }
}
export const sfx = {
  ok() { if (!prefs.sound) return; tone(660, 0, 0.12); tone(880, 0.1, 0.2); },
  bad() { if (!prefs.sound) return; tone(220, 0, 0.25, 'square', 0.07); },
  win() { if (!prefs.sound) return; [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.12, 0.25, 'triangle', 0.14)); },
  tick() { if (!prefs.sound) return; tone(520, 0, 0.08, 'sine', 0.08); },
};

/* -------- tuỳ chọn cục bộ -------- */
const KEY = 'el_prefs_v1';
export const prefs = Object.assign(
  {
    sound: true, voice: '', rate: 1, theme: '',
    gender: '',      // '' = tự động | 'female' | 'male'
    accent: '',      // '' = tự động | 'us' | 'uk'
    repeat: 1,       // số lần phát liên tiếp khi nghe chép (0 = lặp mãi)
    gap: 1.5,        // giây nghỉ giữa các lần phát
    tap: true,       // chạm vào từ vựng để tra nghĩa
    voices: {},      // giọng cụ thể theo ngôn ngữ: { ko: voiceURI, zh: voiceURI }
    rom: true,       // hiện phiên âm (pinyin / romaja)
  },
  JSON.parse(localStorage.getItem(KEY) || '{}'),
);
if (!prefs.voices || typeof prefs.voices !== 'object') prefs.voices = {};
export const savePrefs = () => localStorage.setItem(KEY, JSON.stringify(prefs));

/* -------- pháo giấy -------- */
export function confetti(count = 140) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = document.getElementById('confetti');
  const ctx = cv.getContext('2d');
  cv.width = innerWidth; cv.height = innerHeight;
  const colors = ['#58cc02', '#1cb0f6', '#ff9600', '#ce82ff', '#ff4b4b', '#ffc800'];
  const ps = Array.from({ length: count }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 120, y: innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 14 - 4, s: 6 + Math.random() * 7,
    c: colors[(Math.random() * colors.length) | 0], r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
  }));
  let frames = 0;
  (function tick() {
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const p of ps) {
      p.vy += 0.38; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.vx *= 0.99;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
    }
    if (++frames < 150) requestAnimationFrame(tick); else ctx.clearRect(0, 0, cv.width, cv.height);
  })();
}

/** Thay toàn bộ con của el (bỏ qua null/false, khác với replaceChildren gốc sẽ in chữ "null"). */
export function fill(el, ...kids) {
  el.replaceChildren();
  return append(el, kids);
}
/** Thêm con vào el, bỏ qua null/false. */
export const add = (el, ...kids) => append(el, kids);
