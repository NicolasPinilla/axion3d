import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { cellOf, pixelOf } from './uvmath.js';
import { makeExamplePaint } from './examplepaint.js';
import { makeMarkerSprite } from './marker-sprite.js';
import { framePose, partBox } from './framing.js';
import { drawUvTemplate } from './uvtemplate.js';
import { applyFinish, paintMaterial } from './finish.js';
import { makeWorkshop } from './workshop.js';
import { studioEnvironment } from './ibl.js';

const TARGET = new THREE.Vector3(0, 2, -1.2);
/** Length the camera positions are made for; a longer rig pushes them back. */
const TRUCK_LENGTH = 7.5;
/** How strongly the game's photo studio lights the truck. */
const STUDIO_INTENSITY = 3.5;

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
 * @property {{ u: number, v: number, position: number[], normal: number[] } | null} [spot]
 *   where a reference point would go: paint map position as drawn on the template, and 3D spot
 */

/**
 * Surface normal turned towards the viewer (paint pieces are drawn on both sides).
 * @param {THREE.Vector3 | undefined} normal
 * @param {THREE.Vector3} ray
 */
function facing(normal, ray) {
  if (!normal) return ray.clone().negate().toArray();
  return (normal.dot(ray) > 0 ? normal.clone().negate() : normal).toArray();
}

/** three.js view of a truck model. Owns the canvas, the camera and the per-slot textures. */
const ROOM_TONE = 0.4;

/** A wide, flat piece that lies at floor level: the workshop floor, which is polished. @param {{ positions: Float32Array, normals: Float32Array }} piece */
function isFloor({ positions, normals }) {
  let up = 0;
  let top = -Infinity;
  const min = [Infinity, Infinity];
  const max = [-Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    up += normals[i + 1];
    top = Math.max(top, positions[i + 1]);
    min[0] = Math.min(min[0], positions[i]);
    max[0] = Math.max(max[0], positions[i]);
    min[1] = Math.min(min[1], positions[i + 2]);
    max[1] = Math.max(max[1], positions[i + 2]);
  }
  const n = positions.length / 3;
  return up / n > 0.9 && top < 0.2 && (max[0] - min[0]) * (max[1] - min[1]) > 150;
}

