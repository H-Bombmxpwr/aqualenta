// Town jobs: each of the three kinds of town has work of its own, at its own hours, offered from a job board
// on the water at the town (a lantern post, on the map as the town's coloured marker):
//  - the painted village's morning market (6:00-12:00): fetch the produce barge from out on the water and
//    bring it in to the market quay before the stalls open;
//  - the glassworks' fragile glass (8:00-18:00): four pieces to a quay in the city; every hard knock breaks one;
//  - the fishing town's dawn nets (4:00-11:00): haul three net buoys out in the lagoon, then sell the catch
//    back at the quay.
// Outside its hours a board says when it opens. Pulling up to a board (in a boat) offers its job: take it (Y) or leave it (X).
import * as THREE from 'three';
import { S, toGrid, sdfWorld } from '../world/layout.js';
import { nearestRegion } from '../world/finder.js';
import { taxiStands } from './places.js';
import { TIDE } from '../environment/tide.js';
import { fmtClock } from '../environment/timeOfDay.js';

export const TOWN_JOBS = {
  paintedVillage: { id: 'market', name: 'Morning market', icon: '🍑', open: 6, close: 12, col: 0xeaa6bd, css: '#eaa6bd',
    desc: 'Fetch the produce barge from out on the water and bring it in before the stalls open.',
    radio: (n) => `${n} market: the produce barge is waiting out on the water, and the stalls open soon. Any skipper free?` },
  glassworks: { id: 'glass', name: 'Fragile glass', icon: '🏺', open: 8, close: 18, col: 0x6fd3e0, css: '#6fd3e0',
    desc: 'Carry four pieces of fresh glass to a shop in the city. Every hard knock breaks one.',
    radio: (n) => `${n} furnaces here: a crate of fresh glass for the city. Gently does it, please.` },
  fishingTown: { id: 'nets', name: 'Dawn nets', icon: '🐟', open: 4, close: 11, col: 0x8fd18a, css: '#8fd18a',
    desc: 'Haul three net buoys out in the lagoon, then sell the catch back at the quay.',
    radio: (n) => `${n} harbour: the nets are out and full. Haul them in and the fishmonger will pay well.` },
};
const BOARD_R = 18; // m: pull up this close to a board
const rnd = (a, b) => a + Math.random() * (b - a);
const openAt = (T, hour) => hour >= T.open && hour < T.close;

