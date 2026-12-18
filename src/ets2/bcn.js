// Pixel formats of the game's textures, turned into RGBA bytes. Format numbers are DXGI's.

/** @typedef {{ width: number, height: number, format: number, data: Uint8Array }} RawTexture */

/** The four colors of a BC1 block. @param {number} c0 @param {number} c1 @param {Uint8Array} out 16 bytes */
function bc1Palette(c0, c1, out) {
  /** @param {number} c @param {number} at */
  const put = (c, at) => {
    out[at] = (((c >> 11) & 31) * 255) / 31 + 0.5;
    out[at + 1] = (((c >> 5) & 63) * 255) / 63 + 0.5;
    out[at + 2] = ((c & 31) * 255) / 31 + 0.5;
    out[at + 3] = 255;
  };
  put(c0, 0);
  put(c1, 4);
  for (let k = 0; k < 3; k++) {
    if (c0 > c1) {
      out[8 + k] = (2 * out[k] + out[4 + k]) / 3 + 0.5;
      out[12 + k] = (out[k] + 2 * out[4 + k]) / 3 + 0.5;
    } else {
      out[8 + k] = (out[k] + out[4 + k]) / 2 + 0.5;
      out[12 + k] = 0;
    }
  }
  out[11] = 255;
  out[15] = c0 > c1 ? 255 : 0;
}

/**
 * BC1 / BC3 compressed levels. BC3 carries 4x4 blocks of alpha before each color block.
 * @param {RawTexture} t
 * @param {boolean} alpha
 */
function decodeBlocks({ width, height, data }, alpha) {
  const out = new Uint8ClampedArray(width * height * 4);
  const stride = alpha ? 16 : 8;
  const palette = new Uint8Array(16);
  const shades = new Uint8Array(8);
  const blocksX = Math.ceil(width / 4);
  const blocksY = Math.ceil(height / 4);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      const at = (by * blocksX + bx) * stride;
      let bits = 0n;
      if (alpha) {
        const a0 = data[at];
        const a1 = data[at + 1];
        shades[0] = a0;
        shades[1] = a1;
        if (a0 > a1) {
          for (let i = 2; i < 8; i++) shades[i] = ((8 - i) * a0 + (i - 1) * a1) / 7;
        } else {
          for (let i = 2; i < 6; i++) shades[i] = ((6 - i) * a0 + (i - 1) * a1) / 5;
          shades[6] = 0;
          shades[7] = 255;
        }
        for (let k = 0; k < 6; k++) bits |= BigInt(data[at + 2 + k]) << BigInt(8 * k);
      }
      const color = at + (alpha ? 8 : 0);
      bc1Palette(view.getUint16(color, true), view.getUint16(color + 2, true), palette);
      const indices = view.getUint32(color + 4, true);
      for (let i = 0; i < 16; i++) {
        const x = bx * 4 + (i & 3);
        const y = by * 4 + (i >> 2);
        if (x >= width || y >= height) continue;
        const p = ((indices >>> (2 * i)) & 3) * 4;
        const o = (y * width + x) * 4;
        out[o] = palette[p];
        out[o + 1] = palette[p + 1];
        out[o + 2] = palette[p + 2];
        out[o + 3] = alpha ? shades[Number((bits >> BigInt(3 * i)) & 7n)] : palette[p + 3];
      }
    }
  }
  return out;
}

/**
 * Four bytes per pixel in some channel order.
 * @param {RawTexture} t
 * @param {[number, number, number, number]} order source byte of red, green, blue, alpha
 */
function decodeRaw({ width, height, data }, order) {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    for (let k = 0; k < 4; k++) out[i * 4 + k] = order[k] < 0 ? 255 : data[i * 4 + order[k]];
  }
  return out;
}

/**
 * Bytes of one face of the largest level.
 * @param {{ width: number, height: number, format: number }} t
 */
export function faceBytes({ width, height, format }) {
  const blocks = Math.ceil(width / 4) * Math.ceil(height / 4);
  if (format === 71 || format === 72) return blocks * 8;
  if (format === 77 || format === 78) return blocks * 16;
  return width * height * 4;
}

/**
 * The six faces of a cube texture stored with a single level, one after another.
 * @param {RawTexture & { mips: number }} texture
 * @returns {Uint8Array[]}
 */
export function splitFaces(texture) {
  const size = faceBytes(texture);
  if (texture.mips !== 1 || texture.data.length < size * 6)
    throw new Error('La textura no es un cubo de un solo nivel');
  return Array.from({ length: 6 }, (_, i) => texture.data.subarray(i * size, (i + 1) * size));
}

/** Formats `decodeTexture` understands. */
export const SUPPORTED_FORMATS = [28, 29, 71, 72, 77, 78, 87, 88, 91, 93];

/**
 * @param {RawTexture} texture level 0 of a texture, as `Vfs.readTexture` returns it
 * @returns {Uint8ClampedArray} width * height RGBA bytes, rows from the top
 */
export function decodeTexture(texture) {
  switch (texture.format) {
    case 71:
    case 72:
      return decodeBlocks(texture, false);
    case 77:
    case 78:
      return decodeBlocks(texture, true);
    case 28:
    case 29:
      return decodeRaw(texture, [0, 1, 2, 3]);
    case 87:
    case 91:
      return decodeRaw(texture, [2, 1, 0, 3]);
    case 88:
    case 93:
      return decodeRaw(texture, [2, 1, 0, -1]);
    default:
      throw new Error(`Formato de textura no soportado: ${texture.format}`);
  }
}
