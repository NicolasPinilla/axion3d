import { readdir } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { gameDirFromEnv } from '../config.js';
import { HashFS } from '../hashfs/hashfs.js';
import { nodeFileSource } from '../test-utils/node-source.js';
import { mountOrder } from '../vfs/mount-order.js';
import { Vfs } from '../vfs/vfs.js';
import { loadLocale } from './locale.js';
import { cabinsFor, defaultSetup } from './setup.js';
import { loadTruckConfig } from './truck-config.js';
import { listTrucks } from './trucks.js';

// Needs a real ETS2 install: set AXION3D_GAME_DIR. Skipped otherwise.
const gameDir = gameDirFromEnv(process.env);

// Accessory (mount point . name) -> model, from docs/FORMATOS_ETS2.md §7 (Aero Globetrotter XXL).
const KNOWN_MODELS = [
  ['mirror', 'cam_digi', 'mirror/digital'],
  ['mirror', 'cam_digi_a', 'mirror/digital'],
  ['s_deflector', 'stock_gtxxl', 's_deflector/stock_xxl'],
  ['r_deflector', 'stock_gtxxl', 'r_deflector/stock_xxl'],
  ['sideskirt', 'stock_4x_a', 'sideskirt/x4_aero_radar_fh6'],
  ['sideskirt', 'stock_6x_a', 'sideskirt/x6_aero_radar_fh6'],
  ['f_bumper', 'stock_aero', 'f_bumper/stock_aero'],
  ['f_intake_cab', 'stock_a', 'f_intake_cab/paint_aero'],
  ['f_intake_cab', 'paint_a', 'f_intake_cab/paint_aero'],
  ['f_intake_chs', 'paint_aero', 'f_intake_chs/paint_aero'],
  ['f_inlay_chs', 'paint_a', 'f_inlay_chs/painted'],
  ['f_light_chs', 'stock_aero', 'f_light_chs/stock_aero'],
];

describe.skipIf(!gameDir)('Truck catalog on the real game', () => {
  /** @type {Vfs} */
  let vfs;
  /** @type {import('./locale.js').Locale} */
  let locale;

  beforeAll(async () => {
    const archives = [];
    for (const name of mountOrder(await readdir(/** @type {string} */ (gameDir)))) {
      archives.push(await HashFS.open(await nodeFileSource(`${gameDir}/${name}`), name));
    }
    vfs = new Vfs(archives);
    locale = await loadLocale(vfs, 'en_us');
  });

  it('lists the 26 official trucks with readable names, base and dlc', async () => {
    const trucks = await listTrucks(vfs, locale);
    expect(trucks).toHaveLength(26);
    expect(trucks.every((t) => !t.name.includes('@@') && t.brand && t.series)).toBe(true);
    const fh = trucks.find((t) => t.id === 'volvo.fh_2024');
    expect(fh).toMatchObject({
      name: 'Volvo FH6',
      origin: 'dlc',
      archive: 'dlc_volvo_fh_2024.scs',
    });
    expect(trucks.find((t) => t.id === 'scania.streamline')?.origin).toBe('base');
    expect(trucks.filter((t) => t.origin === 'base')).toHaveLength(17);
  });

  it('loads every truck, with a factory setup that fits its default cabin and chassis', async () => {
    for (const truck of await listTrucks(vfs, locale)) {
      const config = await loadTruckConfig(vfs, locale, truck.id);
      expect(config.warnings, truck.id).toEqual([]);
      expect(config.cabins.length, truck.id).toBeGreaterThan(0);
      expect(config.chassis.length, truck.id).toBeGreaterThan(0);
      const cabinId = config.defaultCabinId ?? config.cabins[0].id;
      const chassisId = config.defaultChassisId ?? config.chassis[0].id;
      expect(
        cabinsFor(config, chassisId).map((c) => c.id),
        truck.id,
      ).toContain(cabinId);
      expect(defaultSetup(config, cabinId, chassisId).size, truck.id).toBeGreaterThan(0);
    }
  }, 60_000);

  it('matches the verified accessory models of the Volvo FH6 Aero Globetrotter XXL', async () => {
    const config = await loadTruckConfig(vfs, locale, 'volvo.fh_2024');
    const cabin = config.cabins.find((c) => c.id === 'l3h3_aero');
    expect(cabin?.name).toBe('Aero Globetrotter XXL');
    expect(cabin?.model).toBe('vehicle/truck/volvo_fh_2024/cabin/globe_xxl_aero_2024.pmd');
    for (const [slot, name, model] of KNOWN_MODELS) {
      const accessory = config.accessoriesBySlot.get(slot)?.find((a) => a.id === name);
      expect(accessory?.models.exterior, `${slot}.${name}`).toBe(
        `vehicle/truck/volvo_fh_2024/accessory/${model}.pmd`,
      );
    }
  });

  it('mounts the XXL deflectors and bumper by default on that cabin', async () => {
    const config = await loadTruckConfig(vfs, locale, 'volvo.fh_2024');
    const setup = defaultSetup(config, 'l3h3_aero', '4x2');
    expect(setup.get('s_deflector')?.id).toBe('stock_gtxxl');
    expect(setup.get('r_deflector')?.id).toBe('stock_gtxxl');
    expect(setup.get('f_bumper')?.id).toBe('stock_aero');
  });
});
