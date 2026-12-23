import { slotLabel } from '../catalog/categories.js';
import { IMAGE_TYPES as ACCEPTED, MAX_IMAGE_BYTES as MAX_BYTES } from '../garage/record.js';
import { clear, h } from './dom.js';
import { T } from './strings.js';

/** Side of the 2D picture: twice the widest the panel gets. */
export const DESK_SIZE = 880;

/**
 * Check a user file before decoding it: type and size.
 * @param {File} file
 * @returns {string | null} an error message, or null when it is acceptable
 */
export function validateImage(file) {
  if (!ACCEPTED.includes(file.type)) return T.badImage;
  if (file.size > MAX_BYTES) return T.tooBig;
  return null;
}

/**
 * @typedef {object} DeskView
 * @property {boolean} closed
 * @property {import('../ets2/assemble.js').TextureSlot[]} slots
 * @property {string | null} active id of the slot shown
 * @property {{ name: string, flipV: boolean } | undefined} current what the user loaded on it
 * @property {CanvasImageSource | null} picture what the truck wears on that slot
 * @property {HTMLCanvasElement | null} uv its UV layout on a clear background, null when hidden
 * @property {import('../viewer/markers.js').Marker[]} markers reference points on this slot
 * @property {{ u: number, v: number } | null} point last spot clicked, in picture space
 * @property {boolean} showUv
 * @property {number} size template side
 * @property {boolean} guides
 * @property {boolean} busy
 */

/**
 * @typedef {object} DeskActions
 * @property {() => void} toggle
 * @property {(slotId: string) => void} select
 * @property {(slotId: string, file: File) => unknown} load
 * @property {(slotId: string) => void} reset
 * @property {(slotId: string, on: boolean) => void} flip
 * @property {(slotId: string) => void} edit
 * @property {(slotId: string) => void} downloadUv
 * @property {() => void} downloadAll
 * @property {(on: boolean) => void} setShowUv
 * @property {(size: number) => void} setSize
 * @property {(on: boolean) => void} setGuides
 */

/**
 * The picture as it is on file, with the UV layout, the reference points and the clicked spot over
 * it. "Flip V" turns what lies on top, not the picture.
 * @param {DeskView} view
 */
function drawPicture(view) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = DESK_SIZE;
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  const flipV = view.current?.flipV ?? false;
  if (view.picture) ctx.drawImage(view.picture, 0, 0, DESK_SIZE, DESK_SIZE);
  if (view.uv) {
    ctx.save();
    if (flipV) ctx.setTransform(1, 0, 0, -1, 0, DESK_SIZE);
    // light lines with a dark halo read over light and dark paint alike
    ctx.shadowColor = '#000';
    ctx.shadowBlur = 4;
    ctx.drawImage(view.uv, 0, 0, DESK_SIZE, DESK_SIZE);
    ctx.restore();
  }
  /** @param {number} x @param {number} y @param {number} r @param {string} fill */
  const dot = (x, y, r, fill) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#111';
    ctx.stroke();
  };
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  for (const marker of view.markers) {
    const x = marker.u * DESK_SIZE;
    const y = (flipV ? 1 - marker.v : marker.v) * DESK_SIZE;
    dot(x, y, 16, '#ffd23f');
    ctx.fillStyle = '#111';
    ctx.fillText(String(marker.n), x, y);
  }
  if (view.point) {
    const x = view.point.u * DESK_SIZE;
    const y = view.point.v * DESK_SIZE;
    dot(x, y, 9, '#5cc8d8');
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, Math.PI * 2);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#5cc8d8';
    ctx.stroke();
  }
  return canvas;
}

/**
 * The right panel: one texture at a time in 2D and everything that is done to it.
 * @param {HTMLElement} root
 * @param {DeskView} view
 * @param {DeskActions} actions
 * @returns {{ folder: HTMLElement, markers: HTMLElement } | null} places for the folder and the
 *   reference points, null while the panel is closed
 */
export function renderDesk(root, view, actions) {
  // the panel is drawn again after every change; keep the keyboard where it was
  const focused = root.contains(document.activeElement) ? document.activeElement?.id : '';
  const places = build(root, view, actions);
  if (focused)
    /** @type {HTMLElement | null} */ (root.querySelector(`#${CSS.escape(focused)}`))?.focus();
  return places;
}

/** The panel is redrawn often: the templates stay as the user left them. */
let templatesOpen = false;

