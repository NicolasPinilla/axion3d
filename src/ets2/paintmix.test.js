import { describe, expect, it } from 'vitest';
import { colorToHex, hexToColor, mixPaint, parseColor } from './paintmix.js';

describe('colors', () => {
  it('reads (r, g, b) text and falls back when it is missing', () => {
    expect(parseColor('(0.5, 0.25, 1.000000)', [0, 0, 0])).toEqual([0.5, 0.25, 1]);
    expect(parseColor(undefined, [1, 1, 1])).toEqual([1, 1, 1]);
  });

  it('round trips a color through #rrggbb', () => {
    expect(colorToHex(hexToColor('#2fb4c9'))).toBe('#2fb4c9');
    expect(colorToHex([1, 1, 1])).toBe('#ffffff');
    expect(colorToHex([0, 0, 0])).toBe('#000000');
  });
});

describe('mixPaint', () => {
  const colors = {
    base: /** @type {[number, number, number]} */ ([1, 1, 1]),
    r: /** @type {[number, number, number]} */ ([1, 0, 0]),
    g: /** @type {[number, number, number]} */ ([0, 1, 0]),
    b: /** @type {[number, number, number]} */ ([0, 0, 1]),
  };

  it('paints each mask channel with its color and the rest with the base', () => {
    const mask = new Uint8ClampedArray([
      255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 0, 0, 0, 255,
    ]);
    const out = mixPaint(mask, 2, colors);
    expect([...out.subarray(0, 4)]).toEqual([255, 0, 0, 255]);
    expect([...out.subarray(4, 8)]).toEqual([0, 255, 0, 255]);
    expect([...out.subarray(8, 12)]).toEqual([0, 0, 255, 255]);
    expect([...out.subarray(12, 16)]).toEqual([255, 255, 255, 255]);
  });

  it('fills everything with the base color when there is no mask', () => {
    const out = mixPaint(null, 2, { ...colors, base: [0, 0, 0] });
    expect([...out.subarray(0, 4)]).toEqual([0, 0, 0, 255]);
  });
});
