import { describe, expect, it } from 'vitest';
import { matchSlot, pending } from './watch.js';

const slots = [
  { id: 'general', parts: ['cab', 'f_light_chs'] },
  { id: 'f_fender' },
  { id: 'f_fender_chs' },
];

describe('matchSlot', () => {
  it('takes the slot name, also with the names the app downloads', () => {
    expect(matchSlot('general.png', slots)).toBe('general');
    expect(matchSlot('Cab.JPG', slots)).toBe('general');
    expect(matchSlot('cab_uv_4096x4096.png', slots)).toBe('general');
    expect(matchSlot('axion3d_volvo.fh_2024_general_uv_8192x8192 (1).png', slots)).toBe('general');
    expect(matchSlot('mi-skin-general.webp', slots)).toBe('general');
  });

  it('keeps a picture named for the trailer off the truck', () => {
    const general = [{ id: 'general' }];
    expect(matchSlot('trailer_general.png', general)).toBeNull();
    expect(matchSlot('trailer_general.png', [...general, { id: 'trailer_general' }])).toBe(
      'trailer_general',
    );
  });

  it('prefers the longest slot and ignores names that only contain one', () => {
    expect(matchSlot('f_fender_chs.png', slots)).toBe('f_fender_chs');
    expect(matchSlot('cabecera.png', slots)).toBeNull();
    expect(matchSlot('boceto.png', slots)).toBeNull();
  });
});

describe('pending', () => {
  const file = (/** @type {string} */ name, /** @type {number} */ lastModified, size = 10) => ({
    name,
    lastModified,
    size,
  });

  it('loads what is new or saved again, oldest first so the newest wins', () => {
    const files = [file('general.png', 5), file('cab.png', 2)];
    const first = pending(files, slots, new Map(), new Map());
    expect(first.map((p) => p.file.name)).toEqual(['cab.png', 'general.png']);

    const done = new Map(first.map((p) => [p.file.name, p.key]));
    expect(pending(files, slots, done, new Map())).toEqual([]);
    const saved = [file('general.png', 9), files[1]];
    expect(pending(saved, slots, done, new Map()).map((p) => p.slot)).toEqual(['general']);
  });

  it('follows the slot chosen by hand and skips slots the truck does not have', () => {
    const files = [file('boceto.png', 1), file('cab.png', 1)];
    const chosen = new Map([
      ['boceto.png', 'general'],
      ['cab.png', ''],
    ]);
    expect(pending(files, slots, new Map(), chosen).map((p) => p.slot)).toEqual(['general']);
    expect(pending(files, [{ id: 'chassis' }], new Map(), chosen)).toEqual([]);
  });
});
