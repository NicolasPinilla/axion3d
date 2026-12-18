import { loadSii } from '../sii/sii.js';
import { TRUCK_ROOT } from './trucks.js';

/**
 * A part the truck is built from.
 * @typedef {object} Part
 * @property {string} id file name without extension, e.g. "l3h3_aero"
 * @property {string} unit unit name used by `suitable_for`, e.g. "l3h3_aero.volvo.fh_2024.cabin"
 * @property {string} file path of the .sii inside the game, without leading slash
 * @property {string} name readable name
 * @property {string[]} suitableFor unit names this part can be combined with (empty = anything)
 * @property {string[]} defaults .sii paths mounted by default together with this part
 */

/**
 * @typedef {Part & { model: string, variant?: string, look?: string }} Cabin
 * @typedef {Part & { model: string, variant?: string, look?: string }} Chassis
 * @typedef {Part & {
 *   slot: string,
 *   type: string,
 *   models: { exterior?: string, interior?: string },
 *   overrides: string[],
 * }} Accessory
 */

/**
 * @typedef {Part & { model: string, extModel?: string }} Interior
 *
 * @typedef {object} TruckConfig
 * @property {string} id
 * @property {string} unit
 * @property {Cabin[]} cabins
 * @property {Chassis[]} chassis
 * @property {Interior[]} interiors
 * @property {Record<string, string>} fallback part kind -> file the truck is sold with ("f_tire" -> "1.sii")
 * @property {Map<string, Accessory[]>} accessoriesBySlot mount point -> alternatives
 * @property {Map<string, Accessory>} accessoryByFile
 * @property {string[]} defaults .sii paths of accessories every setup starts from
 * @property {string | undefined} defaultCabinId
 * @property {string | undefined} defaultChassisId
 * @property {string[]} warnings files that could not be read
 */

/** @param {string} p */
const clean = (p) => p.replace(/^\/+/, '');
/** @param {string | (string | undefined)[] | undefined} v @returns {string[]} */
const list = (v) =>
  (Array.isArray(v) ? v : v ? [v] : []).filter((x) => x !== undefined && x !== '').map(String);
/** @param {string | (string | undefined)[] | undefined} v */
const text = (v) => (typeof v === 'string' && v !== '' ? v : undefined);
/** @param {string} file */
const idOf = (file) => file.slice(file.lastIndexOf('/') + 1).replace(/\.sii$/, '');

/**
 * Everything the catalog knows about one truck: cabins, chassis and every accessory by mount point.
 * Files that cannot be parsed are skipped and reported in `warnings`.
 * @param {import('../vfs/vfs.js').Vfs} vfs
 * @param {import('./locale.js').Locale} locale
 * @param {string} truckId folder name, e.g. "volvo.fh_2024"
 * @returns {Promise<TruckConfig>}
 */
export async function loadTruckConfig(vfs, locale, truckId) {
  const root = `${TRUCK_ROOT}/${truckId}`;
  if (!vfs.has(`${root}/data.sii`)) throw new Error(`No se encontró el camión "${truckId}"`);
  const read = (/** @type {string} */ p) => vfs.readText(p);
  /** @type {string[]} */
  const warnings = [];

  /**
   * @param {string} file
   * @param {(type: string) => boolean} accept
   */
  async function unitOf(file, accept) {
    try {
      return (await loadSii(read, file)).find((u) => accept(u.type));
    } catch (e) {
      warnings.push(`${file}: ${e instanceof Error ? e.message : e}`);
      return undefined;
    }
  }

  /** @param {string} file @param {import('../sii/sii.js').SiiUnit} u @returns {Part} */
  const part = (file, u) => ({
    id: idOf(file),
    unit: u.name,
    file,
    name: locale.resolve(text(u.props.name) ?? idOf(file)),
    suitableFor: list(u.props.suitable_for),
    defaults: list(u.props.defaults).map(clean),
  });

  const data = await unitOf(`${root}/data.sii`, (t) => t === 'accessory_truck_data');
  const fallback = Object.fromEntries(list(data?.props.fallback).map((f) => f.split('|')));

  /** @param {'cabin' | 'chassis'} kind @param {string} type */
  async function readParts(kind, type) {
    const out = [];
    for (const f of (await vfs.list(`${root}/${kind}`))?.files ?? []) {
      if (!f.endsWith('.sii')) continue;
      const file = `${root}/${kind}/${f}`;
      const u = await unitOf(file, (t) => t === type);
      if (!u) continue;
      out.push({
        ...part(file, u),
        model: clean(text(u.props.detail_model) ?? text(u.props.model) ?? ''),
        variant: text(u.props.variant),
        look: text(u.props.look),
      });
    }
    return out;
  }

  const cabins = await readParts('cabin', 'accessory_cabin_data');
  const chassis = await readParts('chassis', 'accessory_chassis_data');

  /** @type {Interior[]} */
  const interiors = [];
  for (const f of (await vfs.list(`${root}/interior`))?.files ?? []) {
    if (!f.endsWith('.sii')) continue;
    const file = `${root}/interior/${f}`;
    const u = await unitOf(file, (t) => t === 'accessory_interior_data');
    const model = text(u?.props.model);
    if (!u || !model) continue;
    const ext = text(u.props.ext_model);
    interiors.push({ ...part(file, u), model: clean(model), ...(ext && { extModel: clean(ext) }) });
  }

  /** @type {Map<string, Accessory[]>} */
  const accessoriesBySlot = new Map();
  /** @type {Map<string, Accessory>} */
  const accessoryByFile = new Map();
  const accRoot = `${root}/accessory`;
  for (const slot of (await vfs.list(accRoot))?.dirs ?? []) {
    for (const f of (await vfs.list(`${accRoot}/${slot}`))?.files ?? []) {
      if (!f.endsWith('.sii')) continue;
      const file = `${accRoot}/${slot}/${f}`;
      const u = await unitOf(file, (t) => /^accessory_.*addon/.test(t));
      if (!u) continue;
      const exterior = text(u.props.exterior_model);
      const interior = text(u.props.interior_model);
      /** @type {Accessory} */
      const accessory = {
        ...part(file, u),
        id: u.name.split('.')[0],
        slot,
        type: u.type,
        models: {
          ...(exterior && { exterior: clean(exterior) }),
          ...(interior && { interior: clean(interior) }),
        },
        overrides: list(u.props.overrides).map(clean),
      };
      accessoryByFile.set(file, accessory);
      const bucket = accessoriesBySlot.get(slot);
      if (bucket) bucket.push(accessory);
      else accessoriesBySlot.set(slot, [accessory]);
    }
  }

  return {
    id: truckId,
    unit: data?.name ?? `vehicle.${truckId}`,
    cabins,
    chassis,
    interiors,
    fallback,
    accessoriesBySlot,
    accessoryByFile,
    defaults: list(data?.props.defaults).map(clean),
    defaultCabinId: fallback.cabin?.replace(/\.sii$/, ''),
    defaultChassisId: fallback.chassis?.replace(/\.sii$/, ''),
    warnings,
  };
}
