import { fromBackup, toBackup } from '../garage/record.js';
import { deleteRecord, listRecords, putRecords } from '../garage/store.js';
import { saveBlob } from './download.js';
import { renderGarage } from './garage-panel.js';
import { T } from './strings.js';

/**
 * The saved and dealer trucks: the tab that lists them and what is done from it.
 * @param {{
 *   state: import('./app.js').State,
 *   root: HTMLElement,
 *   render: () => void,
 *   showError: (message: string) => void,
 *   open: (setup: any, images: import('../garage/record.js').SavedImage[] | null) => Promise<void>,
 *   markers: () => import('../viewer/markers.js').Marker[],
 * }} host `open` puts a saved or dealer truck on screen
 */
export function garageActions({ state, root, render, showError, open, markers }) {
  /** @param {string} truckId */
  const truckName = (truckId) => state.trucks.find((t) => t.id === truckId)?.name ?? truckId;

  /** Run a storage job, then show the list as it is now. @param {() => Promise<unknown>} job */
  async function withGarage(job) {
    try {
      await job();
      state.saved = await listRecords();
    } catch (e) {
      showError(e instanceof Error ? e.message : T.genericError);
    }
    if (state.tab === 'garage') render();
  }

  /** @param {string} id @param {string} name */
  async function saveTruck(id, name) {
    if (!state.config) return;
    /** @type {import('../garage/record.js').TruckRecord} */
    const record = {
      id,
      name: name || truckName(state.truckId),
      truckId: state.truckId,
      cabinId: state.cabinId,
      chassisId: state.chassisId,
      accessoryFiles: [...state.selection.values()].map((a) => a.file),
      markers: markers(),
      ...(state.trailerId && { trailerId: state.trailerId }),
      // only the images of textures the truck has now
      images: (state.model?.slots ?? []).flatMap((slot) => {
        const image = state.images.get(slot.id);
        return image?.blob
          ? [{ slot: slot.id, name: image.name, flipV: image.flipV, blob: image.blob }]
          : [];
      }),
    };
    await withGarage(async () => {
      await putRecords([record]);
      showError(T.saved(record.name));
    });
  }

  /** Two clicks to delete: the first one only asks. @param {string} id */
  async function removeTruck(id) {
    if (state.confirming !== id) {
      state.confirming = id;
      return render();
    }
    state.confirming = null;
    await withGarage(() => deleteRecord(id));
  }

  async function exportBackup() {
    try {
      const json = await toBackup(await listRecords());
      saveBlob(new Blob([json], { type: 'application/json' }), 'axion3d_mis_camiones.json');
    } catch (e) {
      showError(e instanceof Error ? e.message : T.genericError);
    }
  }

  /** @param {File} file */
  async function importBackup(file) {
    await withGarage(async () => {
      const records = await fromBackup(await file.text());
      await putRecords(records);
      showError(T.imported(records.length));
    });
  }

  return {
    /** Reads what is saved. */
    refresh: () => withGarage(async () => {}),

    renderTab() {
      const config = state.config;
      renderGarage(root, {
        saved: state.saved.map((r) => ({
          id: r.id,
          name: r.name,
          detail: [truckName(r.truckId), ...r.images.map((i) => i.name)].join(' · '),
        })),
        dealer: state.dealer.map((d, i) => ({
          title: T.dealerName(i + 1),
          detail: [
            config?.cabins.find((c) => c.id === d.cabinId)?.name ?? d.cabinId,
            config?.chassis.find((c) => c.id === d.chassisId)?.name ?? d.chassisId,
          ].join(' · '),
        })),
        suggestedName: truckName(state.truckId),
        confirming: state.confirming,
        busy: !config || state.building,
        onSave: (name) => void saveTruck(crypto.randomUUID(), name.trim()),
        onOverwrite: (id) => void saveTruck(id, state.saved.find((r) => r.id === id)?.name ?? ''),
        onLoad: (id) => {
          const record = state.saved.find((r) => r.id === id);
          if (record) void open(record, record.images);
        },
        onDelete: (id) => void removeTruck(id),
        onDealer: (i) => void open(state.dealer[i], null),
        onExport: () => void exportBackup(),
        onImport: (file) => void importBackup(file),
      });
    },
  };
}
