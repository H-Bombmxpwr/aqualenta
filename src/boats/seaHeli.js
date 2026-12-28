// The sea helicopter: a slim orange light helicopter on two long pontoon
// floats, like the seaplane's. On the water its rotor's downwash pushes it along slowly
// (a few knots, turning on the spot). E lifts it straight up to cruising
// height, anywhere; up there it flies at up to 189 kn (faster than the foil,
// slower than the seaplane) and climbs over whatever's ahead by itself. E again
// brings it straight down onto whatever is below: the water, a quay, a square or
// a rooftop. On land it sits where it landed until E takes it up again.
// A searchlight under the nose (Q) points down ahead in flight, and it carries
// aircraft lights: red to port, green to starboard, white at the tail, a red
// beacon on top and a strobe under the belly.
//
// The military helicopter flies by the same rules (MilitaryHeli, below; its model is militaryHeli.js): faster, tighter
// in a turn, and down on land only. It's taken from its pad at a sea fortress (life/fortressLife.js), and set down
// there again you're back in your own boat.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { sdfWorld } from '../world/layout.js';
import { TIDE } from '../environment/tide.js';
import { whereAmI } from '../world/whereAmI.js';
import { modelRotor } from './cruiseHeli.js';
import { LANDING_PADS, groundLift } from '../physics/extras.js';
import { navLights, SPOTS } from './navLights.js';
import { hitAhead, waterNear, terrainAt } from './seaplane.js';
import { MILITARY, modelBlades, modelTailRotor } from './militaryHeli.js';

const CRUISE = 85; // m: cruising height
const ROTOR = [0, 3.85, 0.15], TAIL = [-0.24, 2.95, -6.85];

/** what sets the two apart: top speed (m/s), how it gathers and sheds it (m/s²), its climb (m/s), how far it banks, its
 *  lights (navLights.js), and its rotors: where they turn, how long, and how the tail's stands [turn about z, order].
 *  (Made when first asked for: militaryHeli.js may not have loaded yet when this file does) */
const CRAFT = {
  heli: () => ({
    fly: 97, gather: 6, ease: 6, brake: 13.5, climb: 8, bank: 0.4, lights: 'seaHeli', // (189 kn: well short of the seaplane's 211)
    hub: ROTOR, tail: TAIL, R: 5.6, cant: [Math.PI / 2, 'XYZ'], main: (b) => modelRotor(b, 5.6, 0.2), small: (b) => modelRotor(b, 1.1, 0.08),
  }),
  milheli: () => ({
    fly: 118.3, gather: 10, ease: 9, brake: 20, climb: 12, bank: 0.75, lights: 'military', // (230 kn)
    hub: MILITARY.hub, tail: MILITARY.tail, R: MILITARY.blade, cant: [MILITARY.cant, 'ZYX'], main: (b) => modelBlades(b), small: (b) => modelTailRotor(b),
  }),
};
const made = {};
function craftOf(type) {
  if (!made[type]) {
    const C = (made[type] = CRAFT[type]()), part = (fn) => { const b = new MeshBuilder(false); fn(b); return b.build(); };
    C.geo = { main: part(C.main), tail: part(C.small) };
  }
  return made[type];
}

/** a helicopter's two rotors on its model, and the blur of the big one at full spin (another player's has them too:
 *  net/fx.js) */
