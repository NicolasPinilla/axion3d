import { describe, expect, it } from 'vitest';
import { mergeGeneral } from './general.js';

/** A rectangle in UV space, as two triangles. */
const piece = (/** @type {string} */ group, /** @type {number} */ u0, /** @type {number} */ u1) =>
  /** @type {import('./assemble.js').ModelPiece} */ ({
    group,
    paintSlot: group,
    uvs: new Float32Array([u0, 0, u1, 0, u1, 1, u0, 1]),
    indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
  });
const slot = (/** @type {string} */ id) => ({ id, label: id, width: 4096, height: 4096 });

describe('mergeGeneral', () => {
  it('moves the cabin and the parts that do not cover it into one texture', () => {
    const pieces = [piece('cab', 0, 0.5), piece('mirror', 0.6, 0.8), piece('sideskirt', 0.2, 0.9)];
    const slots = mergeGeneral(pieces, [slot('cab'), slot('mirror'), slot('sideskirt')]);

    expect(slots.map((s) => s.id)).toEqual(['general', 'sideskirt']);
    expect(slots[0].parts).toEqual(['cab', 'mirror']);
    expect(pieces.map((p) => p.paintSlot)).toEqual(['general', 'general', 'sideskirt']);
  });

  it('tolerates a small overlap along the border', () => {
    const pieces = [piece('cab', 0, 0.5), piece('mirror', 0.48, 0.98)]; // 4 % on the cabin
    expect(mergeGeneral(pieces, [slot('cab'), slot('mirror')])).toHaveLength(1);
  });

  it('keeps a part apart when only one of its pieces lands on the cabin', () => {
    const pieces = [piece('cab', 0, 0.5), piece('mirror', 0.6, 0.7), piece('mirror', 0, 0.1)];
    const slots = mergeGeneral(pieces, [slot('cab'), slot('mirror')]);

    expect(slots.map((s) => s.id)).toEqual(['general', 'mirror']);
    expect(pieces.map((p) => p.paintSlot)).toEqual(['general', 'mirror', 'mirror']);
  });

  it('changes nothing when the cabin is not paintable', () => {
    const pieces = [piece('mirror', 0, 0.5)];
    expect(mergeGeneral(pieces, [slot('mirror')])).toEqual([slot('mirror')]);
    expect(pieces[0].paintSlot).toBe('mirror');
  });
});
