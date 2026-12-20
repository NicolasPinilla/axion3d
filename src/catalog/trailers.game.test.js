import { readdir } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { gameDirFromEnv } from '../config.js';
import { HashFS } from '../hashfs/hashfs.js';
import { nodeFileSource } from '../test-utils/node-source.js';
import { mountOrder } from '../vfs/mount-order.js';
import { Vfs } from '../vfs/vfs.js';
import { loadLocale } from './locale.js';
import { listTrailers } from './trailers.js';

// Needs a real ETS2 install: set AXION3D_GAME_DIR. Skipped otherwise.
const gameDir = gameDirFromEnv(process.env);

describe.skipIf(!gameDir)('Trailer catalog on the real game', () => {
  /** @type {Vfs} */
  let vfs;

  beforeAll(async () => {
    const archives = [];
    for (const name of mountOrder(await readdir(/** @type {string} */ (gameDir)))) {
      archives.push(await HashFS.open(await nodeFileSource(`${gameDir}/${name}`), name));
    }
    vfs = new Vfs(archives);
  });

  it('lists single factory trailers with readable names and parts that exist', async () => {
    const trailers = await listTrailers(vfs, await loadLocale(vfs, 'es_es'));
    expect(trailers.length).toBeGreaterThan(10);
    for (const t of trailers) {
      expect(`${t.brand} ${t.name}`, t.id).not.toContain('@@');
      const files = [t.chassis, t.body, ...[...t.accessories, ...t.wheels].map((p) => p.file)];
      for (const file of files) if (file) expect(vfs.has(file), `${t.id} ${file}`).toBe(true);
    }
    expect(trailers.find((t) => t.id === 'scs/scs_box_curtain_3')).toMatchObject({
      owner: 'scs.box',
      brand: 'SCS',
    });
  }, 60_000);
});
