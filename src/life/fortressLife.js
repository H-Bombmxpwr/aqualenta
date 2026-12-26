// Life at the sea fortress nearest you (world/regions/seaFortress.js builds its stone): the carrier moored in its
// inner harbour (solid, and a helicopter sets down on its deck), two submarines along the outer wall, fighters on their stands and helicopters on their
// pads, the rocket plane by its shed, the flag on the tower, and after dark the searchlights on the bastions.
//
// The flights keep to the wall clock (Date.now()), not to anything of yours, so everyone in a shared world sees
// the same fighter roll down the runway at the same moment with nothing sent between you: two fighters take turns
// round a wide circuit (taxi out, take off, round, land, taxi back, park), and each helicopter lifts off its pad,
// flies a lap and settles again. Fly low over the runway while one is taking off or landing and the tower warns
// you off (once a flight; no more than that).
//
// The flag comes down at dusk and goes up at dawn, a bugle call with it if you're near.
//
// The flight line: a marked berth on the quay by the gate (on the maps). Stop in it and E takes out the rocket
// plane down the runway (boats/jet.js); `flightLine` is where it comes home to, as carrier.js is the fighter's: back
// in your own boat at the berth after a landing on a fortress's runway, or a crash. The fighter can land there too.
import * as THREE from 'three';
import { MeshBuilder } from '../world/meshbuilder.js';
import { toGrid } from '../world/layout.js';
import { regionSpots } from '../world/regions/index.js';
import { fortressPlaces } from '../world/regions/seaFortress.js';
import { FortressGuard } from './fortressGuard.js';
import { CarrierBase } from '../boats/carrier.js';
import { CARRIER, DECK_OUTLINE, inPoly } from '../boats/carrierModel.js';
import { modelJet, modelRocketPlane, PLANES } from '../boats/jet.js';
import { modelMilitarySub } from '../boats/submarine.js';
import { navLights, SPOTS } from '../boats/navLights.js';
import { glowTexture } from '../environment/nightLights.js';
import { PLAYER_BOATS } from '../boats/playerBoats.js';
import { modelHeli, modelRotor, ROTOR } from '../boats/cruiseHeli.js';
import { beamTexture } from '../boats/searchlight.js';
import { GROUNDS } from '../physics/extras.js';
import { TIDE } from '../environment/tide.js';
import { hash } from '../core/rng.js';

