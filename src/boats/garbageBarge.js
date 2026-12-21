// The garbage barge: a rust-and-green lagoon scow with an open hold and a big
// crane amidships. Pull up beside floating junk (missions/salvage.js), slow
// right down and press E: the crane slews round, lowers its grab, closes on
// the piece, hauls it up and swings it into the hold. Each one pays by weight.
// Reached from the barge: B for the barge, then G.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { hull } from './models.js';
import { debrisPay } from '../missions/salvage.js';

const L = 100, BEAM = 15; // m, half beam: as big as the lake barge
const DECK = 3;
const PED = [0, DECK, 14]; // crane pedestal (model space)
const PIVOT = 5; // boom pivot height above the deck
const BOOM = 36; // m
const HOLD = [0, DECK - 0.8, -18]; // where junk lands (model space)
const HOLD_Z = [-37, 1]; // the hold's ends
const REACH = 33; // how far out (m, level) it can pick things up

export function modelGarbageBarge(b) {
  const green = col('#3c5a44'), rust = col('#8a4a2a'), dark = col('#26292b'), yellow = col('#d8b04a'), white = col('#e8e2d2');
  const sec = hull(b, {
    L, stations: 14,
    w: (t) => (t < 0.85 ? BEAM : BEAM * Math.sqrt(Math.max(0, 1 - ((t - 0.85) / 0.15) ** 2)) + 0.3),
    h: (t) => DECK + 0.25 * Math.max(0, (t - 0.85) / 0.15) ** 2,
    k: (t) => -1.4 + 1.2 * Math.max(0, (t - 0.88) / 0.12) ** 2,
    stripeH: 0.35,
    inner: false,
    colors: { bottom: col('#4a2e24'), side: green, stripe: rust, rim: dark, inner: green, floor: green, transom: green },
  });
  // flat deck fore and aft, the open hold between
  const [h0, h1] = HOLD_Z;
  b.box(-BEAM + 0.1, DECK - 0.2, h1, BEAM - 0.1, DECK, sec(0.97).z - 1, shade(green, 0.8), { top: col('#5d5a52') });
  b.box(-BEAM + 0.1, DECK - 0.2, -L / 2 + 0.3, BEAM - 0.1, DECK, h0, shade(green, 0.8), { top: col('#5d5a52') });
  // the hold: steel walls, a rusty floor, a heap of rubbish already in it
  b.box(-BEAM + 0.1, -0.2, h0, BEAM - 0.1, 0.2, h1, rust);
  for (const sg of [-1, 1]) b.box(sg * (BEAM - 0.6) - 0.25, 0.2, h0, sg * (BEAM - 0.6) + 0.25, DECK + 1.4, h1, dark);
  for (const z of [h0, h1]) b.box(-BEAM + 0.3, 0.2, z - 0.25, BEAM - 0.3, DECK + 1.4, z + 0.25, dark);
  // its frames: ribs across the hold's walls
  for (let z = h0 + 4; z < h1 - 1; z += 4) for (const sg of [-1, 1]) b.box(sg * (BEAM - 1.1) - 0.15, 0.2, z - 0.15, sg * (BEAM - 1.1) + 0.15, DECK + 1.4, z + 0.15, shade(dark, 1.3));
  const junk = [col('#6b5a44'), col('#3f4a3a'), col('#7d6f5c'), col('#4a3a2e'), col('#5e6b6b')];
  for (let i = 0; i < 70; i++) {
    const x = ((i * 37) % 23) - 11, z = h0 + 2 + ((i * 53) % 34), s = 0.8 + ((i * 7) % 5) * 0.35;
    b.box(x - s, 0.2, z - s * 0.8, x + s, 0.2 + s * (0.8 + ((i * 3) % 4) * 0.25), z + s * 0.8, junk[i % junk.length]);
  }
  // wheelhouse aft (two storeys), with a mast and a yellow funnel
  const wz0 = -L / 2 + 3, wz1 = h0 - 3;
  b.box(-5.5, DECK, wz0, 5.5, DECK + 3.2, wz1, white);
  b.box(-4.5, DECK + 3.2, wz0 + 0.5, 4.5, DECK + 6.2, wz1, white);
  b.box(-4.51, DECK + 4.9, wz1 - 0.3, 4.51, DECK + 5.9, wz1 + 0.01, col('#2a343c'));
  b.box(-4.8, DECK + 6.2, wz0 + 0.2, 4.8, DECK + 6.45, wz1 + 0.3, dark);
  b.cyl(3.4, wz0 + 1.5, DECK + 3.2, DECK + 9, 0.8, 0.8, 10, yellow);
  b.cyl(3.4, wz0 + 1.5, DECK + 9, DECK + 9.6, 0.85, 0.85, 10, dark);
  b.rod([0, DECK + 6.45, (wz0 + wz1) / 2], [0, DECK + 12, (wz0 + wz1) / 2], 0.1, white);
  // the crane pedestal (the turret and boom are their own parts, they move)
  b.cyl(PED[0], PED[2], DECK, DECK + 1.6, 2.2, 1.9, 14, yellow);
  // fenders: old tyres along both sides
  for (let z = -L / 2 + 4; z <= L / 2 - 8; z += 6) for (const sg of [-1, 1]) b.cyl(sg * (BEAM + 0.05), z, DECK - 1.4, DECK - 0.5, 0.55, 0.55, 8, dark);
  const ez = (wz0 + wz1) / 2;
  return {
    sternZ: -L / 2, gunwale: DECK, noOutboard: true, standing: true,
    plate: [0, DECK - 0.9, -L / 2 - 0.03, 9], flag: [BEAM - 1.5, DECK, -L / 2 + 1.5],
    driver: [0, DECK + 3.2, ez], passenger: [2, DECK, h0 + 2], eye: [0, DECK + 5.6, wz1 + 0.5], deckY: DECK, // (just in front of the bridge windows)
  };
}

