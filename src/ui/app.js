import { cabinsFor, defaultSetup, optionsBySlot } from '../catalog/setup.js';
import { Viewer } from '../viewer/scene.js';
import { connect } from '../worker/rpc.js';
import { clear, h } from './dom.js';
import { showLanding } from './landing.js';
import { renderSlots, validateImage } from './slots-panel.js';
import { T } from './strings.js';

/**
 * @typedef {import('../catalog/truck-config.js').TruckConfig} TruckConfig
 * @typedef {import('../catalog/truck-config.js').Accessory} Accessory
 * @typedef {import('../catalog/trucks.js').Truck} Truck
 */

/** Mounts the whole app inside `root`. @param {HTMLElement} root */
export function startApp(root) {
  const worker = new Worker(new URL('../worker/game.worker.js', import.meta.url), {
    type: 'module',
  });
  const game = connect(worker);

  /** @type {{ trucks: Truck[], config: TruckConfig | null, truckId: string, cabinId: string, chassisId: string, selection: Map<string, Accessory>, images: Map<string, { name: string, flipV: boolean }>, model: import('../ets2/assemble.js').TruckModel | null, buildId: number }} */
  const state = {
    trucks: [],
    config: null,
    truckId: '',
    cabinId: '',
    chassisId: '',
    selection: new Map(),
    images: new Map(),
    model: null,
    buildId: 0,
  };
  /** @type {Viewer | null} */
  let viewer = null;
  /** @type {Map<string, ImageBitmap>} */
  const bitmaps = new Map();

  // ---- screens ---------------------------------------------------------------------------
  /** @param {import('../gamefs/pick.js').GameFiles} files */
  async function openGame(files) {
    showBusy(T.loadingGame);
    try {
      state.trucks = await game.call('open', files, 'es_es');
    } catch (e) {
      await showLanding(root, openGame, `${T.notAFolder}: ${e instanceof Error ? e.message : e}`);
      return;
    }
    await showWorkspace();
  }

  /** @param {string} message */
  function showBusy(message) {
    clear(root).append(
      h(
        'div',
        { class: 'busy', role: 'status' },
        h('div', { class: 'spinner' }),
        h('p', {}, message),
      ),
    );
  }

  async function showWorkspace() {
    const side = h('aside', { class: 'sidebar' });
    const stage = h('div', { class: 'stage' });
    const info = h('div', { class: 'pick-info' }, T.pickNothing);
    const toast = h('div', { class: 'toast', role: 'alert', hidden: true });
    const loading = h(
      'div',
      { class: 'stage-loading', hidden: true },
      h('div', { class: 'spinner' }),
      h('span', {}, T.loadingTruck),
    );
    const toolbar = h('div', { class: 'toolbar' });
    const canvasHost = h('div', { class: 'canvas-host' });
    stage.append(canvasHost, toolbar, info, toast, loading);
    clear(root).append(
      h(
        'header',
        { class: 'topbar' },
        h('strong', {}, T.appName),
        h('span', { class: 'hint' }, T.tagline),
        h(
          'button',
          { class: 'btn small ghost', onClick: () => void showLanding(root, openGame) },
          T.pickButton,
        ),
      ),
      h('div', { class: 'workspace' }, side, stage),
    );

    viewer?.dispose();
    viewer = new Viewer(canvasHost);
    viewer.onPick = (pick) => {
      if (!pick) return void (info.textContent = T.pickNothing);
      const label = state.model?.groups.find((g) => g.id === pick.group)?.label ?? pick.group;
      info.replaceChildren(
        h('div', {}, h('strong', {}, `${T.pickPiece}: `), label),
        pick.slotId && pick.pixel && pick.cell
          ? h(
              'div',
              {},
              `${T.pickSlot}: ${pick.slotId} · ${T.pickPixel}: ${pick.pixel.x}, ${pick.pixel.y} · ${T.pickCell}: ${pick.cell}`,
            )
          : h('div', { class: 'hint' }, T.pickNoPaint),
      );
    };

    for (const [name, label] of Object.entries(T.views)) {
      toolbar.append(
        h(
          'button',
          {
            class: 'btn small',
            onClick: () => viewer?.setView(/** @type {Parameters<Viewer['setView']>[0]} */ (name)),
          },
          label,
        ),
      );
    }
    toolbar.append(
      h(
        'label',
        { class: 'check' },
        h('input', {
          type: 'checkbox',
          onChange: (/** @type {Event} */ e) =>
            viewer?.setWireframe(/** @type {HTMLInputElement} */ (e.target).checked),
        }),
        T.wireframe,
      ),
      h(
        'label',
        { class: 'check' },
        h('input', {
          type: 'checkbox',
          onChange: (/** @type {Event} */ e) =>
            viewer?.setBackground(
              /** @type {HTMLInputElement} */ (e.target).checked ? 'light' : 'dark',
            ),
        }),
        T.light,
      ),
      h(
        'button',
        {
          class: 'btn small',
          onClick: () => {
            const a = h('a', {
              href: viewer?.screenshot(),
              download: `axion3d-${state.truckId}.png`,
            });
            a.click();
          },
        },
        T.screenshot,
      ),
    );

    /** @param {string} message */
    function showError(message) {
      toast.textContent = message;
      toast.hidden = false;
      setTimeout(() => (toast.hidden = true), 6000);
    }

    // ---- sidebar -------------------------------------------------------------------------
    const slotsRoot = h('section', { class: 'panel' });
    const visRoot = h('section', { class: 'panel' });

    function renderSidebar() {
      const config = state.config;
      clear(side);
      /** @type {Map<string, Truck[]>} */
      const byBrand = new Map();
      for (const t of state.trucks) byBrand.set(t.brand, [...(byBrand.get(t.brand) ?? []), t]);
      const truckSelect = h(
        'select',
        {
          id: 'truck-select',
          'aria-label': T.truck,
          onChange: (/** @type {Event} */ e) =>
            void selectTruck(/** @type {HTMLSelectElement} */ (e.target).value),
        },
        [...byBrand]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([brand, list]) =>
            h(
              'optgroup',
              { label: brand },
              list.map((t) =>
                h(
                  'option',
                  { value: t.id, selected: t.id === state.truckId },
                  t.origin === 'dlc' ? `${t.series} · ${T.dlc}` : t.series,
                ),
              ),
            ),
          ),
      );
      side.append(h('label', { class: 'field' }, h('span', {}, T.truck), truckSelect));

      if (config) {
        const cabins = cabinsFor(config, state.chassisId);
        side.append(
          h(
            'label',
            { class: 'field' },
            h('span', {}, T.cabin),
            h(
              'select',
              {
                id: 'cabin-select',
                onChange: (/** @type {Event} */ e) => {
                  state.cabinId = /** @type {HTMLSelectElement} */ (e.target).value;
                  resetAccessories();
                },
              },
              cabins.map((c) =>
                h('option', { value: c.id, selected: c.id === state.cabinId }, c.name),
              ),
            ),
          ),
          h(
            'label',
            { class: 'field' },
            h('span', {}, T.chassis),
            h(
              'select',
              {
                id: 'chassis-select',
                onChange: (/** @type {Event} */ e) => {
                  state.chassisId = /** @type {HTMLSelectElement} */ (e.target).value;
                  if (!cabinsFor(config, state.chassisId).some((c) => c.id === state.cabinId))
                    state.cabinId = cabinsFor(config, state.chassisId)[0]?.id ?? state.cabinId;
                  resetAccessories();
                },
              },
              config.chassis.map((c) =>
                h('option', { value: c.id, selected: c.id === state.chassisId }, c.name),
              ),
            ),
          ),
        );
        const options = optionsBySlot(
          config,
          state.cabinId,
          state.chassisId,
          [...state.selection.values()].map((a) => a.unit),
        );
        const rows = [...options]
          .map(([slot, list]) => ({ slot, list: list.filter((a) => a.models.exterior) }))
          .filter((r) => r.list.length)
          .sort(
            (a, b) =>
              Number(state.selection.has(b.slot)) - Number(state.selection.has(a.slot)) ||
              a.slot.localeCompare(b.slot),
          );
        side.append(
          h('h3', {}, T.accessories),
          h(
            'div',
            { class: 'accessories' },
            rows.map(({ slot, list }) => {
              const chosen = state.selection.get(slot);
              return h(
                'label',
                { class: 'field compact' },
                h('span', {}, slot),
                h(
                  'select',
                  {
                    'data-accessory': slot,
                    onChange: (/** @type {Event} */ e) => {
                      const file = /** @type {HTMLSelectElement} */ (e.target).value;
                      const picked = file ? config.accessoryByFile.get(file) : undefined;
                      if (picked) state.selection.set(slot, picked);
                      else state.selection.delete(slot);
                      renderSidebar();
                      void rebuild();
                    },
                  },
                  h('option', { value: '' }, T.none),
                  list.map((a) =>
                    h(
                      'option',
                      { value: a.file, selected: a.file === chosen?.file },
                      `${a.name} · ${a.id}`,
                    ),
                  ),
                ),
              );
            }),
          ),
        );
      }
      side.append(slotsRoot, visRoot);
      renderPanels();
    }

    function renderPanels() {
      renderSlots(slotsRoot, state.model?.slots ?? [], state.images, {
        load: loadImage,
        reset: resetImage,
        flip: flipImage,
      });
      clear(visRoot);
      if (state.model?.groups.length) {
        visRoot.append(
          h('h3', {}, T.visibility),
          h(
            'div',
            { class: 'vis' },
            state.model.groups.map((g) =>
              h(
                'label',
                { class: 'check' },
                h('input', {
                  type: 'checkbox',
                  checked: true,
                  onChange: (/** @type {Event} */ e) =>
                    viewer?.setGroupVisible(
                      g.id,
                      /** @type {HTMLInputElement} */ (e.target).checked,
                    ),
                }),
                g.label,
              ),
            ),
          ),
        );
      }
    }

    // ---- actions -------------------------------------------------------------------------
    /** @param {string} truckId */
    async function selectTruck(truckId) {
      state.truckId = truckId;
      loading.hidden = false;
      try {
        state.config = await game.call('config', truckId);
        const config = /** @type {TruckConfig} */ (state.config);
        state.chassisId = config.defaultChassisId ?? config.chassis[0]?.id ?? '';
        const fits = cabinsFor(config, state.chassisId);
        state.cabinId = fits.find((c) => c.id === config.defaultCabinId)?.id ?? fits[0]?.id ?? '';
        resetAccessories();
      } catch (e) {
        loading.hidden = true;
        showError(e instanceof Error ? e.message : T.genericError);
      }
    }

    function resetAccessories() {
      const config = /** @type {TruckConfig} */ (state.config);
      state.selection = defaultSetup(config, state.cabinId, state.chassisId);
      renderSidebar();
      void rebuild();
    }

    async function rebuild() {
      const config = state.config;
      if (!config) return;
      const id = ++state.buildId;
      loading.hidden = false;
      try {
        const model = await game.call('build', state.truckId, {
          cabinId: state.cabinId,
          chassisId: state.chassisId,
          accessoryFiles: [...state.selection.values()].map((a) => a.file),
        });
        if (id !== state.buildId) return; // a newer request replaced this one
        state.model = model;
        viewer?.setModel(model);
        for (const slot of model.slots) {
          const bmp = bitmaps.get(slot.id);
          if (bmp) viewer?.setSlotImage(slot.id, bmp);
          viewer?.setSlotFlipV(slot.id, state.images.get(slot.id)?.flipV ?? false);
        }
        if (model.missing.length) showError(T.missingHosts(model.missing));
        renderPanels();
      } catch (e) {
        if (id === state.buildId) showError(e instanceof Error ? e.message : T.genericError);
      } finally {
        if (id === state.buildId) loading.hidden = true;
      }
    }

    /** @param {string} slotId @param {File} file */
    async function loadImage(slotId, file) {
      const problem = validateImage(file);
      if (problem) return showError(problem);
      try {
        const bmp = await createImageBitmap(file, {
          premultiplyAlpha: 'none',
          colorSpaceConversion: 'none',
        });
        bitmaps.get(slotId)?.close();
        bitmaps.set(slotId, bmp);
        state.images.set(slotId, {
          name: file.name,
          flipV: state.images.get(slotId)?.flipV ?? false,
        });
        viewer?.setSlotImage(slotId, bmp);
        renderPanels();
      } catch {
        showError(T.badImage);
      }
    }

    /** @param {string} slotId */
    function resetImage(slotId) {
      bitmaps.get(slotId)?.close();
      bitmaps.delete(slotId);
      const flipV = state.images.get(slotId)?.flipV ?? false;
      state.images.delete(slotId);
      viewer?.setSlotImage(slotId, null);
      viewer?.setSlotFlipV(slotId, flipV);
      renderPanels();
    }

    /** @param {string} slotId @param {boolean} on */
    function flipImage(slotId, on) {
      const cur = state.images.get(slotId);
      if (cur) cur.flipV = on;
      else state.images.set(slotId, { name: '', flipV: on });
      viewer?.setSlotFlipV(slotId, on);
    }

    renderSidebar();
    const first = state.trucks.find((t) => t.id === 'volvo.fh_2024') ?? state.trucks[0];
    if (first) await selectTruck(first.id);
  }

  void showLanding(root, openGame);
}
