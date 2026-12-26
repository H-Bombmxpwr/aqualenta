// The great islands: a cable car up from the shore beside the town to a summit (its way is laid out in
// world/islandLayout.js, which keeps trees and houses out of it), and a hang glider to fly down on. A/D lean it into a
// turn, W dives for speed, S slows it. It sinks all the while, but the air rises over the slopes and in columns of warm
// air, each with birds circling up in it: find them and you stay up as long as you like. Come down on the water by your
// boat.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { hugeNear, cableway, cableY, islandHeight, forestAt } from '../world/islandLayout.js';
import { terrainAt, roofAt } from '../boats/seaplane.js';
import { hash } from '../core/rng.js';
import { Attraction, toWorld, toGrid, sdfWorld, openWater, clamp, wrap, free, flock, wheel, seaY } from './game.js';

const CAR = 24; // m/s up the cable (Shift: half as fast again)
const CEILING = 520; // m: the warm air thins out up here
const CORE = 56; // m: a warm column's radius
const HOME = 120; // m: this near your boat is "by" it
const STONE = col('#b9ab90'), TILE = col('#b0573a'), TIMBER = col('#7a5a3a'), STEEL = col('#59605f'), RED = col('#c23b2c'), CREAM = col('#f1e8d2');

export class HangGlider extends Attraction {
  static id = 'hangGlider';
  static verb = 'Take the cable car up to the hang glider';
  static see = 1500; // m: (the islands are kilometres across, and the cable car stands up a mountain)

  /** the great island near a grid point whose cable car starts nearest it (attractions.js) */
  static find(gx, gz) {
    let best = null;
    for (const isl of hugeNear(gx, gz)) {
      const W = cableway(isl), d = W && Math.hypot(W.base.x - gx, W.base.z - gz);
      if (W && (!best || d < best.d)) best = { d, isl };
    }
    return best && best.isl;
  }

  static place(isl) {
    const W = cableway(isl), [bx, bz] = toWorld(W.base.x, W.base.z), [ox, oz] = toWorld(W.base.x - W.dx * 44, W.base.z - W.dz * 44);
    const at = openWater(ox, oz, 13);
    return { x: at.x, z: at.z, h: Math.atan2(bx - at.x, bz - at.z), W, isl, airs: warmAir(isl, W) };
  }

  static scenery(g, place) {
    const W = place.W, root = new THREE.Group(), cars = [carMesh(g), carMesh(g)];
    root.add(works(g, W), cable(W), ...cars);
    const birds = flock(place.airs.length * 5), rack = gliderMesh(g);
    root.add(birds);
    // the glider waiting on its ramp at the top
    const [rx, , rz] = on(W, W.len - HEAD, 0), yaw = yawOf(W, -1);
    rack.position.set(rx, W.top.y + DECK, rz); rack.rotation.y = yaw;
    root.add(rack);
    g.scene.add(root);
    let t = 0;
    return {
      root, rack,
      update(dt, game) {
        t += dt;
        const u = game ? game.u : 0; // (one car goes up as the other comes down)
        cars[0].visible = !game || game.phase !== 'ride'; // (yours: the game's own)
        for (const [k, c] of cars.entries()) { const q = k ? W.len - 6 - u : 6 + u, [x, y, z] = on(W, q, k ? 2.2 : -2.2); c.position.set(x, y, z); c.rotation.y = yawOf(W, 1); }
        rack.visible = !game;
        const eye = g.camera.position, far = Math.hypot(eye.x - rx, eye.z - rz) < 1500;
        birds.visible = far;
        if (far) circle(birds, place.airs, t, game && game.phase === 'fly' ? game.y + 14 : 0);
      },
      dispose() { free(root, g); },
    };
  }

  /** the glider and you under it; and, on the way up, the car it rides on the roof of (when it's dead level: flying it
   *  never quite is) */
  static prop(g) {
    const root = new THREE.Group(), wing = gliderMesh(g), car = carMesh(g);
    car.position.y = -3.3;
    root.add(wing, car);
    root.userData.car = car;
    return root;
  }
  static posed(prop) { prop.userData.car.visible = prop.rotation.x === 0; }
  static heard(g, n, at) { if (n === 1) g.audio.whoosh(at); else g.audio.splash(0, at); }

