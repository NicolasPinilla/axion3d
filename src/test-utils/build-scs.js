import { deflateSync } from 'node:zlib';
import { cityHashPath } from '../hashfs/cityhash.js';

const enc = new TextEncoder();

/** @param {string} p */
const parentOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');

/** @param {number[]} a */
const u32 = (...a) => {
  const b = new Uint8Array(a.length * 4);
  const dv = new DataView(b.buffer);
  a.forEach((v, i) => dv.setUint32(i * 4, v, true));
  return b;
};

/** @param {Uint8Array[]} parts */
function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/**
 * Test helper: builds a tiny HashFS v2 archive in memory.
 * @param {Record<string, string | Uint8Array>} files path (no leading slash) -> content
 * @param {{ compress?: boolean }} [opts]
 * @returns {Uint8Array}
 */
export function buildScs(files, { compress = true } = {}) {
  /** @type {Map<string, { dirs: Set<string>, files: Set<string> }>} */
  const dirs = new Map([['', { dirs: new Set(), files: new Set() }]]);
  const ensureDir = (/** @type {string} */ d) => {
    if (dirs.has(d)) return;
    dirs.set(d, { dirs: new Set(), files: new Set() });
    ensureDir(parentOf(d));
    dirs.get(parentOf(d))?.dirs.add(d.slice(d.lastIndexOf('/') + 1));
  };
  /** @type {{ path: string, data: Uint8Array, type: number }[]} */
  const items = [];
  for (const [p, c] of Object.entries(files)) {
    ensureDir(parentOf(p));
    dirs.get(parentOf(p))?.files.add(p.slice(p.lastIndexOf('/') + 1));
    items.push({ path: p, data: typeof c === 'string' ? enc.encode(c) : c, type: 0x80 });
  }
  for (const [d, { dirs: sub, files: fl }] of dirs) {
    const names = [...[...sub].map((n) => '/' + n), ...fl].map((n) => enc.encode(n));
    const body = concat([u32(names.length), Uint8Array.from(names.map((n) => n.length)), ...names]);
    items.push({ path: d, data: body, type: 0x81 });
  }

  // Data region, 16-byte aligned, after the 44-byte header (padded to 48).
  let cursor = 48;
  const blocks = [];
  const metaPayloads = [];
  for (const it of items) {
    const packed = compress ? new Uint8Array(deflateSync(it.data)) : it.data;
    const useZlib = compress && packed.length !== it.data.length;
    const stored = useZlib ? packed : it.data;
    const pad = (16 - (cursor % 16)) % 16;
    cursor += pad;
    blocks.push(new Uint8Array(pad), stored);
    metaPayloads.push(
      u32((stored.length & 0x0fffffff) | ((useZlib ? 1 : 0) << 28), it.data.length, 0, cursor / 16),
    );
    cursor += stored.length;
  }
  const n = items.length;
  const headers = new Uint8Array(n * 4);
  const hdv = new DataView(headers.buffer);
  items.forEach((it, i) => hdv.setUint32(i * 4, (n + 4 * i) | (it.type << 24), true));
  const metaTable = new Uint8Array(deflateSync(concat([headers, ...metaPayloads])));

  const order = items
    .map((it, i) => ({ hash: cityHashPath(it.path), i }))
    .sort((a, b) => (a.hash < b.hash ? -1 : 1));
  const entries = new Uint8Array(n * 16);
  const edv = new DataView(entries.buffer);
  order.forEach(({ hash, i }, k) => {
    edv.setBigUint64(k * 16, hash, true);
    edv.setUint32(k * 16 + 8, i, true);
    edv.setUint16(k * 16 + 12, 1, true);
  });
  const entryTable = new Uint8Array(deflateSync(entries));

  const header = new Uint8Array(48);
  const dv = new DataView(header.buffer);
  header.set(enc.encode('SCS#'), 0);
  dv.setUint16(4, 2, true);
  header.set(enc.encode('CITY'), 8);
  dv.setUint32(12, n, true);
  dv.setUint32(16, entryTable.length, true);
  dv.setUint32(20, n, true);
  dv.setUint32(24, metaTable.length, true);
  dv.setBigUint64(28, BigInt(cursor), true);
  dv.setBigUint64(36, BigInt(cursor + entryTable.length), true);
  return concat([header, ...blocks, entryTable, metaTable]);
}
