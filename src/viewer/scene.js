import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { cellOf, pixelOf } from './uvmath.js';
import { makeExamplePaint } from './examplepaint.js';
import { drawUvTemplate } from './uvtemplate.js';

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
    /** @type {Map<string, { material: THREE.MeshStandardMaterial, example: THREE.CanvasTexture, uv: THREE.CanvasTexture | null, custom: THREE.Texture | null, width: number, height: number, flipV: boolean }>} */
    this.slots = new Map();
    this.wireframe = false;
    /** @type {'paint' | 'uv'} */
    this.mode = 'paint';
    /** @type {import('../ets2/assemble.js').TruckModel | null} */
    this.model = null;
    /** @type {HTMLCanvasElement | null} */
    this.examplePaint = null;
    /** @type {THREE.Box3Helper | null} */
    this.highlight = null;
    /** @type {number} */
    this.flight = 0;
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
    this.scene.background = new THREE.Color(mode === 'light' ? 0xe9ebee : 0x0d1117);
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

    this.model = model;
    this.setHighlight(null);
    this.examplePaint ??= makeExamplePaint();
    for (const slot of model.slots) {
      const example = new THREE.CanvasTexture(this.examplePaint);
      this.prepare(example);
      const material = new THREE.MeshStandardMaterial({
        map: example,
        roughness: 0.35,
        metalness: 0.15,
        side: THREE.DoubleSide,
        wireframe: this.wireframe,
      });
      this.slots.set(slot.id, {
        material,
        example,
        uv: null,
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
      s.example.dispose();
      s.uv?.dispose();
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
    this.refreshMap(slot);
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

  /** @param {{ custom: THREE.Texture | null, example: THREE.Texture, uv: THREE.Texture | null, flipV: boolean }} slot */
  applyFlip(slot) {
    for (const t of [slot.custom, slot.example, slot.uv]) {
      if (!t) continue;
      t.wrapT = slot.flipV ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      t.repeat.set(1, slot.flipV ? -1 : 1);
      t.offset.set(0, slot.flipV ? 1 : 0);
      t.needsUpdate = true;
    }
  }

  /** Texture a slot shows right now, from the mode and what the user loaded. @param {any} slot */
  refreshMap(slot) {
    if (this.mode === 'uv') slot.uv ??= this.makeUvTexture(slot);
    slot.material.map = this.mode === 'uv' ? slot.uv : (slot.custom ?? slot.example);
    slot.material.needsUpdate = true;
  }

  /** @param {{ width: number, height: number }} slot */
  makeUvTexture(slot) {
    const id = [...this.slots].find(([, s]) => s === slot)?.[0] ?? '';
    const t = new THREE.CanvasTexture(this.uvTemplate(id, 2048));
    this.prepare(t);
    this.applyFlip({
      ...slot,
      custom: null,
      example: t,
      uv: null,
      flipV: /** @type {any} */ (slot).flipV,
    });
    return t;
  }

  /**
   * UV layout of one slot.
   * @param {string} slotId
   * @param {number} [size] canvas side; defaults to the slot's own size
   * @param {boolean} [guides]
   */
  uvTemplate(slotId, size, guides = true) {
    const slot = this.model?.slots.find((s) => s.id === slotId);
    if (!this.model || !slot) throw new Error(`Textura desconocida: ${slotId}`);
    const live = this.slots.get(slotId);
    return drawUvTemplate(
      this.model.pieces,
      { ...slot, width: live?.width ?? slot.width, height: live?.height ?? slot.height },
      { ...(size && { size }), guides },
    );
  }

  /** Show the painted model or the UV layout on every paintable part. @param {'paint' | 'uv'} mode */
  setMode(mode) {
    this.mode = mode;
    for (const slot of this.slots.values()) this.refreshMap(slot);
    this.requestRender();
  }

  /**
   * Box around a part. Parts that come in left/right pairs (mirrors, deflectors…) are measured on
   * the left side only, so a close-up shows one of them instead of the whole width of the truck.
   * @param {string} groupId
   */
  partBox(groupId) {
    const group = this.groups.get(groupId);
    if (!group) return null;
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

  /** Camera pose that frames a group of the model. @param {string} groupId */
  frame(groupId) {
    const box = this.partBox(groupId);
    if (!box) return null;
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(0.45, box.getSize(new THREE.Vector3()).length() / 2);
    const side = center.x >= 0 ? 1 : -1;
    const dir = new THREE.Vector3(
      Math.abs(center.x) < 0.25 ? -0.55 : side * 0.75,
      0.32,
      center.z < TARGET.z ? -0.8 : 0.8,
    ).normalize();
    const dist = (radius / Math.sin((this.camera.fov * Math.PI) / 360)) * 1.9;
    return { target: center, position: center.clone().addScaledVector(dir, dist) };
  }

  /**
   * Fly the camera to a part of the truck and outline it.
   * @param {string | null} groupId null returns to the default view
   */
  focusGroup(groupId) {
    const pose = groupId ? this.frame(groupId) : null;
    this.setHighlight(groupId);
    if (!pose) return this.flyTo(new THREE.Vector3(...VIEWS.q3), TARGET.clone());
    this.flyTo(pose.position, pose.target);
  }

  /** @param {THREE.Vector3} position @param {THREE.Vector3} target */
  flyTo(position, target) {
    const id = ++this.flight;
    const p0 = this.camera.position.clone();
    const t0 = this.controls.target.clone();
    const start = performance.now();
    const step = (/** @type {number} */ now) => {
      if (id !== this.flight) return;
      const k = Math.min(1, (now - start) / 380);
      const e = 1 - (1 - k) ** 3;
      this.camera.position.lerpVectors(p0, position, e);
      this.controls.target.lerpVectors(t0, target, e);
      this.controls.update();
      this.requestRender();
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /** @param {string | null} groupId */
  setHighlight(groupId) {
    if (this.highlight) {
      this.scene.remove(this.highlight);
      this.highlight.dispose();
      this.highlight = null;
    }
    const box = groupId ? this.partBox(groupId) : null;
    if (box) {
      this.highlight = new THREE.Box3Helper(box, new THREE.Color(0x5cc8d8));
      this.scene.add(this.highlight);
    }
    this.requestRender();
  }

  /**
   * Small picture of one part seen up close, taken with the main renderer.
   * @param {string} groupId
   * @param {number} width
   * @param {number} height
   * @returns {HTMLCanvasElement | null}
   */
  thumbnail(groupId, width, height) {
    const pose = this.frame(groupId);
    if (!pose) return null;
    const keep = {
      position: this.camera.position.clone(),
      target: this.controls.target.clone(),
      aspect: this.camera.aspect,
    };
    const helper = this.highlight;
    if (helper) helper.visible = false;
    this.camera.position.copy(pose.position);
    this.camera.aspect = width / height;
    this.camera.lookAt(pose.target);
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);

    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const src = this.renderer.domElement;
    const ratio = width / height;
    const sw = Math.min(src.width, src.height * ratio);
    const sh = sw / ratio;
    /** @type {CanvasRenderingContext2D} */ (out.getContext('2d')).drawImage(
      src,
      (src.width - sw) / 2,
      (src.height - sh) / 2,
      sw,
      sh,
      0,
      0,
      width,
      height,
    );

    if (helper) helper.visible = true;
    this.camera.position.copy(keep.position);
    this.camera.aspect = keep.aspect;
    this.camera.lookAt(keep.target);
    this.camera.updateProjectionMatrix();
    this.requestRender();
    return out;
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
