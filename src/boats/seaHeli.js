// The sea helicopter: a navy-and-orange rescue helicopter on a boat hull with
// float sponsons. On the water its rotor's downwash pushes it along slowly
// (a few knots, turning on the spot). E lifts it straight up to cruising
// height, anywhere; up there it flies at up to 140 kn (faster than the foil,
// slower than the seaplane) and climbs over whatever's ahead by itself. E again
// brings it straight down onto whatever is below: the water, a quay, a square or
// a rooftop. On land it sits where it landed until E takes it up again.
// A searchlight under the nose (Q) points down ahead in flight, and it carries
// aircraft lights: red to port, green to starboard, white at the tail, a red
// beacon on top and a strobe under the belly.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { sdfWorld } from '../world/layout.js';
import { TIDE } from '../environment/tide.js';
import { whereAmI } from '../world/whereAmI.js';
import { modelRotor } from './cruiseHeli.js';
import { navLights } from './navLights.js';
import { hitAhead, waterNear, terrainAt } from './seaplane.js';

const CRUISE = 85; // m: cruising height
const FLY = 72; // m/s: top speed in the air (140 kn)
const ROTOR = [0, 4.35, 0.2], TAIL = [-0.35, 3.25, -8.9];
const R_MAIN = 7.2;

/** the sea helicopter; pal: { body, trim } paints it otherwise */
export function modelSeaHeli(b, pal = null) {
  const navy = col(pal ? pal.body : '#22406a'), orange = col(pal ? pal.trim : '#e8742a'), white = col('#f2f0ea');
  const glass = col('#28394a'), dark = col('#222428'), grey = col('#8a8f96');
  // the boat hull it floats on: a planing bottom, then the cabin above
  b.box(-1.45, -0.25, -2.6, 1.45, 0.9, 2.9, white, { top: shade(white, 0.95) });
  b.box(-1.2, -0.35, 2.9, 1.2, 0.85, 3.6, white); // the bow
  b.box(-1.46, 0.35, -2.6, 1.46, 0.6, 3.6, orange); // the waterline stripe
  // float sponsons each side
  for (const sg of [-1, 1]) {
    b.box(sg * 1.45, 0.0, -1.4, sg * 2.25, 0.75, 1.6, orange, { top: shade(orange, 0.95) });
    b.box(sg * 1.5, -0.1, -1.3, sg * 2.2, 0.0, 1.5, shade(orange, 0.7));
  }
  // the cabin
  b.box(-1.3, 0.9, -2.4, 1.3, 3.4, 2.4, navy, { top: shade(navy, 0.9) });
  b.cyl(0, 2.55, 0.9, 3.2, 1.25, 1.0, 10, glass); // the glass nose
  b.box(-1.31, 2.0, -1.0, 1.31, 2.9, 1.6, glass); // the side windows
  b.box(-1.32, 1.1, -2.2, 1.32, 1.5, 2.3, orange); // a band along the cabin
  b.box(-0.7, 3.4, -1.8, 0.7, 4.05, 1.1, shade(navy, 0.85)); // the engines
  b.cyl(ROTOR[0], ROTOR[2], 4.0, ROTOR[1], 0.2, 0.2, 8, dark); // the mast
  // the tail boom, fin and tailplane
  b.rod([0, 2.6, -2.4], [0, 3.0, -8.6], 0.42, navy);
  b.box(-0.07, 2.7, -9.3, 0.07, 4.8, -8.2, orange);
  b.box(-1.3, 2.9, -8.4, 1.3, 3.02, -7.7, navy);
  b.box(-0.45, 1.6, 2.4, 0.45, 1.9, 2.55, grey); // a winch arm over the door
  return {
    searchlight: [0, 0.75, 3.1], // (under the nose: it swings down to light the ground ahead in flight)
    sternZ: -2.6, gunwale: 0.9, noOutboard: true,
    plates: [[1.32, 2.5, -1.7, 1.5, -Math.PI / 2], [-1.32, 2.5, -1.7, 1.5, Math.PI / 2]], flag: [0, 4.8, -8.75],
    driver: [0.4, 1.0, 1.2], passenger: [-0.4, 1.0, 1.2], eye: [0.4, 3.0, 2.0], deckY: 1.0,
  };
}

