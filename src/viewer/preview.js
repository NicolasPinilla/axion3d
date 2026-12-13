import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeExamplePaint } from './examplepaint.js';
import { framePose, partBox } from './framing.js';

/** Renders small pictures of single parts (the alternatives of a mount point). */
export class PartPreviewer {
  /**
   * @param {number} [width]
   * @param {number} [height]
   */
  constructor(width = 240, height = 180) {
    this.width = width;
    this.height = height;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0f14);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    const sun = new THREE.DirectionalLight(0xffffff, 1.1);
    sun.position.set(-6, 10, -8);
    this.scene.add(sun);
    this.camera = new THREE.PerspectiveCamera(35, width / height, 0.05, 100);
    this.paint = new THREE.CanvasTexture(makeExamplePaint(512));
    this.paint.flipY = false;
    this.paint.colorSpace = THREE.SRGBColorSpace;
  }

  /**
   * One part, framed the way the truck close-up would show it.
   * @param {import('../ets2/assemble.js').ModelPiece[]} pieces
   * @returns {HTMLCanvasElement | null}
   */
  render(pieces) {
    const group = new THREE.Group();
    /** @type {THREE.Material[]} */
    const materials = [];
    for (const piece of pieces) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(piece.positions, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(piece.normals, 3));
      if (piece.uvs) geometry.setAttribute('uv', new THREE.BufferAttribute(piece.uvs, 2));
      geometry.setIndex(new THREE.BufferAttribute(piece.indices, 1));
      const material = new THREE.MeshStandardMaterial(
        piece.paintSlot
          ? { map: this.paint, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide }
          : {
              color: piece.color,
              roughness: 0.6,
              metalness: 0.2,
              side: THREE.DoubleSide,
              transparent: piece.opacity < 1,
              opacity: piece.opacity,
            },
      );
      materials.push(material);
      group.add(new THREE.Mesh(geometry, material));
    }
    let out = null;
    const box = partBox(group);
    if (box) {
      const pose = framePose(box, this.camera.fov, 0, 1.35, 0.1);
      this.scene.add(group);
      this.camera.position.copy(pose.position);
      this.camera.lookAt(pose.target);
      this.renderer.render(this.scene, this.camera);
      out = document.createElement('canvas');
      out.width = this.renderer.domElement.width;
      out.height = this.renderer.domElement.height;
      /** @type {CanvasRenderingContext2D} */ (out.getContext('2d')).drawImage(
        this.renderer.domElement,
        0,
        0,
      );
      this.scene.remove(group);
    }
    group.traverse((o) => /** @type {THREE.Mesh} */ (o).geometry?.dispose());
    materials.forEach((m) => m.dispose());
    return out;
  }

  dispose() {
    this.paint.dispose();
    this.renderer.dispose();
  }
}
