// GDeflate decoder (the compression the game uses for textures inside its archives).
//
// GDeflate is Deflate with its bits shuffled so that 32 lanes can read in parallel. The graphics
// card does that in lockstep; here the 32 lanes are walked one after another in the same rounds,
// which gives the same bytes. Format reference: Microsoft DirectStorage, GDeflate/README.md and
// its shader (Apache-2.0). Only the format is followed, none of its code is copied.

const LANES = 32;
const TILE = 65536;

const BASE_DIST = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049,
  3073, 4097, 6145, 8193, 12289, 16385, 24577, 32769, 49153,
];
const EXTRA_DIST = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
  14, 14,
];
// indexed by symbol - 256; symbol 285 carries a 16 bit length here, as in Deflate64
const BASE_LEN = [
  0, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131,
  163, 195, 227, 3, 0,
];
const EXTRA_LEN = [
  0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 16, 0,
];
const CODE_LENGTH_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

/**
 * Lookup table for canonical Huffman codes read least significant bit first.
 * Each entry is `symbol << 4 | length`; 0 marks a bit pattern that is no code.
 * @param {ArrayLike<number>} lengths code length of each symbol, 0 for unused
 * @param {number} count
 */
function huffman(lengths, count) {
  let maxLen = 1;
  const perLength = new Uint16Array(16);
  for (let i = 0; i < count; i++) {
    perLength[lengths[i]]++;
    if (lengths[i] > maxLen) maxLen = lengths[i];
  }
  perLength[0] = 0;
  const next = new Uint16Array(17);
  for (let len = 1; len <= 15; len++) next[len + 1] = (next[len] + perLength[len]) << 1;
  const table = new Uint32Array(1 << maxLen);
  for (let sym = 0; sym < count; sym++) {
    const len = lengths[sym];
    if (!len) continue;
    let code = next[len]++;
    let reversed = 0;
    for (let b = 0; b < len; b++, code >>= 1) reversed = (reversed << 1) | (code & 1);
    for (let at = reversed; at < table.length; at += 1 << len) table[at] = (sym << 4) | len;
  }
  return { table, mask: table.length - 1 };
}

const FIXED_LIT = (() => {
  const lens = new Uint8Array(288);
  for (let i = 0; i < 288; i++) lens[i] = i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8;
  return huffman(lens, 288);
})();
const FIXED_DIST = huffman(new Uint8Array(32).fill(5), 32);

/** The 32 interleaved bit streams of one tile. */
class Lanes {
  /** @param {DataView} data @param {number} start */
  constructor(data, start) {
    this.data = data;
    this.next = start + LANES * 4; // the shared read pointer
    this.lo = new Uint32Array(LANES);
    this.hi = new Uint32Array(LANES);
    this.count = new Int32Array(LANES).fill(32);
    for (let t = 0; t < LANES; t++) this.lo[t] = data.getUint32(start + t * 4, true);
  }

  /** Remove `n` (1 to 31) bits of a lane and, if it is running low, give it the next word. */
  eat(/** @type {number} */ t, /** @type {number} */ n) {
    if (n === 0) return;
    this.lo[t] = (this.lo[t] >>> n) | (this.hi[t] << (32 - n));
    this.hi[t] >>>= n;
    const left = (this.count[t] -= n);
    if (left < 32) {
      const word = this.data.getUint32(this.next, true);
      this.next += 4;
      this.lo[t] |= word << left;
      if (left > 0) this.hi[t] |= word >>> (32 - left);
      else this.hi[t] = word;
      this.count[t] = left + 32;
    }
  }
}

/**
 * Lanes that read past the end of what they should decode see garbage, so a bit pattern that is
 * no code is not an error here: a wrong stream shows up as a wrong output size instead.
 * @param {Lanes} lanes @param {number} t @param {{ table: Uint32Array, mask: number }} code
 */
function decodeSymbol(lanes, t, code) {
  return code.table[lanes.lo[t] & code.mask] || 1;
}

/**
 * @param {Lanes} lanes
 * @param {{ table: Uint32Array, mask: number }} lit
 * @param {{ table: Uint32Array, mask: number }} dist
 * @param {Uint8Array} out
 * @param {number} start where this block writes
 * @returns {number} where the next block writes
 */
