// Life at the ore dock nearest you (world/regions/oreDock.js builds its steel): the chutes down both sides, an ore
// train going out along the top and back, the lit berths alongside, and the loading.
//
// Stop anywhere in the gold box beside it and E loads you: lines bring you in alongside, the chutes over your hold
// swing down and the ore comes roaring out of them, with its dust. Come in full and you can sell the ore there instead, or tip it out. Sold ore takes a while
// to replace (WAIT, kept in the browser: nothing gets you more before it's up, here or anywhere), so the dock isn't
// a money press; ore tipped out never does. The dock deals with whatever hold the boat's special gives it (abilities.js):
// { full (0..1), span ([from, to] along the boat, m), at (the stretch being worked), busy, worth (€, full),
//   tons (full), work(1 load / -1 unload), tip() }: the barge's is here (BargeHold).
//
// Which chutes are down, and the ore falling, are the same for the others in a shared world (net/fx.js, `l`). The
// train keeps to the wall clock, so everyone sees it in the same place.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { S, toGrid } from '../world/layout.js';
import { regionSpots } from '../world/regions/index.js';
import { oreDockPlaces, oreCar, CHUTE } from '../world/regions/oreDock.js';
import { glowTexture } from '../environment/nightLights.js';
import { modelBarge, BARGE_HOLD } from '../boats/models.js';
import { applyPaint } from '../boats/paint.js';
import { TIDE } from '../environment/tide.js';

const STORE = 'acqua-lenta-ore-v1';
const NEAR = 2600, FAR = 3200; // m: a dock's life is built this near, and dropped this far
const WAIT = 300; // s before there's more ore, after selling
const BOX = 42; // m out from the dock's side the gold box runs
const ROUND = 750; // m from the dock's middle: the panel with its ore's countdown shows
const UP = -1.42, DOWN = 0.38; // the chutes' angle: folded up against the dock, and let down over a hold
const SLOW = 1.5; // m/s: as good as stopped
const SWING = 0.8; // rad/s
const BITS = 420, DUST = 160;
const TRAIN_P = 260, CARS = 12; // s for the train to go out and back; its cars
const ORE = col('#6b3324');

/** the barge's own: a bulk hold, in place of its usual crates once it has loaded ore */
export class BargeHold {
  constructor(g, p, prev) {
    this.g = g; this.p = p;
    this.level = prev ? prev.level : 0;
    this.dir = 0;
    this.shown = null;
    showOre(this, p, this.level);
  }
  worth = 600;
  tons = 2600;
  span = [BARGE_HOLD.z0 * 8, BARGE_HOLD.z1 * 8];
  get at() { return this.span; }
  get full() { return this.level; }
  get busy() { return this.dir !== 0; }
  work(dir) { this.dir = dir; }
  tip() {
    const g = this.g, p = this.p;
    this.level = 0;
    for (const s of [-1, 1]) g.spray.burst(p.x + Math.cos(p.heading) * s * p.beam * 0.5, p.z - Math.sin(p.heading) * s * p.beam * 0.5, 0, 0, 3);
    g.audio.splash(8);
    g.ui.toast('Tipped out. The crates go back in the hold', 2200);
  }
  update(dt) {
    if (this.dir) {
      this.level = Math.max(0, Math.min(1, this.level + (this.dir * dt) / 14));
      if (this.level === (this.dir > 0 ? 1 : 0)) this.dir = 0;
    }
    showOre(this, this.p, this.level, this.dir > 0);
  }
  dispose() { this.shown = null; }
}

let bargeOre = null;
/** a barge carrying `level` (0..1) of ore: its hull laid out for bulk with the ore heaped in it, or the usual crates
 *  when it has none. st remembers what it shows now ({ shown, heap }): yours (BargeHold) and others' (net/fx.js) */
export function showOre(st, b, level, loading = false) {
  const bulk = level > 0 || loading;
  if (st.shown !== bulk || st.on !== b.hullGeo) {
    if (st.shown != null || bulk) {
      const hull = b.tilt.children.find((m) => m.geometry === b.hullGeo), mb = new MeshBuilder(false);
      if (!hull) return;
      applyPaint(mb, b.type);
      modelBarge(mb, bulk);
      hull.geometry.dispose();
      hull.geometry = b.hullGeo = mb.build();
    }
    st.shown = bulk; st.on = b.hullGeo;
    if (st.heap) st.heap.removeFromParent();
    st.heap = null;
    if (bulk) {
      bargeOre ||= heapGeo();
      st.heap = new THREE.Mesh(bargeOre, b.material);
      st.heap.userData.shared = true;
      st.heap.position.y = BARGE_HOLD.y;
      st.heap.castShadow = st.heap.receiveShadow = true;
      b.tilt.add(st.heap);
    }
  }
  if (st.heap) { st.heap.visible = level > 0.01; st.heap.scale.y = Math.max(0.01, level); }
}

