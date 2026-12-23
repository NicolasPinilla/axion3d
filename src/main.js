import { startApp } from './ui/app.js';

const root = document.getElementById('app');
if (root) startApp(root);

const copy = /** @type {HTMLButtonElement | null} */ (document.querySelector('[data-copy-link]'));
if (copy)
  copy.onclick = () =>
    void navigator.clipboard
      .writeText(location.href)
      .then(() => (copy.textContent = 'Enlace copiado'));
