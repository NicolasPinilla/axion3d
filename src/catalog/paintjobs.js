import { parseColor } from '../ets2/paintmix.js';
import { loadSii } from '../sii/sii.js';

/**
 * @typedef {object} PaintJob
 * @property {string} id file name without extension, e.g. "alta_v24_a"
 * @property {string} name name in the game's language
 * @property {string} partType "factory", "aftermarket" or "licensed"
 * @property {string | null} mask path of the mask texture, null for a single color
 * @property {string[]} cabins cabin units it fits; empty fits every cabin
 * @property {import('../ets2/paintmix.js').Color} base
 * @property {import('../ets2/paintmix.js').Color} r
 * @property {import('../ets2/paintmix.js').Color} g
 * @property {import('../ets2/paintmix.js').Color} b
 */

const WHITE = /** @type {import('../ets2/paintmix.js').Color} */ ([1, 1, 1]);

/**
 * Every paint job the game has for a truck, base game and DLC alike.
 * @param {import('../vfs/vfs.js').Vfs} vfs
 * @param {import('./locale.js').Locale} locale
 * @param {string} truckId
 * @param {string} [root] where the vehicle is defined; trailers have their own
 * @returns {Promise<PaintJob[]>}
 */
export async function listPaintJobs(vfs, locale, truckId, root = 'def/vehicle/truck') {
  const dir = `${root}/${truckId}/paint_job`;
  const files = ((await vfs.list(dir))?.files ?? []).filter((f) => f.endsWith('.sii'));
  /** Many paint jobs share one `.sui` of settings. @type {Map<string, Promise<string | null>>} */
  const texts = new Map();
  /** @param {string} path */
  const read = (path) => {
    let text = texts.get(path);
    if (!text) texts.set(path, (text = vfs.readText(path)));
    return text;
  };
  /** @type {PaintJob[]} */
  const jobs = [];
  for (let i = 0; i < files.length; i += 48) {
    const batch = await Promise.all(
      files.slice(i, i + 48).map(async (file) => {
        try {
          const unit = (await loadSii(read, `${dir}/${file}`))[0];
          return unit?.type === 'accessory_paint_job_data' ? { file, unit } : null;
        } catch {
          return null; // one broken file must not hide the other thousands
        }
      }),
    );
    for (const found of batch) {
      if (!found) continue;
      const p = found.unit.props;
      const text = (/** @type {unknown} */ v) => (typeof v === 'string' ? v : undefined);
      jobs.push({
        id: found.file.replace(/\.sii$/, ''),
        name: locale.resolve(text(p.name) ?? found.file),
        partType: text(p.part_type) ?? 'aftermarket',
        mask: text(p.paint_job_mask) ?? null,
        cabins: [p.suitable_for ?? []].flat().filter((c) => typeof c === 'string'),
        base: parseColor(text(p.base_color), WHITE),
        r: parseColor(text(p.mask_r_color), WHITE),
        g: parseColor(text(p.mask_g_color), WHITE),
        b: parseColor(text(p.mask_b_color), WHITE),
      });
    }
  }
  return jobs.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
