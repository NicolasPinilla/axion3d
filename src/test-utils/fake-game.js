import { HashFS } from '../hashfs/hashfs.js';
import { fromBytes } from '../io/source.js';
import { Vfs } from '../vfs/vfs.js';
import { buildScs } from './build-scs.js';

/**
 * Test helper: a Vfs built from in-memory archives, `{ 'name.scs': { path: content } }`, in the
 * given order (lowest priority first).
 * @param {Record<string, Record<string, string | Uint8Array>>} archives
 * @returns {Promise<Vfs>}
 */
export async function fakeGame(archives) {
  const list = [];
  for (const [name, files] of Object.entries(archives)) {
    list.push(await HashFS.open(fromBytes(buildScs(files)), name));
  }
  return new Vfs(list);
}

/** @param {string} type @param {string} name @param {Record<string, string | string[]>} props */
export function sii(type, name, props) {
  const lines = [];
  for (const [k, v] of Object.entries(props)) {
    if (Array.isArray(v)) v.forEach((x) => lines.push(`\t${k}[]: "${x}"`));
    else lines.push(`\t${k}: "${v}"`);
  }
  return `SiiNunit\n{\n${type} : ${name}\n{\n${lines.join('\n')}\n}\n}\n`;
}
