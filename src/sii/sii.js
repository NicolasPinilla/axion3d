/**
 * One unit of a SiiNunit file, e.g. `accessory_cabin_data : l2h1.volvo.fh_2024.cabin { ... }`.
 * Values stay as text (numbers are not converted); repeated or indexed keys become arrays.
 * @typedef {{ type: string, name: string, props: Record<string, string | (string | undefined)[]> }} SiiUnit
 */

const MAX_INCLUDE_DEPTH = 8;

/** Remove `#` and `//` comments that are outside double quotes. @param {string} line */
function stripComment(line) {
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') quoted = !quoted;
    else if (!quoted && (c === '#' || (c === '/' && line[i + 1] === '/'))) return line.slice(0, i);
  }
  return line;
}

/** @param {string} raw */
function parseValue(raw) {
  const v = raw.trim();
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) {
    return v.slice(1, -1).replace(/\\(.)/g, '$1');
  }
  return v;
}

/**
 * Parse a SiiNunit text whose `@include` lines were already expanded.
 * @param {string} text
 * @returns {SiiUnit[]}
 */
export function parseSii(text) {
  /** @type {SiiUnit[]} */
  const units = [];
  /** @type {SiiUnit | null} */
  let unit = null;
  let depth = 0;
  /** @type {{ type: string, name: string } | null} */
  let pending = null;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = stripComment(rawLine).trim();
    if (!line || line === 'SiiNunit') continue;
    if (line === '{') {
      depth++;
      if (depth === 2 && pending) {
        unit = { type: pending.type, name: pending.name, props: {} };
        units.push(unit);
        pending = null;
      }
      continue;
    }
    if (line === '}') {
      depth--;
      if (depth < 2) unit = null;
      continue;
    }
    if (depth === 1) {
      const m = /^([\w.]+)\s*:\s*(\S+)\s*(\{)?$/.exec(line);
      if (!m) continue;
      pending = { type: m[1], name: m[2] };
      if (m[3]) {
        depth++;
        unit = { type: m[1], name: m[2], props: {} };
        units.push(unit);
        pending = null;
      }
      continue;
    }
    if (depth === 2 && unit) {
      const m = /^([\w.]+)(?:\[(\d*)\])?\s*:\s*(.*)$/.exec(line);
      if (!m) continue;
      const [, key, index, raw] = m;
      const value = parseValue(raw);
      if (index === undefined) {
        unit.props[key] = value;
        continue;
      }
      const prev = unit.props[key];
      const arr = Array.isArray(prev) ? prev : [];
      if (index === '') arr.push(value);
      else arr[Number(index)] = value;
      unit.props[key] = arr;
    }
  }
  return units;
}

/** @param {string} path @param {string} include */
function resolveInclude(path, include) {
  if (include.startsWith('/')) return include.slice(1);
  const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : '';
  return dir + include;
}

/**
 * Read a .sii file and expand its `@include` lines (relative to the including file, or absolute
 * from the archive root when they start with `/`), then parse it.
 * @param {(path: string) => Promise<string | null>} read
 * @param {string} path
 * @returns {Promise<SiiUnit[]>}
 */
export async function loadSii(read, path) {
  /** @param {string} p @param {string[]} stack @returns {Promise<string>} */
  async function expand(p, stack) {
    if (stack.includes(p)) throw new Error(`Ciclo de @include en ${p}`);
    if (stack.length >= MAX_INCLUDE_DEPTH) throw new Error(`@include demasiado profundo en ${p}`);
    const text = await read(p);
    if (text === null) {
      const from = stack.at(-1);
      throw new Error(`No se encontró ${p}${from ? ` (incluido desde ${from})` : ''}`);
    }
    const out = [];
    for (const line of text.split(/\r?\n/)) {
      const m = /^\s*@include\s+"([^"]+)"/.exec(line);
      out.push(m ? await expand(resolveInclude(p, m[1]), [...stack, p]) : line);
    }
    return out.join('\n');
  }
  return parseSii(await expand(path.replace(/^\/+/, ''), []));
}
