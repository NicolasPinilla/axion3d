/**
 * UV layout of a texture slot, drawn the way a skin author wants it: the islands of every piece
 * that uses the slot over an A1–H8 reference grid. The same canvas is what the user downloads
 * to paint over, so it is drawn at the texture's real size.
 */

const CELL_LETTERS = 'ABCDEFGH';

/**
 * @param {import('../ets2/assemble.js').ModelPiece[]} pieces every piece of the model
 * @param {{ id: string, label: string, width: number, height: number }} slot
 * @param {{ size?: number, guides?: boolean, overlay?: boolean, markers?: import('./markers.js').Marker[] }} [options]
 *   `size` overrides the canvas side (the slot is square in practice); `guides` draws the grid and
 *   labels (off for a clean template); `overlay` leaves the background clear; `markers` are the user's reference points on this texture
 * @returns {HTMLCanvasElement}
 */
export function drawUvTemplate(pieces, slot, options = {}) {
  const width = options.size ?? slot.width;
  const height = options.size ?? slot.height;
  const guides = options.guides ?? true;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  const unit = Math.max(1, Math.min(width, height) / 2048);

  if (!options.overlay) {
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, width, height);
  }

  if (guides) {
    ctx.strokeStyle = 'rgba(138,153,173,0.35)';
    ctx.lineWidth = unit;
    for (let i = 0; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo((i * width) / 8, 0);
      ctx.lineTo((i * width) / 8, height);
      ctx.moveTo(0, (i * height) / 8);
      ctx.lineTo(width, (i * height) / 8);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(138,153,173,0.55)';
    ctx.font = `600 ${Math.round(unit * 26)}px system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        ctx.fillText(
          `${CELL_LETTERS[r]}${c + 1}`,
          (c * width) / 8 + unit * 10,
          (r * height) / 8 + unit * 8,
        );
      }
    }
  }

  const mine = pieces.filter((p) => p.paintSlot === slot.id && p.uvs);
  ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(92,200,216,0.10)';
  ctx.strokeStyle = 'rgba(203,213,225,0.85)';
  ctx.lineWidth = Math.max(1, unit * 0.9);
  for (const piece of mine) {
    const uv = /** @type {Float32Array} */ (piece.uvs);
    const idx = piece.indices;
    ctx.beginPath();
    for (let i = 0; i + 2 < idx.length; i += 3) {
      const a = idx[i] * 2;
      const b = idx[i + 1] * 2;
      const c = idx[i + 2] * 2;
      ctx.moveTo(uv[a] * width, uv[a + 1] * height);
      ctx.lineTo(uv[b] * width, uv[b + 1] * height);
      ctx.lineTo(uv[c] * width, uv[c + 1] * height);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
  }

  for (const marker of options.markers ?? []) {
    drawMarker(ctx, marker, marker.u * width, marker.v * height, unit);
  }

  if (guides) {
    ctx.fillStyle = 'rgba(13,17,23,0.82)';
    ctx.fillRect(0, height - unit * 52, width, unit * 52);
    ctx.fillStyle = '#f8fafc';
    ctx.font = `600 ${Math.round(unit * 28)}px system-ui, sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `${slot.label}  ·  ${width}×${height}  ·  ARRIBA / TOP`,
      unit * 16,
      height - unit * 26,
    );
  }
  return canvas;
}

/**
 * A small dot exactly on the spot, with its number and name in small type beside it.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ n: number, label: string }} marker
 * @param {number} x
 * @param {number} y
 * @param {number} unit
 */
function drawMarker(ctx, marker, x, y, unit) {
  ctx.beginPath();
  ctx.arc(x, y, unit * 5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd23f';
  ctx.fill();
  ctx.lineWidth = unit * 1.5;
  ctx.strokeStyle = '#111';
  ctx.stroke();
  const text = marker.label ? `${marker.n} ${marker.label}` : String(marker.n);
  ctx.font = `700 ${Math.round(unit * 17)}px system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.lineWidth = unit * 3.5;
  ctx.strokeText(text, x + unit * 9, y);
  ctx.fillStyle = '#ffd23f';
  ctx.fillText(text, x + unit * 9, y);
  ctx.textAlign = 'start';
}
