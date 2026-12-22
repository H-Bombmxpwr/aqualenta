// Town jobs: each of the three kinds of town has work of its own, at its own hours, offered from a job board
// on the water at the town (a lantern post, on the map as the town's coloured marker):
//  - the painted village's morning market (6:00-12:00): fetch the produce barge from out on the water and
//    bring it in to the market quay before the stalls open;
//  - the glassworks' fragile glass (8:00-18:00): four pieces to a quay in the city; every hard knock breaks one;
//  - the fishing town's dawn nets (4:00-11:00): haul three net buoys out in the lagoon, then sell the catch
//    back at the quay.
// Outside its hours a board says when it opens. Pulling up to a board (in a boat) starts its job.
import * as THREE from 'three';
import { S, toGrid, sdfWorld } from '../world/layout.js';
import { nearestRegion } from '../world/finder.js';
import { taxiStands } from './places.js';
import { TIDE } from '../environment/tide.js';
import { fmtClock } from '../environment/timeOfDay.js';

export const TOWN_JOBS = {
  paintedVillage: { id: 'market', name: 'Morning market', icon: '🍑', open: 6, close: 12, col: 0xeaa6bd, css: '#eaa6bd',
    radio: (n) => `${n} market: the produce barge is waiting out on the water, and the stalls open soon. Any skipper free?` },
  glassworks: { id: 'glass', name: 'Fragile glass', icon: '🏺', open: 8, close: 18, col: 0x6fd3e0, css: '#6fd3e0',
    radio: (n) => `${n} furnaces here: a crate of fresh glass for the city. Gently does it, please.` },
  fishingTown: { id: 'nets', name: 'Dawn nets', icon: '🐟', open: 4, close: 11, col: 0x8fd18a, css: '#8fd18a',
    radio: (n) => `${n} harbour: the nets are out and full. Haul them in and the fishmonger will pay well.` },
};
const BOARD_R = 18; // m: pull up this close to a board
const rnd = (a, b) => a + Math.random() * (b - a);
const openAt = (T, hour) => hour >= T.open && hour < T.close;

export class TownJobs {
  constructor(scene, h) {
    this.scene = scene;
    this.h = h; // { ui, audio, jobs, radio, busy }
    this.board = null; // { kind, T, x, z, name, mesh }
    this.job = null;
    this.t = 0;
    this.panel = false;
    this.root = new THREE.Group();
    scene.add(this.root);
    this._said = new Set();
  }

  get markers() {
    const out = [];
    if (this.board) out.push({ x: this.board.x, z: this.board.z, kind: 'town-board', css: this.board.T.css, open: this.board.open, label: `${this.board.T.name} (${fmtClock(this.board.T.open)}–${fmtClock(this.board.T.close)})` });
    const j = this.job;
    if (j) for (const p of j.todo) if (!p.done) out.push({ x: p.x, z: p.z, kind: 'town-stop', css: j.T.css });
    if (j && j.back) out.push({ x: j.back.x, z: j.back.z, kind: 'town-stop', css: j.T.css });
    return out;
  }

  get goal() {
    const j = this.job;
    if (!j) return null;
    return j.todo.find((p) => !p.done) || j.back || null;
  }

  /** the nearest town within reach of (x, z), and its board on the water */
  _findBoard(player) {
    let best = null;
    for (const kind of Object.keys(TOWN_JOBS)) {
      const s = nearestRegion(kind, player.x, player.z);
      if (!s) continue;
      const d = Math.hypot(s.center[0] - player.x, s.center[1] - player.z);
      if (d < 1800 && (!best || d < best.d)) best = { kind, s, d };
    }
    return best;
  }

