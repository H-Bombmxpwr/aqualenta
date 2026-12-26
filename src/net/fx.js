// What a boat's E (and a police chase) shows, for everyone in a shared world: localFx reads it off your own boat
// in a few small numbers, net.js sends them whenever they change (every packet while something moves: a skier,
// the cruise ship's helicopter, the police after you), and RemoteFx shows them on another player's boat. One-off
// sounds (a horn, the foghorn) go as events (net.event) and are heard by whoever is near enough.
//
//   f  the galleon rolled over (radians)          s  lights: 1 beacons (the fireboat's), 2 police siren, 3 ambulance
//   j  the fireboat's cannons on: each one's aim  k  the water-skier: [x, z, heading, y]
//   c  the topo's cargo aboard (0 / 1)            h  the cruise ship's helicopter, in the ship's frame: [x, y, z, pitch, yaw, roll, rotor]
//   g  the gondolier singing (heard within 80 m)  p  the police boats after you: [[x, z, heading], ...]
//   a  the aircraft carrier left behind while its jet flies: [x, z, heading] (the jet itself is their boat)
import * as THREE from 'three';
import { PlayerBoat } from '../boats/player.js';
import { NOZZLE, AFT } from '../boats/fireboat.js';
import { geos as heliGeos, ROTOR, TAIL } from '../boats/cruiseHeli.js';
import { rocketTrim } from '../boats/jet.js';

const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
const HEAR = 600; // m: past this another player's siren or horn isn't heard
const SEE = 900; // m: past this their extras (the jets, the skier, the police after them) aren't drawn

/** your own boat's extras, as RemoteFx wants them; {} when there's nothing to show */
export function localFx(g) {
  const p = g.player, A = g.abilities, S = A.special, f = {};
  if (p.flip) f.f = r2(p.flip);
  if (A.siren) f.s = p.type === 'police' ? 2 : 3;
  else if (A.beacons) f.s = 1;
  if (p.type === 'fireboat' && S && S.on) f.j = S.jets.map((q) => r2(q.aim));
  if (A.skier) f.k = [r1(A.skier.x), r1(A.skier.z), r2(A.skier.heading), r2(A.skier.y)];
  if (p.cargo) f.c = p.cargo.visible ? 1 : 0;
  if (A.singing) f.g = 1;
  if (p.type === 'cruise' && S && S.phase >= 0) { const q = S.pos, o = S.root.rotation; f.h = [r1(q.x), r1(q.y), r1(q.z), r2(o.x), r2(o.y), r2(o.z), r2(S.spin)]; }
  const cops = g.pursuit && g.pursuit.cops;
  if (cops && cops.length) f.p = cops.slice(0, 7).map((c) => [r1(c.b.x), r1(c.b.z), r2(c.b.heading)]);
  const cb = g.carrierDeck && g.carrierDeck.base;
  if (cb) f.a = [r1(cb.x), r1(cb.z), r2(cb.h)];
  return f;
}
/** whether these extras move from packet to packet (then they're sent every packet, not just on a change) */
export const moving = (f) => !!(f.k || f.h || f.p || f.j);

/** another player's extras on their boat (r: their RemoteBoat) */
export class RemoteFx {
  constructor(g, r) {
    this.g = g;
    this.r = r;
    this.fx = {};
    this.boat = null; // (the boat the lights hang on: a new look builds a new one)
    this.lights = [];
    this.siren = null; this.sirenKind = 0;
    this.skier = null;
    this.heli = null;
    this.cops = []; // { b: PlayerBoat, lights: [sprite, sprite] }
    this.copSiren = null;
    this.carrier = null; // (a PlayerBoat: their parked carrier)
    this.t = 0;
  }

  set(fx) { this.fx = fx && typeof fx === 'object' ? fx : {}; }

  update(dt, cam) {
    const r = this.r, B = r.boat, f = this.fx;
    this.t += dt;
    if (B !== this.boat) { this._clearBoat(); this.boat = B; }
    const d = Math.hypot(cam.x - r.x, cam.z - r.z), near = d < SEE;
    B.flip = f.f || 0;
    if (B.cargo) B.cargo.visible = f.c !== 0;
    this._lights(B, f.s || 0, d);
    this._jets(dt, B, near && f.j);
    this._skier(dt, B, near && f.k);
    this._heli(dt, B, near && f.h);
    this._cops(dt, f.p || null, cam);
    this._sing(!!f.g && d < 80);
    this._carrier(dt, f.a || null);
    if (B.type === 'jet' && !B.canopy2) B.tilt.add((B.canopy2 = rocketTrim())); // (the canopy and markings the flight adds: jet.js)
  }

