// The submarines: a two-seat mini-sub and a twenty-metre tourist sub with a row of portholes. Both drive
// like boats on the surface; E steps them down a level at a time (surface -> periscope depth -> deep) and
// back up again, and they hold that depth by themselves. How deep they may go comes from the seabed
// (world/seabed.js): canals are periscope depth at most, only the open lagoon is deep, and when the
// bottom rises ahead (an island's slope, a canal mouth, the tide going out) they come up on their own.
// The river-and-locks region is surface only.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { sdfWorld, toGrid } from '../world/layout.js';
import { TIDE } from '../environment/tide.js';
import { depthFor, limitFor } from '../world/seabed.js';
import { regionAtPoint } from '../world/regions/index.js';

const SURFACE = 0, PERISCOPE = 1, DEEP = 2;
const LEVEL_NAMES = ['Surfaced', 'Periscope depth', 'Deep'];
const CLEAR = 0.8; // m kept between the keel and the bottom at periscope depth
const DEEP_CLEAR = 2; // m kept under the keel down deep

// per sub: peri = depth (m) of the waterline at periscope depth (just the tower's top and the periscope
// stay out); keel = how far the hull reaches below its surfaced waterline; maxDeep = the deepest it dives;
// under = thrust kept submerged (the mini-sub is quicker on the surface, the tourist sub barely notices)
export const SUBS = {
  minisub: { peri: 1.7, keel: 0.85, maxDeep: 22, under: 0.5 },
  tourist: { peri: 2.9, keel: 1.45, maxDeep: 30, under: 0.85 },
};

/** a hull of revolution along z: profile [[z, r], ...] from stern to bow, centred at height yc */
function lathe(b, profile, yc, color, seg = 10) {
  for (let i = 0; i < profile.length - 1; i++) {
    const [z0, r0] = profile[i], [z1, r1] = profile[i + 1];
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2, am = (a0 + a1) / 2;
      const p = (z, r, a) => [Math.cos(a) * r, yc + Math.sin(a) * r, z];
      b.quad(p(z0, r0, a0), p(z0, r0, a1), p(z1, r1, a1), p(z1, r1, a0), color, [Math.cos(am), Math.sin(am), (r0 - r1) / Math.max(0.01, z1 - z0)]);
    }
  }
}

/** the stern: a cross of fins and a ducted propeller */
function stern(b, z, r, yc, color, dark) {
  b.box(-0.05, yc - r * 1.5, z - 0.1, 0.05, yc + r * 1.5, z + r * 0.9, color); // rudder fin, up and down
  b.box(-r * 1.5, yc - 0.05, z - 0.1, r * 1.5, yc + 0.05, z + r * 0.9, color); // dive planes
  b.cyl(0, z - 0.2, yc - 0.01, yc + 0.01, r * 0.9, r * 0.9, 10, dark); // (the duct, seen end on, is a ring)
  b.rod([0, yc, z - 0.5], [0, yc, z + 0.2], r * 0.18, dark); // the shaft and hub
}

/** the two-seat mini-sub, 8 m, nose +z: yellow, with a clear acrylic bow and a squat tower */
export function modelMiniSub(b, pal = null) {
  const body = col(pal ? pal.body : '#f2c230'), trim = col(pal ? pal.trim : '#1f2a3a');
  const glass = col('#7fb3c8'), dark = col('#222428'), steel = col('#8a8f96');
  const yc = 0.15, R = 1.0;
  lathe(b, [[-4, 0.25], [-3.4, 0.6], [-2.2, 0.92], [0, R], [2.4, R], [3.2, 0.85]], yc, body);
  lathe(b, [[3.2, 0.85], [3.7, 0.6], [4, 0.15]], yc, glass); // the acrylic bow bubble the two seats look out of
  b.box(-R - 0.01, yc - 0.12, -2.6, R + 0.01, yc + 0.02, 2.6, trim); // a dark band along each side
  // the tower (the sail): hatch on top, a little window forward
  b.box(-0.45, yc + 0.85, -0.6, 0.45, yc + 1.55, 1.2, body, { top: shade(body, 1.1) });
  b.box(-0.46, yc + 1.15, 0.85, 0.46, yc + 1.4, 1.21, glass);
  b.cyl(0, 0.2, yc + 1.55, yc + 1.62, 0.32, 0.32, 10, steel); // the hatch
  stern(b, -3.7, 0.55, yc, body, dark);
  b.box(-0.7, yc + 0.5, 2.6, 0.7, yc + 0.6, 3.0, trim); // bow planes
  return {
    sternZ: -4, gunwale: yc + R, noOutboard: true, noNavLights: true, noFigurehead: true,
    driver: [0, yc + 1.55, 0.2], passenger: [0, yc + 0.2, 3.1], eye: [0, yc + 1.9, 0.6], deckY: yc + 1.55,
    periscope: [0, yc + 1.55, 0.7], searchlight: [0, yc + 0.1, 3.9],
  };
}

