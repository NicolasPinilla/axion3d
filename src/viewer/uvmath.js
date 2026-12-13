/**
 * Pixel of a texture under a UV coordinate (v grows downward, as the textures are not flipped).
 * @param {number} u
 * @param {number} v
 * @param {number} width
 * @param {number} height
 */
export function pixelOf(u, v, width, height) {
  const clamp = (/** @type {number} */ n, /** @type {number} */ max) =>
    Math.min(max - 1, Math.max(0, Math.round(n)));
  return { x: clamp(u * width, width), y: clamp(v * height, height) };
}

/**
 * Cell of the 8x8 reference grid: letter A-H from v, number 1-8 from u.
 * @param {number} u
 * @param {number} v
 */
export function cellOf(u, v) {
  const idx = (/** @type {number} */ n) => Math.min(7, Math.max(0, Math.floor(n * 8)));
  return 'ABCDEFGH'[idx(v)] + (idx(u) + 1);
}