export class Rotors {
  constructor(type, tilt, material) {
    const C = craftOf(type);
    this.tilt = tilt;
    this.main = new THREE.Mesh(C.geo.main, material);
    this.main.position.set(...C.hub);
    this.tail = new THREE.Mesh(C.geo.tail, material);
    this.tail.position.set(...C.tail);
    this.tail.rotation.set(0, 0, ...C.cant);
    for (const m of [this.main, this.tail]) { m.userData.shared = true; m.castShadow = true; }
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(C.R, 32), new THREE.MeshBasicMaterial({ color: 0x2a2c30, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    this.disc.rotation.x = -Math.PI / 2;
    this.disc.position.set(C.hub[0], C.hub[1] + 0.02, C.hub[2]);
    tilt.add(this.main, this.tail, this.disc);
  }

  /** spin: 0 stopped .. 1 flying */
  update(dt, spin) {
    this.main.rotation.y += dt * 30 * spin;
    this.tail.rotation.x += dt * 70 * spin;
    this.disc.material.opacity = Math.max(0, (spin - 0.5) * 0.35);
  }

  dispose() {
    this.tilt.remove(this.main, this.tail, this.disc);
    this.disc.geometry.dispose();
    this.disc.material.dispose();
  }
}

/** the sea helicopter: a slim light helicopter on two long pontoon floats, nose +z, float bottoms at y = 0.
 * pal: { body, trim } paints it otherwise */
export function modelSeaHeli(b, pal = null) {
  const body = col(pal ? pal.body : '#d9541e'), trim = col(pal ? pal.trim : '#1f2a3a'), white = col('#f2f0ea');
  const glass = col('#1e2c3a'), float = col('#3c4046'), steel = col('#8a8f96'), dark = col('#222428');
  // two long pontoon floats on struts, like the seaplane's
  for (const sg of [-1, 1]) {
    const x = sg * 1.4;
    b.box(x - 0.3, 0, -2.4, x + 0.3, 0.5, 2.3, float, { top: shade(float, 1.1) });
    b.box(x - 0.24, 0.05, 2.3, x + 0.24, 0.45, 2.9, float); // a rounded-up nose on each float
    b.box(x - 0.31, 0.38, -2.4, x + 0.31, 0.46, 2.3, shade(float, 1.35)); // a pale rub strake
    // the cross tubes up to the cabin's belly
    b.rod([x, 0.5, 1.1], [sg * 0.55, 1.35, 1.0], 0.05, steel);
    b.rod([x, 0.5, -1.0], [sg * 0.55, 1.35, -0.9], 0.05, steel);
  }
  // the cabin: slim, with a deep glass nose
  b.box(-0.72, 1.3, -1.3, 0.72, 2.75, 1.0, body, { top: shade(body, 0.95) });
  b.box(-0.68, 1.35, 1.0, 0.68, 2.55, 1.7, glass); // the windscreen
  b.box(-0.6, 1.35, 1.7, 0.6, 2.1, 2.05, glass); // the chin bubble
  b.box(-0.73, 1.95, -0.2, 0.73, 2.55, 0.95, glass); // the side windows
  b.box(-0.74, 1.6, -1.3, 0.74, 1.78, 1.0, white); // a white stripe along the side
  b.box(-0.74, 1.3, -1.3, 0.74, 1.42, 1.0, trim); // the dark belly line
  b.box(-0.5, 2.75, -1.15, 0.5, 3.35, 0.55, body); // the engine fairing
  b.box(-0.35, 3.35, -0.6, 0.35, 3.55, 0.45, shade(body, 0.85));
  b.cyl(ROTOR[0], ROTOR[2], 3.5, ROTOR[1], 0.12, 0.12, 8, dark); // the mast
  // the thin tail boom, tailplane and fin
  b.rod([0, 2.35, -1.3], [0, 2.75, -6.6], 0.24, body);
  b.rod([0, 2.38, -2.4], [0, 2.7, -6.0], 0.245, trim); // a dark stripe down the boom (just proud of it)
  b.box(-0.9, 2.55, -5.1, 0.9, 2.63, -4.6, body); // tailplane
  for (const sg of [-1, 1]) b.box(sg * 0.9 - 0.03, 2.45, -5.15, sg * 0.9 + 0.03, 2.85, -4.6, trim); // its end plates
  b.box(-0.05, 2.5, -7.0, 0.05, 3.7, -6.45, body); // the fin
  b.box(-0.06, 3.3, -7.02, 0.06, 3.7, -6.5, trim);
  return {
    searchlight: [0, 1.2, 1.85], // (under the chin bubble: it swings down to light the ground ahead in flight)
    sternZ: -2.4, gunwale: 1.3, noOutboard: true, noNavLights: true,
    plates: [[0.26, 2.55, -3.6, 1.3, -Math.PI / 2], [-0.26, 2.55, -3.6, 1.3, Math.PI / 2]], flag: [0, 3.7, -6.75],
    driver: [0.3, 1.5, 0.8], passenger: [-0.3, 1.5, 0.8], eye: [0.3, 2.95, 1.45], deckY: 1.5,
  };
}

/** its outline on the water: the two floats (the boom and the tail ride high, clear of the quays) */
export const SEAHELI_HULL = [
  [1.4, 2.9], [-1.4, 2.9], [1.7, 2.3], [-1.7, 2.3], [1.7, 0], [-1.7, 0], [1.7, -2.4], [-1.7, -2.4], [0, -2.4], [0, 2.4],
];

// what's under (x, z) to land on, in m above the water: the water itself (0), or the top of a roof, a quay, a
// square or the ground, found by a ray straight down against the world's meshes
const ray = new THREE.Raycaster(), FROM = new THREE.Vector3(), DOWN = new THREE.Vector3(0, -1, 0);
// water with room for the floats (and the rotor's swing) near (x, z), searched finely out to r m; null if none
const ROOM = 3.6; // m from any wall: the hull reaches 3.4 m from its middle at any heading
function roomyWater(x, z, r = 40) {
  if (sdfWorld(x, z) > ROOM) return [x, z];
  for (let d = 2; d <= r; d += 2) {
    const n = Math.max(8, Math.round((d * Math.PI * 2) / 3));
    let best = null, bs = ROOM;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, wx = x + Math.cos(a) * d, wz = z + Math.sin(a) * d, sd = sdfWorld(wx, wz);
      if (sd > bs) { bs = sd; best = [wx, wz]; }
    }
    if (best) return best;
  }
  return null;
}

export function surfaceAt(world, x, z) {
  for (const p of LANDING_PADS) if (Math.hypot(x - p.x, z - p.z) < p.r) return { h: p.h, water: false, pad: true };
  const gl = groundLift(x, z) - TIDE.h; // (land a scene left: the castaway island)
  if (gl > 0.35) return { h: gl, water: false };
  if (sdfWorld(x, z) > 2.4) return { h: 0, water: true };
  FROM.set(x, 600, z);
  ray.set(FROM, DOWN);
  ray.far = 700;
  const near = [];
  for (const c of world.cells.values()) for (const m of c.meshes) if (m.isMesh && m.material !== world.mats.glow && m.material !== world.mats.cloth) near.push(m);
  const hit = ray.intersectObjects(near, false)[0];
  const h = Math.max(hit ? hit.point.y - TIDE.h : 0, terrainAt(x, z));
  // (close in by a wall the ray finds nothing above the water: that's still water, not "land" at sea
  // level, which left it set down in a canal unable to move)
  if (h < 0.35 && sdfWorld(x, z) > 0) return { h: 0, water: true };
  return { h: Math.max(0, h), water: false };
}

export class SeaHeli {
  static type = 'heli';

