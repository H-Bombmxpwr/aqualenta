// Boats tied up along the quays, at gondola stations and at loading docks.
// They are real bodies: hit one and it is shoved by the momentum of the hit
// (see physics/collide.js), swings on its mooring lines and settles back into
// its berth. Drawn as one InstancedMesh per kind, plus water masks.
//
// A moored boat sleeps (no simulation, no matrix updates) until something
// touches it, and goes back to sleep once it has settled.
import * as THREE from 'three';
import { MeshBuilder } from '../world/meshbuilder.js';
import { modelGondola, maskGeometry, MASK_MAT } from './models.js';
import { modelSkiff, modelTopo, modelVaporetto, modelBragozzo } from './workboats.js';
import { toWorld, sdfWorld } from '../world/layout.js';
import { hullMass, yawInertia } from '../physics/mass.js';
import { collideWalls, wallSamples, capsuleGap } from '../physics/collide.js';

// L, beam (m), build: tied up empty, so no crew aboard
export const MOORED_KINDS = {
  gondola: { L: 10.8, beam: 1.44, build: 0.5, model: (b) => modelGondola(b, { covered: true }) },
  skiff: { L: 5, beam: 1.5, build: 0.6, model: modelSkiff },
  topo: { L: 8, beam: 2.1, build: 1.25, model: modelTopo },
  vaporetto: { L: 22, beam: 4.1, build: 1.6, model: modelVaporetto },
  bragozzo: { L: 11, beam: 3.1, build: 1.1, model: (b) => modelBragozzo(b, 0) },
  bragozzo2: { L: 11, beam: 3.1, build: 1.1, model: (b) => modelBragozzo(b, 1) },
  bragozzo3: { L: 11, beam: 3.1, build: 1.1, model: (b) => modelBragozzo(b, 2) },
};

const LINE_PERIOD = 4; // s: how fast a boat swings back on its lines
const LINE_SLACK = 1.4; // m it can drift before the lines come tight
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
const _up = new THREE.Vector3(0, 1, 0), _zero = new THREE.Matrix4().makeScale(0, 0, 0);
const _rq = new THREE.Quaternion(), _zAxis = new THREE.Vector3(0, 0, 1);
const ROLL_W = 2 * Math.PI * 0.55, ROLL_Z = 0.12; // a hull rocks for a good while after a wave

class Pool {
  constructor(scene, geo, mask, material, cap) {
    this.scene = scene; this.geo = geo; this.maskGeo = mask; this.material = material;
    this.free = [];
    this.count = 0;
    this._make(cap);
  }
  _make(cap) {
    const old = this.mesh, oldMask = this.mask;
    this.cap = cap;
    this.mesh = new THREE.InstancedMesh(this.geo, this.material, cap);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = this.count;
    this.mask = this.maskGeo ? new THREE.InstancedMesh(this.maskGeo, MASK_MAT, cap) : null;
    if (this.mask) { this.mask.renderOrder = 1; this.mask.frustumCulled = false; this.mask.count = this.count; }
    if (old) {
      for (let i = 0; i < this.count; i++) {
        old.getMatrixAt(i, _m);
        this.mesh.setMatrixAt(i, _m);
        if (this.mask) this.mask.setMatrixAt(i, _m);
      }
      this.scene.remove(old, ...(oldMask ? [oldMask] : []));
      old.dispose();
      if (oldMask) oldMask.dispose();
    }
    this.scene.add(this.mesh);
    if (this.mask) this.scene.add(this.mask);
  }
  alloc() {
    if (this.free.length) return this.free.pop();
    if (this.count >= this.cap) this._make(this.cap * 2);
    const i = this.count++;
    this.mesh.count = this.count;
    if (this.mask) this.mask.count = this.count;
    return i;
  }
  release(i) {
    this.set(i, _zero);
    this.free.push(i);
  }
  set(i, m) {
    this.mesh.setMatrixAt(i, m);
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mask) { this.mask.setMatrixAt(i, m); this.mask.instanceMatrix.needsUpdate = true; }
  }
  clear() {
    this.free = [];
    this.count = 0;
    this.mesh.count = 0;
    if (this.mask) this.mask.count = 0;
  }
}

