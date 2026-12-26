// The mainland port's gantry: load the coaster against the clock. A/D runs the crane along the quay, W/S runs the trolley
// out over the ship and back, E lowers away: over a wagon it takes the crate, over the hold it sets it down, and comes up by
// itself. The load swings on its ropes, so ease off before you lower. The nearer the middle of its place a crate goes down
// the more it's worth. Four crates to a train; there's always another train.
//
// Drawn in its own frame: the origin on the water at the quay's edge, +z out over the water, +x along the quay.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { hull, modelGondolier } from '../boats/models.js';
import { PORT_QUAY, PORT_GANTRY } from '../world/regions/port.js';
import { Attraction, MEDALS, medalFor, toWorld, clamp, free, seaY } from './game.js';

const TIME = 150; // s
const QUAY = 1.4, BOOM = 21, HIGH = 13.2; // m: the paving; the trolley's rails; where the hook rides
const HX = 2.7, HZ = 1.4, H = 2.5; // m: a crate's half length, half width, and height
const TRACK = -6.5, WAGON = QUAY + 0.95; // m: the wagons' track; their beds
const SHIP = 11, DECK = 3.4, FLOOR = 1.3; // m: the ship's middle; her deck and the hold's floor, over the water
const HOLD = [12.5, 5]; // m: half the hold's length and width
const COLS = [-9.3, -3.1, 3.1, 9.3], ROWS = [SHIP - 3.3, SHIP, SHIP + 3.3], TIERS = 2;
const REACH = 11, IN = -8, OUT = 16; // m: how far the crane runs each way; the trolley
const AT = [12, 20, 28], PAY = [0, 50, 100, 170], EACH = 6; // points for the medals, and what they pay; € a point
const NEAT = 0.45, FAIR = 0.9; // m off the middle
const COLOURS = ['#9a4a34', '#4f6a72', '#b98a46', '#5e6e48'];

/** which of the hold's places (0…11) a crate let go at x, z would go to: the nearest, wherever over the hold that is; and
 *  how far off its middle; null: not over the hold */
export function slotAt(x, z) {
  if (Math.abs(x) > COLS[3] + 1.6 || Math.abs(z - SHIP) > 4.4) return null;
  const near = (list, v) => list.reduce((b, c, i) => (Math.abs(v - c) < Math.abs(v - list[b]) ? i : b), 0);
  const i = near(COLS, x), j = near(ROWS, z), dx = x - COLS[i], dz = z - ROWS[j];
  return { k: i * 3 + j, x: COLS[i], z: ROWS[j], dx, dz, off: Math.hypot(dx, dz * 1.5) };
}
/** the points for a crate: 3 set down neatly, 2 fairly, 1 crooked */
export const worth = (off) => (off < NEAT ? 3 : off < FAIR ? 2 : 1);
const WORDS = ['', 'Crooked: +1 point', 'Fair: +2 points', 'Neat: +3 points'], LIT = [0xf2ede2, 0xff6a3a, 0xffb52e, 0x5fe08a];

export class GantryCrane extends Attraction {
  static id = 'gantryCrane';
  static kind = 'port';
  static verb = 'Climb up to the gantry’s cab';
  static how = { goal: 'Crates off the wagons and into the ship’s hold, against the clock. The load swings: let it settle. Each crate scores by how near the middle of its place it’s set down: neat 3 points (the frame under it is green), fair 2 (gold), crooked 1 (orange).', keys: [
    ['A D', 'move the crane'],
    ['W S', 'move the trolley'],
    ['Shift', 'slowly'],
    ['E', 'lower: take a crate, or set it down'],
  ] };

  static place(reg) {
    const at = (v) => toWorld(...reg.f.grid(PORT_GANTRY, v)), [ox, oz] = at(PORT_QUAY), [zx, zz] = at(PORT_QUAY - 10), yaw = Math.atan2(zx - ox, zz - oz), z = 34;
    return { x: ox + z * Math.sin(yaw), z: oz + z * Math.cos(yaw), h: yaw + Math.PI / 2, ox, oz, yaw };
  }

