// The duck boat: an amphibious tour bus, canary yellow under a striped canopy,
// on six fat tyres. Afloat it's slow and rolls about; at any island's beach it
// just drives up out of the water and carries on across the fields (round the
// houses, and not up the steep mountainsides), then splashes back in. The city's
// quays are too high to climb, and the regions keep their walls.
import { hull, foredeck, stationAt } from './models.js';
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { toGrid, slabSdfGrid } from '../world/layout.js';
import { islandsNear, islandHeight } from '../world/islandLayout.js';
import { regionSdf } from '../world/regions/index.js';
import { TIDE } from '../environment/tide.js';
import { groundLift } from '../physics/extras.js';

const L = 9.4;
const CLIMB = 9; // m: higher ground than this is a wall
export const DUCK_WHEELS = [-2.9, -1.4, 2.6]; // axle positions (model z)

// a tyre: a short cylinder lying across the boat (along x), capped both ends
function wheel(b, x0, x1, y, z, r, color, seg = 14) {
  for (let k = 0; k < seg; k++) {
    const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2, am = (a0 + a1) / 2;
    const p = (x, a) => [x, y + Math.cos(a) * r, z + Math.sin(a) * r];
    b.quad(p(x0, a0), p(x0, a1), p(x1, a1), p(x1, a0), color, [0, Math.cos(am), Math.sin(am)]);
    b.tri([x1, y, z], p(x1, a0), p(x1, a1), color, [1, 0, 0]);
    b.tri([x0, y, z], p(x0, a1), p(x0, a0), color, [-1, 0, 0]);
  }
}

export function modelDuckboat(b) {
  const yellow = col('#f2c230'), dark = col('#1b1b1d'), cream = col('#f1ead8'), red = col('#c8402e'), steel = col('#5b6064'), glass = col('#2a3238');
  const sec = hull(b, {
    L, stations: 14,
    // a boxy hull with a raked, spoon bow (it has to climb out of the water)
    w: (t) => (t < 0.74 ? 1.25 : 1.25 - 0.45 * ((t - 0.74) / 0.26) ** 1.6),
    h: (t) => 1.25 + 0.15 * Math.max(0, (t - 0.74) / 0.26),
    k: (t) => -0.35 + 1.05 * Math.max(0, (t - 0.72) / 0.28) ** 1.4,
    stripeH: 0.22,
    colors: {
      bottom: col('#3a3a2e'), side: yellow, stripe: dark,
      rim: dark, inner: col('#d9d2c2'), floor: col('#7a6e5c'), transom: yellow,
    },
  });
  // six tyres in the wheel arches, hubs out
  for (const z of DUCK_WHEELS) for (const sg of [-1, 1]) {
    const x = sg * 1.18;
    wheel(b, x - 0.2, x + 0.2, -0.2, z, 0.62, dark);
    b.box(x + sg * 0.21 - 0.03, -0.4, z - 0.2, x + sg * 0.21 + 0.03, 0.0, z + 0.2, steel);
  }
  // benches for the tour, a windscreen up front and a striped canopy on poles
  // a flat deck over the hull's floor, and the benches on solid bases down to it
  b.box(-1.0, 0.12, -L / 2 + 0.35, 1.0, 0.2, 2.0, col('#4a4a48'));
  for (let z = -3.4; z < 1.6; z += 1.0) {
    b.box(-0.95, 0.2, z + 0.05, 0.95, 0.6, z + 0.3, shade(red, 0.7));
    b.box(-1.0, 0.6, z, 1.0, 0.95, z + 0.35, red);
  }
  b.box(-1.15, 1.25, 2.1, 1.15, 1.62, 2.18, glass); // a low windscreen: the driver sees over it
  for (const [x, z] of [[-1.1, -3.9], [1.1, -3.9], [-1.1, 2.1], [1.1, 2.1], [-1.1, -0.9], [1.1, -0.9]]) b.rod([x, 1.25, z], [x, 2.65, z], 0.04, cream);
  for (let i = 0; i < 8; i++) {
    const z0 = -4.05 + i * 0.78;
    b.box(-1.25, 2.65, z0, 1.25, 2.75, z0 + 0.78, i % 2 ? cream : red);
  }
  // headlamps on the bow, and a little tour sign
  // (on a proper foredeck from the windscreen to the bow, not hanging over the floor)
  foredeck(b, sec, stationAt(sec, 2.18), 1, col('#4a4a48'), 10, 0.01);
  const bow = sec(0.86);
  for (const sg of [-1, 1]) b.cyl(sg * 0.5, bow.z + 0.1, bow.h + 0.01, bow.h + 0.2, 0.15, 0.15, 8, cream);
  b.box(-0.6, 2.75, 1.8, 0.6, 3.1, 1.86, cream);
  return {
    sternZ: -L / 2, gunwale: sec(0).h, noOutboard: true,
    sternLight: [0, 2.9, -3.75], // (on the canopy's roof, at its back edge)
    plate: [0, 0.85, -L / 2 - 0.03, 1.8], flag: [1.1, 2.75, -3.9], // (the flag flies off the canopy's back corner)
    driver: [0.5, 0.75, 1.5], passenger: [-0.5, 0.65, -1.2], eye: [0.5, 2.1, 1.6],
  };
}

/** ground height (m above the datum) under a world point: islands (and land a scene left: physics/extras.js); -9 off them */
export function groundAt(x, z) {
  const [gx, gz] = toGrid(x, z);
  let h = -9;
  for (const isl of islandsNear(gx, gz, 1)) h = Math.max(h, islandHeight(isl, gx, gz));
  return Math.max(h, groundLift(x, z));
}

