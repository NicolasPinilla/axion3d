import { slotLabel } from '../catalog/categories.js';
import { clear, h } from './dom.js';
import { T } from './strings.js';

/**
 * @typedef {import('../catalog/truck-config.js').Accessory} Accessory
 * @typedef {import('../catalog/setup.js').SideEffect} SideEffect
 *
 * @typedef {object} Row
 * @property {string} slot mount point
 * @property {Accessory[]} options accessories that fit the current cabin and chassis
 * @property {Accessory | undefined} chosen
 * @property {Map<string, SideEffect[]>} effects what else would change, per option file
 *
 * @typedef {object} Notice
 * @property {string} slot mount point the user changed
 * @property {SideEffect[]} effects
 *
 * @typedef {object} AccessoriesView
 * @property {{ category: { id: string, label: string }, slots: string[] }[]} tabs
 * @property {string} active id of the open tab
 * @property {Map<string, Row>} rows
 * @property {string | null} focus mount point whose card is highlighted
 * @property {(slot: string) => HTMLCanvasElement | null} thumb picture of the mounted part
 * @property {Notice | null} notice
 * @property {(id: string) => void} onTab
 * @property {(slot: string, file: string) => void} onChoose "" leaves the mount point empty
 * @property {(slot: string) => void} onFocus
 * @property {() => void} onUndo
 * @property {() => void} onDismiss
 */

/** Game name, or the file id spelled out when the game has no translation. @param {Accessory} a */
function niceName(a) {
  return a.name === a.id ? a.id.replace(/_/g, ' ') : a.name;
}

/** @param {Accessory} a @param {Accessory[]} all */
function optionName(a, all) {
  const name = niceName(a);
  return all.filter((o) => niceName(o) === name).length > 1 ? `${name} (${a.id})` : name;
}

/** @param {SideEffect} e */
function describe(e) {
  const what = slotLabel(e.slot);
  const text =
    e.kind === 'added'
      ? T.effectAdded(e.to ? niceName(e.to) : '')
      : e.kind === 'removed'
        ? T.effectRemoved(e.from ? niceName(e.from) : '')
        : T.effectReplaced(e.from ? niceName(e.from) : '', e.to ? niceName(e.to) : '');
  return `${what}: ${text}`;
}

/**
 * The accessories tab: one tab per family of mount points, one card per mount point with a close
 * picture of the part, a selector, and a warning when a choice changes other parts.
 * @param {HTMLElement} root
 * @param {AccessoriesView} view
 */
export function renderAccessories(root, view) {
  clear(root);
  if (view.notice) {
    const { slot, effects } = view.notice;
    root.append(
      h(
        'div',
        { class: 'notice', role: 'status' },
        h('strong', {}, T.noticeTitle(slotLabel(slot))),
        h(
          'ul',
          {},
          effects.map((e) => h('li', {}, describe(e))),
        ),
        h(
          'div',
          { class: 'slot-actions' },
          h('button', { class: 'btn small', onClick: view.onUndo }, T.undo),
          h('button', { class: 'btn small ghost', onClick: view.onDismiss }, T.dismiss),
        ),
      ),
    );
  }

  root.append(
    h(
      'div',
      { class: 'tabstrip', role: 'tablist' },
      view.tabs.map(({ category, slots }) =>
        h(
          'button',
          {
            class: `chip${category.id === view.active ? ' on' : ''}`,
            role: 'tab',
            'aria-selected': String(category.id === view.active),
            onClick: () => view.onTab(category.id),
          },
          `${category.label} `,
          h('span', { class: 'count' }, String(slots.length)),
        ),
      ),
    ),
  );

  const tab = view.tabs.find((t) => t.category.id === view.active) ?? view.tabs[0];
  if (!tab) return;
  let anyWarning = false;
  const ordered = [...tab.slots].sort(
    (a, b) => Number(!!view.rows.get(b)?.chosen) - Number(!!view.rows.get(a)?.chosen),
  );
  const cards = ordered.map((slot) => {
    const row = view.rows.get(slot);
    if (!row) return null;
    const thumb = row.chosen ? view.thumb(slot) : null;
    const select = h(
      'select',
      {
        'data-accessory': slot,
        'aria-label': slotLabel(slot),
        onChange: (/** @type {Event} */ e) =>
          view.onChoose(slot, /** @type {HTMLSelectElement} */ (e.target).value),
      },
      h('option', { value: '' }, T.none),
      row.options.map((a) => {
        const warn = (row.effects.get(a.file)?.length ?? 0) > 0;
        anyWarning ||= warn;
        return h(
          'option',
          { value: a.file, selected: a.file === row.chosen?.file },
          `${optionName(a, row.options)}${warn ? '  ⚠' : ''}`,
        );
      }),
    );
    return h(
      'article',
      { class: `acc-card${view.focus === slot ? ' focus' : ''}`, 'data-slot': slot },
      h(
        'button',
        {
          class: 'thumb',
          title: T.focusPart,
          'aria-label': `${T.focusPart}: ${slotLabel(slot)}`,
          disabled: !row.chosen,
          onClick: () => view.onFocus(slot),
        },
        thumb ?? h('span', { class: 'thumb-empty' }, row.chosen ? '…' : T.emptySlot),
      ),
      h(
        'div',
        { class: 'acc-body' },
        h('strong', {}, slotLabel(slot)),
        select,
        h('span', { class: 'hint' }, row.chosen ? row.chosen.id : T.emptySlot),
      ),
    );
  });
  root.append(h('div', { class: 'acc-list' }, cards));
  if (anyWarning) root.append(h('p', { class: 'hint' }, T.effectsHint));
}
