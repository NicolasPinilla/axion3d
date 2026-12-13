/**
 * Sample livery shown on every paintable part until the user loads their own image, so the truck
 * looks painted instead of showing a debugging grid. Drawn once and shared.
 * @param {number} [size]
 * @returns {HTMLCanvasElement}
 */
export function makeExamplePaint(size = 2048) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#16202b');
  grad.addColorStop(1, '#0a0f15');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.rotate(-Math.PI / 5);
  const stripes = [
    ['#2fb4c9', 0.05],
    ['#e8edf3', 0.012],
    ['#c2410c', 0.03],
  ];
  let offset = -size * 0.2;
  for (let i = 0; i < 14; i++) {
    const [color, w] = /** @type {[string, number]} */ (stripes[i % stripes.length]);
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.9;
    ctx.fillRect(-size, offset, size * 3, size * w);
    offset += size * (w + 0.075);
  }
  ctx.restore();

  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(248,250,252,0.95)';
  ctx.font = `700 ${size / 12}px system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  for (const y of [0.18, 0.5, 0.82]) ctx.fillText('AXION 3D', size / 2, size * y);
  return canvas;
}
