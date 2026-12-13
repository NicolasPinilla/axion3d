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

/**
 * @typedef {object} SideEffect
 * @property {string} slot mount point that changed because of the user's choice
 * @property {'added' | 'replaced' | 'removed'} kind
 * @property {Accessory | undefined} from what was mounted before
 * @property {Accessory | undefined} to what is mounted now
 */

/**
 * Change one mount point and work out everything else that follows from it: the accessory's
 * `overrides` replace others, its `defaults` fill empty mount points, and anything that no
 * longer fits the new combination (`suitable_for`) is removed.
 * @param {TruckConfig} config
 * @param {string} cabinId
 * @param {string} chassisId
 * @param {Map<string, Accessory>} selection
 * @param {string} slot mount point the user changed
 * @param {Accessory | null} accessory the new choice, or null to leave the mount point empty
 * @returns {{ selection: Map<string, Accessory>, effects: SideEffect[] }}
 */
export function applyChoice(config, cabinId, chassisId, selection, slot, accessory) {
  const cabin = cabinOf(config, cabinId);
  const chassis = chassisOf(config, chassisId);
  const next = new Map(selection);
  if (accessory) next.set(slot, accessory);
  else next.delete(slot);

  const visited = new Set();
  /** @param {string} file @param {boolean} replace */
  const mount = (file, replace) => {
    const a = config.accessoryByFile.get(file);
    if (!a || visited.has(file)) return;
    visited.add(file);
    if (!replace && next.has(a.slot)) return;
    next.set(a.slot, a);
    a.overrides.forEach((f) => mount(f, true));
    a.defaults.forEach((f) => mount(f, false));
  };
  if (accessory) {
    visited.add(accessory.file);
    accessory.overrides.forEach((f) => mount(f, true));
    accessory.defaults.forEach((f) => mount(f, false));
  }

  for (let changed = true; changed;) {
    changed = false;
    const units = new Set([cabin.unit, chassis.unit, ...[...next.values()].map((a) => a.unit)]);
    for (const [s, a] of next) {
      if (!isSuitable(a, units)) {
        next.delete(s);
        changed = true;
      }
    }
  }

  /** @type {SideEffect[]} */
  const effects = [];
  for (const s of new Set([...selection.keys(), ...next.keys()])) {
    if (s === slot) continue;
    const from = selection.get(s);
    const to = next.get(s);
    if (from?.file === to?.file) continue;
    effects.push({ slot: s, kind: !from ? 'added' : !to ? 'removed' : 'replaced', from, to });
  }
  return { selection: next, effects };
}