  constructor(g, place, scenery) {
    super(g, place);
    this.S = scenery;
    this.W = place.W;
    this.phase = 'ride'; // up the cable; 'ramp' at the top; 'run' off it; 'fly'
    this.u = 0;
    this.v = 0; this.bank = 0; this.nose = 0; this.vy = 0;
    this.air = 0; // s flown
    this.top = 0;
    this.beepT = 0;
    this.prop = HangGlider.prop(g);
    g.scene.add(this.prop);
    this._onCar();
  }

  _onCar() {
    const [x, y, z] = on(this.W, 6 + this.u, -2.2);
    this.x = x; this.y = y + 3.3 - seaY(); this.z = z; this.h = yawOf(this.W, 1);
  }

  start() { this.say('Up you go, with the glider on the roof. Birds circling mark the warm air that will carry you'); }

  /** what the world is built and the air cleared round, while you're away from the boat (core/game.js) */
  get focus() { const F = (this._focus ||= {}); F.x = this.x; F.z = this.z; F.vx = Math.sin(this.h) * this.v; F.vz = Math.cos(this.h) * this.v; F.lift = this.y; return F; }

  get panel() {
    if (this.phase === 'ride') return { title: 'The cable car', big: `${Math.round(this.y)} m`, sub: `of ${Math.round(this.W.top.y)} m` };
    if (this.phase === 'ramp' || this.phase === 'run') return { title: 'The hang glider', big: `${Math.round(this.y)} m`, sub: 'Your boat’s down there on the water' };
    const P = this.place, dx = P.x - this.x, dz = P.z - this.z, up = this.vy;
    return {
      title: 'The hang glider', time: this.air, up: true, dist: Math.hypot(dx, dz), bearing: Math.atan2(dx, dz) - this.h,
      sub: `${Math.round(this.y)} m up · ${up > 0.3 ? `rising ${up.toFixed(1)}` : `sinking ${Math.max(0, -up).toFixed(1)}`} m/s`,
    };
  }
  get hint() {
    if (this.phase === 'ride') return '<kbd>E</kbd> straight to the top  <kbd>T</kbd> leave';
    if (this.phase === 'ramp') return '<kbd>E</kbd> Run and jump off';
    if (this.phase === 'run') return '';
    if (this.y < 25) return 'Come down on the water, near your boat';
    return '<kbd>A</kbd> <kbd>D</kbd> turn  <kbd>W</kbd> dive  <kbd>S</kbd> slow  · circle where the birds do to climb';
  }
  get pose() { return [this.x, this.y, this.z, this.h, this.phase === 'ride' ? 0 : this.nose || 0.01, this.bank]; }

  press() {
    if (this.phase === 'ride') { this.u = this.W.len - 12; this.look = null; }
    else if (this.phase === 'ramp') { this.phase = 'run'; this.v = 2; }
  }

  update(dt, k) {
    if (this.phase === 'ride') this._ride(dt, k);
    else if (this.phase === 'ramp' || this.phase === 'run') this._run(dt);
    else this._fly(dt, k);
    if (this.g.attractions.on !== this) return;
    const P = this.prop;
    P.position.set(this.x, this.y + seaY(), this.z);
    P.rotation.set(this.phase === 'ride' ? 0 : this.nose || 0.01, this.h, this.bank, 'YXZ');
    HangGlider.posed(P);
  }

  _ride(dt, k) {
    const left = this.W.len - 12 - this.u, want = Math.min(CAR * (k.shift ? 1.5 : 1), 2 + left * 0.7);
    this.v += clamp(want - this.v, -9 * dt, 5 * dt);
    this.u = Math.min(this.W.len - 12, this.u + this.v * dt);
    this._onCar();
    if (left > 0.3) return;
    this.phase = 'ramp';
    this.v = 0;
    this.r = 0; // m down the ramp
    this.h = yawOf(this.W, -1); // (off it back over the way you came, the sea ahead)
    this.look = null;
    this._onRamp();
    this.g.audio.bump(0.6);
  }

  _onRamp() {
    const [x, , z] = on(this.W, this.W.len - HEAD - this.r, 0);
    this.x = x; this.z = z; this.y = this.W.top.y + DECK - this.r * FALL - seaY();
  }

  _run(dt) {
    if (this.phase === 'ramp') return;
    this.v = Math.min(10, this.v + 5.5 * dt);
    this.r += this.v * dt;
    this._onRamp();
    if (this.r < RAMP) return;
    this.phase = 'fly';
    this.vy = 0;
    this.sound(1);
  }