  constructor(g, p, prev = null) {
    this.g = g;
    this.C = craftOf(this.constructor.type);
    // (from the seaplane in mid-air, V: it carries on flying)
    this.flying = prev ? !!prev.flying : false;
    this.landing = prev ? !!prev.landing : false;
    this.alt = prev ? prev.alt || 0 : 0;
    this.onLand = prev instanceof SeaHeli ? prev.onLand : false;
    this.climb = 0;
    this.rotors = new Rotors(this.constructor.type, p.tilt, g.boatMat);
    this.lights = navLights(p.tilt, SPOTS[this.C.lights]);
    this.spin = this.flying ? 1 : 0;
  }

  static flier = true;

  trigger(p) {
    const g = this.g;
    if (this.flying) {
      if (this.landing) { this.landing = false; g.ui.toast('Climbing back up'); return; }
      this._comeDown(p);
      return;
    }
    // straight up, from wherever it is
    this.flying = true;
    this.landing = false;
    this.onLand = false;
    this.climbBoost = 6;
    g.audio.whoosh();
    this._sayUp();
  }

  _sayUp() { this.g.ui.toast('Lifting off. E to come down again, onto water or land', 2600); }

  /** E in the air: start down */
  _comeDown() {
    this.landing = true;
    this.g.ui.toast('Coming down: it sets down on whatever is below, water, a quay, a square or a roof', 2600);
  }

