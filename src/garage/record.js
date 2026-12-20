// A saved truck, and the backup file that carries saved trucks to another browser.

/**
 * @typedef {object} SavedImage
 * @property {string} slot texture slot it was loaded on
 * @property {string} name file name
 * @property {boolean} flipV
 * @property {Blob} blob
 *
 * @typedef {object} TruckRecord
 * @property {string} id
 * @property {string} name given by the user
 * @property {string} truckId
 * @property {string} cabinId
 * @property {string} chassisId
 * @property {string[]} accessoryFiles
 * @property {SavedImage[]} images
 * @property {import('../viewer/markers.js').Marker[]} [markers] missing in older saves
 * @property {string} [trailerId] missing without a trailer
 */

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const MAX_IMAGE_BYTES = 64 * 1024 * 1024;

/**
 * What to mount for a saved or dealer truck, checked against the game as installed now.
 * @param {import('../catalog/truck-config.js').TruckConfig} config
 * @param {{ cabinId: string, chassisId: string, accessoryFiles: string[] }} record
 */
export function resolveRecord(config, record) {
  if (!config.cabins.some((c) => c.id === record.cabinId)) {
    throw new Error(`Esa cabina ya no está en el juego: ${record.cabinId}`);
  }
  if (!config.chassis.some((c) => c.id === record.chassisId)) {
    throw new Error(`Ese chasis ya no está en el juego: ${record.chassisId}`);
  }
  /** @type {Map<string, import('../catalog/truck-config.js').Accessory>} */
  const selection = new Map();
  /** @type {string[]} */
  const missing = [];
  for (const file of record.accessoryFiles) {
    const accessory = config.accessoryByFile.get(file);
    if (accessory) selection.set(accessory.slot, accessory);
    else missing.push(file);
  }
  return { selection, missing };
}

/** @param {Blob} blob */
async function toBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** @param {TruckRecord[]} records @returns {Promise<string>} */
export async function toBackup(records) {
  const trucks = [];
  for (const record of records) {
    const images = [];
    for (const { blob, ...image } of record.images) {
      images.push({ ...image, type: blob.type, data: await toBase64(blob) });
    }
    trucks.push({ ...record, images });
  }
  return JSON.stringify({ app: 'axion3d', version: 1, trucks });
}

const invalid = () => new Error('El archivo no es un respaldo válido de AXION3D');
/** @param {unknown} v */
const text = (v) => {
  if (typeof v !== 'string' || !v) throw invalid();
  return v;
};

/** @param {unknown} v */
const number = (v) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw invalid();
  return v;
};
/** @param {any} v */
const vector = (v) => {
  if (!Array.isArray(v) || v.length !== 3) throw invalid();
  return v.map(number);
};

/** @param {any} m @returns {import('../viewer/markers.js').Marker} */
function readMarker(m) {
  return {
    n: number(m?.n),
    label: typeof m.label === 'string' ? m.label.slice(0, 40) : '',
    group: text(m.group),
    key: text(m.key),
    u: number(m.u),
    v: number(m.v),
    position: vector(m.position),
    normal: vector(m.normal),
  };
}

/** @param {any} image @returns {SavedImage} */
function readImage(image) {
  const type = text(image?.type);
  const data = text(image.data);
  if (!IMAGE_TYPES.includes(type) || data.length > (MAX_IMAGE_BYTES * 4) / 3 + 4) throw invalid();
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  return {
    slot: text(image.slot),
    name: text(image.name),
    flipV: image.flipV === true,
    blob: new Blob([bytes], { type }),
  };
}

/**
 * Read a backup file. It comes from disk, so every field is checked and nothing else is kept.
 * @param {string} json
 * @returns {Promise<TruckRecord[]>}
 */
export async function fromBackup(json) {
  try {
    const file = JSON.parse(json);
    if (file.app !== 'axion3d' || file.version !== 1) throw invalid();
    return file.trucks.map((/** @type {any} */ t) => ({
      id: text(t.id),
      name: text(t.name),
      truckId: text(t.truckId),
      cabinId: text(t.cabinId),
      chassisId: text(t.chassisId),
      accessoryFiles: t.accessoryFiles.map(text),
      images: t.images.map(readImage),
      markers: (t.markers ?? []).map(readMarker),
      ...(t.trailerId ? { trailerId: text(t.trailerId) } : {}),
    }));
  } catch {
    throw invalid();
  }
}
