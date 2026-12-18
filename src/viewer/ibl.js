// Image based lighting from the game's own studio reflections: a cube of six pictures turned into
// the panorama three.js prefilters for its materials.
import * as THREE from 'three';

/** The studio the game uses behind its own photographs of trucks. */
export const STUDIO_CUBE = 'model/ui/texture/enviroment/dark_scene_ref.tobj';

/**
 * Which face a direction looks at, and where on it (0..1 from the left and the top). Same layout as
 * DirectX and OpenGL cube maps.
 * @param {number} x @param {number} y @param {number} z
 * @returns {[number, number, number]} face, u, v
 */
export function cubeLookup(x, y, z) {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const az = Math.abs(z);
  let face, sc, tc, ma;
  if (ax >= ay && ax >= az) {
    face = x > 0 ? 0 : 1;
    sc = x > 0 ? -z : z;
    tc = -y;
    ma = ax;
  } else if (ay >= az) {
    face = y > 0 ? 2 : 3;
    sc = x;
    tc = y > 0 ? z : -z;
    ma = ay;
  } else {
    face = z > 0 ? 4 : 5;
    sc = z > 0 ? x : -x;
    tc = -y;
    ma = az;
  }
  return [face, (sc / ma + 1) / 2, (tc / ma + 1) / 2];
}

/**
 * A linear light panorama (three.js equirectangular layout, bottom row first) from cube faces.
 * The pictures are 8 bit, so their lamps are clipped: the brightest pixels are lifted back up to
 * give the reflections the punch a real light would.
 * @param {Uint8ClampedArray[]} faces RGBA, sRGB
 * @param {number} size side of a face in pixels
 * @param {number} [width] of the panorama; its height is half of it
 * @param {number} [lift] how bright a clipped lamp becomes
 * @returns {Float32Array} width * width / 2 RGBA
 */
export function cubeToPanorama(faces, size, width = 512, lift = 6) {
  const height = width / 2;
  const out = new Float32Array(width * height * 4);
  const linear = new Float32Array(256).map((_, i) => {
    const c = i / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  for (let j = 0; j < height; j++) {
    const lat = ((j + 0.5) / height - 0.5) * Math.PI;
    const y = Math.sin(lat);
    const r = Math.cos(lat);
    for (let i = 0; i < width; i++) {
      const lon = ((i + 0.5) / width - 0.5) * 2 * Math.PI;
      const [face, u, v] = cubeLookup(Math.cos(lon) * r, y, Math.sin(lon) * r);
      const px = Math.min(size - 1, Math.floor(u * size));
      const py = Math.min(size - 1, Math.floor(v * size));
      const src = faces[face];
      const at = (py * size + px) * 4;
      const red = linear[src[at]];
      const green = linear[src[at + 1]];
      const blue = linear[src[at + 2]];
      const peak = Math.max(red, green, blue);
      const t = Math.min(1, Math.max(0, (peak - 0.7) / 0.3));
      const gain = 1 + (lift - 1) * t * t * (3 - 2 * t);
      const o = (j * width + i) * 4;
      out[o] = red * gain;
      out[o + 1] = green * gain;
      out[o + 2] = blue * gain;
      out[o + 3] = 1;
    }
  }
  return out;
}

/**
 * Prefiltered environment for `scene.environment`.
 * @param {THREE.WebGLRenderer} renderer
 * @param {{ size: number, faces: Uint8ClampedArray[] }} cube
 */
export function studioEnvironment(renderer, cube) {
  const width = 512;
  const panorama = new THREE.DataTexture(
    cubeToPanorama(cube.faces, cube.size, width),
    width,
    width / 2,
    THREE.RGBAFormat,
    THREE.FloatType,
  );
  panorama.mapping = THREE.EquirectangularReflectionMapping;
  panorama.colorSpace = THREE.LinearSRGBColorSpace;
  panorama.magFilter = panorama.minFilter = THREE.LinearFilter;
  panorama.needsUpdate = true;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromEquirectangular(panorama);
  panorama.dispose();
  pmrem.dispose();
  return target.texture;
}
