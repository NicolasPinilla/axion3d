import { listDealerSetups } from '../catalog/dealer.js';
import { loadLocale } from '../catalog/locale.js';
import { loadTruckConfig } from '../catalog/truck-config.js';
import { listPaintJobs } from '../catalog/paintjobs.js';
import { listTrailers } from '../catalog/trailers.js';
import { listTrucks } from '../catalog/trucks.js';
import { decodeTexture, splitFaces } from '../ets2/bcn.js';
import { assembleScene, assembleTruck } from '../ets2/assemble.js';
import { HashFS } from '../hashfs/hashfs.js';
import { fromBlob } from '../io/source.js';
import { mountOrder } from '../vfs/mount-order.js';
import { Vfs } from '../vfs/vfs.js';

/** Archives a folder must contain to be recognised as an ETS2 install. */
export const REQUIRED_ARCHIVES = ['base.scs', 'def.scs', 'locale.scs', 'base_vehicle.scs'];

/**
 * @param {{ name: string }[]} files
 * @returns {string[]} names of the required archives that are missing
 */
export function missingArchives(files) {
  const names = new Set(files.map((f) => f.name));
  return REQUIRED_ARCHIVES.filter((n) => !names.has(n));
}

/**
 * Everything the app knows about one game install. Lives in a Web Worker in the browser and runs
 * as-is in Node for tests.
 */
export class GameSession {
  /**
   * @param {Vfs} vfs
   * @param {import('../catalog/locale.js').Locale} locale
   * @param {import('../catalog/trucks.js').Truck[]} trucks
   */
  constructor(vfs, locale, trucks) {
    this.vfs = vfs;
    this.locale = locale;
    this.trucks = trucks;
    /** @type {Map<string, import('../catalog/truck-config.js').TruckConfig>} */
    this.configs = new Map();
    /** @type {Promise<import('../catalog/dealer.js').DealerSetup[]> | null} */
    this.dealerSetups = null;
    /** @type {Map<string, Promise<import('../catalog/paintjobs.js').PaintJob[]>>} */
    this.paintJobs = new Map();
    /** @type {Promise<import('../catalog/trailers.js').Trailer[]> | null} */
    this.trailerList = null;
  }

  /**
   * @param {{ name: string, source: import('../io/source.js').ByteSource }[]} archives
   * @param {string} [lang]
   */
  static async open(archives, lang = 'en_us') {
    const missing = missingArchives(archives);
    if (missing.length) {
      throw new Error(`No parece una carpeta de ETS2: faltan ${missing.join(', ')}`);
    }
    const byName = new Map(archives.map((a) => [a.name, a.source]));
    const opened = [];
    for (const name of mountOrder([...byName.keys()])) {
      opened.push(
        await HashFS.open(
          /** @type {import('../io/source.js').ByteSource} */ (byName.get(name)),
          name,
        ),
      );
    }
    const vfs = new Vfs(opened);
    const locale = await loadLocale(vfs, lang);
    return new GameSession(vfs, locale, await listTrucks(vfs, locale));
  }

  /**
   * @param {{ name: string, file: Blob }[]} files
   * @param {string} [lang]
   */
  static openFiles(files, lang) {
    return GameSession.open(
      files.map((f) => ({ name: f.name, source: fromBlob(f.file) })),
      lang,
    );
  }

  /** Preconfigured dealer trucks of one model. @param {string} truckId */
  async dealer(truckId) {
    this.dealerSetups ??= listDealerSetups(this.vfs);
    return (await this.dealerSetups).filter((s) => s.truckId === truckId);
  }

  /** Every paint job of one truck model. @param {string} truckId */
  paintJobsOf(truckId) {
    let jobs = this.paintJobs.get(truckId);
    if (!jobs) this.paintJobs.set(truckId, (jobs = listPaintJobs(this.vfs, this.locale, truckId)));
    return jobs;
  }

  /** Every trailer the game's dealers sell. */
  trailers() {
    this.trailerList ??= listTrailers(this.vfs, this.locale);
    return this.trailerList;
  }

  /** Paint jobs of one kind of trailer, e.g. "scs.box". @param {string} owner */
  trailerPaintJobs(owner) {
    const key = `trailer:${owner}`;
    let jobs = this.paintJobs.get(key);
    if (!jobs) {
      jobs = listPaintJobs(this.vfs, this.locale, owner, 'def/vehicle/trailer_owned');
      this.paintJobs.set(key, jobs);
    }
    return jobs;
  }

  /** The game's own workshop, as pieces to draw around the truck. */
  async workshop() {
    return assembleScene(this.vfs, 'model/ui/garage/desktop_garage.pmd');
  }

  /**
   * A texture of the game as RGBA pixels (paint masks, materials of the workshop).
   * @param {string} path
   */
  async texture(path) {
    const texture = await this.vfs.readTexture(path.replace(/^\//, ''));
    if (!texture) throw new Error(`Falta la textura ${path}`);
    return { width: texture.width, height: texture.height, rgba: decodeTexture(texture) };
  }

  /**
   * The six faces of a cube texture of the game (the reflections of its studios), as RGBA pixels
   * in the usual order: +X, -X, +Y, -Y, +Z, -Z.
   * @param {string} path
   */
  async cubemap(path) {
    const texture = await this.vfs.readTexture(path.replace(/^\//, ''));
    if (!texture) throw new Error(`Falta la textura ${path}`);
    const faces = splitFaces(texture);
    return { size: texture.width, faces: faces.map((data) => decodeTexture({ ...texture, data })) };
  }

  /** @param {string} truckId */
  async config(truckId) {
    let config = this.configs.get(truckId);
    if (!config) {
      config = await loadTruckConfig(this.vfs, this.locale, truckId);
      this.configs.set(truckId, config);
    }
    return config;
  }

  /**
   * @param {string} truckId
   * @param {{ cabinId: string, chassisId: string, accessoryFiles: string[], trailerId?: string }} selection
   */
  async build(truckId, { cabinId, chassisId, accessoryFiles, trailerId }) {
    const config = await this.config(truckId);
    const accessories = accessoryFiles.flatMap((f) => config.accessoryByFile.get(f) ?? []);
    const trailer = trailerId ? (await this.trailers()).find((t) => t.id === trailerId) : null;
    if (trailerId && !trailer) throw new Error(`Remolque desconocido: ${trailerId}`);
    return assembleTruck(this.vfs, this.locale, config, {
      cabinId,
      chassisId,
      accessories,
      trailer,
    });
  }

  /**
   * Just one accessory, placed as it sits on the given cabin and chassis. Used for the previews
   * of the alternatives of a mount point.
   * @param {string} truckId
   * @param {{ cabinId: string, chassisId: string, file: string }} selection
   */
  async preview(truckId, { cabinId, chassisId, file }) {
    const config = await this.config(truckId);
    const accessory = config.accessoryByFile.get(file);
    if (!accessory) throw new Error(`Accesorio desconocido: ${file}`);
    return assembleTruck(this.vfs, this.locale, config, {
      cabinId,
      chassisId,
      accessories: [accessory],
      only: accessory.slot,
    });
  }
}
