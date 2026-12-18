// A workshop built in code: floor, walls and the light strips that show up as reflections on the
// paint. Nothing comes from the game.
import * as THREE from 'three';

const RADIUS = 22;

/** @param {number} color @param {THREE.MeshStandardMaterialParameters} [more] */
const surface = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...more });

/** A lamp: flat bright color, brighter than white so it reads in reflections. */
function lamp(/** @type {number} */ power) {
  const material = new THREE.MeshBasicMaterial({ toneMapped: false });
  material.color.setScalar(power);
  return material;
}

/** @returns {THREE.Group} the room, centred on the truck */
export function makeWorkshop() {
  const room = new THREE.Group();
  /** @param {THREE.BufferGeometry} geometry @param {THREE.Material} material @param {number[]} at */
  const add = (geometry, material, [x, y, z]) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    room.add(mesh);
    return mesh;
  };

  add(
    new THREE.CircleGeometry(RADIUS, 64),
    surface(0x565b62, { roughness: 0.5 }),
    [0, -0.02, 0],
  ).rotation.x = -Math.PI / 2;
  const wall = new THREE.CylinderGeometry(RADIUS, RADIUS, 12, 48, 1, true);
  add(wall, surface(0x7a808a, { side: THREE.BackSide }), [0, 6, 0]);
  const plinth = new THREE.CylinderGeometry(RADIUS - 0.05, RADIUS - 0.05, 1.1, 48, 1, true);
  add(plinth, surface(0x30343a, { side: THREE.BackSide }), [0, 0.55, 0]);

  // pillars and tall windows around the wall
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const at = (/** @type {number} */ r, /** @type {number} */ angle, /** @type {number} */ y) => [
      Math.sin(angle) * r,
      y,
      Math.cos(angle) * r,
    ];
    add(new THREE.BoxGeometry(0.7, 12, 0.7), surface(0x2b2f35), at(RADIUS - 0.5, a, 6)).rotation.y =
      a;
    const window = new THREE.PlaneGeometry(2.6, 4.2);
    add(window, lamp(0.62), at(RADIUS - 0.3, a + Math.PI / 12, 5.2)).rotation.y =
      a + Math.PI / 12 + Math.PI;
  }

  // ceiling strips, the long highlights on a glossy cab
  for (const x of [-7, -2.4, 2.4, 7]) {
    add(new THREE.BoxGeometry(0.5, 0.08, 16), lamp(5), [x, 9, -1]);
  }
  // two soft boxes at the sides light the doors
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.1, 1.6, 9), lamp(2), [side * 14, 4, -1]);
  }

  // yellow bay lines
  const line = new THREE.MeshBasicMaterial({ color: 0xc9a227 });
  for (const x of [-3.4, 3.4]) add(new THREE.BoxGeometry(0.14, 0.01, 14), line, [x, 0, -0.5]);
  add(new THREE.BoxGeometry(6.8, 0.01, 0.14), line, [0, 0, 6.5]);
  return room;
}