// the ore in the barge's hold: a rough bed of it from coaming to coaming, with a row of cones where the chutes stood
function heapGeo() {
  const b = new MeshBuilder(false), { z0, z1, w } = BARGE_HOLD, n = 14, m = 7, H = [];
  const at = (i, k) => {
    const z = z0 + ((z1 - z0) * i) / n, x = -w + (2 * w * k) / m, edge = Math.min(1, Math.min(i, n - i, 3) / 2) * Math.min(1, Math.min(k, m - k) / 2);
    return [x, 0.3 + edge * (0.42 + 0.2 * Math.cos((z - z0) * 3.87 + Math.PI) + 0.09 * Math.sin(i * 7.3 + k * 4.1)), z];
  };
  for (let i = 0; i <= n; i++) { H.push([]); for (let k = 0; k <= m; k++) H[i].push(at(i, k)); }
  for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) b.quad(H[i][k], H[i + 1][k], H[i + 1][k + 1], H[i][k + 1], shade(ORE, 0.82 + ((i * 5 + k * 3) % 7) * 0.05), [0, 1, 0]);
  return b.build();
}

export class OreDockLife {
  constructor(g) {
    this.g = g;
    this.at = null; // the dock built round you: { P, root, ... }
    this.check = 0;
    this.others = new Map(); // the others' loading (net/fx.js): who -> [x, z, heading, from, to, side, dir]
    this.lines = null; // bringing you alongside: { side, c, then (what to do once there; null: lying there while it's done) }
    this.sale = 0; // what the ore going out is fetching
    try { this.until = JSON.parse(localStorage.getItem(STORE) || '{}').until || 0; } catch { this.until = 0; }
  }

