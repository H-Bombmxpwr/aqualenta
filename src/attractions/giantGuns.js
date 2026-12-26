// The walled shipyard: one of the giant's guns still works, and the yard's old gunner lets you fire it at targets towed
// across the basin on a line. A/D trains it, W/S lays it higher or lower (Shift: slowly, for the last hair), E fires. The
// gold ring on the water is where a ball would come down; the targets are moving and the ball takes its time, so aim ahead.
// Further, faster and smaller ones are worth more.
//
// Drawn in its own frame: the origin on the water under the gun, +z the way it fires, +x along the ship.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { modelGondolier } from '../boats/models.js';
import { giantGun } from '../world/regions/arsenale.js';
import { Attraction, MEDALS, medalFor, clamp, free, seaY } from './game.js';

const V0 = 62, G = 9.81; // m/s: the ball leaves the muzzle; and falls
const UP = 1.75, MUZZLE = 2.3; // m: the trunnions over the deck; from them to the muzzle
const RISE = 1.3; // m: its platform stands this much over the deck, to fire over the rail
const TRAIN = 0.85, LOW = -0.48, HIGH = 0.22; // rad: how far it goes round, down and up
const TIME = 80, LOAD = 1.5; // s
const SPAN = 78; // m: how far the targets go each way
const LANES = [ // m from the gun, m/s, the board's radius, points
  { z: 48, v: 4.2, r: 2.3, pts: 10, c: '#d8382e' }, { z: 66, v: 6, r: 2.1, pts: 20, c: '#2f6fb8' }, { z: 84, v: 7.5, r: 1.9, pts: 30, c: '#d8382e' }, { z: 57, v: 9.5, r: 1.35, pts: 50, c: '#e8b02a' },
];
const AT = [150, 280, 420], PAY = [0, 60, 120, 200];

/** where a ball fired from (0, y) at elevation a is when it has gone d m out: its height, and the time it took */
export function flight(y, a, d) {
  const t = d / (V0 * Math.cos(a));
  return { t, y: y + V0 * Math.sin(a) * t - (G * t * t) / 2 };
}
/** how far out it comes down on the water */
export function range(y, a) {
  const vy = V0 * Math.sin(a), t = (vy + Math.sqrt(vy * vy + 2 * G * y)) / G;
  return V0 * Math.cos(a) * t;
}

export class GiantGuns extends Attraction {
  static id = 'giantGuns';
  static kind = 'arsenale';
  static verb = 'Go aboard and serve the giant’s gun';
  static how = { goal: 'Knock down the targets before the time’s up. The gold ring is where the shot will fall: aim ahead of anything moving.', keys: [
    ['A D', 'turn the gun'],
    ['W S', 'aim further, nearer'],
    ['Shift', 'finer'],
    ['E', 'fire'],
  ] };

  static place(reg) {
    const q = giantGun(reg);
    return { ...q.berth, gx: q.x, gz: q.z, y: q.y + RISE, yaw: q.yaw };
  }