  static scenery(g, place) {
    const root = new THREE.Group(), geos = COLOURS.map((c) => crate(col(c)));
    const box = (n) => { const m = new THREE.Mesh(geos[n % geos.length], g.boatMat); m.castShadow = m.receiveShadow = true; m.userData.shared = true; return m; };
    const mesh = (b) => { const m = new THREE.Mesh(b.build(), g.boatMat); m.castShadow = m.receiveShadow = true; return m; };
    const crane = mesh(portal()), trolley = mesh(carriage()), hook = mesh(spreader()), held = box(0), ship = new THREE.Group(), cargo = new THREE.Group(), train = mesh(wagons()), quay = mesh(track());
    const ropeGeo = new THREE.CylinderGeometry(0.05, 0.05, 1, 5).translate(0, -0.5, 0), ropeMat = new THREE.MeshBasicMaterial({ color: 0x1d1b19 });
    const ropes = [-1, 1].map(() => new THREE.Mesh(ropeGeo, ropeMat)), loads = COLS.map((x, k) => { const m = box(k); m.position.set(x, WAGON, 0); m.userData.n = k; train.add(m); return m; });
    held.position.y = -H; hook.add(held);
    ship.add(mesh(coaster()), cargo); ship.position.z = SHIP;
    train.position.z = TRACK;
    root.add(crane, trolley, hook, ship, train, quay, ...ropes);
    root.position.set(place.ox, 0, place.oz);
    root.rotation.y = place.yaw;
    g.scene.add(root);
    const D = new THREE.Vector3(), DOWN = new THREE.Vector3(0, -1, 0);
    const S = {
      root, cargo, train, loads, x: 0, z: -3, hy: HIGH, ox: 0, oz: 0, load: -1, t: 0,
      /** hold n crates of the colour k at the place given (in the ship's frame) */
      stow(k, x, y, z) { const m = box(k); m.position.set(x, y, z - SHIP); cargo.add(m); },
      /** a full train, its crates' colours n on from the last one's (a crate keeps its own from wagon to hold) */
      fill(n) { loads.forEach((m, k) => { m.visible = true; m.userData.n = k + n; m.geometry = geos[(k + n) % geos.length]; }); },
      clear() { cargo.clear(); S.fill(0); train.position.x = 0; },
      update(dt, on) {
        S.t += dt;
        const V = on ? null : [...g.attractions.shown.values()].find((q) => q.K === GantryCrane && q.prop && Math.hypot(q.prop.position.x - place.ox, q.prop.position.z - place.oz) < 40);
        if (V) { // another player's at it: the hook is where they've got it
          const c = Math.cos(place.yaw), s = Math.sin(place.yaw), dx = V.prop.position.x - place.ox, dz = V.prop.position.z - place.oz;
          S.x = dx * c - dz * s; S.z = dx * s + dz * c; S.hy = V.prop.position.y - seaY(); S.load = V.prop.rotation.z > 0.5 ? 0 : -1; S.ox = S.oz = 0;
        }
        crane.position.x = S.x; trolley.position.set(S.x, BOOM, S.z);
        hook.position.set(S.x + S.ox, S.hy, S.z + S.oz);
        held.visible = S.load >= 0; if (S.load >= 0) held.geometry = geos[S.load % geos.length];
        ropes.forEach((m, i) => {
          const e = i ? 1.5 : -1.5;
          m.position.set(S.x + e, BOOM, S.z);
          D.set(S.ox, S.hy + 0.3 - BOOM, S.oz); m.scale.y = D.length(); m.quaternion.setFromUnitVectors(DOWN, D.normalize());
        });
        ship.position.y = seaY() + 0.03 * Math.sin(S.t * 0.8);
      },
      dispose() { free(root, g); geos.forEach((q) => q.dispose()); },
    };
    return S;
  }

  static prop() { return new THREE.Object3D(); } // (the others see the gantry itself at work: scenery, above)
  static heard(g, n, at) { g.audio.bump(n === 1 ? 1 : 0.6, at); }