  /** s until there's more ore after selling (0: now) */
  get wait() { return Math.max(0, Math.min(WAIT, (this.until - Date.now()) / 1000)); }
  clock(s) { s = Math.ceil(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }

  /** for the maps: the berths of the dock round you */
  get markers() { return this.at ? this.at.berths.map((b) => ({ x: b.x, z: b.z, kind: 'ore' })) : []; }

  _hold() { const S = this.g.abilities.special; return S && S.span && S.work ? S : null; }

  /** where p is by the dock: { side, off (m between hull and dock), u }, or null when it's nowhere near */
  _beside(p) {
    const A = this.at;
    if (!A || p.lift > 1 || p.submerged) return null;
    const P = A.P, [u, v] = P.uv(p.x, p.z), off = Math.abs(v) - P.HB - p.beam / 2;
    return u > P.D0 - 60 && u < P.D1 + 60 && off < BOX + 5 ? { side: v < 0 ? -1 : 1, off, u } : null;
  }

  /** p in the gold box with a hold, near enough in line for the lines to do the rest: { side, c (1: bow outward) } or null */
  _berth(p) {
    const B = this._hold() && this._beside(p), P = B && this.at.P, a = B && p.heading - P.h;
    return B && B.off < BOX && B.u > P.D0 && B.u < P.D1 && Math.abs(Math.sin(a)) < 0.4 ? { side: B.side, c: Math.cos(a) > 0 ? 1 : -1 } : null;
  }

  prompt(p) {
    const B = this._beside(p), H = this._hold();
    if (!B) return null;
    if (!H) return p.speed < 9 ? { text: 'Switch to the barge to load ore here', key: false, act: 'barge' } : null;
    if (this.lines?.then) return { text: 'Lines ashore: bringing you alongside', key: false };
    if (H.dir) return { text: `${H.dir > 0 ? 'Loading' : 'Unloading'}: ${Math.round(H.full * 100)}%`, key: false };
    if (H.busy) return null;
    if (p.speed > SLOW) return { text: 'Stop in the gold box, under the chutes', key: false };
    if (!this._berth(p)) return { text: 'Lie in the gold box, in line with the dock', key: false };
    if (H.full > 0) return { text: 'Sell the ore, or tip it out', key: true };
    return this.wait > 0 ? { text: `No ore to load yet: more in ${this.clock(this.wait)}`, key: false } : { text: 'Load ore', key: true };
  }

  /** E beside it: load, or (with ore aboard) what to do with it. true: dealt with here */
  trigger(p) {
    const H = this._hold(), near = H && this._beside(p), ui = this.g.ui;
    if (!near) return false;
    if (H.busy || this.lines) return true;
    if (p.speed > SLOW) { ui.toast('Stop first, in the gold box', 1800); return true; }
    if (!this._berth(p)) { ui.toast('Lie in the gold box, in line with the dock', 2200); return true; }
    if (ui.shipPickOpen) { ui.closeShipPick(); return true; }
    if (H.full <= 0) {
      if (this.wait > 0) ui.toast(`The dock’s pockets are filling again: more ore in ${this.clock(this.wait)}`, 2600);
      else this._alongside(p, () => this._load(H));
      return true;
    }
    const eur = Math.round(H.worth * H.full), n = (v) => Math.round(v).toLocaleString('en-US'), list = [
      { type: 'sell', name: `Sell ${n(H.tons * H.full)} tonnes · €${n(eur)}`, ok: true },
      { type: 'tip', name: 'Tip it over the side', ok: true },
    ];
    if (H.full < 1) list.push({ type: 'load', name: 'Fill her up', ok: !(this.wait > 0), why: `in ${this.clock(this.wait)}` });
    ui.openShipPick(list, (t) => {
      if (H !== this._hold() || H.busy || !this._berth(p)) return;
      if (t === 'load') this._alongside(p, () => this._load(H));
      else if (t === 'tip') H.tip();
      else this._alongside(p, () => this._sell(H));
    }, { title: 'A hold full of ore', key: 'E' });
    return true;
  }

  /** bring p in alongside on its lines, then do `then` */
  _alongside(p, then) {
    this.lines = { ...this._berth(p), then };
    p.vx = p.vz = p.yawRate = 0;
  }

  /** each physics step: hauled in on the lines, then held there while the ore's worked. Your throttle lets them go */
  moor(p, dt, throttle) {
    const L = this.lines, H = this._hold();
    if (!L) return;
    if (!H || !this.at || p.lift > 1 || p.submerged || (!L.then && !H.dir)) { this.lines = null; return; }
    if (Math.abs(throttle) > 0.4) {
      this.lines = null; H.work(0);
      this.g.ui.toast('Lines let go', 1500);
      return;
    }
    const P = this.at.P, [u] = P.uv(p.x, p.z), z = H.span.map((q) => q * L.c), lo = P.D0 + 2 - Math.min(...z), hi = P.D1 - 2 - Math.max(...z);
    const [x, y] = P.local(Math.max(lo, Math.min(hi, u)), L.side * (P.HB + p.beam / 2 + 0.8)), dx = x - p.x, dz = y - p.z, d = Math.hypot(dx, dz);
    const turn = P.h + (L.c > 0 ? 0 : Math.PI) - p.heading, a = Math.atan2(Math.sin(turn), Math.cos(turn));
    const go = Math.min(1, (Math.min(4, 0.4 + d * 0.7) * dt) / (d || 1)), max = 0.12 * dt;
    p.x += dx * go; p.z += dz * go; p.heading += Math.max(-max, Math.min(max, a * dt * 1.5));
    p.vx = p.vz = p.yawRate = 0;
    if (L.then && d < 0.8 && Math.abs(a) < 0.02) { const then = L.then; L.then = null; then(); }
  }

  _sell(H) {
    this.sale = Math.round(H.worth * H.full);
    this.until = Date.now() + WAIT * 1000;
    try { localStorage.setItem(STORE, JSON.stringify({ until: this.until })); } catch { /* ignore */ }
    this.g.jobs.earn(this.sale);
    this.g.audio.fanfare(true);
    this.g.ui.toast(`Sold: +€${this.sale.toLocaleString('en-US')}. The next ore comes down the line in ${this.clock(WAIT)}`, 3600);
    H.work(-1);
  }

  _load(H) {
    H.work(1);
    this.g.audio.bump(2);
    this.g.ui.toast('Stand clear: chutes coming down', 2200);
    this.g.achievements.unlock('oreDock');
  }

  /** your loading, as the others see it */
  get fx() {
    const H = this._hold(), p = this.g.player, B = H && H.dir && this._berth(p);
    return B ? [p.x, p.z, p.heading, ...H.at, B.side, H.dir].map((v) => Math.round(v * 100) / 100) : null;
  }

  update(dt, { player: p, night }) {
    if ((this.check -= dt) <= 0) {
      this.check = 1;
      const reg = regionSpots('oreDock', ...toGrid(p.x, p.z), 2)[0], P = reg && oreDockPlaces(reg);
      const [cx, cz] = P ? P.local((P.D0 + P.D1) / 2, 0) : [0, 0], d = P ? Math.hypot(cx - p.x, cz - p.z) : Infinity;
      if (this.at && (this.at.P.id !== P?.id || d > FAR)) this._drop();
      if (!this.at && d < NEAR) this._build(P);
    }
    const A = this.at, H = this._hold();
    if (H && H.dir && !this._berth(p)) H.dir = 0;
    this._panel(p);
    if (!A) return;
    this._chutes(dt, [this.fx, ...this.others.values()].filter(Boolean));
    this._train();
    const on = Math.max(0, Math.min(1, (night - 0.35) / 0.3));
    A.lamps.visible = on > 0.01; A.lamps.material.opacity = on;
    // the berths' marks on the water, for a boat that could load
    const can = H && !this.g.photo.active;
    A.mark.visible = !!can;
    if (can) { A.mark.position.y = TIDE.h + 0.15; A.markMat.opacity = 0.4 + 0.2 * Math.sin(performance.now() / 420); }
  }

  /** while you're round the dock: how long until there's ore to load and sell again */
  _panel(p) {
    const A = this.at, el = this.el ||= { box: document.getElementById('ore-dock'), n: document.getElementById('ore-n'), bar: document.getElementById('ore-bar'), next: document.getElementById('ore-next') };
    const on = !!A && !(p.lift > 60) && Math.hypot(p.x - A.mid[0], p.z - A.mid[1]) < ROUND, w = this.wait, key = on ? Math.ceil(w) : -1;
    if (key === this.elKey) return;
    this.elKey = key;
    el.box.classList.toggle('hidden', !on);
    if (!on) return;
    el.n.textContent = w > 0 ? this.clock(w) : 'Ore ready';
    el.bar.style.width = `${100 * (1 - w / WAIT)}%`;
    el.next.textContent = w > 0 ? 'until you can sell again' : 'load, then sell';
  }

  /** the chutes over whatever is being loaded swing down; from those that are down, ore */
  _chutes(dt, loads) {
    const A = this.at, P = A.P, g = this.g, down = [];
    let moved = false;
    const want = new Uint8Array(A.angle.length);
    for (const [x, z, h, z0, z1, side, dir] of loads) {
      if (dir < 0) continue;
      const [u] = P.uv(x, z), c = Math.cos(h - P.h) > 0 ? 1 : -1, a = Math.min(u + c * z0, u + c * z1), b = Math.max(u + c * z0, u + c * z1);
      A.where.forEach((w, i) => { if (w.side === side && w.u > a && w.u < b) want[i] = 1; });
    }
    A.where.forEach((w, i) => {
      const to = want[i] ? DOWN : UP, d = to - A.angle[i];
      if (Math.abs(d) > 1e-3) {
        A.angle[i] += Math.sign(d) * Math.min(Math.abs(d), SWING * dt);
        moved = true;
        this._pose(i);
      } else if (want[i]) down.push(w);
    });
    if (moved) A.chutes.instanceMatrix.needsUpdate = true;
    // the ore: off the chutes' lips, down into the hold, and the dust it throws up
    const reach = CHUTE.v + Math.cos(DOWN) * CHUTE.L, lip = CHUTE.y - Math.sin(DOWN) * CHUTE.L;
    for (let n = down.length ? Math.round(dt * 260 + Math.random() * 0.5) : 0; n > 0 && A.bits.length < BITS; n--) {
      const w = down[Math.floor(Math.random() * down.length)], [x, z] = P.local(w.u + (Math.random() - 0.5) * 1.4, w.side * reach), [ox, oz] = P.local(w.u, w.side * (reach + 1));
      const v = 3.5 + Math.random() * 1.5;
      A.bits.push({ x, y: lip + Math.random() * 0.3, z, vx: (ox - x) * v, vy: -2 - Math.random(), vz: (oz - z) * v, r: Math.random() * 6 });
      if (Math.random() < 0.12) A.dust.push({ x, y: 5.5 + Math.random() * 2, z, t: 0, s: 2 + Math.random() * 3 });
    }
    let k = 0;
    for (let i = A.bits.length - 1; i >= 0; i--) {
      const q = A.bits[i];
      q.vy -= 9.8 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.y < 4.6) A.bits.splice(i, 1);
      else A.ore.setMatrixAt(k++, M.compose(V.set(q.x, q.y, q.z), Q.setFromEuler(E.set(q.r, q.r * 0.7, 0)), ONE));
    }
    A.ore.count = k; A.ore.instanceMatrix.needsUpdate = true;
    const D = A.cloud.geometry.attributes.position;
    if (A.dust.length > DUST) A.dust.splice(0, A.dust.length - DUST);
    A.dust = A.dust.filter((q) => (q.t += dt) < 3.2);
    A.dust.forEach((q, i) => { q.y += dt * 1.1; q.x += dt * 0.5; D.setXYZ(i, q.x, q.y, q.z); });
    A.cloud.geometry.setDrawRange(0, A.dust.length); D.needsUpdate = true;
    A.cloud.visible = A.dust.length > 0;
    this._roar(down.length, down[0], loads.some((l) => l[6] < 0));
    if (down.length && loads[0] === this.fx) g.rig.addShake(dt * 0.12);
  }

