// The flight-test station at the sea fortress, at work (fortressLife.js builds one with the fortress round you; its
// buildings are world/regions/fortressTest.js):
//   the tracking dishes and cameras follow whatever is flying (you first, then anyone else, then the fortress's own),
//   and sweep the sky when nothing is; mission control's aerial turns;
//   the engine stand fires every few minutes: a siren and red lamps, then twelve seconds of flame out over the wall
//   and a great cloud of steam. It goes by the wall clock, so everyone in a shared world sees the same run;
//   the oxygen tanks and tankers breathe vapour, and a second rocket plane stands in pieces in its hangar.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { glowTexture } from '../environment/nightLights.js';
import { modelRocketPlane } from '../boats/jet.js';

const RUN = { every: 240, warn: 14, burn: 12, steam: 16 }; // s: between engine runs, the siren before, the burn, and the steam clearing after
const TRACK = 9000, SLEW = 0.7; // m a dish can follow something from; rad/s it turns
const NEAR = 700; // m: near enough that the station's radio warns you of a run, and that the vapour's worth drawing
const PUFFS = 40, FLAME = 46; // the steam's clouds; m the flame reaches out past the trench

const WHITE = col('#eceae2'), PALE = col('#cfd4d4'), STEEL = col('#8f989d'), DARK = col('#2a2e33'), ORANGE = col('#e0662a'), YELLOW = col('#d8b23a'), GREEN = col('#3a5236'), SILVER = col('#c3c8cb'), RED = col('#b8372a');

/** where in its cycle a stand's engine is at `now` (salt 0..1: this fortress's own offset): s from ignition, negative
 *  before it, the siren going at -RUN.warn */
export function runAt(now, salt) {
  const t = now + salt * RUN.every;
  return t - Math.floor(t / RUN.every) * RUN.every - RUN.warn;
}

