/**
 * Rules for combining a truck's parts: which cabins fit a chassis, which accessories fit a
 * cabin and chassis, and what the game mounts by default.
 *
 * `suitable_for` is an OR list of unit names (cabin, chassis or another accessory); an empty
 * list means "fits anything".
 */

/** @typedef {import('./truck-config.js').TruckConfig} TruckConfig */
/** @typedef {import('./truck-config.js').Accessory} Accessory */

/**
 * @param {{ suitableFor: string[] }} part
 * @param {Set<string>} units units already chosen (cabin, chassis, mounted accessories)
 */
export function isSuitable(part, units) {
  return part.suitableFor.length === 0 || part.suitableFor.some((u) => units.has(u));
}

/**
 * @param {TruckConfig} config
 * @param {string} id
 */
function cabinOf(config, id) {
  const cabin = config.cabins.find((c) => c.id === id);
  if (!cabin) throw new Error(`Cabina desconocida: ${id}`);
  return cabin;
}

/**
 * @param {TruckConfig} config
 * @param {string} id
 */
function chassisOf(config, id) {
  const chassis = config.chassis.find((c) => c.id === id);
  if (!chassis) throw new Error(`Chasis desconocido: ${id}`);
  return chassis;
}

/**
 * Cabins that can be mounted on a chassis.
 * @param {TruckConfig} config
 * @param {string} chassisId
 */
export function cabinsFor(config, chassisId) {
  const chassis = config.chassis.find((c) => c.id === chassisId);
  if (!chassis) return [];
  return config.cabins.filter((c) => isSuitable(c, new Set([chassis.unit])));
}

/**
 * Alternatives per mount point for a cabin and chassis. Accessories that only fit other
 * accessories show up once one of those is listed in `mountedUnits`.
 * @param {TruckConfig} config
 * @param {string} cabinId
 * @param {string} chassisId
 * @param {string[]} [mountedUnits]
 * @returns {Map<string, Accessory[]>}
 */
export function optionsBySlot(config, cabinId, chassisId, mountedUnits = []) {
  const units = new Set([
    cabinOf(config, cabinId).unit,
    chassisOf(config, chassisId).unit,
    ...mountedUnits,
  ]);
  /** @type {Map<string, Accessory[]>} */
  const out = new Map();
  for (const [slot, list] of config.accessoriesBySlot) {
    const fits = list.filter((a) => isSuitable(a, units));
    if (fits.length) out.set(slot, fits);
  }
  return out;
}

/**
 * The accessories the game mounts for a cabin and chassis: truck defaults, then chassis, then
 * cabin (the most specific wins), following each accessory's own `defaults` and `overrides`.
 * @param {TruckConfig} config
 * @param {string} cabinId
 * @param {string} chassisId
 * @returns {Map<string, Accessory>} mount point -> accessory
 */
export function defaultSetup(config, cabinId, chassisId) {
  const cabin = cabinOf(config, cabinId);
  const chassis = chassisOf(config, chassisId);
  const units = new Set([cabin.unit, chassis.unit]);
  /** @type {Map<string, Accessory>} */
  const setup = new Map();
  const visited = new Set();

  /** @param {string} file */
  const mount = (file) => {
    const accessory = config.accessoryByFile.get(file);
    if (!accessory || visited.has(file) || !isSuitable(accessory, units)) return;
    visited.add(file);
    setup.set(accessory.slot, accessory);
    units.add(accessory.unit);
    accessory.defaults.forEach(mount);
    accessory.overrides.forEach(mount);
  };

  [config.defaults, chassis.defaults, cabin.defaults].forEach((files) => files.forEach(mount));
  return setup;
}