  _pose(i) {
    const A = this.at, w = A.where[i], [x, z] = A.P.local(w.u, w.side * CHUTE.v), [x1, z1] = A.P.local(w.u, w.side * (CHUTE.v + 1));
    A.chutes.setMatrixAt(i, M.compose(V.set(x, CHUTE.y, z), Q.setFromEuler(E.set(A.angle[i], Math.atan2(x1 - x, z1 - z), 0, 'YXZ')), ONE));
    E.order = 'XYZ';
  }

  /** the ore's roar down the steel, from where it falls */
  _roar(n, w, out) {
    const a = this.g.audio, A = this.at, on = n > 0 || out;
    if (!a.ctx) return;
    if (on && !this.noise) {
      const [x, z] = w ? A.P.local(w.u, w.side * 18) : [this.g.player.x, this.g.player.z];
      const src = a.space.source({ x, y: 8, z, ref: 40, max: 1100 }), lp = a.ctx.createBiquadFilter(), gain = a.ctx.createGain();
      lp.type = 'lowpass'; lp.frequency.value = 900; gain.gain.value = 0;
      const loop = a._loop(a.white);
      loop.connect(lp).connect(gain).connect(src.in);
      this.noise = { src, gain, loop };
    }
    if (this.noise) {
      this.noise.gain.gain.setTargetAtTime(on ? 0.1 + Math.min(0.12, n * 0.012) : 0, a.ctx.currentTime, 0.4);
      if (!on) { const N = this.noise; this.noise = null; N.src.end(2); setTimeout(() => { N.loop.stop(); N.gain.disconnect(); }, 2500); }
    }
  }