  static scenery(g, place) {
    const root = new THREE.Group(), { base, turn, tube, crew } = gun(g), smoke = puffs();
    base.position.y = place.y; crew.position.set(-1.7, place.y + 0.35, -1.5);
    root.add(base, crew, smoke.root);
    root.position.set(place.gx, 0, place.gz);
    root.rotation.y = place.yaw;
    let field = null, shells = []; // another player's targets, and the balls they've fired
    const S = {
      root, smoke, yaw: 0, up: -0.1, kick: 0, heard: 0,
      /** a ball another player fired, laid so (net/gunfire.js) */
      shot(yaw, el) {
        if (!field) return;
        S.yaw = yaw; S.up = el;
        shells.push(ball(field, field.userData.shell, S.muzzle(), yaw, el));
      },
      /** another player's go: their targets (u: `towed`, below) and their balls, null when they've stopped */
      watch(u, dt) {
        if (!u && field) { field.userData.shell.geometry.dispose(); field.userData.shell.material.dispose(); free(field, g); field = null; shells = []; }
        if (!u) return;
        if (!field) {
          field = new THREE.Group();
          field.userData = { shell: shell(), rafts: LANES.map((L, i) => { const m = target(g, L); m.position.x = u[i]; field.add(m); return m; }) };
          root.add(field);
        }
        field.userData.rafts.forEach((m, i) => {
          const L = LANES[i], dir = u[5] & (1 << i) ? -1 : 1, d = u[i] - m.position.x, b = m.userData.board;
          pose(m, L, Math.abs(d) > 12 ? u[i] : m.position.x + dir * L.v * dt + d * Math.min(1, dt * 4), dir, performance.now() / 1000);
          b.rotation.x = u[4] & (1 << i) ? Math.max(-1.5, b.rotation.x - dt * 5) : 0;
        });
        shells = shells.filter((b) => {
          for (let n = 0; n < 4; n++) fall(b, dt / 4);
          if (b.m.position.y > 0) return true;
          const [x, z] = world(place, b.m.position.x, b.m.position.z);
          g.spray.burst(x, z, 0, 0, 3.5); g.audio.splash(0, { x, y: 0, z });
          b.m.removeFromParent();
          return false;
        });
      },
      /** the muzzle, in this frame */
      muzzle() { const c = Math.cos(S.up); return [Math.sin(S.yaw) * MUZZLE * c, place.y + UP + Math.sin(S.up) * MUZZLE, Math.cos(S.yaw) * MUZZLE * c]; },
      bang() { S.kick = 1; const c = Math.cos(S.up); smoke.puff(S.muzzle(), [Math.sin(S.yaw) * c, Math.sin(S.up), Math.cos(S.yaw) * c]); },
      update(dt, on) {
        root.position.y = seaY();
        const [who, V] = (!on && [...g.attractions.shown].find(([, q]) => q.K === GiantGuns && q.prop && Math.hypot(q.prop.position.x - place.gx, q.prop.position.z - place.gz) < 20)) || [];
        const u = who?.fx.u;
        S.watch(Array.isArray(u) && u.length === 6 ? u : null, dt);
        if (on) { S.yaw = on.yaw; S.up = on.el; } else if (V) {
          S.yaw = Math.atan2(Math.sin(V.prop.rotation.y - place.yaw), Math.cos(V.prop.rotation.y - place.yaw)); S.up = -V.prop.rotation.x;
          if (S.who !== V) { S.who = V; S.heard = V.n; } // (somebody already at it when you came by: not a shot)
          if (V.n !== S.heard) { S.heard = V.n; S.bang(); }
        }
        S.kick = Math.max(0, S.kick - dt * 1.4);
        turn.rotation.y = S.yaw; tube.rotation.x = -S.up;
        turn.position.set(-Math.sin(S.yaw) * S.kick * 0.9, place.y, -Math.cos(S.yaw) * S.kick * 0.9);
        smoke.update(dt);
      },
      dispose() { S.watch(null); free(root, g); },
    };
    root.add(turn);
    g.scene.add(root);
    return S;
  }

  static prop() { return new THREE.Object3D(); } // (the others see the ship's own gun turn and fire: scenery, above)
  static heard(g, n, at) { g.audio.bump(3.2, at); }

