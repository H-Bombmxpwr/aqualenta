// Life at the sea fortress nearest you (world/regions/seaFortress.js builds its stone): the carrier moored in its
// inner harbour (solid, and a helicopter sets down on its deck), two submarines along the outer wall, fighters on their
// stands and helicopters on their pads, the rocket plane before its hangar, the flag on the tower, and after dark the
// searchlights on the bastions. (The staff on the move are fortressGuard.js; the dishes and the engine stand,
// testStation.js.)
//
// The flights (their ways and their timing are life/fortressTraffic.js) are the same for everyone in a shared world:
// two fighters take turns round a wide circuit, and each helicopter flies a lap from its pad. While you take off or
// land there the runway's yours: they wait. Otherwise, fly low over it while one is taking off or landing and the
// tower warns you off (once a flight; no more than that).
//
// The flag comes down at dusk and goes up at dawn, a bugle call with it if you're near.
//
// The flight line: a marked berth on the quay by the gate (on the maps). Stop in it and E takes out the rocket
// plane down the runway (boats/jet.js); `flightLine` is where it comes home to, as carrier.js is the fighter's: back
// in your own boat at the berth after a landing on a fortress's runway, or a crash. The fighter can land there too.
// Further along the quay is the helicopter's pad with a berth of its own: E there takes the military helicopter
// straight up (boats/seaHeli.js), and set down on a fortress's pad again, you're back in your boat beside it.
import * as THREE from 'three';
import { MeshBuilder } from '../world/meshbuilder.js';
import { toGrid } from '../world/layout.js';
import { regionSpots } from '../world/regions/index.js';
import { fortressPlaces } from '../world/regions/seaFortress.js';
import { FortressGuard } from './fortressGuard.js';
import { TestStation } from './testStation.js';
import { FighterFlights, fighterTrack, heliTrack, HELI_P } from './fortressTraffic.js';
import { CarrierBase } from '../boats/carrier.js';
import { CARRIER, DECK_OUTLINE, inPoly } from '../boats/carrierModel.js';
import { modelJet, modelRocketPlane, PLANES, LENT } from '../boats/jet.js';
import { modelMilitarySub } from '../boats/submarine.js';
import { waterNear } from '../boats/seaplane.js';
import { navLights, SPOTS } from '../boats/navLights.js';
import { glowTexture } from '../environment/nightLights.js';
import { PLAYER_BOATS } from '../boats/playerBoats.js';
import { modelMilitaryHeli, modelBlades, modelTailRotor, MILITARY } from '../boats/militaryHeli.js';
import { beamTexture } from '../boats/searchlight.js';
import { GROUNDS } from '../physics/extras.js';
import { TIDE } from '../environment/tide.js';
import { hash } from '../core/rng.js';

const NEAR = 3500, FAR = 4200; // m: a fortress's life is built this near, and dropped this far
const TOUCH = 180; // m in from the runway's -u end that a landing comes down
const CLEAR = 2500; // m from the runway that a plane taking off has left it to the fortress's own again
const BERTH_R = 16; // m from a berth's mark you can be to take out its aircraft
const PAD_R = 8.5; // m from the middle of the helicopter's pad that counts as down on it
/** the two berths: whose each is, for the maps and the prompts */
const berths = (P) => [{ ...P.berth, craft: 'rocket', name: 'the rocket plane', kind: 'berth' }, { ...P.heliBerth, craft: 'milheli', name: 'the military helicopter', kind: 'helipad' }];
const BUGLE_R = 1500; // m: near enough to hear the bugle
const DAWN = 6.5, DUSK = 19.5; // the flag goes up and comes down (hours)