  /** the ore train: waits at the shore, runs out along the dock, waits, and backs in again */
  _train() {
    const A = this.at, P = A.P, t = (((Date.now() / 1000) % TRAIN_P) / TRAIN_P), ease = (x) => x * x * (3 - 2 * x);
    const f = t < 0.2 ? 0 : t < 0.45 ? ease((t - 0.2) / 0.25) : t < 0.75 ? 1 : 1 - ease((t - 0.75) / 0.25);
    const half = (CARS * 10 + 14) / 2, u = P.TRAIN0 + half + (P.D1 - 6 - half - (P.TRAIN0 + half)) * f, [x, z] = P.local(u, 2.2);
    A.train.position.set(x, P.TOP + 0.14, z);
    // (only as far off as the dock under it is built: from the air it would run on past the end of the steel)
    const built = (at) => this.g.world.cells.has(toGrid(...P.local(at, 0)).map((q) => Math.floor(q / S)).join());
    A.train.visible = built(u - half) && built(u + half);
  }

  _build(P) {
    const g = this.g, root = new THREE.Group(), n = Math.round((P.D1 - P.D0) / CHUTE.pitch), where = [];
    for (const side of [-1, 1]) for (let k = 0; k < n; k++) where.push({ u: P.D0 + (k + 0.5) * CHUTE.pitch, side });
    // a chute: an open steel trough, from its hinge out
    const cb = new MeshBuilder(false), iron = col('#7a4a38'), L = CHUTE.L;
    cb.box(-0.95, -0.1, 0, 0.95, 0.05, L, iron, { bottom: true });
    for (const s of [-1, 1]) cb.box(s * 0.95 - 0.07, -0.1, 0, s * 0.95 + 0.07, 0.75, L, shade(iron, 0.85));
    for (const z of [2, L - 0.3]) cb.box(-1.05, -0.2, z - 0.1, 1.05, 0.0, z + 0.1, shade(iron, 0.6), { bottom: true });
    const chutes = new THREE.InstancedMesh(cb.build(), g.boatMat, where.length);
    chutes.frustumCulled = false; chutes.castShadow = true;
    const ore = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.42), new THREE.MeshLambertMaterial({ color: 0x6b3324 }), BITS);
    ore.frustumCulled = false; ore.count = 0;
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DUST * 3), 3));
    const cloud = new THREE.Points(dg, new THREE.PointsMaterial({ map: glowTexture(), color: 0x9a6a55, size: 6, transparent: true, opacity: 0.22, depthWrite: false }));
    cloud.frustumCulled = false; cloud.visible = false;
    // the train: a diesel at the shore end pushing its cars (built along z, the way the dock runs)
    const tb = new MeshBuilder(false), flip = (q) => [q[2], q[1], q[0]];
    const along = { box: (u0, y0, v0, u1, y1, v1, c, o) => tb.box(v0, y0, u0, v1, y1, u1, c, o), quad: (a, b, c, d, k, m) => tb.quad(flip(a), flip(b), flip(c), flip(d), k, flip(m)) };
    const half = (CARS * 10 + 14) / 2;
    for (let k = 0; k < CARS; k++) oreCar(along, -half + 14 + k * 10 + 5, 0, 0);
    const G = col('#3f5a44'), Y = col('#d8b23a');
    along.box(-half, 0.9, -1.4, -half + 13, 2, 1.4, col('#2a2420'));
    along.box(-half + 0.4, 2, -1.1, -half + 8.6, 4.1, 1.1, G);
    along.box(-half + 8.6, 2, -1.45, -half + 11.6, 5, 1.45, G);
    along.box(-half + 8.7, 3.6, -1.5, -half + 11.5, 4.5, 1.5, col('#22303c'));
    along.box(-half, 1.3, -1.45, -half + 13, 1.6, 1.45, Y, { noTop: true });
    for (const u of [1.5, 3.4, 9, 11]) along.box(-half + u - 0.6, 0, -0.9, -half + u + 0.6, 0.9, 0.9, col('#1c1a18'));
    const train = new THREE.Mesh(tb.build(), g.boatMat);
    train.rotation.y = P.h;
    train.castShadow = true;
    // the lamps' glow, to be seen from far off at night
    const pts = [];
    for (let u = P.D0 + 6; u < P.D1; u += 23.75) for (const s of [-1, 1]) { const [x, z] = P.local(u, s * 9.4); pts.push(x, P.TOP + 5.1, z); }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const lamps = new THREE.Points(lg, new THREE.PointsMaterial({ map: glowTexture(), color: 0xffcf8a, size: 7, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    lamps.visible = false;
    // the berths: a gold line round the water on each side
    const markMat = new THREE.MeshBasicMaterial({ color: 0xffb52e, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const mb = new MeshBuilder(false), berths = [];
    for (const s of [-1, 1]) {
      const [a, b] = [P.D0 + 6, P.D1 - 6], v0 = s * (P.HB + 1.5), v1 = s * (P.HB + BOX);
      const strip = (ua, va, ub, vb) => { const C = [[ua, va], [ub, va], [ub, vb], [ua, vb]].map(([u, v]) => { const [x, z] = P.local(u, v); return [x, 0, z]; }); mb.quad(...C, [1, 1, 1], [0, 1, 0]); };
      strip(a, v1 - 0.6, b, v1 + 0.6); strip(a - 0.6, v0, a + 0.6, v1); strip(b - 0.6, v0, b + 0.6, v1);
      const [x, z] = P.local((a + b) / 2, s * (P.HB + 20));
      berths.push({ x, z, side: s });
    }
    const mark = new THREE.Mesh(mb.build(), markMat);
    mark.visible = false;
    root.add(chutes, ore, cloud, train, lamps, mark);
    g.scene.add(root);
    this.at = { P, root, mid: P.local((P.D0 + P.D1) / 2, 0), where, chutes, ore, cloud, train, lamps, mark, markMat, berths, angle: new Float32Array(where.length).fill(UP), bits: [], dust: [] };
    where.forEach((_, i) => this._pose(i));
    this._train();
  }

  _drop() {
    const A = this.at;
    this._roar(0, null, false);
    this.at = null;
    this.g.scene.remove(A.root);
    for (const o of [A.chutes, A.ore, A.cloud, A.train, A.lamps, A.mark]) { o.geometry.dispose(); if (o.material !== this.g.boatMat) o.material.dispose(); }
  }
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
