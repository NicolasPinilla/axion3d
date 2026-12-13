import { slotLabel } from '../catalog/categories.js';
import { clear, h } from './dom.js';
import { describeEffect, niceName } from './accessories-panel.js';
import { T } from './strings.js';

/**
 * @typedef {import('../catalog/truck-config.js').Accessory} Accessory
 * @typedef {import('../catalog/setup.js').SideEffect} SideEffect
 *
 * @typedef {object} PickerView
 * @property {string} slot mount point being chosen
 * @property {Accessory[]} options
 * @property {Accessory | undefined} chosen
 * @property {Map<string, SideEffect[]>} effects what else changes, per option file
 * @property {SideEffect[]} lastEffects what the last choice changed
 * @property {(a: Accessory) => HTMLCanvasElement | null} preview cached picture, if ready
 * @property {(file: string) => void} onChoose "" leaves the mount point empty
 * @property {() => void} onClose
 */

/**
 * Grid of the alternatives of one mount point, each with a picture of the part, like a wardrobe
 * screen: pick a tile and the truck behind it changes.
 * @param {HTMLElement} root
 * @param {PickerView | null} view null closes it
 */
export function renderPicker(root, view) {
  clear(root);
  root.hidden = !view;
  if (!view) return;

  /** @param {string} file @param {string} name @param {HTMLCanvasElement | null} picture @param {boolean} on @param {SideEffect[]} effects */
  const tile = (file, name, picture, on, effects) =>
    h(
      'button',
      {
        class: `tile${on ? ' on' : ''}`,
        'data-file': file,
        'aria-pressed': String(on),
        title: effects.length ? effects.map(describeEffect).join('\n') : name,
        onClick: () => view.onChoose(file),
      },
      h(
        'span',
        { class: 'tile-pic' },
        picture ?? h('span', { class: file ? 'spinner small' : 'tile-none' }, file ? '' : '∅'),
        effects.length
          ? h('span', { class: 'tile-warn', 'aria-label': 'Cambia otras piezas' }, '⚠')
          : null,
      ),
      h('span', { class: 'tile-name' }, name),
    );

  root.append(
    h(
      'header',
      { class: 'picker-head' },
      h('strong', {}, slotLabel(view.slot)),
      h('button', { class: 'btn small ghost', onClick: view.onClose, 'aria-label': T.close }, '✕'),
    ),
  );
  if (view.lastEffects.length) {
    root.append(
      h(
        'div',
        { class: 'notice', role: 'status' },
        h('strong', {}, T.noticeTitle(slotLabel(view.slot))),
        h(
          'ul',
          {},
          view.lastEffects.map((e) => h('li', {}, describeEffect(e))),
        ),
      ),
    );
  }
  root.append(
    h(
      'div',
      { class: 'tiles' },
      tile('', T.none, null, !view.chosen, []),
      view.options.map((a) =>
        tile(
          a.file,
          niceName(a),
          view.preview(a),
          a.file === view.chosen?.file,
          view.effects.get(a.file) ?? [],
        ),
      ),
    ),
    h('p', { class: 'hint' }, T.effectsHint),
  );
}
