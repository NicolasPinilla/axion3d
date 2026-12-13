import {
  filesFromHandle,
  filesFromInput,
  forgetHandle,
  hasReadPermission,
  loadHandle,
  pickFolder,
  saveHandle,
  supportsDirectoryPicker,
} from '../gamefs/pick.js';
import { clear, h } from './dom.js';
import { T } from './strings.js';

/**
 * First screen: choose the game folder.
 * @param {HTMLElement} root
 * @param {(files: import('../gamefs/pick.js').GameFiles) => Promise<void>} onFiles
 * @param {string} [error]
 */
export async function showLanding(root, onFiles, error) {
  clear(root);
  const status = h('p', { class: 'error', role: 'alert' }, error ?? '');
  /** @param {() => Promise<void>} job */
  const guard = (job) => async () => {
    status.textContent = '';
    try {
      await job();
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return; // user closed the picker
      status.textContent = e instanceof Error ? e.message : T.genericError;
    }
  };

  const buttons = h('div', { class: 'actions' });
  const saved = supportsDirectoryPicker() ? await loadHandle().catch(() => undefined) : undefined;
  if (saved) {
    buttons.append(
      h(
        'button',
        {
          class: 'btn primary',
          onClick: guard(async () => {
            if (!(await hasReadPermission(saved, true))) throw new Error(T.permissionDenied);
            await onFiles(await filesFromHandle(saved));
          }),
        },
        T.reuseButton(saved.name),
      ),
      h(
        'button',
        {
          class: 'btn ghost',
          onClick: guard(async () => {
            await forgetHandle();
            await showLanding(root, onFiles);
          }),
        },
        T.forget,
      ),
    );
  }
  if (supportsDirectoryPicker()) {
    buttons.append(
      h(
        'button',
        {
          class: saved ? 'btn' : 'btn primary',
          onClick: guard(async () => {
            const { files, handle } = await pickFolder();
            await saveHandle(handle).catch(() => {});
            await onFiles(files);
          }),
        },
        T.pickButton,
      ),
    );
  }
  const input = /** @type {HTMLInputElement} */ (
    h('input', { type: 'file', webkitdirectory: true, hidden: true, id: 'folder-input' })
  );
  input.addEventListener(
    'change',
    guard(async () => {
      if (input.files?.length) await onFiles(filesFromInput(input.files));
    }),
  );
  buttons.append(
    input,
    h(
      'button',
      {
        class: supportsDirectoryPicker() ? 'btn ghost' : 'btn primary',
        onClick: () => input.click(),
      },
      T.pickFallback,
    ),
  );

  root.append(
    h(
      'main',
      { class: 'landing' },
      h(
        'header',
        { class: 'hero' },
        h(
          'div',
          { class: 'hero-row' },
          h('img', { class: 'emblem', src: '/brand/emblem.png', alt: '' }),
          h(
            'div',
            { class: 'hero-text' },
            h('h1', { class: 'sr-only' }, T.appName),
            h('img', { class: 'wordmark', src: '/brand/wordmark.png', alt: T.appName }),
            h('img', { class: 'byline', src: '/brand/byline.png', alt: 'by Nexolabs' }),
          ),
        ),
        h('p', { class: 'tagline' }, T.tagline),
      ),
      h(
        'section',
        { class: 'card' },
        h('h2', {}, T.pickTitle),
        h('p', {}, T.pickHelp),
        h('p', { class: 'hint' }, T.pickPath),
        buttons,
        status,
      ),
      h('p', { class: 'hint' }, T.browserNote),
      h('p', { class: 'legal' }, T.legal),
    ),
  );
}