export class Viewer {
  /** @param {HTMLElement} host */
  constructor(host) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.studio = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    /** The game's photo studio, once read. @type {THREE.Texture | null} */
    this.gameStudio = null;
    /** @type {'dark' | 'light' | 'workshop' | 'image'} */
    this.background = 'dark';
    this.workshop = makeWorkshop();
    /** The workshop of the game itself, once it has been read. */
    this.gameWorkshop = new THREE.Group();
    this.gameWorkshop.visible = false;
    this.scene.add(this.gameWorkshop);
    this.workshopMode = false;
    // the reflections of the workshop are photographed from the room itself, lit by the studio
    const room = new THREE.Scene();
    room.environment = this.studio;
    room.add(this.workshop);
    this.workshopLight = pmrem.fromScene(room, 0, 0.1, 100, {
      position: new THREE.Vector3(0, 2.2, -1.2),
    }).texture;
    this.scene.add(this.workshop);
    /** @type {THREE.Texture | null} */
    this.backdrop = null;
    /** @type {import('./finish.js').Finish} */
    this.finish = 'gloss';
    this.sun = new THREE.DirectionalLight(0xffffff, 1.1);
    this.sun.position.set(-6, 10, -8);
    this.scene.add(this.sun);
    // a soft dark patch under the truck so it rests on the floor
    const shade = document.createElement('canvas');
    shade.width = shade.height = 128;
    const sctx = /** @type {CanvasRenderingContext2D} */ (shade.getContext('2d'));
    const fade = sctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    fade.addColorStop(0, 'rgba(0,0,0,0.65)');
    fade.addColorStop(0.55, 'rgba(0,0,0,0.35)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    sctx.fillStyle = fade;
    sctx.fillRect(0, 0, 128, 128);
    this.contact = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: new THREE.CanvasTexture(shade),
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.contact.rotation.x = -Math.PI / 2;
    this.contact.position.y = 0.02;
    this.contact.renderOrder = 1;
    this.scene.add(this.contact);
    this.grid = new THREE.GridHelper(30, 30, 0x444a52, 0x2a2e34);
    this.scene.add(this.grid);
    this.setBackground('dark');

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    /** How far back and how far out the camera stands for a truck with trailer. */
    this.rig = { shift: 0, scale: 1 };
    this.controls.target.copy(TARGET);
    this.controls.addEventListener('change', () => this.requestRender());
    this.setView('q3');

    this.root = new THREE.Group();
    this.scene.add(this.root);
    // apart from `root` so clicks and framing ignore the reference points
    this.markerRoot = new THREE.Group();
    this.scene.add(this.markerRoot);
    /** @type {import('./markers.js').Marker[]} */
    this.markers = [];
    /** @type {Map<string, THREE.Group>} */
    this.groups = new Map();
    /** @type {Map<string, { material: THREE.MeshPhysicalMaterial, example: THREE.CanvasTexture, uv: THREE.CanvasTexture | null, custom: THREE.Texture | null, width: number, height: number, flipV: boolean, towed: boolean }>} */
    this.slots = new Map();
    this.wireframe = false;
    /** Asks for a game texture, decoded to RGBA. @type {((path: string) => Promise<{ width: number, height: number, rgba: Uint8ClampedArray }>) | null} */
    this.loadTexture = null;
    /** @type {Map<string, Promise<THREE.Texture | null>>} */
    this.textures = new Map();
    this.modelGen = 0;
    /** One color for every paintable part without a picture of its own. @type {THREE.Texture | null} */
    this.solid = null;
    /** The same for the trailer. @type {THREE.Texture | null} */
    this.trailerSolid = null;
    this.inset = 0;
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
    if (this.inset > 0) this.camera.setViewOffset(w, h, this.inset / 2, 0, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.coverBackdrop();
    this.requestRender();
  }

  /**
   * Keep the truck out from under a panel on the right: shifts the picture left by half of it.
   * @param {number} px width of the panel in pixels, 0 for none
   */
  setRightInset(px) {
    this.inset = px;
    this.resize();
  }

  /**
   * What surrounds the truck. `image` needs a picture given before with `setBackdrop`.
   * @param {'dark' | 'light' | 'workshop' | 'image'} mode
   */
  setBackground(mode) {
    this.background = mode;
    const workshop = mode === 'workshop';
    this.workshopMode = workshop;
    this.workshop.visible = workshop && !this.gameWorkshop.children.length;
    this.gameWorkshop.visible = workshop;
    this.grid.visible = mode === 'dark' || mode === 'light';
    const game = workshop && this.gameWorkshop.children.length > 0;
    const studio = this.gameStudio ?? this.studio;
    this.scene.environment = workshop && !game ? this.workshopLight : studio;
    // the game's studio is a dark room lit by a few softboxes, so it needs more strength than the
    // brighter one made in code; inside the game's workshop it only fills in beside the sun
    const fill = this.gameStudio ? STUDIO_INTENSITY : 0.7;
    this.scene.environmentIntensity = workshop && !game ? 1.2 : game ? 1 : fill;
    this.scene.environmentRotation.set(0, this.gameStudio ? Math.PI / 2 : 0, 0);
    this.sun.intensity = game ? 2.8 : this.gameStudio ? 1.2 : 1.1;
    // matched against the game's own workshop: its paint keeps the dark tones that the neutral
    // curve crushes and reaches nearly the same whites
    this.renderer.toneMapping = game ? THREE.LinearToneMapping : THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = game ? 1.5 : 1;
    this.scene.background =
      mode === 'image' && this.backdrop
        ? this.backdrop
        : new THREE.Color(mode === 'light' ? 0xe9ebee : 0x0d1117);
    this.coverBackdrop();
    this.requestRender();
  }

  /**
   * The game's workshop, to draw instead of the one made in code.
   * @param {import('../ets2/assemble.js').ModelPiece[]} pieces
   */
  setGameWorkshop(pieces) {
    for (const mesh of [...this.gameWorkshop.children]) {
      /** @type {THREE.Mesh} */ (mesh).geometry.dispose();
      this.gameWorkshop.remove(mesh);
    }
    for (const piece of pieces) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(piece.positions, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(piece.normals, 3));
      if (piece.map && piece.mapUv)
        geometry.setAttribute('uv', new THREE.BufferAttribute(piece.mapUv, 2));
      geometry.setIndex(new THREE.BufferAttribute(piece.indices, 1));
      // the game paints its rooms through the vertices: the textures only carry shade and detail
      if (piece.colors && !piece.glow)
        geometry.setAttribute(
          'color',
          new THREE.BufferAttribute(
            piece.colors.map((c) => c ** 2.2),
            3,
          ),
        );
      const material = new THREE.MeshStandardMaterial({
        vertexColors: geometry.hasAttribute('color'),
        // the exposure is set for the paint of the truck: the room is dimmed to make up for it
        color: new THREE.Color(piece.color).multiplyScalar(piece.glow ? 1 : ROOM_TONE),
        roughness: isFloor(piece) ? 0.4 : 0.8,
        metalness: 0,
        side: THREE.DoubleSide,
        transparent: piece.opacity < 1 || piece.glow,
        opacity: piece.opacity,
      });
      if (piece.glow) {
        material.blending = THREE.AdditiveBlending;
        material.depthWrite = false;
      }
      if (piece.map && piece.mapUv)
        this.texture(piece.map).then((map) => {
          if (!map) return;
          material.map = map;
          if (piece.glow) {
            material.emissiveMap = map;
            material.emissive.set('#ffffff');
          }
          material.color.setScalar(piece.glow ? 1 : ROOM_TONE);
          if (piece.cutout) material.alphaTest = 0.5;
          material.needsUpdate = true;
          this.requestRender();
        });
      this.gameWorkshop.add(new THREE.Mesh(geometry, material));
    }
    if (this.workshopMode) this.setBackground('workshop');
  }