let GEO = null;
function geos() {
  if (GEO) return GEO;
  const part = (fn) => { const b = new MeshBuilder(false); fn(b); return b.build(); };
  GEO = {
    // a dish 1 m in radius looking along +z, turning up and down about the origin; and the fork it turns in
    dish: part((b) => {
      const N = 20, R = 4, P = (i, a) => { const r = i / R; return [Math.cos(a) * r, Math.sin(a) * r, 0.12 + r * r * 0.32]; };
      for (let i = 0; i < R; i++) for (let k = 0; k < N; k++) {
        const a0 = (k / N) * Math.PI * 2, a1 = ((k + 1) / N) * Math.PI * 2, m = (a0 + a1) / 2, n = [-Math.cos(m) * 0.5, -Math.sin(m) * 0.5, 1];
        b.quad(P(i, a0), P(i, a1), P(i + 1, a1), P(i + 1, a0), (k + i) % 2 ? WHITE : PALE, n);
        b.quad(P(i, a0), P(i, a1), P(i + 1, a1), P(i + 1, a0), i === R - 1 ? ORANGE : STEEL, n.map((v) => -v));
      }
      for (let k = 0; k < N; k += 2) { const a = (k / N) * Math.PI * 2; b.rod([Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0.02], [Math.cos(a) * 0.95, Math.sin(a) * 0.95, 0.38], 0.014, STEEL); }
      for (const a of [0.5, 2.6, 4.7]) b.rod([Math.cos(a) * 0.8, Math.sin(a) * 0.8, 0.32], [0, 0, 1.02], 0.014, DARK);
      b.box(-0.07, -0.07, 0.95, 0.07, 0.07, 1.12, RED);
      b.box(-0.2, -0.2, -0.28, 0.2, 0.2, 0.12, STEEL, { bottom: true }); b.box(-0.14, -0.14, -0.55, 0.14, 0.14, -0.28, DARK, { bottom: true });
    }),
    fork: part((b) => { b.cyl(0, 0, -0.62, -0.5, 0.3, 0.3, 14, STEEL); for (const s of [-1, 1]) b.box(Math.min(s * 0.2, s * 0.28), -0.5, -0.16, Math.max(s * 0.2, s * 0.28), 0.14, 0.16, WHITE); b.box(-0.28, -0.5, -0.16, 0.28, -0.34, 0.16, WHITE); }),
    // a tracking camera: long lenses side by side, and the seat its operator turns with it
    camera: part((b) => { for (const [x, y, r, l] of [[-0.32, 0.1, 0.2, 1.7], [0.3, 0.16, 0.13, 1.3], [0.3, -0.16, 0.1, 1.0]]) { b.withPlacement(x, y, 0, 0, () => { for (let k = 0; k < 10; k++) { const a0 = (k / 10) * 6.283, a1 = ((k + 1) / 10) * 6.283, P = (a, z) => [Math.cos(a) * r, Math.sin(a) * r, z]; b.quad(P(a0, -0.4), P(a1, -0.4), P(a1, l), P(a0, l), WHITE, [Math.cos((a0 + a1) / 2), Math.sin((a0 + a1) / 2), 0]); b.tri([0, 0, l - 0.05], P(a0, l - 0.05), P(a1, l - 0.05), DARK, [0, 0, 1]); } }); } b.box(-0.6, -0.35, -0.5, 0.6, 0.4, 0.2, STEEL, { bottom: true }); }),
    mount: part((b) => { b.cyl(0, 0, -1, -0.3, 0.3, 0.22, 8, STEEL); for (const s of [-1, 1]) b.box(s * 0.66 - 0.06, -0.4, -0.2, s * 0.66 + 0.06, 0.15, 0.2, YELLOW); b.box(-0.7, -0.5, -0.2, 0.7, -0.38, 0.2, YELLOW, { bottom: true }); }),
    radar: part((b) => { for (let k = -5; k < 5; k++) { const c = (x) => 0.5 - x * x * 0.02; b.quad([k * 0.7, 0, c(k * 0.7)], [(k + 1) * 0.7, 0, c((k + 1) * 0.7)], [(k + 1) * 0.7, 1.7, c((k + 1) * 0.7) + 0.4], [k * 0.7, 1.7, c(k * 0.7) + 0.4], k % 2 ? WHITE : ORANGE, [0, 0, 1]); b.quad([k * 0.7, 0, c(k * 0.7)], [(k + 1) * 0.7, 0, c((k + 1) * 0.7)], [(k + 1) * 0.7, 1.7, c((k + 1) * 0.7) + 0.4], [k * 0.7, 1.7, c(k * 0.7) + 0.4], STEEL, [0, 0, -1]); } b.rod([0, -0.6, 0], [0, 0.9, 0.2], 0.16, STEEL); b.rod([0, 0.2, 0.3], [0, 0.6, 2.1], 0.05, DARK); b.box(-0.3, 0.5, 2, 0.3, 0.8, 2.3, DARK); }),
    bench: part(modelInPieces),
    // the flame: from the engine's mouth down into the trench, and out of it (along +z from the origin, 1 m long)
    flame: new THREE.CylinderGeometry(0.5, 1, 1, 14, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 0.5),
    tongue: new THREE.ConeGeometry(1, 1, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5),
  };
  return GEO;
}

