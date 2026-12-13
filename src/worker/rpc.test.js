import { describe, expect, it } from 'vitest';
import { collectTransferables, connect, serve } from './rpc.js';

/** Two in-memory endpoints that deliver messages asynchronously, like a real worker. */
function pair() {
  /** @type {any} */
  const a = {
    onmessage: null,
    postMessage: (/** @type {any} */ data) => queueMicrotask(() => b.onmessage?.({ data })),
  };
  /** @type {any} */
  const b = {
    onmessage: null,
    postMessage: (/** @type {any} */ data) => queueMicrotask(() => a.onmessage?.({ data })),
  };
  return { page: a, worker: b };
}

describe('rpc', () => {
  it('calls a handler and returns its result', async () => {
    const { page, worker } = pair();
    serve({ add: async (/** @type {number} */ x, /** @type {number} */ y) => x + y }, worker);
    expect(await connect(page).call('add', 2, 3)).toBe(5);
  });

  it('turns a thrown error into a rejection', async () => {
    const { page, worker } = pair();
    serve(
      {
        boom: async () => {
          throw new Error('fallo');
        },
      },
      worker,
    );
    await expect(connect(page).call('boom')).rejects.toThrow('fallo');
    await expect(connect(page).call('nope')).rejects.toThrow(/desconocido/);
  });

  it('collects the buffers of typed arrays nested in a result', () => {
    const a = new Float32Array(4);
    const b = new Uint16Array(2);
    const found = collectTransferables({ pieces: [{ positions: a, indices: b }], map: new Map() });
    expect(found).toEqual([a.buffer, b.buffer]);
  });
});
