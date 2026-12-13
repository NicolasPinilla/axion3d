import { describe, expect, it } from 'vitest';
import { cellOf, pixelOf } from './uvmath.js';

describe('uvmath', () => {
  it('converts a UV coordinate to a pixel of the texture', () => {
    expect(pixelOf(0, 0, 4096, 4096)).toEqual({ x: 0, y: 0 });
    expect(pixelOf(0.5, 0.25, 4096, 2048)).toEqual({ x: 2048, y: 512 });
    expect(pixelOf(1, 1, 1024, 1024)).toEqual({ x: 1023, y: 1023 }); // clamped inside the image
    expect(pixelOf(-0.2, 1.4, 100, 100)).toEqual({ x: 0, y: 99 });
  });

  it('names the cell of the 8x8 grid: row letter from v, column number from u', () => {
    expect(cellOf(0, 0)).toBe('A1');
    expect(cellOf(0.99, 0.99)).toBe('H8');
    expect(cellOf(0.13, 0.5)).toBe('E2');
    expect(cellOf(1, 1)).toBe('H8');
    expect(cellOf(-1, -1)).toBe('A1');
  });
});
