// The tour boat: a hidden boat (L, then 7), a little white charter boat after the one in the 1960s sitcom about a
// three-hour tour (its scene, easter/castaway.js, runs her aground on an island that rises out of the sea). All white:
// a high, flared bow, a long cabin trunk forward with square windows and portholes, a raised bridge at its after end
// under a rounded windscreen, a life ring on either side, and an open cockpit aft behind high sides. The wreck is the
// same boat stove in: dark jagged holes in her side (modelTourBoat(b, { wreck: true })). Here too her quirk
// (FlareFire, E: a flare up over her and a smoky signal fire in the cockpit) and the flare and fire drawn for others.
import * as THREE from 'three';
import { hull } from './models.js';
import { col, MeshBuilder } from '../world/meshbuilder.js';
import { TIDE } from '../environment/tide.js';

export const TOUR = { L: 10.4, beam: 3.4 };
const GUN = 1.45; // the cockpit's sides over the water (high enough that a roll doesn't put the sea over the hull's water cap)
export const CREW_AT = [0.2, 0.5, -3.4]; // the castaways-to-be, standing in the cockpit

export function modelTourBoat(b, { wreck = false } = {}) {
  const L = TOUR.L, HB = TOUR.beam / 2;
  const white = col('#efede6'), trim = col('#5a4c40'), deck = col('#d9d3c4'), glass = col('#1f2a33'), dark = col('#2b2622');
  const ring = col('#f4f2ec'), steel = col('#8b9094');
  const W = (t) => (t < 0.1 ? HB * (0.84 + t * 1.6) : t < 0.6 ? HB : HB * Math.sqrt(Math.max(0, 1 - ((t - 0.6) / 0.4) ** 2)));
  const H = (t) => GUN + 0.6 * Math.max(0, (t - 0.35) / 0.65) ** 1.4; // the sheer rising to a high bow
  hull(b, {
    L, stations: 18, w: W, h: H,
    k: (t) => -0.75 + 0.65 * Math.max(0, (t - 0.82) / 0.18) ** 2,
    stripeH: 0.12,
    colors: { bottom: col('#d6d2c8'), side: white, stripe: trim, rim: white, inner: white, floor: deck, transom: white },
  });
  const wAt = (z) => W(Math.max(0, Math.min(1, (z + L / 2) / L)));
  const hAt = (z) => H(Math.max(0, Math.min(1, (z + L / 2) / L)));
  // the cockpit's sole aft, low inside its high sides
  b.box(-HB + 0.15, 0.4, -L / 2 + 0.15, HB - 0.15, 0.5, -1.4, deck);
  // the cabin trunk forward: its sides 0.3 m in from the hull's, following it as it narrows to the bow in one
  // unbroken taper (no steps to see through), its top sloping down a little toward the bow; and the side decks
  // between it and the hull's edge, so there's no way down into the hull beside it
  const T0 = -1.4, T1 = 3.6, TY = 2.45, wT = (z) => wAt(z) - 0.3, yT = (z) => TY - (z - T0) * 0.06;
  for (let z = T0; z < T1 - 1e-6; z += 0.25) {
    const z1 = Math.min(T1, z + 0.25), w0 = wT(z), w1 = wT(z1), y0 = yT(z), y1 = yT(z1);
    b.quad([-w0, y0, z], [w0, y0, z], [w1, y1, z1], [-w1, y1, z1], white, [0, 1, 0]);
    for (const sg of [-1, 1]) {
      b.quad([sg * w0, hAt(z) - 0.06, z], [sg * w1, hAt(z1) - 0.06, z1], [sg * w1, y1, z1], [sg * w0, y0, z], white, [sg, 0, 0]);
      b.quad([sg * (w0 - 0.02), hAt(z) - 0.05, z], [sg * (wAt(z) - 0.02), hAt(z) - 0.05, z], [sg * (wAt(z1) - 0.02), hAt(z1) - 0.05, z1], [sg * (w1 - 0.02), hAt(z1) - 0.05, z1], deck, [0, 1, 0]);
    }
  }
  const wT1 = wT(T1), yT1 = yT(T1);
  b.quad([-wT1, hAt(T1) - 0.05, T1], [wT1, hAt(T1) - 0.05, T1], [wT1, yT1, T1], [-wT1, yT1, T1], white, [0, 0, 1]); // (its front)
  // the foredeck from the trunk to the bow
  for (let z = T1; z < L / 2 - 0.05; z += 0.4) {
    const z1 = Math.min(L / 2, z + 0.4), w0 = Math.max(0.03, wAt(z) - 0.04), w1 = Math.max(0.03, wAt(z1) - 0.04);
    b.quad([-w0, hAt(z) - 0.04, z], [w0, hAt(z) - 0.04, z], [w1, hAt(z1) - 0.04, z1], [-w1, hAt(z1) - 0.04, z1], white, [0, 1, 0]);
  }
  // windows down the trunk: two big squares by the bridge, then portholes, each set flush into its side where it is
  // (a thin pane just proud of it, so no white shows round or through them)
  for (const sg of [-1, 1]) {
    const pane = (z0, z1, y0, y1) => {
      const a = sg * (wT(z0) + 0.012), c = sg * (wT(z1) + 0.012);
      b.quad([a, y0, z0], [c, y0, z1], [c, y1, z1], [a, y1, z0], glass, [sg, 0, 0]);
    };
    for (const z of [-0.6, 0.4]) pane(z, z + 0.7, 1.82, 2.2);
    for (const z of [1.7, 2.5, 3.2]) pane(z, z + 0.22, 1.92, 2.12);
    const x = sg * (wT(1.25) + 0.01);
    // the life ring on the trunk's side, by the bridge, all white
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, cy = 1.98, cz = 1.25;
      b.box(x + sg * 0.03 - 0.04, cy + Math.sin(a) * 0.28 - 0.06, cz + Math.cos(a) * 0.28 - 0.06, x + sg * 0.03 + 0.04, cy + Math.sin(a) * 0.28 + 0.06, cz + Math.cos(a) * 0.28 + 0.06, k % 2 ? ring : col('#d9d6cf'));
    }
  }
  // the bridge: raised at the trunk's after end, open aft to the cockpit, a rounded windscreen over it
  const B0 = -1.4, B1 = 0.2, BY = 3.15;
  b.box(-1.3, TY, B0, 1.3, BY - 0.4, B1, white);
  b.box(-1.25, BY - 0.4, B1 - 0.15, 1.25, BY, B1 - 0.05, glass); // its windscreen
  // the hood stands on side windows and white corner posts (not floating over the bridge)
  for (const sg of [-1, 1]) {
    b.box(sg * 1.28 - 0.02, BY - 0.42, B0 + 0.35, sg * 1.28 + 0.02, BY + 0.02, B1 - 0.15, glass);
    for (const z of [B0 + 0.3, B1 - 0.1]) b.box(sg * 1.27 - 0.06, BY - 0.42, z - 0.06, sg * 1.27 + 0.06, BY + 0.04, z + 0.06, white);
  }
  for (let k = 0; k <= 6; k++) { // the rounded hood over it, in steps
    const a = (k / 6) * Math.PI, x0 = -Math.cos(a) * 1.3, y = BY + Math.sin(a) * 0.35;
    if (k < 6) { const a1 = ((k + 1) / 6) * Math.PI; b.quad([x0, y, B0 + 0.3], [x0, y, B1], [-Math.cos(a1) * 1.3, BY + Math.sin(a1) * 0.35, B1], [-Math.cos(a1) * 1.3, BY + Math.sin(a1) * 0.35, B0 + 0.3], white, [-Math.cos((a + a1) / 2), Math.sin((a + a1) / 2), 0]); }
  }
  b.box(-1.2, 0.5, B0 - 0.02, 1.2, TY - 0.05, B0 + 0.02, dark); // the way down into the cabin, from the cockpit
  b.box(-0.35, BY - 0.4, -0.5, 0.35, BY - 0.25, -0.2, steel); // the wheel's console
  b.rod([0.9, BY + 0.3, -0.9], [0.9, BY + 1.3, -0.9], 0.025, steel); // a whip aerial
  // the pair aboard, in the cockpit (not on the wreck: they're ashore by then)
  if (!wreck) b.withPlacement(CREW_AT[0], CREW_AT[1], CREW_AT[2], 0, () => castaways(b));
  if (wreck) {
    // stove in on the rocks: dark ragged holes low in her side, one forward, one amidships, the planking splintered round them
    for (const sg of [-1, 1]) for (const [z, w, h] of [[2.6, 0.9, 0.5], [-0.8, 1.4, 0.35]]) {
      const x = sg * (wAt(z) + 0.02), y = 0.55;
      for (let k = 0; k < 7; k++) {
        const z0 = z - w / 2 + (k / 7) * w, z1 = z0 + w / 7, j0 = (k * 37 % 5) / 10, j1 = ((k + 1) * 37 % 5) / 10;
        b.quad([x, y - h * (0.5 + j0 * 0.4), z0], [x, y - h * (0.5 + j1 * 0.4), z1], [x, y + h * (0.5 + j1 * 0.6), z1], [x, y + h * (0.5 + j0 * 0.6), z0], dark, [sg, 0, 0]);
      }
    }
  }
  return {
    sternZ: -L / 2, gunwale: GUN, noOutboard: true, standing: true,
    driver: [0, BY - 0.4, -0.75], passenger: [-0.9, 0.5, -3.2],
    eye: [0.2, BY + 1.3, -0.9], // up at the wheel, under the hood's back edge
    lights: [[-1.3, BY - 0.3, B1], [1.3, BY - 0.3, B1]],
  };
}