  /** how fast the air under it is going up: over the slopes, and in the columns the birds circle in */
  _lift() {
    let up = 0;
    for (const A of this.place.airs) { const d = Math.hypot(this.x - A.x, this.z - A.z) / CORE; if (d < 2.5) up += A.up * Math.exp(-d * d); }
    // the breeze pushed up a steep slope, close over it
    const h = terrainAt(this.x, this.z), agl = this.y - h;
    if (h > 4 && agl < 80) {
      const s = Math.hypot(terrainAt(this.x + 12, this.z) - h, terrainAt(this.x, this.z + 12) - h) / 12;
      up += 2.1 * clamp((s - 0.12) / 0.4, 0, 1) * (1 - agl / 80);
    }
    return up * clamp((CEILING - this.y) / 90, 0, 1);
  }

  _fly(dt, k) {
    this.air += dt;
    const was = this.v, want = 11.5 + (k.up > 0 ? 8.5 : 2.8) * k.up;
    this.v += (want - this.v) * Math.min(1, dt * 0.9);
    this.bank += (k.side * 0.72 - this.bank) * Math.min(1, dt * 2.2); // (D leans it right, its left wing up)
    this.h = wrap(this.h - (9.8 * Math.tan(this.bank) / this.v) * dt);
    // its sink, more the faster or the steeper the turn; and height bought with speed, or the other way about
    const sink = (0.95 + 0.013 * (this.v - 10.5) ** 2) / Math.cos(this.bank) ** 1.5;
    const vy = this._lift() - sink;
    this.vy += (vy - this.vy) * Math.min(1, dt * 1.6);
    this.y += this.vy * dt + ((was * was - this.v * this.v) / 19.6) * 0.7;
    this.x += Math.sin(this.h) * this.v * dt; this.z += Math.cos(this.h) * this.v * dt;
    this.nose += ((this.v - 11.5) * 0.045 + 0.03 - this.vy * 0.03 - this.nose) * Math.min(1, dt * 3);
    this.top = Math.max(this.top, this.y);
    this.g.audio.waterJet(clamp((this.v - 6) / 26, 0.05, 0.6)); // (the wind in the wires)
    // the climb meter's pips, quicker and higher the better the air
    if ((this.beepT -= dt) < 0 && this.vy > 0.4) { this.beepT = clamp(0.75 - this.vy * 0.13, 0.2, 0.7); this.g.audio.beep(520 + this.vy * 130, 0.07); }
    this._down();
  }

  /** has it come down? On the water, on the ground, in the trees or on a roof */
  _down() {
    const [x, z] = [this.x, this.z], land = sdfWorld(x, z) < 0;
    if (!land) { if (this.y <= 0.9) this._landed(true); return; }
    const h = terrainAt(x, z) - seaY();
    let top = h + 1.2, how = 'Down on dry land';
    if (h > 0.6) { const isl = this.place.isl, [gx, gz] = toGrid(x, z); if (forestAt(isl, gx, gz, h) > 0.5 && islandHeight(isl, gx, gz) > 0.9) { top = h + 6; how = 'Down in the treetops'; } }
    else { const r = roofAt(x, z); if (r > 1) { top = r; how = 'Down on the rooftops'; } }
    if (this.y < top) this._landed(false, how);
  }

  _landed(wet, how) {
    const d = Math.hypot(this.x - this.place.x, this.z - this.place.z), s = Math.round(this.air), near = wet && d < HOME;
    if (wet) { this.sound(2); this.g.spray.burst(this.x, this.z, 0, 0, 2); } else this.g.audio.bump(1.4);
    const [better, best] = this.best(s), eur = wet ? Math.min(250, 40 + s) + (near ? 100 : 0) : 0;
    if (near) this.trophy();
    this.g.audio.fanfare(near);
    this.say(`${near ? 'Down on the water, right by your boat' : wet ? `Down on the water, ${Math.round(d)} m from your boat` : `${how}: they’ve carried you back to your boat`}. ${clock(s)} in the air, ${Math.round(this.top)} m at the top${this.pay(eur)}${better ? ' (your longest)' : ` (your longest: ${clock(best)})`}`, 6500);
    this.finish();
  }

  over() {
    this.g.audio.waterJet(0);
    free(this.prop, this.g);
  }

