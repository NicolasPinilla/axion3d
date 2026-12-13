import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { cellOf, pixelOf } from './uvmath.js';
import { makeUvGrid } from './uvgrid.js';

const TARGET = new THREE.Vector3(0, 2, -1.2);

/** Camera positions around the truck (forward is -z). */
export const VIEWS = {
  left: [-10, 2.4, -1.2],
  right: [10, 2.4, -1.2],
  front: [0, 2.8, -12],
  back: [0, 2.8, 9],
  q3: [-7.5, 3.6, -8.5],
  q3back: [7.5, 3.6, 6],
  top: [0, 15, -1.19],
};

/**
 * @typedef {object} PickResult
 * @property {string} group
 * @property {string | null} slotId
 * @property {{ x: number, y: number } | null} pixel
 * @property {string | null} cell
 * @property {{ u: number, v: number } | null} uv
 */

/** three.js view of a truck model. Owns the canvas, the camera and the per-slot textures. */
export class Viewer {
  /** @param {HTMLElement} host */
  constructor(host) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.add(new THREE.GridHelper(30, 30, 0x444a52, 0x2a2e34));
    this.setBackground('dark');

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(TARGET);
    this.controls.addEventListener('change', () => this.requestRender());
    this.setView('q3');

    this.root = new THREE.Group();
    this.scene.add(this.root);
    /** @type {Map<string, THREE.Group>} */
    this.groups = new Map();
    /** @type {Map<string, { material: THREE.MeshStandardMaterial, grid: THREE.CanvasTexture, custom: THREE.Texture | null, width: number, height: number, flipV: boolean }>} */
    this.slots = new Map();
    this.wireframe = false;
    /** @type {((pick: PickResult | null) => void) | null} */
    this.onPick = null;
    this.raycaster = new THREE.Raycaster();
    this.dirty = true;

    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    this.bindPicking();
    this.renderer.setAnimationLoop(() => {
      if (document.hidden || !this.dirty) return;
      this.dirty = false;
      this.renderer.render(this.scene, this.camera);
    });
  }

  requestRender() {
    this.dirty = true;
  }

  resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  /** @param {'dark' | 'light'} mode */
  setBackground(mode) {
    this.scene.background = new THREE.Color(mode === 'light' ? 0xe9ebee : 0x0d0f12);
    this.requestRender();
  }

  /** @param {keyof typeof VIEWS} name */
  setView(name) {
    const [x, y, z] = VIEWS[name];
    this.camera.position.set(x, y, z);
    this.controls.target.copy(TARGET);
    this.controls.update();
    this.requestRender();
  }

  /** @param {boolean} on */
  setWireframe(on) {
    this.wireframe = on;
    this.root.traverse((o) => {
      const m = /** @type {THREE.Mesh} */ (o).material;
      if (m && !Array.isArray(m)) /** @type {THREE.MeshStandardMaterial} */ (m).wireframe = on;
    });
    this.requestRender();
  }

  /** @param {string} id @param {boolean} visible */
  setGroupVisible(id, visible) {
    const g = this.groups.get(id);
    if (g) g.visible = visible;
    this.requestRender();
  }

  /**
   * Replace the model on screen.
   * @param {import('../ets2/assemble.js').TruckModel} model
   */
  setModel(model) {
    for (const g of this.groups.values()) this.root.remove(g);
    this.groups.clear();
    this.root.traverse((o) => /** @type {THREE.Mesh} */ (o).geometry?.dispose());
    this.disposeSlots();

    for (const slot of model.slots) {
      const grid = new THREE.CanvasTexture(makeUvGrid(slot.label));
      this.prepare(grid);
      const material = new THREE.MeshStandardMaterial({
        map: grid,
        roughness: 0.35,
        metalness: 0.15,
        side: THREE.DoubleSide,
        wireframe: this.wireframe,
      });
      this.slots.set(slot.id, {
        material,
        grid,
        custom: null,
        width: slot.width,
        height: slot.height,
        flipV: false,
      });
    }

    for (const piece of model.pieces) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(piece.positions, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(piece.normals, 3));
      if (piece.uvs) geometry.setAttribute('uv', new THREE.BufferAttribute(piece.uvs, 2));
      geometry.setIndex(new THREE.BufferAttribute(piece.indices, 1));
      const material =
        (piece.paintSlot && this.slots.get(piece.paintSlot)?.material) ||
        new THREE.MeshStandardMaterial({
          color: piece.color,
          roughness: 0.6,
          metalness: 0.2,
          side: THREE.DoubleSide,
          transparent: piece.opacity < 1,
          opacity: piece.opacity,
          depthWrite: piece.opacity >= 1,
          wireframe: this.wireframe,
        });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.userData = { group: piece.group, slotId: piece.paintSlot };
      let group = this.groups.get(piece.group);
      if (!group) {
        group = new THREE.Group();
        this.groups.set(piece.group, group);
        this.root.add(group);
      }
      group.add(mesh);
    }
    this.requestRender();
  }

  /** @param {THREE.Texture} t */
  prepare(t) {
    t.flipY = false;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
  }

  disposeSlots() {
    for (const s of this.slots.values()) {
      s.grid.dispose();
      s.custom?.dispose();
      s.material.dispose();
    }
    this.slots.clear();
  }

  /**
   * Show a user image on a slot, or the reference grid when `image` is null.
   * @param {string} slotId
   * @param {ImageBitmap | HTMLImageElement | null} image
   */
  setSlotImage(slotId, image) {
    const slot = this.slots.get(slotId);
    if (!slot) return;
    slot.custom?.dispose();
    slot.custom = null;
    if (image) {
      slot.custom = new THREE.Texture(/** @type {any} */ (image));
      this.prepare(slot.custom);
      slot.custom.needsUpdate = true;
      slot.width = image.width;
      slot.height = image.height;
    }
    this.applyFlip(slot);
    slot.material.map = slot.custom ?? slot.grid;
    slot.material.needsUpdate = true;
    this.requestRender();
  }

  /** @param {string} slotId @param {boolean} flip */
  setSlotFlipV(slotId, flip) {
    const slot = this.slots.get(slotId);
    if (!slot) return;
    slot.flipV = flip;
    this.applyFlip(slot);
    this.requestRender();
  }

  /** @param {{ custom: THREE.Texture | null, grid: THREE.Texture, flipV: boolean }} slot */
  applyFlip(slot) {
    for (const t of [slot.custom, slot.grid]) {
      if (!t) continue;
      t.wrapT = slot.flipV ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      t.repeat.set(1, slot.flipV ? -1 : 1);
      t.offset.set(0, slot.flipV ? 1 : 0);
      t.needsUpdate = true;
    }
  }

  /** @returns {string} PNG of the current view */
  screenshot() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  bindPicking() {
    const el = this.renderer.domElement;
    let down = /** @type {{ x: number, y: number } | null} */ (null);
    el.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
    el.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      down = null;
      this.onPick?.(this.pick(e));
    });
  }

  /** @param {PointerEvent} e @returns {PickResult | null} */
  pick(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    /** @type {THREE.Object3D[]} */
    const meshes = [];
    this.root.traverseVisible((o) => {
      if (/** @type {THREE.Mesh} */ (o).isMesh) meshes.push(o);
    });
    const hit = this.raycaster.intersectObjects(meshes, false)[0];
    if (!hit) return null;
    const { group, slotId } = hit.object.userData;
    const slot = slotId ? this.slots.get(slotId) : undefined;
    if (!slot || !hit.uv)
      return { group, slotId: slotId ?? null, pixel: null, cell: null, uv: null };
    const v = slot.flipV ? 1 - hit.uv.y : hit.uv.y;
    return {
      group,
      slotId,
      uv: { u: hit.uv.x, v },
      pixel: pixelOf(hit.uv.x, v, slot.width, slot.height),
      cell: cellOf(hit.uv.x, v),
    };
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.disposeSlots();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
