/**
 * Test helper: a minimal PMD v4 that only lists material paths.
 * @param {string[]} names
 * @returns {Uint8Array}
 */
export function buildPmd(names) {
  const enc = new TextEncoder();
  const header = 64;
  const table = names.length * 4;
  const strings = names.map((n) => enc.encode(n + '\0'));
  const buf = new Uint8Array(header + table + strings.reduce((s, b) => s + b.length, 0));
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, 4, true); // version
  dv.setUint32(4, names.length, true); // material count
  dv.setUint32(56, header, true); // material offset
  let at = header + table;
  strings.forEach((s, i) => {
    dv.setUint32(header + i * 4, at, true);
    buf.set(s, at);
    at += s.length;
  });
  return buf;
}
