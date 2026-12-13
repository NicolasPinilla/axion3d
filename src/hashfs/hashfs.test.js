import { describe, expect, it } from 'vitest';
import { fromBytes } from '../io/source.js';
import { buildScs } from '../test-utils/build-scs.js';
import { HashFS } from './hashfs.js';

const FILES = {
  'def/vehicle/truck/volvo.fh16/data.sii': 'SiiNunit\n{\n}\n',
  'def/vehicle/truck/volvo.fh16/cabin/l2h1.sii': 'cabin',
  'vehicle/truck/volvo_fh16_2012/accessory/sideskirt/x4_aero_radar_fh6.pmg': new Uint8Array([
    1, 2, 3, 4,
  ]),
  'readme.txt': 'hello',
};

/** @param {boolean} compress */
const open = (compress) => HashFS.open(fromBytes(buildScs(FILES, { compress })), 'test.scs');

describe.each([true, false])('HashFS (compressed=%s)', (compress) => {
  it('reads the entry count and finds files by path', async () => {
    const fs = await open(compress);
    expect(fs.entryCount).toBeGreaterThan(Object.keys(FILES).length);
    expect(fs.has('readme.txt')).toBe(true);
    expect(fs.has('nope.txt')).toBe(false);
  });

  it('ignores a leading slash in paths', async () => {
    const fs = await open(compress);
    expect(fs.has('/readme.txt')).toBe(true);
  });

  it('reads file contents, including a path longer than 64 bytes', async () => {
    const fs = await open(compress);
    expect(new TextDecoder().decode((await fs.read('readme.txt')) ?? new Uint8Array())).toBe(
      'hello',
    );
    const long = 'vehicle/truck/volvo_fh16_2012/accessory/sideskirt/x4_aero_radar_fh6.pmg';
    expect(long.length).toBeGreaterThan(64);
    expect([...((await fs.read(long)) ?? [])]).toEqual([1, 2, 3, 4]);
  });

  it('returns null for a missing file', async () => {
    const fs = await open(compress);
    expect(await fs.read('missing')).toBeNull();
  });

  it('lists directories, with subdirectories separated from files', async () => {
    const fs = await open(compress);
    expect(await fs.list('')).toEqual({ dirs: ['def', 'vehicle'], files: ['readme.txt'] });
    expect(await fs.list('def/vehicle/truck/volvo.fh16')).toEqual({
      dirs: ['cabin'],
      files: ['data.sii'],
    });
    expect(await fs.list('nope')).toBeNull();
  });

  it('walks every file once with its full path', async () => {
    const fs = await open(compress);
    const found = [];
    for await (const p of fs.walk()) found.push(p);
    expect(found.sort()).toEqual(Object.keys(FILES).sort());
  });
});

describe('HashFS.open errors', () => {
  it('rejects a file that is not HashFS', async () => {
    await expect(HashFS.open(fromBytes(new Uint8Array(64)), 'x.scs')).rejects.toThrow(/HashFS/);
  });

  it('rejects an unsupported version', async () => {
    const bytes = buildScs(FILES);
    new DataView(bytes.buffer).setUint16(4, 1, true);
    await expect(HashFS.open(fromBytes(bytes), 'old.scs')).rejects.toThrow(/versi/);
  });
});
