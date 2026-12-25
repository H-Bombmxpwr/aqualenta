// The cruise ship's helicopter: it sits on the helipad on the foredeck, and E
// sends it up for a lap round the ship. The rotors spool up, it lifts off,
// climbs out ahead, flies one wide circuit (an ellipse round the ship, banking
// into the turn), comes back over the bow and settles on the pad again, the
// rotors winding down. It flies in the ship's own frame, so it keeps station
// with the ship however you steer. E while it's up sounds the ship's horn.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { HELI } from './cruiseShip.js';
import { navLights } from './navLights.js';

/** a small white-and-red helicopter, nose +z, skids at y = 0; the main rotor hub at ROTOR */
export const ROTOR = [0, 3.15, 0.3], TAIL = [-0.32, 2.3, -7.6];
/** pal: { body, trim } for another livery (the sea helicopter's escorts) */
export function modelHeli(b, pal = null) {
  const white = col(pal ? pal.body : '#f2f0ea'), red = col(pal ? pal.trim : '#c0302a'), glass = col('#2a3f55'), dark = col('#222428'), grey = col('#8a8f96');
  // the cabin: a box with a rounded glass nose
  b.box(-1, 0.75, -1.6, 1, 2.55, 1.6, white, { top: shade(white, 0.95) });
  b.box(-1.01, 1.25, -1.2, 1.01, 1.55, 1.4, red); // the stripe
  b.cyl(0, 2.1, 0.75, 2.45, 0.95, 0.8, 10, glass); // the nose
  b.box(-1.02, 1.7, -0.6, 1.02, 2.3, 1.0, glass); // the side windows
  b.box(-0.5, 2.55, -1.2, 0.5, 3.05, 0.9, shade(white, 0.9)); // the engine
  // the tail boom, the fin and its stabiliser
  b.rod([0, 1.9, -1.6], [0, 2.2, -7.4], 0.32, white);
  b.box(-0.06, 2.0, -7.9, 0.06, 3.6, -7.0, red);
  b.box(-1.0, 2.05, -7.2, 1.0, 2.15, -6.6, white);
  // the skids
  for (const sg of [-1, 1]) {
    b.rod([sg * 0.95, 0.08, -1.8], [sg * 0.95, 0.08, 2.0], 0.07, grey);
    b.rod([sg * 0.95, 0.1, -1.0], [sg * 0.75, 0.8, -1.0], 0.06, grey);
    b.rod([sg * 0.95, 0.1, 1.0], [sg * 0.75, 0.8, 1.0], 0.06, grey);
  }
  b.cyl(ROTOR[0], ROTOR[2], 3.05, ROTOR[1], 0.18, 0.18, 8, dark); // the mast
}
export function modelRotor(b, r, w) {
  const dark = col('#2a2c30');
  b.box(-r, -0.04, -w, r, 0.04, w, dark);
  b.box(-w, -0.04, -r, w, 0.04, r, dark);
}

let GEO = null;
/** the helicopter's body and rotors, built once and shared (another player's ship flies one too: net/fx.js) */
export function geos() {
  if (GEO) return GEO;
  const hb = new MeshBuilder(false); modelHeli(hb);
  const mb = new MeshBuilder(false); modelRotor(mb, 5.4, 0.16);
  const tb = new MeshBuilder(false); modelRotor(tb, 0.9, 0.07);
  GEO = { body: hb.build(), main: mb.build(), tail: tb.build() };
  return GEO;
}

// the flight, by phase: [name, seconds]
const PLAN = [['spool', 2.5], ['lift', 4], ['out', 5], ['lap', 24], ['back', 5], ['down', 5], ['wind', 3]];
const LAP = { a: 75, c: 140, h: 42 }; // the circuit's half width (x), half length (z) and height over the pad

export class CruiseHeli {
  constructor(g, p) {
    this.g = g;
    const G = geos();
    this.root = new THREE.Group();
    const body = new THREE.Mesh(G.body, g.boatMat);
    body.castShadow = true;
    this.main = new THREE.Mesh(G.main, g.boatMat);
    this.main.position.set(...ROTOR);
    this.tail = new THREE.Mesh(G.tail, g.boatMat);
    this.tail.position.set(...TAIL);
    this.tail.rotation.z = Math.PI / 2;
    for (const m of [body, this.main, this.tail]) m.userData.shared = true; // (cached: never disposed with the ship)
    this.root.add(body, this.main, this.tail);
    p.tilt.add(this.root);
    // its lights: red to port, green to starboard, white at the tail, a red beacon on top and a strobe below
    this.lights = navLights(this.root, [
      { kind: 'red', at: [1.05, 1.45, 0.6] }, { kind: 'green', at: [-1.05, 1.45, 0.6] },
      { kind: 'white', at: [0, 2.3, -7.95] }, { kind: 'beacon', at: [0, 3.1, -1.0], size: 0.14 }, { kind: 'strobe', at: [0, 0.7, -0.4] },
    ]);
    this.pad = new THREE.Vector3(0, HELI.y, HELI.z - 1);
    this.phase = -1; // parked
    this.t = 0;
    this.spin = 0; // rotor speed 0..1
    this.pos = this.pad.clone();
    this.prev = this.pad.clone();
    this._place(0);
  }

