import * as THREE from 'three';

/**
 * Box around a part. Parts that come in left/right pairs (mirrors, deflectors…) are measured on
 * the left side only, so a close-up shows one of them instead of the whole width of the truck.
 * @param {THREE.Object3D} group
 * @returns {THREE.Box3 | null}
 */
export function partBox(group) {
  const all = new THREE.Box3().setFromObject(group);
  if (all.isEmpty()) return null;
  if (!(all.min.x < -0.3 && all.max.x > 0.3)) return all;
  const left = new THREE.Box3();
  for (const mesh of group.children) {
    const b = new THREE.Box3().setFromObject(mesh);
    if (!b.isEmpty() && b.getCenter(new THREE.Vector3()).x < 0) left.union(b);
  }
  return left.isEmpty() ? all : left;
}

/**
 * Camera pose that frames a box from the outside of the truck, slightly above.
 * @param {THREE.Box3} box
 * @param {number} fovDeg vertical field of view
 * @param {number} forwardZ z of the truck's centre: parts in front of it are viewed from the front
 * @param {number} [margin] distance multiplier; larger shows more surroundings
 * @param {number} [minRadius] smallest radius to frame, so tiny parts are not framed from a hair away
 * @returns {{ target: THREE.Vector3, position: THREE.Vector3 }}
 */
export function framePose(box, fovDeg, forwardZ, margin = 1.9, minRadius = 0.3) {
  const center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(minRadius, box.getSize(new THREE.Vector3()).length() / 2);
  const side = center.x >= 0 ? 1 : -1;
  const dir = new THREE.Vector3(
    Math.abs(center.x) < 0.25 ? -0.55 : side * 0.75,
    0.32,
    center.z < forwardZ ? -0.8 : 0.8,
  ).normalize();
  const dist = (radius / Math.sin((fovDeg * Math.PI) / 360)) * margin;
  return { target: center, position: center.clone().addScaledVector(dir, dist) };
}
