// What a boat's E (and a police chase) shows, for everyone in a shared world: localFx reads it off your own boat
// in a few small numbers, net.js sends them whenever they change (every packet while something moves: a skier,
// the cruise ship's helicopter, the police after you), and RemoteFx shows them on another player's boat. One-off
// sounds (a horn, the foghorn) go as events (net.event) and are heard by whoever is near enough.
//
//   f  the galleon rolled over (radians)          s  lights: 1 beacons (the fireboat's), 2 police siren, 3 ambulance
//   j  the fireboat's cannons on: each one's aim  k  the water-skier: [x, z, heading, y]
//   c  the topo's cargo aboard (0 / 1)            h  the cruise ship's helicopter, in the ship's frame: [x, y, z, pitch, yaw, roll, rotor]
//   g  the gondolier singing (heard within 130 m)  p  the police boats after you: [[x, z, heading], ...]
//   a  the aircraft carrier left behind while its jet flies: [x, z, heading] (the jet itself is their boat)
//   m  an easter-egg song playing: [song, seconds into it] (SONGS; SongMix decides which one each player hears)
//   o  the Iron Runner's ore: [holds empty, hold pouring + 1 (0: none)]
//   e  how full of ore the barge is (0..1; none: its crates)
//   l  at an ore dock's chutes: [x, z, heading, hold from, to (m along the boat), side, 1 loading / -1 unloading]
//   t  playing at an attraction (attractions/): [which, its moving part's x, y, z, yaw, pitch, roll, its sounds so far]
//   u  the shipyard gun's targets: how far along its lane each of the four is, which are knocked down, which go left (bits)
//   w  the fishing boat's shark: [x, z, heading, depth], and its barrel's [x, z] once harpooned
//   q  a cinematic scene playing (easter/boatScene.js): [scene (its place in game.scenes, from 1), x, z, heading,
//      side, seconds in]; everyone near plays a copy of it there, in step, their boat hidden meanwhile
import * as THREE from 'three';
import { PlayerBoat } from '../boats/player.js';
import { Wake, wakeFor } from '../boats/wake.js';
import { PLAYER_BOATS } from '../boats/playerBoats.js';
import { NOZZLE, AFT } from '../boats/fireboat.js';
import { geos as heliGeos, ROTOR, TAIL } from '../boats/cruiseHeli.js';
import { navLights, SPOTS } from '../boats/navLights.js';
import { Rotors } from '../boats/seaHeli.js';
import { rocketTrim, fighterTrim, PLANES } from '../boats/jet.js';
import { CarrierBase } from '../boats/carrier.js';
import { CARRIER, carrierMovers } from '../boats/carrierModel.js';
import { CAT } from '../boats/catapult.js';
import { OrePour, oreHeaps, setHeaps } from '../boats/ironRunner.js';
import { showOre } from '../life/oreDockLife.js';
import { makeShark, barrelGeo, seatHunter } from '../boats/fishingBoat.js';
import { Flare, SignalFire } from '../boats/tourBoat.js';
import { IsleView } from '../easter/castaway.js';
import { BergView } from '../easter/maidenVoyage.js';
import { TIDE } from '../environment/tide.js';
import { PartyMusic } from '../easter/partyMusic.js';

