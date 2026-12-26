// The barrier beach: a jet ski off the sea side of it, and a slalom course: out along the beach round alternate sides of
// the buoys, over a breaking wave, round the big mark, back the other way and over a second wave. The next gate is a
// gold ring; missing one costs three seconds, a wave jumped gives one back. The ski stays at the beach.
//
// The course is laid along the beach: s metres along it from the start line, v metres out from the island's middle.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { PLAYER_BOATS } from '../boats/playerBoats.js';
import { toWorld, toGrid, sdfWorld, clamp, free, medalFor, MEDALS, seaY, deck } from './game.js';
import { swell } from '../boats/player.js';
import { Loan } from './vehicles.js';

const MARK = 392; // m along: the mark you go round
const BACK = 46; // m: the way home, further out than the way there
const MISS = 3, JUMP = 1; // s
const TIMES = [50, 41, 35]; // s: bronze, silver, gold
const PAY = [0, 60, 110, 180];

/** the gates in order: s along, v across (from the outward lane), way (+1 out, -1 home), kind; side: which side of the
 *  buoy to pass (+1: further out) */
const COURSE = [
  ...Array.from({ length: 8 }, (_, k) => ({ s: 40 + k * 32, v: 0, way: 1, kind: 'buoy', side: k % 2 ? -1 : 1 })),
  { s: 326, v: 0, way: 1, kind: 'wave' },
  { s: MARK, v: -9, way: 1, kind: 'mark' },
  { s: MARK - 6, v: BACK + 4, way: -1, kind: 'home' },
  ...Array.from({ length: 5 }, (_, k) => ({ s: 330 - k * 50, v: BACK, way: -1, kind: 'buoy', side: k % 2 ? -1 : 1 })),
  { s: 76, v: BACK, way: -1, kind: 'wave' },
  { s: 6, v: BACK, way: -1, kind: 'finish' },
];
/** where to go through a gate, across the lane */
const through = (c) => c.v + (c.side || 0) * 6.5;

export class JetSki extends Loan {
  static id = 'jetSki';
  static kind = 'lido';
  static vehicle = 'jetski';
  static verb = 'Take the jet ski round the slalom';
  static how = { goal: 'Through the gold rings, each buoy on the other side from the last. The clock starts at the line. A missed gate adds 3 s to your time; each wave you jump takes 1 s off it.', keys: [
    ['W S', 'faster, slower'],
    ['A D', 'steer'],
    ['E', 'start again'],
  ] };

  static place(reg) {
    const at = (u, v) => toWorld(...reg.f.grid(u, v));
    let best = null;
    // along whichever stretch of the beach has the clearest water off it, away from the harbour mouth's breakwaters
    for (const D of [-1, 1]) for (let u0 = -reg.L * 0.8; u0 <= reg.L * 0.8; u0 += 90) {
      const u1 = u0 + D * (MARK + 40), lo = Math.min(u0 - D * 60, u1), hi = Math.max(u0 - D * 60, u1);
      if (lo < -reg.L * 0.92 || hi > reg.L * 0.92 || (lo < reg.gap + 150 && hi > reg.gap - 150)) continue;
      let clear = 60;
      for (let k = 0; k <= 12; k++) for (const v of [0, BACK + 16]) clear = Math.min(clear, sdfWorld(...at(u0 + (u1 - u0) * (k / 12), reg.W * 1.15 + 48 + v)));
      const s = clear - Math.abs(u0 - reg.gap) * 0.02; // (and near the mouth, where you come through from the lagoon)
      if (!best || s > best.s) best = { s, u0, D };
    }
    const { u0, D } = best || { u0: -reg.L * 0.4, D: 1 }, V0 = reg.W * 1.15 + 48;
    const xz = (s, v) => at(u0 + D * s, V0 + v);
    const [x, z] = xz(-46, -14), [sx, sz] = xz(-28, 0), [tx, tz] = xz(60, 0), h = Math.atan2(tx - sx, tz - sz);
    return { x, z, h, xz, start: { x: sx, z: sz, h }, inv: inverse(reg, u0, D, V0) };
  }

  static solids(P) { const [x, z] = P.xz(-46, -34); return deck(x, z, P.h - Math.PI / 2, 10, 3.6); }

