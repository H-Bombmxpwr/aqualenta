// The seaplane: a little high-wing floatplane in cream and Venetian red. On the
// water it taxis like a boat, wings and all, so it only fits on the wide
// canals and the lagoon. With 30 kn on and clear water ahead, E takes off; up
// there nothing's in the way, it climbs over the islands' mountains by itself,
// and E again brings it down, but only onto open water.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { sdfWorld, toGrid } from '../world/layout.js';
import { islandsNear, islandHeight } from '../world/islandLayout.js';

const SPAN = 11.2, CRUISE = 55, TAKEOFF = 15; // wingspan m, cruising height m, take-off speed m/s
const PROP = [0, 2.05, 3.55]; // propeller hub (model space)

export function modelSeaplane(b) {
  const cream = col('#efe6d0'), red = col('#a8262b'), dark = col('#26282b'), glass = col('#2a3a44'), steel = col('#7d8286');
  // two floats on struts
  for (const sg of [-1, 1]) {
    const x = sg * 1.35;
    b.box(x - 0.32, -0.15, -2.6, x + 0.32, 0.35, 2.4, cream, { top: shade(cream, 0.95) });
    b.box(x - 0.24, -0.08, 2.4, x + 0.24, 0.3, 3.1, cream); // a raised bow on each float
    b.box(x - 0.33, -0.2, -2.6, x + 0.33, -0.1, 2.4, red); // red keel stripe
    b.rod([x, 0.35, 1.4], [sg * 0.45, 1.25, 1.2], 0.05, steel);
    b.rod([x, 0.35, -1.0], [sg * 0.45, 1.25, -0.8], 0.05, steel);
  }
  // fuselage: cabin, tapering tail boom, engine cowling at the nose
  b.box(-0.55, 1.2, -0.9, 0.55, 2.45, 2.6, cream);
  b.box(-0.56, 1.85, 0.4, 0.56, 2.35, 2.2, glass);
  b.box(-0.5, 1.4, 2.6, 0.5, 2.35, 3.4, red);
  b.box(-0.35, 1.55, -4.6, 0.35, 2.3, -0.9, cream);
  b.box(-0.2, 1.75, -6.2, 0.2, 2.25, -4.6, cream);
  b.box(-0.56, 1.25, -0.9, 0.56, 1.42, 2.6, red); // belly stripe
  // the high wing on top of the cabin, red tips
  b.box(-SPAN / 2 + 0.8, 2.45, 0.2, SPAN / 2 - 0.8, 2.58, 1.75, cream);
  for (const sg of [-1, 1]) b.box(sg * (SPAN / 2 - 0.8), 2.45, 0.2, sg * (SPAN / 2), 2.58, 1.75, red);
  for (const sg of [-1, 1]) b.rod([sg * 0.55, 1.45, 1.0], [sg * 2.6, 2.45, 1.0], 0.04, steel); // wing struts
  // tail: fin and tailplane
  b.box(-0.05, 2.25, -6.2, 0.05, 3.6, -5.2, red);
  b.box(-1.9, 2.05, -6.1, 1.9, 2.14, -5.4, cream);
  b.box(-0.08, 1.9, 3.4, 0.08, 2.2, 3.5, dark); // spinner base
  return {
    sternZ: -5, gunwale: 1.2, noOutboard: true,
    driver: [0.25, 1.3, 1.2], passenger: [-0.25, 1.3, 0.2], eye: [0.25, 2.25, 1.5], deckY: 1.3,
  };
}

function modelPropeller(b) {
  const dark = col('#2a2b2e'), tip = col('#e2c14a');
  b.box(-0.08, -1.0, -0.05, 0.08, 1.0, 0.05, dark);
  b.box(-0.08, 0.85, -0.06, 0.08, 1.0, 0.06, tip);
  b.box(-0.08, -1.0, -0.06, 0.08, -0.85, 0.06, tip);
  b.box(-0.15, -0.15, -0.1, 0.15, 0.15, 0.25, col('#a8262b'));
}

/** hull outline for collisions: floats and wingtips */
export const SEAPLANE_HULL = [
  [0, 3.4], [1.35, 3.1], [-1.35, 3.1], [1.6, 0], [-1.6, 0], [1.35, -2.6], [-1.35, -2.6], [0, -6.2],
  [SPAN / 2, 1.0], [-SPAN / 2, 1.0], [SPAN / 4, 1.0], [-SPAN / 4, 1.0], [1.9, -5.7], [-1.9, -5.7],
];

