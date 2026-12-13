import { describe, expect, it } from 'vitest';
import { HashFS } from '../hashfs/hashfs.js';
import { fromBytes } from '../io/source.js';
import { buildScs } from '../test-utils/build-scs.js';
import { Vfs } from './vfs.js';

/** @param {string} name @param {Record<string, string>} files */
const archive = async (name, files) => ({
  name,
  fs: await HashFS.open(fromBytes(buildScs(files)), name),
});

const text = (/** @type {Uint8Array | null} */ b) => (b ? new TextDecoder().decode(b) : null);

describe('Vfs', () => {
  it('serves a file from the archive that has it', async () => {
    const vfs = new Vfs([await archive('def.scs', { 'a/x.sii': 'base' })]);
    expect(text(await vfs.read('a/x.sii'))).toBe('base');
    expect(vfs.origin('a/x.sii')).toBe('def.scs');
    expect(vfs.has('a/missing')).toBe(false);
    expect(await vfs.read('a/missing')).toBeNull();
    expect(vfs.origin('a/missing')).toBeNull();
  });

  it('lets a later archive override an earlier one', async () => {
    const vfs = new Vfs([
      await archive('def.scs', { 'a/x.sii': 'base' }),
      await archive('dlc_x.scs', { 'a/x.sii': 'dlc' }),
    ]);
    expect(text(await vfs.read('a/x.sii'))).toBe('dlc');
    expect(vfs.origin('a/x.sii')).toBe('dlc_x.scs');
  });

  it('merges directory listings across archives', async () => {
    const vfs = new Vfs([
      await archive('def.scs', { 'a/x.sii': '1', 'a/sub/y.sii': '2' }),
      await archive('dlc_x.scs', { 'a/z.sii': '3', 'a/other/w.sii': '4' }),
    ]);
    expect(await vfs.list('a')).toEqual({ dirs: ['other', 'sub'], files: ['x.sii', 'z.sii'] });
    expect(await vfs.list('missing')).toBeNull();
  });

  it('lists every origin of a path from highest to lowest priority', async () => {
    const vfs = new Vfs([
      await archive('def.scs', { 'a/x.sii': 'base' }),
      await archive('dlc_x.scs', { 'a/x.sii': 'dlc' }),
    ]);
    expect(vfs.origins('a/x.sii')).toEqual(['dlc_x.scs', 'def.scs']);
  });
});
