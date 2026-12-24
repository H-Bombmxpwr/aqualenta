// Checkpoint gates for speed trials: two striped buoys with poles and
// a banner across the canal (or, for an underwater trial, a frame down at the sub's depth), plus a tall light
// beam on the active gate.
import { TIDE } from '../environment/tide.js';
import * as THREE from 'three';
import { MeshBuilder, col } from '../world/meshbuilder.js';
import { SUBS } from '../boats/submarine.js';

const ORANGE = col('#ff7a2a'), WHITE = col('#f4f1ea'), BLACK = col('#1c1c1c'), POLE = col('#d8d4ca');

function gateGeometry(width, finish) {
  const b = new MeshBuilder(false);
  const hw = width / 2;
  for (const s of [-1, 1]) {
    const x = s * hw;
    for (let k = 0; k < 4; k++) b.cyl(x, 0, -0.3 + k * 0.28, -0.02 + k * 0.28, 0.5, 0.5, 10, k % 2 ? WHITE : ORANGE, { noTop: k < 3 });
    b.cyl(x, 0, 0.8, 4.4, 0.08, 0.08, 6, POLE);
  }
  // banner: orange/white blocks, or chequered for the finish
  const n = Math.max(4, Math.round(width / 0.8));
  for (let i = 0; i < n; i++) {
    const x0 = -hw + (width * i) / n, x1 = -hw + (width * (i + 1)) / n;
    for (let r = 0; r < 2; r++) {
      const y0 = 3.7 + r * 0.35, y1 = y0 + 0.35;
      const c = finish ? ((i + r) % 2 ? BLACK : WHITE) : (i + r) % 2 ? WHITE : ORANGE;
      b.quad([x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], c, [0, 0, 1]);
    }
  }
  return b.build();
}

// an underwater gate (an underwater trial): a frame round the opening a dived sub of this kind passes through,
// from under its keel to over its sail (y 0 is its waterline line, where it holds), striped posts, a bar below and
// the banner along the top
function deepGateGeometry(width, finish, sub) {
  const b = new MeshBuilder(false);
  const c = SUBS[sub] || SUBS.minisub, hw = width / 2;
  const lo = -(c.keel + 1.5), hi = c.sail + 1.5, bands = Math.max(4, Math.round((hi - lo) / 1.2));
  for (const s of [-1, 1]) {
    for (let k = 0; k < bands; k++) {
      const y0 = lo + ((hi - lo) * k) / bands, y1 = lo + ((hi - lo) * (k + 1)) / bands;
      b.cyl(s * hw, 0, y0, y1, 0.32, 0.32, 8, k % 2 ? WHITE : ORANGE);
    }
  }
  b.box(-hw, lo - 0.25, -0.15, hw, lo, 0.15, ORANGE);
  const n = Math.max(4, Math.round(width / 0.8));
  for (let i = 0; i < n; i++) {
    const x0 = -hw + (width * i) / n, x1 = -hw + (width * (i + 1)) / n;
    for (let r = 0; r < 2; r++) {
      const y0 = hi + r * 0.4, y1 = y0 + 0.4;
      const col = finish ? ((i + r) % 2 ? BLACK : WHITE) : (i + r) % 2 ? WHITE : ORANGE;
      b.quad([x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], col, [0, 0, 1]);
    }
  }
  return b.build();
}

export class GateSet {
  constructor(scene) {
    this.scene = scene;
    this.gates = [];
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 0.9, 80, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
    );
    this.beam.visible = false;
    scene.add(this.beam);
    this.t = 0;
  }

  // gates: [{x, z, dx, dz, w, finish}]
  build(gates) {
    this.clear();
    for (const g of gates) this.add(g);
  }

  add(g) {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: new THREE.Color(0, 0, 0) });
    const mesh = new THREE.Mesh(g.sub ? deepGateGeometry(g.w, g.finish, g.sub) : gateGeometry(g.w, g.finish), mat);
    mesh.position.set(g.x, 0, g.z);
    mesh.rotation.y = Math.atan2(g.dx, g.dz);
    mesh.castShadow = true;
    this.scene.add(mesh);
    this.gates.push({ ...g, mesh });
  }

  clear() {
    for (const g of this.gates) {
      this.scene.remove(g.mesh);
      g.mesh.geometry.dispose();
      g.mesh.material.dispose();
    }
    this.gates = [];
    this.beam.visible = false;
  }

  update(dt, activeIndex) {
    this.t += dt;
    this.gates.forEach((g, i) => {
      g.mesh.visible = i >= activeIndex;
      const active = i === activeIndex;
      // (under water a gate glows a little even when it isn't next, to be found in the murk)
      const glow = active ? 0.35 + 0.25 * Math.sin(this.t * 5) : i === activeIndex + 1 ? 0.08 : g.sub ? 0.12 : 0;
      g.mesh.material.emissive.setRGB(glow, glow * 0.45, glow * 0.1);
      g.mesh.position.y = TIDE.h + (g.y || 0) + (g.sub ? 0 : Math.sin(this.t * 1.6 + i) * 0.06);
    });
    const a = this.gates[activeIndex];
    this.beam.visible = !!a;
    if (a) {
      this.beam.position.set(a.x, 40, a.z);
      this.beam.material.opacity = 0.18 + 0.08 * Math.sin(this.t * 3);
    }
  }
}