// the two aboard (castaways to be): a lanky first mate in a red shirt and a white bucket hat, and his stout captain
// in a blue shirt and a black peaked cap over white hair. castaway(b, who, sit) builds one ('mate' or 'captain') into b at its placement,
// on his feet or sitting (hips 0.45 m up, as on a log), at the origin, facing +z; castaways(b) the pair side by
// side, standing. castawayGeometry(who, sit) and castawaysGeometry(): the same on their own (shared, never disposed)
const PEOPLE = {
  mate: {
    w: 0.34, d: 0.2, leg: 0.88, body: 0.62, shirt: '#c8312b', trousers: '#ece8dc', hair: '#3a2a1c',
    hat: (b, y) => { const c = col('#f2efe6'); b.box(-0.2, y, -0.2, 0.2, y + 0.04, 0.2, c); b.box(-0.13, y + 0.04, -0.13, 0.13, y + 0.16, 0.13, c); },
  },
  captain: {
    w: 0.56, d: 0.36, leg: 0.78, body: 0.66, shirt: '#2f5f9e', trousers: '#b9a77e', hair: '#ecebe6', // (white-haired)
    hat: (b, y) => { const k = col('#1b1b1d'); b.box(-0.14, y, -0.14, 0.14, y + 0.1, 0.14, k); b.box(-0.16, y + 0.1, -0.16, 0.16, y + 0.16, 0.16, k); b.box(-0.12, y, 0.12, 0.12, y + 0.03, 0.26, k); },
  },
};
export function castaway(b, who, sit = false) {
  const { w, d, leg, body, hat } = PEOPLE[who], shirt = col(PEOPLE[who].shirt), trousers = col(PEOPLE[who].trousers);
  const skin = col('#d9a77f'), hair = col(PEOPLE[who].hair);
  const hip = sit ? 0.45 : leg;
  for (const sg of [-1, 1]) {
    const x = sg * w * 0.28;
    if (sit) {
      b.box(x - 0.08, hip - 0.08, -0.05, x + 0.08, hip + 0.08, 0.45, trousers); // thighs, out in front
      b.box(x - 0.08, 0, 0.32, x + 0.08, hip - 0.04, 0.48, trousers); // shins, down to the sand
    } else b.box(x - 0.08, 0, -0.08, x + 0.08, leg, 0.08, trousers);
  }
  b.box(-w / 2, hip, -d / 2, w / 2, hip + body, d / 2, shirt); // body
  for (const sg of [-1, 1]) {
    const x = sg * (w / 2 + 0.06);
    if (sit) { // forearms out toward the fire, warming their hands
      b.box(x - 0.06, hip + body * 0.45, -0.06, x + 0.06, hip + body, 0.06, shirt);
      b.box(x - 0.06, hip + body * 0.45, 0, x + 0.06, hip + body * 0.45 + 0.12, 0.38, shirt);
      b.box(x - 0.05, hip + body * 0.45, 0.38, x + 0.05, hip + body * 0.45 + 0.1, 0.48, skin);
    } else {
      b.box(x - 0.06, hip + body * 0.3, -0.06, x + 0.06, hip + body, 0.06, shirt);
      b.box(x - 0.05, hip + body * 0.18, -0.05, x + 0.05, hip + body * 0.3, 0.05, skin);
    }
  }
  const hy = hip + body + 0.04;
  b.box(-0.11, hy, -0.11, 0.11, hy + 0.26, 0.11, skin); // head
  b.box(-0.115, hy + 0.12, -0.115, 0.115, hy + 0.27, -0.05, hair);
  for (const sg of [-1, 1]) b.box(sg * 0.112 - 0.012, hy + 0.1, -0.11, sg * 0.1 + 0.018, hy + 0.24, 0.03, hair); // (and over the ears, under the hat)
  hat(b, hy + 0.24);
}