  static scenery(g, place) {
    const root = new THREE.Group(), waves = COURSE.filter((c) => c.kind === 'wave').map((c) => breaker(place, c));
    root.add(buoys(g, place), ...waves);
    // the ski, tied to its pontoon while nobody's on it
    const b = new MeshBuilder(false), ski = new THREE.Group();
    PLAYER_BOATS.jetski.model(b);
    const sm = new THREE.Mesh(b.build(), g.boatMat);
    ski.add(sm);
    const [px, pz] = place.xz(-46, -30), [qx, qz] = place.xz(-46, -34), raft = pontoon(g);
    ski.position.set(px, 0, pz); raft.position.set(qx, 0, qz);
    ski.rotation.set(0, place.h, 0, 'YXZ'); raft.rotation.set(0, place.h, 0, 'YXZ');
    root.add(ski, raft);
    g.scene.add(root);
    /** ride the swell as the boats do, hl by hb metres of it (but the sea's drawn flat: `most` keeps it from leaving the water or going under) */
    const ride = (o, hl, hb, most) => {
      const p = g.player, amp = (0.035 + 0.26 * p.sea) * (1 + 2.4 * p.chop), s = Math.sin(place.h), c = Math.cos(place.h), { x, z } = o.position;
      const at = (f, r) => swell(x + s * f + c * r, z + c * f - s * r, t) * amp, a = at(hl, 0), b = at(-hl, 0), l = at(0, hb), r = at(0, -hb);
      o.position.y = clamp((a + b + l + r) / 4, -most, most);
      o.rotation.x = clamp(-Math.atan2(a - b, hl * 2), -most / hl, most / hl);
      o.rotation.z = clamp(Math.atan2(l - r, hb * 2) * 0.8, -most / hb, most / hb);
    };
    let t = 0;
    return {
      root,
      update(dt, on) {
        t += dt;
        root.position.y = seaY();
        ski.visible = !on;
        ride(ski, 1.35, 0.52, 0.09); ride(raft, 4.6, 1.8, 0.15);
        for (const [i, w] of waves.entries()) w.scale.y = 0.9 + 0.14 * Math.sin(t * 1.6 + i * 2);
      },
      dispose() { free(root, g); },
    };
  }

  start() {
    super.start();
    this.gate = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.22, 8, 36), new THREE.MeshBasicMaterial({ color: 0xffa51e, fog: false }));
    this.g.scene.add(this.gate);
    this._reset();
    this.say('The clock starts as you cross the line. Through the gold rings: each buoy the other side from the last');
  }

  _reset() {
    this.i = 0; this.time = 0; this.extra = 0; this.running = false; this.done = null;
    this.last = null;
    this.t = 0;
  }

  press() {
    this._reset();
    this._put(this.C.vehicle, this.place.start);
  }

  get panel() {
    if (this.done) return { title: 'Jet ski slalom', time: this.done.time, up: true, sub: this.done.sub };
    const n = COURSE.length, x = this.extra;
    return { title: 'Jet ski slalom', time: this.time + x, up: true, sub: this.running ? `gate ${this.i + 1} of ${n}${x > 0 ? ` · +${x} s missed` : ''}` : `gold in ${TIMES[2]} s` };
  }
  get hint() { return this.done ? '<kbd>E</kbd> go again  <kbd>T</kbd> back to your boat' : '<kbd>W</kbd> <kbd>S</kbd> speed  <kbd>A</kbd> <kbd>D</kbd> steer  <kbd>E</kbd> start again  <kbd>T</kbd> back to your boat'; }

  update(dt) {
    const p = this.g.player, [s, v] = this.place.inv(p.x, p.z), was = this.last;
    this.last = [s, v];
    this.gate.visible = !this.done;
    if (this.done || !was) return;
    if (!this.running) {
      if (was[0] < 0 && s >= 0) { this.running = true; this.g.audio.chime(0); }
      this._aim(COURSE[0], dt);
      return;
    }
    this.time += dt;
    const c = COURSE[this.i], cross = c.way > 0 ? was[0] < c.s && s >= c.s : was[0] > c.s && s <= c.s;
    this._aim(c, dt);
    if (!cross) return;
    // (a wave's only ever a bonus: going round it costs nothing)
    const off = v - c.v, ok = c.kind === 'mark' || c.kind === 'wave' ? true : c.kind === 'home' ? v > BACK * 0.25 : c.side ? off * c.side > 0 && Math.abs(off) < 26 : Math.abs(off) < 16;
    if (c.kind === 'wave' && Math.abs(off) < 15) this._jump(p);
    if (ok) this.g.audio.chime(this.i);
    else { this.extra += MISS; this.say(`Missed the gate: +${MISS} s`, 1200); this.g.audio.fail(); }
    if (++this.i >= COURSE.length) this._finish();
  }

  _jump(p) {
    const v = p.forwardSpeed;
    if (!p.hop(1.6 + v * 0.15)) return;
    this.g.audio.whoosh(); this.g.audio.splash(8);
    this.g.spray.burst(p.x, p.z, Math.sin(p.heading), Math.cos(p.heading), 2.4);
    this.extra -= JUMP;
    this.say('Wave caught! Bonus: a second off your time', 1800);
  }

  _aim(c, dt) {
    const v = through(c), [x, z] = this.place.xz(c.s, v), G = this.gate;
    const k = this.aimed === this.i ? Math.min(1, dt * 9) : 1;
    this.aimed = this.i;
    G.position.x += (x - G.position.x) * k; G.position.z += (z - G.position.z) * k;
    G.position.y = seaY() + (c.kind === 'wave' ? 3.4 : 1.6);
    G.rotation.y = this.place.h;
    G.scale.setScalar(1 + 0.05 * Math.sin(performance.now() / 160));
  }

  _finish() {
    const t = Math.max(1, this.time + this.extra), m = medalFor(t, TIMES), [better, top] = this.best(Math.round(t * 10) / 10, true);
    this.done = { time: t, sub: m ? `${MEDALS[m - 1]} medal` : `bronze in ${TIMES[0]} s` };
    if (m) this.trophy();
    this.g.audio.fanfare(!!m);
    this.say(`${t.toFixed(1)} s${m ? `: a ${MEDALS[m - 1]} medal` : ''}${this.pay(PAY[m])}${better ? '. Your best yet' : ` (your best: ${top.toFixed(1)} s)`}`, 5000);
  }

  over(why) {
    free(this.gate, this.g);
    super.over(why);
  }
}

