// Bàn phím trong bài học: Enter = nút chính (Kiểm tra / Tiếp tục), phím 1–9 chọn đáp án,
// và theo dõi bàn phím ảo trên điện thoại để thanh nút luôn nằm ngay trên bàn phím.

/**
 * Enter trong ô nhập → chạy fn. Hoạt động cả với bàn phím ảo Android (Enter hay trả key = "Unidentified"
 * nên phải bắt thêm beforeinput) và không gửi khi đang gõ dở bằng IME (pinyin / Hangul).
 * Shift+Enter vẫn xuống dòng trên máy tính.
 */
export function onEnter(el, fn, hint = 'send') {
  el.setAttribute('enterkeyhint', hint);
  let composing = false;
  el.addEventListener('compositionstart', () => { composing = true; });
  el.addEventListener('compositionend', () => { setTimeout(() => { composing = false; }, 0); });
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229 || composing) return;
    e.preventDefault();
    fn();
  });
  el.addEventListener('beforeinput', (e) => {
    if ((e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') && !e.isComposing && !composing) {
      e.preventDefault();
      fn();
    }
  });
}

const INTERACTIVE = /^(INPUT|TEXTAREA|SELECT|BUTTON|A|SUMMARY|OPTION)$/;

/** Nút chính đang hiển thị: nút không "ghost" đầu tiên trong thanh nút cuối cùng của bài. */
export function primaryButton(root = document) {
  const bars = [...root.querySelectorAll('.bottom-bar')].filter((b) => b.offsetParent !== null);
  for (let k = bars.length - 1; k >= 0; k--) {
    const b = [...bars[k].querySelectorAll('.btn')].find((x) => !x.classList.contains('ghost') && !x.disabled && x.offsetParent !== null);
    if (b) return b;
  }
  return null;
}

/** Bật phím tắt cho màn hình bài học; trả về hàm gỡ. */
export function lessonKeys() {
  const handler = (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (document.querySelector('#modal-root > *')) return; // đang mở hộp thoại
    const t = e.target;
    if (e.key === 'Enter') {
      if (t && INTERACTIVE.test(t.tagName)) return; // ô nhập tự xử lý Enter; nút bấm dùng Enter mặc định
      const b = primaryButton();
      if (b) { e.preventDefault(); b.click(); }
      return;
    }
    // Phím 1–9 chọn đáp án trắc nghiệm (khi không đang gõ chữ)
    if (/^[1-9]$/.test(e.key) && !(t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) {
      const opts = [...document.querySelectorAll('.opts .opt')].filter((x) => !x.disabled);
      const o = opts[Number(e.key) - 1];
      if (o) { e.preventDefault(); o.click(); }
    }
  };
  document.addEventListener('keydown', handler);
  return () => document.removeEventListener('keydown', handler);
}

/** Đo chiều cao bàn phím ảo → biến CSS --kb và class body.kb-open (chỉ cần gọi 1 lần). */
export function watchViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;
  const update = () => {
    const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    root.style.setProperty('--kb', `${kb}px`);
    document.body.classList.toggle('kb-open', kb > 120);
  };
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
  window.addEventListener('orientationchange', () => setTimeout(update, 300));
  update();
}

/** Khi bàn phím mở, đưa ô nhập đang gõ vào giữa vùng nhìn thấy. */
export function keepFocusedVisible() {
  document.addEventListener('focusin', (e) => {
    const t = e.target;
    if (!t || !/^(TEXTAREA|INPUT)$/.test(t.tagName)) return;
    setTimeout(() => t.scrollIntoView({ block: 'center', behavior: 'smooth' }), 350);
  });
}