  constructor(g, place, scenery) {
    super(g, place);
    this.S = scenery;
    this.yaw = 0; this.el = -0.2; this.left = TIME; this.load = 0; this.score = 0; this.fired = 0; this.hits = 0;
    this.field = new THREE.Group();
    this.balls = [];
    this.targets = LANES.map((L, i) => { const m = target(g, L); this.field.add(m); return { L, m, x: (i % 2 ? 1 : -1) * (20 + i * 14), dir: i % 2 ? -1 : 1, down: 0 }; });
    this.mark = new THREE.Mesh(new THREE.RingGeometry(1.5, 2, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffa51e, transparent: true, opacity: 0.9, depthWrite: false, fog: false }));
    this.shell = shell();
    this.field.add(this.mark);
    scenery.root.add(this.field);
  }

  start() { this.say('She’s loaded. A and D train her, W and S lay her, Shift for the last hair. The ring’s where it’ll fall: aim ahead of them', 4600); }

  press() {
    if (this.load > 0) return;
    this.load = LOAD; this.fired++;
    this.balls.push(ball(this.field, this.shell, this.S.muzzle(), this.yaw, this.el));
    this.g.gunfire.shot(this.yaw, this.el);
    this.S.bang();
    this.sound(1);
    this.g.rig.addShake(0.4);
  }

  update(dt, k) {
    this.left -= dt; this.load = Math.max(0, this.load - dt);
    const slow = k.shift ? 0.25 : 1;
    this.vy = (this.vy || 0) + (-k.side * 0.62 * slow - (this.vy || 0)) * Math.min(1, dt * 7);
    this.ve = (this.ve || 0) + (k.up * 0.24 * slow - (this.ve || 0)) * Math.min(1, dt * 7);
    this.yaw = clamp(this.yaw + this.vy * dt, -TRAIN, TRAIN); this.el = clamp(this.el + this.ve * dt, LOW, HIGH);
    // where it would come down
    const M = this.S.muzzle(), d = range(M[1], this.el);
    this.mark.position.set(M[0] + Math.sin(this.yaw) * d, 0.12, M[2] + Math.cos(this.yaw) * d);
    this.mark.material.opacity = this.load > 0 ? 0.35 : 0.9;
    for (const T of this.targets) this._tow(T, dt);
    for (const b of [...this.balls]) this._fly(b, dt);
    if (this.left <= 0 && !this.balls.length) this.finish();
  }

  _tow(T, dt) {
    T.x += T.dir * T.L.v * dt;
    if (Math.abs(T.x) > SPAN) { T.dir = -Math.sign(T.x); T.x = Math.sign(T.x) * SPAN; }
    const m = T.m, board = m.userData.board;
    if (T.down > 0) { // hit: it goes over, and they've a fresh board up a few seconds later
      T.down -= dt;
      board.rotation.x = Math.max(-1.5, board.rotation.x - dt * 5);
      if (T.down <= 0) { board.rotation.x = 0; T.x = -T.dir * SPAN; }
    }
    pose(m, T.L, T.x, T.dir, this.t);
  }

  _fly(b, dt) {
    const p = b.m.position;
    for (let n = 0; n < 4; n++) {
      const z0 = p.z;
      fall(b, dt / 4);
      const struck = p.y < 80 && this.g.gunfire.struck(...this._over(p)); // (another player's boat, in a shared world)
      if (struck) { this._holed(struck, p); return this._gone(b); }
      for (const T of this.targets) {
        if (T.down > 0 || z0 > T.L.z || p.z < T.L.z) continue; // (through the plane of its board this step?)
        if (Math.hypot(p.x - T.x, p.y - boardY(T.L)) < T.L.r + 0.25) { this._hit(T); return this._gone(b); }
      }
      if (p.y < 0) {
        const [x, z] = this._at(p.x, p.z);
        this.g.spray.burst(x, z, 0, 0, 3.5); this.g.audio.splash(0, { x, y: 0, z });
        return this._gone(b);
      }
    }
  }
  _gone(b) { b.m.removeFromParent(); this.balls.splice(this.balls.indexOf(b), 1); }

  _hit(T) {
    T.down = 3.4; this.hits++; this.score += T.L.pts; this.reached(this.score, AT);
    const [x, z] = this._at(T.x, T.L.z);
    this.g.spray.burst(x, z, 0, 0, 2); this.g.audio.bump(1.6, { x, y: 2, z }); this.g.audio.chime(Math.min(3, 1 + LANES.indexOf(T.L)));
    this.say(`Hit! ${T.L.pts}`, 900);
  }

  /** into another player's boat: they answer when it sinks, and then you're paid (net/gunfire.js) */
  _holed(r, p) {
    const [x, y, z] = this._over(p);
    this.g.spray.burst(x, z, 0, 0, 4); this.g.audio.bump(2.6, { x, y, z });
    this.g.gunfire.hit(r);
  }

  _at(x, z) { return world(this.place, x, z); }
  _over(p) { const [x, z] = this._at(p.x, p.z); return [x, p.y, z]; }

  /** the targets, for the others: how far along each is, then which are down and which go left, a bit each */
  get towed() {
    const bits = (f) => this.targets.reduce((n, T, i) => n | (f(T) ? 1 << i : 0), 0);
    return [...this.targets.map((T) => Math.round(T.x * 10) / 10), bits((T) => T.down > 0), bits((T) => T.dir < 0)];
  }

  over(why) {
    free(this.field, this.g);
    this.shell.geometry.dispose(); this.shell.material.dispose();
    if (why !== 'done') return;
    const n = medalFor(this.score, AT), [better, top] = this.best(this.score), eur = this.pay(PAY[n]);
    if (n) { this.trophy(); this.g.audio.fanfare(true); } else this.g.audio.fail();
    this.say(`${this.hits} hit of ${this.fired} fired: ${this.score} points${n ? `, ${MEDALS[n - 1]}` : ''}.${eur}${better ? '. Your best shooting' : ` (your best: ${top})`}`, 5200);
  }

  get panel() { return { title: 'The giant’s gun', rows: [this.medals(this.score, AT)], time: Math.max(0, this.left), low: this.left < 10, sub: this.load > 0 ? 'loading' : `ready · ${this.hits} hit of ${this.fired}` }; }
  get hint() { return '<kbd>A</kbd> <kbd>D</kbd> train  <kbd>W</kbd> <kbd>S</kbd> lay  <kbd>Shift</kbd> slowly  <kbd>E</kbd> fire  <kbd>T</kbd> back to your boat'; }
  get pose() { return [this.place.gx, this.place.y, this.place.gz, this.place.yaw + this.yaw, -this.el, 0]; }

  camera(cam, dt) {
    // over the gunner's shoulder, going round with the gun
    const y = seaY() + this.place.y, s = Math.sin(this.yaw), c = Math.cos(this.yaw), [ex, ez] = this._at(-s * 6.2 - c * 0.9, -c * 6.2 + s * 0.9), [ax, az] = this._at(s * 40, c * 40);
    this.aimCamera(cam, dt, [ex, y + 6, ez], [ax, y + UP + Math.tan(this.el) * 20 - 5, az], 9);
  }
}

