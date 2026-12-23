// PMG v0x15: geometry of an ETS2 model. Layout documented in docs/FORMATOS_ETS2.md §3.

const TOKEN_CHARS = '\0' + '0123456789abcdefghijklmnopqrstuvwxyz_';

/**
 * Decode an SCS token (base 38, least significant character first).
 * @param {bigint} value
 * @returns {string}
 */
export function decodeToken(value) {
  let out = '';
  let v = value;
  while (v > 0n) {
    out += TOKEN_CHARS[Number(v % 38n)];
    v /= 38n;
  }
  return out;
}

/**
 * @typedef {object} PmgPart
 * @property {string} name
 * @property {number} pieceCount
 * @property {number} pieceIndex
 * @property {number} locatorCount
 * @property {number} locatorIndex
 *
 * @typedef {object} PmgLocator
 * @property {string} name
 * @property {number[]} position x, y, z (x right, y up, forward is -z)
 * @property {number} scale
 * @property {number[]} rotation quaternion as w, x, y, z
 *
 * @typedef {object} PmgPiece
 * @property {number} index
 * @property {number} indexCount number of indices (three per triangle)
 * @property {number} vertexCount
 * @property {number} uvSetCount
 * @property {number} material index into the PMD material list
 * @property {{ pos: number, nrm: number, tex: number, col: number, fac: number, tan: number, boneIdx: number, boneWeight: number, idx: number }} offsets absolute byte offsets (-1 when absent)
 *
 * @typedef {{ parts: PmgPart[], locators: PmgLocator[], pieces: PmgPiece[], bytes: Uint8Array }} Pmg
 */

/**
 * @param {Uint8Array} bytes
 * @returns {Pmg}
 */
export function parsePmg(bytes) {
  if (bytes.length < 112 || bytes[1] !== 0x67 || bytes[2] !== 0x6d || bytes[3] !== 0x50) {
    throw new Error('El archivo no es un modelo PMG');
  }
  if (bytes[0] !== 0x15) throw new Error(`Versión de PMG no soportada: 0x${bytes[0].toString(16)}`);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const pieceCount = dv.getInt32(4, true);
  const partCount = dv.getInt32(8, true);
  const locatorCount = dv.getInt32(20, true);
  const partsOffset = dv.getInt32(76, true);
  const locatorsOffset = dv.getInt32(80, true);
  const piecesOffset = dv.getInt32(84, true);

  /** @type {PmgPart[]} */
  const parts = [];
  for (let i = 0; i < partCount; i++) {
    const b = partsOffset + i * 24;
    parts.push({
      name: decodeToken(dv.getBigUint64(b, true)),
      pieceCount: dv.getInt32(b + 8, true),
      pieceIndex: dv.getInt32(b + 12, true),
      locatorCount: dv.getInt32(b + 16, true),
      locatorIndex: dv.getInt32(b + 20, true),
    });
  }

  /** @type {PmgLocator[]} */
  const locators = [];
  for (let i = 0; i < locatorCount; i++) {
    const b = locatorsOffset + i * 44;
    const f = (/** @type {number} */ o) => dv.getFloat32(b + o, true);
    locators.push({
      name: decodeToken(dv.getBigUint64(b, true)),
      position: [f(8), f(12), f(16)],
      scale: f(20),
      rotation: [f(24), f(28), f(32), f(36)],
    });
  }

  /** @type {PmgPiece[]} */
  const pieces = [];
  for (let i = 0; i < pieceCount; i++) {
    const b = piecesOffset + i * 100;
    const o = (/** @type {number} */ k) => dv.getInt32(b + 60 + k * 4, true);
    pieces.push({
      index: i,
      indexCount: dv.getInt32(b, true),
      vertexCount: dv.getInt32(b + 4, true),
      uvSetCount: dv.getInt32(b + 12, true),
      material: dv.getInt32(b + 16, true),
      offsets: {
        pos: o(1),
        nrm: o(2),
        tex: o(3),
        col: o(4),
        fac: o(5),
        tan: o(6),
        boneIdx: o(7),
        boneWeight: o(8),
        idx: o(9),
      },
    });
  }
  return { parts, locators, pieces, bytes };
}

/**
 * Parts to draw. Models ship duplicate parts for the UK (right-hand drive) variant, named `uk` or
 * ending in `_uk`; the default view uses the other ones.
 * @param {Pmg} pmg
 * @returns {PmgPart[]}
 */
export function visibleParts(pmg) {
  return pmg.parts.filter((p) => p.name !== 'uk' && !p.name.endsWith('_uk'));
}

/**
 * A wheel model carries both sides, as parts `l` and `r`: keep the one that faces out. Drawn
 * together, the dish of the other side covers the hub.
 * @template {{ pmg: Pmg }} M
 * @param {M} model
 * @param {number} outward where the outside of the wheel is in the model's own x axis
 * @returns {M}
 */
export function wheelSide(model, outward) {
  const other = outward < 0 ? 'r' : 'l';
  const parts = model.pmg.parts.filter((p) => p.name !== other);
  return { ...model, pmg: { ...model.pmg, parts } };
}

