import { loadSii } from '../sii/sii.js';
import { mergeGeneral } from './general.js';
import { classifyMaterial, parseMat, parsePmdMaterials, parsePmdVariants } from './materials.js';
import {
  locatorsFor,
  parsePmg,
  pieceGeometry,
  shiftTyre,
  visibleLocators,
  visiblePieces,
  wheelSide,
} from './pmg.js';
import { coupleTrailer, TRAILER } from './trailer.js';
import { windOutward } from './winding.js';

/** Template size used for every texture slot until the user loads an image. */
export const DEFAULT_SLOT_SIZE = 4096;

/**
 * @typedef {object} ModelPiece
 * @property {string} group cabin ("cab"), "chassis" or the mount point of the accessory
 * @property {string | null} paintSlot id of the texture slot the piece takes, or null
 * @property {Float32Array} positions x, y, z in truck space
 * @property {Float32Array} normals
 * @property {Float32Array | null} uvs paint UV (only for paintable pieces)
 * @property {Float32Array | null} [colors] per-vertex tint of a scene: the workshop is painted with it
 * @property {Uint16Array} indices
 * @property {string} color approximate color when not paintable
 * @property {number} opacity
 * @property {string | null} map game texture (.tobj) drawn on a non-paintable piece
 * @property {Float32Array | null} mapUv texture coordinates for `map`
 * @property {boolean} [overlay] laid flat on another surface
 * @property {boolean} cutout the texture's alpha cuts the shape out
 * @property {boolean} glow light-emitting surface
 * @property {boolean} metal bare metal
 * @property {number[] | null} tint diffuse color that multiplies `map`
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

/** Bounding box [min, max] of some pieces, null when there are none. @param {ModelPiece[]} list */
function boxOf(list) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const { positions } of list)
    for (let i = 0; i < positions.length; i += 3)
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], positions[i + k]);
        max[k] = Math.max(max[k], positions[i + k]);
      }
  return Number.isFinite(min[0]) ? [min, max] : null;
}

/**
 * Assemble the 3D model of a truck setup: cabin, chassis and the chosen accessories, each
 * accessory hung on the locator named after its mount point. A trailer is coupled behind it.
 * @param {import('../vfs/vfs.js').Vfs} vfs
 * @param {import('../catalog/locale.js').Locale} locale
 * @param {import('../catalog/truck-config.js').TruckConfig} config
 * @param {{ cabinId: string, chassisId: string, accessories: import('../catalog/truck-config.js').Accessory[], only?: string, trailer?: import('../catalog/trailers.js').Trailer | null }} selection
 *   `only` keeps just the pieces of one mount point (used for previews of single accessories)
 * @returns {Promise<TruckModel>}
 */
