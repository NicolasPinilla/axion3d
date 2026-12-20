import { describe, expect, it } from 'vitest';
import { loadLocale } from '../catalog/locale.js';
import { loadTruckConfig } from '../catalog/truck-config.js';
import { buildPmd } from '../test-utils/build-pmd.js';
import { buildPmg } from '../test-utils/build-pmg.js';
import { fakeGame, sii } from '../test-utils/fake-game.js';
import { assembleTruck } from './assemble.js';

const tri = (/** @type {number} */ dx = 0) => ({
  positions: [
    [dx, 0, 0],
    [dx + 1, 0, 0],
    [dx, 1, 0],
  ],
  indices: [0, 1, 2],
});
const uv = [
  [0, 0],
  [1, 0],
  [0, 1],
];

const T = 'def/vehicle/truck/t.x';
const V = 'vehicle/truck/t_x';
const mat = (/** @type {string} */ effect, /** @type {string} */ src) =>
  `material : "m"\n{\n\teffect : "${effect}"\n\ttexture_base : { source : "${src}" }\n}\n`;

async function setup() {
  const vfs = await fakeGame({
    'def.scs': {
      [`${T}/data.sii`]: sii('accessory_truck_data', 'vehicle.t.x', { info: ['@@b@@', '@@s@@'] }),
      [`${T}/cabin/c1.sii`]: sii('accessory_cabin_data', 'c1.t.x.cabin', {
        name: '@@cab1@@',
        detail_model: `/${V}/cabin.pmd`,
        defaults: [
          `/${T}/accessory/mirror/m1.sii`,
          `/${T}/accessory/sideskirt/s1.sii`,
          `/${T}/accessory/nohost/n1.sii`,
        ],
      }),
      [`${T}/chassis/h1.sii`]: sii('accessory_chassis_data', 'h1.t.x.chassis', {
        name: '@@chs1@@',
        detail_model: `/${V}/chassis.pmd`,
      }),
      [`${T}/accessory/mirror/m1.sii`]: sii('accessory_addon_data', 'm1.t.x.mirror', {
        name: '@@mir@@',
        exterior_model: `/${V}/mirror.pmd`,
      }),
      [`${T}/accessory/sideskirt/s1.sii`]: sii('accessory_addon_data', 's1.t.x.sideskirt', {
        name: '@@skirt@@',
        exterior_model: `/${V}/skirt.pmd`,
      }),
      [`${T}/accessory/nohost/n1.sii`]: sii('accessory_addon_data', 'n1.t.x.nohost', {
        exterior_model: `/${V}/skirt.pmd`,
      }),
      [`${V}/cabin.pmd`]: buildPmd(['/material/paint.mat', '/material/shadow.mat']),
      [`${V}/cabin.pmg`]: buildPmg({
        ...tri(),
        uvSets: [uv, uv, uv],
        locators: [{ name: 'mirror', pos: [10, 0, 0] }],
      }),
      [`${V}/chassis.pmd`]: buildPmd(['/material/plastic.mat']),
      [`${V}/chassis.pmg`]: buildPmg({
        ...tri(),
        locators: [
          { name: 'sideskirt', pos: [0, 5, 0] },
          { name: 'hook_t', pos: [0, 1, 2] },
        ],
      }),
      [`${V}/mirror.pmd`]: buildPmd(['/material/paint.mat']),
      [`${V}/mirror.pmg`]: buildPmg({
        ...tri(),
        uvSets: [
          [
            [0.7, 0.7],
            [0.8, 0.7],
            [0.7, 0.8],
          ],
          uv,
        ],
      }),
      [`${V}/skirt.pmd`]: buildPmd(['/material/plastic.mat']),
      [`${V}/skirt.pmg`]: buildPmg(tri()),
      'trl/chassis.sii': sii('accessory_chassis_data', 'c.trl', { model: '/trl/chassis.pmd' }),
      'trl/body.sii': sii('accessory_trailer_body_data', 'b.trl', { model: '/trl/body.pmd' }),
      'trl/bumper.sii': sii('accessory_addon_data', 'r.trl', {
        exterior_model: `/${V}/skirt.pmd`,
      }),
      'trl/tire.sii': sii('accessory_wheel_data', 't.trl', { model: `/${V}/skirt.pmd` }),
      'trl/chassis.pmd': buildPmd(['/material/plastic.mat']),
      'trl/chassis.pmg': buildPmg({
        ...tri(),
        locators: [
          { name: 'hook', pos: [0, 1, -5] },
          { name: 'body', pos: [0, 2, 0] },
          { name: 'r_bumper', pos: [0, 0, 6] },
          { name: 'wheel_r_2', pos: [1, 0.5, 3] },
        ],
      }),
      'trl/body.pmd': buildPmd(['/material/paint.mat']),
      'trl/body.pmg': buildPmg({ ...tri(), uvSets: [uv] }),
      'material/paint.mat': mat('eut2.truckpaint.tsnmapuv.rfx', '/m/carpaint_color.tobj'),
      'material/plastic.mat': mat('eut2.dif.rfx', '/m/plastic_base.tobj'),
      'material/shadow.mat': mat('eut2.shadowonly.rfx', '/m/x.tobj'),
    },
    'locale.scs': {
      'locale/en_us/local.sii':
        'SiiNunit\n{\nlocalization_db : .localization\n{\n@include "l.sui"\n}\n}\n',
      'locale/en_us/l.sui': 'key[]: "cab1"\nval[]: "Cabin One"\nkey[]: "mir"\nval[]: "Mirror"\n',
    },
  });
  const locale = await loadLocale(vfs);
  const config = await loadTruckConfig(vfs, locale, 't.x');
  return { vfs, locale, config };
}

