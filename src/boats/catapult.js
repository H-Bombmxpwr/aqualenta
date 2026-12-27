// What moves on a carrier's deck to fling its fighter off and to catch it again: the bow catapult's shuttle in its
// track, the blast shield behind it, the crew who work it, and the four arrestor wires across the landing deck.
// It's a part of every carrier (carrierModel.js: carrierMovers); the fighter works the one it's on (jet.js).
//
// A launch, by the clock from when you press E (CAT): the plane rolls up the last few metres to the shuttle, two men
// in green couple it on and run clear, the shield comes up, the officer in yellow whirls an arm for full power, then
// drops to a knee and points down the deck, and it's gone, the shuttle with it. That comes back by itself afterwards.
// A landing: the hook takes a wire, which runs out behind it in a long V, lets go once it's stopped, and winds back in.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';

/** s from E: rolled up to the shuttle, coupled on, full power, and the shot; BACK: m it starts behind the shuttle */
export const CAT = { up: 1.3, coupled: 1.7, power: 3, shot: 5, BACK: 3 };
const NOSE = 5.35; // m from the plane's middle forward to its launch bar
const SHIELD = { back: 11, w: 5, len: 4.2, up: 0.87 }; // the blast shield: m behind the plane, half width, length, rad raised
const RETURN = 24, WIND = 70; // m/s: the shuttle coming back up its track, and a wire winding in
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), toward = (a, b, d) => a + clamp(b - a, -d, d);
const smooth = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

const STEEL = col('#8a9097'), DARK = col('#3b4046'), BLACK = col('#17181a'), YELLOW = col('#e8c330'), GREEN = col('#3a9a46');
const SKIN = col('#c99a76'), TROUSERS = col('#3a3d3f');

let GEO = null;
function geos() {
  if (GEO) return GEO;
  const part = (fn) => { const b = new MeshBuilder(false); fn(b); return b.build(); };
  const man = (c) => part((b) => {
    b.box(-0.22, 0, -0.14, -0.02, 0.85, 0.14, TROUSERS); b.box(0.02, 0, -0.14, 0.22, 0.85, 0.14, TROUSERS);
    b.box(-0.27, 0.82, -0.17, 0.27, 1.5, 0.17, c); b.box(-0.13, 1.5, -0.13, 0.13, 1.78, 0.13, SKIN);
    b.box(-0.16, 1.68, -0.16, 0.16, 1.85, 0.16, c); b.box(-0.2, 1.55, -0.07, 0.2, 1.72, 0.07, BLACK); // (the helmet and its ear defenders)
  });
  // an arm hanging down from the shoulder at the origin
  const arm = (c) => part((b) => { b.box(-0.07, -0.5, -0.07, 0.07, 0.05, 0.07, c); b.box(-0.06, -0.66, -0.06, 0.06, -0.5, 0.06, SKIN); });
  GEO = {
    shuttle: part((b) => { b.box(-0.55, 0.05, -0.9, 0.55, 0.22, 0.9, STEEL); b.box(-0.16, 0.22, -0.2, 0.16, 0.46, 0.35, DARK); b.box(-0.34, 0.225, -0.8, -0.2, 0.235, 0.8, YELLOW); b.box(0.2, 0.225, -0.8, 0.34, 0.235, 0.8, YELLOW); }),
    // the shield: three plates side by side on a hinge at the origin, lying back along -z, struts under them
    shield: part((b) => {
      const { w, len } = SHIELD, p = (2 * w) / 3;
      for (let k = 0; k < 3; k++) {
        const x0 = -w + k * p + 0.06, x1 = x0 + p - 0.12;
        b.box(x0, 0, -len, x1, 0.12, 0, STEEL, { bottom: true, top: shade(STEEL, 0.86) });
        for (let z = -len + 0.5; z < -0.3; z += 0.75) b.box(x0 + 0.15, 0.12, z, x1 - 0.15, 0.15, z + 0.12, DARK); // (its cooling ribs)
        b.box((x0 + x1) / 2 - 0.1, -0.25, -len + 0.5, (x0 + x1) / 2 + 0.1, 0, -0.2, DARK, { bottom: true });
      }
    }),
    wire: new THREE.BoxGeometry(0.09, 0.09, 1).translate(0, 0, 0.5), // (its length set by its scale)
    green: man(GREEN), yellow: man(YELLOW), greenArm: arm(GREEN), yellowArm: arm(YELLOW),
  };
  return GEO;
}
const WIRE_MAT = new THREE.MeshLambertMaterial({ color: 0x2c2f33 });

/** root: the ship's tilt. C: { deckY, cat: { x, z0, z1 }, wires: [[left end], [right end]] (x, z) } */
export class DeckGear {
  constructor(root, mat, C) {
    const G = geos(), { x, z0 } = C.cat;
    this.C = C;
    this.root = new THREE.Group();
    this.root.position.y = C.deckY;
    root.add(this.root);
    const add = (geo, m = mat, to = this.root) => { const o = new THREE.Mesh(geo, m); o.userData.shared = true; to.add(o); return o; };
    this.home = z0 + NOSE;
    this.shuttle = add(G.shuttle);
    this.shuttle.position.set(x, 0, this.home);
    this.shield = add(G.shield);
    this.shield.position.set(x, 0.03, z0 - SHIELD.back);
    this.shield.castShadow = true;
    this.wires = C.wires.map(([a, b]) => {
      const w = { a: new THREE.Vector3(a[0], 0.14, a[1]), b: new THREE.Vector3(b[0], 0.14, b[1]), parts: [add(G.wire, WIRE_MAT), add(G.wire, WIRE_MAT)], out: 0 };
      w.mid = w.a.clone().lerp(w.b, 0.5); w.at = w.mid.clone();
      return w;
    });
    const man = (kind, px, pz, yaw) => {
      const r = new THREE.Group(), arms = [-1, 1].map((s) => { const a = add(G[kind + 'Arm'], mat, r); a.position.set(s * 0.34, 1.42, 0); return a; });
      add(G[kind], mat, r).castShadow = true;
      r.position.set(px, 0, pz); r.rotation.y = yaw;
      this.root.add(r);
      return { r, arms };
    };
    this.couplers = [-1, 1].map((s) => ({ s, ...man('green', x + s * 8.6, z0 + 1, -s * Math.PI / 2) }));
    this.shooter = man('yellow', x + 8.4, z0 + 13, -Math.PI / 2 - 0.5);
    this.director = man('yellow', x - 8.2, z0 + 12, Math.PI / 2 + 0.6);
    this.t = -1; // s into a launch, or -1
    this.after = 0; // s since the shot
    this.time = 0;
    for (const w of this.wires) this._string(w);
  }

