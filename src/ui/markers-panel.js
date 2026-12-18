import { slotLabel } from '../catalog/categories.js';
import { clear, h } from './dom.js';
import { T } from './strings.js';

/**
 * The list of reference points on the current truck.
 * @param {HTMLElement} root
 * @param {import('../viewer/markers.js').Marker[]} markers
 * @param {{
 *   rename: (marker: import('../viewer/markers.js').Marker, label: string) => void,
 *   remove: (marker: import('../viewer/markers.js').Marker) => void,
 * }} actions
 */
export function renderMarkers(root, markers, actions) {
  clear(root);
  root.append(
    h('h3', {}, T.markers),
    h('p', { class: 'hint' }, markers.length ? T.markersHint : T.noMarkers),
    ...markers.map((marker) =>
      h(
        'div',
        { class: 'marker-row' },
        h('span', { class: 'marker-number', title: slotLabel(marker.group) }, marker.n),
        h('input', {
          type: 'text',
          class: 'text',
          maxlength: 40,
          value: marker.label,
          placeholder: T.markerPlaceholder,
          'aria-label': T.markerName(marker.n),
          onChange: (/** @type {Event} */ e) =>
            actions.rename(marker, /** @type {HTMLInputElement} */ (e.target).value.trim()),
        }),
        h('button', { class: 'btn small ghost', onClick: () => actions.remove(marker) }, T.remove),
      ),
    ),
  );
}