const boardY = (L) => 1 + L.r;

/** a point of the gun's frame, in the world */
function world({ gx, gz, yaw }, x, z) { const c = Math.cos(yaw), s = Math.sin(yaw); return [gx + x * c + z * s, gz - x * s + z * c]; }

const shell = () => new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), new THREE.MeshBasicMaterial({ color: 0x14110f }));
/** a ball on its way from the muzzle (made of `like`) */
function ball(field, like, muzzle, yaw, el) {
  const m = new THREE.Mesh(like.geometry, like.material), c = Math.cos(el);
  m.position.set(...muzzle);
  field.add(m);
  return { m, v: [Math.sin(yaw) * c * V0, Math.sin(el) * V0, Math.cos(yaw) * c * V0] };
}
function fall(b, h) {
  const p = b.m.position;
  b.v[1] -= G * h;
  p.x += b.v[0] * h; p.y += b.v[1] * h; p.z += b.v[2] * h;
}
/** a target x along its lane, towed the way dir goes, rocking a little */
function pose(m, L, x, dir, t) {
  m.position.set(x, 0.06 * Math.sin(t * 1.7 + L.z), L.z);
  m.rotation.set(0, 0, 0.03 * Math.sin(t * 1.3 + L.z));
  m.userData.tow.position.x = dir * 9; m.userData.tow.rotation.y = dir * Math.PI / 2;
  m.userData.line.scale.x = dir;
}