  camera(cam, dt) {
    const fx = Math.sin(this.h), fz = Math.cos(this.h), y = this.y + seaY(), { x, z } = this;
    if (this.phase === 'ride') return this.aimCamera(cam, dt, [x - fx * 15 + fz * 7, y + 3.5, z - fz * 15 - fx * 7], [x + fx * 14, y - 1, z + fz * 14], 4);
    // (on the ramp from beside it, the drop and the sea beyond: the station's right behind)
    if (this.phase !== 'fly') return this.aimCamera(cam, dt, [x - fx * 4.5 + fz * 8, y + 2.6, z - fz * 4.5 - fx * 8], [x + fx * 5, y - 0.2, z + fz * 5], 5);
    const back = 10 + (this.v - 11) * 0.35;
    this.aimCamera(cam, dt, [x - fx * back, y + 3.4, z - fz * back], [x + fx * 14, y - 1.2 + this.vy * 0.4, z + fz * 14], 5);
  }
}

const RAMP = 14, HEAD = 9, FALL = 0.1; // m: the run off the top, how far from the cable's end it starts; and its slope
const DECK = 4.1; // m: you, over the summit's ground, at the head of it
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** a point of the cable u metres along, v to one side: [x, y (world), z] */
function on(W, u, v) {
  const [x, z] = toWorld(W.base.x + W.dx * u - W.dz * v, W.base.z + W.dz * u + W.dx * v);
  return [x, cableY(W, clamp(u, 0, W.len)), z];
}
/** which way the cable runs (s = 1 up, -1 down), as a heading */
function yawOf(W, s) { const [ax, , az] = on(W, W.len * 0.4, 0), [bx, , bz] = on(W, W.len * 0.6, 0); return Math.atan2((bx - ax) * s, (bz - az) * s); }

/** the island's columns of warm air: over its slopes and its town, never far from the cable */
function warmAir(isl, W) {
  const out = [], mx = W.top.x, mz = W.top.z;
  for (let k = 0; k < 40 && out.length < 6; k++) {
    const a = hash(isl.I * 97 + k, isl.J, 9720) * Math.PI * 2, r = 130 + hash(isl.I * 97 + k, isl.J, 9721) * 520;
    const gx = mx + Math.cos(a) * r, gz = mz + Math.sin(a) * r, h = islandHeight(isl, gx, gz);
    if (h < 3) continue; // (over the water the air's cool)
    const [x, z] = toWorld(gx, gz);
    if (out.some((q) => Math.hypot(q.x - x, q.z - z) < 190)) continue;
    out.push({ x, z, h, up: 4.2 + hash(isl.I * 97 + k, isl.J, 9722) * 1.8 });
  }
  return out;
}

/** the birds in the columns: with the glider's height y, to climb with it (big ones: they have to be seen across the island) */
const circle = (m, airs, t, y) => wheel(m, airs.map((A) => ({ x: A.x, z: A.z, y: clamp(Math.max(y, A.h + 60) - 12, A.h + 25, CEILING - 40), r: 14, up: 9 })), t, 2.4);