/** the tourist sub, 20 m, nose +z: white with a blue stripe and a row of portholes down each side */
export function modelTouristSub(b, pal = null) {
  const body = col(pal ? pal.body : '#efece4'), trim = col(pal ? pal.trim : '#1d5fa8');
  const glass = col('#21384a'), dark = col('#222428'), steel = col('#8a8f96');
  const yc = 0.35, R = 1.8;
  lathe(b, [[-10, 0.35], [-8.5, 1.1], [-6, 1.65], [-3, R], [5, R], [7.5, 1.6], [9.2, 1.0], [10, 0.3]], yc, body, 12);
  b.box(-R - 0.02, yc + 0.2, -7, R + 0.02, yc + 0.45, 8, trim); // the stripe
  for (const sg of [-1, 1])
    for (let z = -5.5; z <= 6.5; z += 1.5) b.box(sg * (R + 0.03) - 0.04, yc - 0.45, z - 0.38, sg * (R + 0.03) + 0.04, yc + 0.1, z + 0.38, glass);
  // a flat walkway on top, a rail, and the sail forward with the skipper's windows
  b.box(-0.9, yc + R - 0.05, -6, 0.9, yc + R + 0.08, 6.5, shade(body, 0.85));
  for (const sg of [-1, 1]) b.rod([sg * 0.85, yc + R + 0.75, -5.5], [sg * 0.85, yc + R + 0.75, 3.5], 0.03, steel);
  b.box(-0.7, yc + R, 3.6, 0.7, yc + R + 1.3, 6.2, body, { top: shade(body, 1.1) });
  b.box(-0.71, yc + R + 0.7, 5.4, 0.71, yc + R + 1.1, 6.21, glass);
  b.box(-0.72, yc + R + 1.2, 3.6, 0.72, yc + R + 1.3, 6.2, trim);
  stern(b, -9.6, 0.9, yc, body, dark);
  return {
    sternZ: -10, gunwale: yc + R, noOutboard: true, noNavLights: true, noFigurehead: true,
    driver: [0, yc + R + 1.3, 4.6], passenger: [0.5, yc + R + 0.08, 0], eye: [0, yc + R + 1.75, 5.2], deckY: yc + R + 0.08,
    periscope: [0, yc + R + 1.3, 4.3], searchlight: [0, yc, 9.8],
  };
}

let PERI_GEO = null;
function periscopeGeo() {
  if (PERI_GEO) return PERI_GEO;
  const b = new MeshBuilder(false), steel = col('#5c6168');
  b.box(-0.06, 0, -0.06, 0.06, 1.3, 0.06, steel);
  b.box(-0.09, 1.2, -0.09, 0.09, 1.38, 0.2, steel); // the head, looking forward
  PERI_GEO = b.build();
  return PERI_GEO;
}

export class Submarine {
  constructor(g, p, prev = null) {
    this.g = g;
    this.cfg = SUBS[p.type];
    // (V between the two subs keeps the depth level; it's clamped to what this hull may do next frame)
    this.level = prev ? prev.level : SURFACE;
    this.depth = prev ? prev.depth : 0;
    this.dir = prev ? prev.dir : 1;
    this.allowed = SURFACE;
    this.why = '';
    this.scan = 0;
    this.inLocks = false;
    this.peri = new THREE.Mesh(periscopeGeo(), g.boatMat);
    this.peri.userData.shared = true;
    const at = p.info && p.info.periscope;
    if (at) this.peri.position.set(...at);
    this.peri.scale.y = 0.01;
    p.tilt.add(this.peri);
  }

  /** how deep it may go here: the least room under the hull here and just ahead along its heading */
  _room(p) {
    const c = this.cfg, fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    const L = (p.spec.length || 8) / 2;
    let allowed = DEEP, water = Infinity, why = '';
    for (const d of [0, L + 4, L + 4 + Math.max(0, p.forwardSpeed) * 3]) {
      const sdf = sdfWorld(p.x + fx * d, p.z + fz * d);
      const lim = limitFor(sdf, TIDE.h);
      const w = depthFor(sdf) + TIDE.h;
      water = Math.min(water, w);
      let a = lim === 'deep' && w - c.keel - DEEP_CLEAR >= c.peri + 3 ? DEEP : lim !== 'surface' && w >= c.peri + c.keel + CLEAR ? PERISCOPE : SURFACE;
      if (a < allowed) { allowed = a; why = sdf < 20 && TIDE.h < -0.2 ? 'low tide' : a === SURFACE ? 'too shallow' : 'not deep enough'; }
    }
    if (this.inLocks) { allowed = SURFACE; why = 'the locks'; }
    this.allowed = allowed;
    this.why = why;
    this.water = water;
    return allowed;
  }

