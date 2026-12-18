import { clear, h } from './dom.js';
import { T } from './strings.js';

/**
 * @typedef {object} GarageView
 * @property {{ id: string, name: string, detail: string }[]} saved
 * @property {{ title: string, detail: string }[]} dealer trucks sold ready built, current model only
 * @property {string} suggestedName
 * @property {string | null} confirming id of the saved truck waiting for a second "delete" click
 * @property {boolean} busy
 * @property {(name: string) => void} onSave
 * @property {(id: string) => void} onLoad
 * @property {(id: string) => void} onOverwrite
 * @property {(id: string) => void} onDelete
 * @property {(index: number) => void} onDealer
 * @property {() => void} onExport
 * @property {(file: File) => void} onImport
 */

/**
 * The trucks tab: save the one on screen, open a saved one or one from the dealer, back up.
 * @param {HTMLElement} root
 * @param {GarageView} view
 */
export function renderGarage(root, view) {
  clear(root);
  const name = /** @type {HTMLInputElement} */ (
    h('input', {
      type: 'text',
      class: 'text',
      maxlength: 60,
      value: view.suggestedName,
      'aria-label': T.saveName,
    })
  );
  const picker = /** @type {HTMLInputElement} */ (
    h('input', { type: 'file', accept: '.json,application/json', hidden: true })
  );
  picker.addEventListener('change', () => {
    const file = picker.files?.[0];
    if (file) view.onImport(file);
    picker.value = '';
  });
  /** @param {string} label @param {() => void} onClick @param {string} [extra] */
  const button = (label, onClick, extra = '') =>
    h('button', { class: `btn small ${extra}`, disabled: view.busy, onClick }, label);

  const saved = view.saved.map((truck) =>
    h(
      'div',
      { class: 'slot-row' },
      h(
        'div',
        { class: 'slot-title' },
        h('strong', {}, truck.name),
        h('span', { class: 'hint' }, truck.detail),
      ),
      h(
        'div',
        { class: 'row-actions' },
        button(T.load, () => view.onLoad(truck.id), 'primary'),
        button(T.overwrite, () => view.onOverwrite(truck.id)),
        button(
          view.confirming === truck.id ? T.confirmDelete : T.remove,
          () => view.onDelete(truck.id),
          'ghost',
        ),
      ),
    ),
  );
  const dealer = view.dealer.map((setup, i) =>
    h(
      'div',
      { class: 'slot-row' },
      h(
        'div',
        { class: 'slot-title' },
        h('strong', {}, setup.title),
        h('span', { class: 'hint' }, setup.detail),
      ),
      button(T.load, () => view.onDealer(i)),
    ),
  );

  root.append(
    h('h3', {}, T.saveCurrent),
    h(
      'form',
      {
        class: 'save-row',
        onSubmit: (/** @type {Event} */ e) => {
          e.preventDefault();
          view.onSave(name.value);
        },
      },
      name,
      h('button', { class: 'btn small primary', disabled: view.busy }, T.save),
    ),
    h('p', { class: 'hint' }, T.savedHint),
    h('h3', {}, T.myTrucks),
    ...(saved.length ? saved : [h('p', { class: 'hint' }, T.noSaved)]),
    h('h3', {}, T.dealer),
    ...(dealer.length ? dealer : [h('p', { class: 'hint' }, T.noDealer)]),
    h('h3', {}, T.backup),
    h('p', { class: 'hint' }, T.backupHint),
    h(
      'div',
      { class: 'row-actions' },
      button(T.exportBackup, view.onExport),
      button(T.importBackup, () => picker.click()),
      picker,
    ),
  );
}