  constructor(g, place, scenery) {
    super(g, place);
    this.S = scenery;
    scenery.clear();
    Object.assign(scenery, { x: 0, z: -3, hy: HIGH, ox: 0, oz: 0, load: -1 });
    this.vx = 0; this.vz = 0; this.sx = 0; this.sz = 0; // the crane's and trolley's speeds; the load's swing
    this.left = TIME; this.points = 0; this.set = [0, 0, 0, 0]; this.go = 0; // (set: how many went down worth 1, 2 and 3) // (go: -1 lowering, 1 hoisting)
    this.stack = new Array(COLS.length * ROWS.length).fill(0);
    this.away = 0; // s: a train changing
    const b = new MeshBuilder(false), W = col('#ffffff');
    for (const s of [-1, 1]) { b.box(-HX, 0, s * HZ - 0.09, HX, 0.05, s * HZ + 0.09, W); b.box(s * HX - 0.09, 0, -HZ, s * HX + 0.09, 0.05, HZ, W); }
    this.mark = new THREE.Mesh(b.build(), new THREE.MeshBasicMaterial({ color: 0xffb52e, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, fog: false }));
    this.mark.renderOrder = 5;
    scenery.root.add(this.mark);
  }

  start() { this.say('A and D run the crane, W and S the trolley. E lowers: take a crate off a wagon, set it in the hold. Let it stop swinging first', 5000); }

  /** crates aboard */
  get put() { return this.set[1] + this.set[2] + this.set[3]; }

  press() { if (this.go === 0 && this.left > 0) { this.go = -1; this.sound(2); } }

  /** what's under the hook (or under the crate on it): its height, and what it is */
  under() {
    const S = this.S, x = S.x + S.ox, z = S.z + S.oz, sea = seaY();
    if (Math.abs(z - TRACK) < HZ * 2 && this.away <= 0) {
      const k = COLS.findIndex((cx, i) => Math.abs(x - cx) < HX && S.loads[i].visible);
      if (k >= 0) return { y: WAGON + H, wagon: k, ok: S.load < 0 && Math.abs(z - TRACK) < HZ };
      return { y: WAGON };
    }
    if (z < 1.5) return { y: QUAY };
    const inX = Math.abs(x) + HX, inZ = Math.abs(z - SHIP) + HZ;
    if (Math.abs(x) > 25 || Math.abs(z - SHIP) > 6.6) return { y: sea };
    const s = slotAt(x, z);
    if (s && this.stack[s.k] < TIERS) return { y: sea + FLOOR + this.stack[s.k] * H, slot: s, ok: S.load >= 0 };
    // on a full place, or over the edge of the hold: the highest thing it would touch
    let y = inX > HOLD[0] || inZ > HOLD[1] ? DECK : FLOOR;
    COLS.forEach((cx, i) => ROWS.forEach((cz, j) => { if (Math.abs(x - cx) < HX * 2 && Math.abs(z - cz) < HZ * 2) y = Math.max(y, FLOOR + this.stack[i * 3 + j] * H); }));
    return { y: sea + y, full: !!s };
  }

  update(dt, k) {
    const S = this.S, pace = k.shift ? 0.35 : 1;
    this.left -= dt;
    // the crane and its trolley take their time to start and stop, and the load hangs back, then swings on past
    const px = this.vx, pz = this.vz, near = (v, to, a) => v + clamp(to - v, -a * dt, a * dt);
    this.vx = near(this.vx, -k.side * 6.5 * pace, 9); this.vz = near(this.vz, k.up * 9 * pace, 12);
    if ((S.x <= -REACH && this.vx < 0) || (S.x >= REACH && this.vx > 0)) this.vx = 0;
    if ((S.z <= IN && this.vz < 0) || (S.z >= OUT && this.vz > 0)) this.vz = 0;
    S.x = clamp(S.x + this.vx * dt, -REACH, REACH); S.z = clamp(S.z + this.vz * dt, IN, OUT);
    this.sx += (-S.ox * 3.2 - this.sx * 1.15) * dt - (this.vx - px) * 0.32; S.ox += this.sx * dt;
    this.sz += (-S.oz * 3.2 - this.sz * 1.15) * dt - (this.vz - pz) * 0.32; S.oz += this.sz * dt;
    this._hoist(dt);
    this._train(dt);
    const u = this.under();
    this.mark.position.set(S.x + S.ox, u.y + 0.06, S.z + S.oz);
    this.mark.material.color.setHex(LIT[!u.ok ? 0 : u.slot ? worth(u.slot.off) : 3]);
    // (a crate already on its way down when the time runs out still counts)
    if ((this.left <= 0 && !(this.go < 0 && S.load >= 0)) || this.put === this.stack.length * TIERS) this.finish();
  }

