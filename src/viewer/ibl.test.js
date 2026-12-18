import { describe, expect, it } from 'vitest';
import { cubeLookup, cubeToPanorama } from './ibl.js';

describe('cubeLookup', () => {
  it('finds the face each axis looks at, in the middle of it', () => {
    expect(cubeLookup(1, 0, 0)).toEqual([0, 0.5, 0.5]);
    expect(cubeLookup(-1, 0, 0)).toEqual([1, 0.5, 0.5]);
    expect(cubeLookup(0, 1, 0)).toEqual([2, 0.5, 0.5]);
    expect(cubeLookup(0, -1, 0)).toEqual([3, 0.5, 0.5]);
    expect(cubeLookup(0, 0, 1)).toEqual([4, 0.5, 0.5]);
    expect(cubeLookup(0, 0, -1)).toEqual([5, 0.5, 0.5]);
  });

  it('puts up at the top of a side face', () => {
    const [face, , v] = cubeLookup(0, 0.9, 1);
    expect(face).toBe(4);
    expect(v).toBeLessThan(0.1);
  });
});

describe('cubeToPanorama', () => {
  /** @param {number} value */
  const flat = (value) => new Uint8ClampedArray(4 * 4 * 4).fill(value);

  it('turns sRGB into linear light and lifts clipped lamps', () => {
    const faces = [flat(255), flat(255), flat(255), flat(255), flat(255), flat(255)];
    const out = cubeToPanorama(faces, 4, 8, 6);
    expect(out.length).toBe(8 * 4 * 4);
    expect(out[0]).toBeCloseTo(6);
    expect(out[3]).toBe(1);
  });

  it('keeps mid tones as they are', () => {
    const faces = Array.from({ length: 6 }, () => flat(128));
    expect(cubeToPanorama(faces, 4, 8)[0]).toBeCloseTo(0.2158, 3);
  });

  it('reads the floor from the bottom face in the first row', () => {
    const faces = Array.from({ length: 6 }, (_, i) => flat(i === 3 ? 128 : 0));
    const out = cubeToPanorama(faces, 4, 8);
    expect(out[0]).toBeGreaterThan(0.2);
    expect(out[out.length - 4]).toBe(0);
  });
});