export async function assembleTruck(
  vfs,
  locale,
  config,
  { cabinId, chassisId, accessories, only, trailer },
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
    const variants = parsePmdVariants(pmdBytes);
    return { pmg, materials: parsePmdMaterials(pmdBytes), variants };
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
   * @param {boolean} [fixed] never takes the user's paint (wheels, interior)
   */
  async function addModel(model, group, label, host, fixed = false) {
    if (only && group !== only) return;
    if (!groups.some((g) => g.id === group)) groups.push({ id: group, label });
    for (const piece of visiblePieces(model.pmg)) {
      if (piece.vertexCount === 0) continue;
      const matPath = model.materials[piece.material];
      const look = classifyMaterial(matPath ? await matInfo(matPath) : null);
      if (look.skip) continue;
      const geo = pieceGeometry(model.pmg, piece);
      const sets = geo.uvSets.length;
      const paintUv =
        look.paintable && !fixed && sets > 0
          ? geo.uvSets[sets >= 3 || (look.altUv && sets === 2) ? 1 : 0]
          : null;
      if (paintUv && !slots.some((s) => s.id === group)) {
        slots.push({ id: group, label, width: DEFAULT_SLOT_SIZE, height: DEFAULT_SLOT_SIZE });
      }
      const positions = transform(geo.positions, host);
      const normals = rotate(geo.normals ?? new Float32Array(geo.positions.length), host);
      pieces.push({
        group,
        paintSlot: paintUv ? group : null,
        positions,
        normals,
        uvs: paintUv,
        indices: windOutward(positions, normals, geo.indices),
        color: look.color,
        opacity: look.opacity,
        map: paintUv ? null : look.map,
        mapUv: !paintUv && look.map ? (geo.uvSets[0] ?? null) : null,
        cutout: look.cutout,
        overlay: look.overlay,
        colors: look.tinted ? geo.colors : null,
        glow: look.glow,
        metal: look.metal,
        tint: paintUv ? null : look.tint,
      });
    }
  }

  const cabinModel = await loadModel(cabin.model);
  const chassisModel = await loadModel(chassis.model);
  await addModel(cabinModel, 'cab', cabin.name, null);
  await addModel(chassisModel, 'chassis', chassis.name, null);

  /** @param {{ suitableFor: string[] }} part */
  const fits = (part) => !part.suitableFor.length || part.suitableFor.includes(cabin.unit);
  const locators = [...visibleLocators(cabinModel.pmg), ...visibleLocators(chassisModel.pmg)];
  /** @type {string[]} */
  const missing = [];
  for (const accessory of accessories) {
    const pmdPath = accessory.models.exterior;
    if (!pmdPath) continue;
    const found = locatorsFor(locators, accessory.slot);
    if (!found.length) {
      missing.push(accessory.slot);
      continue;
    }
    const model = await loadModel(pmdPath);
    for (const locator of found)
      await addModel(model, accessory.slot, accessory.name, hostOf(locator));
  }

  // wheels: tire, rim parts and nuts of the setup the truck is sold with, on every wheel locator
  if (!only || only === 'wheels') {
    /** @type {Map<string, { part: string, model: Awaited<ReturnType<typeof loadModel>> }[]>} */
    const wheelParts = new Map([
      ['f', []],
      ['r', []],
    ]);
    /** How far each axle's rim moves the tyre. @type {Map<string, number>} */
    const tyreShift = new Map();
    for (const [kind, file] of Object.entries(config.fallback)) {
      const [, side, part] = /^([fr])_(tire|wheel|rim|disc|hub|nuts|cover)$/.exec(kind) ?? [];
      if (!side) continue;
      const path = `def/vehicle/${kind}/${file}`;
      try {
        const unit = (await loadSii((p) => vfs.readText(p), path))[0];
        const model = typeof unit?.props.model === 'string' ? unit.props.model : '';
        const shift = Number(unit?.props.tire_shift ?? 0);
        if (shift) tyreShift.set(side, shift);
        if (model)
          wheelParts.get(side)?.push({ part, model: await loadModel(model.replace(/^\//, '')) });
      } catch {
        // a wheel part the game lacks is left out
      }
    }
    for (const locator of locators) {
      const side = /^wheel_([fr])_/.exec(locator.name)?.[1];
      if (!side) continue;
      const x = locator.position[0];
      for (const { part, model } of wheelParts.get(side) ?? []) {
        const hung = hostOf(locator);
        const shift = tyreShift.get(side) ?? 0;
        const host = part === 'tire' ? shiftTyre(hung, x, shift) : hung;
        await addModel(wheelSide(model, x * host[0]), 'wheels', 'Ruedas', host, true);
      }
    }
  }
  // right-hand drive interiors are mirrored: take them only for a cabin built that way
  const rightHand = cabin.variant === 'cabin_uk';
  const sameSide = (/** @type {import('../catalog/truck-config.js').Interior} */ i) =>
    /_uk\b|\/uk\//.test(`${i.file} ${i.model}`) === rightHand;
  const interior =
    config.interiors.find(
      (i) => i.file.endsWith(`/${config.fallback.interior}`) && fits(i) && sameSide(i),
    ) ??
    config.interiors.find((i) => fits(i) && sameSide(i)) ??
    config.interiors.find(fits);
  if (interior && (!only || only === 'interior')) {
    // only the inside: the shell the game keeps for it (`extModel`) is a second cabin that clips the real one
    for (const path of [interior.model]) {
      try {
        const model = await loadModel(path);
        // the model of the interior has its own origin: the cabin names the spot it hangs on, and
        // without one the steering wheel of both is made to coincide
        let host = null;
        if (path === interior.model) {
          const spot = visibleLocators(cabinModel.pmg).find((l) => l.name === 'interior');
          const own = visibleLocators(model.pmg).find((l) => l.name === 'steering_w');
          const cab = visibleLocators(cabinModel.pmg).find((l) => l.name === 'swheel');
          if (spot) host = [...rotationMatrix(spot.rotation), ...spot.position];
          else if (own && cab)
            host = [1, 0, 0, 0, 1, 0, 0, 0, 1, ...cab.position.map((v, i) => v - own.position[i])];
        }
        await addModel(model, 'interior', 'Interior', host, true);
      } catch {
        // the interior is optional
      }
    }
  }
  if (trailer && !only) {
    const rig = { vfs, trailer, truckLocators: locators, loadModel, addModel, hostOf };
    missing.push(...(await coupleTrailer(rig)));
  }
  // a piece of the interior whose middle lies outside the cabin does not belong in it
  const shell = boxOf(pieces.filter((p) => p.group === 'cab'));
  const kept = shell
    ? pieces.filter((p) => {
        if (p.group !== 'interior') return true;
        const c = boxOf([p]);
        return (
          !c ||
          [0, 1, 2].every(
            (k) =>
              (c[0][k] + c[1][k]) / 2 > shell[0][k] - 0.05 &&
              (c[0][k] + c[1][k]) / 2 < shell[1][k] + 0.05,
          )
        );
      })
    : pieces;
  if (only) return { pieces: kept, slots, groups, missing };
  // truck and trailer are painted apart: each gets its own shared texture
  const towed = slots.filter((s) => s.id.startsWith(TRAILER));
  const textures = [
    ...mergeGeneral(
      kept,
      slots.filter((s) => !towed.includes(s)),
    ),
  ];
  // and so is each trailer of a train: "trailer_", "trailer_2_", ...
  const prefixOf = (/** @type {string} */ id) => /^trailer_(\d+_)?/.exec(id)?.[0] ?? TRAILER;
  for (const prefix of new Set(towed.map((s) => prefixOf(s.id)))) {
    const own = towed.filter((s) => prefixOf(s.id) === prefix);
    textures.push(...mergeGeneral(kept, own, `${prefix}body`, `${prefix}general`));
  }
  return { pieces: kept, slots: textures, groups, missing };
}

/**
 * Where a model hung on a locator goes, as `transform` takes it.
 * @param {import('./pmg.js').PmgLocator} locator
 * @param {number[]} [offset] added to the position
 */
function hostOf(locator, offset = [0, 0, 0]) {
  return [...rotationMatrix(locator.rotation), ...locator.position.map((v, i) => v + offset[i])];
}

/**
 * A fixed scene of the game made of one model, such as the workshop the truck is shown in.
 * @param {import('../vfs/vfs.js').Vfs} vfs
 * @param {string} pmdPath
 * @returns {Promise<ModelPiece[]>}
 */
export async function assembleScene(vfs, pmdPath) {
  const path = pmdPath.replace(/^\//, '');
  const pmgBytes = await vfs.read(path.replace(/\.pmd$/, '.pmg'));
  const pmdBytes = await vfs.read(path);
  if (!pmgBytes || !pmdBytes) throw new Error(`Falta el modelo ${pmdPath}`);
  const pmg = parsePmg(pmgBytes);
  const materials = parsePmdMaterials(pmdBytes);
  /** @type {Map<string, import('./materials.js').MatInfo | null>} */
  const known = new Map();
  /** @type {ModelPiece[]} */
  const pieces = [];
  for (const piece of visiblePieces(pmg)) {
    if (piece.vertexCount === 0) continue;
    const matPath = materials[piece.material];
    if (matPath && !known.has(matPath)) {
      const text = await vfs.readText(matPath.replace(/^\//, ''));
      known.set(matPath, text === null ? null : parseMat(text));
    }
    const look = classifyMaterial(matPath ? (known.get(matPath) ?? null) : null);
    if (look.skip || look.overlay) continue;
    const geo = pieceGeometry(pmg, piece);
    const positions = geo.positions;
    const normals = geo.normals ?? new Float32Array(positions.length);
    pieces.push({
      group: 'workshop',
      paintSlot: null,
      positions,
      normals,
      uvs: null,
      colors: geo.colors,
      indices: windOutward(positions, normals, geo.indices),
      color: look.color,
      opacity: look.opacity,
      map: look.map,
      mapUv: look.map ? (geo.uvSets[0] ?? null) : null,
      cutout: look.cutout,
      glow: look.glow,
      metal: look.metal,
      tint: look.tint,
    });
  }
  return pieces;
}