/** world to course: [s, v] (the world's gentle warp taken off first) */
function inverse(reg, u0, D, V0) {
  return (x, z) => {
    const [u, v] = reg.f.local(...toGrid(x, z));
    return [(u - u0) * D, v - V0];
  };
}

function buoys(g, P) {
  const b = new MeshBuilder(false), R = col('#d8382c'), Y = col('#f2b632'), W = col('#f4f1ea');
  const can = (x, z, r, h, c) => { b.cyl(x, z, -0.4, h * 0.45, r, r, 10, c); b.cyl(x, z, h * 0.45, h * 0.6, r, r * 0.9, 10, W); b.cyl(x, z, h * 0.6, h, r * 0.9, 0.1, 10, c); };
  for (const c of COURSE) if (c.kind === 'buoy') { const [x, z] = P.xz(c.s, c.v); can(x, z, 0.75, 2.2, c.side > 0 ? R : Y); }
  { const [x, z] = P.xz(MARK - 2, 20); can(x, z, 1.7, 4.8, R); } // the mark, between the way there and the way home
  for (const v of [-12, 12, BACK - 14, BACK + 14]) { const [x, z] = P.xz(v > 13 ? 6 : 0, v); b.cyl(x, z, -0.4, 0.5, 0.6, 0.6, 9, W); b.cyl(x, z, 0.5, 4, 0.06, 0.05, 6, W); b.box(x - 0.05, 3, z - 0.5, x + 0.05, 3.9, z + 0.6, col('#222222'), { bottom: true }); } // the line, with its flags
  return new THREE.Mesh(b.build(), g.boatMat);
}

/** the hire pontoon: planks edge to edge on one long float that sits in the water, so there's nothing to see through */
function pontoon(g) {
  const b = new MeshBuilder(false), T = col('#8a6a48');
  b.box(-1.68, -0.8, -4.88, 1.68, 0.26, 4.88, col('#2f6fa8'), { bottom: true });
  for (let k = 0; k < 20; k++) b.box(-1.8, 0.24, -5 + k / 2, 1.8, 0.42, -4.5 + k / 2, k % 2 ? T : shade(T, 1.14), { bottom: true });
  b.rod([1.5, 0.4, 4.4], [1.5, 4.2, 4.4], 0.06, col('#f4f1ea'));
  b.quad([1.5, 4.1, 4.4], [1.5, 4.1, 2.6], [1.5, 3.2, 2.6], [1.5, 3.2, 4.4], col('#e2572b'), [1, 0, 0]);
  b.quad([1.48, 4.1, 4.4], [1.48, 4.1, 2.6], [1.48, 3.2, 2.6], [1.48, 3.2, 4.4], col('#e2572b'), [-1, 0, 0]);
  b.box(-1.6, 0.42, -4.6, -0.2, 1.9, -3.4, col('#f1ede4'), { top: col('#2f6fa8') }); // the hire hut
  return new THREE.Mesh(b.build(), g.boatMat);
}

/** a wave breaking over the bar: a long low ridge of water with a curl of foam along its crest */
function breaker(P, c) {
  const pos = [], cols = [], N = 26, deep = new THREE.Color(0x1f6f86), lit = new THREE.Color(0x5fc0c4), foam = new THREE.Color(0xf4fbfa), q = new THREE.Color();
  const prof = [[-5.5, 0, 0], [-3.4, 0.35, 0.2], [-1.6, 1, 0.6], [-0.4, 1.5, 0.95], [0.5, 1.45, 1.6], [1.1, 0.7, 1.3], [2.4, 0.16, 1.8], [4.4, 0, 1.9]];
  const at = (i, j) => {
    const w = (i / N) * 2 - 1, k = Math.sqrt(Math.max(0, 1 - w ** 4)), [ds, h, f] = prof[j], wob = Math.sin(i * 1.7) * 0.5;
    const [x, z] = P.xz(c.s + (ds + wob * 0.6) * c.way, c.v + w * 15);
    if (f <= 1) q.copy(deep).lerp(lit, f); else q.copy(lit).lerp(foam, f - 1 + 0.3);
    return [x, h * k * (1 + wob * 0.12) - 0.04, z, q.r, q.g, q.b];
  };
  for (let i = 0; i < N; i++) for (let j = 0; j < prof.length - 1; j++) {
    const a = at(i, j), b = at(i + 1, j), d = at(i + 1, j + 1), e = at(i, j + 1);
    for (const p of [a, b, d, a, d, e]) { pos.push(p[0], p[1], p[2]); cols.push(p[3], p[4], p[5]); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
}
