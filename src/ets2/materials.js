// PMD v4 material lists, .mat files and the color approximation used for non-paintable parts.

/**
 * Material paths referenced by a PMD v4 (`/material/...mat` or `/automat/xx/<hash>.mat`).
 * @param {Uint8Array} bytes
 * @returns {string[]}
 */
export function parsePmdMaterials(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = dv.getUint32(0, true);
  if (version !== 4) throw new Error(`Versión de PMD no soportada: ${version}`);
  const count = dv.getUint32(4, true);
  const tableOffset = dv.getUint32(56, true);
  const decoder = new TextDecoder();
  const out = [];
  for (let i = 0; i < count; i++) {
    const start = dv.getUint32(tableOffset + i * 4, true);
    let end = start;
    while (end < bytes.length && bytes[end] !== 0) end++;
    out.push(decoder.decode(bytes.subarray(start, end)));
  }
  return out;
}

/**
 * @typedef {{ effect: string, sources: string[] }} MatInfo
 */

/**
 * Effect and texture sources of a `.mat` text file.
 * @param {string} text
 * @returns {MatInfo}
 */
export function parseMat(text) {
  const effect = /effect\s*:\s*"([^"]+)"/.exec(text)?.[1] ?? '';
  const sources = [...text.matchAll(/source\s*:\s*"([^"]+)"/g)].map((m) => m[1]);
  return { effect, sources };
}

/**
 * @typedef {object} MaterialLook
 * @property {boolean} paintable the piece takes the user's skin (truckpaint effect)
 * @property {boolean} skip not drawn (shadow helpers, overlays)
 * @property {string} color approximate color for non-paintable pieces
 * @property {number} opacity
 */

/**
 * Decide how to draw a piece from its material. Colors are a heuristic: real textures of
 * non-paintable parts are not read in v1.
 * @param {MatInfo | null} mat
 * @returns {MaterialLook}
 */
export function classifyMaterial(mat) {
  if (!mat) return { paintable: false, skip: false, color: '#777777', opacity: 1 };
  const { effect } = mat;
  const s = mat.sources.join(' ');
  const skip = /shadowonly|fakeshadow|\.over\b/.test(effect);
  const paintable = effect.includes('truckpaint');
  /** @type {[string, number]} */
  let [color, opacity] = ['#777777', 1];
  if (effect.includes('glass') || s.includes('glass')) [color, opacity] = ['#8fb4c8', 0.35];
  else if (effect.includes('lamp')) color = '#e8eef5';
  else if (s.includes('rubber')) color = '#1a1a1c';
  else if (s.includes('gloss_black')) color = '#0e0e10';
  else if (s.includes('plastic')) color = '#2b2b2f';
  else if (s.includes('alu') || s.includes('metal')) color = '#9a9da3';
  else if (s.includes('chassis_base')) color = '#3b3d42';
  else if (s.includes('detail')) color = '#6e7178';
  else if (s.includes('jost')) color = '#55585e';
  return { paintable, skip, color, opacity };
}
