/**
 * Triangles of a piece wound so that their front side is the one its normals point to. The game's
 * models come wound the other way round to what three.js expects, so lit and mirror-like
 * surfaces were shaded from behind: dull in some parts and glaring in others.
 * Decided per piece, by majority, so a piece is never half flipped.
 * @param {Float32Array} positions x, y, z per vertex
 * @param {Float32Array} normals x, y, z per vertex
 * @param {Uint16Array} indices three per triangle
 * @returns {Uint16Array} `indices` itself when they already agree, otherwise a flipped copy
 */
export function windOutward(positions, normals, indices) {
  let vote = 0;
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i] * 3;
    const b = indices[i + 1] * 3;
    const c = indices[i + 2] * 3;
    const e1x = positions[b] - positions[a];
    const e1y = positions[b + 1] - positions[a + 1];
    const e1z = positions[b + 2] - positions[a + 2];
    const e2x = positions[c] - positions[a];
    const e2y = positions[c + 1] - positions[a + 1];
    const e2z = positions[c + 2] - positions[a + 2];
    const fx = e1y * e2z - e1z * e2y;
    const fy = e1z * e2x - e1x * e2z;
    const fz = e1x * e2y - e1y * e2x;
    const d =
      fx * (normals[a] + normals[b] + normals[c]) +
      fy * (normals[a + 1] + normals[b + 1] + normals[c + 1]) +
      fz * (normals[a + 2] + normals[b + 2] + normals[c + 2]);
    vote += Math.sign(d);
  }
  if (vote >= 0) return indices;
  const flipped = new Uint16Array(indices.length);
  for (let i = 0; i + 2 < indices.length; i += 3) {
    flipped[i] = indices[i];
    flipped[i + 1] = indices[i + 2];
    flipped[i + 2] = indices[i + 1];
  }
  return flipped;
}
