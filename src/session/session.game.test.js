import { readdir } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { defaultSetup } from '../catalog/setup.js';
import { gameDirFromEnv } from '../config.js';
import { nodeFileSource } from '../test-utils/node-source.js';
import { GameSession, missingArchives } from './session.js';

const gameDir = gameDirFromEnv(process.env);

describe('missingArchives', () => {
  it('names the required archives that are not in the folder', () => {
    expect(missingArchives([{ name: 'base.scs' }, { name: 'def.scs' }])).toEqual([
      'locale.scs',
      'base_vehicle.scs',
    ]);
    expect(missingArchives([])).toHaveLength(4);
  });
});

describe.skipIf(!gameDir)('GameSession on the real game', () => {
  it('opens the install and builds the Volvo FH6 XXL model', async () => {
    const names = (await readdir(/** @type {string} */ (gameDir))).filter((n) =>
      n.endsWith('.scs'),
    );
    const archives = await Promise.all(
      names.map(async (name) => ({ name, source: await nodeFileSource(`${gameDir}/${name}`) })),
    );
    const session = await GameSession.open(archives);
    expect(session.trucks).toHaveLength(26);

    const config = await session.config('volvo.fh_2024');
    const setup = defaultSetup(config, 'l3h3_aero', '4x2');
    const model = await session.build('volvo.fh_2024', {
      cabinId: 'l3h3_aero',
      chassisId: '4x2',
      accessoryFiles: [...setup.values()].map((a) => a.file),
    });
    expect((await session.dealer('volvo.fh_2024')).length).toBeGreaterThan(0);
    expect(model.pieces.length).toBeGreaterThan(50);
    expect(model.slots.map((s) => s.id)).toContain('general');
    const cab = model.pieces.filter((p) => p.group === 'cab' && p.paintSlot === 'general');
    expect(cab.reduce((n, p) => n + p.positions.length / 3, 0)).toBe(21898);
    // paint UVs stay inside the texture
    for (const p of cab) {
      const uvs = /** @type {Float32Array} */ (p.uvs);
      expect(Math.min(...uvs)).toBeGreaterThanOrEqual(-0.01);
      expect(Math.max(...uvs)).toBeLessThanOrEqual(1.01);
    }
  }, 120_000);

  it('rejects a folder without the required archives', async () => {
    await expect(GameSession.open([])).rejects.toThrow(/faltan/);
  });
});
