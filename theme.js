// Áp dụng giao diện đã chọn (auto/light/dark) trước khi vẽ trang.
(()=>{
  const apply=value=>{if(value==='light'||value==='dark')document.documentElement.dataset.theme=value;else delete document.documentElement.dataset.theme;};
  try{apply(localStorage.getItem('sticker-theme'));}catch{}
  window.StickerTheme={cycle(){const order=['auto','light','dark'],now=localStorage.getItem('sticker-theme')||'auto',next=order[(order.indexOf(now)+1)%3];localStorage.setItem('sticker-theme',next);apply(next);return next;},current:()=>localStorage.getItem('sticker-theme')||'auto'};
})();