  /**
   * Light the truck with the game's own photo studio instead of the generic room.
   * @param {{ size: number, faces: Uint8ClampedArray[] }} cube
   */
  setStudioCube(cube) {
    this.gameStudio?.dispose();
    this.gameStudio = studioEnvironment(this.renderer, cube);
    this.setBackground(this.background);
  }

  /** A picture of the user's to put behind the truck. @param {ImageBitmap} image */
  setBackdrop(image) {
    this.backdrop?.dispose();
    this.backdrop = new THREE.Texture(/** @type {any} */ (image));
    this.backdrop.colorSpace = THREE.SRGBColorSpace;
    this.backdrop.needsUpdate = true;
  }

  /** Crop the background picture to fill the view without stretching it. */
  coverBackdrop() {
    const t = this.backdrop;
    if (!t || !this.camera) return;
    const image = /** @type {ImageBitmap} */ (t.image);
    const ratio = this.camera.aspect / (image.width / image.height);
    t.repeat.set(Math.min(1, ratio), Math.min(1, 1 / ratio));
    t.offset.set((1 - t.repeat.x) / 2, (1 - t.repeat.y) / 2);
  }

  /** @param {import('./finish.js').Finish} finish */
  setFinish(finish) {
    this.finish = finish;
    for (const slot of this.slots.values()) applyFinish(slot.material, finish);
    this.requestRender();
  }

  /** @param {keyof typeof VIEWS} name */
  setView(name) {
    const { position, target } = this.pose(name);
    this.camera.position.copy(position);
    this.controls.target.copy(target);
    this.controls.update();
    this.requestRender();
  }