// the second rocket plane, on trestles with its wings, its fins' panels and its engine off it (nose +z, like the first)
function modelInPieces(b) {
  b.withPlacement(0, 0.35, -0.5, 0, () => modelRocketPlane(b, { gear: false, canopy: false, wings: false, engine: false }));
  for (const z of [3.4, -4.4]) { b.box(-1.1, 1.5, z - 0.14, 1.1, 1.78, z + 0.14, YELLOW, { bottom: true }); for (const s of [-1, 1]) { b.rod([s * 0.9, 1.6, z], [s * 1.3, 0, z - 0.6], 0.06, YELLOW); b.rod([s * 0.9, 1.6, z], [s * 1.3, 0, z + 0.6], 0.06, YELLOW); } }
  // its open cockpit and bays: dark hollows, their panels leant against the trestles, pipes and wires hanging out
  b.box(-0.3, 3.08, 2.6, 0.3, 3.24, 4.4, DARK); b.box(0.66, 2.35, -1.6, 1.06, 2.75, 0.6, DARK); b.box(-1.06, 2.35, -3.6, -0.66, 2.75, -2.0, DARK);
  for (const [z, c] of [[-1.2, ORANGE], [-0.6, YELLOW], [0.1, RED]]) { b.rod([1.02, 2.5, z], [1.4, 1.7, z + 0.1], 0.03, c); b.rod([1.4, 1.7, z + 0.1], [1.2, 1.0, z + 0.2], 0.03, c); }
  // the wings and tailplanes, flat on padded racks either side
  for (const s of [-1, 1]) {
    for (const z of [-2.6, 0.4]) { b.box(s * 5 - 1.6, 0, z - 0.08, s * 5 + 1.6, 0.8, z + 0.08, STEEL); b.box(s * 5 - 1.6, 0.8, z - 0.12, s * 5 + 1.6, 0.9, z + 0.12, ORANGE); }
    const W = [[-1.25, 1.4], [1.25, -1.0], [1.25, -2.0], [-1.25, -3.2]].map(([x, z]) => [s * (5 + x), z]);
    b.quad(...W.map(([x, z]) => [x, 1.04, z]), GREEN, [0, 1, 0]); b.quad(...W.map(([x, z]) => [x, 0.9, z]), shade(GREEN, 0.7), [0, -1, 0]);
    for (let i = 0; i < 4; i++) { const [x0, z0] = W[i], [x1, z1] = W[(i + 1) % 4]; b.quad([x0, 0.9, z0], [x1, 0.9, z1], [x1, 1.04, z1], [x0, 1.04, z0], shade(GREEN, 0.85), [x0 + x1 - 10 * s, 0, z0 + z1 + 2.4]); }
  }
  // the engine, on its trolley behind: the chamber and its pumps, and the bell
  b.withPlacement(0, 0, -11, 0, () => {
    b.box(-0.8, 0.35, -1.4, 0.8, 0.5, 1.5, YELLOW, { bottom: true }); for (const x of [-0.7, 0.7]) for (const z of [-1.1, 1.2]) b.cyl(x, z, 0, 0.35, 0.16, 0.16, 8, DARK);
    b.box(-0.5, 0.5, -0.3, 0.5, 1.1, 1.3, STEEL); b.dome(-0.35, 1.0, 1.1, 0.32, SILVER, 10, 4); b.dome(0.35, 1.0, 1.1, 0.32, SILVER, 10, 4); b.rod([-0.3, 0.8, -0.4], [0.35, 1.3, 0.6], 0.07, ORANGE); b.rod([0.3, 0.7, -0.5], [0.1, 1.35, 0.9], 0.07, SILVER);
    for (let k = 0; k < 14; k++) { const a0 = (k / 14) * 6.283, a1 = ((k + 1) / 14) * 6.283, P = (a, r, z) => [Math.cos(a) * r, 0.95 + Math.sin(a) * r, z], m = (a0 + a1) / 2; for (const [r0, z0, r1, z1] of [[0.18, -0.3, 0.32, -0.8], [0.32, -0.8, 0.44, -1.6]]) { b.quad(P(a0, r0, z0), P(a1, r0, z0), P(a1, r1, z1), P(a0, r1, z1), shade(STEEL, 0.75), [Math.cos(m), Math.sin(m), 0]); b.quad(P(a0, r0 * 0.96, z0), P(a1, r0 * 0.96, z0), P(a1, r1 * 0.96, z1), P(a0, r1 * 0.96, z1), DARK, [-Math.cos(m), -Math.sin(m), 0]); } }
  });
  // a step-ladder to the cockpit, tool trolleys
  for (const s of [-0.25, 0.25]) b.rod([-2.6, 0, 3.4 + s], [-1.0, 2.6, 3.4 + s], 0.04, SILVER); for (let k = 1; k < 7; k++) b.rod([-2.6 + k * 0.228, k * 0.37, 3.15], [-2.6 + k * 0.228, k * 0.37, 3.65], 0.03, SILVER);
  for (const [x, z] of [[2.4, 1.6], [-2.2, -3.4]]) { b.box(x - 0.4, 0.15, z - 0.3, x + 0.4, 0.9, z + 0.3, RED); for (const y of [0.35, 0.55, 0.75]) b.box(x - 0.36, y, z + 0.3, x + 0.36, y + 0.03, z + 0.32, SILVER); }
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class TestStation {
  /** P: fortressPlaces; root: the fortress's group; salt: this fortress's own number */
  constructor(g, P, root, salt) {
    this.g = g; this.P = P; this.salt = salt;
    const G = geos(), T = P.test, group = (this.root = new THREE.Group());
    root.add(group);
    const add = (geo, m = g.boatMat, to = group) => { const o = new THREE.Mesh(geo, m); o.castShadow = m === g.boatMat; to.add(o); return o; };
    // the dishes and the cameras: each a fork that turns, holding what tips up and down in it
    this.trackers = [...T.dishes.map((D) => ({ D, s: D.r, up: 0.62 * D.r, a: G.fork, b: G.dish })), ...T.cameras.map((D) => ({ D, s: 1, up: 1, a: G.mount, b: G.camera }))].map(({ D, s, up, a, b }, k) => {
      const turn = add(a), tip = add(b, g.boatMat, turn);
      turn.position.set(D.x, D.y + up, D.z); turn.scale.setScalar(s); turn.rotation.y = D.h + k;
      tip.rotation.x = -0.5;
      return { turn, tip, k };
    });
    this.radar = add(G.radar); this.radar.position.set(T.radar.x, T.radar.y, T.radar.z);
    const pieces = add(G.bench); pieces.position.set(T.shop.x, P.y + 0.05, T.shop.z); pieces.rotation.y = T.shop.h + Math.PI;
    // the stand's fire, steam and red lamps
    const S = T.stand, fire = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    this.fire = new THREE.Group(); this.fire.position.set(S.x, 0, S.z); this.fire.rotation.y = S.h; group.add(this.fire);
    this.mats = [fire(0xff7a2a, 0.62), fire(0xffd890, 0.7)];
    this.mats[0].blending = THREE.NormalBlending; // (added on to a bright sky it was only white)
    this.jets = this.mats.flatMap((m, i) => {
      const down = add(G.flame, m, this.fire), out = add(G.tongue, m, this.fire), k = i ? 0.5 : 1;
      down.position.set(0, S.nozzle, 0); down.rotation.x = Math.PI / 2; down.scale.set(1.5 * k, 1.5 * k, 4.6);
      out.position.set(0, S.slot[1], S.slot[0] - 5);
      return [{ m: down, k }, { m: out, k, out: true }];
    });
    this.diamonds = Array.from({ length: 5 }, (_, i) => { const m = add(G.tongue, this.mats[1], this.fire); m.position.set(0, S.slot[1], S.slot[0] + 1 + i * 4.6); return m; });
    const sprite = (o) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, opacity: 0, ...o })); group.add(s); return s; };
    this.glare = sprite({ color: 0xffa050, blending: THREE.AdditiveBlending, fog: false }); this.glare.scale.setScalar(70);
    this.glare.position.set(S.x + Math.sin(S.h) * 14, S.slot[1] + 1, S.z + Math.cos(S.h) * 14);
    this.lamps = [-1, 1].map((s) => { const L = sprite({ color: 0xff2a1a, blending: THREE.AdditiveBlending, fog: false }); L.scale.setScalar(7); L.position.set(S.x + Math.cos(S.h) * 5 * s, P.y + 32.4, S.z - Math.sin(S.h) * 5 * s); return L; });
    this.steam = Array.from({ length: PUFFS }, () => sprite({ color: 0xf4f4f0 }));
    this.told = false; this.was = null; this.breath = 0;
    this.skip = 0; // s the engine's clock is put forward (the smoke check's: nobody waits four minutes for a run)
  }

  /** up: where the fortress's own planes in the air are */
  update(dt, { player: p, night, up }) {
    const now = Date.now() / 1000;
    this.radar.rotation.y -= dt * 1.1;
    this._track(dt, p, up, now);
    this._engine(p, runAt(now + this.skip, this.salt), now, night);
    this._vapour(dt, p);
  }

  // what they're following: you if you're flying, then the nearest other player who is, then the fortress's own
  _target(p, up) {
    const { x: cx, z: cz } = this.P.tower, near = (q) => Math.hypot(q.x - cx, q.z - cz) < TRACK;
    if ((p.lift || 0) > 12 && near(p)) return { x: p.x, y: p.lift, z: p.z };
    const others = [...(this.g.mp?.others.values() ?? [])].filter((r) => r.lift > 12 && near(r)).map((r) => ({ x: r.x, y: r.lift, z: r.z }));
    return [...others, ...up].sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz))[0] || null;
  }

  _track(dt, p, up, now) {
    const T = (this.target = this._target(p, up));
    for (const { turn, tip, k } of this.trackers) {
      const o = turn.position, dx = T ? T.x - o.x : 0, dz = T ? T.z - o.z : 0;
      const yaw = T ? Math.atan2(dx, dz) : now * 0.05 + k * 1.3, pitch = T ? Math.atan2(T.y - o.y, Math.hypot(dx, dz)) : 0.5 + Math.sin(now * 0.07 + k) * 0.25;
      turn.rotation.y = wrap(turn.rotation.y + clamp(wrap(yaw - turn.rotation.y), -SLEW * dt, SLEW * dt));
      tip.rotation.x += clamp(-clamp(pitch, 0.04, 1.45) - tip.rotation.x, -SLEW * dt, SLEW * dt);
    }
  }

  _engine(p, t, now, night) {
    const S = this.P.test.stand, burning = t >= 0 && t < RUN.burn, about = t >= -RUN.warn && t < RUN.burn + RUN.steam;
    const d = Math.hypot(p.x - S.x, p.z - S.z), was = this.was;
    this.was = t;
    this.burning = burning;
    // (come into range half way through one, you see what's left of it; its sounds are only from their start)
    if (was !== null && was < -RUN.warn + 0.05 && t >= -RUN.warn + 0.05 && t < 0) {
      this._siren();
      if (d < NEAR && !this.told) { this.told = true; this.g.audio.radioBlip(true); this.g.ui.toast('Test stand: engine run in fourteen seconds. Keep clear of the trench', 3400); }
    }
    if (was !== null && was < 0 && burning && t < 1) { this._roar(); if (d < 500) this.g.rig.addShake(0.25); }
    for (const L of this.lamps) L.material.opacity = t >= -RUN.warn && t < RUN.burn ? 0.5 + 0.5 * Math.sin(now * 9) : 0;
    // the flame: up in a third of a second, flickering, and out
    const f = burning ? Math.min(1, t / 0.35) * Math.min(1, (RUN.burn - t) / 0.4) : 0;
    this.fire.visible = this.glare.visible = f > 0.01;
    if (this.fire.visible) {
      const w = () => 0.93 + Math.random() * 0.14;
      for (const { m, k, out } of this.jets) if (out) m.scale.set(2.9 * k * w(), 2.3 * k * w(), (FLAME + 5) * (k < 1 ? 0.55 : 1) * f * w()); else m.scale.z = 4.6 * f;
      this.diamonds.forEach((m, i) => m.scale.set(0.95 - i * 0.12, 0.95 - i * 0.12, 3.2 * f * w()));
      this.glare.material.opacity = f * (0.1 + 0.6 * night) * w();
    }
    // the steam: clouds born at the trench's mouth one after another, rolling out over the sea, up and away
    const life = RUN.steam * 0.8, fx = Math.sin(S.h), fz = Math.cos(S.h);
    this.steam.forEach((s, i) => {
      const born = (i / PUFFS) * life, age = about ? t - born - Math.floor((t - born) / life) * life : 0, start = t - age;
      s.visible = about && start >= 0 && start < RUN.burn;
      if (!s.visible) return;
      const k = age / life, r = 24 + k * 75, side = Math.sin(i * 2.4) * (4 + k * 22);
      s.position.set(S.x + fx * r + fz * side, 3 + k * k * 42 + Math.cos(i * 1.7) * 3, S.z + fz * r - fx * side);
      s.scale.setScalar(12 + k * 46);
      s.material.opacity = 0.95 * Math.min(1, age / 0.5) * (1 - k);
      s.material.color.setScalar(1 - night * 0.75);
    });
  }

  // the siren: three slow wails, up and down
  _siren() {
    const a = this.g.audio;
    if (!a.ctx) return;
    const t0 = a.ctx.currentTime + 0.05, o = a.ctx.createOscillator(), e = a.ctx.createGain(), S = this.P.test.stand;
    o.type = 'triangle';
    for (let k = 0; k < 3; k++) { o.frequency.setValueAtTime(310, t0 + k * 3); o.frequency.linearRampToValueAtTime(640, t0 + k * 3 + 1.4); o.frequency.linearRampToValueAtTime(310, t0 + k * 3 + 2.95); }
    e.gain.setValueAtTime(0, t0); e.gain.linearRampToValueAtTime(0.16, t0 + 0.4); e.gain.setValueAtTime(0.16, t0 + 8.4); e.gain.linearRampToValueAtTime(0, t0 + 9);
    o.connect(e).connect(a.space.once(9.2, { x: S.x, y: this.P.y + 30, z: S.z, ref: 60, max: 1600 }));
    o.start(t0); o.stop(t0 + 9.1);
  }

  // the engine: a deep roar with a crackle on it, for as long as it burns, rolling off over the sea after
  _roar() {
    const a = this.g.audio;
    if (!a.ctx) return;
    const t0 = a.ctx.currentTime, S = this.P.test.stand, end = t0 + RUN.burn, out = a.space.once(RUN.burn + 3, { x: S.x, y: this.P.y + 10, z: S.z, ref: 130, max: 3400, bus: 'engine' });
    for (const [buffer, type, freq, vol] of [[a.brown, 'lowpass', 260, 0.9], [a.white, 'bandpass', 900, 0.16]]) {
      const n = a.ctx.createBufferSource(), q = a.ctx.createBiquadFilter(), e = a.ctx.createGain();
      n.buffer = buffer; n.loop = true;
      q.type = type; q.frequency.value = freq;
      e.gain.setValueAtTime(0, t0); e.gain.linearRampToValueAtTime(vol, t0 + 0.25); e.gain.setValueAtTime(vol, end - 0.4); e.gain.exponentialRampToValueAtTime(0.001, end + 2.4);
      n.connect(q).connect(e).connect(out);
      n.start(t0); n.stop(end + 2.5);
    }
  }

  // the cold tanks' breath: small white puffs off their vents, only while you're near enough to see them
  _vapour(dt, p) {
    const T = this.P.tower;
    if (Math.hypot(p.x - T.x, p.z - T.z) > NEAR || (this.breath -= dt) > 0) return;
    this.breath = 0.09;
    const V = this.P.test.vents, v = V[Math.floor(Math.random() * V.length)];
    this.g.spray.spawn(v.x, v.y, v.z, 0.6 + Math.random() * 0.8, 1.6 + Math.random(), (Math.random() - 0.5) * 0.8, 1.6 + Math.random(), 0.8 + Math.random() * 0.9);
  }

  dispose() {
    this.root.parent?.remove(this.root); // (its shapes are shared by every fortress)
    for (const m of [...this.mats, ...[this.glare, ...this.lamps, ...this.steam].map((s) => s.material)]) m.dispose();
  }
}
