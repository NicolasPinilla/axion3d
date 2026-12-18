import { describe, expect, it } from 'vitest';
import { fromBackup, resolveRecord, toBackup } from './record.js';

const record = () => ({
  id: 'a1',
  name: 'Mi Renault',
  truckId: 'renault.t',
  cabinId: 'high',
  chassisId: '4x2',
  accessoryFiles: ['acc/m1.sii', 'acc/gone.sii'],
  images: [
    {
      slot: 'general',
      name: 'skin.png',
      flipV: true,
      blob: new Blob([new Uint8Array([1, 2, 250])], { type: 'image/png' }),
    },
  ],
});

const config = /** @type {import('../catalog/truck-config.js').TruckConfig} */ (
  /** @type {unknown} */ ({
    cabins: [{ id: 'high' }],
    chassis: [{ id: '4x2' }],
    accessoryByFile: new Map([['acc/m1.sii', { file: 'acc/m1.sii', slot: 'mirror' }]]),
  })
);

describe('resolveRecord', () => {
  it('mounts exactly the saved parts and reports the ones the game no longer has', () => {
    const { selection, missing } = resolveRecord(config, record());
    expect([...selection.keys()]).toEqual(['mirror']);
    expect(missing).toEqual(['acc/gone.sii']);
  });

  it('refuses a cabin or chassis that does not exist', () => {
    expect(() => resolveRecord(config, { ...record(), cabinId: 'nope' })).toThrow(/cabina/i);
    expect(() => resolveRecord(config, { ...record(), chassisId: 'nope' })).toThrow(/chasis/i);
  });
});

describe('backup', () => {
  it('brings back the trucks and their images unchanged', async () => {
    const [back] = await fromBackup(await toBackup([record()]));
    expect({ ...back, images: [] }).toEqual({ ...record(), images: [] });
    expect(back.images[0]).toMatchObject({ slot: 'general', name: 'skin.png', flipV: true });
    expect(back.images[0].blob.type).toBe('image/png');
    expect([...new Uint8Array(await back.images[0].blob.arrayBuffer())]).toEqual([1, 2, 250]);
  });

  it('rejects files that are not a backup or are incomplete', async () => {
    await expect(fromBackup('no es json')).rejects.toThrow(/respaldo/);
    await expect(fromBackup('{"trucks":[]}')).rejects.toThrow(/respaldo/);
    await expect(
      fromBackup('{"app":"axion3d","version":1,"trucks":[{"name":"x"}]}'),
    ).rejects.toThrow(/respaldo/);
  });

  it('rejects an image that is not PNG, JPG or WebP', async () => {
    const bad = record();
    bad.images[0].blob = new Blob(['<svg/>'], { type: 'image/svg+xml' });
    await expect(fromBackup(await toBackup([bad]))).rejects.toThrow(/respaldo/);
  });
});
