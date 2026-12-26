// The fishing town: its trawler, one of the painted-sail boats, with a net over the stern. Gulls wheel over the shoals in
// the lagoon off the town: shoot the net (E), drag it slowly through under the birds and it fills. The fuller it is the
// more it holds you back, and past what the warps will bear it tears and the lot is gone: haul it (E again) before that.
// Sell the catch on the scales at the fish market's pontoon, where you came aboard.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { hash } from '../core/rng.js';
import { CELL } from '../world/regions/kit.js';
import { toWorld, sdfWorld, openWater, clamp, wrap, free, flock, wheel, seaY } from './game.js';
import { Loan } from './vehicles.js';

const BREAK = 900, HEAVY = 620; // kg: what the net bears, and when it starts to groan
const HOLD = 2400; // kg the boat carries
const TOW = 19; // m of warp behind the stern
const REACH = 15; // m: how near a shoal's middle the net's mouth has to pass
const PRICE = 0.28; // € a kilo
const SHOALS = 4;

export class Trawler extends Loan {
  static id = 'trawler';
  static kind = 'fishingTown';
  static vehicle = 'trawler';
  static verb = 'Take the trawler out for a drag';

  static place(reg) {
    const end = reg.h(7) < 0.5 ? -1 : 1, line = reg.l0 * CELL, c = reg.axis === 0 ? reg.cz : reg.cx;
    const at = (a, off) => { const u = c + end * a; return toWorld(...(reg.axis === 0 ? [line + off, u] : [u, line + off])); };
    const q = openWater(...at(reg.town + 34, -8), 15), [ox, oz] = at(reg.town + 160, -8), [sx, sz] = at(reg.town + 58, -14), h = Math.atan2(ox - q.x, oz - q.z);
    // the shoals' grounds: off this end of the town, well clear of land
    const grounds = [];
    for (let k = 0; k < 60 && grounds.length < 9; k++) {
      const a = h + (hash(reg.I * 31 + k, reg.J, 9731) - 0.5) * 2.6, d = 95 + hash(reg.I * 31 + k, reg.J, 9732) * 190;
      const x = q.x + Math.sin(a) * d, z = q.z + Math.cos(a) * d;
      if (sdfWorld(x, z) > 24 && grounds.every((G) => Math.hypot(G.x - x, G.z - z) > 62)) grounds.push({ x, z });
    }
    return { x: q.x, z: q.z, h, start: { x: sx, z: sz, h: Math.atan2(ox - sx, oz - sz) }, grounds };
  }

  static scenery(g, place) {
    const root = new THREE.Group();
    const m = market(g), gulls = flock(SHOALS * 5, 0xf6f4ee);
    m.position.set(place.x + Math.cos(place.h) * 11, 0, place.z - Math.sin(place.h) * 11);
    m.rotation.y = place.h - Math.PI / 2;
    root.add(m, gulls);
    const S = { root, shoals: [], next: 0, t: 0,
      /** another shoal, on the next ground */
      stir() {
        const G = place.grounds;
        if (!G.length) return;
        for (let k = 0; k < G.length; k++) {
          const at = G[S.next++ % G.length];
          if (S.shoals.some((s) => s.at === at)) continue;
          const kg = 520 + Math.round(hash(S.next, G.length, 9733) * 520), glint = shoalMesh();
          glint.position.set(at.x, 0, at.z);
          root.add(glint);
          S.shoals.push({ at, kg, x: at.x, z: at.z, glint, a: S.next * 2 });
          return;
        }
      },
      update(dt) {
        S.t += dt;
        root.position.y = seaY();
        for (const s of S.shoals) { // (it wanders about its ground)
          s.a += dt * 0.12;
          s.x = s.at.x + Math.cos(s.a) * 11; s.z = s.at.z + Math.sin(s.a * 1.3) * 11;
          s.glint.position.set(s.x, 0.05, s.z); s.glint.rotation.y += dt * 0.35;
          s.glint.scale.setScalar(clamp(0.45 + s.kg / 800, 0.4, 1.4));
        }
        wheel(gulls, S.shoals.map((s) => ({ x: s.x, z: s.z, y: 5, r: 4.5, up: 1.7 })), S.t, 0.85, 0.7);
      },
      dispose() { free(root, g); },
    };
    for (let k = 0; k < SHOALS; k++) S.stir();
    g.scene.add(root);
    return S;
  }

