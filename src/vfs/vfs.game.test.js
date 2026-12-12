import { readdir } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { gameDirFromEnv } from '../config.js';
import { HashFS } from '../hashfs/hashfs.js';
import { loadSii } from '../sii/sii.js';
import { nodeFileSource } from '../test-utils/node-source.js';
import { mountOrder } from './mount-order.js';
import { Vfs } from './vfs.js';

// Needs a real ETS2 install: set AXION3D_GAME_DIR. Skipped otherwise.
const gameDir = gameDirFromEnv(process.env);

describe.skipIf(!gameDir)('Vfs over the whole game install', () => {
  /** @type {Vfs} */
  let vfs;
  let indexMs = 0;

  beforeAll(async () => {
    const start = performance.now();
    const names = mountOrder(await readdir(/** @type {string} */ (gameDir)));
    const archives = [];
    for (const name of names) {
      archives.push(await HashFS.open(await nodeFileSource(`${gameDir}/${name}`), name));
    }
    vfs = new Vfs(archives);
    indexMs = performance.now() - start;
  });

  it('indexes every archive in under two seconds', () => {
    expect(vfs.archives.length).toBeGreaterThan(100);
    expect(indexMs).toBeLessThan(2000);
  });

  it('reads and parses a truck definition with @include', async () => {
    const read = (/** @type {string} */ p) => vfs.readText(p);
    const [truck] = await loadSii(read, 'def/vehicle/truck/volvo.fh_2024/data.sii');
    expect(truck.type).toBe('accessory_truck_data');
    expect(truck.name).toBe('vehicle.volvo.fh_2024');
    expect(truck.props.info).toContain('@@brand_volvo@@');

    const [paint] = await loadSii(read, 'def/vehicle/truck/volvo.fh_2024/paint_job/academy_a.sii');
    expect(paint.type).toBe('accessory_paint_job_data');
    expect(paint.props.paint_job_mask).toMatch(/pjm_at_0x6144_size_2048x2048\.tobj$/);
    expect(paint.props.name).toBeDefined(); // comes from academy_settings.sui via @include
  });

  it('parses every cabin definition of every truck', async () => {
    const read = (/** @type {string} */ p) => vfs.readText(p);
    const trucks = (await vfs.list('def/vehicle/truck'))?.dirs ?? [];
    expect(trucks.length).toBe(26);
    let cabins = 0;
    for (const t of trucks) {
      const dir = `def/vehicle/truck/${t}/cabin`;
      for (const f of (await vfs.list(dir))?.files ?? []) {
        if (!f.endsWith('.sii')) continue;
        const units = await loadSii(read, `${dir}/${f}`);
        expect(units.length).toBeGreaterThan(0);
        expect(units[0].type).toBe('accessory_cabin_data');
        cabins++;
      }
    }
    expect(cabins).toBeGreaterThan(26);
  });
});
