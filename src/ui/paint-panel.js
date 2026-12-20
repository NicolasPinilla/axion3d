import { colorToHex } from '../ets2/paintmix.js';
import { clear, h } from './dom.js';
import { T } from './strings.js';

/**
 * @typedef {import('../catalog/paintjobs.js').PaintJob} PaintJob
 * @typedef {'base' | 'r' | 'g' | 'b'} Zone
 *
 * @typedef {object} PaintView
 * @property {PaintJob[] | null} jobs jobs that fit the cabin, null while the list loads
 * @property {string} query
 * @property {number} shown how many cards to draw
 * @property {PaintJob | null} chosen
 * @property {boolean} busy
 * @property {boolean} canPaint false when there is nothing paintable
 * @property {boolean} trailer the trailer's paint jobs are on show
 * @property {((target: 'truck' | 'trailer') => void) | null} onTarget null without a trailer
 * @property {(query: string) => void} onQuery
 * @property {() => void} onMore
 * @property {(job: PaintJob) => void} onPick
 * @property {() => void} onClear
 */

const ZONES = /** @type {Zone[]} */ (['base', 'r', 'g', 'b']);

/** The colors of a job as a little strip. @param {PaintJob} job */
function swatch(job) {
  return h(
    'span',
    { class: 'pj-swatch', 'aria-hidden': 'true' },
    (job.mask ? ZONES : /** @type {Zone[]} */ (['base'])).map((zone) =>
      h('i', { style: `background:${colorToHex(job[zone])}` }),
    ),
  );
}

/**
 * The paint tab: the game's own paint jobs for this cabin, with their colors editable.
 * @param {HTMLElement} root
 * @param {PaintView} view
 */
export function renderPaint(root, view) {
  clear(root);
  const { onTarget } = view;
  if (onTarget) {
    root.append(
      h(
        'div',
        { class: 'tabstrip', role: 'tablist' },
        /** @type {const} */ (['truck', 'trailer']).map((target) => {
          const on = view.trailer === (target === 'trailer');
          return h(
            'button',
            {
              class: `chip${on ? ' on' : ''}`,
              role: 'tab',
              'aria-selected': String(on),
              onClick: () => onTarget(target),
            },
            T[target],
          );
        }),
      ),
    );
  }
  if (!view.canPaint)
    return void root.append(
      h('p', { class: 'hint' }, view.trailer ? T.paintNoTrailer : T.paintNoCab),
    );
  if (!view.jobs) return void root.append(h('p', { class: 'hint' }, T.paintLoading));

  const query = view.query.trim().toLowerCase();
  const found = query
    ? view.jobs.filter((j) => `${j.name} ${j.id}`.toLowerCase().includes(query))
    : view.jobs;

  const search = /** @type {HTMLInputElement} */ (
    h('input', {
      type: 'search',
      class: 'text',
      placeholder: T.paintSearch,
      'aria-label': T.paintSearch,
      value: view.query,
    })
  );
  search.addEventListener('input', () => view.onQuery(search.value));

  root.append(h('p', { class: 'hint' }, view.trailer ? T.paintHintTrailer : T.paintHint), search);

  const chosen = view.chosen;
  if (chosen) {
    root.append(
      h(
        'div',
        { class: 'pj-current' },
        h('strong', {}, chosen.name),
        swatch(chosen),
        h(
          'div',
          { class: 'row-actions' },
          h('button', { class: 'btn small ghost', onClick: view.onClear }, T.paintClear),
        ),
      ),
    );
  }

  root.append(h('p', { class: 'hint' }, T.paintCount(found.length)));
  const list = h('div', { class: 'pj-list' });
  for (const job of found.slice(0, view.shown)) {
    list.append(
      h(
        'button',
        {
          class: `pj-card${chosen?.id === job.id ? ' on' : ''}`,
          disabled: view.busy,
          onClick: () => view.onPick(job),
          title: job.id,
        },
        swatch(job),
        h('span', { class: 'pj-name', title: job.name }, job.name),
      ),
    );
  }
  root.append(list);
  if (found.length > view.shown)
    root.append(h('button', { class: 'btn small', onClick: view.onMore }, T.paintMore));
}
