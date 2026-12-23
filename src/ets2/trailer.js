import { slotLabel } from '../catalog/categories.js';
import { loadSii } from '../sii/sii.js';
import { locatorsFor, shiftTyre, variantOf, visibleLocators, wheelSide } from './pmg.js';

/** Prefix of the groups and texture slots of the trailer, which keeps them apart from the truck's. */
export const TRAILER = 'trailer_';

const UPRIGHT = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/**
 * @typedef {import('./pmg.js').PmgLocator} Locator
 * @typedef {{ pmg: import('./pmg.js').Pmg, materials: string[], variants?: Map<string, boolean[]> }} Model
 */

/**
 * Couple a trailer of the game's dealer to the truck: chassis, body, accessories and wheels, moved
 * so the trailer's king pin sits on the truck's fifth wheel. In a train each one after the first
 * hangs on the rear coupling of the one ahead.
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
    if (typeof path !== 'string' || !path) return null;
    const variant = typeof unit?.props.variant === 'string' ? unit.props.variant : 'default';
    return variantOf(await loadModel(path.replace(/^\//, '')), variant);
  };

  /** @type {string[]} */
  const missing = [];
  /** @type {number[] | undefined} where the next trailer hangs */
  let coupling = truckLocators
    .filter((l) => l.name.startsWith('hook'))
    .sort((a, b) => a.name.localeCompare(b.name))[0]?.position;

  for (const [n, unit] of [trailer, ...(trailer.slaves ?? [])].entries()) {
    const prefix = n ? `${TRAILER}${n + 1}_` : TRAILER;
    const chassis = await modelOf(unit.chassis);
    if (!chassis) throw new Error(`Falta el chasis del remolque ${trailer.id}`);
    const locators = visibleLocators(chassis.pmg);
    const pin = locators.find((l) => l.name === 'hook');
    if (!pin || !coupling) return [...missing, 'hook'];
    // only along the ground: the wheels of all of them stay on the floor
    /** @type {number[]} */
    const offset = [coupling[0] - pin.position[0], 0, coupling[2] - pin.position[2]];
    const rear = locators.find((l) => l.name === 's_hook')?.position;
    coupling = rear && [rear[0] + offset[0], rear[1], rear[2] + offset[2]];

    await addModel(chassis, `${prefix}chassis`, trailer.name, [...UPRIGHT, ...offset]);

    const hangers = locators.map((l) => ({ ...l, host: hostOf(l, offset) }));
    const spot = locators.find((l) => l.name === 'body');
    if (unit.body && spot) {
      const body = await modelOf(unit.body);
      if (body) {
        const host = hostOf(spot, offset);
        await addModel(body, `${prefix}body`, trailer.name, host);
        // shortcut: bodies hang unrotated in the game, so their own mount points are only moved
        const at = [0, 1, 2].map((i) => host[9 + i]);
        hangers.push(...visibleLocators(body.pmg).map((l) => ({ ...l, host: hostOf(l, at) })));
      }
    }

    for (const { file, slot } of unit.accessories) {
      const model = await modelOf(file, 'exterior_model').catch(() => null);
      if (!model) continue;
      const found = locatorsFor(hangers, slot);
      if (!found.length) missing.push(`${prefix}${slot}`);
      for (const { host } of found)
        await addModel(model, `${prefix}${slot}`, slotLabel(slot), host);
    }

    // wheels are numbered two to an axle; each part says from which one on it is fitted
    for (const locator of locators) {
      const [, side, index] = /^wheel_([fr])_(\d+)/.exec(locator.name) ?? [];
      if (!side) continue;
      /** @type {Map<string, { file: string, offset: number }>} */
      const fitted = new Map();
      for (const wheel of unit.wheels) {
        const kind = wheel.file.split('/').at(-2) ?? '';
        if (wheel.side !== side || wheel.offset > Number(index)) continue;
        if (wheel.offset >= (fitted.get(kind)?.offset ?? 0)) fitted.set(kind, wheel);
      }
      const parts = [];
      for (const [kind, { file }] of fitted) {
        const unit = (await loadSii((p) => vfs.readText(p), file).catch(() => []))[0];
        const model = await modelOf(file).catch(() => null);
        if (model) parts.push({ kind, model, shift: Number(unit?.props.tire_shift ?? 0) });
      }
      const shift = parts.find((p) => p.shift)?.shift ?? 0;
      const x = locator.position[0];
      for (const { kind, model } of parts) {
        const hung = hostOf(locator, offset);
        const host = kind.endsWith('tire') ? shiftTyre(hung, x, shift) : hung;
        await addModel(wheelSide(model, x * host[0]), `${TRAILER}wheels`, 'Ruedas', host, true);
      }
    }
  }
  return missing;
}
