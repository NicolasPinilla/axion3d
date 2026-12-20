import { zipStore } from '../util/zip.js';
import { fileSafe, saveBlob } from './download.js';
import { T } from './strings.js';
import { validateImage } from './texture-desk.js';

/** @param {Blob} blob */
export const decode = (blob) =>
  createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });

/** @param {HTMLCanvasElement} canvas */
const pngOf = (canvas) =>
  new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(T.genericError))), 'image/png'),
  );

/**
 * What is done to the textures: put a picture on, take it off, download the templates.
 * @param {{
 *   state: import('./app.js').State,
 *   bitmaps: Map<string, ImageBitmap>,
 *   viewer: import('../viewer/scene.js').Viewer,
 *   render: () => void,
 *   showError: (message: string) => void,
 * }} host
 */
export function textureActions({ state, bitmaps, viewer, render, showError }) {
  /** True when the slot wears a picture of the user's, not the example or a paint of the game. @param {string} slotId */
  function ownPicture(slotId) {
    const image = state.images.get(slotId);
    return bitmaps.has(slotId) && !!image && !image.game;
  }

  /** @param {string} slotId */
  function templateFor(slotId) {
    return viewer.uvTemplate(
      slotId,
      ownPicture(slotId) ? undefined : state.templateSize,
      state.guides,
    );
  }

  return {
    ownPicture,

    /**
     * @param {string} slotId
     * @param {File} file
     * @param {boolean} [quiet] say nothing when the picture cannot be decoded
     * @returns {Promise<boolean>} false when it cannot be decoded
     */
    async loadImage(slotId, file, quiet = false) {
      const problem = validateImage(file);
      if (problem) {
        showError(problem);
        return true;
      }
      try {
        const bmp = await decode(file);
        bitmaps.get(slotId)?.close();
        bitmaps.set(slotId, bmp);
        state.images.set(slotId, {
          name: file.name,
          flipV: state.images.get(slotId)?.flipV ?? false,
          blob: file,
        });
        viewer.setSlotImage(slotId, bmp);
        render();
        return true;
      } catch {
        if (!quiet) showError(T.badImage);
        return false;
      }
    },

    /** @param {string} slotId */
    resetImage(slotId) {
      bitmaps.get(slotId)?.close();
      bitmaps.delete(slotId);
      const flipV = state.images.get(slotId)?.flipV ?? false;
      state.images.delete(slotId);
      viewer.setSlotImage(slotId, null);
      viewer.setSlotFlipV(slotId, flipV);
      render();
    },

    /** @param {string} slotId @param {boolean} on */
    flipImage(slotId, on) {
      const cur = state.images.get(slotId);
      if (cur) cur.flipV = on;
      else state.images.set(slotId, { name: '', flipV: on });
      viewer.setSlotFlipV(slotId, on);
      // the clicked spot was read with the other orientation
      state.point = null;
      render();
    },

    /** @param {string} slotId */
    async downloadUv(slotId) {
      try {
        const canvas = templateFor(slotId);
        saveBlob(
          /** @type {Blob} */ (await pngOf(canvas)),
          `axion3d_${fileSafe(state.truckId)}_${fileSafe(slotId)}_uv_${canvas.width}x${canvas.height}.png`,
        );
      } catch (e) {
        showError(e instanceof Error ? e.message : T.genericError);
      }
    },

    async downloadAll() {
      const slots = state.model?.slots ?? [];
      if (!slots.length || state.exporting) return;
      state.exporting = true;
      render();
      try {
        /** @type {{ name: string, data: Uint8Array }[]} */
        const files = [];
        for (const slot of slots) {
          const canvas = templateFor(slot.id);
          const blob = /** @type {Blob} */ (await pngOf(canvas));
          files.push({
            name: `${fileSafe(slot.id)}_uv_${canvas.width}x${canvas.height}.png`,
            data: new Uint8Array(await blob.arrayBuffer()),
          });
        }
        saveBlob(
          new Blob([/** @type {BlobPart} */ (zipStore(files))], { type: 'application/zip' }),
          `axion3d_${fileSafe(state.truckId)}_plantillas_uv.zip`,
        );
      } catch (e) {
        showError(e instanceof Error ? e.message : T.genericError);
      } finally {
        state.exporting = false;
        render();
      }
    },
  };
}