/** a target: a round board on a raft, and the little boat rowing it along on a line (it changes ends at the turn) */
function target(g, L) {
  const root = new THREE.Group(), r = new MeshBuilder(false), T = col('#8a6a48');
  for (const z of [-0.9, 0, 0.9]) r.rod([-2.2, 0.1, z], [2.2, 0.1, z], 0.28, T);
  r.box(-1.9, 0.3, -1.1, 1.9, 0.42, 1.1, shade(T, 1.15), { bottom: true });
  const b = new MeshBuilder(false), y = boardY(L) - 0.4, R = L.r, W = col('#f6f2e6'), C = col(L.c);
  for (const s of [-1, 1]) b.rod([s * R * 0.5, 0, 0.3], [s * R * 0.5, y, 0.1], 0.07, T);
  for (const z of [-0.06, 0.06]) for (let i = 0; i < 4; i++) for (let k = 0; k < 20; k++) {
    const a = (k / 20) * 6.283, e = ((k + 1) / 20) * 6.283, q = R * (1 - i * 0.25), w = R * (0.75 - i * 0.25), P = (n, v) => [Math.cos(v) * n, y + Math.sin(v) * n, z];
    b.quad(P(q, a), P(q, e), P(w, e), P(w, a), i % 2 ? W : C, [0, 0, z]);
  }
  const board = new THREE.Mesh(b.build(), g.boatMat);
  board.position.y = 0.4;
  const t = new MeshBuilder(false);
  t.box(-0.6, -0.1, -1.6, 0.6, 0.45, 1.2, col('#3f6a58'), { top: T }); t.tri([-0.6, 0.45, 1.2], [0.6, 0.45, 1.2], [0, 0.55, 2.4], T, [0, 1, 0]); t.tri([-0.6, -0.1, 1.2], [-0.6, 0.45, 1.2], [0, 0.55, 2.4], col('#3f6a58'), [-1, 0, 1]); t.tri([0.6, -0.1, 1.2], [0.6, 0.45, 1.2], [0, 0.55, 2.4], col('#35594a'), [1, 0, 1]);
  t.box(-0.22, 0.45, -0.7, 0.22, 1.15, -0.4, col('#c8443a')); t.dome(0, -0.55, 1.18, 0.15, col('#e2b48c'), 7, 3, 1.4);
  for (const s of [-1, 1]) t.rod([s * 0.3, 0.9, -0.4], [s * 2, 0.1, 0.3], 0.04, T);
  const tow = new THREE.Mesh(t.build(), g.boatMat);
  const q = new MeshBuilder(false); q.rod([2, 0.35, 0], [7.6, 0.4, 0], 0.03, col('#d8c8a0'));
  const line = new THREE.Mesh(q.build(), g.boatMat);
  root.add(new THREE.Mesh(r.build(), g.boatMat), board, tow, line);
  root.userData = { board, tow, line };
  return root;
}

