// How the paint reflects light.
//   gloss: lacquered paint as the game shows it, a clear coat that mirrors the lights around
//   matte: no coat and hardly any reflection
//   exact: the colors of the image file, untouched by light (to compare and pick colors)
import * as THREE from 'three';

/** @typedef {'gloss' | 'matte' | 'exact'} Finish */

/** @returns {THREE.MeshPhysicalMaterial} */
export function paintMaterial() {
  return new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide });
}

/** @param {THREE.MeshPhysicalMaterial} material @param {Finish} finish */
export function applyFinish(material, finish) {
  const exact = finish === 'exact';
  material.color.set(exact ? 0x000000 : 0xffffff);
  material.emissive.set(exact ? 0xffffff : 0x000000);
  material.emissiveMap = exact ? material.map : null;
  material.toneMapped = !exact;
  material.metalness = 0;
  material.roughness = finish === 'gloss' ? 0.42 : 0.85;
  material.specularIntensity = exact ? 0 : finish === 'gloss' ? 0.5 : 0.25;
  material.clearcoat = finish === 'gloss' ? 1 : 0;
  material.clearcoatRoughness = 0.06;
  material.needsUpdate = true;
}