const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
const HEAR = 600; // m: past this another player's siren or horn isn't heard
const SEE = 900; // m: past this their extras (the jets, the skier, the police after them) aren't drawn
const SCENE_SEE = 1500; // m: past this their cinematic scene isn't played here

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
  const own = ownSong(g);
  if (own) f.m = [own[0], r1(own[1].el.currentTime)];
  if (p.type === 'iron' && S && (S.empty || S.pour >= 0)) f.o = [S.empty, S.pour + 1];
  if (p.type === 'barge' && S && (S.level > 0 || S.dir)) f.e = Math.round(S.level * 20) / 20;
  const ore = g.oreDock && g.oreDock.fx;
  if (ore) f.l = ore;
  const play = g.attractions && g.attractions.fx;
  if (play) f.t = play;
  const towed = play && g.attractions.on.towed;
  if (towed) f.u = towed;
  if (p.type === 'sharkboat' && S && S.net) f.w = S.net;
  if (p.type === 'tourboat' && S && S.net) f.r = S.net;
  const isle = g.castaway && g.castaway.fx;
  if (isle) f.i = isle;
  const berg = g.iceberg && g.iceberg.fx;
  if (berg) f.b = berg;
  const sc = g.cutscene;
  if (sc) f.q = [g.scenes.indexOf(sc) + 1, ...sc.fx];
  return f;
}
/** whether these extras move from packet to packet (then they're sent every packet, not just on a change) */
export const moving = (f) => !!(f.k || f.h || f.p || f.j || f.w || f.t || (f.o && f.o[1]) || (f.r && f.r.length > 1));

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
    this.carrier = null; // (a CarrierBase: their parked carrier)
    this.catT = 0; // s their plane's been on its catapult
    this.t = 0;
  }

  set(fx) {
    this.fx = fx && typeof fx === 'object' ? fx : {};
    // (their song, and where they were in it when this left: SongMix plays it on from there)
    const m = this.fx.m;
    this.song = Array.isArray(m) && SONGS[m[0]] ? { id: m[0], pos: +m[1] || 0, at: performance.now() } : null;
    this.qAt = performance.now(); // (when their scene's place in it left them)
  }

  update(dt, cam) {
    const r = this.r, B = r.boat, f = this.fx;
    this.t += dt;
    if (B !== this.boat) {
      this._clearBoat(); this.boat = B;
      if (B?.type === 'lifeboat') this.g.audio.tigerReady();
      if (B?.parts) Object.assign(B.parts.userData.crew, { g: this.g, at: r }); // (their tiger, or their steam: heard and seen from their boat)
    }
    const d = Math.hypot(cam.x - r.x, cam.z - r.z), near = d < SEE;
    B.flip = f.f || 0;
    if (B.cargo) B.cargo.visible = f.c !== 0;
    this._lights(B, f.s || 0, d);
    this._jets(dt, B, near && f.j);
    this._skier(dt, B, near && f.k);
    this._heli(dt, B, near && f.h);
    this._cops(dt, f.p || null, cam);
    this._sing(!!f.g && d < 130);
    this._carrier(dt, f.a || null);
    this._ore(dt, B, near && f.o);
    this.g.attractions.show(this, near ? f.t : null, dt);
    if (B && B.type === 'barge') showOre(B.oreShown ||= { shown: null }, B, f.e || 0, f.e != null);
    if (f.l && Array.isArray(f.l) && f.l.length === 7) this.g.oreDock.others.set(this, f.l); else this.g.oreDock.others.delete(this);
    if (B && B.type === 'sharkboat' && this.hunterOn !== B) { seatHunter(B.tilt, B.material); this.hunterOn = B; } // (its old hand aft)
    this._shark(dt, near && f.w);
    this._scene(dt, f.q, cam);
    this._keep('isle', IsleView, f.i, dt);
    this._keep('berg', BergView, f.b, dt);
    this._flare(dt, B, near && f.r);
    if (B.type === 'carrier') (this.deckMoves ||= carrierMovers(B.tilt, B.material)).update(dt);
    // a helicopter's own lights (every other boat's are part of the boat: player.js), and its rotors
    if (B.type === 'heli' || B.type === 'milheli') {
      (this.airLights ||= navLights(B.tilt, B.type === 'heli' ? SPOTS.seaHeli : SPOTS.military)).update(dt, this.g.atmosphere.night || 0);
      (this.rotors ||= new Rotors(B.type, B.tilt, B.material)).update(dt, r.lift > 3 ? 1 : 0.5);
    }
    // (the canopy, and the rocket plane's markings, that the flight adds: jet.js)
    if ((B.type === 'jet' || B.type === 'rocket') && !B.canopy2) B.tilt.add((B.canopy2 = B.type === 'rocket' ? rocketTrim() : fighterTrim()));
  }

  // the flashing pods (and the siren)
  _lights(B, kind, d) {
    if (!kind) { this._lightsOff(); return; }
    if (!this.lights.length) {
      const pts = (B.info && B.info.lights) || [[0, 2, 0.5]];
      this.lights = pts.map((pt, k) => { const s = new THREE.Sprite(this.g.abilities.lightMats[k % 2].clone()); s.scale.setScalar(0.9); s.position.set(...pt); B.tilt.add(s); return s; });
    }
    const on = Math.floor(this.t * 6) % 2;
    this.lights.forEach((l, k) => { l.material.opacity = (k % 2) === on ? 1 : 0.1; });
    if (kind >= 2) this.g.traffic.clearWay(B, { radius: 90, cone: true, hold: 1.2, shift: 1.8 });
    const want = kind >= 2 && d < HEAR ? kind : 0;
    if (want !== this.sirenKind) {
      if (this.siren) this.siren.stop();
      this.siren = want ? this.g.audio.siren(want === 2 ? 'wail' : 'hilo', this.r) : null;
      this.sirenKind = want;
    }
  }

  _lightsOff() {
    for (const l of this.lights) { l.parent && l.parent.remove(l); l.material.dispose(); }
    this.lights = [];
    if (this.siren) this.siren.stop();
    this.siren = null; this.sirenKind = 0;
  }

  // the fireboat's two jets: the same arcs as on its own screen (spray.js), aimed as it says, unstopped by walls
  _jets(dt, B, aims) {
    this._hiss(!!aims);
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

  // the roar of those jets, from their boat
  _hiss(on) {
    const a = this.g.audio;
    if (on && !this.roar && a.ctx) { const src = a.space.source({ follow: this.r, ref: 20, max: 400, bus: 'engine' }); this.roar = { src, g: a.jet(src.in) }; this.roar.g.gain.value = 0.16; }
    else if (!on && this.roar) { this.roar.src.level = 0; this.roar.src.end(); this.roar.g.disconnect(); this.roar = null; }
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
      this.heli = { root, main, tail, sound: { at: new THREE.Vector3(), spec: PLAYER_BOATS.heli } }; // (sound: audio/engineVoice.js)
    }
    const H = this.heli;
    if (H.root.parent !== B.tilt) B.tilt.add(H.root);
    H.root.position.set(h[0], h[1], h[2]);
    H.root.rotation.set(h[3], h[4], h[5], 'YXZ');
    H.main.rotation.y += dt * 28 * h[6];
    H.tail.rotation.x += dt * 60 * h[6];
    H.root.getWorldPosition(H.sound.at);
    Object.assign(H.sound, { x: H.sound.at.x, y: H.sound.at.y, z: H.sound.at.z, rpm: 0.8 * h[6] });
  }

  // the police boats chasing them: lit up, and their siren heard if you're near
  _cops(dt, list, cam) {
    const g = this.g, want = list ? list.length : 0;
    while (this.cops.length > want) {
      const c = this.cops.pop();
      g.scene.remove(c.b.root);
      c.wake.dispose();
      c.b.root.traverse((o) => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); });
    }
    let nearest = Infinity, by = null;
    for (let i = 0; i < want; i++) {
      const [x, z, h] = list[i];
      let c = this.cops[i];
      if (!c) {
        const b = new PlayerBoat(g.scene, g.boatMat, 'police');
        b.isPlayer = false;
        const lights = [[-0.28, 1.97, 0.55], [0.28, 1.97, 0.55]].map((pt, k) => { const s = new THREE.Sprite(g.abilities.lightMats[k].clone()); s.scale.setScalar(0.9); s.position.set(...pt); b.tilt.add(s); return s; });
        c = this.cops[i] = { b, lights, wake: new Wake(g.scene, wakeFor(b.spec)) };
        Object.assign(b, { x, z, heading: h });
      }
      const b = c.b, e = Math.min(1, dt * 6), ox = b.x, oz = b.z, oh = b.heading;
      b.x += (x - b.x) * e; b.z += (z - b.z) * e;
      b.heading += Math.atan2(Math.sin(h - b.heading), Math.cos(h - b.heading)) * e;
      // (its motion, so it's a body to bump into like any boat: net.js step)
      if (dt > 0) { b.vx = (b.x - ox) / dt; b.vz = (b.z - oz) / dt; b.yawRate = (b.heading - oh) / dt; }
      b.rx = undefined; b.throttle = 0.8; b.rpm = 0.8; b.time += dt;
      b.updateVisual(dt);
      c.wake.update(dt, b);
      const ph = (Math.floor(this.t * 6) + i) % 2;
      c.lights[0].visible = ph === 0; c.lights[1].visible = ph === 1;
      const far = Math.hypot(cam.x - b.x, cam.z - b.z);
      if (far < nearest) { nearest = far; by = b; }
    }
    const hear = want && nearest < HEAR;
    if (hear && !this.copSiren) this.copSiren = g.audio.siren('wail', by);
    if (hear) this.copSiren.at(by);
    if (!hear && this.copSiren) { this.copSiren.stop(); this.copSiren = null; }
  }

  // their gondolier's song, from their boat
  _sing(on) {
    const a = this.g.audio;
    if (on && !this.song1 && a.ctx) { const src = a.space.source({ follow: this.r, ref: 14, max: 130 }); this.song1 = { src, tune: a.singer(src.in) }; }
    else if (!on && this.song1) { this.song1.src.end(1); this.song1 = null; }
    if (this.song1) a.serenadeTick(this.song1.tune);
  }

  // their carrier, parked while they fly its jet (drawn at any distance: it's 380 m long)
  _carrier(dt, a) {
    const g = this.g;
    if (!a) { this.carrier?.dispose(); this.carrier = null; return; }
    if (!this.carrier) this.carrier = new CarrierBase(g, ...a); else this.carrier.moveTo(...a);
    this._deck(dt, this.carrier);
    this.carrier.update(dt);
  }

  // their plane on its deck works the catapult or the wires, as yours does (boats/jet.js): told from where it is
  _deck(dt, C) {
    const r = this.r, gear = C.movers.gear, v = Math.hypot(r.vx, r.vz), [x, z] = C.local(r.x, r.z), { cat, touch } = CARRIER;
    const on = PLANES.includes(this.boat?.type) && Math.abs(r.lift - C.deckY) < 1.5 && Math.abs(z) < CARRIER.L / 2;
    if (on && Math.abs(x - cat.x) < 2 && z > cat.z0 - 8) {
      this.catT = v > 8 ? Math.max(CAT.shot, this.catT + dt) : Math.min(CAT.shot - 0.8, (this.catT || 0) + dt);
      gear.launch(this.catT, z);
    } else this.catT = 0;
    const back = [r.x - Math.sin(r.heading) * 6.6, r.z - Math.cos(r.heading) * 6.6];
    if (on && !this.catT && z > touch[1] - 5 && v > 1) { if (gear.caught) gear.pull(...C.local(...back)); else gear.take(...C.local(...back)); } else gear.release();
  }

  // their Iron Runner riding higher for each hold of ore gone over the side, and the ore going while it pours
  _ore(dt, B, o) {
    // its cargo, heaped in the holds: a hold pours away (as long as it takes on their screen), all back on a reload
    if (B && B.type === 'iron') {
      if (this.heapsOn !== B) { this.heaps = oreHeaps(B.material); B.tilt.add(this.heaps); this.heapsOn = B; this.levels = [1, 1, 1]; }
      const empty = (o && o[0]) || 0, pour = o && o[1] ? o[1] - 1 : -1;
      this.levels = this.levels.map((k, i) => (i < empty || i === pour ? Math.max(0, k - dt / 3.2) : Math.min(1, k + dt / 3.2)));
      setHeaps(this.heaps, this.levels);
    }
    if (!o && !(this.ore && this.ore.busy)) { if (this.ore) { this.ore.dispose(); this.ore = null; } this.oreRise = 0; return; }
    this.ore ||= new OrePour(this.g);
    const want = 0.45 * ((o && o[0]) || 0);
    this.oreRise = (this.oreRise || 0) + (want - (this.oreRise || 0)) * Math.min(1, dt * 0.8);
    if (B && B.type === 'iron') B.tilt.position.y += this.oreRise; // (after its updateVisual this frame)
    this.ore.update(dt, B, o && o[1] ? o[1] - 1 : -1, 5 + this.oreRise);
  }

  // their cinematic scene, played here as a copy where it is and as far in as they are (their boat hidden: the
  // scene has its own); a new one, or one gone out of step by more than a second and a half, starts again from there
  _scene(dt, q, cam) {
    const r = this.r, ok = Array.isArray(q) && this.g.scenes[q[0] - 1] && Math.hypot(cam.x - q[1], cam.z - q[2]) < SCENE_SEE;
    const S = this.scene;
    if (!ok) {
      if (S) { S.stopWatching(); this.scene = null; }
      r.hidden = false;
      return;
    }
    r.hidden = true;
    r.boat.root.visible = false;
    const at = q[5] + (performance.now() - this.qAt) / 1000; // (where they are in it by now)
    const pose = q.slice(1, 5);
    if (!S || S.kind !== q[0] || pose.some((v, i) => Math.abs(v - S.pose[i]) > 1) || Math.abs(S.t - at) > 1.5) {
      if (S) S.stopWatching();
      const K = this.g.scenes[q[0] - 1].constructor;
      this.scene = new K(this.g, true);
      this.scene.kind = q[0];
      this.scene.watch(pose, at);
      return;
    }
    if (S.t < S.END) S.update(dt);
  }

  // what their scenes left (fx.i the castaway island and its wreck, fx.b the iceberg: x, z, heading, side), solid here
  // too; a new one replaces it
  _keep(k, View, i, dt = 0) {
    const V = this[k], ok = Array.isArray(i) && i.length >= 3 && i.length <= 4;
    if (V && (!ok || V.at.join() !== i.join())) { V.dispose(); this[k] = null; }
    if (ok && !this[k]) { this[k] = new View(this.g, i[0], i[1], i[2], i[3] === -1 ? -1 : 1); this[k].at = i.slice(); }
    this[k]?.update?.(dt);
  }

  // the tour boat's signal fire in its cockpit, and its flare overhead (fx.r: fire on, and the flare's time and start)
  _flare(dt, B, r) {
    if (this.fire && (this.fireOn !== B || !B)) { this.fire.dispose(); this.fire = null; }
    if (B && B.type === 'tourboat' && !this.fire) { this.fire = new SignalFire(this.g, B.tilt); this.fireOn = B; }
    if (this.fire) { this.fire.on = !!(r && r[0]); this.fire.update(dt); }
    if (r && r.length >= 5) { (this.flare ||= new Flare(this.g)).show(r[1] + (performance.now() - this.qAt) / 1000, r[2], r[3], r[4]); this.flare.update(0); }
    else if (this.flare) { this.flare.dispose(); this.flare = null; }
  }

  // their shark, circling or running off, and the barrel on its line
  _shark(dt, w) {
    const g = this.g;
    if (!w) {
      if (this.shark) { this.shark.removeFromParent(); this.shark = null; }
      if (this.barrel) { this.barrel.removeFromParent(); this.barrel = null; }
      return;
    }
    if (!this.shark) { this.shark = makeShark(g.boatMat); this.shark.position.set(w[0], TIDE.h + w[3], w[1]); g.scene.add(this.shark); }
    const s = this.shark.position, e = Math.min(1, dt * 5);
    s.set(s.x + (w[0] - s.x) * e, TIDE.h + w[3], s.z + (w[1] - s.z) * e);
    this.shark.rotation.y = w[2];
    if (w.length >= 6) {
      if (!this.barrel) { this.barrel = new THREE.Mesh(barrelGeo(), g.boatMat); g.scene.add(this.barrel); }
      const b = this.barrel.position;
      b.set(b.x + (w[4] - b.x) * e, TIDE.h + 0.15 + Math.sin(this.t * 3) * 0.12, b.z + (w[5] - b.z) * e);
      this.barrel.rotation.set(Math.PI / 2, w[2], 0);
    } else if (this.barrel) { this.barrel.removeFromParent(); this.barrel = null; }
  }

  /** a one-off sound from their boat: a horn, a foghorn's long blast, a big splash */
  event(e, cam) {
    const d = Math.hypot(cam.x - this.r.x, cam.z - this.r.z);
    if (d > 1500) return;
    // (what goes on aboard the lifeboat and the steamboat, seen and heard: easter/)
    if (e === 'toot' || e.startsWith('cat-')) { this.r.boat?.parts?.userData.crew.start(e.slice(4)); return; }
    // (and the traffic your game runs makes way, as for a horn of your own: boats/abilities.js)
    if (e === 'horn') this.g.traffic.clearWay(this.r.boat, { radius: 70, hold: 3, shift: 1.5 });
    else if (e === 'fog') this.g.traffic.clearWay(this.r.boat, { radius: 330, cone: true, hold: 9, shift: 7 });
    if (e === 'splash') this.g.audio.splash(0, this.r); else if (e === 'horn' || e === 'fog') this.g.audio.horn(e === 'fog', this.r);
  }

  _clearBoat() {
    this._lightsOff();
    if (this.airLights) { this.airLights.dispose(); this.airLights = null; }
    this.rotors?.dispose(); this.rotors = null;
    this.deckMoves?.dispose(); this.deckMoves = null;
    if (this.heli && this.heli.root.parent) this.heli.root.parent.remove(this.heli.root);
  }

  dispose() {
    this.g.oreDock.others.delete(this);
    this.g.attractions.show(this, null, 0);
    this._clearBoat();
    this._skier(0, null, null);
    this._heli(0, null, null);
    this._cops(0, null, { x: 0, z: 0 });
    this._sing(false); this._hiss(false);
    this._carrier(0, null);
    if (this.scene) { this.scene.stopWatching(); this.scene = null; }
    this._ore(0, null, null);
    this._shark(0, null);
    this._keep('isle', null, null); this._keep('berg', null, null);
    this._flare(0, null, null);
  }
}