// the aircraft and the flag, built once and shared by every fortress
let GEO = null;
function geos() {
  if (GEO) return GEO;
  const part = (fn) => { const b = new MeshBuilder(false); fn(b); return b.build(); };
  GEO = {
    fighter: part((b) => modelJet(b)), fighterUp: part((b) => modelJet(b, { gear: false })),
    heli: part((b) => modelMilitaryHeli(b)), rotor: part((b) => modelBlades(b)), tail: part((b) => modelTailRotor(b)),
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
  touch(far = 1) { const P = this.places, [x, z] = P.runway.local(far * (TOUCH - P.RL), P.RV); return { x, z, h: P.runway.h + (far < 0 ? Math.PI : 0) }; }
  /** where a plane may touch down, coming in from either end */
  ends() { return [this.touch(), this.touch(-1)]; }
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

  /** for the maps: the flight-line berths of the fortress round you */
  get markers() {
    return this.at ? berths(this.at.P) : [];
  }

  /** the berth you're in, in a boat (not flying, not dived): E takes out its aircraft */
  atBerth(p) {
    const A = this.at;
    if (!A || LENT.includes(p.type) || p.submerged || p.lift > 1 || this.g.abilities.special?.flying) return null;
    return berths(A.P).find((b) => Math.hypot(p.x - b.x, p.z - b.z) < BERTH_R) || null;
  }

  /** down on the helicopter's own pad at the fortress round you? */
  onPad(p) {
    const H = this.at?.P.helipad;
    return !!H && Math.hypot(p.x - H.x, p.z - H.z) < PAD_R;
  }

  /** the prompt pill's words in a berth (abilities.js), or null */
  prompt(p) {
    const b = this.atBerth(p);
    if (!b) return null;
    return p.speed > 1.5 ? { text: `The flight line: stop in the berth to take out ${b.name}`, key: false } : { text: `Fly ${b.name}`, key: true };
  }

  /** E in a berth: up in the helicopter from its pad, or in the rocket plane at the runway's end, rolling */
  launch(p) {
    const g = this.g, b = this.atBerth(p);
    if (!b || p.speed > 1.5) return false;
    const P = this.at.P;
    this.flightLine.flight = { places: P, berth: b };
    this.flightLine.base = null;
    if (b.craft === 'milheli') { this._lift(p, P.helipad); return true; }
    this.leaving = P.id;
    this.at.flights.clear(Date.now() / 1000);
    const h = P.runway.h, [x, z] = P.runway.local(-P.RL + 12, P.RV);
    g._jetLaunch = { runway: true, deckY: P.pave - TIDE.h, heading: h, count: 5 };
    g.setBoat('rocket');
    p.place(x, z, h);
    p.lift = P.pave - TIDE.h;
    p.updateVisual(0);
    g.wake.clear();
    g.rig.snap(p);
    g.achievements.unlock('rocketPlane');
    return true;
  }

  /** you, in the helicopter on its pad, and straight up */
  _lift(p, pad) {
    const g = this.g;
    g.setBoat('milheli');
    const S = g.abilities.special;
    p.place(pad.x, pad.z, pad.h);
    S.onLand = true;
    S.alt = p.lift = pad.y - TIDE.h;
    S.trigger(p);
    p.updateVisual(0);
    g.wake.clear();
    g.rig.snap(p);
  }

  /** back in your own boat at the aircraft's berth (why: 'landed' on a fortress's runway or pad, 'crash' or 'teleport') */
  _home(p, why) {
    const g = this.g, F = this.flightLine, heli = p.type === 'milheli';
    const P = why === 'landed' && (heli ? this.at?.P : F.base?.places) || F.flight?.places || F.base?.places;
    F.base = null; F.flight = null;
    g.setBoat(g.homeBoat);
    if (why === 'teleport') return; // (a teleport puts you where you're going)
    const near = P ? null : waterNear(p.x, p.z, 6) || [p.x, p.z]; // (it came from no fortress: only in a test)
    const b = P ? berths(P)[heli ? 1 : 0] : { x: near[0], z: near[1], h: p.heading };
    p.place(b.x, b.z, b.h);
    p.lift = 0;
    p.updateVisual(0);
    g.wake.clear();
    g.world.buildAllNow(b.x, b.z);
    g.rig.snap(p);
    if (why === 'landed' && P) g.ui.toast(`Back in your boat, at ${P.name}’s flight line: E to take out ${b.name}`, 3200);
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
    const busy = new Set(), mine = this._mine(p);
    if (mine !== A.mine) this._tower(mine);
    for (const { s, id, st } of A.flights.tick(now, !!mine || this._othersUse())) {
      if (!st) continue;
      const S = A.stands[s];
      busy.add(s);
      this._pose(S, st, dt);
      S.mesh.geometry = st.y > P.y + 20 ? A.G.fighterUp : A.G.fighter; // (gear up, once well clear)
      if (!mine) this._warn(p, st, id, st.kind);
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
      H.rotor.rotation.y = H.spin; H.tail.rotation.x = H.spin * 2.3;
      H.lamps.visible = st.rotor > 0.05;
      if (st.rotor > 0.05) this._sound(H, 0.8 * st.rotor);
    });
    A.stands.forEach((S, s) => { S.lamps.visible = busy.has(s); });
    for (const S of [...A.stands, ...A.pads]) if (S.lamps.visible) S.lights.update(dt, night);
    // the rocket plane by its shed: away while you (or anyone, as far as you can tell: only you) fly it from here
    const out = this.flightLine.flight?.places.id === P.id ? p.type : null;
    A.rocket.visible = out !== 'rocket';
    A.heli.visible = out !== 'milheli'; // (and the helicopter on its pad)
    this._flag(dt, p, clock);
    A.guard.update(dt, { player: p, night });
    A.station.update(dt, { player: p, night, up: A.stands.filter((S, s) => busy.has(s) && S.root.position.y > P.pave + 25).map((S) => S.root.position) });
    this._berthMarks(p, now);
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

  /** the berths' markers while you're in a boat: a gold ring on the water in each and a column of light over it, seen
   *  from outside the gate; and as you come in through the gate, a word about where they are */
  _berthMarks(p, now) {
    const A = this.at, boat = !LENT.includes(p.type) && !p.submerged && !(p.lift > 3);
    let d = Infinity;
    for (const M of A.marks) {
      const dm = Math.hypot(p.x - M.group.position.x, p.z - M.group.position.z);
      d = Math.min(d, dm);
      M.group.visible = boat && dm < 900 && !this.g.photo.active;
      if (!M.group.visible) continue;
      M.group.position.y = TIDE.h + 0.12;
      M.ring.scale.setScalar(1 + 0.06 * Math.sin(now * 2.4));
      // (the column fades as you get to it: by then you're under it, or its gantry)
      M.column.material.opacity = 0.55 * Math.max(0, Math.min(1, (dm - 25) / 60));
    }
    const [u, v] = A.P.uv(p.x, p.z), inside = boat && Math.abs(u) < A.P.A && v > -A.P.B && v < A.P.VQ;
    if (inside && !A.told) { A.told = true; this.g.ui.toast('The flight line is on your right as you come in. Stop in a gold ring: the first, under the striped gantry, for the rocket plane, the next for the helicopter', 6000); }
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

  /** are you using this fortress's runway? 'off' taking off (until you're well away from it), 'in' coming in to land */
  _mine(p) {
    const S = this.g.abilities.special, P = this.at.P;
    if (!PLANES.includes(p.type) || !S) { this.leaving = null; return null; }
    if (S.dest?.runway && S.dest.places.id === P.id && (S.phase === 'land' || S.phase === 'wire')) return 'in';
    if (this.leaving !== P.id) return null;
    const [x, z] = P.runway.local(0, P.RV);
    if (Math.hypot(p.x - x, p.z - z) < CLEAR) return 'off';
    this.leaving = null;
    return null;
  }

  /** another player's plane on the runway, or low along either way in to it? (their own game holds the flights too) */
  _othersUse() {
    const P = this.at.P;
    for (const r of this.g.mp?.others.values() ?? []) {
      if (!PLANES.includes(r.boat?.type) || r.lift > 160) continue;
      const [u, v] = P.runway.uv(r.x, r.z);
      if (Math.abs(v - P.RV) < 60 && Math.abs(u) < P.RL + CLEAR) return true;
    }
    return false;
  }

  /** the tower, as the runway becomes yours to land on */
  _tower(mine) {
    this.at.mine = mine;
    if (mine !== 'in') return;
    this.g.audio.radioBlip(true);
    this.g.ui.toast(`${this.at.P.name} tower: the runway is yours. Our own traffic is holding for you`, 4200);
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
    const blades = (H) => {
      const rotor = new THREE.Mesh(G.rotor, g.boatMat), tail = new THREE.Mesh(G.tail, g.boatMat);
      rotor.position.set(...MILITARY.hub);
      tail.position.set(...MILITARY.tail);
      tail.rotation.set(0, 0, MILITARY.cant, 'ZYX'); // (canted over, and spinning about its own axle)
      H.add(rotor, tail);
      return { rotor, tail };
    };
    const pads = P.pads.map((s) => {
      const [pu, pv] = P.runway.uv(s.x, s.z), H = craft(G.heli, SPOTS.military);
      Object.assign(H, blades(H.root));
      H.track = heliTrack(P, pu, pv, Y);
      return H;
    });
    // the one you can take out, on its pad by the water
    const heli = new THREE.Mesh(G.heli, g.boatMat);
    blades(heli);
    heli.castShadow = true;
    heli.position.set(P.helipad.x, P.helipad.y, P.helipad.z);
    heli.rotation.y = P.helipad.h;
    root.add(heli);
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
    // the berths' markers (_berthMarks)
    const gold = (opacity, map = null) => new THREE.MeshBasicMaterial({ map, color: 0xffb52e, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    const marks = berths(P).map((b) => {
      const group = new THREE.Group(), ring = new THREE.Mesh(new THREE.RingGeometry(BERTH_R - 5.4, BERTH_R - 4, 48).rotateX(-Math.PI / 2), gold(0.8));
      const column = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 2.6, 110, 14, 1, true).rotateX(Math.PI).translate(0, 55, 0), gold(0.55, beamTexture())); // (bright at the water, fading out up in the sky)
      group.add(ring, column);
      group.position.set(b.x, 0, b.z);
      group.visible = false;
      root.add(group);
      return { group, ring, column };
    });
    g.scene.add(root);
    // the moored carrier, solid (its hull is in the fortress's sdf) and a deck a helicopter can set down on
    const C = P.carrier, carrier = new CarrierBase(g, C.x, C.z, C.h);
    const deck = (x, z) => { const [lx, lz] = carrier.local(x, z); return inPoly(lx, lz, DECK_OUTLINE) ? TIDE.h + CARRIER.deckY : -Infinity; };
    GROUNDS.push(deck);
    const guard = new FortressGuard(g, P, carrier, root), station = new TestStation(g, P, root, salt);
    this.at = { P, root, stands, pads, rocket, flag, flagAt: clockUp(g.clock), flagUp: null, lights, lamps, subs, carrier, deck, salt, G, guard, station, mine: null, flights: new FighterFlights(P, stands.map((S) => S.track), salt), heli, marks, told: false };
  }

  _drop() {
    const A = this.at;
    this.at = null;
    this.g.scene.remove(A.root);
    for (const S of [...A.stands, ...A.pads]) S.lights.dispose();
    A.guard.dispose();
    A.station.dispose();
    const glows = A.marks.flatMap((M) => [M.ring, M.column]);
    for (const o of [A.flag, A.lamps, ...glows]) o.geometry.dispose();
    for (const M of A.marks) M.column.material.map.dispose();
    for (const o of [A.lamps, ...glows]) o.material.dispose();
    A.carrier.dispose();
    const i = GROUNDS.indexOf(A.deck);
    if (i >= 0) GROUNDS.splice(i, 1);
    this.warned.clear();
  }
}

const clockUp = (clock) => (clock >= DAWN && clock < DUSK ? 1 : 0);
