// Talking to Photopea in an iframe (https://www.photopea.com/api/live): a string is run as a
// script, bytes are opened as a file, and "done" comes back when either has finished.

export const PHOTOPEA = 'https://www.photopea.com';

/** A script that fails never says "done", so nothing is waited for longer than this. */
const TIMEOUT = 60_000;

/**
 * One request at a time: the answers carry nothing that says which message they belong to.
 * @param {{ contentWindow: { postMessage: (message: any, origin: string) => void } | null }} frame
 *   the iframe, before it starts loading
 * @param {Pick<Window, 'addEventListener' | 'removeEventListener'>} [host]
 */
export function photopea(frame, host = window) {
  /** @type {{ got: any[], end: (error?: Error) => void } | null} */
  let waiting = null;

  /** @param {Event} event */
  const onMessage = (event) => {
    const e = /** @type {MessageEvent} */ (event);
    if (e.origin !== PHOTOPEA || e.source !== frame.contentWindow || !waiting) return;
    if (e.data === 'done') waiting.end();
    else waiting.got.push(e.data);
  };
  host.addEventListener('message', onMessage);

  /** What arrives before the next "done". @returns {Promise<any[]>} */
  const answer = () =>
    new Promise((resolve, reject) => {
      /** @type {any[]} */
      const got = [];
      const timer = setTimeout(() => end(new Error('Photopea no respondió')), TIMEOUT);
      const end = (/** @type {Error | undefined} */ error) => {
        clearTimeout(timer);
        waiting = null;
        if (error) reject(error);
        else resolve(got);
      };
      waiting = { got, end };
    });

  // it says "done" once by itself, when it has loaded
  let queue = answer();

  return {
    ready: queue,
    /**
     * Run a script or open a file.
     * @param {string | ArrayBuffer} message
     * @returns {Promise<any[]>} what the script sent back
     */
    send(message) {
      const run = () => {
        const reply = answer();
        frame.contentWindow?.postMessage(message, PHOTOPEA);
        return reply;
      };
      // a request that failed does not hold back the ones after it
      queue = queue.then(run, run);
      return queue;
    },
    close() {
      host.removeEventListener('message', onMessage);
    },
  };
}