// ---------- what's built ----------
/** the glider and its pilot, hung prone under it: the pilot at the origin, nose toward +z */
export function gliderMesh(g) {
  const b = new MeshBuilder(false), SAIL = ['#d8452f', '#f2b632', '#f4efe2', '#2f7f9c'].map(col), AL = col('#c9ced0'), y = 1.45;
  const nose = [0, y + 0.1, 1.7];
  for (const s of [-1, 1]) {
    // the sail in gores, nose to wingtip, drooping a little to the tips
    const P = (q) => [s * 4.9 * q, y + 0.12 + 0.25 * Math.sin(q * 3) - 0.1 * q, 1.7 - 2.5 * q], T = (q) => [s * 4.9 * q, y + 0.1 + 0.42 * Math.sin(q * 2.6) * (1 - q * 0.5), -1.15 - 0.55 * q + 0.35 * Math.sin(q * 3.1)];
    for (let k = 0; k < 6; k++) {
      const a = P(k / 6), c = P((k + 1) / 6), d = T((k + 1) / 6), e = T(k / 6), C = SAIL[[2, 1, 0, 2, 3, 0][k]];
      b.quad(a, c, d, e, C, [0, 1, 0]);
      b.quad(a.map((v, i) => v - (i === 1 ? 0.02 : 0)), c.map((v, i) => v - (i === 1 ? 0.02 : 0)), d.map((v, i) => v - (i === 1 ? 0.02 : 0)), e.map((v, i) => v - (i === 1 ? 0.02 : 0)), shade(C, 0.72), [0, -1, 0]);
      b.rod(a, c, 0.035, AL);
    }
    b.rod([0, y, 0.1], [s * 0.72, -0.25, 0.75], 0.025, AL); // the control frame
    b.rod([s * 0.72, -0.25, 0.75], P(0.62), 0.008, STEEL); // and its wires
    b.rod([s * 0.72, -0.25, 0.75], nose, 0.008, STEEL);
  }
  b.rod(nose, [0, y + 0.05, -1.5], 0.035, AL);
  b.rod([-0.72, -0.25, 0.75], [0.72, -0.25, 0.75], 0.025, STEEL);
  b.rod([0, y, -0.25], [0, 0.18, -0.25], 0.012, STEEL); // the hang strap
  // you: lying in the harness, arms out to the bar
  const JK = col('#2f4f7a'), SK = col('#d9a77f');
  b.box(-0.2, -0.13, -0.35, 0.2, 0.13, 0.38, JK, { bottom: true });
  b.box(-0.17, -0.12, -1.3, 0.17, 0.1, -0.35, col('#3a3f45'), { bottom: true });
  b.box(-0.11, -0.05, 0.38, 0.11, 0.2, 0.62, SK, { bottom: true });
  b.box(-0.13, 0.05, 0.36, 0.13, 0.25, 0.6, col('#e9e2d0'));
  for (const s of [-1, 1]) b.rod([s * 0.22, 0, 0.3], [s * 0.4, -0.24, 0.74], 0.045, JK);
  const m = new THREE.Mesh(b.build(), g.boatMat);
  m.castShadow = true;
  return m;
}

/** a cable car, hung from the cable at its origin */
function carMesh(g) {
  const b = new MeshBuilder(false), gl = col('#a9c6cf');
  b.rod([0, 0, 0], [0, -1.6, 0], 0.07, STEEL);
  b.box(-0.18, -0.12, -0.7, 0.18, 0.14, 0.7, STEEL, { bottom: true });
  b.box(-1.05, -3.9, -1.6, 1.05, -2.75, 1.6, RED, { bottom: true });
  b.box(-1, -2.75, -1.55, 1, -1.9, 1.55, gl);
  for (const x of [-1.02, 1.02]) for (const z of [-1.57, -0.55, 0.55, 1.57]) b.box(x - 0.06, -2.75, z - 0.06, x + 0.06, -1.9, z + 0.06, CREAM);
  b.box(-1.12, -1.9, -1.68, 1.12, -1.7, 1.68, CREAM, { bottom: true });
  b.box(-1.06, -3.15, -1.62, 1.06, -3.02, 1.62, CREAM);
  const m = new THREE.Mesh(b.build(), g.boatMat);
  m.castShadow = true;
  return m;
}

function cable(W) {
  const pts = [];
  for (const v of [-2.2, 2.2]) for (let i = 1; i < W.line.length; i++) {
    // a little sag between the supports
    const [a] = W.line[i - 1], [b] = W.line[i], n = 8;
    for (let k = 0; k < n; k++) for (const q of [k / n, (k + 1) / n]) pts.push(new THREE.Vector3(...on(W, a + (b - a) * q, v)));
  }
  return new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x33302c }));
}

