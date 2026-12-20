// Reference points the user places on the truck. Each one remembers the part it sits on and the
// spot of that part's paint map, so it can be drawn both on the model and on the template.

/**
 * @typedef {object} Marker
 * @property {number} n number shown on the truck and on the template
 * @property {string} label optional name given by the user
 * @property {string} group mount point it sits on
 * @property {string} key the exact part it sits on, see `partKey`
 * @property {number} u paint map position
 * @property {number} v
 * @property {number[]} position on the truck, x y z
 * @property {number[]} normal surface direction there, x y z
 */

/**
 * @typedef {object} Setup
 * @property {string} truckId
 * @property {string} cabinId
 * @property {string} chassisId
 * @property {Map<string, { file: string }>} selection
 * @property {string} [trailerId]
 */

/**
 * The part mounted at a mount point, so a point is not carried over to a different part.
 * @param {Setup} setup
 * @param {string} group
 * @returns {string} "" when nothing is mounted there
 */
export function partKey({ truckId, cabinId, chassisId, selection, trailerId }, group) {
  if (group.startsWith('trailer_')) return trailerId ? `${trailerId}|${group}` : '';
  if (group === 'cab') return `${truckId}|cab|${cabinId}`;
  if (group === 'chassis') return `${truckId}|chassis|${chassisId}`;
  return selection.get(group)?.file ?? '';
}

/** Markers whose part is mounted. @param {Marker[]} markers @param {Setup} setup */
export function visibleMarkers(markers, setup) {
  return markers.filter((m) => m.key === partKey(setup, m.group));
}

/** @param {Marker[]} markers */
export function nextNumber(markers) {
  return Math.max(0, ...markers.map((m) => m.n)) + 1;
}
