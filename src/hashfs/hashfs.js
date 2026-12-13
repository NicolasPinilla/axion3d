import { cityHashPath } from './cityhash.js';

const HEADER_SIZE = 44;
const TYPE_FILE = 0x80;
const TYPE_DIR = 0x81;

/**
 * zlib inflate using the platform's DecompressionStream ('deflate' is the zlib format).
 * @param {Uint8Array} bytes
 * @returns {Promise<Uint8Array>}
 */
export async function inflate(bytes) {
  const stream = new Blob([/** @type {BlobPart} */ (bytes)])
    .stream()
    .pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** @param {string} path */
const normalize = (path) => path.replace(/^\/+/, '');

/**
 * Reader for one SCS HashFS v2 archive. Only the headers and the two index tables are read up
 * front; file contents are fetched on demand with `ByteSource.read`.
 */
export class HashFS {
  /**
   * @param {string} name
   * @param {import('../io/source.js').ByteSource} source
   * @param {BigUint64Array} hashes entry hashes, ascending
   * @param {Uint32Array} metaIndex metadata slot of each entry
   * @param {DataView} meta decompressed metadata table
   */
  constructor(name, source, hashes, metaIndex, meta) {
    this.name = name;
    this.source = source;
    this.hashes = hashes;
    this.metaIndex = metaIndex;
    this.meta = meta;
  }

  /**
   * @param {import('../io/source.js').ByteSource} source
   * @param {string} [name] archive name, used in error messages
   * @returns {Promise<HashFS>}
   */
  static async open(source, name = 'archive.scs') {
    const header = await source.read(0, HEADER_SIZE);
    const dv = new DataView(header.buffer, header.byteOffset, header.byteLength);
    const magic = String.fromCharCode(...header.subarray(0, 4));
    if (header.length < HEADER_SIZE || magic !== 'SCS#') {
      throw new Error(`${name}: no es un archivo HashFS (.scs)`);
    }
    const version = dv.getUint16(4, true);
    if (version !== 2) throw new Error(`${name}: versión de HashFS no soportada (${version})`);

    const entryCount = dv.getUint32(12, true);
    const entryTableLength = dv.getUint32(16, true);
    const metaTableLength = dv.getUint32(24, true);
    const entryStart = Number(dv.getBigUint64(28, true));
    const metaStart = Number(dv.getBigUint64(36, true));

    const [entryRaw, metaRaw] = await Promise.all([
      source.read(entryStart, entryTableLength),
      source.read(metaStart, metaTableLength),
    ]);
    const [entries, metaBytes] = await Promise.all([inflate(entryRaw), inflate(metaRaw)]);

    const edv = new DataView(entries.buffer, entries.byteOffset, entries.byteLength);
    const hashes = new BigUint64Array(entryCount);
    const metaIndex = new Uint32Array(entryCount);
    let sorted = true;
    for (let i = 0; i < entryCount; i++) {
      hashes[i] = edv.getBigUint64(i * 16, true);
      metaIndex[i] = edv.getUint32(i * 16 + 8, true);
      if (i > 0 && hashes[i] < hashes[i - 1]) sorted = false;
    }
    if (!sorted) {
      const order = Array.from({ length: entryCount }, (_, i) => i).sort((a, b) =>
        hashes[a] < hashes[b] ? -1 : hashes[a] > hashes[b] ? 1 : 0,
      );
      const h2 = new BigUint64Array(entryCount);
      const m2 = new Uint32Array(entryCount);
      order.forEach((from, to) => {
        h2[to] = hashes[from];
        m2[to] = metaIndex[from];
      });
      hashes.set(h2);
      metaIndex.set(m2);
    }
    const meta = new DataView(metaBytes.buffer, metaBytes.byteOffset, metaBytes.byteLength);
    return new HashFS(name, source, hashes, metaIndex, meta);
  }

  get entryCount() {
    return this.hashes.length;
  }

  /**
   * Position of a path in the sorted entry table, or -1.
   * @param {string} path
   */
  #find(path) {
    const target = cityHashPath(normalize(path));
    let lo = 0;
    let hi = this.hashes.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const h = this.hashes[mid];
      if (h === target) return mid;
      if (h < target) lo = mid + 1;
      else hi = mid - 1;
    }
    return -1;
  }

  /** @param {string} path */
  has(path) {
    return this.#find(path) !== -1;
  }

  /**
   * File (or directory listing) bytes, or null when the path does not exist.
   * @param {string} path
   * @returns {Promise<Uint8Array | null>}
   */
  async read(path) {
    const pos = this.#find(path);
    if (pos === -1) return null;
    const header = this.meta.getUint32(this.metaIndex[pos] * 4, true);
    const type = header >>> 24;
    if (type !== TYPE_FILE && type !== TYPE_DIR) {
      throw new Error(`${this.name}: ${path} no es un archivo plano (tipo ${type})`);
    }
    const q = (header & 0xffffff) * 4;
    const cs = this.meta.getUint32(q, true);
    const size = this.meta.getUint32(q + 4, true) & 0x0fffffff;
    const offset = this.meta.getUint32(q + 12, true);
    const storedSize = cs & 0x0fffffff;
    const data = await this.source.read(offset * 16, storedSize);
    return cs >>> 28 !== 0 && storedSize !== size ? inflate(data) : data;
  }

  /**
   * Contents of a directory: subdirectory names and file names (not full paths).
   * @param {string} path
   * @returns {Promise<{ dirs: string[], files: string[] } | null>}
   */
  async list(path) {
    const bytes = await this.read(path);
    if (!bytes) return null;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = dv.getUint32(0, true);
    const decoder = new TextDecoder();
    const dirs = [];
    const files = [];
    let pos = 4 + count;
    for (let i = 0; i < count; i++) {
      const len = bytes[4 + i];
      const name = decoder.decode(bytes.subarray(pos, pos + len));
      pos += len;
      if (name.startsWith('/')) dirs.push(name.slice(1));
      else files.push(name);
    }
    return { dirs: dirs.sort(), files: files.sort() };
  }

  /**
   * Every file under a directory, as full paths.
   * @param {string} [start]
   * @returns {AsyncGenerator<string>}
   */
  async *walk(start = '') {
    const base = normalize(start);
    const listing = await this.list(base);
    if (!listing) return;
    const join = (/** @type {string} */ n) => (base ? `${base}/${n}` : n);
    for (const f of listing.files) yield join(f);
    for (const d of listing.dirs) yield* this.walk(join(d));
  }
}
