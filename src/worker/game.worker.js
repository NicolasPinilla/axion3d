import { GameSession } from '../session/session.js';
import { serve } from './rpc.js';

/** @type {GameSession | null} */
let session = null;
const need = () => {
  if (!session) throw new Error('Primero elige la carpeta del juego');
  return session;
};

serve(
  {
    /** @param {{ name: string, file: File }[]} files @param {string} lang */
    async open(files, lang) {
      session = await GameSession.openFiles(files, lang);
      return session.trucks;
    },
    /** @param {string} truckId */
    config: (truckId) => need().config(truckId),
    /** @param {string} truckId */
    dealer: (truckId) => need().dealer(truckId),
    /** @param {string} truckId */
    paintJobs: (truckId) => need().paintJobsOf(truckId),
    trailers: () => need().trailers(),
    /** @param {string} owner */
    trailerPaintJobs: (owner) => need().trailerPaintJobs(owner),
    /** @param {string} path */
    texture: (path) => need().texture(path),
    /** @param {string} path */
    cubemap: (path) => need().cubemap(path),
    workshop: () => need().workshop(),
    /** @param {string} truckId @param {{ cabinId: string, chassisId: string, accessoryFiles: string[], trailerId?: string }} selection */
    build: (truckId, selection) => need().build(truckId, selection),
    /** @param {string} truckId @param {{ cabinId: string, chassisId: string, file: string }} selection */
    preview: (truckId, selection) => need().preview(truckId, selection),
  },
  /** @type {any} */ (self),
);