  // the flashing pods (and the siren, louder the closer it is)
  _lights(B, kind, d) {
    if (!kind) { this._lightsOff(); return; }
    if (!this.lights.length) {
      const pts = (B.info && B.info.lights) || [[0, 2, 0.5]];
      this.lights = pts.map((pt, k) => { const s = new THREE.Sprite(this.g.abilities.lightMats[k % 2].clone()); s.scale.setScalar(0.9); s.position.set(...pt); B.tilt.add(s); return s; });
    }
    const on = Math.floor(this.t * 6) % 2;
    this.lights.forEach((l, k) => { l.material.opacity = (k % 2) === on ? 1 : 0.1; });
    const want = kind >= 2 && d < HEAR ? kind : 0;
    if (want !== this.sirenKind) {
      if (this.siren) this.siren.stop();
      this.siren = want ? this.g.audio.siren(want === 2 ? 'wail' : 'hilo') : null;
      this.sirenKind = want;
    }
    if (this.siren && this.siren.setLevel) this.siren.setLevel(Math.max(0.05, Math.min(1, 35 / Math.max(10, d))));
  }

  _lightsOff() {
    for (const l of this.lights) { l.parent && l.parent.remove(l); l.material.dispose(); }
    this.lights = [];
    if (this.siren) this.siren.stop();
    this.siren = null; this.sirenKind = 0;
  }

  // the fireboat's two jets: the same arcs as on its own screen (spray.js), aimed as it says, unstopped by walls
  _jets(dt, B, aims) {
    if (!aims) return;
    const sp = this.g.spray, bx = Math.sin(B.heading), bz = Math.cos(B.heading);
    [NOZZLE, AFT].forEach((at, i) => {
      const a = aims[i] || 0, face = i ? Math.PI : 0;
      const fx = face ? -bx : bx, fz = face ? -bz : bz, rx = fz, rz = -fx;
      const ax = fx * Math.cos(a) + rx * Math.sin(a), az = fz * Math.cos(a) + rz * Math.sin(a);
      const D = i ? 24 : 30, T = 0.6 + D / 38, drag = 0.6, ny = at[1];
      const vh = (D * drag) / (1 - Math.exp(-drag * T)), vy = (0.2 - ny + 0.5 * 9.8 * T * T) / T;
      const nx = B.x + bx * at[2], nz = B.z + bz * at[2];
      for (let n = Math.round(dt * (i ? 70 : 90) + Math.random() * 0.5); n > 0; n--)
        sp.spawn(nx, ny, nz, ax * vh + B.vx, vy, az * vh + B.vz, T + 0.25, 0.45 + Math.random() * 0.4);
    });
  }