export function castaways(b) {
  b.withPlacement(-0.55, 0, 0, 0, () => castaway(b, 'mate'));
  b.withPlacement(0.55, 0, 0, 0, () => castaway(b, 'captain'));
}

const castGeos = new Map();
export function castawaysGeometry() {
  if (!castGeos.has('pair')) { const b = new MeshBuilder(false); castaways(b); castGeos.set('pair', b.build()); }
  return castGeos.get('pair');
}
export function castawayGeometry(who, sit) {
  const k = `${who}${sit ? '-sit' : ''}`;
  if (!castGeos.has(k)) { const b = new MeshBuilder(false); castaway(b, who, sit); castGeos.set(k, b.build()); }
  return castGeos.get(k);
}

/** the wreck's geometry (shared, never disposed): the boat stove in */
let wreckGeo = null;
export function wreckGeometry() {
  if (!wreckGeo) { const b = new MeshBuilder(false); modelTourBoat(b, { wreck: true }); wreckGeo = b.build(); }
  return wreckGeo;
}

// ---- its quirk (E): a flare, and the signal fire ----
// E fires a red parachute flare straight up (about 60 m), where it hangs, burning, and drifts down on the wind;
// and lights a signal fire in an iron pan in the cockpit, thick smoke going up for half a minute. E again fires
// another once the first is out. Others see both (net/fx.js, key r).
const FIRE_T = 30, FLARE_T = 11, FIRE_AT = [0, 0.5, -3.4]; // s the fire burns, s a flare burns; the pan, aboard

