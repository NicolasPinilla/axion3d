import { open, stat } from 'node:fs/promises';

/**
 * Test helper: a ByteSource over a file on disk, reading only the requested slices.
 * @param {string} path
 * @returns {Promise<import('../io/source.js').ByteSource>}
 */
export async function nodeFileSource(path) {
  const { size } = await stat(path);
  const handle = await open(path, 'r');
  return {
    size,
    async read(offset, length) {
      const buffer = new Uint8Array(length);
      const { bytesRead } = await handle.read(buffer, 0, length, offset);
      return buffer.subarray(0, bytesRead);
    },
  };
}
