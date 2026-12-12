import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { gameDirFromEnv } from '../config.js';
import { nodeFileSource } from '../test-utils/node-source.js';
import { HashFS } from './hashfs.js';

// Needs a real ETS2 install: set AXION3D_GAME_DIR. Skipped otherwise.
const gameDir = gameDirFromEnv(process.env);

describe.skipIf(!gameDir)('HashFS on dlc_volvo_fh_2024.scs', () => {
  it('resolves every file of a full directory walk (3438/3438)', async () => {
    const fs = await HashFS.open(await nodeFileSource(`${gameDir}/dlc_volvo_fh_2024.scs`));
    let total = 0;
    let found = 0;
    let long = 0;
    for await (const path of fs.walk()) {
      total++;
      if (fs.has(path)) found++;
      if (new TextEncoder().encode(path).length > 64) long++;
    }
    expect(total).toBe(3438);
    expect(found).toBe(3438);
    expect(long).toBe(1331);
  });

  it('extracts a model with the same SHA-256 as the Python oracle', async () => {
    const fs = await HashFS.open(await nodeFileSource(`${gameDir}/dlc_volvo_fh_2024.scs`));
    const bytes = await fs.read('vehicle/truck/volvo_fh_2024/cabin/globe_xxl_aero_2024.pmg');
    expect(bytes?.length).toBe(2840128);
    expect(
      createHash('sha256')
        .update(bytes ?? new Uint8Array())
        .digest('hex'),
    ).toBe('38c900b4885425acdda63ace5012d7e1b2870d3e392ff802032734102f22db4b');
  });
});