// the quay's top under (x, z): the lowest thing the ray down meets above the water (not an awning, a
// balcony or a roof over it); null if the block isn't built yet
const ray = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0), FROM = new THREE.Vector3();
function quayHeight(world, x, z) {
  FROM.set(x, 80, z);
  ray.set(FROM, DOWN);
  ray.far = 100;
  const near = [];
  for (const c of world.cells.values()) for (const m of c.meshes) if (m.isMesh) near.push(m);
  const hits = ray.intersectObjects(near, false).filter((h) => h.point.y > TIDE.h + 0.1 && h.point.y < TIDE.h + 3);
  return hits.length ? hits[hits.length - 1].point.y : null;
}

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
    this.h.ui.unask('town');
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
      const d = Math.hypot(B.x - player.x, B.z - player.z);
      if (B.declined && d > BOARD_R * 3) B.declined = false; // (went away and came back: ask again)
      const canAsk = !this.job && !flying && d < BOARD_R && B.open && !B.declined && !this.h.busy();
      if (canAsk) {
        // pulling up to the board offers the job; it starts only if you say so
        this._player = player;
        this.h.ui.ask('town', 'town' + B.kind + Math.round(B.x), {
          icon: B.T.icon, title: B.T.name, desc: B.T.desc,
          did: `You pulled up to the job board at ${B.name}.`,
          accept: () => { if (this.board === B && !this.job) this._start(this._player); },
          decline: () => { B.declined = true; },
        });
      } else this.h.ui.unask('town');
      if (!this.job && !flying && d < BOARD_R && !canAsk && !B.declined) {
        if (!(this._nagT > performance.now())) {
          this._nagT = performance.now() + 9000;
          if (!B.open) this.h.ui.toast(`${B.T.icon} ${B.T.name} at ${B.name}: open ${fmtClock(B.T.open)}–${fmtClock(B.T.close)}. Come back then`, 3200);
          else if (this.h.busy()) this.h.ui.toast(`${B.T.icon} Finish what you’re doing first`, 2200);
        }
      }
    }
    this._flying = !!flying;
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
      j.todo.push({ ...p, what: 'the glass shop', mesh: this._shop(p) });
      j.pieces = 4;
      j.heat = player.hitHeat || 0;
      j.left = (Math.hypot(p.x - B.x, p.z - B.z) * 1.9) / 7 + 45;
      ui.toast(`🏺 Four pieces of fresh glass for the shop${p.name ? ` at ${p.name}` : ''} (a teal awning, a lantern and a teal post in the water). Every hard knock breaks one!`, 4200);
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
    // nothing is handed over, loaded or hauled from the air: down on the water (or ground) first
    const up = this._flying || (player.lift || 0) > 1;
    const near = (r) => !up && d < r;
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
      // the shop stands on its quay: set at the quay's real height once its block is built (close by)
      const shop = j.todo[0].mesh;
      if (shop && !shop.userData.grounded && d < 350 && this.h.world) {
        const [qx, qz] = shop.userData.quay, h = quayHeight(this.h.world, qx, qz);
        if (h != null) { shop.userData.shop.position.y = h; shop.userData.grounded = true; }
      }
      if (near(16) && Math.abs(player.forwardSpeed) < 3) {
        const pay = j.pieces * 45 + (j.pieces === 4 ? 40 : 0) + Math.round(Math.max(0, j.left) * 0.4);
        return this._done(`🏺 Delivered ${j.pieces} of 4${j.pieces === 4 ? ', not a scratch' : ''} · €${pay}`, pay);
      }
      if (d < 16) sub = up ? 'Land first to hand it over' : 'Slow down to hand it over';
    } else if (j.kind === 'market') {
      const p = j.todo[0];
      if (!p.done) {
        sub = `Fetch ${p.what}`;
        if (near(15)) { p.done = true; this._drop(p); j.back = j.board; ui.toast(`🍑 Loaded! Back to ${j.town}`, 2200); }
      } else {
        sub = `Bring it in to ${j.town}`;
        if (near(BOARD_R)) { const pay = 110 + Math.round(Math.max(0, j.left) * 0.5); return this._done(`🍑 Just in time for the market · €${pay}`, pay); }
      }
    } else {
      const p = j.todo.find((q) => !q.done);
      if (p) {
        const slow = Math.abs(player.forwardSpeed) < 3;
        if (near(12) && slow) p.haul += dt; else p.haul = Math.max(0, p.haul - dt);
        sub = d < 12 ? (slow ? `Hauling… ${Math.round((p.haul / 1.6) * 100)}%` : 'Slow down to haul it') : `Nets: ${j.todo.filter((q) => q.done).length} of ${j.todo.length}`;
        if (p.haul > 1.6) {
          p.done = true; this._drop(p);
          const left = j.todo.filter((q) => !q.done).length;
          ui.toast(left ? `🐟 Net in! ${left} to go` : `🐟 All in! Sell the catch at ${j.town}`, 2000);
          if (!left) j.back = j.board;
        }
      } else {
        sub = `Sell the catch at ${j.town}`;
        if (near(BOARD_R)) { const pay = 50 * j.todo.length + 60 + Math.round(Math.max(0, j.left) * 0.3); return this._done(`🐟 The fishmonger pays €${pay} for the catch`, pay); }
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
          if (d > r0 && d < r1) opts.push({ x: st.water[0], z: st.water[1], name: st.name, quay: st.quay });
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

  /** the glass shop on its quay: a kiosk under a striped teal awning, shelves of coloured glass, the
   *  shopkeeper waiting, a lantern and a sign, and a teal-banded mooring post in the water to pull up to */
  _shop(p) {
    const g = new THREE.Group();
    const M = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
    const box = (w, h, d, c, x, y, z, o) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(c, o)); m.position.set(x, y, z); g.add(m); return m; };
    // the post in the water (at p), and the shop on the quay behind it
    const post = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 4.2, 8), M(0xf4efe6)); pole.position.y = 1.2;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.5, 8), M(0x2fb5b5)); band.position.y = 2.4;
    const band2 = band.clone(); band2.position.y = 1.5;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), M(0x2fb5b5)); cap.position.y = 3.35;
    post.add(pole, band, band2, cap);
    post.position.set(p.x, TIDE.h - 0.8, p.z);
    this.root.add(post);
    const q = p.quay || [p.x, p.z];
    const back = Math.atan2(q[0] - p.x, q[1] - p.z); // from the water toward the quay
    g.position.set(q[0] + Math.sin(back) * 1.2, TIDE.h + 0.6, q[1] + Math.cos(back) * 1.2); // (quays stand ~0.6 m up)
    g.rotation.y = back + Math.PI; // the shop front faces the water (+z)
    // the kiosk
    box(3.2, 2.2, 1.6, 0x6b4a32, 0, 1.1, -0.4);
    box(3.3, 0.9, 0.5, 0x8a6a44, 0, 0.45, 0.6); // the counter
    // coloured glass on the counter and the shelf: vases and balls, a little see-through
    const glassCols = [0x2fb5b5, 0xe8445a, 0x3b7fd1, 0xf2c230, 0x3fa86a, 0x9b5bc0];
    for (let i = 0; i < 6; i++) {
      const v = new THREE.Mesh(i % 2 ? new THREE.SphereGeometry(0.16, 10, 8) : new THREE.CylinderGeometry(0.09, 0.14, 0.42, 10), M(glassCols[i], { transparent: true, opacity: 0.75, emissive: glassCols[i], emissiveIntensity: 0.25 }));
      v.position.set(-1.25 + i * 0.5, 1.05, 0.6);
      g.add(v);
      const v2 = v.clone(); v2.position.set(-1.25 + i * 0.5, 1.75, 0.28); g.add(v2);
    }
    // the striped awning
    for (let i = 0; i < 7; i++) {
      const a = box(0.48, 0.06, 1.5, i % 2 ? 0xf4efe6 : 0x2fb5b5, -1.44 + i * 0.48, 2.45, 0.75);
      a.rotation.x = 0.28;
    }
    // the sign: a hanging board with a little vase painted on it
    box(1.6, 0.55, 0.08, 0x1f3a40, 0, 2.95, 0.15);
    box(0.18, 0.36, 0.09, 0x6fd3e0, 0, 2.95, 0.17, { emissive: 0x6fd3e0, emissiveIntensity: 0.5 });
    // the shopkeeper, apron on, waiting by the counter
    const legs = box(0.4, 0.8, 0.25, 0x2b2b33, 1.95, 0.4, 0.7);
    const body = box(0.5, 0.7, 0.32, 0xf4efe6, 1.95, 1.15, 0.7);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), M(0xe2b48c)); head.position.set(1.95, 1.67, 0.7); g.add(head);
    void legs; void body;
    // a tall sign on a post at the quay's edge, seen from down the canal: a teal board with a glowing vase
    box(0.14, 4.6, 0.14, 0x2a2a2a, 2.9, 2.3, 1.6);
    box(1.2, 0.08, 0.08, 0x2a2a2a, 2.35, 4.5, 1.6);
    box(1.1, 1.1, 0.1, 0x2fb5b5, 2.3, 3.85, 1.6);
    box(0.3, 0.6, 0.12, 0xf4efe6, 2.3, 3.85, 1.6, { emissive: 0xbff6f6, emissiveIntensity: 0.6 });
    // the lantern on a bracket
    box(0.08, 1.1, 0.08, 0x2a2a2a, -1.8, 2.8, 0.9);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe0a0 })); lamp.position.set(-1.8, 2.2, 0.9); g.add(lamp);
    g.scale.setScalar(1.3); // (a little larger than life, to read from a boat)
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.root.add(g);
    const both = new THREE.Group(); // (one thing to drop)
    this.root.remove(g); this.root.remove(post);
    both.add(g, post);
    both.userData.shop = g;
    both.userData.quay = [g.position.x, g.position.z];
    this.root.add(both);
    return both;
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