const NEAR = 3500, FAR = 4200; // m: a fortress's life is built this near, and dropped this far
const TOUCH = 180; // m in from the runway's -u end that a landing comes down
const FIGHTER_P = 380, FIGHTER_OFF = [0, 120]; // s: one fighter's turn, and when in it each of the two starts
const HELI_P = 160; // s: one helicopter's turn (each pad a third of one later than the last)
const BERTH_R = 16; // m from the berth's mark you can be to take out the rocket plane
const BUGLE_R = 1500; // m: near enough to hear the bugle
const DAWN = 6.5, DUSK = 19.5; // the flag goes up and comes down (hours)
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// ---- a flight path: legs one after another in the runway's straight frame (u, v, y; heading phi: forward = cos, sin) ----
class Track {
  constructor() { this.legs = []; this.T = 0; this.end = null; }
  _add(dur, at, kind) { this.legs.push({ t0: this.T, dur, at, kind }); this.T += dur; this.end = at(dur); return this; }
  /** a straight run from where it is to b, its speed going evenly from v0 to v1 (m/s) */
  line(b, v0, v1, kind = 'air') {
    // (timed along its whole length, straight up included: a helicopter lifting off its pad)
    const a = this.end, du = b[0] - a.u, dv = b[1] - a.v, dy = b[2] - a.y, L = Math.hypot(du, dv), L3 = Math.hypot(L, dy) || 1e-3;
    const phi = L > 0.5 ? Math.atan2(dv, du) : a.phi, dur = (2 * L3) / Math.max(0.1, v0 + v1), acc = (v1 - v0) / dur;
    const climb = L > 5 ? dy / L : 0; // (nose up only flying forward)
    return this._add(dur, (t) => {
      const s = Math.min(L3, v0 * t + 0.5 * acc * t * t), f = s / L3;
      return { u: a.u + du * f, v: a.v + dv * f, y: a.y + dy * f, phi, turn: 0, climb, speed: v0 + acc * t, rotor: 1 };
    }, kind);
  }
  /** round an arc about centre c (u, v) through `sweep` rad (positive: anticlockwise in u, v) at speed s, height to y1 */
  arc(c, sweep, s, y1, kind = 'air') {
    const a = this.end, r = Math.hypot(a.u - c[0], a.v - c[1]), a0 = Math.atan2(a.v - c[1], a.u - c[0]), dur = (r * Math.abs(sweep)) / s;
    return this._add(dur, (t) => {
      const f = t / dur, th = a0 + sweep * f, sg = Math.sign(sweep);
      return { u: c[0] + Math.cos(th) * r, v: c[1] + Math.sin(th) * r, y: a.y + (y1 - a.y) * f, phi: th + sg * (Math.PI / 2), turn: (sg * s) / r, climb: (y1 - a.y) / (r * Math.abs(sweep)), speed: s, rotor: 1 };
    }, kind);
  }
  /** turn on the spot to face phi1 */
  pivot(phi1, dur, kind = 'taxi') {
    const a = this.end, d = angle(phi1 - a.phi);
    return this._add(dur, (t) => ({ ...a, phi: a.phi + d * (t / dur), turn: d / dur, climb: 0, speed: 0 }), kind);
  }
  /** stay put (rotor: how fast the blades go, 0 to 1, from rotor0 to rotor1) */
  hold(dur, kind = 'park', rotor0 = 0, rotor1 = 0) {
    const a = this.end;
    return this._add(dur, (t) => ({ ...a, turn: 0, climb: 0, speed: 0, rotor: rotor0 + (rotor1 - rotor0) * (t / dur) }), kind);
  }
  at(t) {
    for (const L of this.legs) if (t < L.t0 + L.dur) { const s = L.at(Math.max(0, t - L.t0)); s.kind = L.kind; return s; }
    return { ...this.end, kind: 'park', turn: 0, climb: 0, speed: 0, rotor: 0 };
  }
}

/** a fighter's turn from stand (su, sv): taxi out to the runway's nearer end, take off away from it, a wide
 *  racetrack round to the far side and back, land, roll out, taxi back and park facing the runway again */
function fighterTrack(P, su, sv, Y) {
  const { RV, RL } = P, dir = su > 0 ? -1 : 1, ue = -dir * (RL - 15), side = 1, R = 1400;
  const ulo = ue + dir * 361, uc1 = ulo + dir * 2500, utd = ue + dir * (TOUCH - 15), uc2 = utd - dir * 3000, uro = utd + dir * 284;
  const k = new Track();
  k.end = { u: su, v: sv, y: Y, phi: Math.PI / 2, rotor: 0 };
  k.line([su, RV, Y], 8, 8, 'taxi').pivot(dir > 0 ? Math.PI : 0, 3).line([ue, RV, Y], 10, 10, 'taxi').pivot(dir > 0 ? 0 : Math.PI, 3).hold(5, 'spool');
  k.line([ulo, RV, Y], 0, 85, 'roll').line([uc1, RV, Y + 220], 85, 150, 'climb');
  k.arc([uc1, RV + side * R], dir * side * Math.PI, 150, Y + 250).line([uc2, RV + 2 * side * R, Y + 250], 150, 150);
  k.arc([uc2, RV + side * R], dir * side * Math.PI, 140, Y + 200).line([utd, RV, Y], 130, 72, 'final');
  k.line([uro, RV, Y], 72, 8, 'rollout').pivot(Math.sign(su - uro) > 0 ? 0 : Math.PI, 3).line([su, RV, Y], 10, 10, 'taxi');
  k.pivot(-Math.PI / 2, 3).line([su, sv, Y], 8, 8, 'taxi').pivot(Math.PI / 2, 4);
  return k;
}

/** a helicopter's turn from its pad: spool up, lift, out to a lap round a ring off the fortress, back, down, wind down */
function heliTrack(P, pu, pv, Y) {
  const R = 320, c = [pu, pv + 560], H = Y + 80;
  const k = new Track();
  k.end = { u: pu, v: pv, y: Y, phi: Math.PI / 2, rotor: 0 };
  k.hold(7, 'spool', 0, 1).line([pu, pv, Y + 30], 3, 3).line([c[0], c[1] - R, H], 8, 30);
  k.arc(c, Math.PI * 2, 42, H).line([pu, pv, Y + 30], 30, 6).line([pu, pv, Y], 3, 1.5, 'down').hold(7, 'spool', 1, 0);
  return k;
}

