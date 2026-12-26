'use strict';
// 昼と夜。選ぶまではWindowsの明るさに合わせ、選んだ後はこのブラウザーに覚える。
const theme = {
  get now() { return document.documentElement.dataset.theme; },
  art: name => `art/${theme.now}-${name}.webp`,
  paint(root = document) {
    root.querySelectorAll('img[data-art]').forEach(node => { node.src = theme.art(node.dataset.art); });
    root.querySelectorAll('[data-tone]').forEach(node => node.setAttribute('aria-pressed', node.dataset.tone === theme.now));
  },
  set(tone) { document.documentElement.dataset.theme = tone; },
};
theme.set(localStorage.getItem('tone') || (matchMedia('(prefers-color-scheme:dark)').matches ? 'yoru' : 'hiru'));
addEventListener('DOMContentLoaded', () => {
  theme.paint();
  document.querySelectorAll('[data-tone]').forEach(node => { node.onclick = () => {
    localStorage.setItem('tone', node.dataset.tone);
    theme.set(node.dataset.tone);
    theme.paint();
  }; });
});