function compressedBlock(lanes, lit, dist, out, start) {
  const sym = new Int32Array(LANES);
  const len = new Int32Array(LANES);
  const value = new Int32Array(LANES);
  const length = new Int32Array(LANES);
  const offset = new Int32Array(LANES);
  const byte = new Int32Array(LANES);
  /** lanes holding a match whose distance is read in this round */
  const copy = new Uint8Array(LANES);
  /** lanes that look past the end of the block */
  const oob = new Uint8Array(LANES);
  let dst = start;

  /** One symbol per lane: a distance for lanes with a pending match, else a literal or length. */
  const decode = (/** @type {boolean} */ final) => {
    let eob = -1;
    for (let t = 0; t < LANES; t++) {
      const distance = final || copy[t] === 1;
      const e = decodeSymbol(lanes, t, distance ? dist : lit);
      sym[t] = e >> 4;
      len[t] = e & 15;
      if (eob < 0 && !distance && sym[t] === 256) eob = t;
    }
    for (let t = 0; t < LANES; t++) oob[t] = eob >= 0 && t > eob ? 1 : 0;
    return eob;
  };

  /** Value of each symbol, then every lane eats its bits, in lane order. */
  const translate = (/** @type {boolean} */ final) => {
    const bits = lanes.lo.slice();
    for (let t = 0; t < LANES; t++) {
      const isDist = copy[t] === 1;
      let n;
      if (isDist) {
        n = EXTRA_DIST[sym[t]] ?? 0;
        value[t] = (BASE_DIST[sym[t]] ?? 1) + ((bits[t] >>> len[t]) & ((1 << n) - 1));
      } else if (sym[t] >= 256) {
        n = EXTRA_LEN[sym[t] - 256] ?? 0;
        value[t] = (BASE_LEN[sym[t] - 256] ?? 0) + ((bits[t] >>> len[t]) & ((1 << n) - 1));
      } else {
        n = 0;
        value[t] = 1;
      }
      if (isDist || (!final && !oob[t])) lanes.eat(t, len[t] + n);
    }
  };

  /** Put the previous round's literals and matches in the output. */
  const write = () => {
    for (let t = 0; t < LANES; t++) {
      if (!copy[t] && length[t] !== 0) out[dst + offset[t]] = byte[t];
    }
    for (let t = 0; t < LANES; t++) {
      if (!copy[t]) continue;
      const to = dst + offset[t];
      const back = value[t];
      if (back > to) throw new Error('GDeflate: distancia fuera de rango');
      for (let i = 0; i < length[t]; i++) out[to + i] = out[to + i - back];
    }
    dst += offset[LANES - 1] + length[LANES - 1];
  };

  /** Where this round's literals and matches go, and which lanes now wait for a distance. */
  const plan = () => {
    let sum = 0;
    for (let t = 0; t < LANES; t++) {
      length[t] = copy[t] || oob[t] ? 0 : value[t];
      offset[t] = sum;
      sum += length[t];
    }
    for (let t = 0; t < LANES; t++) {
      copy[t] = sym[t] > 256 ? 1 : 0;
      byte[t] = sym[t];
    }
  };

  let eob = decode(false);
  translate(false);
  plan();
  while (eob < 0) {
    eob = decode(false);
    translate(false);
    write();
    plan();
  }
  // last round: the matches still waiting for their distance
  for (let t = 0; t < LANES; t++) if (oob[t]) copy[t] = 0;
  decode(true);
  translate(true);
  write();
  return dst;
}

/**
 * Code lengths of a dynamic block, read 32 symbols per round.
 * @param {Lanes} lanes
 * @param {number} hlit
 * @param {number} hdist
 * @param {number} hclen
 */
