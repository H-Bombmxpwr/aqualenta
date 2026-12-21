// Floating junk out on the lagoon for the garbage barge's crane: crates,
// barrels, tyres, driftwood, the odd fridge. They only drift about while
// you're in the garbage barge (B, then G, on a big lake), shown on the
// minimap; each one hauled into the hold pays by its weight.
import * as THREE from 'three';
import { sdfWorld } from '../world/layout.js';
import { TIDE } from '../environment/tide.js';

const MAX = 12;
const KINDS = [
  { name: 'crate', kg: 140, make: () => new THREE.BoxGeometry(1.4, 1.0, 1.4), color: 0xa9773f, y: 0.25 },
  { name: 'barrel', kg: 210, make: () => new THREE.CylinderGeometry(0.6, 0.6, 1.4, 12), color: 0x2f5f8a, y: 0.3, rx: Math.PI / 2 },
  { name: 'tyre', kg: 45, make: () => new THREE.TorusGeometry(0.7, 0.28, 8, 16), color: 0x1d1d1f, y: 0.05, rx: Math.PI / 2 },
  { name: 'log', kg: 380, make: () => new THREE.CylinderGeometry(0.35, 0.4, 5, 8), color: 0x6b4a2e, y: 0.1, rx: Math.PI / 2 },
  { name: 'fridge', kg: 75, make: () => new THREE.BoxGeometry(0.8, 1.7, 0.75), color: 0xe9e6dc, y: 0.2, rz: Math.PI / 2 },
  { name: 'oil drum', kg: 190, make: () => new THREE.CylinderGeometry(0.5, 0.5, 1.2, 12), color: 0xb83a2a, y: 0.2, rz: Math.PI / 2 },
];

// the city's own rubbish, in the canals, for the rubbish boat's little crane
const SMALL = [
  { name: 'rubbish bag', kg: 9, make: () => new THREE.BoxGeometry(0.5, 0.45, 0.6), color: 0x1d1d1f, y: 0.05 },
  { name: 'blue sack', kg: 12, make: () => new THREE.BoxGeometry(0.55, 0.45, 0.55), color: 0x3a5a8c, y: 0.05 },
  { name: 'fruit crate', kg: 6, make: () => new THREE.BoxGeometry(0.6, 0.3, 0.4), color: 0xb88a52, y: 0.05 },
  { name: 'plank', kg: 14, make: () => new THREE.BoxGeometry(0.25, 0.08, 1.8), color: 0x8a6a44, y: 0.02 },
  { name: 'bucket', kg: 3, make: () => new THREE.CylinderGeometry(0.2, 0.15, 0.3, 10), color: 0xe3b52a, y: 0.05 },
  { name: 'tyre', kg: 9, make: () => new THREE.TorusGeometry(0.32, 0.12, 8, 14), color: 0x1d1d1f, y: 0.02, rx: Math.PI / 2 },
  { name: 'cool box', kg: 5, make: () => new THREE.BoxGeometry(0.55, 0.35, 0.35), color: 0xe9e6dc, y: 0.05 },
];

export const debrisPay = (item) => Math.round(item.small ? 2 + item.kg * 0.5 : 4 + item.kg / 22);

export class Salvage {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.on = false;
    this.markers = [];
    this.t = 0;
  }

  /** mode: 'lagoon' (the barge: big junk out on the open water) or 'canal' (the rubbish boat: bags and crates in the canals) */
  enable(on, mode = 'lagoon') {
    if (on && mode !== this.mode) this.clear();
    this.on = on;
    this.mode = mode;
    if (!on) this.clear();
  }

  clear() {
    for (const it of this.items) { this.scene.remove(it.mesh); it.mesh.geometry.dispose(); }
    this.items = [];
  }

  /** the nearest piece within r of (x, z), or null */
  nearest(x, z, r) {
    let best = null, bd = r;
    for (const it of this.items) {
      const d = Math.hypot(it.x - x, it.z - z);
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }

  /** lift it out of the water: no longer floating (the crane carries the mesh) */
  take(it) {
    this.items = this.items.filter((o) => o !== it);
    return it;
  }

  update(dt, player) {
    this.markers.length = 0;
    if (!this.on) return;
    this.t += dt;
    // drop what's far behind, and keep a field of junk about
    for (const it of [...this.items]) if (Math.hypot(it.x - player.x, it.z - player.z) > 650) { this.take(it); this.scene.remove(it.mesh); it.mesh.geometry.dispose(); }
    for (let tries = 0; this.items.length < MAX && tries < 4; tries++) this._spawn(player);
    for (const it of this.items) {
      it.mesh.position.set(it.x, TIDE.h + it.k.y + Math.sin(this.t * 1.3 + it.ph) * 0.08, it.z);
      it.mesh.rotation.y = it.yaw + Math.sin(this.t * 0.3 + it.ph) * 0.2;
      this.markers.push({ x: it.x, z: it.z, kind: 'debris' });
    }
  }

  _spawn(player) {
    const canal = this.mode === 'canal';
    const a = Math.random() * Math.PI * 2, r = canal ? (this.items.length < 3 ? 20 : 60) + Math.random() * 220 : (this.items.length < 3 ? 50 : 120) + Math.random() * 300;
    const x = player.x + Math.sin(a) * r, z = player.z + Math.cos(a) * r;
    const sd = sdfWorld(x, z);
    if (canal ? sd < 1.2 || sd > 25 : sd < 14) return; // (the canals' rubbish keeps to the canals)
    const K = canal ? SMALL : KINDS;
    const k = K[Math.floor(Math.random() * K.length)];
    const mesh = new THREE.Group();
    const m = new THREE.Mesh(k.make(), new THREE.MeshLambertMaterial({ color: k.color }));
    m.rotation.set(k.rx || 0, 0, k.rz || 0);
    m.castShadow = true;
    mesh.add(m);
    mesh.geometry = m.geometry; // (so clear() can dispose it)
    this.scene.add(mesh);
    this.items.push({ x, z, k, kg: Math.max(1, Math.round(k.kg * (0.7 + Math.random() * 0.6))), name: k.name, small: canal, mesh, yaw: Math.random() * 6.28, ph: Math.random() * 10 });
  }
}
