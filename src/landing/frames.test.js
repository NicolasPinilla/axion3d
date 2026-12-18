import { describe, expect, it } from 'vitest';
import { loadOrder, neighbours, placement, visitTruck } from './frames.js';

describe('loadOrder', () => {
  it('lists every picture once, coarse pass first and the last one early', () => {
    const order = loadOrder(96);
    expect(order).toHaveLength(96);
    expect(new Set(order).size).toBe(96);
    expect(order.slice(0, 3)).toEqual([0, 95, 16]);
    expect(order.indexOf(8)).toBeGreaterThan(order.indexOf(80));
  });
});

describe('visitTruck', () => {
  const memory = () => {
    /** @type {Map<string, string>} */
    const kept = new Map();
    return {
      getItem: (/** @type {string} */ k) => kept.get(k) ?? null,
      setItem: (/** @type {string} */ k, /** @type {string} */ v) => void kept.set(k, v),
    };
  };

  it('opens each visit with the next truck, round and round', () => {
    const storage = memory();
    expect([1, 2, 3, 4, 5].map(() => visitTruck(storage, 4))).toEqual([0, 1, 2, 3, 0]);
  });

  it('starts over when the list got shorter or the memory is unreadable', () => {
    const storage = memory();
    storage.setItem('axion3d.landing.visit', '7');
    expect(visitTruck(storage, 3)).toBe(2);
    storage.setItem('axion3d.landing.visit', 'nonsense');
    expect(visitTruck(storage, 3)).toBe(0);
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(visitTruck(blocked, 3)).toBe(0);
    expect(visitTruck(null, 3)).toBe(0);
  });
});

describe('placement', () => {
  it('keeps the recorded framing: picture height is the stage height over the zoom', () => {
    const at = placement(1600, 900, 0);
    expect(at.height).toBeCloseTo(900 / 1.35);
    expect(at.width).toBeCloseTo(at.height * 2);
  });

  it('moves the truck aside on a wide screen once the steps start', () => {
    const top = placement(1600, 900, 0);
    const steps = placement(1600, 900, 0.5);
    expect(steps.x).toBeGreaterThan(top.x);
  });

  it('fits a narrow screen by its width', () => {
    expect(placement(390, 844, 0).width).toBeLessThan(placement(1600, 844, 0).width);
  });
});

describe('neighbours', () => {
  const at = (/** @type {number[]} */ loaded, /** @type {number} */ x) => {
    const frames = Array.from({ length: 10 }, (_, i) => (loaded.includes(i) ? {} : null));
    return neighbours(frames, x);
  };

  it('blends the loaded pictures around the position', () => {
    expect(at([0, 4, 9], 3)).toEqual({ a: 0, b: 4, t: 0.75 });
    expect(at([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 2.5)).toEqual({ a: 2, b: 3, t: 0.5 });
  });

  it('holds the nearest picture at the ends and when exactly on one', () => {
    expect(at([4], 1)).toEqual({ a: 4, b: 4, t: 0 });
    expect(at([4], 8)).toEqual({ a: 4, b: 4, t: 0 });
    expect(at([4, 6], 4)).toEqual({ a: 4, b: 4, t: 0 });
  });

  it('has nothing to show before any picture arrives', () => {
    expect(at([], 3)).toBeNull();
  });
});
