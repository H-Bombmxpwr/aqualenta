// The seaplane: a little high-wing floatplane in cream and Venetian red. On the
// water it taxis like a boat, wings and all, so it only fits on the wide
// canals and the lagoon. With 30 kn on and clear water ahead, E takes off; up
// there nothing's in the way, it climbs over the islands' mountains by itself,
// and E again brings it down: onto the lagoon, or right into a canal if you
// line it up (miss, and the rooftops bounce you back up).
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { sdfWorld, toGrid } from '../world/layout.js';
import { islandsNear, islandHeight, hugeNear } from '../world/islandLayout.js';
import { whereAmI } from '../world/whereAmI.js';
import { regionAtPoint } from '../world/regions/index.js';
import { TIDE } from '../environment/tide.js';

// how high the roofs (or the ground) are where there's no water: below this
// over land, a plane coming down has hit something
export function roofAt(x, z) {
  const ground = terrainAt(x, z);
  const [gx, gz] = toGrid(x, z);
  const r = regionAtPoint(gx, gz);
  if (r && r.type === 'town') return ground + 13; // low houses
  if (r) return ground + 5; // dikes, huts, quays
  if (ground > 0.5) return ground + 6; // an island: trees and houses
  return 24; // the city's palazzi
}
const SPAN = 11.2, CRUISE = 105; // wingspan m, cruising height m
const TAKEOFF = 15, LIFTOFF = 30; // m/s: the least it flies at once up (29 kn), and what it needs to take off (58 kn)
const FLY = 108.5, APPROACH = 30; // top speed in the air (211 kn), and slowed for the landing (58 kn)
const PROP = [0, 2.05, 3.55]; // propeller hub (model space)

/** pal: { body, trim } to paint it otherwise (the planes in the sky: life/airTraffic.js) */
export function modelSeaplane(b, pal = null) {
  const cream = col(pal ? pal.body : '#efe6d0'), red = col(pal ? pal.trim : '#a8262b'), dark = col('#26282b'), glass = col('#2a3a44'), steel = col('#7d8286');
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
  return { searchlight: [1.35, 0.35, 1.9], // (on the port float's nose, clear of the propeller)
    
    sternZ: -5, gunwale: 1.2, noOutboard: true,
    // the name along both sides of the tail boom, like a registration; a flag on the right float's stern
    plates: [[0.365, 1.92, -2.7, 2.2, -Math.PI / 2], [-0.365, 1.92, -2.7, 2.2, Math.PI / 2]], flag: [1.35, 0.35, -2.3],
    driver: [0.25, 1.3, 1.2], passenger: [-0.25, 1.3, 0.2], eye: [0.25, 2.72, 2.05], deckY: 1.3, // (just over the cabin roof, ahead of the wing: the view clear past the nose)
  };
}

export function modelPropeller(b) {
  const dark = col('#2a2b2e'), tip = col('#e2c14a');
  b.box(-0.08, -1.0, -0.05, 0.08, 1.0, 0.05, dark);
  b.box(-0.08, 0.85, -0.06, 0.08, 1.0, 0.06, tip);
  b.box(-0.08, -1.0, -0.06, 0.08, -0.85, 0.06, tip);
  b.box(-0.15, -0.15, -0.1, 0.15, 0.15, 0.25, col('#a8262b'));
}

/** hull outline for collisions: the floats and the tailplane (the high wing
 * clears the quays, so it can come down into a canal) */
export const SEAPLANE_HULL = [
  [0, 3.4], [1.35, 3.1], [-1.35, 3.1], [1.6, 0], [-1.6, 0], [1.35, -2.6], [-1.35, -2.6], [0, -6.2],
  [1.9, -5.7], [-1.9, -5.7],
];

// flying into something: a short ray ahead along the flight path, against the
// world's own meshes (towers, palazzi, mountains: whatever's really there)
// (only meshes whose bounds come within `len` of the start: three's own sphere test takes the ray as endless, so
// every cell mesh along its line, however far, would have its many triangles tested)
const ray = new THREE.Raycaster(), FROM = new THREE.Vector3(), DIR = new THREE.Vector3(), BALL = new THREE.Sphere();
export function hitAhead(world, x, y, z, dx, dy, dz, len, traffic = null) {
  FROM.set(x, y, z);
  DIR.set(dx, dy, dz).normalize();
  ray.set(FROM, DIR);
  ray.far = len;
  const near = [];
  for (const c of world.cells.values()) for (const m of c.meshes) {
    if (!m.isMesh || m.material === world.mats.glow || m.material === world.mats.cloth) continue;
    if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
    BALL.copy(m.geometry.boundingSphere).applyMatrix4(m.matrixWorld);
    if (BALL.center.distanceTo(FROM) < BALL.radius + len) near.push(m);
  }
  // and the big ships out on the water (the cruise ship, the freighter, the liner...): not part of the city
  if (traffic) for (const b of traffic.boats) {
    if (b.L < 25 || Math.hypot(b.x - x, b.z - z) > len + b.L) continue;
    b.root.traverse((o) => { if (o.isMesh && !o.isSprite && o.visible && !(o.material && o.material.transparent)) near.push(o); });
  }
  const h = ray.intersectObjects(near, false);
  return h.length ? h[0] : null;
}