// the aircraft and the flag, built once and shared by every fortress
let GEO = null;
function geos() {
  if (GEO) return GEO;
  const part = (fn) => { const b = new MeshBuilder(false); fn(b); return b.build(); };
  GEO = {
    fighter: part((b) => modelJet(b)), fighterUp: part((b) => modelJet(b, { gear: false })),
    heli: part((b) => modelHeli(b, { body: '#5d6b4f', trim: '#e9dcc0' })), rotor: part((b) => modelRotor(b, 5.4, 0.16)),
    rocket: part((b) => modelRocketPlane(b)), sub: part((b) => modelMilitarySub(b)),
    // the beam: a long cone, its tip at the lamp (z = 0), opening along +z
    beam: new THREE.ConeGeometry(30, 260, 18, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 130),
  };
  return GEO;
}
let BEAM_MAT = null, FLAG_MAT = null;
function beamMat() {
  return (BEAM_MAT ||= new THREE.MeshBasicMaterial({ map: beamTexture(), color: 0xfff0d0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
}
// the fortress's ensign, painted once: crimson over gold over crimson, an old bronze ring in the middle
function flagMat() {
  if (FLAG_MAT) return FLAG_MAT;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 84;
  const g = c.getContext('2d');
  g.fillStyle = '#8e1c24'; g.fillRect(0, 0, 128, 84);
  g.fillStyle = '#d8b23a'; g.fillRect(0, 28, 128, 28);
  g.strokeStyle = '#5a4a2a'; g.lineWidth = 6; g.beginPath(); g.arc(64, 42, 17, 0, Math.PI * 2); g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return (FLAG_MAT = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }));
}

/** a fortress's runway, as something to land on: the same as a carrier's base to the planes (boats/jet.js) */
class RunwayBase {
  constructor(P) {
    this.places = P;
    this.runway = true;
    const [x, z] = P.runway.local(0, P.RV);
    this.x = x; this.z = z;
    this.label = `${P.name}'s runway`;
  }
  get deckY() { return this.places.pave - TIDE.h; }
  touch() { const P = this.places, [x, z] = P.runway.local(-P.RL + TOUCH, P.RV); return { x, z, h: P.runway.h }; }
}

export class FortressLife {
  constructor(g) {
    this.g = g;
    this.at = null; // the fortress built round you: { P, root, ... }
    this.check = 0;
    this.warned = new Set();
    this.engines = []; // (its aircraft with their engines running, for audio/engineVoice.js)
    // where the rocket plane comes home to (as game.carrierDeck is the fighter's), and either plane landed on a
    // fortress's runway (base); flight: the fortress it took off from
    this.flightLine = {
      base: null, stroke: 0, flight: null,
      home: (p, why) => this._home(p, why),
      crash: (p, msg) => this._crash(p, msg),
    };
  }

  /** the nearest sea fortress's runway within r m of (x, z), or null */
  runwayNear(x, z, r) {
    const [gx, gz] = toGrid(x, z);
    for (const reg of regionSpots('seaFortress', gx, gz, 3).slice(0, 3)) {
      const B = new RunwayBase(fortressPlaces(reg));
      if (Math.hypot(B.x - x, B.z - z) < r) return B;
    }
    return null;
  }

  /** inside the walls of the fortress round you? (no fishing in there) */
  inside(x, z) {
    if (!this.at) return false;
    const P = this.at.P, [u, v] = P.uv(x, z);
    return Math.abs(u) < P.A && Math.abs(v) < P.B;
  }

  /** for the maps: the flight-line berth of the fortress round you */
  get markers() {
    return this.at ? [{ x: this.at.P.berth.x, z: this.at.P.berth.z, kind: 'berth' }] : [];
  }

  /** stopped in the berth, in a boat (not flying, not dived): E takes out the rocket plane */
  atBerth(p) {
    const A = this.at;
    if (!A || PLANES.includes(p.type) || p.submerged || p.lift > 1 || this.g.abilities.special?.flying) return null;
    const b = A.P.berth;
    return Math.hypot(p.x - b.x, p.z - b.z) < BERTH_R ? A.P : null;
  }

  /** the prompt pill's words in the berth (abilities.js), or null */
  prompt(p) {
    if (!this.atBerth(p)) return null;
    return p.speed > 1.5 ? { text: 'The flight line: stop in the berth to take out the rocket plane', key: false } : { text: 'Fly the rocket plane', key: true };
  }

  /** E in the berth: you're in the rocket plane at the runway's end, rolling */
  launch(p) {
    const g = this.g, P = this.atBerth(p);
    if (!P || p.speed > 1.5) return false;
    this.flightLine.flight = { places: P };
    this.flightLine.base = null;
    const h = P.runway.h, [x, z] = P.runway.local(-P.RL + 12, P.RV);
    g._jetLaunch = { runway: true, deckY: P.pave - TIDE.h, heading: h };
    g.setBoat('rocket');
    p.place(x, z, h);
    p.lift = P.pave - TIDE.h;
    p.updateVisual(0);
    g.wakes.forEach((w) => w.clear());
    g.rig.snap(p);
    g.audio.whoosh();
    g.ui.toast('The rocket plane: full power, down the runway', 2400);
    g.achievements.unlock('rocketPlane');
    return true;
  }

  /** back in your own boat at the berth (why: 'landed' on a fortress's runway, 'crash' or 'teleport') */
  _home(p, why) {
    const g = this.g, F = this.flightLine;
    const P = why === 'landed' && F.base ? F.base.places : F.flight?.places || F.base?.places;
    F.base = null; F.flight = null;
    g.setBoat(g.homeBoat);
    if (why === 'teleport' || !P) return; // (a teleport puts you where you're going)
    const b = P.berth;
    p.place(b.x, b.z, b.h);
    p.lift = 0;
    p.updateVisual(0);
    g.wakes.forEach((w) => w.clear());
    g.world.buildAllNow(b.x, b.z);
    g.rig.snap(p);
    if (why === 'landed') g.ui.toast(`Back in your boat, at ${P.name}’s flight line: E to take out the rocket plane`, 3200);
  }

  _crash(p, msg) {
    const g = this.g;
    g.spray.burst(p.x, p.z, 0, 0, 3);
    g.audio.bump(3);
    g.audio.splash(8);
    g.rig.addShake(0.9);
    g.ui.toast(`${msg}. Back in your boat at the flight line`, 3500);
    this._home(p, 'crash');
  }

  update(dt, { player: p, clock, night }) {
    const g = this.g;
    this.engines.length = 0;
    if ((this.check -= dt) <= 0) {
      this.check = 1;
      const [gx, gz] = toGrid(p.x, p.z), reg = regionSpots('seaFortress', gx, gz, 2)[0];
      const P = reg && fortressPlaces(reg), [cx, cz] = P ? P.local(0, 0) : [0, 0], d = P ? Math.hypot(cx - p.x, cz - p.z) : Infinity;
      if (this.at && (this.at.P.id !== P?.id || d > FAR)) this._drop();
      if (!this.at && d < NEAR) this._build(P);
    }
    const A = this.at;
    if (!A) return;
    A.carrier.update(dt);
    const now = Date.now() / 1000, P = A.P;
    // the fighters: each of the two flights takes its turn from a stand; every other stand has its fighter parked
    const busy = new Set();
    for (let f = 0; f < FIGHTER_OFF.length; f++) {
      const t = now + A.salt * FIGHTER_P - FIGHTER_OFF[f], n = Math.floor(t / FIGHTER_P), tt = t - n * FIGHTER_P;
      const s = (((n * 2 + f) % A.stands.length) + A.stands.length) % A.stands.length, S = A.stands[s];
      if (tt >= S.track.T) continue;
      busy.add(s);
      const st = S.track.at(tt);
      this._pose(S, st, dt);
      S.mesh.geometry = st.y > P.y + 20 ? A.G.fighterUp : A.G.fighter; // (gear up, once well clear)
      this._warn(p, st, `f${n}:${f}`, st.kind);
      if (st.kind === 'roll' && !S.rolled) { S.rolled = true; g.audio.whoosh(S.root.position); }
      this._sound(S, st.kind === 'roll' || st.kind === 'climb' ? 1 : st.kind === 'air' ? 0.6 : 0.25);
    }
    for (let s = 0; s < A.stands.length; s++) if (!busy.has(s)) { const S = A.stands[s]; S.rolled = false; this._pose(S, S.track.at(1e9), dt); S.mesh.geometry = A.G.fighter; }
    // the helicopters
    A.pads.forEach((H, k) => {
      const t = now + A.salt * HELI_P - (k * HELI_P) / 3, tt = t - Math.floor(t / HELI_P) * HELI_P;
      const st = H.track.at(tt);
      this._pose(H, st, dt);
      H.spin = (H.spin || 0) + dt * 22 * (st.rotor ?? 0);
      H.rotor.rotation.y = H.spin;
      H.lamps.visible = st.rotor > 0.05;
      if (st.rotor > 0.05) this._sound(H, 0.8 * st.rotor);
    });
    A.stands.forEach((S, s) => { S.lamps.visible = busy.has(s); });
    for (const S of [...A.stands, ...A.pads]) if (S.lamps.visible) S.lights.update(dt, night);
    // the rocket plane by its shed: away while you (or anyone, as far as you can tell: only you) fly it from here
    A.rocket.visible = !(p.type === 'rocket' && this.flightLine.flight?.places.id === P.id);
    this._flag(dt, p, clock);
    A.guard.update(dt, { player: p, night });
    this._berthMark(p, now);
    // the searchlights, after dark: slow sweeps out over the water, each its own way
    const on = Math.max(0, Math.min(1, (night - 0.35) / 0.3));
    A.lamps.visible = on > 0.01;
    A.lamps.material.opacity = on;
    for (const s of A.subs) s.position.y = TIDE.h;
    for (const L of A.lights) {
      L.mesh.visible = on > 0.01;
      if (!L.mesh.visible) continue;
      L.mesh.material.opacity = 0.16 * on;
      L.mesh.rotation.set(0.12, L.h + Math.sin(now * 0.21 + L.ph) * 0.8, 0, 'YXZ');
    }
  }

  /** the flight-line berth's marker while you're in a boat: a gold ring on the water in it and a column of light over
   *  it, seen from outside the gate; and as you come in through the gate, a word about where it is */
  _berthMark(p, now) {
    const A = this.at, b = A.P.berth, d = Math.hypot(p.x - b.x, p.z - b.z);
    const boat = !PLANES.includes(p.type) && !p.submerged && !(p.lift > 3);
    A.mark.visible = boat && d < 900 && !this.g.photo.active;
    if (A.mark.visible) {
      A.mark.position.y = TIDE.h + 0.12;
      A.ring.scale.setScalar(1 + 0.06 * Math.sin(now * 2.4));
      // (the column fades as you get to it: by then the gantry's over you)
      A.column.material.opacity = 0.55 * Math.max(0, Math.min(1, (d - 25) / 60));
    }
    const [u, v] = A.P.uv(p.x, p.z), inside = boat && Math.abs(u) < A.P.A && v > -A.P.B && v < A.P.VQ;
    if (inside && !A.told) { A.told = true; this.g.ui.toast('The flight line is on your right as you come in: stop under the striped gantry, in the gold ring, to fly the rocket plane', 5200); }
    else if (!inside && d > 700) A.told = false;
  }

  /** its engine is running, at rpm 0..1: heard from it (audio/engineVoice.js) */
  _sound(S, rpm) { S.sound ||= { spec: PLAYER_BOATS[S.rotor ? 'heli' : 'jet'] }; Object.assign(S.sound, S.root.position, { rpm }); this.engines.push(S.sound); }

  /** a moving aircraft (S: { mesh, root }) to a track state: placed in the world, turned, banked into turns, nose up in climbs */
  _pose(S, st, dt) {
    const R = this.at.P.runway, [x, z] = R.local(st.u, st.v), [x1, z1] = R.local(st.u + Math.cos(st.phi) * 4, st.v + Math.sin(st.phi) * 4);
    const h = Math.atan2(x1 - x, z1 - z), r = S.root;
    r.position.set(x, st.y, z);
    // (yaw: in the world, turning anticlockwise in (u, v) is turning the other way: heading = atan2(x, z))
    const bank = st.kind === 'air' || st.kind === 'climb' || st.kind === 'final' ? Math.max(-1, Math.min(1, -st.turn * st.speed * 0.1)) : 0;
    S.bank = (S.bank ?? 0) + (bank - (S.bank ?? 0)) * Math.min(1, dt * 2);
    r.rotation.set(-Math.atan(st.climb || 0), h, -S.bank, 'YXZ');
  }

  /** the tower's warning: you flying low over the runway (or just off its ends) while a fighter takes off or lands */
  _warn(p, st, id, kind) {
    if (!['roll', 'climb', 'final', 'rollout'].includes(kind) || this.warned.has(id)) return;
    const g = this.g, S = g.abilities.special;
    if (!S || !S.flying || p.lift > 160 || p.type === 'rocket') return;
    const P = this.at.P, [u, v] = P.runway.uv(p.x, p.z);
    if (Math.abs(v - P.RV) > 160 || Math.abs(u) > P.RL + 2500) return;
    this.warned.add(id);
    g.audio.radioBlip(true);
    g.ui.toast(`${P.name} tower: traffic ${kind === 'final' || kind === 'rollout' ? 'landing' : 'taking off'} on the runway. Clear the approach`, 3200);
  }

  /** the flag: up from dawn to dusk, the bugle as it goes up or comes down if you're near */
  _flag(dt, p, clock) {
    const A = this.at, up = clock >= DAWN && clock < DUSK ? 1 : 0;
    if (A.flagUp !== up) {
      if (A.flagUp != null && Math.hypot(A.flag.position.x - p.x, A.flag.position.z - p.z) < BUGLE_R) this._bugle(up);
      A.flagUp = up;
    }
    A.flagAt += Math.max(-dt / 25, Math.min(dt / 25, up - A.flagAt));
    const T = A.P.tower;
    A.flag.position.y = T.top + 1.3 + (T.pole - T.top - 2.8) * A.flagAt;
    A.flag.visible = A.flagAt > 0.02;
    A.flag.rotation.y = T.h + Math.PI / 2 + Math.sin(performance.now() / 700) * 0.15;
  }

  /** a bugle call, on the notes a bugle has (G, C, E, G): falling at dusk, rising at dawn */
  _bugle(up) {
    const a = this.g.audio;
    if (!a.ctx) return;
    const t0 = a.ctx.currentTime + 0.1, out = a.space.once(9, { follow: this.at.flag.position, ref: 90, max: 1500 });
    const vol = 0.11, G4 = 392, C5 = 523, E5 = 659, G5 = 784;
    const notes = up
      ? [[C5, 0.3], [E5, 0.3], [G5, 0.6], [E5, 0.3], [G5, 0.3], [C5 * 2, 1.4]]
      : [[G4, 0.5], [C5, 0.5], [E5, 1.0], [C5, 0.5], [E5, 0.5], [G5, 1.0], [E5, 0.6], [C5, 0.6], [G4, 1.8]];
    let t = t0;
    for (const [f, dur] of notes) {
      a._tone(f, t, dur * 0.95, 'triangle', vol, out);
      a._tone(f * 2, t, dur * 0.9, 'square', vol * 0.12, out); // (a little brass in it)
      t += dur;
    }
    this.g.ui.toast(up ? 'A bugle from the fortress: the flag goes up for the day' : 'A bugle from the fortress: the flag comes down for the night', 2600);
  }

  _build(P) {
    const g = this.g, G = geos(), root = new THREE.Group();
    const Y = P.pave, salt = hash(Math.round(P.local(0, 0)[0]), Math.round(P.local(0, 0)[1]), 9311);
    const craft = (geo, spots) => {
      const r = new THREE.Group(), mesh = new THREE.Mesh(geo, g.boatMat), lamps = new THREE.Group(); // (lamps: lit while it's out on a flight)
      mesh.castShadow = true;
      r.add(mesh, lamps);
      root.add(r);
      return { root: r, mesh, lamps, lights: navLights(lamps, spots) };
    };
    const stands = P.stands.map((s) => {
      const [su, sv] = P.runway.uv(s.x, s.z), S = craft(G.fighter, SPOTS.fighter);
      S.track = fighterTrack(P, su, sv, Y);
      return S;
    });
    const pads = P.pads.map((s) => {
      const [pu, pv] = P.runway.uv(s.x, s.z), H = craft(G.heli, SPOTS.heli), rotor = new THREE.Mesh(G.rotor, g.boatMat);
      rotor.position.set(...ROTOR);
      H.root.add(rotor);
      H.rotor = rotor;
      H.track = heliTrack(P, pu, pv, Y);
      return H;
    });
    const rocket = new THREE.Mesh(G.rocket, g.boatMat);
    rocket.position.set(P.rocket.x, P.y, P.rocket.z);
    rocket.rotation.y = P.rocket.h;
    root.add(rocket);
    // the submarines at their moorings, riding the tide (their hulls are in the fortress's sdf)
    const subs = P.subs.map((s) => {
      const m = new THREE.Mesh(G.sub, g.boatMat);
      m.position.set(s.x, 0, s.z);
      m.rotation.y = s.h;
      m.castShadow = true;
      root.add(m);
      return m;
    });
    // the runway's lights: a glow on each lamp, to be seen from the air kilometres off
    const at = new THREE.BufferGeometry(), tint = { white: [1, 0.86, 0.6], green: [0.15, 1, 0.45], red: [1, 0.2, 0.12] };
    at.setAttribute('position', new THREE.Float32BufferAttribute(P.runway.lamps.flatMap((L) => [L.x, Y + 0.6, L.z]), 3));
    at.setAttribute('color', new THREE.Float32BufferAttribute(P.runway.lamps.flatMap((L) => tint[L.c]), 3));
    const lamps = new THREE.Points(at, new THREE.PointsMaterial({ map: glowTexture(), vertexColors: true, size: 5, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    lamps.visible = false;
    root.add(lamps);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.8).translate(2.2, 0, 0), flagMat());
    flag.position.set(P.tower.x, P.tower.top, P.tower.z);
    root.add(flag);
    const lights = P.lights.map((L, k) => {
      const mesh = new THREE.Mesh(G.beam, beamMat());
      mesh.position.set(L.x, L.y, L.z);
      mesh.renderOrder = 3;
      mesh.visible = false;
      root.add(mesh);
      return { mesh, h: L.h, ph: k * 1.7 };
    });
    // the berth's marker (_berthMark)
    const gold = (opacity, map = null) => new THREE.MeshBasicMaterial({ map, color: 0xffb52e, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    const mark = new THREE.Group(), ring = new THREE.Mesh(new THREE.RingGeometry(BERTH_R - 5.4, BERTH_R - 4, 48).rotateX(-Math.PI / 2), gold(0.8));
    const column = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 2.6, 110, 14, 1, true).rotateX(Math.PI).translate(0, 55, 0), gold(0.55, beamTexture())); // (bright at the water, fading out up in the sky)
    mark.add(ring, column);
    mark.position.set(P.berth.x, 0, P.berth.z);
    mark.visible = false;
    root.add(mark);
    g.scene.add(root);
    // the moored carrier, solid (its hull is in the fortress's sdf) and a deck a helicopter can set down on
    const C = P.carrier, carrier = new CarrierBase(g, C.x, C.z, C.h);
    const deck = (x, z) => { const [lx, lz] = carrier.local(x, z); return inPoly(lx, lz, DECK_OUTLINE) ? TIDE.h + CARRIER.deckY : -Infinity; };
    GROUNDS.push(deck);
    const guard = new FortressGuard(g, P, carrier, root);
    this.at = { P, root, stands, pads, rocket, flag, flagAt: clockUp(g.clock), flagUp: null, lights, lamps, subs, carrier, deck, salt, G, guard, mark, ring, column, told: false };
  }

  _drop() {
    const A = this.at;
    this.at = null;
    this.g.scene.remove(A.root);
    for (const S of [...A.stands, ...A.pads]) S.lights.dispose();
    A.guard.dispose();
    for (const o of [A.flag, A.ring, A.column, A.lamps]) o.geometry.dispose();
    A.column.material.map.dispose();
    for (const o of [A.ring, A.column, A.lamps]) o.material.dispose();
    A.carrier.dispose();
    const i = GROUNDS.indexOf(A.deck);
    if (i >= 0) GROUNDS.splice(i, 1);
    this.warned.clear();
  }
}

const clockUp = (clock) => (clock >= DAWN && clock < DUSK ? 1 : 0);
