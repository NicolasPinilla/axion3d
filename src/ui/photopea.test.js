import { describe, expect, it } from 'vitest';
import { PHOTOPEA, photopea } from './photopea.js';

/** A window that only keeps its listener, and an iframe that records what it is sent. */
function rig() {
  /** @type {any[]} */
  const sent = [];
  const frame = { contentWindow: { postMessage: (/** @type {any} */ m) => sent.push(m) } };
  let listener = /** @type {(event: any) => void} */ (() => {});
  const host = /** @type {any} */ ({
    addEventListener: (/** @type {string} */ _type, /** @type {any} */ l) => (listener = l),
    removeEventListener: () => {},
  });
  const editor = photopea(frame, host);
  const say = (/** @type {any} */ data, origin = PHOTOPEA, source = frame.contentWindow) =>
    listener({ data, origin, source });
  return { editor, sent, say };
}

const tick = () => new Promise((resolve) => setTimeout(resolve));

describe('photopea', () => {
  it('waits for the editor to load and sends one request at a time', async () => {
    const { editor, sent, say } = rig();
    const first = editor.send('a');
    const second = editor.send('b');
    await tick();
    expect(sent).toEqual([]);

    say('done');
    await tick();
    expect(sent).toEqual(['a']);

    say('general');
    say('done');
    expect(await first).toEqual(['general']);
    await tick();
    expect(sent).toEqual(['a', 'b']);
    say('done');
    expect(await second).toEqual([]);
  });

  it('ignores messages from anyone but the editor in the iframe', async () => {
    const { editor, say } = rig();
    say('done');
    const reply = editor.send('a');
    await tick();
    say('fake', 'https://example.com');
    say('fake', PHOTOPEA, /** @type {any} */ ({}));
    say('real');
    say('done');
    expect(await reply).toEqual(['real']);
  });
});