  /** the net as it's towed: its corks in a curve on the water, the bag of it dark beneath */
  static prop(g) {
    const b = new MeshBuilder(false), root = new THREE.Group();
    for (let k = 0; k < 11; k++) { const q = (k / 10) * 2 - 1, x = q * 6.2, z = -7 * (1 - q * q) ** 0.8; b.dome(x, z, -0.05, 0.26, col(k % 2 ? '#f0602a' : '#f2e9d2'), 7, 2); }
    for (const s of [-1, 1]) { b.cyl(s * 6.2, 0.4, -0.2, 0.9, 0.09, 0.09, 6, col('#6a4c30')); b.box(s * 6.2 - 0.1, -0.5, -0.4, s * 6.2 + 0.1, 0.15, 1.1, col('#4a3a2a')); }
    const bag = new THREE.Mesh(new THREE.ConeGeometry(5.6, 13, 14, 5, true).rotateX(-Math.PI / 2).scale(1, 0.28, 1).translate(0, -1.7, -5), new THREE.MeshBasicMaterial({ color: 0x4d5b3c, wireframe: true, transparent: true, opacity: 0.55, depthWrite: false }));
    root.add(new THREE.Mesh(b.build(), g.boatMat), bag);
    return root;
  }
  static heard(g, n, at) { if (n === 1) g.audio.splash(0, at); else if (n === 2) g.audio.bump(0.7, at); }

  constructor(g, place, scenery) {
    super(g, place);
    this.S = scenery;
    this.net = 'in'; // 'out' (towed), 'up' (being hauled)
    this.kg = 0; this.fish = 0; this.sold = 0; // in the net; aboard; € so far
    this.groan = 0;
  }