/** a flare in the air: a glowing red ball (and a light under a parachute), its smoke trail behind */
export class Flare {
  constructor(g) {
    this.g = g;
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff4a2a, fog: false }));
    this.glow = new THREE.PointLight(0xff5533, 0, 260, 1.4);
    this.ball.add(this.glow);
    this.t = -1;
  }

  /** up from (x, y, z) */
  fire(x, y, z) {
    this.t = 0; this.x0 = x; this.y0 = y; this.z0 = z;
    this.g.scene.add(this.ball);
    this.g.audio.whoosh();
  }

  get on() { return this.t >= 0 && this.t < FLARE_T; }

  /** where it is at t s after firing: up fast, then hanging and drifting down slowly */
  at(t) {
    const up = Math.min(t, 2.2), y = this.y0 + 30 * up - 6.8 * up * up + (t > 2.2 ? -1.8 * (t - 2.2) : 0);
    return [this.x0 + t * 1.2, y, this.z0 + t * 0.5];
  }

  /** set from a time (another player's: their seconds since firing) */
  show(t, x0, y0, z0) {
    if (this.t < 0 || Math.abs(x0 - this.x0) > 1 || Math.abs(z0 - this.z0) > 1) { this.x0 = x0; this.y0 = y0; this.z0 = z0; if (!this.ball.parent) this.g.scene.add(this.ball); }
    this.t = t;
  }

  update(dt) {
    if (this.t < 0) return;
    this.t += dt;
    if (this.t >= FLARE_T) { this.t = -1; this.ball.removeFromParent(); this.glow.intensity = 0; return; }
    const [x, y, z] = this.at(this.t);
    this.ball.position.set(x, y, z);
    const flick = 0.75 + 0.25 * Math.sin(this.t * 31) * Math.sin(this.t * 17);
    this.glow.intensity = 60 * flick * Math.min(1, (FLARE_T - this.t) / 1.5);
    this.ball.scale.setScalar(0.8 + 0.4 * flick);
    if (Math.random() < dt * 25) this.g.spray.spawn(x, y - 0.4, z, (Math.random() - 0.5) * 0.6, -0.4, (Math.random() - 0.5) * 0.6, 1.8, 0.7);
  }

  dispose() { this.ball.removeFromParent(); this.ball.geometry.dispose(); this.ball.material.dispose(); }
}

