import { mergeGeneral } from './general.js';
import { classifyMaterial, parseMat, parsePmdMaterials } from './materials.js';
import { parsePmg, pieceGeometry, visibleLocators, visiblePieces } from './pmg.js';

/** Template size used for every texture slot until the user loads an image. */
export const DEFAULT_SLOT_SIZE = 4096;

/**
 * @typedef {object} ModelPiece
 * @property {string} group cabin ("cab"), "chassis" or the mount point of the accessory
 * @property {string | null} paintSlot id of the texture slot the piece takes, or null
 * @property {Float32Array} positions x, y, z in truck space
 * @property {Float32Array} normals
 * @property {Float32Array | null} uvs paint UV (only for paintable pieces)
 * @property {Uint16Array} indices
 * @property {string} color approximate color when not paintable
 * @property {number} opacity
 *
 * @typedef {object} TextureSlot
 * @property {string} id
 * @property {string} label
 * @property {number} width
 * @property {number} height
 * @property {string[]} [parts] mount points sharing the texture (general slot only)
 *
 * @typedef {object} TruckModel
 * @property {ModelPiece[]} pieces
 * @property {TextureSlot[]} slots
 * @property {{ id: string, label: string }[]} groups
 * @property {string[]} missing mount points without a host locator on the cabin or chassis
 */

/** Rotation matrix (row-major) from a quaternion given as w, x, y, z. @param {number[]} q */
function rotationMatrix(q) {
  const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  const [w, x, y, z] = q.map((v) => v / n);
  return [
    1 - 2 * (y * y + z * z),
    2 * (x * y - z * w),
    2 * (x * z + y * w),
    2 * (x * y + z * w),
    1 - 2 * (x * x + z * z),
    2 * (y * z - x * w),
    2 * (x * z - y * w),
    2 * (y * z + x * w),
    1 - 2 * (x * x + y * y),
  ];
}

/**
 * @param {Float32Array} src
 * @param {number[] | null} host `{ rotation, position }` flattened as [matrix(9), translation(3)]
 */
function transform(src, host) {
  if (!host) return src;
  const out = new Float32Array(src.length);
  for (let i = 0; i < src.length; i += 3) {
    const [x, y, z] = [src[i], src[i + 1], src[i + 2]];
    out[i] = host[0] * x + host[1] * y + host[2] * z + host[9];
    out[i + 1] = host[3] * x + host[4] * y + host[5] * z + host[10];
    out[i + 2] = host[6] * x + host[7] * y + host[8] * z + host[11];
  }
  return out;
}

/** Same as `transform` but without translation, for normals. @param {Float32Array} src @param {number[] | null} host */
function rotate(src, host) {
  return host ? transform(src, [...host.slice(0, 9), 0, 0, 0]) : src;
}

/**
 * Assemble the 3D model of a truck setup: cabin, chassis and the chosen accessories, each
 * accessory hung on the locator named after its mount point.
 * @param {import('../vfs/vfs.js').Vfs} vfs
 * @param {import('../catalog/locale.js').Locale} locale
 * @param {import('../catalog/truck-config.js').TruckConfig} config
 * @param {{ cabinId: string, chassisId: string, accessories: import('../catalog/truck-config.js').Accessory[], only?: string }} selection
 *   `only` keeps just the pieces of one mount point (used for previews of single accessories)
 * @returns {Promise<TruckModel>}
 */
export async function assembleTruck(
  vfs,
  locale,
  config,
  { cabinId, chassisId, accessories, only },
) {
  const cabin = config.cabins.find((c) => c.id === cabinId);
  const chassis = config.chassis.find((c) => c.id === chassisId);
  if (!cabin) throw new Error(`Cabina desconocida: ${cabinId}`);
  if (!chassis) throw new Error(`Chasis desconocido: ${chassisId}`);

  /** @type {Map<string, import('./materials.js').MatInfo | null>} */
  const matCache = new Map();
  /** @param {string} path */
  async function matInfo(path) {
    if (!matCache.has(path)) {
      const text = await vfs.readText(path);
      matCache.set(path, text === null ? null : parseMat(text));
    }
    return matCache.get(path) ?? null;
  }

  /** @param {string} pmdPath */
  async function loadModel(pmdPath) {
    const pmgBytes = await vfs.read(pmdPath.replace(/\.pmd$/, '.pmg'));
    const pmdBytes = await vfs.read(pmdPath);
    if (!pmgBytes || !pmdBytes) throw new Error(`Falta el modelo ${pmdPath}`);
    const pmg = parsePmg(pmgBytes);
    return { pmg, materials: parsePmdMaterials(pmdBytes) };
  }

  /** @type {ModelPiece[]} */
  const pieces = [];
  /** @type {TextureSlot[]} */
  const slots = [];
  /** @type {{ id: string, label: string }[]} */
  const groups = [];

  /**
   * @param {{ pmg: import('./pmg.js').Pmg, materials: string[] }} model
   * @param {string} group
   * @param {string} label
   * @param {number[] | null} host
   */
  async function addModel(model, group, label, host) {
    if (only && group !== only) return;
    groups.push({ id: group, label });
    for (const piece of visiblePieces(model.pmg)) {
      if (piece.vertexCount === 0) continue;
      const matPath = model.materials[piece.material];
      const look = classifyMaterial(matPath ? await matInfo(matPath) : null);
      if (look.skip) continue;
      const geo = pieceGeometry(model.pmg, piece);
      const sets = geo.uvSets.length;
      const paintUv = look.paintable && sets > 0 ? geo.uvSets[sets >= 3 ? 1 : 0] : null;
      if (paintUv && !slots.some((s) => s.id === group)) {
        slots.push({ id: group, label, width: DEFAULT_SLOT_SIZE, height: DEFAULT_SLOT_SIZE });
      }
      pieces.push({
        group,
        paintSlot: paintUv ? group : null,
        positions: transform(geo.positions, host),
        normals: rotate(geo.normals ?? new Float32Array(geo.positions.length), host),
        uvs: paintUv,
        indices: geo.indices,
        color: look.color,
        opacity: look.opacity,
      });
    }
  }

  const cabinModel = await loadModel(cabin.model);
  const chassisModel = await loadModel(chassis.model);
  await addModel(cabinModel, 'cab', cabin.name, null);
  await addModel(chassisModel, 'chassis', chassis.name, null);

  const locators = [...visibleLocators(cabinModel.pmg), ...visibleLocators(chassisModel.pmg)];
  /** @type {string[]} */
  const missing = [];
  for (const accessory of accessories) {
    const pmdPath = accessory.models.exterior;
    if (!pmdPath) continue;
    const locator = locators.find((l) => l.name === accessory.slot);
    if (!locator) {
      missing.push(accessory.slot);
      continue;
    }
    const host = [...rotationMatrix(locator.rotation), ...locator.position];
    await addModel(await loadModel(pmdPath), accessory.slot, accessory.name, host);
  }
  return { pieces, slots: only ? slots : mergeGeneral(pieces, slots), groups, missing };
}