export class MooredFleet {
  /** scene / material may be null (headless: physics only) */
  constructor(scene, material) {
    this.pools = {};
    this.awake = new Set();
    if (scene) {
      for (const [k, kind] of Object.entries(MOORED_KINDS)) {
        const b = new MeshBuilder(false);
        kind.model(b);
        this.pools[k] = new Pool(scene, b.build(), maskGeometry(b), material, k === 'gondola' || k === 'skiff' ? 512 : 64);
      }
    }
  }

  /** world-space bodies for one cell's moored boats (cell data.moored is in grid space) */
  addCell(moored) {
    // never moored over a lion's boat or raft (see Lions.clearZones)
    const Z = this.keepClear || [];
    if (Z.length) moored = moored.filter((mb) => {
      const [x, z] = toWorld(mb.g[0], mb.g[1]), L = (MOORED_KINDS[mb.type] || MOORED_KINDS.skiff).L;
      return !Z.some((q) => Math.hypot(x - q.x, z - q.z) < q.r + L / 2);
    });
    const bodies = moored.map((mb) => {
      const kind = MOORED_KINDS[mb.type] || MOORED_KINDS.skiff;
      const [x, z] = toWorld(mb.g[0], mb.g[1]);
      const [x2, z2] = toWorld(mb.g[0] + mb.dir[0], mb.g[1] + mb.dir[1]);
      const heading = Math.atan2(x2 - x, z2 - z);
      const mass = hullMass(kind.L, kind.beam, kind.build, false);
      const b = {
        moored: true, type: mb.type,
        x, z, heading, rx: x, rz: z, rh: heading,
        vx: 0, vz: 0, yawRate: 0, roll: 0, rollVel: 0, heave: 0, heaveVel: 0,
        mass, inertia: yawInertia(mass, kind.L, kind.beam),
        radius: kind.beam / 2, segHalf: Math.max(0, kind.L / 2 - kind.beam / 2), L: kind.L, e: 0.3,
        slot: -1, ignore: null, floor: null,
        onImpact: () => this.wake(b),
      };
      // drawn touching the quay at rest: it may sit that far into the wall, no further
      const n = wallSamples(b), fx = Math.sin(heading), fz = Math.cos(heading);
      b.floor = [];
      for (let k = 0; k < n; k++) {
        const u = (k / (n - 1) - 0.5) * 2 * b.segHalf;
        b.floor.push(Math.min(0, sdfWorld(x + fx * u, z + fz * u) - b.radius - 0.05));
      }
      const pool = this.pools[mb.type] || this.pools.skiff;
      if (pool) { b.slot = pool.alloc(); this._draw(b); }
      return b;
    });
    for (const b of bodies) b.cell = bodies;
    // neighbours drawn overlapping at rest never collide with each other
    for (let i = 0; i < bodies.length; i++)
      for (let j = i + 1; j < bodies.length; j++)
        if (capsuleGap(bodies[i], bodies[j]) < 0.05) {
          (bodies[i].ignore ||= new Set()).add(bodies[j]);
          (bodies[j].ignore ||= new Set()).add(bodies[i]);
        }
    return bodies;
  }

  /** set the spots to keep clear, and take away any boat already moored in one */
  setKeepClear(zones, cells) {
    this.keepClear = zones;
    for (const bodies of cells) {
      if (!bodies) continue;
      for (let i = bodies.length - 1; i >= 0; i--) {
        const b = bodies[i];
        if (!zones.some((q) => Math.hypot(b.x - q.x, b.z - q.z) < q.r + b.L / 2)) continue;
        this.awake.delete(b);
        const pool = this.pools[b.type] || this.pools.skiff;
        if (pool && b.slot >= 0) pool.release(b.slot);
        b.slot = -1;
        bodies.splice(i, 1);
      }
    }
  }

  removeCell(bodies) {
    for (const b of bodies || []) {
      this.awake.delete(b);
      const pool = this.pools[b.type] || this.pools.skiff;
      if (pool && b.slot >= 0) pool.release(b.slot);
      b.slot = -1;
    }
  }

  clear() {
    this.awake.clear();
    for (const p of Object.values(this.pools)) p.clear();
  }

  wake(b) {
    this.awake.add(b);
  }

