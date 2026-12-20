/**
 * Sample livery shown on every paintable part until the user loads their own image, so the truck
 * looks painted instead of showing a debugging grid: faceted silver, after the facets of the emblem.
 * It is wrapped by the UV map of whatever truck is on screen, so no shape relies on where it lands.
 * @param {number} [size]
 * @returns {HTMLCanvasElement}
 */
export function makeExamplePaint(size = 2048) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  ctx.fillStyle = '#8f9bac';
  ctx.fillRect(0, 0, size, size);

  const tones = ['#e4e9ef', '#cbd5e1', '#a7b3c3', '#8a99ad', '#5b6878', '#39434f'];
  const n = 9;
  const step = size / n;
  /** A fixed scramble, so the picture is the same every time. @param {number} i @param {number} j @param {number} k */
  const noise = (i, j, k) => {
    const v = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  /** @param {number} i @param {number} j */
  const point = (i, j) => [
    i * step + (i % n ? (noise(i, j, 1) - 0.5) * step * 0.8 : 0),
    j * step + (j % n ? (noise(i, j, 2) - 0.5) * step * 0.8 : 0),
  ];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const [a, b, c, d] = [point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)];
      [
        [a, b, c],
        [a, c, d],
      ].forEach((corners, k) => {
        ctx.fillStyle = tones[Math.floor(noise(i, j, 3 + k) * tones.length)];
        ctx.beginPath();
        for (const [x, y] of corners) ctx.lineTo(x, y);
        ctx.fill();
      });
    }
  }
  return canvas;
}
