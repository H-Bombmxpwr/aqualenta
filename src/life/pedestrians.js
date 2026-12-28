// People strolling along fondamenta and over bridges. One InstancedMesh for all of them, so dozens of walkers are one
// draw call: a person is one shape, whose arms and legs swing and whose clothes take their colours in the shader.
import * as THREE from 'three';
import { toWorld } from '../world/layout.js';
import { bridgeProfile, bridgePoint } from '../world/cell/plan.js';
import { MeshBuilder } from '../world/meshbuilder.js';

const MAXW = 80;
const SHIRTS = ['#2f4f7a', '#b8312f', '#e8e2d4', '#3e6b4f', '#d9a03a', '#6a4a7a', '#33333c', '#c9785a', '#7fa3c4', '#f0e6c8'];
const PANTS = ['#2b2b30', '#3c3a36', '#4a4f5c', '#6b5a44', '#1f2a44', '#8a7a62'];
const SKIN = ['#e9c4a3', '#d9a77f', '#b07a56', '#f0d2b8', '#8a5a3c'];
const HAIR = ['#2a201a', '#4a2f1c', '#7a5230', '#1d1a1c', '#a8874e', '#8d8780'];
const ARM = 0.52, LEG = 0; // m above the hips: the shoulders and hips the limbs swing about

/** a person, hips at the origin, facing +z: `aPart` says whose colour each bit takes (0 shirt, 1 skin, 2 hair, 3 legs,
 *  4 a skirt, 5 a sun hat: only some wear those), `aLimb` how it swings: which way, and the height it turns about */
function personGeo() {
  const b = new MeshBuilder(false), part = [], limb = [], W = [1, 1, 1];
  const add = (p, way, pivot, fn) => { fn(); while (part.length < b.pos.length / 3) { part.push(p); limb.push(way, pivot); } };
  add(0, 0, 0, () => { b.cyl(0, 0, -0.02, 0.34, 0.17, 0.2, 8, W); b.cyl(0, 0, 0.34, 0.52, 0.2, 0.2, 8, W, { noTop: true }); b.cyl(0, 0, 0.52, 0.6, 0.2, 0.09, 8, W); });
  add(1, 0, 0, () => { b.cyl(0, 0, 0.56, 0.64, 0.055, 0.055, 6, W, { noTop: true }); b.box(-0.095, 0.63, -0.1, 0.095, 0.87, 0.11, W, { bottom: true }); });
  add(2, 0, 0, () => { b.box(-0.11, 0.79, -0.125, 0.11, 0.905, 0.075, W, { bottom: true }); b.box(-0.105, 0.66, -0.13, 0.105, 0.8, -0.05, W); });
  for (const s of [-1, 1]) {
    add(0, -s * 0.8, ARM, () => b.box(s * 0.215 - 0.045, 0.12, -0.055, s * 0.215 + 0.045, ARM + 0.03, 0.055, W, { bottom: true }));
    add(1, -s * 0.8, ARM, () => b.box(s * 0.215 - 0.036, 0.0, -0.042, s * 0.215 + 0.036, 0.12, 0.042, W, { bottom: true }));
    add(3, s, LEG, () => { b.box(s * 0.095 - 0.078, -0.8, -0.085, s * 0.095 + 0.078, 0.02, 0.085, W); b.box(s * 0.095 - 0.07, -0.84, -0.085, s * 0.095 + 0.07, -0.76, 0.17, W); });
  }
  add(4, 0, 0, () => b.cyl(0, 0, -0.46, 0.06, 0.34, 0.18, 9, W, { noTop: true }));
  add(5, 0, 0, () => { b.cyl(0, 0, 0.87, 0.89, 0.24, 0.24, 9, W); b.cyl(0, 0, 0.89, 0.98, 0.13, 0.115, 8, W); });
  const g = b.build();
  g.scale(1, 1, 0.82); // (deeper than wide, no one is round)
  g.computeVertexNormals();
  g.deleteAttribute('color'); g.deleteAttribute('uv');
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  g.setAttribute('aLimb', new THREE.Float32BufferAttribute(limb, 2));
  return g;
}

// each limb swung about its joint (iStep: how far now), and a hat or a skirt shrunk to nothing on those without (iWears)
const SWING = `
  float th = iStep * aLimb.x, cs = cos(th), sn = sin(th), dy = transformed.y - aLimb.y;
  transformed = vec3(transformed.x, aLimb.y + dy * cs - transformed.z * sn, dy * sn + transformed.z * cs);
  if ((aPart == 4.0 && iWears.x < 0.5) || (aPart == 5.0 && iWears.y < 0.5)) transformed = vec3(0.0, 0.3, 0.0);`;
const swung = (sh, more = '', end = '') => {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', `#include <common>\nattribute float aPart, iStep;\nattribute vec2 aLimb, iWears;\n${more}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>${SWING}\n${end}`);
};

export class Pedestrians {
  constructor(scene) {
    const mat = new THREE.MeshLambertMaterial();
    mat.onBeforeCompile = (sh) => {
      swung(sh, 'attribute vec3 iShirt, iSkin, iHair, iLegs;\nvarying vec3 vCloth;',
        'vCloth = aPart == 0.0 || aPart == 4.0 ? iShirt : aPart == 1.0 ? iSkin : aPart == 2.0 ? iHair : aPart == 3.0 ? iLegs : vec3(0.78, 0.62, 0.32);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCloth;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb *= vCloth;');
    };
    const shadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    shadow.onBeforeCompile = (sh) => swung(sh);
    const g = personGeo(), c = new THREE.Color(), pick = (list, k) => (i) => c.set(list[(i * k) % list.length]).toArray();
    const each = (name, size, of) => g.setAttribute(name, new THREE.InstancedBufferAttribute(Float32Array.from({ length: MAXW * size }, (_, k) => [].concat(of(Math.floor(k / size)))[k % size]), size));
    each('iShirt', 3, pick(SHIRTS, 1)); each('iSkin', 3, pick(SKIN, 7)); each('iHair', 3, pick(HAIR, 5)); each('iLegs', 3, pick(PANTS, 3));
    each('iWears', 2, (i) => [i % 3 === 1 ? 1 : 0, i % 7 === 2 ? 1 : 0]);
    each('iStep', 1, () => 0);
    this.step = g.attributes.iStep;
    this.mesh = new THREE.InstancedMesh(g, mat, MAXW);
    this.mesh.customDepthMaterial = shadow;
    this.mesh.castShadow = true;
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.walkers = [];
    this.max = 30;
    this.dummy = new THREE.Object3D();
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
      d.position.set(p.x, p.y + 0.84 * (0.92 + ((n * 5) % 9) * 0.015) + bob, p.z);
      d.rotation.set(0, yaw, 0);
      d.scale.setScalar(0.92 + ((n * 5) % 9) * 0.015); // (taller and shorter)
      d.updateMatrix();
      this.mesh.setMatrixAt(n, d.matrix);
      this.step.setX(n, swing);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = this.step.needsUpdate = true;
  }
}