  /** a wave reaches it (a passing wake, a storm): amp in rad of roll, plus a lift */
  rock(b, amp) {
    if (b.slot < 0) return;
    const k = 6 / Math.max(5, b.L); // the big ones barely notice
    b.rollVel += amp * k * 2.2;
    b.heaveVel += Math.abs(amp) * k * 0.9;
    this.awake.add(b);
  }

  /** float every moored boat at water level h (the tide) */
  setTide(h) {
    for (const p of Object.values(this.pools)) {
      p.mesh.position.y = h;
      if (p.mask) p.mask.position.y = h;
    }
  }

  _draw(b) {
    const pool = this.pools[b.type] || this.pools.skiff;
    if (!pool || b.slot < 0) return;
    _p.set(b.x, b.heave || 0, b.z);
    _q.setFromAxisAngle(_up, b.heading);
    // a little list when it is swinging on its lines, and rolling in a passing wave
    const roll = Math.max(-0.15, Math.min(0.15, (b.yawRate || 0) * 0.3)) + (b.roll || 0);
    if (roll) _q.multiply(_rq.setFromAxisAngle(_zAxis, roll));
    _m.compose(_p, _q, _s);
    pool.set(b.slot, _m);
  }

  /** knock-on hits: awake boats against their neighbours in the same cell */
  collideAwake(pair) {
    for (const b of [...this.awake])
      for (const o of b.cell || []) if (o !== b && !(b.ignore && b.ignore.has(o))) pair(b, o);
  }

  /** mooring lines, water drag, the quay; then sleep once settled */
  step(dt) {
    const w = (2 * Math.PI) / LINE_PERIOD;
    for (const b of this.awake) {
      let dx = b.x - b.rx, dz = b.z - b.rz;
      const off = Math.hypot(dx, dz);
      // lines are slack near the berth and bar-taut beyond it
      const k = w * w * (off > LINE_SLACK ? 1 + ((off - LINE_SLACK) / LINE_SLACK) * 6 : 1);
      b.vx += (-k * dx - 2 * 0.5 * w * b.vx) * dt;
      b.vz += (-k * dz - 2 * 0.5 * w * b.vz) * dt;
      // water resists a hull moving sideways far more than endwise
      const fx = Math.sin(b.heading), fz = Math.cos(b.heading);
      const vf = b.vx * fx + b.vz * fz, vl = b.vx * fz - b.vz * fx;
      const vl2 = vl * (1 - Math.min(1, 1.6 * dt)), vf2 = vf * (1 - Math.min(1, 0.3 * dt));
      b.vx = fx * vf2 + fz * vl2;
      b.vz = fz * vf2 - fx * vl2;
      const dh = Math.atan2(Math.sin(b.heading - b.rh), Math.cos(b.heading - b.rh));
      b.yawRate += (-w * w * 1.5 * dh - 2 * 0.6 * w * b.yawRate) * dt;
      b.x += b.vx * dt; b.z += b.vz * dt; b.heading += b.yawRate * dt;
      collideWalls(b, b.floor);
      // rocking and bobbing in the waves, dying away
      b.rollVel += (-ROLL_W * ROLL_W * b.roll - 2 * ROLL_Z * ROLL_W * b.rollVel) * dt;
      b.roll = Math.max(-0.3, Math.min(0.3, b.roll + b.rollVel * dt));
      b.heaveVel += (-ROLL_W * ROLL_W * 1.6 * b.heave - 2 * 0.25 * ROLL_W * b.heaveVel) * dt;
      b.heave += b.heaveVel * dt;
      dx = b.x - b.rx; dz = b.z - b.rz;
      const still = Math.abs(b.roll) < 0.003 && Math.abs(b.rollVel) < 0.01 && Math.abs(b.heave) < 0.004 && Math.abs(b.heaveVel) < 0.01;
      if (still && dx * dx + dz * dz < 0.0004 && b.vx * b.vx + b.vz * b.vz < 0.0004 && Math.abs(dh) < 0.003 && Math.abs(b.yawRate) < 0.01) {
        b.x = b.rx; b.z = b.rz; b.heading = b.rh; b.vx = b.vz = b.yawRate = 0;
        b.roll = b.rollVel = b.heave = b.heaveVel = 0;
        this.awake.delete(b);
      }
      this._draw(b);
    }
  }
}
