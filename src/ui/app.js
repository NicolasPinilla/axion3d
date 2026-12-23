import { editorPanel } from './editor-panel.js';
import { categoryOf, groupSlots, slotLabel } from '../catalog/categories.js';
import { applyChoice, cabinsFor, defaultSetup, optionsBySlot } from '../catalog/setup.js';
import { Viewer } from '../viewer/scene.js';
import { STUDIO_CUBE } from '../viewer/ibl.js';
import { nextNumber, partKey, visibleMarkers } from '../viewer/markers.js';
import { connect } from '../worker/rpc.js';
import { PartPreviewer } from '../viewer/preview.js';
import { resolveRecord } from '../garage/record.js';
import { pixelOf } from '../viewer/uvmath.js';
import { renderAccessories } from './accessories-panel.js';
import { garageActions } from './garage-actions.js';
import { renderMarkers } from './markers-panel.js';
import { renderPaint } from './paint-panel.js';
import { colorToHex, mixPaint } from '../ets2/paintmix.js';
import { clear, h } from './dom.js';
import { renderPicker } from './part-picker.js';
import { showLanding } from './landing.js';
import { decode, textureActions } from './texture-actions.js';
import { DESK_SIZE, renderDesk } from './texture-desk.js';
import { textureFolder } from './texture-folder.js';
import { T } from './strings.js';

/**
 * @typedef {import('../catalog/truck-config.js').TruckConfig} TruckConfig
 * @typedef {import('../catalog/truck-config.js').Accessory} Accessory
 * @typedef {import('../catalog/trucks.js').Truck} Truck
 * @typedef {'truck' | 'trailer'} PaintTarget
 * @typedef {{ key: string, jobs: import('../catalog/paintjobs.js').PaintJob[] | null, query: string, shown: number, chosen: import('../catalog/paintjobs.js').PaintJob | null, busy: boolean }} PaintState
 *   the game's paint jobs of the truck or of the trailer; `key` says whose they are
 *
 * @typedef {{
 *   trucks: Truck[], config: TruckConfig | null, truckId: string, cabinId: string, chassisId: string,
 *   selection: Map<string, Accessory>,
 *   images: Map<string, { name: string, flipV: boolean, blob?: Blob, game?: boolean }>,
 *   saved: import('../garage/record.js').TruckRecord[], confirming: string | null,
 *   dealer: import('../catalog/dealer.js').DealerSetup[],
 *   markers: import('../viewer/markers.js').Marker[], marking: boolean,
 *   model: import('../ets2/assemble.js').TruckModel | null, buildId: number, building: boolean,
 *   tab: 'paint' | 'acc' | 'layers' | 'garage', category: string, focus: string | null, pendingFocus: string | null,
 *   notice: import('./accessories-panel.js').Notice | null, undo: Map<string, Accessory> | null,
 *   thumbs: Map<string, HTMLCanvasElement>, mode: 'paint' | 'uv', templateSize: number,
 *   guides: boolean, exporting: boolean, picker: string | null,
 *   slot: string | null, point: { slot: string, u: number, v: number } | null,
 *   showUv: boolean, deskClosed: boolean,
 *   trailers: import('../catalog/trailers.js').Trailer[], trailerId: string,
 *   paintTarget: PaintTarget, paint: PaintState, trailerPaint: PaintState,
 * }} State
 */

/** Line icons of the section rail. */
const ICONS = {
  paint: 'M4 4h13v6H4zM17 7h3v6h-8v3M10.5 16h3v5h-3z',
  acc: 'M14.5 6a4 4 0 0 0 5 5L11 19.5a2.1 2.1 0 0 1-3-3L16.5 8M14.5 6l2-2.5 4 4L18 9.5',
  layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17l9 5 9-5',
  garage: 'M5 3h14v18l-7-5-7 5z',
};

/** @param {string} path */
function icon(path) {
  const box = h('span', { class: 'rail-icon', 'aria-hidden': 'true' });
  // a constant of this file, never user or game text
  box.innerHTML = `<svg viewBox="0 0 24 24"><path d="${path}" /></svg>`;
  return box;
}

const DESK_KEY = 'axion3d-desk-closed';

/** @returns {PaintState} */
const newPaint = () => ({
  key: '',
  jobs: null,
  query: '',
  shown: 60,
  chosen: null,
  busy: false,
});

