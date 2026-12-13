// Minimal request/response messaging between the page and the game worker.

/**
 * Collect the ArrayBuffers inside a result so they are transferred instead of copied.
 * @param {unknown} value
 * @param {Set<ArrayBuffer>} [out]
 * @returns {ArrayBuffer[]}
 */
export function collectTransferables(value, out = new Set()) {
  if (ArrayBuffer.isView(value)) {
    if (value.buffer instanceof ArrayBuffer) out.add(value.buffer);
  } else if (Array.isArray(value)) {
    value.forEach((v) => collectTransferables(v, out));
  } else if (value && typeof value === 'object' && !(value instanceof Map)) {
    Object.values(value).forEach((v) => collectTransferables(v, out));
  }
  return [...out];
}

/**
 * Serve async handlers on a worker's global scope.
 * @param {Record<string, (...args: any[]) => Promise<unknown>>} handlers
 * @param {{ postMessage: (m: unknown, t?: Transferable[]) => void, onmessage: ((e: MessageEvent) => void) | null }} scope
 */
export function serve(handlers, scope) {
  scope.onmessage = async (event) => {
    const { id, method, args } = event.data;
    try {
      const handler = handlers[method];
      if (!handler) throw new Error(`Método desconocido: ${method}`);
      const result = await handler(...args);
      scope.postMessage({ id, result }, collectTransferables(result));
    } catch (e) {
      scope.postMessage({ id, error: e instanceof Error ? e.message : String(e) });
    }
  };
}

/**
 * Call the handlers of a worker as async functions.
 * @param {{ postMessage: (m: unknown) => void, onmessage: ((e: MessageEvent) => void) | null }} worker
 */
export function connect(worker) {
  let next = 1;
  /** @type {Map<number, { resolve: (v: any) => void, reject: (e: Error) => void }>} */
  const pending = new Map();
  worker.onmessage = (event) => {
    const { id, result, error } = event.data;
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    if (error !== undefined) p.reject(new Error(error));
    else p.resolve(result);
  };
  return {
    /** @param {string} method @param {unknown[]} args */
    call(method, ...args) {
      const id = next++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ id, method, args });
      });
    },
  };
}