/** the signal fire in its pan: flickering flames (shared geometry) on a boat's tilt group, smoke going up */
export class SignalFire {
  constructor(g, tilt) {
    this.g = g;
    const grp = new THREE.Group(), pan = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.32, 0.25, 10), new THREE.MeshLambertMaterial({ color: 0x2a2624 }));
    pan.position.y = 0.12;
    grp.add(pan);
    this.flames = [0xff6a1a, 0xffb02e, 0xff3d12].map((c, i) => {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.28 - i * 0.05, 0.9 - i * 0.15, 7), new THREE.MeshBasicMaterial({ color: c }));
      f.position.set((i - 1) * 0.12, 0.6, (i % 2) * 0.1 - 0.05);
      grp.add(f);
      return f;
    });
    grp.position.set(...FIRE_AT);
    grp.visible = false;
    tilt.add(grp);
    this.grp = grp; this.tilt = tilt;
    this.t = 0;
  }

  set on(v) { this.grp.visible = v; }
  get on() { return this.grp.visible; }

  update(dt) {
    if (!this.grp.visible) return;
    this.t += dt;
    this.flames.forEach((f, i) => { const k = 0.8 + 0.3 * Math.sin(this.t * (11 + i * 4) + i * 2); f.scale.set(1, k, 1); });
    this.tilt.updateMatrixWorld(true);
    this.g.funnelSmoke.emit(this.tilt, [[FIRE_AT[0], FIRE_AT[1] + 1.2, FIRE_AT[2]]], 2.5, dt, 0, 0);
  }

  dispose() {
    this.grp.removeFromParent();
    this.grp.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  }
}

export class FlareFire {
  constructor(g, p) {
    this.g = g;
    this.flare = new Flare(g);
    this.fire = new SignalFire(g, p.tilt);
    this.fireT = 0;
  }

  get msg() {
    if (this.flare.on) return '';
    return this.fire.on ? 'E: another flare' : 'E: a flare, and the signal fire';
  }

  trigger(p) {
    if (this.flare.on) return;
    this.flare.fire(p.x, TIDE.h + 3, p.z);
    if (!this.fire.on) { this.fire.on = true; this.g.ui.toast('Flare away, and the signal fire lit: someone must see that', 2400); }
    this.fireT = FIRE_T;
  }

  update(dt) {
    this.flare.update(dt);
    if (this.fire.on) {
      this.fire.update(dt);
      if ((this.fireT -= dt) <= 0) this.fire.on = false;
    }
  }

  /** what others see: [fire on (0 / 1), and the flare's seconds since firing, x, y, z where it went up], or null */
  get net() {
    if (!this.fire.on && !this.flare.on) return null;
    const r1 = (v) => Math.round(v * 10) / 10, F = this.flare;
    return F.on ? [this.fire.on ? 1 : 0, r1(F.t), r1(F.x0), r1(F.y0), r1(F.z0)] : [this.fire.on ? 1 : 0];
  }

  dispose() { this.flare.dispose(); this.fire.dispose(); }
}
