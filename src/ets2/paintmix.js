// A paint job of the game: a mask whose red, green and blue areas each take a color, the rest
// being the base color. Colors in the game files are linear light, the picture is sRGB.

/** @typedef {[number, number, number]} Color linear red, green, blue, 0 to 1 */

/** @param {number} linear */
const encode = (linear) =>
  linear <= 0.0031308 ? linear * 12.92 : 1.055 * Math.pow(linear, 1 / 2.4) - 0.055;

/** Encoded value for each of 4096 steps of linear light. */
const ENCODED = Uint8ClampedArray.from({ length: 4097 }, (_, i) =>
  Math.round(encode(i / 4096) * 255),
);

/** @param {number} c 0..255 sRGB */
const decode = (c) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};

/** @param {Color} color @returns {string} #rrggbb */
export function colorToHex(color) {
  return `#${color.map((c) => ENCODED[Math.round(Math.min(1, Math.max(0, c)) * 4096)].toString(16).padStart(2, '0')).join('')}`;
}

/** @param {string} hex #rrggbb @returns {Color} */
export function hexToColor(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [decode((n >> 16) & 255), decode((n >> 8) & 255), decode(n & 255)];
}

/**
 * `(r, g, b)` text of a game file.
 * @param {string | undefined} text
 * @param {Color} fallback
 * @returns {Color}
 */
export function parseColor(text, fallback) {
  const m = /\(\s*([-\d.eE+]+)\s*,\s*([-\d.eE+]+)\s*,\s*([-\d.eE+]+)\s*\)/.exec(text ?? '');
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : fallback;
}

/**
 * Paint the mask with the colors of a paint job.
 * @param {Uint8ClampedArray | null} mask RGBA of the mask, or null for a single color
 * @param {number} size side of the square picture
 * @param {{ base: Color, r: Color, g: Color, b: Color }} colors
 * @returns {Uint8ClampedArray} RGBA, opaque
 */
export function mixPaint(mask, size, colors) {
  const out = new Uint8ClampedArray(size * size * 4);
  const steps = [colors.base, colors.r, colors.g, colors.b];
  for (let i = 0; i < size * size; i++) {
    const w = mask
      ? [0, mask[i * 4] / 255, mask[i * 4 + 1] / 255, mask[i * 4 + 2] / 255]
      : [1, 0, 0, 0];
    w[0] = mask ? Math.max(0, 1 - w[1] - w[2] - w[3]) : 1;
    for (let k = 0; k < 3; k++) {
      let v = 0;
      for (let c = 0; c < 4; c++) v += steps[c][k] * w[c];
      out[i * 4 + k] = ENCODED[Math.min(4096, Math.round(v * 4096))];
    }
    out[i * 4 + 3] = 255;
  }
  return out;
}