/**
 * A rim can say how far the tyre sits from where its model has it (`tire_shift`, negative is
 * outwards): move the tyre's mounting point by that much, or a deep rim sticks out of it.
 * @param {number[]} host rotation and position the wheel is hung with
 * @param {number} x side of the vehicle the wheel is on
 * @param {number} shift
 * @returns {number[]}
 */
export function shiftTyre(host, x, shift) {
  return host.map((v, i) => (i === 9 ? v - Math.sign(x) * shift : v));
}

/**
 * A model with only the parts of one variant. A coupled trailer also has its legs up, whatever the
 * variant says: the game swaps them when it couples.
 * @template {{ pmg: Pmg, variants?: Map<string, boolean[]> }} M
 * @param {M} model
 * @param {string} variant
 * @returns {M}
 */
export function variantOf(model, variant) {
  const shown = model.variants?.get(variant) ?? model.variants?.get('default');
  const parts = model.pmg.parts.filter((p, i) => {
    if (p.name === 'brace_on') return false;
    return p.name === 'brace_off' || (shown?.[i] ?? true);
  });
  return { ...model, pmg: { ...model.pmg, parts } };
}

/**
 * Pieces of the visible parts.
 * @param {Pmg} pmg
 * @returns {PmgPiece[]}
 */
export function visiblePieces(pmg) {
  return visibleParts(pmg).flatMap((part) =>
    pmg.pieces.slice(part.pieceIndex, part.pieceIndex + part.pieceCount),
  );
}

/**
 * Locators of the visible parts, in file order. A name can appear more than once (left/right
 * mirrors); lookups by name take the first one.
 * @param {Pmg} pmg
 * @returns {PmgLocator[]}
 */
export function visibleLocators(pmg) {
  return visibleParts(pmg).flatMap((part) =>
    pmg.locators.slice(part.locatorIndex, part.locatorIndex + part.locatorCount),
  );
}

/**
 * @typedef {object} PieceGeometry
 * @property {Float32Array} positions x, y, z per vertex
 * @property {Float32Array | null} normals
 * @property {Float32Array[]} uvSets one array of u, v pairs per texture-coordinate set
 * @property {Float32Array | null} colors r, g, b per vertex as a multiplier: 1 leaves the texture as
 * it is (stored as half intensity)
 * @property {Uint16Array} indices triangles
 */

/**
 * Read the vertex attributes and triangles of one piece. Attributes are interleaved, so the
 * stride is the total size of the attributes present.
 * @param {Pmg} pmg
 * @param {PmgPiece} piece
 * @returns {PieceGeometry}
 */
export function pieceGeometry(pmg, piece) {
  const { bytes } = pmg;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = piece.vertexCount;
  const o = piece.offsets;
  const tw = piece.uvSetCount;
  const present = [
    { off: o.pos, size: 12 },
    { off: o.nrm, size: 12 },
    { off: o.tan, size: 16 },
    { off: o.tex, size: tw * 8 },
    { off: o.col, size: 4 },
    { off: o.fac, size: 4 },
    { off: o.boneIdx, size: 4 },
    { off: o.boneWeight, size: 4 },
  ].filter((a) => a.off !== -1 && a.size > 0);
  const stride = present.reduce((s, a) => s + a.size, 0);

  /** @param {number} start @param {number} count */
  const floats = (start, count) => {
    const out = new Float32Array(n * count);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < count; k++)
        out[i * count + k] = dv.getFloat32(start + i * stride + k * 4, true);
    }
    return out;
  };

  const uvSets = [];
  for (let s = 0; s < tw; s++) uvSets.push(floats(o.tex + s * 8, 2));

  const indices = new Uint16Array(piece.indexCount);
  for (let i = 0; i < piece.indexCount; i++) indices[i] = dv.getUint16(o.idx + i * 2, true);

  return {
    positions: floats(o.pos, 3),
    normals: o.nrm === -1 ? null : floats(o.nrm, 3),
    uvSets,
    colors: o.col === -1 ? null : vertexColors(bytes, o.col, stride, n),
    indices,
  };
}

/** @param {Uint8Array} bytes @param {number} start @param {number} stride @param {number} count */
function vertexColors(bytes, start, stride, count) {
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++)
    for (let k = 0; k < 3; k++) out[i * 3 + k] = (bytes[start + i * stride + k] ?? 0) / 128;
  return out;
}

/**
 * The locators a part is fitted on: the first one named as its mount point, or else every variant
 * of that name, which some models write with the cabin family ("mirror_s"), in the plural
 * ("doorsteps") or numbered ("s_mirror1").
 * @template {{ name: string }} T
 * @param {T[]} locators
 * @param {string} slot
 * @returns {T[]}
 */
export function locatorsFor(locators, slot) {
  const exact = locators.find((l) => l.name === slot);
  if (exact) return [exact];
  // a name written twice is one place: fitting both would stack the part on itself
  return locators.filter(
    (l, i) =>
      l.name.startsWith(slot) &&
      /^(_[a-z]{1,2}|s|\d+)$/.test(l.name.slice(slot.length)) &&
      locators.findIndex((o) => o.name === l.name) === i,
  );
}