function terrainAt(x, z) {
  const [gx, gz] = toGrid(x, z);
  let h = 0;
  for (const isl of islandsNear(gx, gz, 1)) h = Math.max(h, islandHeight(isl, gx, gz));
  return h;
}

/** the seaplane's own behaviour (see abilities.js) */
export class Seaplane {
  constructor(g, p, prev = null) {
    this.g = g;
    this.flying = prev ? prev.flying : false;
    this.landing = prev ? prev.landing : false;
    this.alt = prev ? prev.alt : 0;
    this.climb = 0;
    const pb = new MeshBuilder(false);
    modelPropeller(pb);
    this.prop = new THREE.Mesh(pb.build(), g.boatMat);
    this.prop.position.set(...PROP);
    this.prop.castShadow = true;
    p.tilt.add(this.prop);
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(1.0, 24), new THREE.MeshBasicMaterial({ color: 0xcfc6b0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    this.disc.position.set(PROP[0], PROP[1], PROP[2] + 0.02);
    p.tilt.add(this.disc);
    this.spin = 0;
  }

  trigger(p) {
    const g = this.g;
    if (this.flying) {
      if (this.landing) { this.landing = false; g.ui.toast('Climbing back up'); return; }
      this.landing = true;
      g.ui.toast('Coming down: it’ll only touch down on open water', 2400);
      return;
    }
    if (p.forwardSpeed < TAKEOFF) return g.ui.toast(`Too slow to fly: get up to ${Math.round(TAKEOFF * 1.944)} kn first`, 2200);
    // a clear run ahead: open water for a hundred metres
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    for (let d = 0; d <= 100; d += 20) if (sdfWorld(p.x + fx * d, p.z + fz * d) < 9) return g.ui.toast('Not enough clear water ahead to take off', 2200);
    this.flying = true;
    this.landing = false;
    g.audio.whoosh();
    g.ui.toast('✈ Airborne! E to come down again (onto open water)', 2600);
  }

  pre(dt, p, m) {
    if (!this.flying) return;
    // no drag from the water: quick, and it turns on its wings
    m.drag *= this.landing && this.alt < 25 ? 0.75 : 0.32; // flaps down on the approach
    m.latDrag *= 3;
    m.turn *= 0.75;
    m.response *= 0.8;
  }

  update(dt, p) {
    const g = this.g;
    // the propeller
    this.spin += dt * (8 + p.rpm * 80);
    this.prop.rotation.z = this.spin;
    this.disc.material.opacity = Math.max(0, Math.min(0.3, (p.rpm - 0.25) * 0.5));
    if (!this.flying) { p.lift = 0; return; }
    p.noWalls = true;
    // never below flying speed up there
    const v = p.forwardSpeed;
    if (v < TAKEOFF) {
      const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
      p.vx += fx * (TAKEOFF - v);
      p.vz += fz * (TAKEOFF - v);
    }
    // height: cruise, well clear of the ground ahead; or down to the water to land
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    let ground = 0;
    for (const d of [0, 60, 140]) ground = Math.max(ground, terrainAt(p.x + fx * d, p.z + fz * d));
    let target = Math.max(CRUISE, ground + 40);
    let msg = null;
    if (this.landing) {
      let clear = true;
      for (let d = -20; d <= 120; d += 20) if (sdfWorld(p.x + fx * d, p.z + fz * d) < 14) { clear = false; break; }
      target = clear ? 0 : Math.max(18, ground + 25);
      if (!clear) msg = '✈ Find open water to land on';
    }
    const was = this.alt;
    const rate = target > this.alt ? 7 : 5;
    this.alt += Math.max(-rate * dt, Math.min(rate * dt, target - this.alt));
    this.climb = (this.alt - was) / Math.max(1e-4, dt);
    p.lift = this.alt;
    p.camExtra = Math.min(14, this.alt * 0.25);
    // a plane's attitude: nose up in the climb, banked in the turns
    p.pitch = -this.climb * 0.025;
    p.roll = Math.max(-0.6, Math.min(0.6, -p.yawRate * 0.9));
    p.pitchVel = p.rollVel = 0;
    p.heave = 0;
    if (this.alt <= 0.05 && this.landing) {
      this.flying = this.landing = false;
      this.alt = 0;
      p.lift = 0;
      p.noWalls = false;
      p.camExtra = 0;
      g.spray.burst(p.x, p.z, 0, 0, 3);
      g.audio.splash(6);
      g.ui.toast('Down on the water', 1800);
    }
    this.msg = msg;
  }

  dispose(p) {
    p.tilt.remove(this.prop, this.disc);
    p.noWalls = false;
    p.camExtra = 0;
  }
}
