import { describe, expect, it } from 'vitest';
import { fakeGame } from '../test-utils/fake-game.js';
import { loadLocale } from './locale.js';

const localSii = () =>
  'SiiNunit\n{\nlocalization_db : .localization\n{\n@include "loc.sui"\n}\n}\n';
const sui = (/** @type {[string,string][]} */ pairs) =>
  pairs.map(([k, v]) => `key[]: "${k}"\nval[]: "${v}"`).join('\n') + '\n';

describe('loadLocale', () => {
  it('maps keys to text and resolves @@key@@ tokens', async () => {
    const vfs = await fakeGame({
      'locale.scs': {
        'locale/en_us/local.sii': localSii(),
        'locale/en_us/loc.sui': sui([
          ['brand_volvo', 'Volvo'],
          ['chassis_4x2', '4x2'],
        ]),
      },
    });
    const loc = await loadLocale(vfs, 'en_us');
    expect(loc.get('brand_volvo')).toBe('Volvo');
    expect(loc.resolve('@@brand_volvo@@')).toBe('Volvo');
    expect(loc.resolve('plain')).toBe('plain');
    expect(loc.resolve('@@unknown_key@@')).toBe('unknown_key');
    expect(loc.lang).toBe('en_us');
  });

  it('falls back to en_us when the language is not installed', async () => {
    const vfs = await fakeGame({
      'locale.scs': {
        'locale/en_us/local.sii': localSii(),
        'locale/en_us/loc.sui': sui([['a', 'A']]),
      },
    });
    const loc = await loadLocale(vfs, 'es_es');
    expect(loc.lang).toBe('en_us');
    expect(loc.get('a')).toBe('A');
  });

  it('throws a clear error when no locale exists', async () => {
    const vfs = await fakeGame({ 'x.scs': { 'a.txt': 'a' } });
    await expect(loadLocale(vfs, 'en_us')).rejects.toThrow(/locale/i);
  });
});
