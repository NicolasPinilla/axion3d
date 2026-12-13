import { beforeAll, describe, expect, it } from 'vitest';
import { fakeGame } from '../test-utils/fake-game.js';
import { FILES, LOCALE } from '../test-utils/volvo-fixture.js';
import { loadLocale } from './locale.js';
import { loadTruckConfig } from './truck-config.js';

describe('loadTruckConfig', () => {
  /** @type {import('./truck-config.js').TruckConfig} */
  let config;
  beforeAll(async () => {
    const vfs = await fakeGame({ 'dlc_volvo_fh_2024.scs': FILES, 'locale.scs': LOCALE });
    config = await loadTruckConfig(vfs, await loadLocale(vfs), 'volvo.fh_2024');
  });

  it('reads cabins with id, unit, readable name, model and compatible chassis', () => {
    const xxl = config.cabins.find((c) => c.id === 'l3h3_aero');
    expect(xxl).toMatchObject({
      unit: 'l3h3_aero.volvo.fh_2024.cabin',
      name: 'Aero Globetrotter XXL',
      model: 'vehicle/truck/volvo_fh_2024/cabin/globe_xxl_aero_2024.pmd',
      variant: 'default',
      suitableFor: ['4x2.volvo.fh_2024.chassis'],
    });
    expect(config.cabins.map((c) => c.id)).toEqual(['l2h1_aero', 'l3h3_aero']);
  });

  it('reads chassis and the truck defaults and fallbacks', () => {
    expect(config.chassis.map((c) => c.id)).toEqual(['4x2', '8x4']);
    expect(config.chassis[0].name).toBe('4x2');
    expect(config.chassis[0].model).toBe('vehicle/truck/volvo_fh_2021/chassis/chs_4x2.pmd');
    expect(config.chassis[1].model).toBe('vehicle/truck/volvo_fh_2021/chassis/chs_8x4.pmd');
    expect(config.defaultChassisId).toBe('4x2');
    expect(config.defaultCabinId).toBe('l2h1_aero');
  });

  it('groups accessories by mount point and keeps their model paths', () => {
    expect([...config.accessoriesBySlot.keys()].sort()).toEqual(
      [
        'b_grill',
        'f_bumper',
        'f_inlay_chs',
        'f_intake_cab',
        'int_display',
        'mirror',
        's_deflector',
        's_mirror',
        'sideskirt',
      ].sort(),
    );
    const sd = config.accessoriesBySlot.get('s_deflector')?.[0];
    expect(sd).toMatchObject({
      id: 'stock_gtxxl',
      slot: 's_deflector',
      unit: 'stock_gtxxl.volvo.fh_2024.s_deflector',
      name: 'Painted',
      file: 'def/vehicle/truck/volvo.fh_2024/accessory/s_deflector/stock_gtxxl.sii',
      models: { exterior: 'vehicle/truck/x/s_deflector/stock_xxl.pmd' },
    });
    const mirror = config.accessoriesBySlot.get('mirror')?.[0];
    expect(mirror?.models.interior).toBe('vehicle/truck/x/mirror/digital_int.pmd');
    expect(mirror?.overrides).toEqual([
      'def/vehicle/truck/volvo.fh_2024/accessory/int_display/digital.sii',
    ]);
  });

  it('indexes accessories by file path and keeps only accessory units', () => {
    expect(
      config.accessoryByFile.get(
        'def/vehicle/truck/volvo.fh_2024/accessory/f_bumper/shape01_aero.sii',
      )?.id,
    ).toBe('stock_aero');
    expect(config.accessoryByFile.size).toBe(
      [...config.accessoriesBySlot.values()].reduce((n, l) => n + l.length, 0),
    );
    expect(config.accessoriesBySlot.has('flag_l')).toBe(false); // physics_patch_data is not an accessory
  });

  it('keeps going and records a warning when one file is broken', () => {
    expect(config.warnings.some((w) => w.includes('broken/bad.sii'))).toBe(true);
  });

  it('fails clearly for an unknown truck', async () => {
    const vfs = await fakeGame({ 'x.scs': { 'a.txt': 'a' }, 'locale.scs': LOCALE });
    await expect(loadTruckConfig(vfs, await loadLocale(vfs), 'nope')).rejects.toThrow(/nope/);
  });
});
