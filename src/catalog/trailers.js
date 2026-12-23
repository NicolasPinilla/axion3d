import { loadSii } from '../sii/sii.js';

// The game's trailer dealer sells trailers ready built: chassis, body, accessories and wheels that
// are known to go together. Those are what the viewer offers, so no invalid combination can be made.
const DEALER_ROOT = 'def/vehicle/trailer_dealer';
const OWNED_ROOT = 'def/vehicle/trailer_owned';

/**
 * @typedef {Pick<Trailer, 'chassis' | 'body' | 'accessories' | 'wheels'>} TrailerUnit
 */

/**
 * @typedef {object} Trailer
 * @property {string} id dealer file, e.g. "scs/scs_box_curtain"
 * @property {string} owner folder under def/vehicle/trailer_owned, e.g. "scs.box"
 * @property {string} brand
 * @property {string} name what carries the load and on how many axles
 * @property {string} chassis .sii path
 * @property {string | null} body .sii path; some trailers are a chassis alone
 * @property {string[]} units chassis and body unit names, which paint jobs are made for
 * @property {{ file: string, slot: string }[]} accessories .sii path and the locator it hangs on
 * @property {{ file: string, side: 'f' | 'r', offset: number }[]} wheels wheel parts by first wheel
 * @property {TrailerUnit[]} [slaves] what is towed behind the first one, in order: the other trailers
 *   of a train and the dollies between them
 */

/**
 * Every trailer of every dealer, single or in a train, by brand and name.
 * Unreadable files are left out.
 * @param {import('../vfs/vfs.js').Vfs} vfs
 * @param {import('./locale.js').Locale} locale
 * @returns {Promise<Trailer[]>}
 */
export async function listTrailers(vfs, locale) {
  /** Many presets share their definitions. @type {Map<string, Promise<{ name: string, props: import('../sii/sii.js').SiiUnit['props'] }>>} */
  const read = new Map();
  /** @param {string} file */
  const unitOf = (file) => {
    let found = read.get(file);
    if (!found) {
      found = loadSii((p) => vfs.readText(p), file)
        .then((units) => ({ name: units[0]?.name ?? '', props: units[0]?.props ?? {} }))
        .catch(() => ({ name: '', props: {} }));
      read.set(file, found);
    }
    return found;
  };
  /** @param {unknown} key */
  const word = (key) => (typeof key === 'string' && key ? locale.resolve(key) : '');

  /** @type {{ brand: string, id: string, trailer: Omit<Trailer, 'id' | 'brand' | 'name' | 'units'> }[]} */
  const found = [];
  for (const brand of (await vfs.list(DEALER_ROOT))?.dirs ?? []) {
    const dir = `${DEALER_ROOT}/${brand}`;
    for (const f of (await vfs.list(dir))?.files ?? []) {
      if (!f.endsWith('.sii')) continue;
      const trailer = await readPreset(vfs, `${dir}/${f}`).catch(() => null);
      if (trailer) found.push({ brand, id: `${brand}/${f.replace(/\.sii$/, '')}`, trailer });
    }
  }
  /** @type {Trailer[]} */
  const out = [];
  for (const { brand, id, trailer } of found) {
    const data = await unitOf(`${OWNED_ROOT}/${trailer.owner}/data.sii`);
    const [maker, series] = [data.props.info ?? []].flat().map(word);
    const body = trailer.body ? await unitOf(trailer.body) : null;
    const chassis = await unitOf(trailer.chassis);
    const load = body ? word(body.props.name) : series;
    const axles = word(chassis.props.name);
    const units = [chassis.name, body?.name ?? ''];
    for (const slave of trailer.slaves ?? []) {
      units.push((await unitOf(slave.chassis)).name);
      if (slave.body) units.push((await unitOf(slave.body)).name);
    }
    // a dolly only joins two trailers: it is not one more
    const towed = (trailer.slaves ?? []).filter((s) => !s.chassis.includes('dolly')).length;
    const train = ['', 'doble', 'triple'][towed] ?? '';
    out.push({
      ...trailer,
      units: [...new Set(units.filter(Boolean))],
      id,
      // SCS leaves its own trailers without a brand: the dealer folder names it
      brand: maker || brand.toUpperCase(),
      name: [load, axles, train].filter(Boolean).join(' · ') || trailer.owner,
    });
  }
  return out.sort((a, b) => a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name));
}

/**
 * @param {import('../vfs/vfs.js').Vfs} vfs
 * @param {string} file
 * @returns {Promise<Omit<Trailer, 'id' | 'brand' | 'name' | 'units'> | null>} null for a preset
 *   without chassis
 */
async function readPreset(vfs, file) {
  const units = await loadSii((p) => vfs.readText(p), file);
  const trailers = units.filter((u) => u.type === 'trailer');
  if (!trailers.length) return null;
  // a lone trailer owns every part; in a train each one lists its own
  if (trailers.length === 1) {
    const only = readUnit(units);
    return only.chassis ? only : null;
  }
  const chain = trailers.map(({ props }) => {
    const names = new Set([props.accessories ?? []].flat());
    return readUnit(units.filter((u) => names.has(u.name)));
  });
  if (chain.some((t) => !t.chassis)) return null;
  const [first, ...rest] = chain;
  const slaves = rest.map(({ chassis, body, accessories, wheels }) => ({
    chassis,
    body,
    accessories,
    wheels,
  }));
  return { ...first, slaves };
}

/** The parts one trailer is made of. @param {import('../sii/sii.js').SiiUnit[]} units */
function readUnit(units) {
  /** @type {Omit<Trailer, 'id' | 'brand' | 'name' | 'units' | 'slaves'>} */
  const out = { owner: '', chassis: '', body: null, accessories: [], wheels: [] };
  for (const { props } of units) {
    if (typeof props.data_path !== 'string') continue;
    const path = props.data_path.replace(/^\/+/, '');
    const wheel = /^def\/vehicle\/trailer_wheel\/([fr])_/.exec(path);
    if (wheel) {
      const side = /** @type {'f' | 'r'} */ (wheel[1]);
      out.wheels.push({ file: path, side, offset: Number(props.offset ?? 0) });
      continue;
    }
    const [, owner, kind, slot] =
      /^def\/vehicle\/trailer_owned\/([^/]+)\/([^/]+)(?:\/([^/]+))?/.exec(path) ?? [];
    if (!owner) continue;
    out.owner ||= owner;
    if (kind === 'chassis') out.chassis = path;
    else if (kind === 'body') out.body = path;
    else if (kind === 'accessory') {
      // the game writes "0" when the folder of the definition names the mount point
      const named =
        typeof props.slot_name === 'string' && props.slot_name !== '0' ? props.slot_name : '';
      out.accessories.push({ file: path, slot: named || slot });
    }
  }
  return out;
}
