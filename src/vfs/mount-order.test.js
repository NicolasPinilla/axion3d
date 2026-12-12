import { describe, expect, it } from 'vitest';
import { isBaseArchive, mountOrder } from './mount-order.js';

describe('mountOrder', () => {
  it('puts base archives first and DLCs after, alphabetically, lowest priority first', () => {
    const input = [
      'dlc_volvo_fh_2024.scs',
      'def.scs',
      'dlc_balt.scs',
      'base.scs',
      'base_vehicle.scs',
    ];
    expect(mountOrder(input)).toEqual([
      'base.scs',
      'base_vehicle.scs',
      'def.scs',
      'dlc_balt.scs',
      'dlc_volvo_fh_2024.scs',
    ]);
  });

  it('keeps unknown archives after the known base ones and ignores non-scs files', () => {
    expect(mountOrder(['zzz.scs', 'readme.rtf', 'base.scs'])).toEqual(['base.scs', 'zzz.scs']);
  });

  it('does not mutate its input', () => {
    const input = ['dlc_b.scs', 'base.scs'];
    mountOrder(input);
    expect(input).toEqual(['dlc_b.scs', 'base.scs']);
  });
});

describe('isBaseArchive', () => {
  it('tells base game archives from DLCs', () => {
    expect(isBaseArchive('def.scs')).toBe(true);
    expect(isBaseArchive('base_vehicle.scs')).toBe(true);
    expect(isBaseArchive('dlc_volvo_fh_2024.scs')).toBe(false);
  });
});
