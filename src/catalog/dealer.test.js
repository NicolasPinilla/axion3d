import { describe, expect, it } from 'vitest';
import { fakeGame } from '../test-utils/fake-game.js';
import { listDealerSetups } from './dealer.js';

const T = 'def/vehicle/truck/t.x';
const unit = (/** @type {string} */ name, /** @type {string} */ path) =>
  `vehicle_accessory : .${name} {\n\tdata_path: "/${path}"\n}\n`;
const dealer = (/** @type {string[]} */ ...paths) =>
  `SiiNunit\n{\nvehicle : .truck\n{\n}\n${paths.map((p, i) => unit(`u${i}`, p)).join('')}}\n`;

describe('listDealerSetups', () => {
  it('reads cabin, chassis and the accessories of each preconfigured truck', async () => {
    const vfs = await fakeGame({
      'def.scs': {
        'def/vehicle/truck_dealer/brand/b_1.sii': dealer(
          `${T}/data.sii`,
          `${T}/chassis/4x2.sii`,
          `${T}/cabin/high.sii`,
          `${T}/accessory/mirror/m1.sii`,
          `${T}/paint_job/red.sii`,
          'def/vehicle/f_tire/round.sii',
        ),
        'def/vehicle/truck_dealer/brand/no_cabin.sii': dealer(`${T}/data.sii`),
      },
    });
    expect(await listDealerSetups(vfs)).toEqual([
      {
        truckId: 't.x',
        chassisId: '4x2',
        cabinId: 'high',
        accessoryFiles: [`${T}/accessory/mirror/m1.sii`],
      },
    ]);
  });

  it('is empty when the game has no dealer folder', async () => {
    const vfs = await fakeGame({ 'def.scs': { 'def/x.sii': 'SiiNunit\n{\n}\n' } });
    expect(await listDealerSetups(vfs)).toEqual([]);
  });
});
