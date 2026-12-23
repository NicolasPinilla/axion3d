// PMD v4 material lists, .mat files and the color approximation used for non-paintable parts.
import { decodeToken } from './pmg.js';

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
 * The variants of a model: which of its parts each one shows. A definition names the one it wants.
 * @param {Uint8Array} bytes a PMD v4
 * @returns {Map<string, boolean[]>} variant name to visibility, one flag per part
 */
export function parsePmdVariants(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u = (/** @type {number} */ o) => dv.getUint32(o, true);
  const [variants, parts, , size] = [16, 20, 24, 28].map(u);
  const [names, ranges, values, attribs] = [40, 44, 48, 52].map(u);
  const token = (/** @type {number} */ o) => decodeToken(dv.getBigUint64(o, true));
  /** @type {Map<string, boolean[]>} */
  const out = new Map();
  for (let v = 0; v < variants; v++) {
    const shown = Array.from({ length: parts }, (_, p) => {
      for (let a = u(ranges + p * 8); a < u(ranges + p * 8 + 4); a++) {
        const at = attribs + a * 16;
        if (token(at) === 'visible') return u(values + v * size + u(at + 12)) !== 0;
      }
      return true;
    });
    out.set(token(names + v * 8), shown);
  }
  return out;
}

/**
 * @typedef {{ effect: string, sources: string[], diffuse: number[] | null }} MatInfo
 */

/**
 * Effect and texture sources of a `.mat` text file.
 * @param {string} text
 * @returns {MatInfo}
 */
export function parseMat(text) {
  const effect = /effect\s*:\s*"([^"]+)"/.exec(text)?.[1] ?? '';
  const sources = [...text.matchAll(/source\s*:\s*"([^"]+)"/g)].map((m) => m[1]);
  const diffuse = /diffuse\s*:\s*\{\s*([\d.eE+-]+)\s*,\s*([\d.eE+-]+)\s*,\s*([\d.eE+-]+)/.exec(
    text,
  );
  return { effect, sources, diffuse: diffuse ? diffuse.slice(1, 4).map(Number) : null };
}

/**
 * @typedef {object} MaterialLook
 * @property {boolean} paintable the piece takes the user's skin (truckpaint effect)
 * @property {boolean} [altUv] the skin goes on the piece's second UV set
 * @property {boolean} skip not drawn (shadow helpers, dirt and similar overlays)
 * @property {boolean} overlay laid flat on another surface: reflective tape, plates, lettering
 * @property {boolean} tinted the model colors it vertex by vertex: red tape, orange side lamps
 * @property {string} color approximate color for non-paintable pieces
 * @property {number} opacity
 * @property {string | null} map base texture of the material, when it can be shown as is
 * @property {boolean} cutout the texture's alpha cuts the shape out (foliage, grilles, decals)
 * @property {boolean} glow light-emitting surface (lamps, light panels): added to what is behind
 * @property {boolean} metal bare metal, shiny
 * @property {number[] | null} tint diffuse color that multiplies the texture
 */

/**
 * Decide how to draw a piece from its material. Colors are a heuristic: real textures of
 * non-paintable parts are not read in v1.
 * @param {MatInfo | null} mat
 * @returns {MaterialLook}
 */
export function classifyMaterial(mat) {
  if (!mat)
    return {
      paintable: false,
      skip: false,
      overlay: false,
      tinted: false,
      color: '#777777',
      opacity: 1,
      map: null,
      cutout: false,
      glow: false,
      metal: false,
      tint: null,
    };
  const { effect } = mat;
  const s = mat.sources.join(' ');
  const overlay = /(decal|dif\.spec)\.over\b/.test(effect);
  const skip = !overlay && /shadowonly|fakeshadow|\.over\b|\.none\./.test(effect);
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
  const first = mat.sources[0] ?? '';
  // the tiling textures shared by every truck only make sense under the game's own shading
  const shared = first.includes('/share/textures/');
  const textured =
    !paintable && !skip && !/glass|weight/.test(effect) && first.endsWith('.tobj') && !shared;
  const cutout = overlay || /alpha|decal|tsa/.test(effect);
  const glow = /\blum\b|\.add\.(?!env)/.test(effect) && !/weight/.test(effect);
  const metal = /alu|metal|chrome/.test(s);
  return {
    paintable,
    altUv: effect.includes('altuv'),
    skip,
    overlay,
    tinted: overlay || effect.includes('lamp'),
    color,
    opacity,
    map: textured ? first : null,
    cutout,
    glow,
    metal,
    tint: textured ? mat.diffuse : null,
  };
}
