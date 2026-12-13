import { beforeAll, describe, expect, it } from 'vitest';
import { fakeGame } from '../test-utils/fake-game.js';
import { FILES, LOCALE } from '../test-utils/volvo-fixture.js';
import { loadLocale } from './locale.js';
import { cabinsFor, defaultSetup, optionsBySlot } from './setup.js';
import { loadTruckConfig } from './truck-config.js';

describe('truck setup rules', () => {
  /** @type {import('./truck-config.js').TruckConfig} */
  let config;
  beforeAll(async () => {
    const vfs = await fakeGame({ 'dlc_volvo_fh_2024.scs': FILES, 'locale.scs': LOCALE });
    config = await loadTruckConfig(vfs, await loadLocale(vfs), 'volvo.fh_2024');
  });

  /** @param {Map<string, import('./truck-config.js').Accessory>} setup */
  const ids = (setup) => Object.fromEntries([...setup].map(([slot, a]) => [slot, a.id]));

  it('offers only the cabins that fit a chassis', () => {
    expect(cabinsFor(config, '4x2').map((c) => c.id)).toEqual(['l2h1_aero', 'l3h3_aero']);
    expect(cabinsFor(config, '8x4').map((c) => c.id)).toEqual(['l2h1_aero']);
    expect(cabinsFor(config, 'nope')).toEqual([]);
  });

  it('lists, per mount point, the accessories that fit the chosen cabin and chassis', () => {
    const options = optionsBySlot(config, 'l3h3_aero', '4x2');
    expect(options.get('s_deflector')?.map((a) => a.id)).toEqual(['stock_gtxxl']);
    expect(
      options
        .get('sideskirt')
        ?.map((a) => a.id)
        .sort(),
    ).toEqual(['stock_4x_a', 'stock_4x_c']);
    expect(options.get('b_grill')?.map((a) => a.id)).toEqual(['painted']); // no restriction = fits anything
    const other = optionsBySlot(config, 'l2h1_aero', '8x4');
    expect(other.has('s_deflector')).toBe(false);
    expect(other.has('sideskirt')).toBe(false);
  });

  it('only offers accessories that depend on another one once that one is mounted', () => {
    expect(optionsBySlot(config, 'l3h3_aero', '4x2').has('f_inlay_chs')).toBe(false);
    const withIntake = optionsBySlot(config, 'l3h3_aero', '4x2', [
      'stock_a.volvo.fh_2024.f_intake_cab',
    ]);
    expect(withIntake.get('f_inlay_chs')?.map((a) => a.id)).toEqual(['paint_a']);
  });

  it('builds the factory setup from truck, chassis and cabin defaults and their chains', () => {
    const setup = defaultSetup(config, 'l3h3_aero', '4x2');
    expect(ids(setup)).toEqual({
      s_mirror: 'shape1', // truck default
      sideskirt: 'stock_4x_c', // chassis default
      s_deflector: 'stock_gtxxl', // cabin default
      f_bumper: 'stock_aero', // cabin default
      f_intake_cab: 'stock_a', // default of the bumper
      mirror: 'cam_digi_a', // cabin default
      int_display: 'digital', // override of the mirror
    });
  });

  it('skips defaults that do not fit the chosen cabin', () => {
    const setup = defaultSetup(config, 'l2h1_aero', '4x2');
    expect(setup.has('s_deflector')).toBe(false);
    expect(setup.get('sideskirt')?.id).toBe('stock_4x_c');
  });

  it('rejects an unknown cabin or chassis', () => {
    expect(() => defaultSetup(config, 'nope', '4x2')).toThrow(/nope/);
    expect(() => defaultSetup(config, 'l3h3_aero', 'nope')).toThrow(/nope/);
  });
});