  /** the depth it holds at its level, given the water under it */
  _target() {
    const c = this.cfg;
    if (this.level === SURFACE) return 0;
    if (this.level === PERISCOPE) return c.peri;
    return Math.max(c.peri, Math.min(c.maxDeep, this.water - c.keel - DEEP_CLEAR));
  }

  trigger(p) {
    const g = this.g, max = this._room(p);
    if (max === SURFACE && this.level === SURFACE) {
      g.ui.toast(this.why === 'the locks' ? 'Not in the locks: surface only on the river' : this.why === 'low tide' ? 'Low tide: the canals are too shallow to dive' : 'Too shallow to dive here: find deeper water', 2600);
      return;
    }
    if (this.dir > 0 && this.level < max) this.level++;
    else { this.dir = -1; if (this.level > SURFACE) this.level--; }
    if (this.level === SURFACE) this.dir = 1;
    else if (this.level >= max) this.dir = -1;
    g.audio.whoosh();
    const next = this.level === SURFACE ? 'Surfacing' : this.level === PERISCOPE ? 'Periscope depth' : 'Diving deep';
    const more = this.level === PERISCOPE && max === PERISCOPE ? ': as deep as it goes here' : '';
    g.ui.toast(`${this.level === SURFACE ? '⬆' : '⬇'} ${next}${more}`, 2000);
  }

  pre(dt, p, m, ctrl) {
    if (this.depth > 0.8) {
      // under water: no waves to fight, a steadier hull, and the mini-sub's thrust drops off
      m.thrust *= this.cfg.under;
      m.latDrag *= 1.4;
      m.turn *= 0.9;
    }
    return ctrl;
  }

  update(dt, p) {
    const g = this.g;
    if ((this.scan -= dt) <= 0) {
      this.scan = 0.5;
      const [gx, gz] = toGrid(p.x, p.z), r = regionAtPoint(gx, gz);
      this.inLocks = !!(r && r.K.kind === 'riverLocks');
    }
    const max = this._room(p);
    if (this.level > max) {
      this.level = max;
      this.dir = -1;
      g.ui.toast(max === SURFACE ? `⬆ Surfacing: ${this.why === 'the locks' ? 'the locks are surface only' : this.why === 'low tide' ? 'low tide in the canals' : 'the bottom comes up ahead'}` : '⬆ Up to periscope depth: the bottom rises ahead', 2400);
    }
    // ease towards the level's depth: slow down, quicker up, quickest when the bottom is rising
    const target = this._target(), was = this.depth;
    const rate = target > this.depth ? 1.3 : this.water - this.cfg.keel - this.depth < 1.5 ? 4 : 2;
    this.depth += Math.max(-rate * dt, Math.min(rate * dt, target - this.depth));
    const climb = (this.depth - was) / Math.max(1e-4, dt);
    p.lift = -this.depth;
    p.submerged = this.depth > 1.2;
    // (the crew go below: the skipper's hidden in game.js with the cockpit camera's rule)
    if (p.passenger) p.passenger.visible = !!p.hasPassenger && !p.submerged;
    // under water the hull stops rocking: level, nose a little down while diving, up while rising
    const under = this.depth > 0.6;
    p.fixedAttitude = under;
    if (under) {
      const k = Math.min(1, dt * 2);
      this.nose = (this.nose || 0) + (Math.max(-0.15, Math.min(0.15, climb * 0.08)) - (this.nose || 0)) * k;
      p.pitch = this.nose;
      p.roll = 0;
      p.pitchVel = p.rollVel = 0;
      p.heave = 0;
    }
    // the periscope slides up at periscope depth and below
    const up = this.level >= PERISCOPE ? 1 : 0.01;
    this.peri.scale.y += (up - this.peri.scale.y) * Math.min(1, dt * 3);
    const deeper = this.level < this.allowed ? 'E: dive' : this.level > SURFACE ? 'E: rise' : '';
    this.msg = `${LEVEL_NAMES[this.level]}${this.depth > 0.5 ? ` · ${this.depth.toFixed(0)} m` : ''}${deeper ? ` · ${deeper}` : this.level === SURFACE ? ' · too shallow to dive' : ''}`;
  }

  dispose(p) {
    p.tilt.remove(this.peri);
    p.lift = 0;
    p.submerged = false;
    if (p.passenger) p.passenger.visible = !!p.hasPassenger;
    p.fixedAttitude = false;
    p.pitch = p.roll = 0;
  }
}
