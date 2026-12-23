import { slotLabel } from '../catalog/categories.js';
import { forgetHandle, hasReadPermission, loadHandle, saveHandle } from '../gamefs/pick.js';
import { imagesIn, matchSlot, pending } from '../gamefs/watch.js';
import { clear, h } from './dom.js';
import { T } from './strings.js';

const KEY = 'texture-folder';
const EVERY_MS = 1000;

/**
 * The folder of the user's textures: it is looked at every second and whatever was saved again is
 * put on the truck. Only Chrome and its family can do this.
 * @param {{
 *   slots: () => import('../gamefs/watch.js').Slot[],
 *   load: (slotId: string, file: File) => Promise<boolean>,
 *   onChange: () => void,
 *   onError: (message: string) => void,
 *   alive: () => boolean,
 * }} host `load` answers false when the file could not be read yet
 */
export function textureFolder({ slots, load, onChange, onError, alive }) {
  /** @type {FileSystemDirectoryHandle | null} */
  let handle = null;
  /** false while the browser waits for a click to give access to the remembered folder */
  let granted = false;
  /** @type {File[]} */
  let files = [];
  /** @type {Map<string, string>} object URL of each thumbnail, by file name */
  const thumbs = new Map();
  /** @type {Map<string, string>} */
  const done = new Map();
  /** @type {Map<string, string>} */
  const chosen = new Map();
  let listed = '';
  let timer = 0;
  let looking = false;

  function stop() {
    clearInterval(timer);
    timer = 0;
  }

  /** @param {File[]} next */
  function show(next) {
    files = next;
    thumbs.forEach((url) => URL.revokeObjectURL(url));
    thumbs.clear();
    for (const file of files) thumbs.set(file.name, URL.createObjectURL(file));
  }

  async function look() {
    if (!alive()) return stop();
    if (looking || !handle) return;
    looking = true;
    try {
      const found = await imagesIn(handle);
      const signature = found.map((f) => `${f.name}|${f.lastModified}|${f.size}`).join();
      if (signature !== listed) {
        listed = signature;
        show(found);
        onChange();
      }
      // a file caught half written fails to load and is tried again on the next look
      for (const { file, slot, key } of pending(found, slots(), done, chosen))
        if (await load(slot, file)) done.set(file.name, key);
    } catch (e) {
      stop();
      granted = false;
      onError(e instanceof Error ? e.message : T.genericError);
      onChange();
    } finally {
      looking = false;
    }
  }

  function start() {
    granted = true;
    listed = '';
    done.clear();
    stop();
    timer = window.setInterval(() => void look(), EVERY_MS);
    void look();
  }

  void loadHandle(KEY)
    .then(async (saved) => {
      if (!saved || handle) return;
      handle = saved;
      if (await hasReadPermission(saved, false)) start();
      else onChange();
    })
    .catch(() => {});

  async function pick() {
    try {
      handle = await /** @type {any} */ (window).showDirectoryPicker({ id: KEY, mode: 'read' });
    } catch {
      return; // the user closed the picker
    }
    await saveHandle(/** @type {FileSystemDirectoryHandle} */ (handle), KEY).catch(() => {});
    chosen.clear();
    start();
    onChange();
  }

  async function reconnect() {
    if (handle && (await hasReadPermission(handle, true))) start();
    onChange();
  }

  async function forget() {
    stop();
    handle = null;
    granted = false;
    listed = '';
    show([]);
    await forgetHandle(KEY).catch(() => {});
    onChange();
  }

  /** @param {File} file */
  function row(file) {
    const ids = slots().map((s) => s.id);
    const auto = matchSlot(file.name, slots());
    const value = chosen.get(file.name);
    return h(
      'li',
      { class: 'folder-file' },
      h('img', { src: thumbs.get(file.name), alt: '' }),
      h('span', { class: 'folder-name', title: file.name }, file.name),
      h(
        'select',
        {
          'aria-label': T.folderSlot(file.name),
          onChange: (/** @type {Event} */ e) => {
            const picked = /** @type {HTMLSelectElement} */ (e.target).value;
            if (picked === 'auto') chosen.delete(file.name);
            else chosen.set(file.name, picked);
            done.delete(file.name);
            void look();
          },
        },
        h(
          'option',
          { value: 'auto', selected: value === undefined },
          T.folderAuto(auto ? slotLabel(auto) : null),
        ),
        h('option', { value: '', selected: value === '' }, T.folderSkip),
        ids.map((id) => h('option', { value: id, selected: value === id }, slotLabel(id))),
      ),
    );
  }

  return {
    /** @param {HTMLElement} root */
    render(root) {
      clear(root);
      if (!('showDirectoryPicker' in window)) return;
      /** @param {string} label @param {() => Promise<void>} job @param {string} [look] */
      const button = (label, job, look = '') =>
        h('button', { class: `btn small ${look}`, onClick: () => void job() }, label);
      root.append(
        h(
          'div',
          { class: 'folder-card' },
          h('strong', {}, T.folderTitle),
          h(
            'p',
            { class: 'hint' },
            handle && granted
              ? T.folderWatching(handle.name)
              : slots()
                  .map((s) => `${s.id}.png`)
                  .join(' · '),
          ),
          h(
            'div',
            { class: 'row-actions' },
            handle && !granted
              ? button(T.folderReconnect(handle.name), reconnect, 'primary')
              : null,
            button(handle ? T.folderOther : T.folderPick, pick),
            handle ? button(T.folderForget, forget, 'ghost') : null,
          ),
          granted && !files.length ? h('p', { class: 'hint' }, T.folderEmpty) : null,
          files.length ? h('ul', { class: 'folder-files' }, files.map(row)) : null,
        ),
      );
    },
  };
}