/** the nearest open water to (x, z): a spiral out until there's room for the plane to sit */
export function waterNear(x, z, room = SPAN) {
  for (let r = 0; r <= 1500; r += 25) {
    const n = Math.max(1, Math.round((r * Math.PI * 2) / 40));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, wx = x + Math.cos(a) * r, wz = z + Math.sin(a) * r;
      if (sdfWorld(wx, wz) > room) return [wx, wz];
    }
  }
  return null;
}

export function terrainAt(x, z) {
  const [gx, gz] = toGrid(x, z);
  let h = 0;
  for (const isl of islandsNear(gx, gz, 1)) h = Math.max(h, islandHeight(isl, gx, gz));
  // and the giant islands, mountain ranges and all (the plane climbs over them)
  for (const isl of hugeNear(gx, gz)) h = Math.max(h, islandHeight(isl, gx, gz));
  return h;
}

/** the seaplane's own behaviour (see abilities.js) */
export class Seaplane {
  static flier = true;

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
    if (p.forwardSpeed < LIFTOFF) return g.ui.toast(`Too slow to fly: get up to ${Math.round(LIFTOFF * 1.944)} kn first`, 2200);
    // a clear run ahead: 70 m of water at least a wingspan wide, so a straight stretch of a wide canal will do
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    for (let d = 0; d <= 70; d += 10) if (sdfWorld(p.x + fx * d, p.z + fz * d) < 5) return g.ui.toast('Not enough clear water ahead to take off: line up on a straight, wide stretch', 2200);
    this.flying = true;
    this.landing = false;
    this.climbBoost = 18; // m/s: a steep first climb, up out of the canal before the buildings close in
    this.nose = p.pitch; this.bank = p.roll; // ease on from the water's attitude, no snap
    g.audio.whoosh();
    g.ui.toast('✈ Airborne! E to come down again (onto open water)', 2600);
  }

  pre(dt, p, m) {
    if (!this.flying) return;
    // it turns on its wings
    m.latDrag *= 3;
    m.turn *= 0.75;
    m.response *= 0.8;
    // airspeed: the throttle sets it, from flying speed up to 211 kn, and the
    // engine spools to it over a few seconds; on the approach it slows. Up here
    // nothing slips sideways: it's all along the heading. (Done here, in the
    // fixed physics step, so it never fights the step's own integration.)
    const thr = Math.max(0, p.throttle) * (p.boosting ? 1 : 0.92) + (p.boosting ? 0.08 : 0);
    let want = TAKEOFF + (FLY - TAKEOFF) * thr;
    if (this.landing) want = Math.min(want, this.alt < 30 ? APPROACH : 45);
    // a plane gathers and sheds speed slowly: 3.2 m/s² up, 3 down
    const v = Math.max(TAKEOFF, p.forwardSpeed);
    const nv = want > v ? Math.min(want, v + 3.2 * dt) : Math.max(want, v - 3 * dt);
    p.vx = Math.sin(p.heading) * nv;
    p.vz = Math.cos(p.heading) * nv;
    // no drag left for the step to apply: the airspeed above is the whole story
    m.drag = 0;
  }

  update(dt, p) {
    const g = this.g;
    // the propeller
    this.spin += dt * (8 + p.rpm * 80);
    this.prop.rotation.z = this.spin;
    this.disc.material.opacity = Math.max(0, Math.min(0.3, (p.rpm - 0.25) * 0.5));
    if (!this.flying) { p.lift = 0; p.fixedAttitude = false; return; }
    p.noWalls = true;
    p.fixedAttitude = true; // up here its pitch and roll are the plane's (below), not the water's
    // height: cruise, well clear of the ground ahead; or down to the water to land
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    let ground = 0;
    const la = Math.max(1, p.forwardSpeed / 25); // look further ahead the faster it goes
    for (const d of [0, 60, 140, 260]) ground = Math.max(ground, terrainAt(p.x + fx * d * la, p.z + fz * d * la));
    let target = Math.max(CRUISE, ground + 45);
    let msg = null;
    this.spring = Math.max(0, (this.spring || 0) - dt);
    if (this.landing) {
      // straight down, anywhere: the lagoon, a lake, or threaded into a canal.
      // Water under the floats when they touch, and it's down. Come down on a
      // roof or a quay instead (below the rooftops with no water under the
      // fuselage) and it bounces you back up to try again.
      target = this.spring > 0 ? this.springTo : 0;
      const water = sdfWorld(p.x, p.z);
      if (this.spring <= 0 && water < 1.2 && this.alt < roofAt(p.x, p.z)) {
        this.spring = 1.6;
        this.springTo = this.alt + 18;
        this.climbBoost = 16; // m/s, a sharp hop up
        g.audio.bump(1.2);
        g.rig.addShake(0.3);
        g.ui.toast('Boing! Clipped the rooftops: line up on the water and try again', 2200);
      }
      if (this.alt < 20 && water < 1.2) msg = '✈ Not over water: you’ll bounce off';
    }
    // into a tower, a palazzo or a mountainside? (not touching down on the water)
    if (!(this.landing && this.alt < 3)) {
      const v = Math.max(1, p.forwardSpeed), len = v * dt * 1.5 + 6;
      const hit = hitAhead(g.world, p.x, TIDE.h + this.alt + 1.2, p.z, fx * v, this.climb || 0, fz * v, len, g.traffic);
      if (hit) return this._crash(p, hit);
    }
    const was = this.alt;
    this.climbBoost = Math.max(0, (this.climbBoost || 0) - dt * 14);
    const rate = target > this.alt ? 7 + this.climbBoost : this.landing ? (this.alt > 30 ? 12 : 6) : 5;
    this.alt += Math.max(-rate * dt, Math.min(rate * dt, target - this.alt));
    this.climb = (this.alt - was) / Math.max(1e-4, dt);
    p.lift = this.alt;
    p.camExtra = Math.min(14, this.alt * 0.25);
    // a plane's attitude: nose up in the climb, banked in the turns, both
    // eased (straight from the turn rate they'd shiver with every nudge)
    const k = Math.min(1, dt * 2.5);
    this.bank = (this.bank || 0) + (Math.max(-0.6, Math.min(0.6, -p.yawRate * 0.9)) - (this.bank || 0)) * k;
    this.nose = (this.nose || 0) + (-this.climb * 0.025 - (this.nose || 0)) * k;
    p.pitch = this.nose;
    p.roll = this.bank;
    p.pitchVel = p.rollVel = 0;
    p.heave = 0;
    if (this.alt <= 0.05 && this.landing) {
      this.flying = this.landing = false;
      p.fixedAttitude = false;
      this.alt = 0;
      p.lift = 0;
      p.noWalls = false;
      p.camExtra = 0;
      g.spray.burst(p.x, p.z, 0, 0, 3);
      g.audio.splash(6);
      g.ui.toast('Down on the water', 1800);
    }
    this.msg = msg;
    this.ground = ground;
  }

  /** flew into something: fished out and set down on the nearest open water, stopped dead */
  _crash(p) {
    const g = this.g;
    const at = waterNear(p.x, p.z) || [p.x, p.z];
    g.audio.bump(3);
    g.audio.splash(8);
    g.rig.addShake(0.8);
    this.flying = this.landing = false;
    this.alt = this.climb = 0;
    this.spring = this.climbBoost = 0;
    p.lift = 0;
    p.fixedAttitude = false;
    p.noWalls = false;
    p.camExtra = 0;
    p.pitch = p.roll = 0;
    p.place(at[0], at[1], p.heading); // (velocity and turn rate to zero)
    g.spray.burst(at[0], at[1], 0, 0, 3);
    g.ui.toast('💥 Crash! You flew straight into it. The plane’s been fished out, patched up and set down on the nearest open water', 4500);
    this.msg = null;
  }

  /** for the flight panel (game._flightPanel) */
  instruments(p) {
    const kn = Math.max(0, p.forwardSpeed) * 1.944;
    let status;
    if (!this.flying) status = kn >= LIFTOFF * 1.944 ? 'Ready: E to take off' : `Taxi · take-off at ${Math.round(LIFTOFF * 1.944)} kn`;
    else if (this.landing) status = this.spring > 0 ? 'Bounced! Going round' : this.alt < 14 ? 'Final approach' : 'Descending to land';
    else status = this.climb > 1 ? 'Climbing' : this.climb < -1 ? 'Descending' : 'Cruising';
    return {
      kn, alt: this.alt, agl: Math.max(0, this.alt - (this.ground || 0)),
      climb: this.climb, heading: ((p.heading * 180) / Math.PI + 360) % 360, flying: this.flying, status,
      below: whereAmI(p.x, p.z).label, warn: !!(this.flying && this.landing && (this.spring > 0 || (this.alt < 20 && sdfWorld(p.x, p.z) < 1.2))),
    };
  }

  dispose(p) {
    p.fixedAttitude = false;
    p.tilt.remove(this.prop, this.disc);
    p.noWalls = false;
    p.camExtra = 0;
  }
}
