const CH = '\0' + '0123456789abcdefghijklmnopqrstuvwxyz_';

/**
 * Encode a name as an SCS token (base 38, least significant character first).
 * @param {string} name
 * @returns {bigint}
 */
export function encodeToken(name) {
  let v = 0n;
  for (let i = name.length - 1; i >= 0; i--) v = v * 38n + BigInt(CH.indexOf(name[i]));
  return v;
}

/**
 * Test helper: a tiny PMG v0x15 with one part, one piece and the given locators.
 * Vertices carry position, normal and `uvSets` sets of texture coordinates.
 * @param {{
 *   positions: number[][], normals?: number[][], uvSets?: number[][][], indices: number[],
 *   locators?: { name: string, pos: number[], quat?: number[] }[], material?: number,
 * }} spec
 * @returns {Uint8Array}
 */
export function buildPmg({
  positions,
  normals,
  uvSets = [],
  indices,
  locators = [],
  material = 0,
}) {
  const n = positions.length;
  const tw = uvSets.length;
  const stride = 12 + 12 + tw * 8;
  const HEADER = 112;
  const partOff = HEADER;
  const locOff = partOff + 24;
  const pieceOff = locOff + locators.length * 44;
  const vertOff = pieceOff + 100;
  const idxOff = vertOff + n * stride;
  const total = idxOff + indices.length * 2;
  const buf = new Uint8Array(total);
  const dv = new DataView(buf.buffer);

  buf[0] = 0x15;
  buf.set([0x67, 0x6d, 0x50], 1); // 'gmP'
  [1, 1, 0, 0, locators.length].forEach((v, i) => dv.setInt32(4 + i * 4, v, true));
  // skeleton, parts, locators, pieces, strings(off,size), vertices(off,size), indices(off,size)
  [0, partOff, locOff, pieceOff, 0, 0, vertOff, n * stride, idxOff, indices.length * 2].forEach(
    (v, i) => dv.setInt32(72 + i * 4, v, true),
  );

  dv.setBigUint64(partOff, encodeToken('body'), true);
  [1, 0, locators.length, 0].forEach((v, i) => dv.setInt32(partOff + 8 + i * 4, v, true));

  locators.forEach((l, i) => {
    const b = locOff + i * 44;
    dv.setBigUint64(b, encodeToken(l.name), true);
    l.pos.forEach((v, k) => dv.setFloat32(b + 8 + k * 4, v, true));
    dv.setFloat32(b + 20, 1, true);
    (l.quat ?? [1, 0, 0, 0]).forEach((v, k) => dv.setFloat32(b + 24 + k * 4, v, true));
  });

  dv.setInt32(pieceOff, indices.length, true); // edges
  dv.setInt32(pieceOff + 4, n, true); // verts
  dv.setUint32(pieceOff + 8, 0, true); // texcoord mask
  dv.setInt32(pieceOff + 12, tw, true);
  dv.setInt32(pieceOff + 16, material, true);
  // skeleton, pos, nrm, tex, col, fac, tan, bone idx, bone weight, index
  [-1, vertOff, vertOff + 12, tw ? vertOff + 24 : -1, -1, -1, -1, -1, -1, idxOff].forEach((v, i) =>
    dv.setInt32(pieceOff + 60 + i * 4, v, true),
  );

  for (let i = 0; i < n; i++) {
    const b = vertOff + i * stride;
    positions[i].forEach((v, k) => dv.setFloat32(b + k * 4, v, true));
    (normals?.[i] ?? [0, 1, 0]).forEach((v, k) => dv.setFloat32(b + 12 + k * 4, v, true));
    uvSets.forEach((set, s) =>
      set[i].forEach((v, k) => dv.setFloat32(b + 24 + s * 8 + k * 4, v, true)),
    );
  }
  indices.forEach((v, i) => dv.setUint16(idxOff + i * 2, v, true));
  return buf;
}
