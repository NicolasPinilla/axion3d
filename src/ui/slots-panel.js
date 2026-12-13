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
 * @param {{ load: (slotId: string, file: File) => Promise<void>, reset: (slotId: string) => void, flip: (slotId: string, on: boolean) => void }} actions
 */
export function renderSlots(root, slots, state, actions) {
  clear(root);
  if (!slots.length) return;
  root.append(h('h3', {}, T.slots), h('p', { class: 'hint' }, T.slotsHelp));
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
      { class: 'slot-row', 'data-slot': slot.id },
      h(
        'div',
        { class: 'slot-title' },
        h('strong', {}, slot.label),
        h('span', { class: 'hint' }, current ? current.name : `${slot.width}×${slot.height}`),
      ),
      h(
        'div',
        { class: 'slot-actions' },
        input,
        h('button', { class: 'btn small', onClick: () => input.click() }, T.loadImage),
        h(
          'button',
          { class: 'btn small ghost', onClick: () => actions.reset(slot.id), disabled: !current },
          T.useGrid,
        ),
        h(
          'label',
          { class: 'check' },
          h('input', {
            type: 'checkbox',
            checked: current?.flipV ?? false,
            onChange: (/** @type {Event} */ e) =>
              actions.flip(slot.id, /** @type {HTMLInputElement} */ (e.target).checked),
          }),
          T.flipV,
        ),
      ),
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