  _hoist(dt) {
    const S = this.S;
    if (this.go > 0) { S.hy = Math.min(HIGH, S.hy + 10 * dt); if (S.hy === HIGH) this.go = 0; }
    if (this.go >= 0) return;
    const u = this.under(), to = u.y + (S.load >= 0 ? H : 0);
    S.hy -= 9 * dt;
    if (S.hy > to) return;
    S.hy = to; this.go = 1;
    this.sound(1);
    if (!u.ok) { this.say(S.load < 0 ? 'Nothing to take there' : u.full ? 'That place is full: two high is all she takes' : 'Not over the hold', 1100); return; }
    if (S.load < 0) { S.load = S.loads[u.wagon].userData.n; S.loads[u.wagon].visible = false; return; }
    const { k, x, z, dx, dz, off } = u.slot, n = worth(off);
    // (it slides into its place, but the worse it was the more crooked it's left)
    S.stow(S.load, x + clamp(dx * 0.4, -0.38, 0.38), FLOOR + this.stack[k] * H, z + clamp(dz * 0.35, -0.24, 0.24));
    this.stack[k]++; this.set[n]++; this.points += n; this.reached(this.points, AT);
    S.load = -1;
    this.g.audio.chime(n);
    this.say(WORDS[n], 1100);
    if (S.loads.every((m) => !m.visible) && this.away <= 0) this.away = 3.4;
  }

  /** the empty wagons pull out along the quay, and a full train pulls in from the other end */
  _train(dt) {
    const S = this.S;
    if (this.away <= 0) { if (S.load >= 0 && S.loads.every((m) => !m.visible)) this.away = 3.4; return; }
    const was = this.away;
    this.away = Math.max(0, this.away - dt);
    if (was > 1.7 && this.away <= 1.7) S.fill(this.put);
    const f = this.away > 1.7 ? (3.4 - this.away) / 1.7 : this.away / 1.7;
    S.train.position.x = (this.away > 1.7 ? 1 : -1) * 48 * f * f;
  }

  over(why) {
    const p = this.points, S = this.S;
    free(this.mark, this.g);
    Object.assign(S, { load: -1, hy: HIGH, ox: 0, oz: 0 });
    S.train.position.x = 0;
    if (why !== 'done') return;
    const n = medalFor(p, AT), [better, top] = this.best(p), eur = this.pay(p * EACH + PAY[n]);
    if (n) { this.trophy(); this.g.audio.fanfare(true); } else this.g.audio.fail();
    this.say(`${this.put} crate${this.put === 1 ? '' : 's'} aboard (${this.tally}): ${p} point${p === 1 ? '' : 's'}${n ? `, ${MEDALS[n - 1]}` : ''}.${eur}${better ? '. Your best loading' : ` (your best: ${top})`}`, 5200);
  }

  get tally() { const [, c, f, n] = this.set; return `${n} neat, ${f} fair, ${c} crooked`; }
  get panel() {
    return { title: 'Loading', time: Math.max(0, this.left), low: this.left < 15, sub: this.tally,
      rows: [this.medals(this.points, AT), { label: 'Crates aboard', value: `${this.put} of ${this.stack.length * TIERS}` }] };
  }
  get hint() { return '<kbd>A</kbd> <kbd>D</kbd> crane  <kbd>W</kbd> <kbd>S</kbd> trolley  <kbd>Shift</kbd> slowly  <kbd>E</kbd> lower  <kbd>T</kbd> back to your boat'; }
  _at(x, z) { const { ox, oz, yaw } = this.place, c = Math.cos(yaw), s = Math.sin(yaw); return [ox + x * c + z * s, oz - x * s + z * c]; }
  get pose() { const S = this.S, [x, z] = this._at(S.x + S.ox, S.z + S.oz); return [x, S.hy, z, this.place.yaw, 0, S.load >= 0 ? 1 : 0]; }

  camera(cam, dt) {
    // from the cab under the trolley, behind the load, looking down past it
    const S = this.S, [ex, ez] = this._at(S.x, S.z - 9.5), [ax, az] = this._at(S.x, S.z + 1.5);
    this.aimCamera(cam, dt, [ex, 19.6, ez], [ax, 5, az], 8);
  }
}

