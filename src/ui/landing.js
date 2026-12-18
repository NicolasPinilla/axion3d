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
import { landingView } from '../landing/view.js';
import { clear, h } from './dom.js';
import { T } from './strings.js';

/** Stops the motion of the landing page that is on screen. */
let stop = () => {};

/**
 * First screen: the landing page, from which the game folder is chosen.
 * @param {HTMLElement} root
 * @param {(files: import('../gamefs/pick.js').GameFiles) => Promise<void>} onFiles
 * @param {string} [error]
 */
export async function showLanding(root, onFiles, error) {
  const saved = supportsDirectoryPicker() ? await loadHandle().catch(() => undefined) : undefined;
  stop();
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
  /** @param {import('../gamefs/pick.js').GameFiles} files */
  const open = async (files) => {
    stop();
    stop = () => {};
    await onFiles(files);
  };

  const openSaved = saved
    ? guard(async () => {
        if (!(await hasReadPermission(saved, true))) throw new Error(T.permissionDenied);
        await open(await filesFromHandle(saved));
      })
    : null;
  const pick = guard(async () => {
    const { files, handle } = await pickFolder();
    await saveHandle(handle).catch(() => {});
    await open(files);
  });
  const input = /** @type {HTMLInputElement} */ (
    h('input', { type: 'file', webkitdirectory: true, hidden: true, id: 'folder-input' })
  );
  input.addEventListener(
    'change',
    guard(async () => {
      if (input.files?.length) await open(filesFromInput(input.files));
    }),
  );
  const openMain = openSaved ?? (supportsDirectoryPicker() ? pick : () => input.click());

  const actions = () =>
    h(
      'div',
      { class: 'lp-actions' },
      h(
        'button',
        { class: 'lp-btn primary', onClick: openMain },
        saved ? T.reuseButton(saved.name) : T.pickButton,
      ),
      saved ? h('button', { class: 'lp-btn', onClick: pick }, T.pickButton) : null,
      saved
        ? h(
            'button',
            {
              class: 'lp-link',
              onClick: guard(async () => {
                await forgetHandle();
                await showLanding(root, onFiles);
              }),
            },
            T.forget,
          )
        : null,
      supportsDirectoryPicker()
        ? h('button', { class: 'lp-link', onClick: () => input.click() }, T.pickFallback)
        : null,
    );

  const view = landingView({ actions, status, onNavOpen: () => void openMain() });
  root.append(view.element, input);
  stop = view.mount();
}
