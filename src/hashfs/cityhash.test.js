import { describe, expect, it } from 'vitest';
import { cityHash64, cityHashPath } from './cityhash.js';

// Vectors verified against a real dlc_volvo_fh_2024.scs (see docs/FORMATOS_ETS2.md §2).
/** @type {[string, bigint][]} */
const VECTORS = [
  ['', 0x9ae16a3b2f90404fn],
  ['vehicle', 0xe497caf834292cb1n],
  ['vehicle/truck', 0x3f51b27a18c19a45n],
  ['def/vehicle/truck/volvo.fh_2024/paint_job', 0x0cda76d6e794a03bn],
  ['vehicle/truck/volvo_fh_2024/cabin/globe_xxl_aero_2024.pmg', 0x5590d185b0e57bafn],
  // > 64 bytes: uses the CityHash 1.1 long branch
  ['vehicle/truck/volvo_fh_2024/accessory/sideskirt/x4_aero_radar_fh6.pmg', 0x30d7060c9062e139n],
];

describe('cityHash64', () => {
  it.each(VECTORS)('hashes %j', (path, expected) => {
    expect(cityHashPath(path)).toBe(expected);
  });

  it('accepts raw bytes and returns an unsigned 64-bit bigint', () => {
    const h = cityHash64(new TextEncoder().encode('vehicle'));
    expect(h).toBe(0xe497caf834292cb1n);
    expect(h >= 0n && h < 1n << 64n).toBe(true);
  });

  it('is deterministic around the 64/65 byte boundary', () => {
    const a = cityHashPath('x'.repeat(64));
    const b = cityHashPath('x'.repeat(65));
    expect(a).not.toBe(b);
    expect(cityHashPath('x'.repeat(65))).toBe(b);
  });
});