/** @param {HTMLElement} root @param {DeskView} view @param {DeskActions} actions */
function build(root, view, actions) {
  clear(root);
  const toggle = h(
    'button',
    {
      id: 'desk-toggle',
      class: 'btn small desk-toggle',
      'aria-expanded': String(!view.closed),
      title: view.closed ? T.showDesk : T.hideDesk,
      onClick: actions.toggle,
    },
    view.closed ? T.texture : T.hide,
  );
  if (view.closed) {
    root.append(toggle);
    return null;
  }
  root.append(h('div', { class: 'desk-head' }, h('h2', {}, T.texture), toggle));

  const places = { folder: h('div', {}), markers: h('div', {}) };
  const slot = view.slots.find((s) => s.id === view.active);
  if (!slot) {
    root.append(h('p', { class: 'hint' }, T.noPaintable), places.folder, places.markers);
    return places;
  }

  const input = /** @type {HTMLInputElement} */ (
    h('input', { type: 'file', accept: ACCEPTED.join(','), hidden: true })
  );
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (file) void actions.load(slot.id, file);
    input.value = '';
  });

  const picture = drawPicture(view);
  picture.setAttribute('role', 'img');
  picture.setAttribute('aria-label', `${T.texture}: ${slotLabel(slot.id)}`);
  const frame = h('div', { class: 'desk-canvas' }, picture);
  frame.addEventListener('dragover', (e) => {
    e.preventDefault();
    frame.classList.add('drop');
  });
  frame.addEventListener('dragleave', () => frame.classList.remove('drop'));
  frame.addEventListener('drop', (e) => {
    e.preventDefault();
    frame.classList.remove('drop');
    const file = e.dataTransfer?.files?.[0];
    if (file) void actions.load(slot.id, file);
  });

  /** @param {string} id @param {string} label @param {boolean} checked @param {(on: boolean) => void} onChange */
  const check = (id, label, checked, onChange) =>
    h(
      'label',
      { class: 'check' },
      h('input', {
        id,
        type: 'checkbox',
        checked,
        onChange: (/** @type {Event} */ e) =>
          onChange(/** @type {HTMLInputElement} */ (e.target).checked),
      }),
      label,
    );

  root.append(
    h(
      'div',
      { class: 'tabstrip', role: 'tablist' },
      view.slots.map((s) =>
        h(
          'button',
          {
            id: `desk-slot-${s.id}`,
            class: `chip${s.id === slot.id ? ' on' : ''}`,
            role: 'tab',
            'aria-selected': String(s.id === slot.id),
            onClick: () => actions.select(s.id),
          },
          slotLabel(s.id),
        ),
      ),
    ),
    h(
      'p',
      { class: 'hint' },
      [slot.label, view.current?.name || `${slot.width}×${slot.height}`].join(' · '),
    ),
    frame,
    h(
      'div',
      { class: 'desk-row' },
      check('desk-uv', T.seeUv, view.showUv, actions.setShowUv),
      check('desk-flip', T.flipV, view.current?.flipV ?? false, (on) => actions.flip(slot.id, on)),
    ),
    h(
      'div',
      { class: 'desk-row' },
      input,
      h(
        'button',
        { id: 'desk-load', class: 'btn small primary', onClick: () => input.click() },
        T.loadImage,
      ),
      h(
        'button',
        { id: 'desk-edit', class: 'btn small', onClick: () => actions.edit(slot.id) },
        T.editImage,
      ),
      view.current?.name
        ? h(
            'button',
            { id: 'desk-reset', class: 'btn small ghost', onClick: () => actions.reset(slot.id) },
            T.useGrid,
          )
        : null,
    ),
    places.folder,
    h(
      'details',
      {
        class: 'desk-templates',
        open: templatesOpen,
        onToggle: (/** @type {Event} */ e) =>
          (templatesOpen = /** @type {HTMLDetailsElement} */ (e.target).open),
      },
      h('summary', {}, T.templates),
      h(
        'div',
        { class: 'desk-row' },
        h(
          'label',
          { class: 'field inline' },
          h('span', {}, T.templateSize),
          h(
            'select',
            {
              id: 'desk-size',
              onChange: (/** @type {Event} */ e) =>
                actions.setSize(Number(/** @type {HTMLSelectElement} */ (e.target).value)),
            },
            [2048, 4096, 8192].map((n) =>
              h('option', { value: n, selected: n === view.size }, `${n}×${n}`),
            ),
          ),
        ),
        check('desk-guides', T.withGuides, view.guides, actions.setGuides),
      ),
      h(
        'div',
        { class: 'desk-row' },
        h(
          'button',
          {
            id: 'desk-download',
            class: 'btn small',
            disabled: view.busy,
            onClick: () => actions.downloadUv(slot.id),
          },
          T.downloadUv,
        ),
        h(
          'button',
          { id: 'desk-zip', class: 'btn small', disabled: view.busy, onClick: actions.downloadAll },
          view.busy ? T.preparing : T.downloadAll,
        ),
      ),
    ),
    places.markers,
  );
  return places;
}