function crane() {
  const yellow = col('#d8b04a'), dark = col('#26292b'), steel = col('#8a8f92');
  const tb = new MeshBuilder(false);
  // the turret: a cab with the boom's hinge
  tb.box(-1.9, 1.6, -2.2, 1.9, 4.2, 1.6, yellow);
  tb.box(-1.91, 3.0, 0.4, 1.91, 4.0, 1.61, col('#2a343c'));
  tb.box(-0.8, 4.2, -0.6, 0.8, PIVOT, 0.9, dark);
  const bb = new MeshBuilder(false);
  // the boom: a lattice of two chords and cross braces, out along +z
  for (const sg of [-1, 1]) {
    bb.box(sg * 0.45 - 0.1, -0.1, 0, sg * 0.45 + 0.1, 0.1, BOOM, yellow);
    bb.box(sg * 0.3 - 0.08, 0.55, 0, sg * 0.3 + 0.08, 0.7, BOOM - 0.6, yellow);
  }
  for (let z = 1; z < BOOM - 0.5; z += 1.6) bb.rod([-0.45, 0, z], [0.3, 0.62, z + 0.8], 0.04, steel);
  for (let z = 1; z < BOOM - 0.5; z += 1.6) bb.rod([0.45, 0, z], [-0.3, 0.62, z + 0.8], 0.04, steel);
  bb.box(-0.3, -0.25, BOOM - 0.4, 0.3, 0.3, BOOM + 0.3, dark); // sheave at the tip
  const gb = new MeshBuilder(false);
  // the grab: a block and four jaws
  gb.box(-0.5, 0, -0.5, 0.5, 0.7, 0.5, yellow);
  for (const [x, z] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) gb.rod([x * 0.4, 0.05, z * 0.4], [x * 0.9, -1.0, z * 0.9], 0.09, dark);
  return { turret: tb.build(), boom: bb.build(), grab: gb.build() };
}