/** the duck boat's walls: the city's quays, the regions, and ground too high or steep to climb */
export function duckSdf(x, z) {
  const [gx, gz] = toGrid(x, z);
  let d = Math.min(slabSdfGrid(gx, gz), regionSdf(gx, gz));
  if (d < -2) return d;
  for (const isl of islandsNear(gx, gz, 1)) d = Math.min(d, (CLIMB - islandHeight(isl, gx, gz)) * 1.4);
  const gl = groundLift(x, z);
  if (gl > -9) d = Math.min(d, (CLIMB - gl) * 1.4);
  return d;
}

/** the duck boat's own behaviour (see abilities.js) */
export class Duck {
  constructor(g, p) {
    this.g = g;
    p.wallSdf = duckSdf;
    this.ashore = false;
    this.told = false;
    // spokes and tread lugs over each tyre (the tyres themselves are in the
    // hull's mesh), turned as the wheels roll, and faster when they spin
    this.wheels = [];
    for (const sg of [-1, 1]) {
      const b = new MeshBuilder(false), steel = col('#c9ccce'), lug = col('#4a4a4c');
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI;
        b.rod([sg * 0.23, Math.cos(a) * 0.4, Math.sin(a) * 0.4], [sg * 0.23, -Math.cos(a) * 0.4, -Math.sin(a) * 0.4], 0.05, steel);
      }
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        b.rod([0, c * 0.6, s * 0.6], [0, c * 0.66, s * 0.66], 0.11, lug);
        b.rod([sg * 0.2, c * 0.6, s * 0.6], [sg * 0.2, c * 0.66, s * 0.66], 0.05, lug);
      }
      const geo = b.build();
      for (const z of DUCK_WHEELS) {
        const m = new THREE.Mesh(geo, g.boatMat);
        m.position.set(sg * 1.18, -0.2, z);
        p.tilt.add(m);
        this.wheels.push(m);
      }
    }
    this.turn = 0; // the wheels' angle
    this.spin = 0; // their spin rate, rad/s
  }

  pre(dt, p, m) {
    if (!this.ashore) return;
    // on its wheels: a touch quicker than afloat (~16 kn), and they grip
    m.drag *= 1.19;
    m.thrust *= 1.2;
    m.latDrag *= 3;
    m.response *= 1.5;
  }

  update(dt, p) {
    const g = this.g;
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading), rx = fz, rz = -fx;
    const hl = L * 0.4, hb = 1.2;
    const w = TIDE.h;
    const h0 = groundAt(p.x, p.z);
    const ashore = h0 > w + 0.25;
    // ashore it stands on its tyres (their bottoms are 0.82 m below the waterline)
    const lift = ashore ? Math.max(0, h0 - w + 0.8) : Math.max(0, h0 - w + 0.25);
    p.lift += (lift - p.lift) * Math.min(1, dt * 10);
    if (ashore !== this.ashore) {
      if (ashore && !this.told) { g.ui.toast('🦆 Wheels down: you’re ashore. Drive on, round the houses', 2600); this.told = true; }
      if (!ashore && p.speed > 2) { g.spray.burst(p.x + fx * hl, p.z + fz * hl, fx, fz, Math.min(3, 1 + p.speed * 0.3)); g.audio.splash(8); }
      this.ashore = ashore;
    }
    // the wheels: rolling with the ground ashore, and spinning when the
    // throttle's opened faster than the grass will take (or they first bite on
    // the beach); in the water they just idle round with the drive
    {
      const v = p.forwardSpeed, R = 0.62;
      const roll = v / R;
      const slip = this.ashore ? Math.max(0, p.throttle) * Math.max(0, 1 - Math.abs(v) / 8) * 22 : 0;
      const want = this.ashore ? roll + slip : Math.max(0, p.throttle) * 4;
      this.spin += (want - this.spin) * Math.min(1, dt * (this.ashore ? 6 : 2));
      this.turn += this.spin * dt;
      for (const m of this.wheels) m.rotation.x = this.turn;
      // spinning: grass and sand flung up behind the back wheels
      if (this.ashore && slip > 4 && Math.random() < dt * slip * 0.8) {
        const z = DUCK_WHEELS[0];
        for (const sg of [-1, 1]) g.spray.spawn(p.x + fx * z + rx * sg * 1.18, p.root.position.y + 0.1, p.z + fz * z + rz * sg * 1.18,
          -fx * (2 + Math.random() * 2), 1.5 + Math.random() * 1.5, -fz * (2 + Math.random() * 2), 0.6, 0.25 + Math.random() * 0.2);
      }
    }
    if (this.ashore) {
      // follow the slope: bow up the hill, lean with the camber
      const hf = Math.max(w, groundAt(p.x + fx * hl, p.z + fz * hl)), hs = Math.max(w, groundAt(p.x - fx * hl, p.z - fz * hl));
      const hL = Math.max(w, groundAt(p.x + rx * hb, p.z + rz * hb)), hR = Math.max(w, groundAt(p.x - rx * hb, p.z - rz * hb));
      p.pitch = -Math.atan2(hf - hs, hl * 2) + Math.sin(p.time * 13) * 0.004 * Math.min(1, p.speed / 3);
      p.roll = Math.atan2(hL - hR, hb * 2) * 0.8;
      p.pitchVel = p.rollVel = 0;
      p.heave = 0;
    }
  }

  dispose(p) {
    p.wallSdf = null;
    for (const m of this.wheels) p.tilt.remove(m);
    if (this.wheels[0]) this.wheels[0].geometry.dispose();
    if (this.wheels[3]) this.wheels[3].geometry.dispose();
  }
}