  _setBoard(b) {
    if (this.board) { this.root.remove(this.board.mesh); this.board.mesh.traverse((o) => { if (o.material) o.material.dispose(); if (o.geometry) o.geometry.dispose(); }); }
    this.board = null;
    if (!b) return;
    const T = TOWN_JOBS[b.kind];
    const g = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 4.2, 6), new THREE.MeshLambertMaterial({ color: 0x5a4030 }));
    post.position.y = 2.1;
    const sign = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.1, 0.12), new THREE.MeshLambertMaterial({ color: T.col }));
    sign.position.y = 3.6;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe0a0 }));
    lamp.position.y = 4.5;
    const raft = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.4, 2.6), new THREE.MeshLambertMaterial({ color: 0x7a5a3a }));
    g.add(post, sign, lamp, raft);
    g.position.set(b.s.x, TIDE.h, b.s.z);
    g.rotation.y = b.s.heading;
    this.root.add(g);
    this.board = { kind: b.kind, T, x: b.s.x, z: b.s.z, name: b.s.name, mesh: g, open: true };
  }

  update(dt, player, hour, flying) {
    this.t -= dt;
    if (this.t <= 0 && !this.job) {
      this.t = 3;
      const b = this._findBoard(player);
      if (!b) this._setBoard(null);
      else if (!this.board || this.board.kind !== b.kind || Math.hypot(this.board.x - b.s.x, this.board.z - b.s.z) > 5) {
        this._setBoard(b);
        // a call on the radio the first time you come by while it's open
        const key = `${b.kind}${Math.round(b.s.x)}`;
        if (openAt(TOWN_JOBS[b.kind], hour) && !this._said.has(key) && this.h.radio) { this._said.add(key); this.h.radio.say(TOWN_JOBS[b.kind].radio(b.s.name)); }
      }
    }
    const B = this.board;
    if (B) {
      B.open = openAt(B.T, hour);
      B.mesh.children[2].material.color.set(B.open ? 0xffe0a0 : 0x555046);
      if (!this.job && !flying && Math.hypot(B.x - player.x, B.z - player.z) < BOARD_R) {
        if (!(this._nagT > performance.now())) {
          this._nagT = performance.now() + 9000;
          if (!B.open) this.h.ui.toast(`${B.T.icon} ${B.T.name} at ${B.name}: open ${fmtClock(B.T.open)}–${fmtClock(B.T.close)}. Come back then`, 3200);
          else if (this.h.busy()) this.h.ui.toast(`${B.T.icon} Finish what you’re doing first`, 2200);
          else this._start(player);
        }
      }
    }
    if (this.job) this._step(dt, player);
  }

  _start(player) {
    const B = this.board, T = B.T, ui = this.h.ui;
    const j = { kind: T.id, T, todo: [], back: null, t: 0, town: B.name, board: { x: B.x, z: B.z } };
    if (T.id === 'market') {
      const p = this._water(B.x, B.z, 400, 900, 10);
      j.todo.push({ ...p, what: 'the produce barge', mesh: this._crates(p) });
      j.left = (Math.hypot(p.x - B.x, p.z - B.z) * 2.2) / 7 + 50;
      ui.toast(`🍑 Fetch the produce barge and bring it in to ${B.name} before the stalls open`, 3600);
    } else if (T.id === 'glass') {
      const p = this._cityQuay(player, 500, 1300) || this._water(B.x, B.z, 500, 1200, 6);
      j.todo.push({ ...p, what: 'the glass shop' });
      j.pieces = 4;
      j.heat = player.hitHeat || 0;
      j.left = (Math.hypot(p.x - B.x, p.z - B.z) * 1.9) / 7 + 45;
      ui.toast('🏺 Four pieces of fresh glass for a shop in the city. Every hard knock breaks one!', 3600);
    } else {
      for (let k = 0; k < 3; k++) { const p = this._water(B.x, B.z, 300, 700, 12); j.todo.push({ ...p, what: 'a net', mesh: this._buoy(p), haul: 0 }); }
      j.left = 240;
      ui.toast('🐟 Three nets to haul: pull up slowly beside each buoy, then bring the catch back here', 3600);
    }
    this.job = j;
    this.h.audio.radioBlip(true);
  }

  _step(dt, player) {
    const j = this.job, ui = this.h.ui;
    j.t += dt;
    j.left -= dt;
    if (j.left <= 0) return this._end(j.kind === 'market' ? '⌛ The stalls opened without the produce' : j.kind === 'glass' ? '⌛ Too late: the shop has closed' : '⌛ The catch has spoiled');
    const next = this.goal;
    const d = Math.hypot(next.x - player.x, next.z - player.z);
    let sub = '';
    if (j.kind === 'glass') {
      // a fresh knock (the hull's hit heat jumps): a piece breaks
      const heat = player.hitHeat || 0;
      if (heat > j.heat + 0.5) {
        j.pieces--;
        this.h.audio.bump && this.h.audio.bump(1);
        ui.toast(j.pieces > 0 ? `💥 Crash! A piece broke: ${j.pieces} left` : '💥 That was the last of the glass', 2200);
        if (j.pieces <= 0) return this._end(null);
      }
      j.heat = heat;
      sub = `${'🏺'.repeat(j.pieces)} · steady now`;
      if (d < 16 && Math.abs(player.forwardSpeed) < 3) {
        const pay = j.pieces * 45 + (j.pieces === 4 ? 40 : 0) + Math.round(Math.max(0, j.left) * 0.4);
        return this._done(`🏺 Delivered ${j.pieces} of 4${j.pieces === 4 ? ', not a scratch' : ''} · €${pay}`, pay);
      }
      if (d < 16) sub = 'Slow down to hand it over';
    } else if (j.kind === 'market') {
      const p = j.todo[0];
      if (!p.done) {
        sub = `Fetch ${p.what}`;
        if (d < 15) { p.done = true; this._drop(p); j.back = j.board; ui.toast(`🍑 Loaded! Back to ${j.town}`, 2200); }
      } else {
        sub = `Bring it in to ${j.town}`;
        if (d < BOARD_R) { const pay = 110 + Math.round(Math.max(0, j.left) * 0.5); return this._done(`🍑 Just in time for the market · €${pay}`, pay); }
      }
    } else {
      const p = j.todo.find((q) => !q.done);
      if (p) {
        const slow = Math.abs(player.forwardSpeed) < 3;
        if (d < 12 && slow) p.haul += dt; else p.haul = Math.max(0, p.haul - dt);
        sub = d < 12 ? (slow ? `Hauling… ${Math.round((p.haul / 1.6) * 100)}%` : 'Slow down to haul it') : `Nets: ${j.todo.filter((q) => q.done).length} of ${j.todo.length}`;
        if (p.haul > 1.6) {
          p.done = true; this._drop(p);
          const left = j.todo.filter((q) => !q.done).length;
          ui.toast(left ? `🐟 Net in! ${left} to go` : `🐟 All in! Sell the catch at ${j.town}`, 2000);
          if (!left) j.back = j.board;
        }
      } else {
        sub = `Sell the catch at ${j.town}`;
        if (d < BOARD_R) { const pay = 50 * j.todo.length + 60 + Math.round(Math.max(0, j.left) * 0.3); return this._done(`🐟 The fishmonger pays €${pay} for the catch`, pay); }
      }
    }
    if (!this.panel) { ui.jobShow(); this.panel = true; }
    ui.jobUpdate({ title: `${j.T.icon} ${j.T.name}`, at: [next.x, next.z], time: j.left, dist: d, bearing: Math.atan2(next.x - player.x, next.z - player.z) - player.heading, sub });
  }

  _done(msg, pay) {
    this.h.jobs.earn(pay);
    this.h.ui.toast(msg, 3600);
    this.h.audio.radioBlip(true);
    this._end(null);
  }

  /** stop the current job (with a message), e.g. on T */
  cancel(msg) { if (this.job) this._end(msg); }

  _end(msg) {
    if (msg) this.h.ui.toast(msg, 3000);
    if (this.job) for (const p of this.job.todo) this._drop(p);
    this.job = null;
    this.t = 2;
    this._nagT = performance.now() + 6000;
    if (this.panel) this.h.ui.jobHide();
    this.panel = false;
  }

  // ---- places and props ----

  _water(x, z, r0, r1, room) {
    for (let k = 0; k < 50; k++) {
      const a = Math.random() * Math.PI * 2, d = rnd(r0, r1);
      const px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d;
      if (sdfWorld(px, pz) > room) return { x: px, z: pz };
    }
    return { x: x + r0, z };
  }

  /** a quay in the city (a taxi stand's spot on the water) this far from you */
  _cityQuay(player, r0, r1) {
    const [gx, gz] = toGrid(player.x, player.z);
    const ci = Math.floor(gx / S), cj = Math.floor(gz / S), opts = [];
    const R = Math.ceil(r1 / 72) + 1;
    for (let a = -R; a <= R; a += 2)
      for (let b = -R; b <= R; b += 2)
        for (const st of taxiStands(ci + a, cj + b)) {
          const d = Math.hypot(st.water[0] - player.x, st.water[1] - player.z);
          if (d > r0 && d < r1) opts.push({ x: st.water[0], z: st.water[1], name: st.name });
        }
    return opts.length ? opts[Math.floor(Math.random() * opts.length)] : null;
  }

  _crates(p) {
    const g = new THREE.Group();
    const barge = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.7, 8), new THREE.MeshLambertMaterial({ color: 0x6b4a2e }));
    g.add(barge);
    const cols = [0xd8282e, 0xf0a030, 0x7cb342, 0xf4d03f];
    for (let i = 0; i < 6; i++) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(1, 0.7, 1), new THREE.MeshLambertMaterial({ color: cols[i % 4] }));
      c.position.set((i % 2) - 0.5, 0.7, Math.floor(i / 2) * 1.6 - 1.6);
      g.add(c);
    }
    g.position.set(p.x, TIDE.h + 0.2, p.z);
    this.root.add(g);
    return g;
  }

  _buoy(p) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.6, 10, 8), new THREE.MeshLambertMaterial({ color: 0xff7a1a }));
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.6, 0.05), new THREE.MeshLambertMaterial({ color: 0x333333 }));
    flag.position.y = 1;
    const pennant = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.4), new THREE.MeshBasicMaterial({ color: 0xffdd33, side: THREE.DoubleSide }));
    pennant.position.set(0.3, 1.6, 0);
    g.add(b, flag, pennant);
    g.position.set(p.x, TIDE.h, p.z);
    this.root.add(g);
    return g;
  }

  _drop(p) {
    if (!p.mesh) return;
    this.root.remove(p.mesh);
    p.mesh.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    p.mesh = null;
  }
}