  /** low over a canal or a quay's edge: drift over to water with room for the floats (the walls come back at
   *  touchdown, and a float in a quay wedges it fast) */
  _drift(dt, p) {
    if (!surfaceAt(this.g.world, p.x, p.z).water || sdfWorld(p.x, p.z) > ROOM) return;
    const w = roomyWater(p.x, p.z);
    if (!w) return;
    this._toward(p, w[0], w[1], 6 * dt);
    this.alt = Math.max(this.alt, (this.surf || 0) + 2); // (don't touch down until it's there)
  }

  /** a step toward (x, z); how far off it was */
  _toward(p, x, z, step) {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), k = d > 0.01 ? Math.min(1, step / d) : 0;
    p.x += dx * k; p.z += dz * k;
    return d;
  }

  /** what it's coming down on, from (x, z) */
  _below(p) { return surfaceAt(this.g.world, p.x, p.z); }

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
    // airspeed: the throttle sets it, from a hover up to its best; reverse brakes to a hover. Landing, it slows
    // right down near the ground so you can pick your spot
    const thr = Math.max(0, p.throttle) * (p.boosting ? 1 : 0.9) + (p.boosting ? 0.1 : 0), C = this.C;
    let want = C.fly * thr;
    if (this.landing) want = Math.min(want, this.alt - (this.surf || 0) < 30 ? 9 : 30);
    const v = Math.max(0, p.forwardSpeed);
    // (it sheds speed about as quickly as it gathers it; reverse brakes harder)
    const nv = want > v ? Math.min(want, v + C.gather * dt) : Math.max(want, v - (p.throttle < -0.1 ? C.brake : C.ease) * dt);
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
    this.rotors.update(dt, this.spin);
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
    if (this.landing && this.alt - (this.surf || 0) < 30) this._drift(dt, p);
    if (this.landing) {
      const s = this._below(p);
      this.surf = s.h;
      this.surfWater = s.water;
      target = s.h;
      this.msg = s.msg || (s.water ? 'Coming down onto the water' : 'Coming down to land here');
    }
    // into a tower or a mountainside at speed
    const near = this.landing && this.alt - (this.surf || 0) < 8;
    if (!near && (p.forwardSpeed > 4 || (this.climb || 0) < -2)) { // (moving, or coming down: onto a ship's deck)
      const v = Math.max(1, p.forwardSpeed), len = v * dt * 1.5 + 7;
      const hit = hitAhead(g.world, p.x, TIDE.h + p.lift + 1.5, p.z, fx * v, this.climb || 0, fz * v, len, g.traffic);
      if (hit) return this._crash(p);
    }
    const was = this.alt;
    this.climbBoost = Math.max(0, (this.climbBoost || 0) - dt * 3);
    const gap = this.alt - target;
    const rate = target > this.alt ? this.C.climb + this.climbBoost : this.landing ? (gap > 25 ? 10 : Math.max(1.2, gap * 0.4)) : 6;
    this.alt += Math.max(-rate * dt, Math.min(rate * dt, target - this.alt));
    this.climb = (this.alt - was) / Math.max(1e-4, dt);
    p.lift = this.alt;
    p.camExtra = Math.min(12, this.alt * 0.2);
    // nose down with speed, banked into turns, eased
    const k = Math.min(1, dt * 2.5);
    const lean = this.C.bank;
    this.bank = (this.bank || 0) + (Math.max(-lean, Math.min(lean, -p.yawRate * 0.6)) - (this.bank || 0)) * k;
    this.nose = (this.nose || 0) + (0.14 * (p.forwardSpeed / this.C.fly) - (this.nose || 0)) * k;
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
        // (never down wedged against a wall: onto the nearest roomy water, or open water if there's none)
        if (sdfWorld(p.x, p.z) <= ROOM) {
          const w = roomyWater(p.x, p.z) || waterNear(p.x, p.z, ROOM + 2);
          if (w) p.place(w[0], w[1], p.heading);
        }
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
        this._landed(p);
      }
    }
  }

  /** down on land */
  _landed() { this.g.ui.toast('Landed. It can’t drive on land: E to take off again', 2600); }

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
    g.ui.toast('Crash! The helicopter’s been fished out, patched up and set down on the nearest water', 4500);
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
    this.rotors.dispose();
    this.lights.dispose();
    p.noWalls = false;
    p.camExtra = 0;
  }
}

