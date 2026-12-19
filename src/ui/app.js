import { categoryOf, groupSlots, slotLabel } from '../catalog/categories.js';
import { applyChoice, cabinsFor, defaultSetup, optionsBySlot } from '../catalog/setup.js';
import { Viewer } from '../viewer/scene.js';
import { STUDIO_CUBE } from '../viewer/ibl.js';
import { nextNumber, partKey, visibleMarkers } from '../viewer/markers.js';
import { zipStore } from '../util/zip.js';
import { connect } from '../worker/rpc.js';
import { PartPreviewer } from '../viewer/preview.js';
import { fromBackup, resolveRecord, toBackup } from '../garage/record.js';
import { deleteRecord, listRecords, putRecords } from '../garage/store.js';
import { renderAccessories } from './accessories-panel.js';
import { renderGarage } from './garage-panel.js';
import { renderMarkers } from './markers-panel.js';
import { renderPaint } from './paint-panel.js';
import { colorToHex, mixPaint } from '../ets2/paintmix.js';
import { clear, h } from './dom.js';
import { fileSafe, saveBlob } from './download.js';
import { renderPicker } from './part-picker.js';
import { showLanding } from './landing.js';
import { renderSlots, validateImage } from './slots-panel.js';
import { textureFolder } from './texture-folder.js';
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

  /**
   * @type {{
   *   trucks: Truck[], config: TruckConfig | null, truckId: string, cabinId: string, chassisId: string,
   *   selection: Map<string, Accessory>,
   *   images: Map<string, { name: string, flipV: boolean, blob?: Blob, game?: boolean }>,
   *   saved: import('../garage/record.js').TruckRecord[], confirming: string | null,
   *   dealer: import('../catalog/dealer.js').DealerSetup[],
   *   markers: import('../viewer/markers.js').Marker[], marking: boolean,
   *   model: import('../ets2/assemble.js').TruckModel | null, buildId: number, building: boolean,
   *   tab: 'acc' | 'paint' | 'tex' | 'layers' | 'garage', category: string, focus: string | null, pendingFocus: string | null,
   *   notice: import('./accessories-panel.js').Notice | null, undo: Map<string, Accessory> | null,
   *   thumbs: Map<string, HTMLCanvasElement>, mode: 'paint' | 'uv', templateSize: number,
   *   guides: boolean, exporting: boolean, picker: string | null,
   *   paint: { truckId: string, jobs: import('../catalog/paintjobs.js').PaintJob[] | null, query: string, shown: number, chosen: import('../catalog/paintjobs.js').PaintJob | null, busy: boolean },
   * }}
   */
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
    tab: 'acc',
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
    paint: {
      truckId: '',
      jobs: null,
      query: '',
      shown: 60,
      chosen: null,
      busy: false,
    },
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
        h('div', { class: 'spinner' }),
        h('p', {}, message),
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
    const pickerRoot = h('aside', { class: 'picker', hidden: true, 'aria-label': T.tabs.acc });
    stage.append(canvasHost, toolbar, info, toast, loading, pickerRoot);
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
        h('span', { class: 'topbar-note' }, T.tagline),
        h(
          'button',
          { class: 'btn small', onClick: () => void showLanding(root, openGame) },
          T.changeFolder,
        ),
      ),
      h('div', { class: 'workspace' }, side, stage),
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

    /** Opens the textures tab on the slot that paints one part. @param {string} slot @param {string} group */
    function showTexture(slot, group) {
      closePicker();
      state.tab = 'tex';
      state.focus = group;
      renderTabs();
      renderBody();
      bodyRoot
        .querySelector(`.slot-row[data-slot="${CSS.escape(slot)}"]`)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }

    viewer.onPick = (pick) => {
      if (state.marking) return void addMarker(pick);
      if (!pick) return void (info.textContent = T.pickNothing);
      // a part you can paint opens its texture; one you cannot, the choice of accessory
      const { group, slotId } = pick;
      if (slotId) showTexture(slotId, group);
      else if (group !== 'cab' && group !== 'chassis') showAccessory(group);
      const label = `${slotLabel(group)} · ${state.model?.groups.find((g) => g.id === group)?.label ?? group}`;
      info.replaceChildren(
        h('div', {}, h('strong', {}, `${T.pickPiece}: `), label),
        slotId && pick.pixel && pick.cell
          ? h(
              'div',
              {},
              `${T.pickSlot}: ${slotId} · ${T.pickPixel}: ${pick.pixel.x}, ${pick.pixel.y} · ${T.pickCell}: ${pick.cell}`,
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
            state.tab = 'tex';
            renderTabs();
            renderBody();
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
    const headRoot = h('div', { class: 'side-head' });
    const tabsRoot = h('div', { class: 'tabstrip main-tabs', role: 'tablist' });
    const bodyRoot = h('div', { class: 'side-body' });
    side.append(headRoot, tabsRoot, bodyRoot);

    function renderSidebar() {
      renderHead();
      renderTabs();
      renderBody();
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
      );
    }

    function renderTabs() {
      clear(tabsRoot);
      for (const [id, label] of Object.entries(T.tabs)) {
        tabsRoot.append(
          h(
            'button',
            {
              class: `chip${state.tab === id ? ' on' : ''}`,
              role: 'tab',
              'aria-selected': String(state.tab === id),
              onClick: () => {
                state.tab = /** @type {typeof state.tab} */ (id);
                renderTabs();
                renderBody();
              },
            },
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
        renderGarageTab();
      } else if (state.tab === 'tex') {
        renderSlots(
          bodyRoot,
          state.model?.slots ?? [],
          state.images,
          {
            load: loadImage,
            reset: resetImage,
            flip: flipImage,
            downloadUv,
            downloadAll,
            setMode,
            setSize: (size) => (state.templateSize = size),
            setGuides: (on) => (state.guides = on),
          },
          {
            mode: state.mode,
            size: state.templateSize,
            guides: state.guides,
            busy: state.exporting,
            focus: state.focus,
          },
        );
        const folderCard = h('div', {});
        bodyRoot.prepend(folderCard);
        folder.render(folderCard);
        const card = h('div', {});
        bodyRoot.querySelector('.tpl-card')?.after(card);
        renderMarkers(card, shownMarkers(), {
          rename: (marker, label) => {
            marker.label = label;

            syncMarkers();
          },
          remove: (marker) => {
            state.markers = state.markers.filter((m) => m !== marker);
            syncMarkers();
            renderBody();
          },
        });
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

    // ---- game paint jobs ---------------------------------------------------------------
    /** The slot a paint job covers: the shared one, or the cab's own. */
    function paintSlot() {
      const slots = state.model?.slots ?? [];
      return (
        (slots.find((s) => s.id === 'general') ?? slots.find((s) => s.id === 'cab'))?.id ?? null
      );
    }

    function cabinUnit() {
      return state.config?.cabins.find((c) => c.id === state.cabinId)?.unit ?? '';
    }

    /** Reads the truck's paint jobs once; the one it is sold with goes on unless the user has a skin. */
    function ensurePaintJobs() {
      const paint = state.paint;
      if (paint.truckId === state.truckId) return;
      const truck = state.truckId;
      Object.assign(paint, { truckId: truck, jobs: null, chosen: null, query: '', shown: 60 });
      viewer?.setSolidColor(null);
      game
        .call('paintJobs', truck)
        .then((/** @type {import('../catalog/paintjobs.js').PaintJob[]} */ jobs) => {
          if (paint.truckId !== truck) return;
          paint.jobs = jobs;
          const slot = paintSlot();
          if (slot && state.images.get(slot)?.game) resetImage(slot);
          const sold = state.config?.fallback.paint_job?.replace(/\.sii$/, '');
          const unit = cabinUnit();
          const fits = jobs.filter((j) => !j.cabins.length || j.cabins.includes(unit));
          const first = fits.find((j) => j.id === sold) ?? fits[0];
          if (first && slot && !state.images.has(slot)) {
            paint.chosen = first;
            void applyPaint();
          } else if (state.tab === 'paint') renderBody();
        })
        .catch((e) => showError(e instanceof Error ? e.message : T.genericError));
    }

    function renderPaintTab() {
      const paint = state.paint;
      ensurePaintJobs();
      const unit = cabinUnit();
      const fits = paint.jobs?.filter((j) => !j.cabins.length || j.cabins.includes(unit)) ?? null;
      renderPaint(bodyRoot, {
        jobs: fits,
        query: paint.query,
        shown: paint.shown,
        chosen: paint.chosen,
        busy: paint.busy,
        canPaint: paintSlot() !== null || state.building,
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
          void applyPaint();
        },
        onClear: () => {
          paint.chosen = null;
          viewer?.setSolidColor(null);
          const slot = paintSlot();
          if (slot) resetImage(slot);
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
    async function applyPaint() {
      const paint = state.paint;
      const job = paint.chosen;
      const slot = paintSlot();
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
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (paint.chosen === job && blob) {
          await loadImage(
            slot,
            new File([/** @type {Blob} */ (blob)], `${job.id}.png`, { type: 'image/png' }),
          );
          const placed = state.images.get(slot);
          if (placed) placed.game = true;
          viewer?.setSolidColor(colorToHex(job.base));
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
      state.tab = 'tex';
      renderTabs();
      renderBody();
    }

    // ---- saved and dealer trucks ---------------------------------------------------------
    /** @param {string} truckId */
    const truckName = (truckId) => state.trucks.find((t) => t.id === truckId)?.name ?? truckId;

    function renderGarageTab() {
      const config = state.config;
      renderGarage(bodyRoot, {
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
          if (record) void openSetup(record, record.images);
        },
        onDelete: (id) => void removeTruck(id),
        onDealer: (i) => void openSetup(state.dealer[i], null),
        onExport: () => void exportBackup(),
        onImport: (file) => void importBackup(file),
      });
    }

    /** Run a storage job, then show the list as it is now. @param {() => Promise<unknown>} job */
    async function withGarage(job) {
      try {
        await job();
        state.saved = await listRecords();
      } catch (e) {
        showError(e instanceof Error ? e.message : T.genericError);
      }
      if (state.tab === 'garage') renderBody();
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
        markers: shownMarkers(),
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
        return renderBody();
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
        loading.hidden = true;
        showError(e instanceof Error ? e.message : T.genericError);
      }
    }

    /** @param {string} truckId */
    async function loadDealer(truckId) {
      state.dealer = await game.call('dealer', truckId).catch(() => []);
    }

    /** @param {Blob} blob */
    const decode = (blob) =>
      createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });

    // ---- actions -------------------------------------------------------------------------
    /** @param {string} truckId */
    async function selectTruck(truckId) {
      state.truckId = truckId;
      loading.hidden = false;
      try {
        await loadDealer(truckId);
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
      if (state.tab === 'tex') renderBody();
    }

    /** @param {HTMLCanvasElement} canvas */
    const pngOf = (canvas) =>
      new Promise((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(T.genericError))), 'image/png'),
      );

    /** @param {string} slotId */
    function templateFor(slotId) {
      const custom = bitmaps.get(slotId);
      return /** @type {Viewer} */ (viewer).uvTemplate(
        slotId,
        custom ? undefined : state.templateSize,
        state.guides,
      );
    }

    /** @param {string} slotId */
    async function downloadUv(slotId) {
      try {
        const canvas = templateFor(slotId);
        saveBlob(
          /** @type {Blob} */ (await pngOf(canvas)),
          `axion3d_${fileSafe(state.truckId)}_${fileSafe(slotId)}_uv_${canvas.width}x${canvas.height}.png`,
        );
      } catch (e) {
        showError(e instanceof Error ? e.message : T.genericError);
      }
    }

    async function downloadAll() {
      const slots = state.model?.slots ?? [];
      if (!viewer || !slots.length || state.exporting) return;
      state.exporting = true;
      renderBody();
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
        renderBody();
      }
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
        ensurePaintJobs();
        if (state.pendingFocus) {
          viewer?.focusGroup(state.pendingFocus);
          state.pendingFocus = null;
        }
      } catch (e) {
        if (id === state.buildId) showError(e instanceof Error ? e.message : T.genericError);
      } finally {
        if (id === state.buildId) {
          loading.hidden = true;
          state.building = false;
        }
      }
    }

    /**
     * @param {string} slotId
     * @param {File} file
     * @param {boolean} [quiet] say nothing when the picture cannot be decoded
     * @returns {Promise<boolean>} false when it cannot be decoded
     */
    async function loadImage(slotId, file, quiet = false) {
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
        viewer?.setSlotImage(slotId, bmp);
        renderPanels();
        return true;
      } catch {
        if (!quiet) showError(T.badImage);
        return false;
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

    const folder = textureFolder({
      slots: () => state.model?.slots ?? [],
      load: (slotId, file) => {
        // the user's file wins over a paint job still being mixed for the same texture
        if (slotId === paintSlot()) state.paint.chosen = null;
        return loadImage(slotId, file, true);
      },
      onChange: () => {
        if (state.tab === 'tex') renderBody();
      },
      onError: showError,
      alive: () => stage.isConnected,
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.picker && stage.isConnected) closePicker();
    });
    renderSidebar();
    void withGarage(async () => {});
    const first = state.trucks.find((t) => t.id === 'volvo.fh_2024') ?? state.trucks[0];
    if (first) await selectTruck(first.id);
  }

  void showLanding(root, openGame);
}