  /** each frame of a launch: t s into it, the plane's middle at z along the deck */
  launch(t, z) {
    this.t = t; this.after = 0;
    if (t >= CAT.coupled) this.shuttle.position.z = clamp(z + NOSE, this.home, this.C.cat.z1 + NOSE);
  }

  /** the hook, at (x, z) on the deck, has taken the nearest wire ahead of it: which that is */
  take(x, z) {
    const w = this.wires.find((q) => q.mid.z >= z - 1) || this.wires[this.wires.length - 1];
    this.caught = w;
    this.pull(x, z);
  }

  /** that wire run out to the hook, at (x, z) */
  pull(x, z) {
    const w = this.caught;
    if (w && z > w.mid.z) { w.at.set(x, 0.45, z); this._string(w); }
  }

  /** stopped: the hook lets the wire go, and it winds itself in */
  release() { this.caught = null; }

  // its two halves drawn from its ends to where it's held
  _string(w) {
    for (const [k, e] of [w.a, w.b].entries()) {
      const m = w.parts[k];
      m.position.copy(e);
      m.scale.z = e.distanceTo(w.at);
      m.rotation.set(-Math.asin((w.at.y - e.y) / m.scale.z), Math.atan2(w.at.x - e.x, w.at.z - e.z), 0, 'YXZ');
    }
  }

  update(dt) {
    this.time += dt;
    const { cat } = this.C, t = this.t, on = t >= 0;
    if (on && t >= CAT.shot && (this.after += dt) > 2.5) this.t = -1; // (over: the plane's long gone)
    // the shield: up before full power, down again a moment after the shot
    const up = on && t > CAT.coupled - 0.6 && this.after < 1.6 ? SHIELD.up : 0;
    this.shield.rotation.x = toward(this.shield.rotation.x, up, dt * 0.8);
    if (!on && this.shuttle.position.z > this.home) this.shuttle.position.z = toward(this.shuttle.position.z, this.home, dt * RETURN);
    for (const w of this.wires) {
      if (w === this.caught) continue;
      const d = w.at.distanceTo(w.mid);
      if (d < 0.01) continue;
      w.at.lerp(w.mid, Math.min(1, (dt * WIND) / d));
      this._string(w);
    }
    this._crew(on ? t : -1, dt, cat);
  }

  _crew(t, dt, { x, z0 }) {
    const breathe = Math.sin(this.time * 1.7) * 0.05;
    // the two in green: crouched at the nose wheel to couple it on, then away clear of the wings, and down
    for (const { s, r, arms } of this.couplers) {
      const inn = t < 0 ? 0 : smooth((t + 0.2) / 0.7) * (1 - smooth((t - CAT.coupled) / 1.3)), run = inn > 0.02 && inn < 0.98;
      r.position.set(x + s * (8.6 - 7.7 * inn), run ? Math.abs(Math.sin(this.time * 11)) * 0.06 : 0, z0 + 1 + inn * 4.6);
      r.rotation.y = -s * Math.PI / 2 + (run && t > CAT.coupled ? Math.PI : 0);
      r.scale.y = inn >= 0.98 ? 0.66 : toward(r.scale.y, t > CAT.power && t < CAT.shot + 2 ? 0.66 : 1, dt * 2);
      arms.forEach((a, k) => { a.rotation.x = run ? Math.sin(this.time * 11 + k * Math.PI) * 0.8 : inn >= 0.98 ? -1.3 : breathe; });
    }
    // the one on the plane's right brings it up to the shuttle with both arms, then holds up two fists: stop
    const D = this.director.arms, come = t >= 0 && t < CAT.up;
    D.forEach((a, k) => { a.rotation.x = toward(a.rotation.x, come ? -2.4 + Math.sin(this.time * 7) * 0.5 : t >= CAT.up && t < CAT.power ? -2.9 : breathe * (k ? 1 : -1), dt * 9); });
    // the shooter: an arm whirled overhead for full power; a knee, and the arm brought down to point along the deck
    const S = this.shooter, [idle, sign] = S.arms, point = t > CAT.shot - 0.7 && t < CAT.shot + 1.6, whirl = t >= CAT.power && !point;
    idle.rotation.x = breathe;
    sign.rotation.x = toward(sign.rotation.x, whirl ? -2.9 + Math.sin(this.time * 14) * 0.3 : point ? -1.5 : breathe, dt * 9);
    sign.rotation.z = whirl ? Math.cos(this.time * 14) * 0.3 : 0;
    S.r.scale.y = toward(S.r.scale.y, point ? 0.68 : 1, dt * 2.2);
    S.r.rotation.y = toward(S.r.rotation.y, point ? 0 : -Math.PI / 2 - 0.5, dt * 5); // (facing the plane, then the bow)
  }

  dispose() { this.root.parent?.remove(this.root); } // (its shapes are shared by every carrier)
}
