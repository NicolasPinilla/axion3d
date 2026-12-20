import { slotLabel } from '../catalog/categories.js';
import { loadSii } from '../sii/sii.js';
import { visibleLocators } from './pmg.js';

/** Prefix of the groups and texture slots of the trailer, which keeps them apart from the truck's. */
export const TRAILER = 'trailer_';

const UPRIGHT = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/**
 * @typedef {import('./pmg.js').PmgLocator} Locator
 * @typedef {{ pmg: import('./pmg.js').Pmg, materials: string[] }} Model
 */

/**
 * Couple a trailer of the game's dealer to the truck: chassis, body, accessories and wheels, moved
 * so the trailer's king pin sits on the truck's fifth wheel.
 * @param {object} rig
 * @param {import('../vfs/vfs.js').Vfs} rig.vfs
 * @param {import('../catalog/trailers.js').Trailer} rig.trailer
 * @param {Locator[]} rig.truckLocators
 * @param {(pmdPath: string) => Promise<Model>} rig.loadModel
 * @param {(model: Model, group: string, label: string, host: number[], fixed?: boolean) => Promise<void>} rig.addModel
 * @param {(locator: Locator, offset: number[]) => number[]} rig.hostOf
 * @returns {Promise<string[]>} mount points that could not be placed
 */
export async function coupleTrailer({ vfs, trailer, truckLocators, loadModel, addModel, hostOf }) {
  /** The model a definition names, null when it has none. @param {string} file */
  const modelOf = async (file, key = 'model') => {
    const unit = (await loadSii((p) => vfs.readText(p), file))[0];
    const path = unit?.props[key];
    return typeof path === 'string' && path ? loadModel(path.replace(/^\//, '')) : null;
  };

  const chassis = await modelOf(trailer.chassis);
  if (!chassis) throw new Error(`Falta el chasis del remolque ${trailer.id}`);
  const locators = visibleLocators(chassis.pmg);
  const pin = locators.find((l) => l.name === 'hook');
  const fifthWheel = truckLocators
    .filter((l) => l.name.startsWith('hook'))
    .sort((a, b) => a.name.localeCompare(b.name))[0];
  if (!pin || !fifthWheel) return ['hook'];
  // only along the ground: the wheels of both stay on the floor
  const offset = [fifthWheel.position[0] - pin.position[0], 0];
  offset.push(fifthWheel.position[2] - pin.position[2]);

  const origin = [...UPRIGHT, ...offset];
  await addModel(chassis, `${TRAILER}chassis`, trailer.name, origin);

  const hangers = locators.map((l) => ({ ...l, host: hostOf(l, offset) }));
  const spot = locators.find((l) => l.name === 'body');
  if (trailer.body && spot) {
    const body = await modelOf(trailer.body);
    if (body) {
      const host = hostOf(spot, offset);
      await addModel(body, `${TRAILER}body`, trailer.name, host);
      // shortcut: bodies hang unrotated in the game, so their own mount points are only moved
      const at = [0, 1, 2].map((i) => host[9 + i]);
      hangers.push(...visibleLocators(body.pmg).map((l) => ({ ...l, host: hostOf(l, at) })));
    }
  }

  /** @type {string[]} */
  const missing = [];
  for (const { file, slot } of trailer.accessories) {
    const model = await modelOf(file, 'exterior_model').catch(() => null);
    if (!model) continue;
    // some mount points are numbered on the chassis: "r_mudflap1" takes the "r_mudflap"
    const exact = hangers.filter((l) => l.name === slot);
    const found = exact.length ? exact : hangers.filter((l) => l.name.replace(/\d+$/, '') === slot);
    if (!found.length) missing.push(`${TRAILER}${slot}`);
    for (const { host } of exact.length ? found.slice(0, 1) : found)
      await addModel(model, `${TRAILER}${slot}`, slotLabel(slot), host);
  }

  // wheels are numbered two to an axle; each part says from which one on it is fitted
  for (const locator of locators) {
    const [, side, index] = /^wheel_([fr])_(\d+)/.exec(locator.name) ?? [];
    if (!side) continue;
    /** @type {Map<string, { file: string, offset: number }>} */
    const fitted = new Map();
    for (const wheel of trailer.wheels) {
      const kind = wheel.file.split('/').at(-2) ?? '';
      if (wheel.side !== side || wheel.offset > Number(index)) continue;
      if (wheel.offset >= (fitted.get(kind)?.offset ?? 0)) fitted.set(kind, wheel);
    }
    for (const { file } of fitted.values()) {
      const model = await modelOf(file).catch(() => null);
      if (model) await addModel(model, `${TRAILER}wheels`, 'Ruedas', hostOf(locator, offset), true);
    }
  }
  return missing;
}