// the easter-egg songs, by the number fx.m sends: the yacht's party, the yellow sub's, the black galleon's, and
// the liner's film scene (from 3:23, once through)
const SONGS = {
  1: { clip: '/easter/boat-party.mp3' }, 2: { clip: '/easter/boat-beatle.mp3' }, 3: { clip: '/easter/boat-pirate.mp3', startAt: 5 },
  4: { clip: '/easter/boat-crash.mp3', startAt: 203, loop: false },
  6: { clip: '/easter/boat-jaws.mp3', startAt: 25, loop: false },
  7: { clip: '/easter/boat-minnow.mp3', startAt: 21, loop: false },
  5: { clip: '/easter/boat-iron.mp3', startAt: 60, loop: false },
  8: { clip: '/easter/boat-steamboat.mp3', startAt: 26 },
};
const SONG_HEAR = 350; // m: past this another player's song isn't heard

/** your own song playing, if any: [its number, its PartyMusic] */
export function ownSong(g) {
  for (const [id, m] of [[1, g.partyMusic], [2, g.subMusic], [3, g.pirateMusic], [4, g.crashMusic], [5, g.ironMusic], [6, g.jawsMusic], [7, g.minnowMusic], [8, g.steamMusic]]) if (m && m.playing && m.el && !m.el.error) return [id, m]; // (a clip that isn't there is no song)
  return null;
}

