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
import { enhance } from '../landing/view.js';
import { clear, h } from './dom.js';
import { T } from './strings.js';

/** Stops the motion of the landing page that is on screen. */
let stop = () => {};
/** The page as index.html brought it, kept to put it back after the viewer. @type {Node | null} */
let template = null;

/**
 * First screen: the landing page, from which the game folder is chosen.
 * @param {HTMLElement} root
 * @param {(files: import('../gamefs/pick.js').GameFiles) => Promise<void>} onFiles
 * @param {string} [error]
 */
export async function showLanding(root, onFiles, error) {
  template ??= root.querySelector('.lp')?.cloneNode(true) ?? null;
  const saved = supportsDirectoryPicker() ? await loadHandle().catch(() => undefined) : undefined;
  stop();
  const page = /** @type {HTMLElement} */ (template?.cloneNode(true));
  clear(root);
  const status = /** @type {HTMLElement} */ (page.querySelector('[data-status]'));
  status.textContent = error ?? '';
  /** @param {() => Promise<void>} job */
  const guard = (job) => async () => {
    status.textContent = '';
    try {
      await job();
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') {
        // closed by the user, or the browser refused the folder: offer the other selector
        for (const b of page.querySelectorAll('[data-fallback]'))
          /** @type {HTMLElement} */ (b).hidden = false;
        return;
      }
      status.textContent = e instanceof Error ? e.message : T.genericError;
      status.scrollIntoView({ block: 'center' });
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

  /** @param {string} selector @param {() => unknown} run @param {boolean} [show] */
  const wire = (selector, run, show = true) => {
    for (const button of /** @type {NodeListOf<HTMLButtonElement>} */ (
      page.querySelectorAll(selector)
    )) {
      button.hidden = !show;
      button.onclick = () => void run();
    }
  };
  wire('[data-open], [data-open-short]', openMain);
  if (saved)
    for (const button of page.querySelectorAll('[data-open]'))
      button.textContent = T.reuseButton(saved.name);
  wire('[data-pick]', pick, Boolean(saved));
  wire(
    '[data-forget]',
    guard(async () => {
      await forgetHandle();
      await showLanding(root, onFiles);
    }),
    Boolean(saved),
  );
  wire('[data-fallback]', () => input.click(), false);

  root.append(page, input);
  stop = enhance(page);
}