  /** A camera position of VIEWS, moved and pulled back to take in the trailer. @param {keyof typeof VIEWS} name */
  pose(name) {
    const target = TARGET.clone().setZ(TARGET.z + this.rig.shift);
    const position = new THREE.Vector3(...VIEWS[name]).sub(TARGET);
    return { position: position.multiplyScalar(this.rig.scale).add(target), target };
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
    for (const sprite of this.markerRoot.children) {
      if (sprite.userData.group === id) sprite.visible = visible;
    }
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
    const gen = ++this.modelGen;
    this.setHighlight(null);
    this.examplePaint ??= makeExamplePaint();
    for (const slot of model.slots) {
      const example = new THREE.CanvasTexture(this.examplePaint);
      this.prepare(example);
      const material = paintMaterial();
      material.map = example;
      material.wireframe = this.wireframe;
      applyFinish(material, this.finish);
      this.slots.set(slot.id, {
        material,
        example,
        uv: null,
        custom: null,
        towed: slot.id.startsWith('trailer_'),
        width: slot.width,
        height: slot.height,
        flipV: false,
      });
    }

    for (const piece of model.pieces) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(piece.positions, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(piece.normals, 3));
      const uvs = piece.uvs ?? (piece.map ? piece.mapUv : null);
      if (uvs) geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geometry.setIndex(new THREE.BufferAttribute(piece.indices, 1));
      if (piece.colors && !piece.paintSlot) {
        const linear = piece.colors.map((c) => c ** 2.2);
        geometry.setAttribute('color', new THREE.BufferAttribute(linear, 3));
      }
      const material =
        (piece.paintSlot && this.slots.get(piece.paintSlot)?.material) ||
        new THREE.MeshStandardMaterial({
          vertexColors: geometry.hasAttribute('color'),
          color: piece.color,
          roughness: piece.metal ? 0.35 : 0.6,
          metalness: piece.metal ? 0.85 : 0.2,
          side: THREE.DoubleSide,
          transparent: piece.opacity < 1,
          opacity: piece.opacity,
          depthWrite: piece.opacity >= 1,
          // tape and lettering lie on the panel under them: drawn just in front of it
          polygonOffset: piece.overlay,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -4,
          wireframe: this.wireframe,
        });
      if (piece.map && piece.mapUv && !piece.paintSlot) {
        const standard = /** @type {THREE.MeshStandardMaterial} */ (material);
        this.texture(piece.map).then((map) => {
          if (!map || gen !== this.modelGen) return;
          standard.map = map;
          if (piece.tint) standard.color.setRGB(piece.tint[0], piece.tint[1], piece.tint[2]);
          else standard.color.set('#ffffff');
          if (piece.cutout) standard.alphaTest = 0.5;
          standard.needsUpdate = true;
          this.requestRender();
        });
      }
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
    if (this.solid || this.trailerSolid)
      for (const slot of this.slots.values()) this.refreshMap(slot);
    const box = new THREE.Box3().setFromObject(this.root);
    if (!box.isEmpty()) {
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      this.contact.scale.set(size.x * 1.5, size.z * 1.25, 1);
      this.contact.position.set(center.x, 0.02, center.z);
      const towing = model.groups.some((g) => g.id.startsWith('trailer_'));
      const rig = towing
        ? {
            shift: center.z - TARGET.z,
            // a view narrower than this would cut the ends of the rig off
            scale: Math.max(1, size.z / TRUCK_LENGTH) * Math.max(1, 1.35 / this.camera.aspect),
          }
        : { shift: 0, scale: 1 };
      // the camera only moves when the rig changes, not with every accessory
      const moved = Math.abs(rig.shift - this.rig.shift) > 0.5;
      this.rig = rig;
      // the workshops are sized for a truck: they grow with the rig so the camera stays inside
      for (const room of [this.workshop, this.gameWorkshop]) {
        room.scale.setScalar(rig.scale);
        room.position.z = TARGET.z + rig.shift - TARGET.z * rig.scale;
      }
      if (moved) this.setView('q3');
    }
    this.requestRender();
  }

  /** Show these reference points on the model and on the UV layouts. @param {import('./markers.js').Marker[]} markers */
  setMarkers(markers) {
    for (const sprite of /** @type {THREE.Sprite[]} */ ([...this.markerRoot.children])) {
      sprite.material.map?.dispose();
      sprite.material.dispose();
      this.markerRoot.remove(sprite);
    }
    this.markers = markers;
    for (const marker of markers) {
      const sprite = makeMarkerSprite(marker);
      sprite.visible = this.groups.get(marker.group)?.visible ?? false;
      this.markerRoot.add(sprite);
    }
    for (const slot of this.slots.values()) {
      slot.uv?.dispose();
      slot.uv = null;
      if (this.mode === 'uv') this.refreshMap(slot);
    }
    this.requestRender();
  }

  /** A texture of the game, loaded once. null when it cannot be read. @param {string} path */
  texture(path) {
    let found = this.textures.get(path);
    if (!found) {
      found = (this.loadTexture ? this.loadTexture(path) : Promise.reject(new Error('no loader')))
        .then(({ width, height, rgba }) => {
          const t = new THREE.DataTexture(rgba, width, height, THREE.RGBAFormat);
          t.colorSpace = THREE.SRGBColorSpace;
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.generateMipmaps = true;
          t.minFilter = THREE.LinearMipmapLinearFilter;
          t.magFilter = THREE.LinearFilter;
          t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
          t.needsUpdate = true;
          return t;
        })
        .catch(() => null);
      this.textures.set(path, found);
    }
    return found;
  }

