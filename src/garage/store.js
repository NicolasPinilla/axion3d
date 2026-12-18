// Saved trucks live in the browser's IndexedDB: on this computer, never on a server.

/** @typedef {import('./record.js').TruckRecord} TruckRecord */

const DB_NAME = 'axion3d-garage';
const STORE = 'trucks';

/** @returns {Promise<IDBDatabase>} */
function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Run one transaction and resolve once it is written to disk.
 * @param {IDBTransactionMode} mode
 * @param {(store: IDBObjectStore) => IDBRequest | void} run
 * @returns {Promise<any>}
 */
async function transaction(mode, run) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** @returns {Promise<TruckRecord[]>} sorted by name */
export async function listRecords() {
  /** @type {TruckRecord[]} */
  const all = await transaction('readonly', (s) => s.getAll());
  return all.sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

/** Add or replace, all or nothing. @param {TruckRecord[]} records */
export const putRecords = (records) =>
  transaction('readwrite', (s) => records.forEach((r) => void s.put(r)));

/** @param {string} id */
export const deleteRecord = (id) => transaction('readwrite', (s) => s.delete(id));
