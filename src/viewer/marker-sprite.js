import * as THREE from 'three';

/** How far a point floats off the surface, so the body does not cut it in half. */
const LIFT = 0.05;

/**
 * The numbered dot shown on the truck for a reference point.
 * @param {import('./markers.js').Marker} marker
 */
export function makeMarkerSprite(marker) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  ctx.beginPath();
  ctx.arc(32, 32, 28, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd23f';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#111';
  ctx.stroke();
  ctx.fillStyle = '#111';
  ctx.font = '700 32px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(marker.n), 32, 34);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, toneMapped: false }));
  sprite.position
    .fromArray(marker.position)
    .addScaledVector(new THREE.Vector3().fromArray(marker.normal), LIFT);
  sprite.scale.setScalar(0.09);
  sprite.userData = { group: marker.group };
  return sprite;
}
