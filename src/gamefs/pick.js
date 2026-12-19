// Choosing the game folder in the browser. Files are never read here: only `File` handles are
// collected; the worker later reads slices of them.

/** @typedef {{ name: string, file: File }[]} GameFiles */

const DB_NAME = 'axion3d';
const STORE = 'handles';
const KEY = 'game-folder';

/** Whether the browser can open a folder directly (Chrome, Edge, Brave, Opera). */
export function supportsDirectoryPicker() {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

/**
 * @param {FileSystemDirectoryHandle} handle
 * @returns {Promise<GameFiles>}
 */
export async function filesFromHandle(handle) {
  /** @type {GameFiles} */
  const out = [];
  for await (const entry of handle.values()) {
    if (entry.kind === 'file' && entry.name.endsWith('.scs')) {
      out.push({ name: entry.name, file: await entry.getFile() });
    }
  }
  return out;
}

/**
 * Archives of the game root from a `<input webkitdirectory>` selection.
 * @param {FileList | File[]} list
 * @returns {GameFiles}
 */
export function filesFromInput(list) {
  return [...list]
    .filter((f) => f.name.endsWith('.scs'))
    .filter((f) => {
      const parts = (f.webkitRelativePath || f.name).split('/');
      return parts.length <= 2; // only the root of the chosen folder
    })
    .map((file) => ({ name: file.name, file }));
}

/**
 * Open the browser's folder picker (needs a user gesture).
 * @returns {Promise<{ files: GameFiles, handle: FileSystemDirectoryHandle }>}
 */
export async function pickFolder() {
  const handle = await /** @type {any} */ (window).showDirectoryPicker({
    id: 'ets2',
    mode: 'read',
  });
  return { files: await filesFromHandle(handle), handle };
}

/** @returns {Promise<IDBDatabase>} */
function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** @param {(store: IDBObjectStore) => IDBRequest} run */
async function withStore(run) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const req = run(tx.objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

// The game folder by default; other folders the app remembers pass their own key.
/** @param {FileSystemDirectoryHandle} handle @param {string} [key] */
export const saveHandle = (handle, key = KEY) => withStore((s) => s.put(handle, key));
/** @param {string} [key] @returns {Promise<FileSystemDirectoryHandle | undefined>} */
export const loadHandle = (key = KEY) => withStore((s) => s.get(key));
/** @param {string} [key] */
export const forgetHandle = (key = KEY) => withStore((s) => s.delete(key));

/**
 * Whether read access to a saved folder is still granted. With `ask`, requests it (needs a click).
 * @param {FileSystemDirectoryHandle} handle
 * @param {boolean} ask
 */
export async function hasReadPermission(handle, ask) {
  const h = /** @type {any} */ (handle);
  if ((await h.queryPermission({ mode: 'read' })) === 'granted') return true;
  return ask && (await h.requestPermission({ mode: 'read' })) === 'granted';
}