/** a crate, its bottom at the origin: planked, banded with iron at the ends and the middle */
function crate(C) {
  const b = new MeshBuilder(false), I = col('#3a332c');
  for (let k = 0; k < 6; k++) b.box(-HX + (k * HX) / 3, 0, -HZ, -HX + ((k + 1) * HX) / 3 - 0.04, H, HZ, shade(C, k % 2 ? 0.92 : 1.06), { bottom: true });
  for (const x of [-HX + 0.25, 0, HX - 0.25]) b.box(x - 0.1, -0.01, -HZ - 0.03, x + 0.1, H + 0.03, HZ + 0.03, I);
  return b.build();
}

/** the gantry: two braced portals, the boom out over the ship, its driver's cab and lamp */
function portal() {
  const b = new MeshBuilder(false), C = col('#7a3a26'), I = col('#2b2b2b'), P = col('#8a6a48'), y0 = QUAY + 0.7;
  for (const x of [-7, 7]) {
    for (const z of [-3.2, -22]) { b.box(x - 0.45, y0, z - 0.45, x + 0.45, BOOM - 0.4, z + 0.45, C); b.box(x - 1.3, QUAY + 0.15, z - 0.35, x + 1.3, y0 + 0.2, z + 0.35, I, { bottom: true }); }
    b.box(x - 0.35, BOOM - 1.6, -22, x + 0.35, BOOM - 0.6, -3.2, C, { bottom: true });
    for (const [a, c] of [[-22, -12.6], [-3.2, -12.6]]) b.rod([x, 9, a], [x, BOOM - 1.4, c], 0.18, C);
    b.box(x - 0.25, 8.4, -22, x + 0.25, 9, -3.2, C, { bottom: true });
  }
  for (const z of [-3.2, -22]) b.box(-7.4, BOOM - 1.6, z - 0.4, 7.4, BOOM - 0.6, z + 0.4, C, { bottom: true });
  // the boom's two girders, trussed, and the stays up to the mast over the front portal
  for (const x of [-2.6, 2.6]) {
    b.box(x - 0.2, BOOM - 0.6, -25, x + 0.2, BOOM - 0.2, 20, C, { bottom: true }); b.box(x - 0.14, BOOM + 1.7, -25, x + 0.14, BOOM + 2, 20, C, { bottom: true });
    for (let z = -25; z < 20; z += 3) { b.rod([x, BOOM - 0.3, z], [x, BOOM + 1.8, z + 1.5], 0.08, C); b.rod([x, BOOM + 1.8, z + 1.5], [x, BOOM - 0.3, z + 3], 0.08, C); }
    b.rod([x, BOOM + 1.8, -3.2], [x * 0.3, BOOM + 10, -3.2], 0.2, C); b.rod([x * 0.3, BOOM + 10, -3.2], [x, BOOM + 1.9, 18], 0.07, I); b.rod([x * 0.3, BOOM + 10, -3.2], [x, BOOM + 1.9, -23], 0.07, I);
  }
  for (const z of [-25, 20]) b.box(-2.8, BOOM - 0.6, z - 0.2, 2.8, BOOM + 2, z + 0.2, C, { bottom: true });
  // the engine house on the back of the boom
  b.box(-2.4, BOOM + 2, -24, 2.4, BOOM + 5, -17, P, { bottom: true });
  for (const s of [-1, 1]) b.quad([s * 2.9, BOOM + 4.9, -24.5], [s * 2.9, BOOM + 4.9, -16.5], [0, BOOM + 6.6, -16.5], [0, BOOM + 6.6, -24.5], col('#9a4f36'), [s, 1.5, 0]);
  b.dome(0, -3.2, BOOM + 10, 0.4, col('#d8b04a'), 8, 4);
  return b;
}

function carriage() {
  const b = new MeshBuilder(false), I = col('#2b2b2b');
  b.box(-2.7, -0.1, -1.4, 2.7, 0.35, 1.4, col('#3f5a44'), { bottom: true });
  for (const x of [-1.5, 1.5]) b.rod([x - 0.7, 0.75, 0], [x + 0.7, 0.75, 0], 0.5, I);
  return b;
}