/**
 * Which of the others' songs you hear: none while your own is playing; otherwise the first one you came within
 * earshot of, kept for as long as it plays and you stay near it; when it stops or you leave it behind, the next
 * one you came near (the earliest of those still playing round you). It plays from where its player is in it, so
 * everyone near them hears it together, louder the closer you are. Its own players (one per song), never the
 * ones your own songs use, so yours always start from the top.
 */
export class SongMix {
  constructor(g) {
    this.g = g;
    this.players = {}; // song number: PartyMusic
    this.src = null; // the RemoteBoat heard now
    this.id = 0;
  }

  update(others, cam) {
    const now = performance.now(), mine = ownSong(this.g);
    // earshot: when each came near playing, forgotten as soon as it's out of reach or stops
    const near = [];
    for (const r of others) {
      const s = r.fx.song, d = Math.hypot(r.x - cam.x, r.z - cam.z);
      if (!s || d > SONG_HEAR || !r.snaps.length) { r.songSince = 0; continue; }
      if (!r.songSince) r.songSince = now;
      near.push([r, d]);
    }
    let pick = mine ? null : near.find(([r]) => r === this.src && r.fx.song.id === this.id);
    if (!mine && !pick) pick = near.sort((a, b) => a[0].songSince - b[0].songSince)[0];
    if (!pick) return this._quiet();
    const [r] = pick, s = r.fx.song;
    if (r !== this.src || s.id !== this.id) this._quiet();
    this.src = r; this.id = s.id;
    const P = this.players[s.id] || (this.players[s.id] = new PartyMusic(this.g.audio, SONGS[s.id], true));
    const pos = s.pos + (now - s.at) / 1000; // (where they are in it by now)
    const was = P.playing;
    if (!was) P.start();
    if (!P.el) return;
    if (!was || Math.abs(P.el.currentTime - pos) > 1.5) P.el.currentTime = pos; // (in step with them)
    P.src.follow = r; // (from their boat, as loud as it is near: audio/space.js)
  }

  _quiet() {
    for (const P of Object.values(this.players)) P.stop();
    this.src = null; this.id = 0;
  }

  /** their audio elements (paused with the page: core/game.js) */
  els() {
    return Object.values(this.players).map((P) => P.el).filter(Boolean);
  }

  dispose() {
    this._quiet();
  }
}