/** the garbage barge's crane (see abilities.js) */
export class Garbage {
  constructor(g, p, prev = null) {
    this.g = g;
    this.prevLoad = prev ? prev.load : null;
    g.salvage.enable(true);
    const geo = crane();
    const mat = g.boatMat;
    this.turret = new THREE.Group();
    this.turret.position.set(...PED);
    const t = new THREE.Mesh(geo.turret, mat);
    t.castShadow = true;
    this.turret.add(t);
    this.boomPivot = new THREE.Group();
    this.boomPivot.position.y = PIVOT;
    const bm = new THREE.Mesh(geo.boom, mat);
    bm.castShadow = true;
    this.boomPivot.add(bm);
    this.turret.add(this.boomPivot);
    this.grab = new THREE.Mesh(geo.grab, mat);
    this.grab.castShadow = true;
    this.cable = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1, 0.06), new THREE.MeshBasicMaterial({ color: 0x1c1c1c }));
    p.tilt.add(this.turret, this.grab, this.cable);
    // at rest: boom aft over the hold
    this.yaw = Math.PI; this.r = 15; this.drop = 3;
    this.state = 'idle';
    this.item = null;
    this.load = this.prevLoad || { n: 0, kg: 0 };
    this.v = new THREE.Vector3();
    this._pose(p);
  }

  /** the boom's tip in model space, for slew yaw and level reach r */
  _tip() {
    const r = Math.max(4, Math.min(BOOM - 0.5, this.r));
    const e = Math.acos(r / BOOM);
    return { x: PED[0] + Math.sin(this.yaw) * r, y: PED[1] + PIVOT + Math.sin(e) * BOOM, z: PED[2] + Math.cos(this.yaw) * r, e };
  }

  _pose(p) {
    const tip = this._tip();
    this.turret.rotation.y = this.yaw;
    this.boomPivot.rotation.x = -tip.e;
    const gy = tip.y - this.drop;
    this.grab.position.set(tip.x, gy, tip.z);
    this.cable.position.set(tip.x, (tip.y + gy + 0.7) / 2, tip.z);
    this.cable.scale.y = Math.max(0.1, tip.y - gy - 0.7);
    if (this.item) {
      this.v.set(tip.x, gy - 0.8, tip.z);
      p.tilt.localToWorld(this.v);
      this.item.mesh.position.copy(this.v);
    }
  }

  /** model-space bearing and level distance from the pedestal to a world point */
  _local(p, x, z) {
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading), rx = fz, rz = -fx;
    const px = p.x + fx * PED[2], pz = p.z + fz * PED[2];
    const dx = x - px, dz = z - pz;
    const lx = dx * rx + dz * rz, lz = dx * fx + dz * fz;
    return { yaw: Math.atan2(lx, lz), r: Math.hypot(lx, lz) };
  }

  trigger(p) {
    const g = this.g;
    if (this.state !== 'idle') return;
    if (p.speed > 2.2) return g.ui.toast('Slow right down to work the crane', 1800);
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    const it = g.salvage.nearest(p.x + fx * PED[2], p.z + fz * PED[2], REACH);
    if (!it) return g.ui.toast(`Nothing in reach: stop within ${REACH} m of some junk (on the minimap)`, 2400);
    g.salvage.take(it);
    this.target = it;
    this.state = 'slew';
    g.audio.beep(520, 0.08);
  }

  update(dt, p) {
    const g = this.g;
    const ease = (cur, want, rate) => cur + Math.max(-rate * dt, Math.min(rate * dt, want - cur));
    const wrapTo = (a, ref) => ref + Math.atan2(Math.sin(a - ref), Math.cos(a - ref));
    const it = this.target;
    // where the target sits now (it drifts on, and the barge moves)
    const water = (x, z) => { const q = this._local(p, x, z); return q; };
    const surfaceY = -(p.lift || 0) - (p.heave || 0); // the water, in model space (the boat sits at the tide)
    // drove off (or teleported) before the grab: let it go and fold the crane back
    if ((this.state === 'slew' || this.state === 'lower') && water(it.x, it.z).r > REACH + 8) {
      this.g.salvage.items.push(it);
      this.target = null;
      this.state = 'park';
    }
    switch (this.state) {
      case 'park': {
        const want = wrapTo(Math.PI, this.yaw);
        this.yaw = ease(this.yaw, want, 0.6);
        this.r = ease(this.r, 15, 6);
        this.drop = ease(this.drop, 3, 5);
        if (Math.abs(want - this.yaw) < 0.01) this.state = 'idle';
        break;
      }
      case 'slew': {
        const q = water(it.x, it.z);
        const want = wrapTo(q.yaw, this.yaw);
        this.yaw = ease(this.yaw, want, 0.6);
        this.r = ease(this.r, q.r, 6);
        this.drop = ease(this.drop, 3, 4);
        if (Math.abs(want - this.yaw) < 0.01 && Math.abs(q.r - this.r) < 0.1) this.state = 'lower';
        break;
      }
      case 'lower': {
        const q = water(it.x, it.z);
        this.yaw = wrapTo(q.yaw, this.yaw);
        this.r = Math.min(BOOM - 0.5, q.r);
        const want = this._tip().y - (surfaceY + 1.2);
        this.drop = ease(this.drop, want, 7);
        if (Math.abs(this.drop - want) < 0.05) { this.state = 'grab'; this.hold = 0.5; g.spray.burst(it.x, it.z, 0, 0, 1.2); g.audio.bump(1.2); }
        break;
      }
      case 'grab':
        this.hold -= dt;
        if (this.hold <= 0) { this.item = it; this.state = 'lift'; }
        break;
      case 'lift':
        this.drop = ease(this.drop, 3, 5);
        if (this.drop <= 3.01) this.state = 'swing';
        break;
      case 'swing': {
        const want = wrapTo(Math.PI, this.yaw);
        this.yaw = ease(this.yaw, want, 0.6);
        this.r = ease(this.r, PED[2] - HOLD[2], 6);
        if (Math.abs(want - this.yaw) < 0.01 && Math.abs(this.r - (PED[2] - HOLD[2])) < 0.1) this.state = 'dump';
        break;
      }
      case 'dump': {
        const want = this._tip().y - (HOLD[1] + 2.4);
        this.drop = ease(this.drop, want, 6);
        if (Math.abs(this.drop - want) < 0.05) this._dump(p);
        break;
      }
      case 'up':
        this.drop = ease(this.drop, 3, 5);
        if (this.drop <= 3.01) this.state = 'idle';
        break;
    }
    this._pose(p);
    // the prompt: junk in reach
    if (this.state === 'idle') {
      const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
      const near = g.salvage.nearest(p.x + fx * PED[2], p.z + fz * PED[2], REACH);
      this.msg = near ? (p.speed > 2.2 ? `Slow down to grab the ${near.name}` : `Crane: grab the ${near.name}`) : null;
      this.msgKey = !!near && p.speed <= 2.2;
    } else this.msg = null;
  }

  _dump(p) {
    const g = this.g, it = this.item;
    this.item = null;
    this.state = 'up';
    // it stays in the hold (as part of the boat) until you leave the barge
    p.tilt.attach(it.mesh);
    const k = this.load.n;
    it.mesh.position.set(-9 + (k % 4) * 6, HOLD[1] + 1.1 + Math.floor(k / 12) * 1.1, HOLD[2] - 6 + Math.floor((k % 12) / 4) * 4);
    this.load.n++;
    this.load.kg += it.kg;
    const pay = debrisPay(it);
    g.jobs.earn(pay);
    g.audio.bump(2);
    g.audio.chime(1);
    g.ui.toast(`🗑 ${it.name} (${it.kg} kg) in the hold · +€${pay} · ${this.load.n} hauled, ${(this.load.kg / 1000).toFixed(1)} t`, 2600);
  }

  dispose() {
    this.g.salvage.enable(false);
    // a piece still on the hook goes with the crane
    if (this.target && this.state !== 'idle' && this.state !== 'up') { this.g.scene.remove(this.target.mesh); this.target.mesh.geometry.dispose(); }
  }
}