describe('assembleTruck', () => {
  it('places accessories at the locator of their mount point and groups the pieces', async () => {
    const { vfs, locale, config } = await setup();
    const accessories = [...config.accessoryByFile.values()].filter((a) => a.slot !== 'nohost');
    const model = await assembleTruck(vfs, locale, config, {
      cabinId: 'c1',
      chassisId: 'h1',
      accessories,
    });
    const byGroup = Object.fromEntries(model.pieces.map((p) => [p.group, p]));
    expect(Object.keys(byGroup).sort()).toEqual(['cab', 'chassis', 'mirror', 'sideskirt']);
    expect([...byGroup.mirror.positions.slice(0, 3)]).toEqual([10, 0, 0]); // cabin locator
    expect([...byGroup.sideskirt.positions.slice(0, 3)]).toEqual([0, 5, 0]); // chassis locator
    expect([...byGroup.cab.positions.slice(0, 3)]).toEqual([0, 0, 0]);
  });

  it('exposes texture slots only for paintable pieces, with the paint UV set', async () => {
    const { vfs, locale, config } = await setup();
    const accessories = [...config.accessoryByFile.values()].filter((a) => a.slot === 'mirror');
    const model = await assembleTruck(vfs, locale, config, {
      cabinId: 'c1',
      chassisId: 'h1',
      accessories,
    });
    expect(model.slots.map((s) => s.id)).toEqual(['general']); // the mirror sits beside the cabin
    expect(model.slots[0].parts).toEqual(['cab', 'mirror']);
    expect(model.slots[0]).toMatchObject({ label: 'Cabin One', width: 4096, height: 4096 });
    const cab = model.pieces.find((p) => p.group === 'cab' && p.paintSlot);
    expect(cab?.paintSlot).toBe('general');
    expect([...(cab?.uvs ?? [])]).toEqual([0, 0, 1, 0, 0, 1]); // 3 sets -> set 1
    const mirror = model.pieces.find((p) => p.group === 'mirror');
    expect([...(mirror?.uvs ?? [])]).toEqual([0.7, 0.7, 0.8, 0.7, 0.7, 0.8].map(Math.fround)); // 2 sets -> set 0
    expect(model.pieces.find((p) => p.group === 'chassis')?.paintSlot).toBeNull();
  });

  it('reports accessories whose mount point has no locator', async () => {
    const { vfs, locale, config } = await setup();
    const accessories = [...config.accessoryByFile.values()];
    const model = await assembleTruck(vfs, locale, config, {
      cabinId: 'c1',
      chassisId: 'h1',
      accessories,
    });
    expect(model.missing).toEqual(['nohost']);
  });

  it('couples a trailer by its king pin, painted apart from the truck', async () => {
    const { vfs, locale, config } = await setup();
    const trailer = /** @type {import('../catalog/trailers.js').Trailer} */ (
      /** @type {unknown} */ ({
        id: 'acme/full',
        name: 'Curtain',
        chassis: 'trl/chassis.sii',
        body: 'trl/body.sii',
        accessories: [
          { file: 'trl/bumper.sii', slot: 'r_bumper' },
          { file: 'trl/bumper.sii', slot: 'nowhere' },
        ],
        wheels: [{ file: 'trl/tire.sii', side: 'r', offset: 2 }],
      })
    );
    const model = await assembleTruck(vfs, locale, config, {
      cabinId: 'c1',
      chassisId: 'h1',
      accessories: [],
      trailer,
    });
    const at = (/** @type {string} */ group) => [
      ...(model.pieces.find((p) => p.group === group)?.positions.slice(0, 3) ?? []),
    ];
    // fifth wheel at z = 2, king pin at z = -5: the trailer moves 7 back
    expect(at('trailer_chassis')).toEqual([0, 0, 7]);
    expect(at('trailer_body')).toEqual([0, 2, 7]);
    expect(at('trailer_r_bumper')).toEqual([0, 0, 13]);
    expect(at('trailer_wheels')).toEqual([1, 0.5, 10]);
    expect(model.slots.map((s) => s.id)).toEqual(['general', 'trailer_general']);
    expect(model.missing).toEqual(['trailer_nowhere']);
  });

  it('can build just one mount point, still placed where it sits on the truck', async () => {
    const { vfs, locale, config } = await setup();
    const accessories = [...config.accessoryByFile.values()].filter((a) => a.slot !== 'nohost');
    const model = await assembleTruck(vfs, locale, config, {
      cabinId: 'c1',
      chassisId: 'h1',
      accessories,
      only: 'mirror',
    });
    expect([...new Set(model.pieces.map((p) => p.group))]).toEqual(['mirror']);
    expect([...model.pieces[0].positions.slice(0, 3)]).toEqual([10, 0, 0]);
  });
});
