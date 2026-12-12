import { beforeAll, describe, expect, it } from 'vitest';
import { fakeGame, sii } from '../test-utils/fake-game.js';
import { loadLocale } from './locale.js';
import { loadTruckConfig } from './truck-config.js';

const T = 'def/vehicle/truck/volvo.fh_2024';
const unitFor = (/** @type {string} */ slot, /** @type {string} */ name) =>
  `${name}.volvo.fh_2024.${slot}`;
const acc = (
  /** @type {string} */ slot,
  /** @type {string} */ name,
  /** @type {Record<string, string | string[]>} */ props,
) =>
  sii('accessory_addon_data', unitFor(slot, name), {
    name: `@@${name}@@`,
    part_type: 'factory',
    ...props,
  });
const P = '/def/vehicle/truck/volvo.fh_2024';

const FILES = {
  [`${T}/data.sii`]: sii('accessory_truck_data', 'vehicle.volvo.fh_2024', {
    info: ['@@brand_volvo@@', '@@series_fh6@@'],
    fallback: ['chassis|4x2.sii', 'cabin|l2h1_aero.sii', 'engine|d13.sii'],
    defaults: [`${P}/accessory/s_mirror/shape1.sii`],
  }),
  [`${T}/chassis/4x2.sii`]: sii('accessory_chassis_data', '4x2.volvo.fh_2024.chassis', {
    name: '@@chassis_4x2@@',
    detail_model: '/vehicle/truck/volvo_fh_2021/chassis/chs_4x2.pmd',
    defaults: [`${P}/cabin/l2h1_aero.sii`, `${P}/accessory/sideskirt/stock_4x_cage.sii`],
  }),
  [`${T}/chassis/8x4.sii`]: sii('accessory_chassis_data', '8x4.volvo.fh_2024.chassis', {
    name: '@@chassis_8x4@@',
    detail_model: '/vehicle/truck/volvo_fh_2021/chassis/chs_8x4.pmd',
  }),
  [`${T}/cabin/l2h1_aero.sii`]: sii('accessory_cabin_data', 'l2h1_aero.volvo.fh_2024.cabin', {
    name: '@@cabin_l2h1@@',
    detail_model: '/vehicle/truck/volvo_fh_2024/cabin/sleeper_2024.pmd',
    suitable_for: ['4x2.volvo.fh_2024.chassis', '8x4.volvo.fh_2024.chassis'],
  }),
  [`${T}/cabin/l3h3_aero.sii`]: sii('accessory_cabin_data', 'l3h3_aero.volvo.fh_2024.cabin', {
    name: '@@cabin_xxl@@',
    detail_model: '/vehicle/truck/volvo_fh_2024/cabin/globe_xxl_aero_2024.pmd',
    variant: 'default',
    look: 'default',
    suitable_for: ['4x2.volvo.fh_2024.chassis'],
    defaults: [
      `${P}/chassis/4x2.sii`,
      `${P}/accessory/s_deflector/stock_gtxxl.sii`,
      `${P}/accessory/f_bumper/shape01_aero.sii`,
      `${P}/accessory/mirror/digital_aero.sii`,
    ],
  }),
  [`${T}/accessory/s_mirror/shape1.sii`]: acc('s_mirror', 'shape1', {
    exterior_model: '/vehicle/truck/x/s_mirror/shape1.pmd',
  }),
  [`${T}/accessory/sideskirt/stock_4x_cage.sii`]: acc('sideskirt', 'stock_4x_c', {
    exterior_model: '/vehicle/truck/x/sideskirt/x4_cage.pmd',
    suitable_for: ['4x2.volvo.fh_2024.chassis'],
  }),
  [`${T}/accessory/sideskirt/stock_4x_aero.sii`]: acc('sideskirt', 'stock_4x_a', {
    exterior_model: '/vehicle/truck/x/sideskirt/x4_aero.pmd',
    suitable_for: ['4x2.volvo.fh_2024.chassis'],
  }),
  [`${T}/accessory/s_deflector/stock_gtxxl.sii`]: acc('s_deflector', 'stock_gtxxl', {
    exterior_model: '/vehicle/truck/x/s_deflector/stock_xxl.pmd',
    suitable_for: ['l3h3_aero.volvo.fh_2024.cabin'],
  }),
  [`${T}/accessory/f_bumper/shape01_aero.sii`]: acc('f_bumper', 'stock_aero', {
    exterior_model: '/vehicle/truck/x/f_bumper/stock_aero.pmd',
    suitable_for: ['l3h3_aero.volvo.fh_2024.cabin', 'l2h1_aero.volvo.fh_2024.cabin'],
    defaults: [`${P}/accessory/f_intake_cab/stock_aero.sii`],
  }),
  [`${T}/accessory/f_intake_cab/stock_aero.sii`]: acc('f_intake_cab', 'stock_a', {
    exterior_model: '/vehicle/truck/x/f_intake_cab/paint_aero.pmd',
    suitable_for: ['l3h3_aero.volvo.fh_2024.cabin'],
  }),
  [`${T}/accessory/f_inlay_chs/painted.sii`]: acc('f_inlay_chs', 'paint_a', {
    exterior_model: '/vehicle/truck/x/f_inlay_chs/painted.pmd',
    suitable_for: ['stock_a.volvo.fh_2024.f_intake_cab'],
  }),
  [`${T}/accessory/mirror/digital_aero.sii`]: acc('mirror', 'cam_digi_a', {
    exterior_model: '/vehicle/truck/x/mirror/digital.pmd',
    interior_model: '/vehicle/truck/x/mirror/digital_int.pmd',
    suitable_for: ['l3h3_aero.volvo.fh_2024.cabin'],
    overrides: [`${P}/accessory/int_display/digital.sii`],
  }),
  [`${T}/accessory/int_display/digital.sii`]: sii(
    'accessory_addon_int_ui_data',
    unitFor('int_display', 'digital'),
    {
      name: '@@disp@@',
    },
  ),
  [`${T}/accessory/b_grill/painted.sii`]: sii(
    'accessory_addon_painted_data',
    unitFor('b_grill', 'painted'),
    {
      name: '@@grill@@',
      exterior_model: '/vehicle/truck/x/b_grill/painted.pmd',
    },
  ),
  [`${T}/accessory/flag_l/flag.sii`]: sii('physics_patch_data', unitFor('flag_l', 'flag'), {
    x: '1',
  }),
  [`${T}/accessory/broken/bad.sii`]: 'SiiNunit\n{\nt : n\n{\n@include "missing.sui"\n}\n}\n',
};

const LOCALE = {
  'locale/en_us/local.sii':
    'SiiNunit\n{\nlocalization_db : .localization\n{\n@include "loc.sui"\n}\n}\n',
  'locale/en_us/loc.sui': [
    ['cabin_xxl', 'Aero Globetrotter XXL'],
    ['chassis_4x2', '4x2'],
    ['stock_gtxxl', 'Painted'],
  ]
    .map(([k, v]) => `key[]: "${k}"\nval[]: "${v}"`)
    .join('\n'),
};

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