/** the two stations, the pylons between them and the glider's ramp */
function works(g, W) {
  const b = new MeshBuilder(false), up = yawOf(W, 1);
  // each piece is drawn along the cable: u metres along it from (x, z), v to the side, y from the ground there
  const part = (u, base, draw) => { const [x, , z] = on(W, u, 0); b.withPlacement(x, base, z, up, draw); };
  const ground = (u) => terrainAt(...((p) => [p[0], p[2]])(on(W, u, 0)));
  const house = (w, h, l) => {
    b.box(-w, -5, -l, w, 0.5, l, shade(STONE, 0.8), { top: shade(STONE, 1.05) }); // its footing, down into the slope
    for (const s of [-1, 1]) { b.box(s * w - 0.25, 0.5, -l, s * w + 0.25, h, l, CREAM); for (const z of [-l * 0.5, l * 0.25]) b.box(s * (w + 0.02) - 0.26, 2, z, s * (w + 0.02) + 0.26, 3.6, z + 1.3, col('#4a6a6c')); }
    for (const s of [-1, 1]) for (const x of [-w, w]) b.box(x - 0.4, 0.5, s * l - 0.4, x + 0.4, h, s * l + 0.4, STONE);
    b.box(-w - 0.4, h, -l - 0.5, w + 0.4, h + 0.35, l + 0.5, TIMBER, { bottom: true });
    for (const s of [-1, 1]) b.quad([s * (w + 0.9), h + 0.2, -l - 0.9], [s * (w + 0.9), h + 0.2, l + 0.9], [0, h + 2.7, l + 0.9], [0, h + 2.7, -l - 0.9], TILE, [s, 1.6, 0]);
    for (const s of [-1, 1]) b.tri([-w - 0.5, h + 0.3, s * l], [w + 0.5, h + 0.3, s * l], [0, h + 2.6, s * l], CREAM, [0, 0, s]);
  };
  // the cable comes in over the cars, under the eaves
  part(0, W.base.y, () => { house(4.6, 6.4, 6.5); winder(b); });
  part(W.len, W.top.y, () => { house(4.6, 6.4, 5); winder(b); });
  for (let i = 1; i < W.line.length - 1; i++) {
    const [u, h] = W.line[i], y = ground(u);
    part(u, 0, () => {
      for (const v of [-1.5, 1.5]) for (const w of [-1.1, 1.1]) b.rod([v, y - 2, w * 1.3], [v * 0.35, h + 0.4, w * 0.3], 0.14, STEEL);
      for (let k = 1; k < 5; k++) { const q = k / 5, yy = y + (h - y) * q, r = 1.5 * (1 - q * 0.65); b.box(-r, yy - 0.07, -r, r, yy + 0.07, r, STEEL); }
      b.box(-2.8, h + 0.15, -0.3, 2.8, h + 0.55, 0.3, RED, { bottom: true });
    });
  }
  // the glider's ramp: planks on trestles from the top station's side of the summit out over the slope, toward the sea
  part(W.len - HEAD, W.top.y, () => {
    const y0 = DECK - 1.35;
    for (let k = -2; k < RAMP; k++) { const w = -k, y = y0 - Math.max(0, k) * FALL; b.box(-2.4, y - 0.12, w - 0.95, 2.4, y, w, k % 2 ? TIMBER : shade(TIMBER, 1.15), { bottom: true }); }
    for (const w of [0, -6.5, 0.8 - RAMP]) for (const v of [-2, 2]) b.rod([v, -9, w], [v, y0 + w * FALL, w], 0.12, shade(TIMBER, 0.8));
    for (let k = 0; k < 5; k++) b.box(-0.8, 0.4 + k * 0.5, 2 + (4 - k) * 0.4, 0.8, 0.52 + k * 0.5, 2.5 + (4 - k) * 0.4, TIMBER, { bottom: true }); // the steps up to it
  });
  // a windsock by it
  part(W.len - 4, W.top.y, () => { b.rod([6.4, -2, 0], [6.4, 7, 0], 0.07, CREAM); for (let k = 0; k < 4; k++) b.rod([6.4, 6.8 - k * 0.1, -k * 0.6], [6.4, 6.7 - k * 0.1, -(k + 1) * 0.6], 0.3 - k * 0.05, k % 2 ? CREAM : RED); });
  // and a landing stage by the station at the bottom, for the boats
  part(-14, 0, () => {
    b.box(-1.3, 0.75, -20, 1.3, 0.95, 9, TIMBER, { bottom: true });
    for (let w = -19; w < 9; w += 4) for (const v of [-1.3, 1.3]) b.rod([v, -3, w], [v, 1.7, w], 0.13, shade(TIMBER, 0.7));
  });
  const m = new THREE.Mesh(b.build(), g.boatMat);
  m.receiveShadow = true;
  return m;
}
function winder(b) {
  for (let k = 0; k < 16; k++) { const a = (k / 16) * 6.283, c = ((k + 1) / 16) * 6.283; b.rod([Math.cos(a) * 2.2, 5.6, Math.sin(a) * 2.2], [Math.cos(c) * 2.2, 5.6, Math.sin(c) * 2.2], 0.12, STEEL); if (k % 4 === 0) b.rod([0, 5.6, 0], [Math.cos(a) * 2.2, 5.6, Math.sin(a) * 2.2], 0.08, STEEL); }
  b.rod([0, 5.6, 0], [0, 6.6, 0], 0.16, STEEL);
}
