// The game paints most parts from the same texture as the cabin: their UV islands sit in the free
// areas around it. Those are offered as one "general" texture; a part whose map lands on the
// cabin's needs a texture of its own.

/** Id of the shared texture slot. */
export const GENERAL_SLOT = 'general';

/** Share of a part's UV area that may land on the cabin's and still count as beside it. */
const OVERLAP_LIMIT = 0.08;

/** Side of the grid the UV maps are compared on. */
const GRID = 512;

/**
 * Cells of a GRID×GRID map covered by the UV triangles of `pieces`.
 * @param {import('./assemble.js').ModelPiece[]} pieces
 */
function coverage(pieces) {
  const mask = new Uint8Array(GRID * GRID);
  for (const { uvs, indices } of pieces) {
    if (!uvs) continue;
    const corner = (/** @type {number} */ i) => [
      uvs[indices[i] * 2] * GRID,
      uvs[indices[i] * 2 + 1] * GRID,
    ];
    for (let i = 0; i + 2 < indices.length; i += 3) {
      const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (!area) continue;
      // Barycentric sign test on cell centres; dividing by `area` makes either winding work.
      const side = (
        /** @type {number[]} */ p,
        /** @type {number[]} */ q,
        /** @type {number} */ x,
        /** @type {number} */ y,
      ) => ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) / area;
      const from = (/** @type {number} */ k) => Math.max(0, Math.floor(Math.min(a[k], b[k], c[k])));
      const to = (/** @type {number} */ k) =>
        Math.min(GRID - 1, Math.floor(Math.max(a[k], b[k], c[k])));
      for (let y = from(1); y <= to(1); y++) {
        for (let x = from(0); x <= to(0); x++) {
          const [px, py] = [x + 0.5, y + 0.5];
          if (side(a, b, px, py) >= 0 && side(b, c, px, py) >= 0 && side(c, a, px, py) >= 0) {
            mask[y * GRID + x] = 1;
          }
        }
      }
    }
  }
  return mask;
}

/**
 * Join the cabin's texture and those of the parts beside it. Reassigns `paintSlot` on the pieces.
 * A trailer is joined the same way around its body.
 * @param {import('./assemble.js').ModelPiece[]} pieces
 * @param {import('./assemble.js').TextureSlot[]} slots
 * @param {string} [base] slot the others join
 * @param {string} [shared] id of the joined slot
 * @returns {import('./assemble.js').TextureSlot[]} the general slot first, then the ones apart
 */
export function mergeGeneral(pieces, slots, base = 'cab', shared = GENERAL_SLOT) {
  const cabSlot = slots.find((s) => s.id === base);
  if (!cabSlot) return slots;
  const piecesOf = (/** @type {string} */ id) => pieces.filter((p) => p.paintSlot === id);
  const cab = coverage(piecesOf(base));

  const beside = slots.filter((slot) => {
    if (slot === cabSlot) return true;
    const mine = coverage(piecesOf(slot.id));
    let area = 0;
    let onCab = 0;
    for (let i = 0; i < mine.length; i++) {
      area += mine[i];
      onCab += mine[i] & cab[i];
    }
    return onCab <= area * OVERLAP_LIMIT;
  });

  const parts = beside.map((s) => s.id);
  for (const p of pieces) if (p.paintSlot && parts.includes(p.paintSlot)) p.paintSlot = shared;
  return [{ ...cabSlot, id: shared, parts }, ...slots.filter((s) => !beside.includes(s))];
}
