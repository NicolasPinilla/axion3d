import { describe, expect, it } from 'vitest';
import { fakeGame, sii } from '../test-utils/fake-game.js';
import { listTrailers } from './trailers.js';

const OWNED = 'def/vehicle/trailer_owned/acme.box';
const DEALER = 'def/vehicle/trailer_dealer/acme';
const locale = /** @type {import('./locale.js').Locale} */ (
  /** @type {unknown} */ ({ resolve: (/** @type {string} */ s) => s.replace(/@@/g, '') })
);

/** A preset file: one `trailer` unit per trailer, then the parts. @param {number} trailers @param {string[]} parts */
function preset(trailers, parts) {
  const units = Array.from({ length: trailers }, (_, i) => `trailer : .t${i}\n{\n}\n`);
  return `SiiNunit\n{\n${units.join('')}${parts.join('')}}\n`;
}

/** @param {string} type @param {string} name @param {string} body */
const unit = (type, name, body) => `${type} : ${name}\n{\n${body}\n}\n`;
/** @param {string} name @param {string} path @param {string} [type] @param {string} [extra] */
const part = (name, path, type = 'vehicle_accessory', extra = '') =>
  unit(type, name, `data_path: "/${path}"\n${extra}`);

const full = preset(1, [
  part('.data', `${OWNED}/data.sii`),
  part('.chassis', `${OWNED}/chassis/ch_3.sii`),
  part('.body', `${OWNED}/body/curtain.sii`),
  part('.bumper', `${OWNED}/accessory/r_bumper/euro.sii`),
  part('.lamp', `${OWNED}/accessory/lamps/a.sii`, 'vehicle_addon_accessory', 'slot_name: chs_f_l'),
  part('.tire', 'def/vehicle/trailer_wheel/r_tire/t.sii', 'vehicle_wheel_accessory', 'offset: 2'),
]);

const game = () =>
  fakeGame({
    'base.scs': {
      [`${OWNED}/data.sii`]: sii('accessory_trailer_data', 'vehicle.acme.box', {
        info: ['@@Acme@@', '@@Box@@'],
      }),
      [`${OWNED}/chassis/ch_3.sii`]: sii('accessory_chassis_data', 'ch_3.acme', {
        name: '@@3 axles@@',
      }),
      [`${OWNED}/body/curtain.sii`]: sii('accessory_trailer_body_data', 'curtain.acme', {
        name: '@@Curtain@@',
      }),
      [`${DEALER}/full.sii`]: full,
      [`${DEALER}/broken.sii`]: 'not a sii file',
    },
  });

describe('listTrailers', () => {
  it('adds the short trailer no dealer sells', async () => {
    const vfs = await fakeGame({
      'base.scs': {
        [`${OWNED}/data.sii`]: sii('accessory_trailer_data', 'vehicle.acme.box', {
          fallback: ['r_tire|t.sii', 'paint_job|color.sii'],
        }),
        [`${OWNED}/chassis/ch_1.sii`]: sii('accessory_chassis_data', 'ch_1.acme', {
          name: '@@1 axle@@',
        }),
        [`${OWNED}/body/curtain_78.sii`]: sii('accessory_trailer_body_data', 'short.acme', {
          name: '@@Curtain@@',
          defaults: [`/${OWNED}/accessory/f_body/wall.sii`],
        }),
        [`${OWNED}/body/curtain_136.sii`]: sii('accessory_trailer_body_data', 'long.acme', {}),
        [`${DEALER}/full.sii`]: preset(1, [part('.chassis', `${OWNED}/chassis/ch_1.sii`)]),
      },
    });
    const short = (await listTrailers(vfs, locale)).filter((t) => t.body);
    expect(short).toHaveLength(1);
    expect(short[0]).toMatchObject({
      id: 'acme/acme.box_curtain_78',
      name: 'Curtain · 1 axle',
      accessories: [{ file: `${OWNED}/accessory/f_body/wall.sii`, slot: 'f_body' }],
      wheels: [{ file: 'def/vehicle/trailer_wheel/r_tire/t.sii', side: 'r', offset: 0 }],
    });
  });

  it('reads a train, each trailer with its own parts', async () => {
    const lead = unit('trailer', '.a', 'accessories[0]: .c1\nslave_trailer: .b');
    const rear = unit('trailer', '.b', 'accessories[0]: .c2\nslave_trailer: null');
    const chassis = `${OWNED}/chassis/ch_3.sii`;
    const double = `SiiNunit\n{\n${lead}${rear}${part('.c1', chassis)}${part('.c2', chassis)}}\n`;
    const vfs = await fakeGame({
      'base.scs': {
        [chassis]: sii('accessory_chassis_data', 'ch_3.acme', { name: '@@3 axles@@' }),
        [`${DEALER}/double.sii`]: double,
      },
    });
    const [train] = await listTrailers(vfs, locale);
    expect(train.name).toBe('3 axles · doble');
    expect(train.slaves).toEqual([{ chassis, body: null, accessories: [], wheels: [] }]);
  });

  it('reads a factory trailer with its parts, wheels and names', async () => {
    const trailers = await listTrailers(await game(), locale);
    expect(trailers).toEqual([
      {
        id: 'acme/full',
        owner: 'acme.box',
        brand: 'Acme',
        name: 'Curtain · 3 axles',
        chassis: `${OWNED}/chassis/ch_3.sii`,
        body: `${OWNED}/body/curtain.sii`,
        units: ['ch_3.acme', 'curtain.acme'],
        accessories: [
          { file: `${OWNED}/accessory/r_bumper/euro.sii`, slot: 'r_bumper' },
          { file: `${OWNED}/accessory/lamps/a.sii`, slot: 'chs_f_l' },
        ],
        wheels: [{ file: 'def/vehicle/trailer_wheel/r_tire/t.sii', side: 'r', offset: 2 }],
      },
    ]);
  });
});