  start() {
    super.start();
    const g = this.g, p = g.player;
    this.prop = Trawler.prop(g); this.prop.visible = false;
    this.warps = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)), new THREE.LineBasicMaterial({ color: 0x4a3b28 }));
    this.warps.frustumCulled = false; this.warps.visible = false;
    g.scene.add(this.prop, this.warps);
    this.heap = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1, 9).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0xb9c6cc, flatShading: true }));
    this.heap.position.set(0, 0.85, 1.9); this.heap.visible = false;
    p.tilt.add(this.heap);
    this.say('The gulls know where the fish are. Over a shoal, E shoots the net; drag it slowly, and E again hauls it before it’s too heavy');
  }

  get atMarket() { const p = this.g.player; return Math.hypot(p.x - this.place.x, p.z - this.place.z) < 13; }

  press() {
    const p = this.g.player;
    if (this.net === 'out') { this.net = 'up'; this.sound(2); return; }
    if (this.net === 'up') return;
    if (this.fish && this.atMarket) return p.speed > 1.8 ? this.say('Stop by the scales to sell', 1500) : this._sell();
    if (this.fish >= HOLD) return this.say('The hold’s full: sell it at the market first', 2000);
    this.net = 'out'; this.kg = 0; this.far = 3;
    const [x, z] = this._astern(this.far);
    this.nx = x; this.nz = z; this.nh = p.heading;
    this.sound(1);
  }

  _astern(d) { const p = this.g.player; return [p.x - Math.sin(p.heading) * (5 + d), p.z - Math.cos(p.heading) * (5 + d)]; }

  update(dt) {
    const g = this.g, p = g.player, towed = this.net !== 'in';
    this.prop.visible = this.warps.visible = towed;
    this.heap.visible = this.fish > 0;
    this.heap.scale.setScalar(0.35 + 0.65 * Math.min(1, this.fish / HOLD));
    if (!towed) return;
    this.far = this.net === 'out' ? Math.min(TOW, this.far + 5 * dt) : this.far - (6.5 - 3 * Math.min(1, this.kg / BREAK)) * dt;
    // it follows its warps, as anything towed does
    const [sx, sz] = this._astern(0), dx = this.nx - sx, dz = this.nz - sz, d = Math.hypot(dx, dz) || 1, far = Math.max(1, this.far);
    if (d > far) { this.nx = sx + (dx / d) * far; this.nz = sz + (dz / d) * far; }
    this.nh += wrap(Math.atan2(sx - this.nx, sz - this.nz) - this.nh) * Math.min(1, dt * 3);
    this.prop.position.set(this.nx, seaY(), this.nz); this.prop.rotation.y = this.nh;
    this._warp(sx, sz);
    const v = p.speed;
    if (this.net === 'out') {
      this._fill(dt, v);
      const load = this.kg / BREAK;
      const drag = Math.max(0, 1 - dt * (0.06 + 0.4 * load)); p.vx *= drag; p.vz *= drag;
      if (this.kg > HEAVY && (this.groan -= dt) < 0) { this.groan = 1.3; this.sound(2); g.rig.addShake(0.08); }
      if (this.kg > BREAK) this._tear();
    } else if (this.far <= 0.5) this._aboard();
  }

  _fill(dt, v) {
    for (const s of this.S.shoals) {
      const d = Math.hypot(s.x - this.nx, s.z - this.nz);
      if (d > REACH || v < 0.6) continue;
      const kg = Math.min(s.kg, dt * 95 * (1 - (d / REACH) ** 2) * clamp(v / 3.5, 0.25, 1.2));
      s.kg -= kg; this.kg += kg;
      if (s.kg < 25) { free(s.glint, this.g); this.S.shoals.splice(this.S.shoals.indexOf(s), 1); this.S.stir(); break; }
    }
  }

  _warp(sx, sz) {
    const p = this.g.player, A = this.warps.geometry.attributes.position, y = seaY(), c = Math.cos(this.nh), s = Math.sin(this.nh), hc = Math.cos(p.heading), hs = Math.sin(p.heading);
    [-1, 1].forEach((k, i) => { A.setXYZ(i * 2, sx + hc * k, y + 3.2, sz - hs * k); A.setXYZ(i * 2 + 1, this.nx + c * 6.2 * k, y + 0.7, this.nz - s * 6.2 * k); });
    A.needsUpdate = true;
  }

  _tear() {
    this.net = 'in';
    this.g.audio.fail(); this.g.audio.bump(2); this.g.rig.addShake(0.3);
    this.g.spray.burst(this.nx, this.nz, 0, 0, 2.5);
    this.say(`Too heavy! The net’s torn and ${Math.round(this.kg)} kg of fish swam off. The mate’s rigging the spare`, 3800);
    this.kg = 0;
  }

  _aboard() {
    this.net = 'in';
    const kg = Math.round(Math.min(this.kg, HOLD - this.fish));
    this.kg = 0;
    this.fish += kg;
    this.sound(1);
    if (kg < 5) return this.say('An empty net, and one old boot. Try under the gulls', 2600);
    this.g.audio.chime(3);
    this.say(`${kg} kg aboard${kg > 600 ? ', a fine haul' : ''}. ${this.fish} kg in all: sell it at the fish market, or go round again`, 3600);
  }

  _sell() {
    const kg = this.fish, eur = Math.round(kg * PRICE), [better, top] = this.best(kg);
    this.fish = 0; this.sold += eur;
    this.trophy();
    this.g.audio.fanfare(true);
    this.say(`${kg} kg on the scales:${this.pay(eur)}${better ? '. Your best catch' : ` (your best: ${top} kg)`}`, 4000);
  }

  get panel() {
    const p = this.g.player, home = this.fish > 0 && (this.net === 'in') && (this.fish > 900 || this.fish >= HOLD);
    const list = this.S.shoals.map((s) => ({ s, d: Math.hypot(s.x - p.x, s.z - p.z) })).sort((a, b) => a.d - b.d), to = home || !list.length ? this.place : list[0].s;
    const dx = to.x - p.x, dz = to.z - p.z;
    return {
      title: 'The trawler', big: `${Math.round(this.net === 'in' ? this.fish : this.kg)} kg`,
      dist: Math.hypot(dx, dz), bearing: Math.atan2(dx, dz) - p.heading,
      sub: this.net === 'up' ? 'hauling the net' : this.net === 'out' ? (this.kg > HEAVY ? 'in the net: too heavy soon' : `in the net, of ${BREAK} it’ll bear`) : `aboard · ${home ? 'to the fish market' : 'to the nearest shoal'}`,
    };
  }
  get hint() {
    if (this.net === 'out') return this.kg > HEAVY ? '<kbd>E</kbd> Haul it now, before it tears' : '<kbd>E</kbd> haul the net';
    if (this.net === 'up') return 'Hauling the net';
    if (this.fish && this.atMarket) return `<kbd>E</kbd> Sell ${this.fish} kg of fish`;
    return '<kbd>E</kbd> shoot the net  <kbd>T</kbd> back to your boat';
  }
  get pose() { return this.net === 'in' ? null : [this.nx, 0, this.nz, this.nh, 0, 0]; }

  over(why) {
    if (this.fish && why !== 'teleport') this._sell(); // (the mate sells what's aboard)
    free(this.prop, this.g); free(this.warps, this.g); free(this.heap, this.g);
    super.over(why);
  }
}

