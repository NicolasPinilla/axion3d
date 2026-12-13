const COLORS = [
  '#e45f5f',
  '#e8a15a',
  '#e6d65c',
  '#7fcf7a',
  '#5cc7c0',
  '#5c93e0',
  '#8a6fe0',
  '#d56fc0',
];

/**
 * Reference texture: an 8x8 grid with cells A1-H8 and the slot name, so it is easy to see where
 * each part of a texture lands on the truck.
 * @param {string} label
 * @param {number} [size]
 * @returns {HTMLCanvasElement}
 */
export function makeUvGrid(label, size = 2048) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  const cell = size / 8;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = COLORS[(r + c) % 8];
      ctx.globalAlpha = (r + c) % 2 ? 0.55 : 0.8;
      ctx.fillRect(c * cell, r * cell, cell, cell);
    }
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = size / 512;
  for (let i = 0; i <= 8; i++) {
    ctx.beginPath();
    ctx.moveTo(i * cell, 0);
    ctx.lineTo(i * cell, size);
    ctx.moveTo(0, i * cell);
    ctx.lineTo(size, i * cell);
    ctx.stroke();
  }
  ctx.fillStyle = '#111';
  ctx.font = `bold ${cell / 3}px system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++)
      ctx.fillText('ABCDEFGH'[r] + (c + 1), c * cell + cell * 0.08, r * cell + cell * 0.5);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.78)';
  ctx.fillRect(0, 0, size, cell * 0.5);
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${cell / 3.2}px system-ui, sans-serif`;
  ctx.fillText(`${label}  ·  ARRIBA / TOP`, cell * 0.15, cell * 0.25);
  return canvas;
}
