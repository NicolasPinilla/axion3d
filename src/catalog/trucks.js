import { loadSii } from '../sii/sii.js';
import { isBaseArchive } from '../vfs/mount-order.js';

export const TRUCK_ROOT = 'def/vehicle/truck';

/**
 * @typedef {object} Truck
 * @property {string} id folder under def/vehicle/truck, e.g. "volvo.fh_2024"
 * @property {string} unit unit name in data.sii, e.g. "vehicle.volvo.fh_2024"
 * @property {string} brand
 * @property {string} series
 * @property {string} name brand and series, e.g. "Volvo FH6"
 * @property {'base' | 'dlc'} origin
 * @property {string} archive archive that supplies data.sii
 */

/**
 * Every truck defined in the installed game, sorted by name.
 * @param {import('../vfs/vfs.js').Vfs} vfs
 * @param {import('./locale.js').Locale} locale
 * @returns {Promise<Truck[]>}
 */
export async function listTrucks(vfs, locale) {
  const root = await vfs.list(TRUCK_ROOT);
  /** @type {Truck[]} */
  const trucks = [];
  for (const id of root?.dirs ?? []) {
    const path = `${TRUCK_ROOT}/${id}/data.sii`;
    if (!vfs.has(path)) continue;
    const unit = (await loadSii((p) => vfs.readText(p), path)).find(
      (u) => u.type === 'accessory_truck_data',
    );
    if (!unit) continue;
    const info = Array.isArray(unit.props.info) ? unit.props.info : [];
    // info[0] brand, info[1] series; info[4], when present, is the shorter series name.
    const brand = locale.resolve(info[0] ?? '');
    const series = locale.resolve(info[4] || info[1] || '');
    const archive = vfs.origin(path) ?? '';
    trucks.push({
      id,
      unit: unit.name,
      brand,
      series,
      name: `${brand} ${series}`.trim(),
      origin: isBaseArchive(archive) ? 'base' : 'dlc',
      archive,
    });
  }
  return trucks.sort((a, b) => a.name.localeCompare(b.name));
}
