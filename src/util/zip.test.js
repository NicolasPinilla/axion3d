import { describe, expect, it } from 'vitest';
import { crc32, zipStore } from './zip.js';

const bytes = (/** @type {string} */ s) => new TextEncoder().encode(s);

describe('crc32', () => {
  it('matches the standard check value', () => {
    expect(crc32(bytes('123456789'))).toBe(0xcbf43926);
  });
});

describe('zipStore', () => {
  it('writes a readable archive with the files in order', () => {
    const zip = zipStore([
      { name: 'a.txt', data: bytes('hello') },
      { name: 'carpeta/ñ.txt', data: bytes('mundo') },
    ]);
    const view = new DataView(zip.buffer);
    const end = zip.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    const centralAt = view.getUint32(end + 16, true);
    expect(view.getUint32(centralAt, true)).toBe(0x02014b50);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(new TextDecoder().decode(zip.subarray(30, 35))).toBe('a.txt');
    expect(new TextDecoder().decode(zip.subarray(35, 40))).toBe('hello');
    expect(view.getUint32(centralAt + 16, true)).toBe(crc32(bytes('hello')));
  });

  it('handles an empty archive', () => {
    expect(zipStore([]).length).toBe(22);
  });
});