/** its outline on the water (hull and sponsons; the tail is clear of the quays) */
export const SEAHELI_HULL = [
  [0, 3.6], [1.2, 3.4], [-1.2, 3.4], [2.25, 1.6], [-2.25, 1.6], [2.25, -1.4], [-2.25, -1.4], [1.45, -2.6], [-1.45, -2.6], [0, -5],
];

// what's under (x, z) to land on, in m above the water: the water itself (0), or the top of a roof, a quay, a
// square or the ground, found by a ray straight down against the world's meshes
const ray = new THREE.Raycaster(), FROM = new THREE.Vector3(), DOWN = new THREE.Vector3(0, -1, 0);
export function surfaceAt(world, x, z) {
  if (sdfWorld(x, z) > 2.4) return { h: 0, water: true };
  FROM.set(x, 600, z);
  ray.set(FROM, DOWN);
  ray.far = 700;
  const near = [];
  for (const c of world.cells.values()) for (const m of c.meshes) if (m.isMesh && m.material !== world.mats.glow && m.material !== world.mats.cloth) near.push(m);
  const hit = ray.intersectObjects(near, false)[0];
  const h = Math.max(hit ? hit.point.y - TIDE.h : 0, terrainAt(x, z));
  return { h: Math.max(0, h), water: false };
}

let GEO = null;
function geos() {
  if (GEO) return GEO;
  const mb = new MeshBuilder(false); modelRotor(mb, R_MAIN, 0.2);
  const tb = new MeshBuilder(false); modelRotor(tb, 1.1, 0.08);
  GEO = { main: mb.build(), tail: tb.build() };
  return GEO;
}

