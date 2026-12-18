import { describe, expect, it } from 'vitest';
import { windOutward } from './winding.js';

const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
const towardsZ = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);

describe('windOutward', () => {
  it('keeps a triangle already wound towards its normals', () => {
    const indices = new Uint16Array([0, 1, 2]);
    expect(windOutward(positions, towardsZ, indices)).toBe(indices);
  });

  it('reverses a triangle wound against its normals', () => {
    const flipped = windOutward(positions, towardsZ, new Uint16Array([0, 2, 1]));
    expect([...flipped]).toEqual([0, 1, 2]);
  });

  it('decides by the majority so a piece is never half flipped', () => {
    const quad = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]);
    const normals = new Float32Array(12).map((_, i) => (i % 3 === 2 ? 1 : 0));
    const mostlyWrong = new Uint16Array([0, 2, 1, 1, 2, 3, 0, 1, 2]);
    expect([...windOutward(quad, normals, mostlyWrong)]).toEqual([0, 1, 2, 1, 3, 2, 0, 2, 1]);
  });

  it('leaves a piece without normals as it is', () => {
    const indices = new Uint16Array([0, 2, 1]);
    expect(windOutward(positions, new Float32Array(9), indices)).toBe(indices);
  });
});
