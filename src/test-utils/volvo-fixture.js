import { sii } from './fake-game.js';

// Small made-up truck that mirrors the shape of the real game data.
export const T = 'def/vehicle/truck/volvo.fh_2024';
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

export const FILES = {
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
    // some trucks (Renault T) name the model `model` instead of `detail_model`
    model: '/vehicle/truck/volvo_fh_2021/chassis/chs_8x4.pmd',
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

export const LOCALE = {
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
