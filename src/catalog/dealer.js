import { loadSii } from '../sii/sii.js';
import { TRUCK_ROOT } from './trucks.js';

const DEALER_ROOT = 'def/vehicle/truck_dealer';

/**
 * A truck the in-game dealer sells ready built.
 * @typedef {object} DealerSetup
 * @property {string} truckId
 * @property {string} cabinId
 * @property {string} chassisId
 * @property {string[]} accessoryFiles
 */

/**
 * @param {import('../vfs/vfs.js').Vfs} vfs
 * @param {string} file
 * @returns {Promise<DealerSetup | null>} null when it names no truck, cabin or chassis
 */
async function readSetup(vfs, file) {
  /** @type {DealerSetup} */
  const setup = { truckId: '', cabinId: '', chassisId: '', accessoryFiles: [] };
  for (const unit of await loadSii((p) => vfs.readText(p), file)) {
    const path = typeof unit.props.data_path === 'string' ? unit.props.data_path : '';
    const clean = path.replace(/^\/+/, '');
    if (!clean.startsWith(`${TRUCK_ROOT}/`)) continue; // wheels and other shared parts
    const [truckId, kind, ...rest] = clean.slice(TRUCK_ROOT.length + 1).split('/');
    const id = rest.at(-1)?.replace(/\.sii$/, '') ?? '';
    if (kind === 'data.sii') setup.truckId = truckId;
    else if (kind === 'cabin') setup.cabinId = id;
    else if (kind === 'chassis') setup.chassisId = id;
    else if (kind === 'accessory') setup.accessoryFiles.push(clean);
  }
  return setup.truckId && setup.cabinId && setup.chassisId ? setup : null;
}

/**
 * Every preconfigured truck of every dealer, in folder and file order. Unreadable files are left out.
 * @param {import('../vfs/vfs.js').Vfs} vfs
 * @returns {Promise<DealerSetup[]>}
 */
export async function listDealerSetups(vfs) {
  /** @type {DealerSetup[]} */
  const out = [];
  for (const brand of (await vfs.list(DEALER_ROOT))?.dirs ?? []) {
    const dir = `${DEALER_ROOT}/${brand}`;
    for (const f of [...((await vfs.list(dir))?.files ?? [])].sort()) {
      if (!f.endsWith('.sii')) continue;
      const setup = await readSetup(vfs, `${dir}/${f}`).catch(() => null);
      if (setup) out.push(setup);
    }
  }
  return out;
}