/** the frame on the ropes' end that grips a crate by its corners; the crate's top at the origin */
function spreader() {
  const b = new MeshBuilder(false), Y = col('#d9a83a'), I = col('#2b2b2b');
  for (const s of [-1, 1]) { b.box(-HX, 0.05, s * HZ * 0.8 - 0.12, HX, 0.3, s * HZ * 0.8 + 0.12, Y, { bottom: true }); b.box(s * HX - 0.15, 0.05, -HZ, s * HX + 0.15, 0.3, HZ, Y, { bottom: true }); for (const z of [-1, 1]) b.box(s * HX - 0.06, -0.35, z * HZ - 0.06, s * HX + 0.06, 0.1, z * HZ + 0.06, I); }
  b.box(-1.8, 0.1, -0.25, 1.8, 0.45, 0.25, I, { bottom: true });
  return b;
}

/** four flat wagons coupled together, and the little engine that shunts them */
function wagons() {
  const b = new MeshBuilder(false), T = col('#6a4a34'), I = col('#26282a'), G = col('#2f5a48'), y = QUAY + 0.15;
  const wheels = (x) => { for (const z of [-1, 1]) for (const d of [-1.6, 1.6]) b.rod([x + d, y + 0.35, z * 0.75], [x + d, y + 0.35, z * 0.95], 0.35, I); };
  for (const x of COLS) { b.box(x - 2.85, WAGON - 0.25, -1.3, x + 2.85, WAGON, 1.3, T, { bottom: true }); wheels(x); b.rod([x + 2.8, WAGON - 0.2, 0], [x + 3.4, WAGON - 0.2, 0], 0.08, I); }
  const x = 15.6;
  b.box(x - 2.9, WAGON - 0.3, -1.3, x + 2.9, WAGON, 1.3, I, { bottom: true }); wheels(x);
  b.box(x - 0.6, WAGON, -0.8, x + 2.7, WAGON + 1.5, 0.8, G); b.box(x - 2.7, WAGON, -1.2, x - 0.6, WAGON + 2.5, 1.2, G, { top: shade(G, 0.7) }); b.box(x - 2.5, WAGON + 1.4, -1.22, x - 0.9, WAGON + 2.1, 1.22, col('#9cc3d2'), { noTop: true });
  b.cyl(x + 2.1, 0, WAGON + 1.5, WAGON + 2.6, 0.22, 0.32, 8, I);
  return b;
}

/** the rails for the wagons and the gantry, sleepers under them; the man who signals from the quay */
function track() {
  const b = new MeshBuilder(false), I = col('#6d6660'), T = col('#6a5644');
  for (let x = -58; x < 58; x += 1.6) b.box(x, QUAY, TRACK - 1.3, x + 0.5, QUAY + 0.06, TRACK + 1.3, T);
  for (const z of [TRACK - 0.85, TRACK + 0.85]) b.box(-58, QUAY, z - 0.06, 58, QUAY + 0.15, z + 0.06, I);
  for (const z of [-3.2, -22]) b.box(-20, QUAY, z - 0.1, 20, QUAY + 0.15, z + 0.1, I);
  b.withPlacement(-15.5, QUAY, -1.9, 0.5, () => modelGondolier(b));
  return b;
}

