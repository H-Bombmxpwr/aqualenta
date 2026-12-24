// People at docks: workers carrying crates between the quay and a moored cargo
// boat, and passengers walking on/off a docked vaporetto. Each path is a list of
// world points [x, y, z]; figures walk it back and forth with little pauses.
import * as THREE from 'three';
import { MeshBuilder, col } from '../world/meshbuilder.js';
import { TIDE } from '../environment/tide.js';
import { SLAB_TOP } from '../world/layout.js';

const SHIRTS = ['#3c5a7a', '#8a3b2e', '#e2d7bf', '#4f6b3a', '#c98a3a', '#2f2f36', '#7a4f7a'].map(col);
const SKIN = ['#e9c4a3', '#d9a77f', '#b07a56', '#f0d2b8', '#8a5a3c'].map(col);

export function figureGeo(shirt, skin, crate) {
  const b = new MeshBuilder(false);
  const trousers = col('#2b2f38');
  b.box(-0.17, 0, -0.08, -0.03, 0.8, 0.08, trousers);
  b.box(0.03, 0, -0.08, 0.17, 0.8, 0.08, trousers);
  b.box(-0.2, 0.8, -0.11, 0.2, 1.38, 0.11, shirt);
  b.box(-0.1, 1.38, -0.1, 0.1, 1.62, 0.1, skin);
  if (crate) {
    // arms forward holding a crate
    b.box(-0.26, 1.08, -0.05, -0.18, 1.2, 0.38, shirt);
    b.box(0.18, 1.08, -0.05, 0.26, 1.2, 0.38, shirt);
    b.box(-0.24, 0.95, 0.25, 0.24, 1.3, 0.62, col('#a07a48'));
    b.box(-0.245, 1.1, 0.24, 0.245, 1.14, 0.63, col('#7a5a30'));
  } else {
    b.box(-0.28, 0.85, -0.05, -0.2, 1.36, 0.05, shirt);
    b.box(0.2, 0.85, -0.05, 0.28, 1.36, 0.05, shirt);
  }
  return b.build();
}

export class DockWorkers {
  constructor(scene) {
    this.scene = scene;
    this.groups = new Map(); // cell key -> [walker]
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.geos = [];
    for (let i = 0; i < 6; i++) {
      const shirt = SHIRTS[i % SHIRTS.length], skin = SKIN[i % SKIN.length];
      this.geos.push({ plain: figureGeo(shirt, skin, false), crate: figureGeo(shirt, skin, true) });
    }
    this.t = 0;
  }

  add(key, paths) {
    if (this.groups.has(key)) return;
    const walkers = [];
    paths.forEach((p, k) => {
      const set = this.geos[(k * 3 + key.length) % this.geos.length];
      const m = new THREE.Mesh(set.plain, this.mat);
      m.castShadow = true;
      this.scene.add(m);
      // cumulative lengths
      const L = [0];
      for (let i = 1; i < p.pts.length; i++) {
        const a = p.pts[i - 1], b = p.pts[i];
        L.push(L[i - 1] + Math.hypot(b[0] - a[0], b[2] - a[2]));
      }
      walkers.push({ mesh: m, set, pts: p.pts, L, kind: p.kind, s: (k * 0.37) % 1 * L[L.length - 1], dir: k % 2 ? -1 : 1, wait: k * 0.8, speed: 0.9 + (k % 3) * 0.15 });
    });
    this.groups.set(key, walkers);
  }

  remove(key) {
    const w = this.groups.get(key);
    if (!w) return;
    for (const x of w) this.scene.remove(x.mesh);
    this.groups.delete(key);
  }

  clear() {
    for (const k of [...this.groups.keys()]) this.remove(k);
  }

  update(dt) {
    this.t += dt;
    for (const walkers of this.groups.values()) {
      for (const w of walkers) {
        const total = w.L[w.L.length - 1];
        if (w.wait > 0) {
          w.wait -= dt;
        } else {
          w.s += w.dir * w.speed * dt;
          if (w.s >= total || w.s <= 0) {
            w.s = Math.max(0, Math.min(total, w.s));
            w.dir = -w.dir;
            w.wait = 1.2 + Math.random() * 1.8; // pick up / put down
          }
        }
        // workers carry crates from the quay to the boat; passengers just walk
        const carrying = w.kind === 'cargo' && w.dir > 0 && w.wait <= 0;
        w.mesh.geometry = carrying ? w.set.crate : w.set.plain;
        let i = 1;
        while (i < w.L.length - 1 && w.L[i] < w.s) i++;
        const a = w.pts[i - 1], b = w.pts[i];
        const f = (w.s - w.L[i - 1]) / Math.max(1e-3, w.L[i] - w.L[i - 1]);
        // (a step below the quay is on the pontoon or a deck: both float, so ride the tide)
        const lift = (q) => (q[1] < SLAB_TOP - 0.1 ? TIDE.h : 0);
        const x = a[0] + (b[0] - a[0]) * f, z = a[2] + (b[2] - a[2]) * f;
        const y = a[1] + lift(a) + (b[1] + lift(b) - a[1] - lift(a)) * f;
        const moving = w.wait <= 0;
        w.mesh.position.set(x, y + (moving ? Math.abs(Math.sin(this.t * 7 + i)) * 0.04 : 0), z);
        const hx = (b[0] - a[0]) * w.dir, hz = (b[2] - a[2]) * w.dir;
        if (hx || hz) w.mesh.rotation.y = Math.atan2(hx, hz);
      }
    }
  }
}