const REACH = 60; // m: how far off land may be when it comes down over water, and it still slides over to it
const HOVER = 22; // m over the water that it waits at till it's over land: above the quays and most of the roofs by them

/** land to set down on within r m of (x, z): the nearest that isn't a tall roof, else the nearest. { x, z, h } or null */
function landNear(world, x, z, r) {
  const near = [];
  for (let d = 0; d <= r && near.length < 10; d += 4) for (let k = 0, n = d ? 12 : 1; k < n; k++) {
    const a = (k / n) * Math.PI * 2, lx = x + Math.cos(a) * d, lz = z + Math.sin(a) * d;
    if (sdfWorld(lx, lz) < -2.5 || groundLift(lx, lz) - TIDE.h > 0.35) near.push([lx, lz]);
  }
  let best = null;
  for (const [lx, lz] of near) {
    const s = surfaceAt(world, lx, lz);
    if (s.water) continue;
    best ||= { x: lx, z: lz, h: s.h };
    if (s.h <= HOVER - 4) return { x: lx, z: lz, h: s.h };
  }
  return best;
}

/** the military helicopter: no floats, so land only. Over water E looks for land close by and it slides over to that;
 *  with none in reach it stays up */
export class MilitaryHeli extends SeaHeli {
  static type = 'milheli';

  constructor(g, p, prev = null) {
    super(g, p, prev);
    this.spot = null; // (the land it's sliding over to)
    this.back = 0; // s till it's handed back, down on its pad
  }

  _sayUp() { this.back = 0; this.g.ui.toast('Lifting off. E to come down again, on land only', 2600); }

  _comeDown(p) {
    const s = surfaceAt(this.g.world, p.x, p.z);
    this.spot = s.water ? landNear(this.g.world, p.x, p.z, REACH) : null;
    if (s.water && !this.spot) { this._noLand(); return; }
    this.landing = true;
    this.g.ui.toast(this.spot ? 'Coming down on the nearest land' : 'Coming down: a quay, a square, a roof or a deck will do', 2600);
  }

  _noLand() {
    this.landing = false;
    this.spot = null;
    this.g.ui.toast('It can’t land on water. Fly over a quay, a square, a roof or a deck, then E', 3200);
  }

  /** low over water: across to the land by it, and well onto it */
  _drift(dt, p) {
    if (!this.spot) {
      if (!surfaceAt(this.g.world, p.x, p.z).water) return;
      this.spot = landNear(this.g.world, p.x, p.z, REACH);
      if (!this.spot) { this._noLand(); return; }
    }
    if (this._toward(p, this.spot.x, this.spot.z, 9 * dt) < 0.5) this.spot = null;
  }

  _below(p) {
    if (this.spot) return { h: Math.max(HOVER, this.spot.h + 4), water: false, msg: 'Sliding over to land' };
    return super._below(p);
  }

  pre(dt, p, m, ctrl) {
    // (sliding over to land, it's not yours to steer off it)
    return super.pre(dt, p, m, this.spot && this.landing && this.alt - (this.surf || 0) < 30 ? { ...ctrl, throttle: 0 } : ctrl);
  }

  _landed(p) {
    if (this.g.fortress.onPad(p)) { this.back = 1.4; this.g.ui.toast('Down on its pad', 1400); } else super._landed(p);
  }

  update(dt, p) {
    super.update(dt, p);
    if (this.back > 0 && this.onLand && (this.back -= dt) <= 0) this.g.fortress.flightLine.home(p, 'landed');
  }

  /** where a crash or a teleport leaves you: back in your own boat (life/fortressLife.js) */
  get home() { return this.g.fortress.flightLine; }

  _crash(p) { this.home.crash(p, 'Crash! That’s the end of the helicopter'); }
}
