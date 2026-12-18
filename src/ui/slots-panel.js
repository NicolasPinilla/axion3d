import { slotLabel } from '../catalog/categories.js';
import { clear, h } from './dom.js';
import { T } from './strings.js';

const MAX_BYTES = 64 * 1024 * 1024;
const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp'];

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
 * The texture list: one row per paintable slot of the current model.
 * @param {HTMLElement} root
 * @param {import('../ets2/assemble.js').TextureSlot[]} slots
 * @param {Map<string, { name: string, flipV: boolean }>} state images already loaded, by slot
 * @param {{
 *   load: (slotId: string, file: File) => Promise<void>,
 *   reset: (slotId: string) => void,
 *   flip: (slotId: string, on: boolean) => void,
 *   downloadUv: (slotId: string) => void,
 *   downloadAll: () => void,
 *   setMode: (mode: 'paint' | 'uv') => void,
 *   setSize: (size: number) => void,
 *   setGuides: (on: boolean) => void,
 * }} actions
 * @param {{ mode: 'paint' | 'uv', size: number, guides: boolean, busy: boolean, focus: string | null }} options
 */
export function renderSlots(root, slots, state, actions, options) {
  clear(root);
  if (!slots.length) return void root.append(h('p', { class: 'hint' }, T.noPaintable));
  /** @param {'paint' | 'uv'} mode @param {string} label */
  const modeButton = (mode, label) =>
    h(
      'button',
      {
        class: `chip${options.mode === mode ? ' on' : ''}`,
        role: 'tab',
        'aria-selected': String(options.mode === mode),
        onClick: () => actions.setMode(mode),
      },
      label,
    );
  root.append(
    h(
      'div',
      { class: 'tpl-card' },
      h('div', { class: 'tabstrip seg full', role: 'tablist' }, [
        modeButton('paint', T.paintMode),
        modeButton('uv', T.uvMode),
      ]),
      h(
        'div',
        { class: 'tpl-row' },
        h(
          'label',
          { class: 'field compact inline' },
          h('span', {}, T.templateSize),
          h(
            'select',
            {
              onChange: (/** @type {Event} */ e) =>
                actions.setSize(Number(/** @type {HTMLSelectElement} */ (e.target).value)),
            },
            [2048, 4096, 8192].map((n) =>
              h('option', { value: n, selected: n === options.size }, `${n}×${n}`),
            ),
          ),
        ),
        h(
          'label',
          { class: 'check' },
          h('input', {
            type: 'checkbox',
            checked: options.guides,
            onChange: (/** @type {Event} */ e) =>
              actions.setGuides(/** @type {HTMLInputElement} */ (e.target).checked),
          }),
          T.withGuides,
        ),
      ),
      h(
        'button',
        { class: 'btn small primary', disabled: options.busy, onClick: actions.downloadAll },
        options.busy ? T.preparing : T.downloadAll,
      ),
      h(
        'details',
        { class: 'how' },
        h('summary', {}, T.howItWorks),
        h('p', { class: 'hint' }, `${T.slotsHelp} ${T.templatesHelp}`),
      ),
    ),
  );
  for (const slot of slots) {
    const current = state.get(slot.id);
    const input = /** @type {HTMLInputElement} */ (
      h('input', { type: 'file', accept: ACCEPTED.join(','), hidden: true })
    );
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (file) void actions.load(slot.id, file);
      input.value = '';
    });
    const row = h(
      'div',
      {
        class: `slot-row${options.focus && (slot.parts ?? [slot.id]).includes(options.focus) ? ' focus' : ''}`,
        'data-slot': slot.id,
      },
      h(
        'div',
        { class: 'slot-title' },
        h('strong', {}, slotLabel(slot.id)),
        h(
          'span',
          { class: 'hint' },
          [slot.label, current ? current.name : `${slot.width}×${slot.height}`].join(' · '),
        ),
        slot.parts && slot.parts.length > 1
          ? h('span', { class: 'hint' }, T.includes(slot.parts.map(slotLabel)))
          : null,
      ),
      h(
        'div',
        { class: 'slot-actions' },
        input,
        h('button', { class: 'btn small', onClick: () => input.click() }, T.loadImage),
        h(
          'button',
          {
            class: 'btn small',
            onClick: () => actions.downloadUv(slot.id),
            disabled: options.busy,
          },
          T.downloadUv,
        ),
      ),
      current
        ? h(
            'div',
            { class: 'slot-extra' },
            h(
              'label',
              { class: 'check' },
              h('input', {
                type: 'checkbox',
                checked: current.flipV,
                onChange: (/** @type {Event} */ e) =>
                  actions.flip(slot.id, /** @type {HTMLInputElement} */ (e.target).checked),
              }),
              T.flipV,
            ),
            h(
              'button',
              { class: 'btn small ghost', onClick: () => actions.reset(slot.id) },
              T.useGrid,
            ),
          )
        : null,
    );
    row.addEventListener('dragover', (e) => {
      e.preventDefault();
      row.classList.add('drop');
    });
    row.addEventListener('dragleave', () => row.classList.remove('drop'));
    row.addEventListener('drop', (e) => {
      e.preventDefault();
      row.classList.remove('drop');
      const file = e.dataTransfer?.files?.[0];
      if (file) void actions.load(slot.id, file);
    });
    root.append(row);
  }
}
