import { describe, expect, it } from 'vitest';
import { fakeGame, sii } from '../test-utils/fake-game.js';
import { loadLocale } from './locale.js';
import { listTrucks } from './trucks.js';

const LOCALE = {
  'locale/en_us/local.sii':
    'SiiNunit\n{\nlocalization_db : .localization\n{\n@include "loc.sui"\n}\n}\n',
  'locale/en_us/loc.sui': [
    ['brand_daf', 'DAF'],
    ['series_daf_xf', 'XF105'],
    ['brand_volvo', 'Volvo'],
    ['series_volvo_fh_2024', 'FH6'],
    ['brand_iveco', 'Iveco'],
    ['series_iveco_stralis', 'Stralis'],
    ['series_iveco_hiway', 'Hi-Way'],
  ]
    .map(([k, v]) => `key[]: "${k}"\nval[]: "${v}"`)
    .join('\n'),
};

describe('listTrucks', () => {
  it('lists every truck with a readable name and where it comes from', async () => {
    const vfs = await fakeGame({
      'def.scs': {
        'def/vehicle/truck/daf.xf/data.sii': sii('accessory_truck_data', 'vehicle.daf.xf', {
          info: ['@@brand_daf@@', '@@series_daf_xf@@'],
        }),
      },
      'dlc_volvo_fh_2024.scs': {
        'def/vehicle/truck/volvo.fh_2024/data.sii': sii(
          'accessory_truck_data',
          'vehicle.volvo.fh_2024',
          {
            info: ['@@brand_volvo@@', '@@series_volvo_fh_2024@@'],
          },
        ),
      },
      'locale.scs': LOCALE,
    });
    const trucks = await listTrucks(vfs, await loadLocale(vfs, 'en_us'));
    expect(trucks).toEqual([
      {
        id: 'daf.xf',
        unit: 'vehicle.daf.xf',
        brand: 'DAF',
        series: 'XF105',
        name: 'DAF XF105',
        origin: 'base',
        archive: 'def.scs',
      },
      {
        id: 'volvo.fh_2024',
        unit: 'vehicle.volvo.fh_2024',
        brand: 'Volvo',
        series: 'FH6',
        name: 'Volvo FH6',
        origin: 'dlc',
        archive: 'dlc_volvo_fh_2024.scs',
      },
    ]);
  });

  it('prefers the short series name (info[4]) when the truck defines one', async () => {
    const vfs = await fakeGame({
      'def.scs': {
        'def/vehicle/truck/iveco.hiway/data.sii': sii(
          'accessory_truck_data',
          'vehicle.iveco.hiway',
          {
            info: [
              '@@brand_iveco@@',
              '@@series_iveco_stralis@@',
              '',
              '@@brand_iveco@@',
              '@@series_iveco_hiway@@',
            ],
          },
        ),
      },
      'locale.scs': LOCALE,
    });
    const [truck] = await listTrucks(vfs, await loadLocale(vfs));
    expect(truck.name).toBe('Iveco Hi-Way');
  });

  it('skips folders without a readable data.sii instead of failing', async () => {
    const vfs = await fakeGame({
      'def.scs': {
        'def/vehicle/truck/broken/readme.txt': 'x',
        'def/vehicle/truck/daf.xf/data.sii': sii('accessory_truck_data', 'vehicle.daf.xf', {
          info: ['@@brand_daf@@', '@@series_daf_xf@@'],
        }),
      },
      'locale.scs': LOCALE,
    });
    const trucks = await listTrucks(vfs, await loadLocale(vfs));
    expect(trucks.map((t) => t.id)).toEqual(['daf.xf']);
  });
});
