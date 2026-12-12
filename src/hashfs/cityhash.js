// CityHash64 as used by SCS HashFS for path hashing.
// Short branches (<= 64 bytes) follow CityHash 1.0.3; the long branch (> 64 bytes) follows 1.1.x.
// Verified against dlc_volvo_fh_2024.scs: 3438/3438 files resolved (see docs/FORMATOS_ETS2.md §2).

const MASK = (1n << 64n) - 1n;
const K0 = 0xc3a5c85c97cb3127n;
const K1 = 0xb492b66fbe98f273n;
const K2 = 0x9ae16a3b2f90404fn;
const K3 = 0xc949d7c7509e6557n;
const KMUL = 0x9ddfea08eb382d69n;

const encoder = new TextEncoder();

/** @param {Uint8Array} s @param {number} i */
const fetch64 = (s, i) => new DataView(s.buffer, s.byteOffset, s.byteLength).getBigUint64(i, true);
/** @param {Uint8Array} s @param {number} i */
const fetch32 = (s, i) =>
  BigInt(new DataView(s.buffer, s.byteOffset, s.byteLength).getUint32(i, true));
/** @param {bigint} v @param {number} n */
const rotate = (v, n) => (n === 0 ? v : ((v >> BigInt(n)) | (v << BigInt(64 - n))) & MASK);
/** @param {bigint} v */
const shiftMix = (v) => v ^ (v >> 47n);

/** @param {bigint} u @param {bigint} v */
function hashLen16(u, v) {
  let a = ((u ^ v) * KMUL) & MASK;
  a ^= a >> 47n;
  let b = ((v ^ a) * KMUL) & MASK;
  b ^= b >> 47n;
  return (b * KMUL) & MASK;
}

/**
 * @param {bigint} w @param {bigint} x @param {bigint} y @param {bigint} z
 * @param {bigint} a @param {bigint} b
 * @returns {[bigint, bigint]}
 */
function weakHashLen32WithSeeds(w, x, y, z, a, b) {
  a = (a + w) & MASK;
  b = rotate((b + a + z) & MASK, 21);
  const c = a;
  a = (a + x + y) & MASK;
  b = (b + rotate(a, 44)) & MASK;
  return [(a + z) & MASK, (b + c) & MASK];
}

/** @param {Uint8Array} s @param {number} i @param {bigint} a @param {bigint} b */
const weakAt = (s, i, a, b) =>
  weakHashLen32WithSeeds(
    fetch64(s, i),
    fetch64(s, i + 8),
    fetch64(s, i + 16),
    fetch64(s, i + 24),
    a,
    b,
  );

/** @param {Uint8Array} s */
function hashLen0to16(s) {
  const n = s.length;
  const bn = BigInt(n);
  if (n > 8) {
    const a = fetch64(s, 0);
    const b = fetch64(s, n - 8);
    return hashLen16(a, rotate((b + bn) & MASK, n)) ^ b;
  }
  if (n >= 4) {
    const a = fetch32(s, 0);
    return hashLen16((bn + (a << 3n)) & MASK, fetch32(s, n - 4));
  }
  if (n > 0) {
    const a = BigInt(s[0]);
    const b = BigInt(s[n >> 1]);
    const c = BigInt(s[n - 1]);
    const y = (a + (b << 8n)) & 0xffffffffn;
    const z = (bn + (c << 2n)) & 0xffffffffn;
    return (shiftMix(((y * K2) ^ (z * K3)) & MASK) * K2) & MASK;
  }
  return K2;
}

/** @param {Uint8Array} s */
function hashLen17to32(s) {
  const n = s.length;
  const a = (fetch64(s, 0) * K1) & MASK;
  const b = fetch64(s, 8);
  const c = (fetch64(s, n - 8) * K2) & MASK;
  const d = (fetch64(s, n - 16) * K0) & MASK;
  return hashLen16(
    (rotate((a - b) & MASK, 43) + rotate(c, 30) + d) & MASK,
    (a + rotate(b ^ K3, 20) - c + BigInt(n)) & MASK,
  );
}

/** @param {Uint8Array} s */
function hashLen33to64(s) {
  const n = s.length;
  let z = fetch64(s, 24);
  let a = (fetch64(s, 0) + (BigInt(n) + fetch64(s, n - 16)) * K0) & MASK;
  let b = rotate((a + z) & MASK, 52);
  let c = rotate(a, 37);
  a = (a + fetch64(s, 8)) & MASK;
  c = (c + rotate(a, 7)) & MASK;
  a = (a + fetch64(s, 16)) & MASK;
  const vf = (a + z) & MASK;
  const vs = (b + rotate(a, 31) + c) & MASK;
  a = (fetch64(s, 16) + fetch64(s, n - 32)) & MASK;
  z = fetch64(s, n - 8);
  b = rotate((a + z) & MASK, 52);
  c = rotate(a, 37);
  a = (a + fetch64(s, n - 24)) & MASK;
  c = (c + rotate(a, 7)) & MASK;
  a = (a + fetch64(s, n - 16)) & MASK;
  const wf = (a + z) & MASK;
  const ws = (b + rotate(a, 31) + c) & MASK;
  const r = shiftMix(((vf + ws) * K2 + (wf + vs) * K0) & MASK);
  return (shiftMix((r * K0 + vs) & MASK) * K2) & MASK;
}

/** Long branch (n > 64), CityHash 1.1.x. @param {Uint8Array} s */
function hashLongV11(s) {
  const n = s.length;
  let x = fetch64(s, n - 40);
  let y = (fetch64(s, n - 16) + fetch64(s, n - 56)) & MASK;
  let z = hashLen16((fetch64(s, n - 48) + BigInt(n)) & MASK, fetch64(s, n - 24));
  let v = weakAt(s, n - 64, BigInt(n), z);
  let w = weakAt(s, n - 32, (y + K1) & MASK, x);
  x = (x * K1 + fetch64(s, 0)) & MASK;
  let remaining = (n - 1) & ~63;
  let i = 0;
  do {
    x = (rotate((x + y + v[0] + fetch64(s, i + 8)) & MASK, 37) * K1) & MASK;
    y = (rotate((y + v[1] + fetch64(s, i + 48)) & MASK, 42) * K1) & MASK;
    x ^= w[1];
    y = (y + v[0] + fetch64(s, i + 40)) & MASK;
    z = (rotate((z + w[0]) & MASK, 33) * K1) & MASK;
    v = weakAt(s, i, (v[1] * K1) & MASK, (x + w[0]) & MASK);
    w = weakAt(s, i + 32, (z + w[1]) & MASK, (y + fetch64(s, i + 16)) & MASK);
    [z, x] = [x, z];
    i += 64;
    remaining -= 64;
  } while (remaining !== 0);
  return hashLen16(
    (hashLen16(v[0], w[0]) + shiftMix(y) * K1 + z) & MASK,
    (hashLen16(v[1], w[1]) + x) & MASK,
  );
}

/**
 * CityHash64 of raw bytes, SCS flavour.
 * @param {Uint8Array} bytes
 * @returns {bigint}
 */
export function cityHash64(bytes) {
  const n = bytes.length;
  if (n <= 16) return hashLen0to16(bytes);
  if (n <= 32) return hashLen17to32(bytes);
  if (n <= 64) return hashLen33to64(bytes);
  return hashLongV11(bytes);
}

/**
 * Hash of a HashFS path (UTF-8, no leading slash; the root is the empty string).
 * @param {string} path
 * @returns {bigint}
 */
export function cityHashPath(path) {
  return cityHash64(encoder.encode(path));
}