/** a shoal just under the water: a dark patch, and silver backs breaking the surface */
function shoalMesh() {
  const root = new THREE.Group(), pos = [];
  root.add(new THREE.Mesh(new THREE.CircleGeometry(9, 22).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0d3040, transparent: true, opacity: 0.34, depthWrite: false })));
  for (let k = 0; k < 46; k++) {
    const a = k * 2.4, r = 8 * Math.sqrt((k + 0.5) / 46), x = Math.cos(a) * r, z = Math.sin(a) * r, t = a + 1.5, l = 0.55;
    pos.push(x - Math.cos(t) * l, 0.02, z - Math.sin(t) * l, x + Math.cos(t) * l, 0.02, z + Math.sin(t) * l, x, 0.24, z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  root.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xdfeaf0, side: THREE.DoubleSide })));
  return root;
}

/** the fish market's pontoon: an awning, the big scales, boxes of fish on ice; its open side toward the ring */
function market(g) {
  const b = new MeshBuilder(false), T = col('#8a6a48'), W = col('#f1ede4'), B = col('#2f6fa8'), IR = col('#3a3a38'), ICE = col('#cfdde2'), FI = col('#a9b8c0');
  for (let k = 0; k < 11; k++) b.box(-5.5 + k, 0.3, -2.6, -4.55 + k, 0.55, 2.6, k % 2 ? T : shade(T, 1.12), { bottom: true });
  for (const x of [-4.4, 0, 4.4]) for (const z of [-1.8, 1.8]) b.cyl(x, z, -0.6, 0.3, 0.5, 0.5, 8, col('#5a4a38'));
  for (const x of [-4.6, 1.6]) for (const z of [-2, 1.6]) b.rod([x, 0.5, z], [x, 3.4, z], 0.06, W);
  for (let k = 0; k < 7; k++) b.quad([-4.9 + k, 3.1, 2.3], [-3.9 + k, 3.1, 2.3], [-3.9 + k, 3.75, -2.4], [-4.9 + k, 3.75, -2.4], k % 2 ? W : B, [0, 1, 0.1]);
  for (let k = 0; k < 7; k++) b.quad([-4.9 + k, 3.08, 2.3], [-3.9 + k, 3.08, 2.3], [-3.9 + k, 3.73, -2.4], [-4.9 + k, 3.73, -2.4], shade(k % 2 ? W : B, 0.7), [0, -1, 0]);
  b.box(-4.4, 0.55, -1.2, 1.2, 1.35, 0.3, T, { top: ICE });
  for (let k = 0; k < 15; k++) b.rod([-4.1 + (k % 8) * 0.68, 1.42, -0.9 + Math.floor(k / 8) * 0.7], [-3.7 + (k % 8) * 0.68, 1.42, -0.72 + Math.floor(k / 8) * 0.7], 0.08, FI);
  // the scales: a post with a dial, and a pan on chains
  b.rod([3.6, 0.5, 0], [3.6, 3.6, 0], 0.09, IR); b.rod([3.6, 3.5, 0], [4.7, 3.5, 0], 0.06, IR);
  b.box(4.3, 2.5, -0.35, 5.1, 3.3, -0.2, W, { bottom: true }); b.box(4.3, 2.5, 0.2, 5.1, 3.3, 0.35, W, { bottom: true });
  for (const [x, z] of [[4.2, 0.5], [5.2, 0.5], [4.2, -0.5], [5.2, -0.5]]) b.rod([4.7, 2.5, 0], [x, 1.3, z], 0.015, IR);
  b.box(4.1, 1.2, -0.6, 5.3, 1.3, 0.6, IR, { bottom: true });
  for (const [k, c] of ['#2f6fb5', '#e0762a', '#f2f2ee'].entries()) b.box(2.2, 0.55 + k * 0.36, 0.8, 3.1, 0.89 + k * 0.36, 1.5, col(c));
  const m = new THREE.Mesh(b.build(), g.boatMat);
  m.castShadow = true;
  return m;
}
