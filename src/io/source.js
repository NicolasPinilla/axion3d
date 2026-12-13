/**
 * Random-access byte source. In the browser it wraps a `Blob`/`File` (so a multi-GB archive is never
 * loaded whole); in tests it wraps a Node file or an in-memory buffer.
 * @typedef {object} ByteSource
 * @property {number} size
 * @property {(offset: number, length: number) => Promise<Uint8Array>} read
 */

/**
 * @param {Blob} blob
 * @returns {ByteSource}
 */
export function fromBlob(blob) {
  return {
    size: blob.size,
    async read(offset, length) {
      return new Uint8Array(await blob.slice(offset, offset + length).arrayBuffer());
    },
  };
}

/**
 * @param {Uint8Array} bytes
 * @returns {ByteSource}
 */
export function fromBytes(bytes) {
  return {
    size: bytes.length,
    async read(offset, length) {
      return bytes.subarray(offset, offset + length);
    },
  };
}