/** Mounts the whole app inside `root`. @param {HTMLElement} root */
export function startApp(root) {
  const worker = new Worker(new URL('../worker/game.worker.js', import.meta.url), {
    type: 'module',
  });
  const game = connect(worker);

  /** @type {State} */
  const state = {
    trucks: [],
    config: null,
    truckId: '',
    cabinId: '',
    chassisId: '',
    selection: new Map(),
    images: new Map(),
    saved: [],
    confirming: null,
    dealer: [],
    markers: [],
    marking: false,
    model: null,
    buildId: 0,
    building: false,
    tab: 'paint',
    category: '',
    focus: null,
    pendingFocus: null,
    notice: null,
    undo: null,
    thumbs: new Map(),
    mode: 'paint',
    templateSize: 4096,
    guides: true,
    exporting: false,
    picker: null,
    slot: null,
    point: null,
    showUv: true,
    deskClosed: localStorage.getItem(DESK_KEY) === '1',
    trailers: [],
    trailerId: '',
    paintTarget: 'truck',
    paint: newPaint(),
    trailerPaint: newPaint(),
  };
  /** @type {Viewer | null} */
  let viewer = null;
  /** @type {Map<string, ImageBitmap>} */
  const bitmaps = new Map();
  /** Pictures of single parts, by truck / cabin / chassis / accessory; null when unavailable. @type {Map<string, HTMLCanvasElement | null>} */
  const previews = new Map();
  /** @type {PartPreviewer | null} */
  let previewer = null;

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
        h('img', { class: 'busy-mark', src: '/brand/emblem.png', alt: '' }),
        h('div', { class: 'busy-stripe', 'aria-hidden': 'true' }),
        h('p', {}, message),
        // the two steps before the viewer: the folder is chosen and the game is being read
        h(
          'ol',
          { class: 'busy-steps' },
          T.loadingSteps.map((step, i) =>
            h('li', { class: i === 0 ? 'done' : i === 1 ? 'now' : '' }, step),
          ),
        ),
        h('p', { class: 'hint' }, T.readOnly),
      ),
    );
  }

  /**
   * A labelled drop-down of the toolbar.
   * @param {string} label
   * @param {Record<string, string>} options
   * @param {(value: string) => void} onChange
   */
  function picker(label, options, onChange) {
    return h(
      'label',
      { class: 'check' },
      label,
      h(
        'select',
        {
          onChange: (/** @type {Event} */ e) =>
            onChange(/** @type {HTMLSelectElement} */ (e.target).value),
        },
        Object.entries(options).map(([value, text]) => h('option', { value }, text)),
      ),
    );
  }

  /** Dark, light, workshop or a picture from the user's computer. */
  function backgroundPicker() {
    const file = /** @type {HTMLInputElement} */ (
      h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true })
    );
    const label = picker(T.background, T.backgrounds, (value) => {
      // choosing "my picture" again asks for another one
      if (value === 'image') file.click();
      else viewer?.setBackground(/** @type {'dark' | 'light' | 'workshop'} */ (value));
    });
    file.addEventListener('change', async () => {
      const chosen = file.files?.[0];
      if (!chosen) return;
      viewer?.setBackdrop(await createImageBitmap(chosen, { imageOrientation: 'flipY' }));
      viewer?.setBackground('image');
    });
    label.append(file);
    return label;
  }

  function takeScreenshot() {
    h('a', { href: viewer?.screenshot(), download: `axion3d-${state.truckId}.png` }).click();
  }

  async function showWorkspace() {
    const side = h('aside', { class: 'sidebar' });
    const desk = h('aside', { class: 'desk', 'aria-label': T.texture });
    const stage = h('div', { class: 'stage' });
    const info = h('div', { class: 'pick-info' }, T.pickNothing);
    const toast = h('div', { class: 'toast', role: 'alert', hidden: true });
    const loading = h(
      'div',
      // until the first truck is ready it covers the whole screen; later it is a small card
      { class: 'stage-loading cover', role: 'status' },
      h('img', { class: 'busy-mark', src: '/brand/emblem.png', alt: '' }),
      h('div', { class: 'busy-stripe', 'aria-hidden': 'true' }),
      h('span', {}, T.loadingTruck),
    );
    function stopLoading() {
      loading.hidden = true;
      loading.classList.remove('cover');
    }
    const toolbar = h('div', { class: 'toolbar' });
    const canvasHost = h('div', { class: 'canvas-host' });
    const pickerRoot = h('aside', { class: 'picker', hidden: true, 'aria-label': T.tabs.acc });
    const view = h('div', { class: 'stage-view' }, canvasHost, info, toast, loading, pickerRoot);
    stage.append(view, toolbar);
    const headRoot = h('div', { class: 'setup' });
    const editorRoot = h('section', { class: 'editor', hidden: true, 'aria-label': T.editorTitle });
    const workspace = h('div', { class: 'workspace' }, side, editorRoot, stage, desk);
    clear(root).append(
      h(
        'header',
        { class: 'topbar' },
        h(
          'div',
          { class: 'brand' },
          h('img', { class: 'emblem', src: '/brand/emblem.png', alt: '' }),
          h('span', { class: 'brand-name' }, 'AXION 3D'),
        ),
        headRoot,
        h(
          'div',
          { class: 'top-actions' },
          h('button', { class: 'btn small primary', onClick: takeScreenshot }, T.screenshot),
          h(
            'button',
            {
              class: 'btn small ghost',
              // what was painted in the editor and not applied goes with the page
              onClick: () => {
                if (!editor.loaded() || window.confirm(T.editorLeave))
                  void showLanding(root, openGame);
              },
            },
            T.changeFolder,
          ),
        ),
      ),
      workspace,
    );

    viewer?.dispose();
    previewer?.dispose();
    previewer = null;
    previews.clear();
    viewer = new Viewer(canvasHost);
    viewer.loadTexture = (path) => game.call('texture', path);
    const mine = viewer;
    // the game's own workshop arrives when it has been read; until then the one made in code shows
    game
      .call('workshop')
      .then((pieces) => mine.setGameWorkshop(pieces))
      .catch(() => {});
    // and the reflections of the game's photo studio, for paint that shines like it does there
    game
      .call('cubemap', STUDIO_CUBE)
      .then((cube) =>
        mine.setStudioCube(/** @type {{ size: number, faces: Uint8ClampedArray[] }} */ (cube)),
      )
      .catch(() => {});
    /** Opens the accessories tab on one mount point. @param {string} group */
    function showAccessory(group) {
      showSidebar();
      state.tab = 'acc';
      state.category = categoryOf(group);
      state.focus = group;
      renderTabs();
      renderBody();
      bodyRoot
        .querySelector(`[data-slot="${CSS.escape(group)}"]`)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      if (accessoryRows().has(group)) openPicker(group, false);
      else {
        closePicker();
        viewer?.setHighlight(group);
      }
    }

    /**
     * Shows in the right panel the texture that paints the clicked part, with the same spot marked.
     * @param {string} slot
     * @param {{ u: number, v: number } | null} uv
     */
    function showTexture(slot, uv) {
      closePicker();
      state.slot = slot;
      state.point = uv && { slot, ...uv };
      renderDeskPanel();
    }

    /** @param {boolean} closed */
    function setDeskClosed(closed) {
      if (!closed) showPanel('desk', true);
      state.deskClosed = closed;
      localStorage.setItem(DESK_KEY, closed ? '1' : '0');
      renderDeskPanel();
    }

    viewer.onPick = (pick) => {
      if (state.marking) return void addMarker(pick);
      if (!pick) return void (info.textContent = T.pickNothing);
      // a part you can paint opens its texture; one you cannot, the choice of accessory
      const { group, slotId } = pick;
      if (slotId) showTexture(slotId, pick.uv);
      // the trailer comes as the dealer sells it: it has no parts to swap
      else if (group !== 'cab' && group !== 'chassis' && !group.startsWith('trailer_'))
        showAccessory(group);
      const label = `${slotLabel(group)} · ${state.model?.groups.find((g) => g.id === group)?.label ?? group}`;
      // the example and the game's paints have no pixels of their own: count on the template
      const pixel =
        slotId && pick.uv && !textures.ownPicture(slotId)
          ? pixelOf(pick.uv.u, pick.uv.v, state.templateSize, state.templateSize)
          : pick.pixel;
      info.replaceChildren(
        h('div', {}, h('strong', {}, `${T.pickPiece}: `), label),
        slotId && pixel && pick.cell
          ? h(
              'div',
              {},
              `${T.pickSlot}: ${slotId} · ${T.pickPixel}: ${pixel.x}, ${pixel.y} · ${T.pickCell}: ${pick.cell}`,
            )
          : h('div', { class: 'hint' }, T.pickNoPaint),
        ...(slotId && accessoryRows().has(group)
          ? [
              h(
                'button',
                { class: 'btn small', onClick: () => showAccessory(group) },
                T.changeAccessory,
              ),
            ]
          : []),
        ...(slotId && state.deskClosed
          ? [h('button', { class: 'btn small', onClick: () => setDeskClosed(false) }, T.showDesk)]
          : []),
      );
    };

    // three groups on one bar: where the camera looks, what is drawn, how it looks
    const viewGroup = h('div', { class: 'tool-group', role: 'group', 'aria-label': T.viewGroup });
    const drawGroup = h('div', { class: 'tool-group' });
    const lookGroup = h('div', { class: 'tool-group' });
    toolbar.append(viewGroup, drawGroup, lookGroup);
    for (const [name, label] of Object.entries(T.views)) {
      viewGroup.append(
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
    const modeButtons = h('div', { class: 'tabstrip seg', role: 'tablist' });
    function syncModeButtons() {
      clear(modeButtons);
      for (const [mode, label] of /** @type {const} */ ([
        ['paint', T.paintMode],
        ['uv', T.uvMode],
      ])) {
        modeButtons.append(
          h(
            'button',
            {
              class: `chip${state.mode === mode ? ' on' : ''}`,
              role: 'tab',
              'aria-selected': String(state.mode === mode),
              onClick: () => setMode(mode),
            },
            label,
          ),
        );
      }
    }
    syncModeButtons();
    drawGroup.append(
      modeButtons,
      h(
        'label',
        { class: 'check' },
        h('input', {
          type: 'checkbox',
          checked: state.marking,
          onChange: (/** @type {Event} */ e) => {
            state.marking = /** @type {HTMLInputElement} */ (e.target).checked;
            info.textContent = state.marking ? T.markHelp : T.pickNothing;
            if (!state.marking) return;
            closePicker();
            setDeskClosed(false);
          },
        }),
        T.markPoints,
      ),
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
    );
    lookGroup.append(
      picker(T.finish, T.finishes, (value) =>
        viewer?.setFinish(/** @type {Parameters<Viewer['setFinish']>[0]} */ (value)),
      ),
      backgroundPicker(),
    );
    const backdrops = /** @type {HTMLSelectElement} */ (lookGroup.querySelectorAll('select')[1]);
    backdrops.value = 'workshop';
    viewer.setBackground('workshop');

    /** @param {string} message */
    function showError(message) {
      toast.textContent = message;
      toast.hidden = false;
      setTimeout(() => (toast.hidden = true), 6000);
    }

    // ---- floating panels ------------------------------------------------------------------
    // each one can be hidden from the top bar; the sections fold to their icons and the
    // controls to one button
    const floating = { side, desk, tools: toolbar };
    /** @type {Partial<Record<keyof typeof floating, HTMLElement>>} */
    const toggles = {};

    /** @param {keyof typeof floating} id @param {boolean} on */
    function showPanel(id, on) {
      floating[id].hidden = !on;
      workspace.classList.toggle(`${id}-off`, !on);
      toggles[id]?.setAttribute('aria-pressed', String(on));
    }

    function showSidebar() {
      showPanel('side', true);
      workspace.classList.remove('side-folded');
    }

    const panelBar = h('div', { class: 'panel-toggles' });
    for (const id of /** @type {(keyof typeof floating)[]} */ (Object.keys(floating))) {
      toggles[id] = h(
        'button',
        {
          class: 'btn small ghost',
          'aria-pressed': 'true',
          'aria-label': T.showPanel(T.panels[id]),
          onClick: () => showPanel(id, Boolean(floating[id].hidden)),
        },
        T.panels[id],
      );
      panelBar.append(toggles[id]);
    }
    workspace.append(panelBar);
    const fold = h(
      'button',
      {
        class: 'btn small tools-fold',
        'aria-label': T.foldTools,
        onClick: () => {
          const folded = toolbar.classList.toggle('folded');
          fold.textContent = folded ? '+' : '–';
          fold.setAttribute('aria-label', folded ? T.unfoldTools : T.foldTools);
        },
      },
      '–',
    );
    toolbar.append(fold);

    // ---- sidebar -------------------------------------------------------------------------
    const tabsRoot = h('div', { class: 'rail', role: 'tablist', 'aria-orientation': 'vertical' });
    const bodyRoot = h('div', { class: 'side-body' });
    side.append(tabsRoot, bodyRoot);

    function renderSidebar() {
      renderHead();
      renderTabs();
      renderBody();
      renderDeskPanel();
    }

    function renderHead() {
      const config = state.config;
      clear(headRoot);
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
      headRoot.append(h('label', { class: 'field' }, h('span', {}, T.truck), truckSelect));
      if (!config) return;
      const cabins = cabinsFor(config, state.chassisId);
      headRoot.append(
        h(
          'div',
          { class: 'pair' },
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
        ),
        trailerField(),
      );
    }

    function trailerField() {
      /** @type {Map<string, State['trailers']>} */
      const byBrand = new Map();
      for (const t of state.trailers) byBrand.set(t.brand, [...(byBrand.get(t.brand) ?? []), t]);
      return h(
        'label',
        { class: 'field' },
        h('span', {}, T.trailer),
        h(
          'select',
          {
            id: 'trailer-select',
            disabled: !state.trailers.length,
            onChange: (/** @type {Event} */ e) =>
              selectTrailer(/** @type {HTMLSelectElement} */ (e.target).value),
          },
          h('option', { value: '' }, T.noTrailer),
          [...byBrand].map(([brand, list]) =>
            h(
              'optgroup',
              { label: brand },
              list.map((t) =>
                h('option', { value: t.id, selected: t.id === state.trailerId }, t.name),
              ),
            ),
          ),
        ),
      );
    }

    /** @param {string} id "" uncouples */
    function selectTrailer(id) {
      state.trailerId = id;
      state.paintTarget = id ? 'trailer' : 'truck';
      // its texture comes up in the panel; without trailer the truck's first one does
      state.slot = id ? 'trailer_general' : null;
      state.point = null;
      closePicker();
      void rebuild();
    }

    function renderTabs() {
      clear(tabsRoot);
      for (const [id, label] of Object.entries(T.tabs)) {
        tabsRoot.append(
          h(
            'button',
            {
              class: `rail-tab${state.tab === id ? ' on' : ''}`,
              role: 'tab',
              'aria-selected': String(state.tab === id),
              onClick: () => {
                // the open section's icon folds the panel; any other one opens it
                workspace.classList.toggle(
                  'side-folded',
                  state.tab === id && !workspace.classList.contains('side-folded'),
                );
                state.tab = /** @type {typeof state.tab} */ (id);
                renderTabs();
                renderBody();
              },
            },
            icon(ICONS[/** @type {keyof typeof ICONS} */ (id)]),
            label,
          ),
        );
      }
    }

    /** Mount points with at least one visible alternative for the current cabin and chassis. */
    function accessoryRows() {
      /** @type {Map<string, import('./accessories-panel.js').Row>} */
      const rows = new Map();
      const config = state.config;
      if (!config) return rows;
      const options = optionsBySlot(
        config,
        state.cabinId,
        state.chassisId,
        [...state.selection.values()].map((a) => a.unit),
      );
      for (const [slot, list] of options) {
        const fits = list.filter((a) => a.models.exterior);
        if (fits.length)
          rows.set(slot, {
            slot,
            options: fits,
            chosen: state.selection.get(slot),
            effects: new Map(),
          });
      }
      return rows;
    }

    /** @param {string} slot */
    function thumb(slot) {
      const cached = state.thumbs.get(slot);
      if (cached || state.building || !state.model?.groups.some((g) => g.id === slot))
        return cached ?? null;
      const made = viewer?.thumbnail(slot, 176, 128) ?? null;
      if (made) state.thumbs.set(slot, made);
      return made;
    }

    function renderBody() {
      const config = state.config;
      clear(bodyRoot);
      if (state.tab === 'acc') {
        if (!config) return;
        const rows = accessoryRows();
        const tabs = groupSlots([...rows.keys()]);
        if (!tabs.some((t) => t.category.id === state.category))
          state.category = tabs[0]?.category.id ?? '';
        const active = tabs.find((t) => t.category.id === state.category);
        for (const slot of active?.slots ?? []) {
          const row = /** @type {import('./accessories-panel.js').Row} */ (rows.get(slot));
          for (const a of row.options) {
            if (a.file === row.chosen?.file) continue;
            const { effects } = applyChoice(
              config,
              state.cabinId,
              state.chassisId,
              state.selection,
              slot,
              a,
            );
            if (effects.length) row.effects.set(a.file, effects);
          }
        }
        renderAccessories(bodyRoot, {
          tabs,
          active: state.category,
          rows,
          focus: state.focus,
          thumb,
          notice: state.notice,
          onTab: (id) => {
            state.category = id;
            renderBody();
          },
          onOpen: (slot) => openPicker(slot, true),
          onFocus: focusPart,
          onUndo: undo,
          onDismiss: () => {
            state.notice = null;
            state.undo = null;
            renderBody();
          },
        });
      } else if (state.tab === 'paint') {
        renderPaintTab();
      } else if (state.tab === 'garage') {
        garage.renderTab();
      } else {
        const groups = state.model?.groups ?? [];
        bodyRoot.append(
          h('h3', {}, T.visibility),
          h(
            'div',
            { class: 'vis' },
            groups.map((g) =>
              h(
                'label',
                { class: 'check' },
                h('input', {
                  type: 'checkbox',
                  checked: viewer?.groups.get(g.id)?.visible ?? true,
                  onChange: (/** @type {Event} */ e) =>
                    viewer?.setGroupVisible(
                      g.id,
                      /** @type {HTMLInputElement} */ (e.target).checked,
                    ),
                }),
                `${slotLabel(g.id)} · ${g.label}`,
              ),
            ),
          ),
        );
      }
    }

    // ---- texture panel ---------------------------------------------------------------------
    function renderDeskPanel() {
      const slots = state.model?.slots ?? [];
      // a trailer without a shared texture shows the first one it has
      const slot =
        slots.find((s) => s.id === state.slot) ??
        slots.find((s) => state.slot?.startsWith('trailer_') && s.id.startsWith('trailer_')) ??
        slots[0];
      const id = slot?.id ?? '';
      const image = state.images.get(id);
      // a paint of the game goes by its name, not by the file made to show it
      const current = image?.game ? { ...image, name: state.paint.chosen?.name ?? '' } : image;
      const open = !state.deskClosed && !!slot && !!viewer;
      const onSlot = new Set(
        state.model?.pieces.filter((p) => p.paintSlot === id).map((p) => p.group),
      );
      workspace.classList.toggle('desk-closed', state.deskClosed);
      const places = renderDesk(
        desk,
        {
          closed: state.deskClosed,
          slots,
          active: slot?.id ?? null,
          current,
          picture: open ? (viewer?.slotPicture(id) ?? null) : null,
          uv:
            open && state.showUv ? (viewer?.uvTemplate(id, DESK_SIZE, false, true) ?? null) : null,
          markers: shownMarkers().filter((m) => onSlot.has(m.group)),
          point: state.point?.slot === id ? state.point : null,
          showUv: state.showUv,
          size: state.templateSize,
          guides: state.guides,
          busy: state.exporting,
        },
        {
          toggle: () => setDeskClosed(!state.deskClosed),
          select: (slotId) => {
            state.slot = slotId;
            renderDeskPanel();
          },
          load: textures.loadImage,
          reset: textures.resetImage,
          flip: textures.flipImage,
          edit: (slotId) => void editor.open(slotId),
          downloadUv: textures.downloadUv,
          downloadAll: textures.downloadAll,
          setShowUv: (on) => {
            state.showUv = on;
            renderDeskPanel();
          },
          setSize: (size) => (state.templateSize = size),
          setGuides: (on) => (state.guides = on),
        },
      );
      if (!places) return;
      folder.render(places.folder);
      renderMarkers(places.markers, shownMarkers(), {
        rename: (marker, label) => {
          marker.label = label;
          syncMarkers();
        },
        remove: (marker) => {
          state.markers = state.markers.filter((m) => m !== marker);
          syncMarkers();
          renderDeskPanel();
        },
      });
    }

    // ---- game paint jobs ---------------------------------------------------------------
    /** The slot a paint job covers: the shared one, or the cab's or body's own. */
    function paintSlot(/** @type {PaintTarget} */ target) {
      const slots = state.model?.slots ?? [];
      const wanted =
        target === 'trailer'
          ? ['trailer_general', 'trailer_body', 'trailer_chassis']
          : ['general', 'cab'];
      return wanted.find((id) => slots.some((s) => s.id === id)) ?? null;
    }

    /** Every slot a paint job goes on: a train has one per trailer. */
    function paintSlots(/** @type {PaintTarget} */ target) {
      const first = paintSlot(target);
      if (!first) return [];
      if (target === 'truck') return [first];
      const others = (state.model?.slots ?? [])
        .map((s) => s.id)
        .filter((id) => /^trailer_\d+_(general|body)$/.test(id));
      return [first, ...others];
    }

    const paintOf = (/** @type {PaintTarget} */ target) =>
      target === 'trailer' ? state.trailerPaint : state.paint;

    /** The definitions a paint job can be made for: the cabin, or the trailer's chassis and body. */
    function paintUnits(/** @type {PaintTarget} */ target) {
      if (target === 'trailer')
        return state.trailers.find((t) => t.id === state.trailerId)?.units ?? [];
      return [state.config?.cabins.find((c) => c.id === state.cabinId)?.unit ?? ''];
    }

    /** Whose paint jobs apply: the truck model or the kind of trailer. */
    function paintKey(/** @type {PaintTarget} */ target) {
      if (target === 'truck') return state.truckId;
      return state.trailers.find((t) => t.id === state.trailerId)?.owner ?? '';
    }

    /** Reads the paint jobs once; none goes on by itself, so the example texture shows. */
    function ensurePaintJobs(/** @type {PaintTarget} */ target) {
      const paint = paintOf(target);
      const key = paintKey(target);
      if (paint.key === key) return;
      Object.assign(paint, newPaint(), { key });
      viewer?.setSolidColor(null, target === 'trailer');
      if (!key) return;
      game
        .call(target === 'trailer' ? 'trailerPaintJobs' : 'paintJobs', key)
        .then((/** @type {import('../catalog/paintjobs.js').PaintJob[]} */ jobs) => {
          if (paint.key !== key) return;
          paint.jobs = jobs;
          for (const slot of paintSlots(target))
            if (state.images.get(slot)?.game) textures.resetImage(slot);
          if (state.tab === 'paint') renderBody();
        })
        .catch((e) => showError(e instanceof Error ? e.message : T.genericError));
    }

    function renderPaintTab() {
      const target = state.trailerId ? state.paintTarget : 'truck';
      const paint = paintOf(target);
      const units = paintUnits(target);
      // the list is read once the model is built; until then there is none to show
      const jobs = paint.key === paintKey(target) ? paint.jobs : null;
      const fits =
        jobs?.filter((j) => !j.cabins.length || j.cabins.some((c) => units.includes(c))) ?? null;
      renderPaint(bodyRoot, {
        jobs: fits,
        query: paint.query,
        shown: paint.shown,
        chosen: paint.chosen,
        busy: paint.busy,
        canPaint: paintSlot(target) !== null || state.building,
        trailer: target === 'trailer',
        onTarget: state.trailerId
          ? (next) => {
              state.paintTarget = next;
              renderBody();
            }
          : null,
        onQuery: (query) => {
          paint.query = query;
          paint.shown = 60;
          renderPaintList();
        },
        onMore: () => {
          paint.shown += 60;
          renderBody();
        },
        onPick: (job) => {
          paint.chosen = job;
          void applyPaint(target);
        },
        onClear: () => {
          paint.chosen = null;
          viewer?.setSolidColor(null, target === 'trailer');
          for (const slot of paintSlots(target)) textures.resetImage(slot);
          renderBody();
        },
      });
    }

    /** Redraw the tab keeping the search box focused. */
    function renderPaintList() {
      const had = document.activeElement;
      renderPaintTab();
      const box = bodyRoot.querySelector('input[type="search"]');
      if (box instanceof HTMLInputElement && had instanceof HTMLInputElement) {
        box.focus();
        box.setSelectionRange(box.value.length, box.value.length);
      }
    }

    /** Mixes the chosen job's mask with its colors and puts the result on the cab. */
    async function applyPaint(/** @type {PaintTarget} */ target) {
      const paint = paintOf(target);
      const job = paint.chosen;
      const slot = paintSlot(target);
      if (!job || !slot) return;
      paint.busy = true;
      renderBody();
      try {
        let mask = null;
        let size = 16;
        if (job.mask) {
          const loaded = await game.call('texture', job.mask);
          mask = loaded.rgba;
          size = loaded.width;
        }
        const pixels = mixPaint(mask, size, { base: job.base, r: job.r, g: job.g, b: job.b });
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
        ctx.putImageData(
          new ImageData(/** @type {Uint8ClampedArray<ArrayBuffer>} */ (pixels), size, size),
          0,
          0,
        );
        // the game's masks are small and a plain color has none: what gets edited, saved and
        // exported is a picture of full size
        const full = document.createElement('canvas');
        full.width = full.height = Math.max(size, state.templateSize);
        full.getContext('2d')?.drawImage(canvas, 0, 0, full.width, full.height);
        const blob = await new Promise((resolve) => full.toBlob(resolve, 'image/png'));
        if (paint.chosen === job && blob) {
          const file = new File([/** @type {Blob} */ (blob)], `${job.id}.png`, {
            type: 'image/png',
          });
          for (const each of paintSlots(target)) {
            await textures.loadImage(each, file);
            const placed = state.images.get(each);
            if (placed) placed.game = true;
          }
          viewer?.setSolidColor(colorToHex(job.base), target === 'trailer');
          renderDeskPanel();
        }
      } catch (e) {
        showError(e instanceof Error ? e.message : T.genericError);
      } finally {
        paint.busy = false;
        if (state.tab === 'paint') renderBody();
      }
    }

    function renderPanels() {
      renderBody();
      renderDeskPanel();
    }

    // ---- reference points ------------------------------------------------------------------
    const shownMarkers = () => visibleMarkers(state.markers, state);
    const syncMarkers = () => viewer?.setMarkers(shownMarkers());

    /** @param {import('../viewer/scene.js').PickResult | null} pick */
    function addMarker(pick) {
      if (!pick) return;
      if (!pick.spot) return showError(T.pickNoPaint);
      state.markers.push({
        n: nextNumber(state.markers),
        label: '',
        group: pick.group,
        key: partKey(state, pick.group),
        ...pick.spot,
      });
      syncMarkers();
      state.slot = pick.slotId;
      setDeskClosed(false);
    }

    // ---- saved and dealer trucks ---------------------------------------------------------
    /**
     * Put a saved or dealer truck on screen, with exactly its parts.
     * @param {{ truckId: string, cabinId: string, chassisId: string, accessoryFiles: string[] }} setup
     * @param {import('../garage/record.js').SavedImage[] | null} images replace the loaded ones; null keeps them
     */
    async function openSetup(setup, images) {
      loading.hidden = false;
      try {
        const config = /** @type {TruckConfig} */ (await game.call('config', setup.truckId));
        const { selection, missing } = resolveRecord(config, setup);
        const decoded = await Promise.all(
          (images ?? []).map(async (image) => ({ image, bmp: await decode(image.blob) })),
        );
        if (images) {
          bitmaps.forEach((bmp) => bmp.close());
          bitmaps.clear();
          state.images.clear();
          for (const { image, bmp } of decoded) {
            bitmaps.set(image.slot, bmp);
            state.images.set(image.slot, image);
          }
        }
        if (setup.truckId !== state.truckId) await loadDealer(setup.truckId);
        state.truckId = setup.truckId;
        state.config = config;
        state.cabinId = setup.cabinId;
        state.chassisId = setup.chassisId;
        // a saved truck brings its trailer; a dealer's leaves the one on screen
        if (images) {
          const { trailerId = '' } = /** @type {import('../garage/record.js').TruckRecord} */ (
            setup
          );
          const known = state.trailers.some((t) => t.id === trailerId);
          if (trailerId && !known) showError(T.trailerGone);
          state.trailerId = known ? trailerId : '';
        }
        if ('markers' in setup || images) {
          // a saved truck brings its own points; drop the ones on screen for its parts
          const saved =
            /** @type {import('../garage/record.js').TruckRecord} */ (setup).markers ?? [];
          const taken = new Set(visibleMarkers(state.markers, { ...setup, selection }));
          state.markers = [...state.markers.filter((m) => !taken.has(m)), ...saved];
        }
        mount(selection);
        if (missing.length) showError(T.missingParts(missing.length));
      } catch (e) {
        stopLoading();
        showError(e instanceof Error ? e.message : T.genericError);
      }
    }

    /** @param {string} truckId */
    async function loadDealer(truckId) {
      state.dealer = await game.call('dealer', truckId).catch(() => []);
    }

    // ---- actions -------------------------------------------------------------------------
    /** @param {string} truckId */
    async function selectTruck(truckId) {
      state.truckId = truckId;
      loading.hidden = false;
      try {
        await loadDealer(truckId);
        // as the dealer sells it: the factory defaults leave some trucks without grille or bumper
        const [sold] = state.dealer;
        if (sold) return await openSetup(sold, null);
        state.config = await game.call('config', truckId);
        const config = /** @type {TruckConfig} */ (state.config);
        state.chassisId = config.defaultChassisId ?? config.chassis[0]?.id ?? '';
        const fits = cabinsFor(config, state.chassisId);
        state.cabinId = fits.find((c) => c.id === config.defaultCabinId)?.id ?? fits[0]?.id ?? '';
        resetAccessories();
      } catch (e) {
        stopLoading();
        showError(e instanceof Error ? e.message : T.genericError);
      }
    }

    function resetAccessories() {
      const config = /** @type {TruckConfig} */ (state.config);
      mount(defaultSetup(config, state.cabinId, state.chassisId));
    }

    /** Show a new set of parts from scratch. @param {Map<string, Accessory>} selection */
    function mount(selection) {
      state.selection = selection;
      state.confirming = null;
      state.notice = null;
      state.undo = null;
      state.focus = null;
      state.pendingFocus = null;
      state.point = null;
      closePicker();
      renderSidebar();
      void rebuild();
    }

    /** @param {string} slot @param {string} file "" leaves the mount point empty */
    function choose(slot, file) {
      const config = state.config;
      if (!config) return;
      const picked = file ? (config.accessoryByFile.get(file) ?? null) : null;
      const before = state.selection;
      const { selection, effects } = applyChoice(
        config,
        state.cabinId,
        state.chassisId,
        before,
        slot,
        picked,
      );
      state.selection = selection;
      state.undo = before;
      state.notice = effects.length ? { slot, effects } : null;
      state.focus = picked ? slot : null;
      state.pendingFocus = state.focus;
      viewer?.setHighlight(null);
      renderBody();
      refreshPicker();
      void rebuild();
    }

    function undo() {
      if (!state.undo) return;
      state.selection = state.undo;
      state.undo = null;
      state.notice = null;
      state.pendingFocus = null;
      renderBody();
      refreshPicker();
      void rebuild();
    }

    /** @param {string} file */
    const previewKey = (file) => `${state.truckId}|${state.cabinId}|${state.chassisId}|${file}`;

    /** Redraw the open picker with the current selection. */
    function refreshPicker() {
      const slot = state.picker;
      const config = state.config;
      const row = slot ? accessoryRows().get(slot) : undefined;
      if (!slot || !config || !row) {
        state.picker = null;
        renderPicker(pickerRoot, null);
        viewer?.setRightInset(0);
        return;
      }
      const effects = new Map();
      for (const a of row.options) {
        if (a.file === row.chosen?.file) continue;
        const r = applyChoice(config, state.cabinId, state.chassisId, state.selection, slot, a);
        if (r.effects.length) effects.set(a.file, r.effects);
      }
      renderPicker(pickerRoot, {
        slot,
        options: row.options,
        chosen: row.chosen,
        effects,
        lastEffects: state.notice?.slot === slot ? state.notice.effects : [],
        preview: (a) => previews.get(previewKey(a.file)) ?? null,
        onChoose: (file) => choose(slot, file),
        onClose: closePicker,
      });
      viewer?.setRightInset(pickerRoot.offsetWidth + 12);
    }

    function closePicker() {
      state.picker = null;
      renderPicker(pickerRoot, null);
      viewer?.setRightInset(0);
      viewer?.setHighlight(null);
    }

    /** @param {string} slot @param {boolean} fly */
    function openPicker(slot, fly) {
      state.picker = slot;
      state.focus = slot;
      if (fly && state.model?.groups.some((g) => g.id === slot)) viewer?.focusGroup(slot);
      else viewer?.setHighlight(slot);
      refreshPicker();
      renderBody();
      void loadPreviews(slot);
    }

    /** Pictures of every alternative, one after another so the page stays responsive. @param {string} slot */
    async function loadPreviews(slot) {
      const row = accessoryRows().get(slot);
      if (!row) return;
      const truckId = state.truckId;
      for (const a of row.options) {
        const key = previewKey(a.file);
        if (previews.has(key)) continue;
        if (state.picker !== slot || state.truckId !== truckId) return;
        try {
          const model = await game.call('preview', truckId, {
            cabinId: state.cabinId,
            chassisId: state.chassisId,
            file: a.file,
          });
          previewer ??= new PartPreviewer();
          previews.set(key, previewer.render(model.pieces));
        } catch {
          previews.set(key, null);
        }
        if (state.picker === slot) refreshPicker();
      }
    }

    /** @param {string} slot */
    function focusPart(slot) {
      state.focus = slot;
      viewer?.focusGroup(slot);
      renderBody();
    }

    /** @param {'paint' | 'uv'} mode */
    function setMode(mode) {
      state.mode = mode;
      viewer?.setMode(mode);
      syncModeButtons();
    }

    async function rebuild() {
      const config = state.config;
      if (!config) return;
      const id = ++state.buildId;
      state.building = true;
      loading.hidden = false;
      try {
        const model = await game.call('build', state.truckId, {
          cabinId: state.cabinId,
          chassisId: state.chassisId,
          accessoryFiles: [...state.selection.values()].map((a) => a.file),
          trailerId: state.trailerId,
        });
        if (id !== state.buildId) return; // a newer request replaced this one
        state.model = model;
        viewer?.setModel(model);
        for (const slot of model.slots) {
          const bmp = bitmaps.get(slot.id);
          if (bmp) viewer?.setSlotImage(slot.id, bmp);
          viewer?.setSlotFlipV(slot.id, state.images.get(slot.id)?.flipV ?? false);
        }
        viewer?.setMode(state.mode);
        syncMarkers();
        state.thumbs.clear();
        state.building = false;
        if (model.missing.length) showError(T.missingHosts(model.missing.map(slotLabel)));
        renderPanels();
        refreshPicker();
        ensurePaintJobs('truck');
        ensurePaintJobs('trailer');
        if (state.pendingFocus) {
          viewer?.focusGroup(state.pendingFocus);
          state.pendingFocus = null;
        }
      } catch (e) {
        if (id === state.buildId) showError(e instanceof Error ? e.message : T.genericError);
      } finally {
        if (id === state.buildId) {
          stopLoading();
          state.building = false;
        }
      }
    }

    const textures = textureActions({
      state,
      bitmaps,
      viewer: mine,
      render: () => renderPanels(),
      showError,
    });
    const garage = garageActions({
      state,
      root: bodyRoot,
      render: () => renderBody(),
      showError,
      open: openSetup,
      markers: shownMarkers,
    });
    /** The user's own file wins over a paint job still being mixed for the same texture. */
    function useFile(/** @type {string} */ slotId, /** @type {File} */ file) {
      for (const target of /** @type {const} */ (['truck', 'trailer']))
        if (slotId === paintSlot(target)) paintOf(target).chosen = null;
      return textures.loadImage(slotId, file, true);
    }

    const editor = editorPanel({
      root: editorRoot,
      slots: () => state.model?.slots ?? [],
      // Photopea cuts names at a dot
      nameOf: (slotId) =>
        `${slotId.startsWith('trailer_') ? state.trailerId : state.truckId}__${slotId}`.replace(
          /[^\w-]/g,
          '-',
        ),
      picture: (slotId) => slotFile(slotId),
      guide: (slotId) => guideOf(slotId),
      apply: useFile,
      onToggle: (open) => workspace.classList.toggle('editing', open),
      showError,
    });

    /** Side of the picture of a texture, the user's or the one made to show it. */
    const sideOf = (/** @type {string} */ slotId) =>
      bitmaps.get(slotId)?.width ?? state.templateSize;

    /** What a texture holds, as an image file: the user's own, or the one the truck wears. */
    async function slotFile(/** @type {string} */ slotId) {
      const own = state.images.get(slotId)?.blob;
      if (own) return own;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = sideOf(slotId);
      const wears = viewer?.slotPicture(slotId);
      if (wears) canvas.getContext('2d')?.drawImage(wears, 0, 0, canvas.width, canvas.height);
      return new Promise((/** @type {(blob: Blob) => void} */ resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(T.genericError))), 'image/png'),
      );
    }

    /** The UV layout to draw over a texture, turned as the desk shows it. */
    function guideOf(/** @type {string} */ slotId) {
      // shortcut: the layout is square; a picture that is not gets it scaled to fit
      const uv = /** @type {HTMLCanvasElement} */ (
        viewer?.uvTemplate(slotId, sideOf(slotId), false, true)
      );
      if (!state.images.get(slotId)?.flipV) return uv.toDataURL('image/png');
      const turned = document.createElement('canvas');
      turned.width = uv.width;
      turned.height = uv.height;
      const ctx = /** @type {CanvasRenderingContext2D} */ (turned.getContext('2d'));
      ctx.setTransform(1, 0, 0, -1, 0, uv.height);
      ctx.drawImage(uv, 0, 0);
      return turned.toDataURL('image/png');
    }

    const folder = textureFolder({
      slots: () => state.model?.slots ?? [],
      load: useFile,
      onChange: () => renderDeskPanel(),
      onError: showError,
      alive: () => stage.isConnected,
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.picker && stage.isConnected) closePicker();
    });
    renderSidebar();
    void garage.refresh();
    game
      .call('trailers')
      .then((list) => {
        state.trailers = list;
        renderHead();
      })
      .catch((e) => showError(e instanceof Error ? e.message : T.genericError));
    const first = state.trucks.find((t) => t.id === 'volvo.fh_2024') ?? state.trucks[0];
    if (first) await selectTruck(first.id);
  }

  void showLanding(root, openGame);
}
