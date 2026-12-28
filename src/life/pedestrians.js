// People strolling along fondamenta and over bridges. Rendered as a handful of
// InstancedMeshes (torso, head, two legs) so dozens of walkers cost 4 draw calls.
import * as THREE from 'three';
import { toWorld } from '../world/layout.js';
import { bridgeProfile, bridgePoint } from '../world/cell/plan.js';

const MAXW = 80;
const SHIRTS = ['#2f4f7a', '#b8312f', '#e8e2d4', '#3e6b4f', '#d9a03a', '#6a4a7a', '#1f1f24', '#c9785a', '#7fa3c4', '#f0e6c8'];
const PANTS = ['#2b2b30', '#3c3a36', '#4a4f5c', '#6b5a44', '#1f2a44', '#8a7a62'];
const SKIN = ['#e9c4a3', '#d9a77f', '#b07a56', '#f0d2b8', '#8a5a3c'];

export class Pedestrians {
  constructor(scene) {
    const mat = new THREE.MeshLambertMaterial();
    const torso = new THREE.BoxGeometry(0.42, 0.62, 0.24).translate(0, 0.31, 0);
    const head = new THREE.SphereGeometry(0.12, 7, 5).translate(0, 0.12, 0);
    const leg = new THREE.BoxGeometry(0.15, 0.84, 0.16).translate(0, -0.42, 0);
    this.torso = new THREE.InstancedMesh(torso, mat, MAXW);
    this.head = new THREE.InstancedMesh(head, mat, MAXW);
    this.legL = new THREE.InstancedMesh(leg, mat, MAXW);
    this.legR = new THREE.InstancedMesh(leg, mat, MAXW);
    for (const m of [this.torso, this.head, this.legL, this.legR]) {
      m.castShadow = true;
      m.count = 0;
      m.frustumCulled = false;
      scene.add(m);
    }
    const c = new THREE.Color();
    for (let i = 0; i < MAXW; i++) {
      this.torso.setColorAt(i, c.set(SHIRTS[i % SHIRTS.length]));
      this.head.setColorAt(i, c.set(SKIN[(i * 7) % SKIN.length]));
      const p = c.set(PANTS[(i * 3) % PANTS.length]);
      this.legL.setColorAt(i, p);
      this.legR.setColorAt(i, p);
    }
    this.walkers = [];
    this.max = 30;
    this.dummy = new THREE.Object3D();
    this.m = new THREE.Matrix4();
    this.base = new THREE.Matrix4();
    this.timer = 0;
  }

  setMax(n) {
    this.max = Math.min(MAXW, n);
  }

  clear() {
    this.walkers = [];
  }

  _assign(w, paths) {
    w.path = paths[Math.floor(Math.random() * paths.length)];
    w.t = Math.random();
    w.dir = Math.random() < 0.5 ? 1 : -1;
    w.speed = 0.9 + Math.random() * 0.6;
    w.lat = (Math.random() - 0.5);
    w.pause = 0;
    w.phase = Math.random() * 10;
  }

  _pos(w) {
    const p = w.path;
    if (p.type === 'line') {
      const gx = p.a[0] + (p.b[0] - p.a[0]) * w.t, gz = p.a[1] + (p.b[1] - p.a[1]) * w.t;
      const len = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]);
      const lx = -(p.b[1] - p.a[1]) / len, lz = (p.b[0] - p.a[0]) / len;
      const [x, z] = toWorld(gx + lx * w.lat * 0.8, gz + lz * w.lat * 0.8);
      return { x, z, y: p.y, len };
    }
    if (p.type === 'poly') {
      // a path that climbs and falls (the grand bridge's deck): points [gx, gz, y]
      if (!p.len) { p.cum = [0]; for (let i = 1; i < p.pts.length; i++) p.cum.push(p.cum[i - 1] + Math.hypot(p.pts[i][0] - p.pts[i - 1][0], p.pts[i][1] - p.pts[i - 1][1])); p.len = p.cum[p.cum.length - 1]; }
      const s = w.t * p.len;
      let i = 1;
      while (i < p.pts.length - 1 && p.cum[i] < s) i++;
      const A = p.pts[i - 1], B = p.pts[i], seg = Math.max(1e-6, p.cum[i] - p.cum[i - 1]), q = Math.min(1, Math.max(0, (s - p.cum[i - 1]) / seg));
      const lx = -(B[1] - A[1]) / seg, lz = (B[0] - A[0]) / seg, off = w.lat * 2 * (p.w || 1);
      const [x, z] = toWorld(A[0] + (B[0] - A[0]) * q + lx * off, A[1] + (B[1] - A[1]) * q + lz * off);
      return { x, z, y: A[2] + (B[2] - A[2]) * q, len: p.len };
    }
    const b = p.bridge;
    const a = -b.hs + 0.6 + (2 * b.hs - 1.2) * w.t;
    const g = bridgePoint(b, a, w.lat * (b.bw - 1.0));
    const [x, z] = toWorld(g[0], g[1]);
    return { x, z, y: bridgeProfile(b, a).top, len: 2 * b.hs };
  }

  update(dt, world, player) {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 1;
      const paths = [];
      world.near(player.x, player.z, 2, (d) => paths.push(...d.walkPaths));
      const live = new Set(paths);
      this.walkers = this.walkers.filter((w) => live.has(w.path));
      if (paths.length) {
        while (this.walkers.length < this.max) {
          const w = {};
          this._assign(w, paths);
          this.walkers.push(w);
        }
      }
      if (this.walkers.length > this.max) this.walkers.length = this.max;
    }

    let n = 0;
    const L = this.listen; // a gondolier singing nearby: people stop and turn to listen
    for (const w of this.walkers) {
      const before = this._pos(w);
      const hear = L && Math.hypot(before.x - L.x, before.z - L.z) < 40;
      if (hear) w.pause = Math.max(w.pause, 1.5);
      if (w.pause > 0) w.pause -= dt;
      else {
        w.t += (w.dir * w.speed * dt) / Math.max(1, before.len);
        w.phase += dt * w.speed * 5;
      }
      if (w.t > 1 || w.t < 0) {
        w.t = Math.max(0, Math.min(1, w.t));
        w.dir *= -1;
        if (Math.random() < 0.5) w.pause = 1 + Math.random() * 4;
      }
      const p = this._pos(w);
      const ahead = { t: w.t };
      w.t += 0.01 * w.dir;
      const q = this._pos(w);
      w.t = ahead.t;
      const yaw = hear ? Math.atan2(L.x - p.x, L.z - p.z) : Math.atan2(q.x - p.x, q.z - p.z);
      const walking = w.pause <= 0;
      const swing = walking ? Math.sin(w.phase) * 0.45 : 0;
      const bob = walking ? Math.abs(Math.cos(w.phase)) * 0.04 : 0;

      const d = this.dummy;
      d.position.set(p.x, p.y + 0.84 + bob, p.z);
      d.rotation.set(0, yaw, 0);
      d.scale.setScalar(1);
      d.updateMatrix();
      this.base.copy(d.matrix);
      this.torso.setMatrixAt(n, this.base);
      this.m.makeTranslation(0, 0.66, 0);
      this.head.setMatrixAt(n, this.m.premultiply(this.base));
      this.m.makeRotationX(swing).setPosition(-0.1, 0.02, 0);
      this.legL.setMatrixAt(n, this.m.premultiply(this.base));
      this.m.makeRotationX(-swing).setPosition(0.1, 0.02, 0);
      this.legR.setMatrixAt(n, this.m.premultiply(this.base));
      n++;
    }
    for (const m of [this.torso, this.head, this.legL, this.legR]) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}