/** the coaster: 50 m, her hold open amidships, her bridge and funnel aft; lying along x, bow at +x */
function coaster() {
  const b = new MeshBuilder(false), S = col('#24343c'), D = col('#8f7a5e'), W = col('#efe8d8'), I = col('#2b2b2b'), F = col('#c9a45a'), IN2 = col('#6d4a38'), L = 50;
  const half = (t) => 6.6 * (t < 0.1 ? 0.78 + t * 2.2 : t < 0.72 ? 1 : Math.sqrt(Math.max(0, 1 - ((t - 0.72) / 0.28) ** 2.1)));
  b.withPlacement(0, 0, 0, Math.PI / 2, () => { // (hull() builds along z)
    hull(b, { L, stations: 16, inner: false, w: half, h: (t) => DECK + 1.4 * Math.max(0, (t - 0.8) / 0.2) ** 2, k: (t) => -1.6 + 2 * Math.max(0, (t - 0.9) / 0.1) ** 2, stripeH: 0.3, colors: { bottom: col('#7a2f26'), side: S, stripe: W, rim: S, inner: S, floor: D } });
    const N = 26, wz = (z) => half((z + L / 2) / L), h = (z) => DECK + 1.4 * Math.max(0, ((z + L / 2) / L - 0.8) / 0.2) ** 2;
    const stops = [-L / 2, -HOLD[0], HOLD[0]]; for (let k = 1; k <= N; k++) stops.push(HOLD[0] + ((L / 2 - HOLD[0]) * k) / N);
    for (let k = 0; k < 8; k++) stops.push(-L / 2 + ((L / 2 - HOLD[0]) * k) / 8, -HOLD[0] + ((2 * HOLD[0]) * k) / 8);
    stops.sort((p, q) => p - q);
    for (let k = 0; k < stops.length - 1; k++) {
      const z0 = stops[k], z1 = stops[k + 1]; if (z1 - z0 < 1e-6) continue;
      const w0 = wz(z0), w1 = wz(z1), open = (z0 + z1) / 2 > -HOLD[0] && (z0 + z1) / 2 < HOLD[0];
      if (!open) b.quad([-w0, h(z0), z0], [w0, h(z0), z0], [w1, h(z1), z1], [-w1, h(z1), z1], k % 2 ? D : shade(D, 1.06), [0, 1, 0]);
      else for (const s of [-1, 1]) b.quad([s * HOLD[1], DECK, z0], [s * w0, DECK, z0], [s * w1, DECK, z1], [s * HOLD[1], DECK, z1], D, [0, 1, 0]);
    }
    // the transom, the hold's floor and sides, its coaming, and the places marked on the floor
    b.quad([-half(0), -1.6, -L / 2], [half(0), -1.6, -L / 2], [half(0), DECK, -L / 2], [-half(0), DECK, -L / 2], S, [0, 0, -1]);
    b.quad([-HOLD[1], FLOOR, -HOLD[0]], [HOLD[1], FLOOR, -HOLD[0]], [HOLD[1], FLOOR, HOLD[0]], [-HOLD[1], FLOOR, HOLD[0]], IN2, [0, 1, 0]);
    for (const s of [-1, 1]) {
      b.quad([s * HOLD[1], FLOOR, -HOLD[0]], [s * HOLD[1], FLOOR, HOLD[0]], [s * HOLD[1], DECK, HOLD[0]], [s * HOLD[1], DECK, -HOLD[0]], shade(IN2, 0.8), [-s, 0, 0]);
      b.quad([-HOLD[1], FLOOR, s * HOLD[0]], [HOLD[1], FLOOR, s * HOLD[0]], [HOLD[1], DECK, s * HOLD[0]], [-HOLD[1], DECK, s * HOLD[0]], shade(IN2, 0.7), [0, 0, -s]);
      b.box(s * (HOLD[1] + 0.12) - 0.1, DECK, -HOLD[0] - 0.2, s * (HOLD[1] + 0.12) + 0.1, DECK + 0.35, HOLD[0] + 0.2, W); b.box(-HOLD[1], DECK, s * (HOLD[0] + 0.12) - 0.1, HOLD[1], DECK + 0.35, s * (HOLD[0] + 0.12) + 0.1, W);
    }
    for (const x of [-1.65, 1.65]) b.box(x - 0.05, FLOOR, -HOLD[0], x + 0.05, FLOOR + 0.02, HOLD[0], W);
    for (const z of [-6.2, 0, 6.2]) b.box(-HOLD[1], FLOOR, z - 0.05, HOLD[1], FLOOR + 0.02, z + 0.05, W);
    // aft: the house, the bridge over it, the funnel; forward: the mast and the windlass
    b.box(-4.4, DECK, -23, 4.4, DECK + 2.6, -14.6, W, { top: D }); b.box(-3.4, DECK + 2.6, -19, 3.4, DECK + 5, -15.2, W, { top: shade(D, 0.9) });
    b.box(-3.44, DECK + 3.5, -18.6, 3.44, DECK + 4.4, -15.16, col('#33424c'), { noTop: true });
    b.cyl(0, -21, DECK + 2.6, DECK + 7.6, 1.15, 1.05, 12, F); b.cyl(0, -21, DECK + 6.6, DECK + 7.7, 1.12, 1.1, 12, I);
    b.cyl(0, 16, DECK, DECK + 8.4, 0.22, 0.12, 6, F); b.rod([-1.4, DECK + 0.8, 18.5], [1.4, DECK + 0.8, 18.5], 0.5, I);
  });
  return b;
}
