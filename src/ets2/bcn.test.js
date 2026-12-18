import { describe, expect, it } from 'vitest';
import { decodeTexture, splitFaces } from './bcn.js';

/** @param {number[]} bytes */
const raw = (bytes) => new Uint8Array(bytes);

describe('decodeTexture', () => {
  it('decodes a BC1 block: two colors and the two in between', () => {
    // c0 = pure red (5:6:5), c1 = pure blue, indices 0,1,2,3 on the first row
    const block = raw([0x00, 0xf8, 0x1f, 0x00, 0b11100100, 0, 0, 0]);
    const out = decodeTexture({ width: 4, height: 4, format: 72, data: block });
    expect([...out.subarray(0, 4)]).toEqual([255, 0, 0, 255]);
    expect([...out.subarray(4, 8)]).toEqual([0, 0, 255, 255]);
    expect([...out.subarray(8, 12)]).toEqual([170, 0, 85, 255]);
    expect([...out.subarray(12, 16)]).toEqual([85, 0, 170, 255]);
  });

  it('reads the alpha of a BC3 block', () => {
    const alpha = [200, 100, 0, 0, 0, 0, 0, 0]; // every pixel takes shade 0
    const color = [0xff, 0xff, 0xff, 0xff, 0, 0, 0, 0];
    const out = decodeTexture({ width: 4, height: 4, format: 78, data: raw([...alpha, ...color]) });
    expect([...out.subarray(0, 4)]).toEqual([255, 255, 255, 200]);
  });

  it('cuts a block that hangs over the picture', () => {
    const block = raw([0x00, 0xf8, 0x1f, 0x00, 0, 0, 0, 0]);
    const out = decodeTexture({ width: 2, height: 2, format: 71, data: block });
    expect(out.length).toBe(2 * 2 * 4);
    expect([...out.subarray(0, 4)]).toEqual([255, 0, 0, 255]);
  });

  it('reorders BGRA pixels and keeps X formats opaque', () => {
    const pixel = raw([10, 20, 30, 40]);
    expect([...decodeTexture({ width: 1, height: 1, format: 91, data: pixel })]).toEqual([
      30, 20, 10, 40,
    ]);
    expect([...decodeTexture({ width: 1, height: 1, format: 93, data: pixel })]).toEqual([
      30, 20, 10, 255,
    ]);
  });

  it('rejects a format it does not know', () => {
    expect(() => decodeTexture({ width: 4, height: 4, format: 98, data: raw([]) })).toThrow(/98/);
  });
});

describe('splitFaces', () => {
  it('cuts a single level cube into its six faces in order', () => {
    const data = new Uint8Array(6 * 8).map((_, i) => Math.floor(i / 8));
    const faces = splitFaces({ width: 4, height: 4, format: 72, mips: 1, data });
    expect(faces.map((f) => [f.length, f[0]])).toEqual([0, 1, 2, 3, 4, 5].map((i) => [8, i]));
  });

  it('refuses a cube with smaller levels, whose layout is not known', () => {
    const data = new Uint8Array(6 * 8 * 2);
    expect(() => splitFaces({ width: 4, height: 4, format: 72, mips: 2, data })).toThrow();
  });
});