  // the water-skier behind the speedboat, and the tow line
  _skier(dt, B, k) {
    const g = this.g;
    if (!k) { if (this.skier) { g.scene.remove(this.skier.mesh, this.skier.rope); this.skier.rope.geometry.dispose(); this.skier = null; } return; }
    if (!this.skier) {
      const mesh = new THREE.Mesh(g.abilities.skierMesh.geometry, g.boatMat);
      const rope = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 1), g.abilities.rope.material);
      this.skier = { mesh, rope, x: k[0], z: k[1] };
      g.scene.add(mesh, rope);
    }
    const s = this.skier, e = Math.min(1, dt * 8);
    s.x += (k[0] - s.x) * e; s.z += (k[1] - s.z) * e;
    s.mesh.position.set(s.x, k[3], s.z);
    s.mesh.rotation.set(k[3] > -0.3 ? -0.35 : 0, k[2], 0, 'YXZ');
    const tow = (B.info && B.info.tow) || [0, 1.2, -B.L * 0.45];
    const tx = B.x + Math.sin(B.heading) * tow[2], tz = B.z + Math.cos(B.heading) * tow[2], ty = tow[1];
    const hx = s.x + Math.sin(k[2]) * 0.45, hz = s.z + Math.cos(k[2]) * 0.45, hy = k[3] + 1.05;
    s.rope.position.set((tx + hx) / 2, (ty + hy) / 2, (tz + hz) / 2);
    s.rope.scale.set(1, 1, Math.hypot(tx - hx, ty - hy, tz - hz));
    s.rope.lookAt(tx, ty, tz);
  }

  // the cruise ship's helicopter out on its lap
  _heli(dt, B, h) {
    if (!h) { if (this.heli) { this.heli.root.parent && this.heli.root.parent.remove(this.heli.root); this.heli = null; } return; }
    if (!this.heli) {
      const G = heliGeos(), root = new THREE.Group(), main = new THREE.Mesh(G.main, this.g.boatMat), tail = new THREE.Mesh(G.tail, this.g.boatMat);
      const body = new THREE.Mesh(G.body, this.g.boatMat);
      for (const m of [body, main, tail]) m.userData.shared = true;
      main.position.set(...ROTOR); tail.position.set(...TAIL);
      root.add(body, main, tail);
      this.heli = { root, main, tail };
    }
    const H = this.heli;
    if (H.root.parent !== B.tilt) B.tilt.add(H.root);
    H.root.position.set(h[0], h[1], h[2]);
    H.root.rotation.set(h[3], h[4], h[5], 'YXZ');
    H.main.rotation.y += dt * 28 * h[6];
    H.tail.rotation.x += dt * 60 * h[6];
  }

  // the police boats chasing them: lit up, and their siren heard if you're near
  _cops(dt, list, cam) {
    const g = this.g, want = list ? list.length : 0;
    while (this.cops.length > want) {
      const c = this.cops.pop();
      g.scene.remove(c.b.root);
      c.b.root.traverse((o) => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); });
    }
    let nearest = Infinity;
    for (let i = 0; i < want; i++) {
      const [x, z, h] = list[i];
      let c = this.cops[i];
      if (!c) {
        const b = new PlayerBoat(g.scene, g.boatMat, 'police');
        b.isPlayer = false;
        const lights = [[-0.28, 1.97, 0.55], [0.28, 1.97, 0.55]].map((pt, k) => { const s = new THREE.Sprite(g.abilities.lightMats[k].clone()); s.scale.setScalar(0.9); s.position.set(...pt); b.tilt.add(s); return s; });
        c = this.cops[i] = { b, lights };
        Object.assign(b, { x, z, heading: h });
      }
      const b = c.b, e = Math.min(1, dt * 6);
      b.x += (x - b.x) * e; b.z += (z - b.z) * e;
      b.heading += Math.atan2(Math.sin(h - b.heading), Math.cos(h - b.heading)) * e;
      b.rx = undefined; b.throttle = 0.8; b.rpm = 0.8; b.time += dt;
      b.updateVisual(dt);
      const ph = (Math.floor(this.t * 6) + i) % 2;
      c.lights[0].visible = ph === 0; c.lights[1].visible = ph === 1;
      nearest = Math.min(nearest, Math.hypot(cam.x - b.x, cam.z - b.z));
    }
    const hear = want && nearest < HEAR;
    if (hear && !this.copSiren) this.copSiren = g.audio.siren('wail');
    if (!hear && this.copSiren) { this.copSiren.stop(); this.copSiren = null; }
    if (this.copSiren && this.copSiren.setLevel) this.copSiren.setLevel(Math.max(0.05, Math.min(1, 35 / Math.max(10, nearest))));
  }

  // their gondolier's song (unless yours is already singing it)
  _sing(on) {
    const g = this.g;
    if (on === !!this.singing || g.abilities.singing) return;
    this.singing = on;
    g.audio.serenade(on);
  }

  // their carrier, parked while they fly its jet (drawn at any distance: it's 380 m long)
  _carrier(dt, a) {
    const g = this.g;
    if (!a) { if (this.carrier) { g.scene.remove(this.carrier.root); this.carrier.root.traverse((o) => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); }); this.carrier = null; } return; }
    if (!this.carrier) { this.carrier = new PlayerBoat(g.scene, g.boatMat, 'carrier'); this.carrier.isPlayer = false; }
    const b = this.carrier;
    Object.assign(b, { x: a[0], z: a[1], heading: a[2], vx: 0, vz: 0, throttle: 0, rpm: 0.1 });
    b.time = (b.time || 0) + dt;
    b.updateVisual(dt);
  }

  /** a one-off sound from their boat: a horn, or a foghorn's long blast */
  event(e, cam) {
    const d = Math.hypot(cam.x - this.r.x, cam.z - this.r.z);
    if (d < HEAR && (e === 'horn' || e === 'fog')) this.g.audio.horn(e === 'fog', Math.max(0.08, Math.min(1, 60 / Math.max(20, d))));
  }

  _clearBoat() {
    this._lightsOff();
    if (this.heli && this.heli.root.parent) this.heli.root.parent.remove(this.heli.root);
  }

  dispose() {
    this._clearBoat();
    this._skier(0, null, null);
    this._heli(0, null, null);
    this._cops(0, null, { x: 0, z: 0 });
    this._sing(false);
    this._carrier(0, null);
  }
}