  /** Paint the parts that have no picture with one color (null goes back to the example). @param {string | null} color */
  setSolidColor(color, trailer = false) {
    const key = trailer ? 'trailerSolid' : 'solid';
    this[key]?.dispose();
    this[key] = null;
    if (color) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 4;
      const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 4, 4);
      const solid = new THREE.CanvasTexture(canvas);
      this.prepare(solid);
      this[key] = solid;
    }
    for (const slot of this.slots.values()) this.refreshMap(slot);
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

  /**
   * The picture a slot wears outside the UV mode: the user's, the game's color or the example.
   * @param {string} slotId
   * @returns {CanvasImageSource | null}
   */
  slotPicture(slotId) {
    const slot = this.slots.get(slotId);
    return /** @type {any} */ (
      (slot && (slot.custom ?? this.solidFor(slot) ?? slot.example))?.image ?? null
    );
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
    slot.material.map =
      this.mode === 'uv' ? slot.uv : (slot.custom ?? this.solidFor(slot) ?? slot.example);
    applyFinish(slot.material, this.finish); // the exact finish follows the picture shown
  }

  /** @param {{ towed: boolean }} slot */
  solidFor(slot) {
    return slot.towed ? this.trailerSolid : this.solid;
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
   * @param {boolean} [overlay] islands alone on a clear background, to lay over the picture
   */
  uvTemplate(slotId, size, guides = true, overlay = false) {
    const slot = this.model?.slots.find((s) => s.id === slotId);
    if (!this.model || !slot) throw new Error(`Textura desconocida: ${slotId}`);
    const live = this.slots.get(slotId);
    const onSlot = new Set(
      this.model.pieces.filter((p) => p.paintSlot === slotId).map((p) => p.group),
    );
    return drawUvTemplate(
      this.model.pieces,
      { ...slot, width: live?.width ?? slot.width, height: live?.height ?? slot.height },
      {
        ...(size && { size }),
        guides,
        overlay,
        markers: overlay ? [] : this.markers.filter((m) => onSlot.has(m.group)),
      },
    );
  }

  /** Show the painted model or the UV layout on every paintable part. @param {'paint' | 'uv'} mode */
  setMode(mode) {
    this.mode = mode;
    for (const slot of this.slots.values()) this.refreshMap(slot);
    this.requestRender();
  }

  /** Camera pose that frames a group of the model. @param {string} groupId */
  frame(groupId) {
    const group = this.groups.get(groupId);
    const box = group ? partBox(group) : null;
    return box ? framePose(box, this.camera.fov, TARGET.z) : null;
  }

  /**
   * Fly the camera to a part of the truck and outline it.
   * @param {string | null} groupId null returns to the default view
   */
  focusGroup(groupId) {
    const pose = groupId ? this.frame(groupId) : null;
    this.setHighlight(groupId);
    if (!pose) return this.flyTo(this.pose('q3').position, this.pose('q3').target);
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
    const group = groupId ? this.groups.get(groupId) : undefined;
    const box = group ? partBox(group) : null;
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
    this.markerRoot.visible = false;
    // part pictures are taken on the plain background, whatever surrounds the truck
    const room = this.workshop.visible;
    const gameRoom = this.gameWorkshop.visible;
    const patch = this.contact.visible;
    this.gameWorkshop.visible = false;
    this.contact.visible = false;
    const background = this.scene.background;
    this.workshop.visible = false;
    if (background === this.backdrop) this.scene.background = new THREE.Color(0x0d1117);
    this.camera.clearViewOffset();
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
    this.markerRoot.visible = true;
    this.workshop.visible = room;
    this.gameWorkshop.visible = gameRoom;
    this.contact.visible = patch;
    this.scene.background = background;
    this.camera.position.copy(keep.position);
    this.camera.aspect = keep.aspect;
    this.camera.lookAt(keep.target);
    this.resize();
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
      spot: {
        u: hit.uv.x,
        v: hit.uv.y,
        position: hit.point.toArray(),
        normal: facing(hit.face?.normal, this.raycaster.ray.direction),
      },
    };
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.disposeSlots();
    for (const t of this.textures.values()) void t.then((x) => x?.dispose());
    this.gameStudio?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