function readCodeLengths(lanes, hlit, hdist, hclen) {
  const clens = new Uint8Array(19);
  for (let t = 0; t < hclen; t++) {
    clens[CODE_LENGTH_ORDER[t]] = lanes.lo[t] & 7;
    lanes.eat(t, 3);
  }
  const code = huffman(clens, 19);
  const total = hlit + hdist;
  const lengths = new Uint8Array(total + 140);
  const sym = new Int32Array(LANES);
  const size = new Int32Array(LANES);
  const extra = new Int32Array(LANES);
  const codeLen = new Int32Array(LANES);
  const bitsUsed = new Int32Array(LANES);
  const base = [1, 3, 3, 11];
  const xlen = [0, 2, 3, 7];
  let at = 0;
  let last = 0;
  do {
    for (let t = 0; t < LANES; t++) {
      const bits = lanes.lo[t];
      const entry = decodeSymbol(lanes, t, code);
      sym[t] = entry >> 4;
      const idx = sym[t] <= 15 ? 0 : sym[t] - 15;
      extra[t] = xlen[idx];
      bitsUsed[t] = (entry & 15) + xlen[idx];
      size[t] = base[idx] + ((bits >>> (entry & 15)) & ((1 << xlen[idx]) - 1));
    }
    let lastNon16 = -1;
    for (let t = 0; t < LANES; t++) {
      if (sym[t] === 16) codeLen[t] = lastNon16 < 0 ? last : codeLen[lastNon16];
      else {
        codeLen[t] = sym[t] > 16 ? 0 : sym[t];
        lastNon16 = t;
      }
    }
    last = codeLen[LANES - 1];
    let pos = at;
    for (let t = 0; t < LANES; t++) {
      if (pos < total) {
        if (codeLen[t] !== 0) lengths.fill(codeLen[t], pos, Math.min(pos + size[t], total));
        lanes.eat(t, bitsUsed[t]);
      }
      pos += size[t];
    }
    at = pos;
  } while (at < total);
  const dist = new Uint8Array(32);
  dist.set(lengths.subarray(hlit, hlit + hdist));
  return { lit: huffman(lengths, hlit), dist: huffman(dist, 32) };
}

/**
 * One 64 KiB tile: the blocks of a Deflate stream, with their bits shuffled.
 * @param {DataView} data
 * @param {number} start byte where the tile's words begin
 * @param {Uint8Array} out whole output
 * @param {number} outStart
 * @param {number} outSize bytes the tile must end up with
 */
function decodeTile(data, start, out, outStart, outSize) {
  const lanes = new Lanes(data, start);
  const tile = out.subarray(outStart, outStart + outSize);
  let dst = 0;
  let done = false;
  while (!done) {
    const header = lanes.lo[0];
    done = (header & 1) === 1;
    const type = (header >>> 1) & 3;
    lanes.eat(0, 3);
    if (type === 2) {
      const hlit = ((header >>> 3) & 31) + 257;
      const hdist = ((header >>> 8) & 31) + 1;
      const hclen = ((header >>> 13) & 15) + 4;
      lanes.eat(0, 14);
      const { lit, dist } = readCodeLengths(lanes, hlit, hdist, hclen);
      dst = compressedBlock(lanes, lit, dist, tile, dst);
    } else if (type === 1) {
      dst = compressedBlock(lanes, FIXED_LIT, FIXED_DIST, tile, dst);
    } else if (type === 0) {
      const size = lanes.lo[0] & 0xffff;
      lanes.eat(0, 16);
      for (let i = 0; i < size; i += LANES) {
        const n = Math.min(LANES, size - i);
        for (let t = 0; t < n; t++) {
          tile[dst + i + t] = lanes.lo[t] & 0xff;
          lanes.eat(t, 8);
        }
      }
      dst += size;
    } else {
      throw new Error('GDeflate: bloque no válido');
    }
  }
  if (dst !== outSize)
    throw new Error(`GDeflate: el bloque dio ${dst} bytes y se esperaban ${outSize}`);
}

/**
 * @param {Uint8Array} bytes a GDeflate stream (tile header, tile table and tiles)
 * @returns {Uint8Array} the uncompressed bytes
 */
export function gdeflate(bytes) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes[0] !== 4 || bytes[1] !== 0xfb) throw new Error('No es un flujo GDeflate');
  const tiles = data.getUint16(2, true);
  const lastTile = (data.getUint32(4, true) >>> 2) & 0x3ffff;
  const total = tiles * TILE - (lastTile === 0 ? 0 : TILE - lastTile);
  const out = new Uint8Array(total);
  const table = 8;
  const body = table + tiles * 4;
  for (let i = 0; i < tiles; i++) {
    const from = i > 0 ? data.getUint32(table + i * 4, true) : 0;
    const to =
      i < tiles - 1
        ? data.getUint32(table + (i + 1) * 4, true)
        : from + data.getUint32(table, true);
    const outSize = i < tiles - 1 || lastTile === 0 ? TILE : lastTile;
    if (to - from === outSize) out.set(bytes.subarray(body + from, body + to), i * TILE);
    else decodeTile(data, body + from, out, i * TILE, outSize);
  }
  return out;
}