/** the gun on its truck carriage, on a platform that brings it over the rail; the gunner, his bucket and shot */
function gun(g) {
  const T = col('#7a4a30'), IR = col('#2c2e31'), B = col('#a5763a'), S = col('#1d1d1f'), P = col('#8f7a5c');
  const f = new MeshBuilder(false), y = 0;
  for (const x of [-2.2, 2.2]) for (const z of [-2.8, 1.4]) f.box(x - 0.15, -RISE, z - 0.15, x + 0.15, y, z + 0.15, shade(T, 0.8));
  for (let k = 0; k < 8; k++) f.box(-2.4 + k * 0.6, y, -3, -1.84 + k * 0.6, y + 0.35, 1.6, k % 2 ? P : shade(P, 1.1), { bottom: true });
  for (let k = 0; k < 10; k++) f.dome(-1.9 + (k % 4) * 0.42 + (k > 3 ? 0.21 : 0) + (k > 6 ? 0.21 : 0), -2.5, y + 0.35 + (k > 6 ? 0.62 : k > 3 ? 0.31 : 0), 0.2, S, 8, 4, 1);
  f.cyl(1.8, -2.4, y + 0.35, y + 0.95, 0.28, 0.33, 10, T);
  const base = new THREE.Mesh(f.build(), g.boatMat);
  const c = new MeshBuilder(false), turn = new THREE.Group(), tube = new THREE.Group();
  for (const s of [-1, 1]) { c.box(s * 0.62 - 0.12, 0.7, -1.7, s * 0.62 + 0.12, 1.25, 1.1, T); c.box(s * 0.62 - 0.12, 1.25, -0.6, s * 0.62 + 0.12, 1.6, 1, T); for (const z of [-1.3, 0.8]) c.withPlacement(s * 0.86, 0.35 + 0.33, z, 0, () => { for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283, e = ((k + 1) / 8) * 6.283; c.tri([0, 0, 0], [0, Math.sin(a) * 0.33, Math.cos(a) * 0.33], [0, Math.sin(e) * 0.33, Math.cos(e) * 0.33], shade(T, 0.7), [s, 0, 0]); } }); }
  c.box(-0.6, 0.75, -1.6, 0.6, 0.95, 1, shade(T, 0.85));
  turn.add(new THREE.Mesh(c.build(), g.boatMat), tube);
  const t = new MeshBuilder(false), ring = (z0, z1, r0, r1, C) => { for (let k = 0; k < 14; k++) { const a = (k / 14) * 6.283, e = ((k + 1) / 14) * 6.283, Q = (v, r, z) => [Math.cos(v) * r, Math.sin(v) * r, z]; t.quad(Q(a, r0, z0), Q(e, r0, z0), Q(e, r1, z1), Q(a, r1, z1), C, [Math.cos((a + e) / 2), Math.sin((a + e) / 2), 0]); } };
  ring(-1.7, -1.55, 0.12, 0.46, IR); ring(-1.55, -0.3, 0.48, 0.42, IR); ring(-0.3, -0.2, 0.46, 0.46, B); ring(-0.2, 1.9, 0.4, 0.29, IR); ring(1.9, 2, 0.36, 0.38, B); ring(2, MUZZLE, 0.38, 0.34, IR); ring(MUZZLE, MUZZLE - 0.02, 0.34, 0.2, S); ring(-2, -1.7, 0.02, 0.13, IR);
  t.rod([-0.75, 0, 0], [0.75, 0, 0], 0.12, IR);
  tube.position.y = UP;
  tube.add(new THREE.Mesh(t.build(), g.boatMat));
  const m = new MeshBuilder(false); modelGondolier(m); m.rod([-0.2, 1.3, 0.45], [-0.9, 2.1, 0.7], 0.03, T);
  const crew = new THREE.Mesh(m.build(), g.boatMat);
  return { base, turn, tube, crew };
}

/** gun smoke: soft white balls that roll out, swell and thin away */
function puffs() {
  const N = 14, root = new THREE.Group(), geo = new THREE.SphereGeometry(1, 10, 8), list = [];
  for (let k = 0; k < N; k++) { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xe9e6df, transparent: true, opacity: 0, depthWrite: false })); m.visible = false; root.add(m); list.push({ m, t: 9, v: [0, 0, 0] }); }
  let i = 0;
  return {
    root,
    puff(p, d) { for (let k = 0; k < 7; k++) { const q = list[i++ % N], s = 2 + k * 2.4; q.t = 0; q.m.visible = true; q.m.position.set(...p); q.v = [d[0] * s + (Math.random() - 0.5) * 1.4, d[1] * s + Math.random() * 0.8, d[2] * s + (Math.random() - 0.5) * 1.4]; } },
    update(dt) {
      for (const q of list) {
        if (!q.m.visible) continue;
        q.t += dt;
        const e = Math.exp(-q.t * 1.6);
        q.m.position.x += q.v[0] * e * dt * 1.5; q.m.position.y += (q.v[1] * e + 0.35) * dt; q.m.position.z += q.v[2] * e * dt * 1.5;
        q.m.scale.setScalar(0.35 + 1.5 * (1 - e)); q.m.material.opacity = 0.62 * Math.max(0, 1 - q.t / 2.3);
        if (q.t > 2.3) q.m.visible = false;
      }
    },
  };
}