export class SeaHeli {
  constructor(g, p, prev = null) {
    this.g = g;
    // (from the seaplane in mid-air, V: it carries on flying)
    this.flying = prev ? !!prev.flying : false;
    this.landing = prev ? !!prev.landing : false;
    this.alt = prev ? prev.alt || 0 : 0;
    this.onLand = prev instanceof SeaHeli ? prev.onLand : false;
    this.climb = 0;
    const G = geos();
    this.main = new THREE.Mesh(G.main, g.boatMat);
    this.main.position.set(...ROTOR);
    this.tail = new THREE.Mesh(G.tail, g.boatMat);
    this.tail.position.set(...TAIL);
    this.tail.rotation.z = Math.PI / 2;
    for (const m of [this.main, this.tail]) { m.userData.shared = true; m.castShadow = true; }
    p.tilt.add(this.main, this.tail);
    // a translucent disc for the blur at full spin
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(R_MAIN, 32), new THREE.MeshBasicMaterial({ color: 0x2a2c30, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    this.disc.rotation.x = -Math.PI / 2;
    this.disc.position.set(ROTOR[0], ROTOR[1] + 0.02, ROTOR[2]);
    p.tilt.add(this.disc);
    this.lights = navLights(p.tilt, [
      { kind: 'red', at: [2.27, 0.6, 0.2] }, { kind: 'green', at: [-2.27, 0.6, 0.2] },
      { kind: 'white', at: [0, 3.1, -9.35] }, { kind: 'beacon', at: [0, 4.1, -1.6], size: 0.15 }, { kind: 'strobe', at: [0, -0.3, -0.6] },
    ]);
    this.spin = this.flying ? 1 : 0;
    this.rot = 0;
  }

  static flier = true;

  trigger(p) {
    const g = this.g;
    if (this.flying) {
      if (this.landing) { this.landing = false; g.ui.toast('Climbing back up'); return; }
      this.landing = true;
      g.ui.toast('Coming down: it sets down on whatever is below, water, a quay, a square or a roof', 2600);
      return;
    }
    // straight up, from wherever it is
    this.flying = true;
    this.landing = false;
    this.onLand = false;
    this.climbBoost = 6;
    g.audio.whoosh();
    g.ui.toast('🚁 Lifting off! E to come down again, onto water or land', 2600);
  }

  pre(dt, p, m, ctrl) {
    if (this.onLand) {
      // sat on a roof or a quay: going nowhere until it takes off
      p.vx = p.vz = 0;
      p.yawRate = 0;
      m.thrust = 0;
      m.turn = 0;
      return { ...ctrl, throttle: 0, steer: 0 };
    }
    if (!this.flying) {
      // on the water: the rotor pushes it about slowly, and it turns on the spot
      m.turn *= 1.4;
      return ctrl;
    }
    // in the air: it turns on the spot as well as at speed, and nothing slips sideways
    m.latDrag *= 3;
    m.turn *= 0.9;
    // airspeed: the throttle sets it, from a hover up to 140 kn; reverse brakes to a hover. Landing, it slows
    // right down near the ground so you can pick your spot
    const thr = Math.max(0, p.throttle) * (p.boosting ? 1 : 0.9) + (p.boosting ? 0.1 : 0);
    let want = FLY * thr;
    if (this.landing) want = Math.min(want, this.alt - (this.surf || 0) < 30 ? 9 : 30);
    const v = Math.max(0, p.forwardSpeed);
    const nv = want > v ? Math.min(want, v + 4 * dt) : Math.max(want, v - (p.throttle < -0.1 ? 9 : 4) * dt);
    p.vx = Math.sin(p.heading) * nv;
    p.vz = Math.cos(p.heading) * nv;
    m.drag = 0;
    return ctrl;
  }

  update(dt, p) {
    const g = this.g;
    // the rotors: idling on land, turning over to push it along on the water, flat out in the air
    const want = this.flying ? 1 : this.onLand ? 0.2 : 0.35 + 0.5 * Math.min(1, Math.abs(p.throttle));
    this.spin += (want - this.spin) * Math.min(1, dt * 1.2);
    this.main.rotation.y += dt * 30 * this.spin;
    this.tail.rotation.x += dt * 70 * this.spin;
    this.disc.material.opacity = Math.max(0, (this.spin - 0.5) * 0.35);
    this.lights.update(dt, g.atmosphere ? g.atmosphere.night || 0 : 0);
    this.msg = null;
    if (!this.flying) {
      if (this.onLand) {
        p.lift = this.alt;
        p.noWalls = true;
        p.fixedAttitude = true;
        p.pitch = p.roll = 0;
        this.msg = 'Landed · E to take off';
      } else {
        p.lift = 0;
        p.fixedAttitude = false;
        p.noWalls = false;
      }
      return;
    }
    p.noWalls = true;
    p.fixedAttitude = true;
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    // cruise well clear of the ground ahead
    let ground = 0;
    const la = Math.max(1, p.forwardSpeed / 25);
    for (const d of [0, 50, 120, 220]) ground = Math.max(ground, terrainAt(p.x + fx * d * la, p.z + fz * d * la));
    let target = Math.max(CRUISE, ground + 40);
    if (this.landing) {
      const s = surfaceAt(g.world, p.x, p.z);
      this.surf = s.h;
      this.surfWater = s.water;
      target = s.h;
      this.msg = s.water ? '🚁 Coming down onto the water' : '🚁 Coming down to land here';
    }
    // into a tower or a mountainside at speed
    const near = this.landing && this.alt - (this.surf || 0) < 8;
    if (!near && p.forwardSpeed > 6) {
      const v = Math.max(1, p.forwardSpeed), len = v * dt * 1.5 + 7;
      const hit = hitAhead(g.world, p.x, p.lift + 1.5, p.z, fx * v, this.climb || 0, fz * v, len);
      if (hit) return this._crash(p);
    }
    const was = this.alt;
    this.climbBoost = Math.max(0, (this.climbBoost || 0) - dt * 3);
    const gap = this.alt - target;
    const rate = target > this.alt ? 8 + this.climbBoost : this.landing ? (gap > 25 ? 10 : Math.max(1.2, gap * 0.4)) : 6;
    this.alt += Math.max(-rate * dt, Math.min(rate * dt, target - this.alt));
    this.climb = (this.alt - was) / Math.max(1e-4, dt);
    p.lift = this.alt;
    p.camExtra = Math.min(12, this.alt * 0.2);
    // nose down with speed, banked into turns, eased
    const k = Math.min(1, dt * 2.5);
    this.bank = (this.bank || 0) + (Math.max(-0.4, Math.min(0.4, -p.yawRate * 0.6)) - (this.bank || 0)) * k;
    this.nose = (this.nose || 0) + (0.14 * (p.forwardSpeed / FLY) - (this.nose || 0)) * k;
    p.pitch = this.nose;
    p.roll = this.bank;
    p.pitchVel = p.rollVel = 0;
    p.heave = 0;
    // touchdown
    if (this.landing && this.alt - target < 0.06) {
      this.flying = this.landing = false;
      p.camExtra = 0;
      p.pitch = p.roll = 0;
      if (this.surfWater) {
        this.onLand = false;
        this.alt = 0;
        p.lift = 0;
        p.noWalls = false;
        p.fixedAttitude = false;
        g.spray.burst(p.x, p.z, 0, 0, 2.5);
        g.audio.splash(5);
        g.ui.toast('Down on the water: the rotor pushes it along slowly', 2200);
      } else {
        this.onLand = true;
        this.alt = target;
        p.vx = p.vz = 0;
        g.audio.bump(0.8);
        g.ui.toast('Landed. It can’t drive on land: E to take off again', 2600);
      }
    }
  }

  /** flew into something: fished out and set down on the nearest open water, stopped dead */
  _crash(p) {
    const g = this.g;
    const at = waterNear(p.x, p.z, 6) || [p.x, p.z];
    g.audio.bump(3);
    g.audio.splash(8);
    g.rig.addShake(0.8);
    this.flying = this.landing = this.onLand = false;
    this.alt = this.climb = 0;
    p.lift = 0;
    p.fixedAttitude = false;
    p.noWalls = false;
    p.camExtra = 0;
    p.pitch = p.roll = 0;
    p.place(at[0], at[1], p.heading);
    g.spray.burst(at[0], at[1], 0, 0, 3);
    g.ui.toast('💥 Crash! The helicopter’s been fished out, patched up and set down on the nearest water', 4500);
    this.msg = null;
  }

  /** for the flight panel (game._flightPanel) */
  instruments(p) {
    const kn = Math.max(0, p.forwardSpeed) * 1.944;
    let status;
    if (!this.flying) status = this.onLand ? 'Landed: E to take off' : 'On the water: E to lift off';
    else if (this.landing) status = this.alt - (this.surf || 0) < 10 ? 'Touching down' : 'Descending to land';
    else status = this.climb > 1 ? 'Climbing' : this.climb < -1 ? 'Descending' : kn < 5 ? 'Hovering' : 'Cruising';
    return {
      kn, alt: this.alt, agl: Math.max(0, this.alt - (this.ground || 0)),
      climb: this.climb, heading: ((p.heading * 180) / Math.PI + 360) % 360, flying: this.flying, status,
      below: whereAmI(p.x, p.z).label, warn: false,
    };
  }

  dispose(p) {
    p.fixedAttitude = false;
    p.tilt.remove(this.main, this.tail, this.disc);
    this.lights.dispose();
    p.noWalls = false;
    p.camExtra = 0;
  }
}