  get msg() { return null; }

  /** up and away (not spooling on the pad): where it is in the world, for the cinematic camera; else null */
  subject(dt) {
    if (this.phase < 1 || this.phase > 5) return null; // (spooling up or winding down on the pad: the ship's the subject)
    const w = this._w || (this._w = new THREE.Vector3()), d = this._wd || (this._wd = new THREE.Vector3());
    this.root.getWorldPosition(w);
    this.root.getWorldDirection(d);
    const prev = this._wp || (this._wp = w.clone());
    const v = { x: w.x, y: w.y, z: w.z, heading: Math.atan2(d.x, d.z), vx: (w.x - prev.x) / Math.max(dt, 1e-3), vz: (w.z - prev.z) / Math.max(dt, 1e-3) };
    prev.copy(w);
    return v;
  }

  trigger(p) {
    const g = this.g;
    if (this.phase >= 0) {
      // already up: the horn, as before
      g.audio.horn(true); g.mp.event('fog');
      g.traffic.clearWay(p, { radius: 330, cone: true, hold: 9, shift: 7 });
      return g.ui.toast('BWAAAH');
    }
    this.phase = 0; this.t = 0;
    g.audio.whoosh();
    g.ui.toast('🚁 The helicopter’s rotors spool up: it’s off for a lap round the ship', 3200);
  }

  /** where it is in the ship's frame, phase p at fraction f */
  _at(name, f) {
    const P = this.pad, top = P.y + LAP.h, e = f * f * (3 - 2 * f);
    const lapStart = new THREE.Vector3(0, top, LAP.c);
    switch (name) {
      case 'spool': return P.clone();
      case 'lift': return new THREE.Vector3(0, P.y + 28 * e, P.z + 6 * e);
      case 'out': return new THREE.Vector3(0, P.y + 28 + (LAP.h - 28) * e, P.z + 6 + (LAP.c - P.z - 6) * e);
      case 'lap': {
        // once round the ellipse, from the bow, over to port first
        const a = Math.PI / 2 + f * Math.PI * 2;
        return new THREE.Vector3(Math.cos(a) * LAP.a, top + Math.sin(f * Math.PI) * 8, Math.sin(a) * LAP.c);
      }
      case 'back': return lapStart.clone().lerp(new THREE.Vector3(0, P.y + 20, P.z + 4), e);
      case 'down': return new THREE.Vector3(0, P.y + 20 * (1 - e), P.z + 4 * (1 - e));
      default: return P.clone();
    }
  }

  update(dt) {
    if (this.phase >= 0) {
      const [name, secs] = PLAN[this.phase];
      this.t += dt;
      const f = Math.min(1, this.t / secs);
      this.prev.copy(this.pos);
      this.pos.copy(this._at(name, f));
      this.spin = name === 'spool' ? f : name === 'wind' ? 1 - f : 1;
      if (f >= 1) {
        this.t = 0;
        this.phase++;
        if (this.phase >= PLAN.length) { this.phase = -1; this.spin = 0; this.pos.copy(this.pad); this.g.ui.toast('🚁 Back on the pad', 2000); }
      }
    }
    this._place(dt);
    this.lights.update(dt, this.g.atmosphere ? this.g.atmosphere.night || 0 : 0);
  }

  _place(dt) {
    const r = this.root;
    r.position.copy(this.pos);
    // face where it's going, nose down a little with speed, banked into the turn
    const vx = this.pos.x - this.prev.x, vz = this.pos.z - this.prev.z, sp = Math.hypot(vx, vz) / Math.max(dt, 1e-3);
    if (sp > 0.5) {
      const yaw = Math.atan2(vx, vz);
      const turn = Math.atan2(Math.sin(yaw - (this.yaw ?? yaw)), Math.cos(yaw - (this.yaw ?? yaw))) / Math.max(dt, 1e-3);
      this.yaw = yaw;
      r.rotation.set(Math.min(0.25, sp * 0.008), yaw, Math.max(-0.45, Math.min(0.45, -turn * 0.6)), 'YXZ');
    } else {
      // hovering straight up or down, or sat on the pad: level, facing as it was
      r.rotation.set(0, this.yaw ?? 0, 0);
    }
    this.main.rotation.y += dt * 28 * this.spin;
    this.tail.rotation.x += dt * 60 * this.spin;
  }

  dispose(p) {
    this.lights.dispose();
    if (this.root.parent) this.root.parent.remove(this.root);
  }
}
