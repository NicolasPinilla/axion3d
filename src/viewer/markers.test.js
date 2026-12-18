import { describe, expect, it } from 'vitest';
import { nextNumber, partKey, visibleMarkers } from './markers.js';

const setup = {
  truckId: 'renault.t',
  cabinId: 'sleeper',
  chassisId: '4x2',
  selection: new Map([['mirror', { file: 'def/x/mirror/m1.sii' }]]),
};
const marker = (/** @type {number} */ n, /** @type {string} */ group, /** @type {string} */ key) =>
  /** @type {import('./markers.js').Marker} */ ({ n, group, key });

describe('partKey', () => {
  it('names the exact part under each mount point', () => {
    expect(partKey(setup, 'cab')).toBe('renault.t|cab|sleeper');
    expect(partKey(setup, 'chassis')).toBe('renault.t|chassis|4x2');
    expect(partKey(setup, 'mirror')).toBe('def/x/mirror/m1.sii');
    expect(partKey(setup, 'sunshld')).toBe('');
  });
});

describe('visibleMarkers', () => {
  it('keeps the markers whose part is still mounted', () => {
    const markers = [
      marker(1, 'cab', 'renault.t|cab|sleeper'),
      marker(2, 'cab', 'renault.t|cab|high_sleeper'),
      marker(3, 'mirror', 'def/x/mirror/m1.sii'),
      marker(4, 'mirror', 'def/x/mirror/m2.sii'),
      marker(5, 'sunshld', 'def/x/sunshld/s1.sii'),
    ];
    expect(visibleMarkers(markers, setup).map((m) => m.n)).toEqual([1, 3]);
  });
});

describe('nextNumber', () => {
  it('never reuses a number that is still on screen or hidden', () => {
    expect(nextNumber([])).toBe(1);
    expect(nextNumber([marker(1, 'cab', 'a'), marker(4, 'cab', 'b')])).toBe(5);
  });
});
