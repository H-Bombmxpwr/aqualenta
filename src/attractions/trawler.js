// The fishing town: its trawler, one of the painted-sail boats, with a net over the stern (trawlNet.js). Gulls wheel over the
// shoals in the lagoon off the town: let the net out (E), drag it slowly through under the birds and it fills. The fuller it
// is the more it holds you back, and past what the warps will bear it tears and the lot is gone: haul it (E again) before
// that. Sell whenever you like (J): the scales at the fish market's pontoon, where you came aboard, pay the full price; a
// dealer's launch anywhere else, three quarters of it.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { hash } from '../core/rng.js';
import { CELL } from '../world/regions/kit.js';
import { toWorld, sdfWorld, openWater, clamp, wrap, free, flock, wheel, seaY, deck } from './game.js';
import { Loan } from './vehicles.js';
import { TrawlNet, TOW, TAIL } from './trawlNet.js';

const BREAK = 900, HEAVY = 620; // kg: what the net bears, and when it starts to groan
const HOLD = 2400; // kg the boat carries
const PAY = 9; // m a second the net goes out over the stern, and comes in
const REACH = 15; // m: how near a shoal's middle the net's mouth has to pass
const PRICE = 0.28, AFLOAT = 0.75; // € a kilo on the scales, and how much of that you get anywhere else
const SHOALS = 4;

export class Trawler extends Loan {
  static id = 'trawler';
  static kind = 'fishingTown';
  static vehicle = 'trawler';
  static verb = 'Take the trawler out fishing';
  static how = { goal: 'The gulls show where the fish are. Let the net out by them and drive slowly through: it hangs well behind you. The fuller it is, the harder it pulls, and at 900 kg it tears.', keys: [
    ['E', 'let the net out; haul it in'],
    ['J', 'sell the catch, at any time (full price at the market, three quarters elsewhere)'],
    ['W S A D', 'drive'],
  ] };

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

  static solids(P) { return deck(P.x + Math.cos(P.h) * 11, P.z - Math.sin(P.h) * 11, P.h - Math.PI / 2, 11, 5.2); }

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

  /** the net as it's towed */
  static prop(g) { return new TrawlNet(g).root; }
  /** another player's: how it's swung and how full it is come in place of its pitch and roll (pose), its warps to where a
   *  stern would be */
  static posed(q) {
    const swing = q.rotation.x * 10, full = q.rotation.z, now = performance.now(), N = q.userData.net;
    q.rotation.set(0, q.rotation.y, 0);
    N.set(Math.min(0.1, (now - (N.at || now)) / 1000), [[-1, 3.1, TOW], [1, 3.1, TOW]], 1, swing, full);
    N.at = now;
  }
  static heard(g, n, at) { if (n === 1) g.audio.splash(0, at); else if (n === 2) g.audio.bump(0.7, at); }

  constructor(g, place, scenery) {
    super(g, place);
    this.S = scenery;
    this.net = 'in'; // 'out' (towed), 'up' (being hauled)
    this.kg = 0; this.fish = 0; this.sold = 0; // in the net; aboard; € so far
    this.groan = 0;
    this.paid = this.far = this.swing = 0; // m of net in the water, of warp behind it; m its tail lies to one side
  }

  start() {
    super.start();
    const g = this.g, p = g.player;
    this.prop = Trawler.prop(g); this.prop.visible = false;
    g.scene.add(this.prop);
    this.block = new THREE.Vector3();
    this.heap = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1, 9).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0xb9c6cc, flatShading: true }));
    this.heap.position.set(0, 0.62, 1.9); this.heap.visible = false;
    p.tilt.add(this.heap);
    this.say('Follow the arrow to the gulls: the fish are under them. Let the net out there, and drive slowly on through', 5200);
  }

  get atMarket() { const p = this.g.player; return Math.hypot(p.x - this.place.x, p.z - this.place.z) < 13; }

  press() {
    if (this.net === 'out') { this.net = 'up'; this.sound(2); return; }
    if (this.net === 'up') return;
    if (this.fish >= HOLD) return this.say('The hold’s full: sell the catch first (J)', 2000);
    this.net = 'out'; this.kg = 0; this.far = 1; this.paid = 0;
    const [x, z] = this._astern(this.far), p = this.g.player;
    this.nx = x; this.nz = z; this.nh = p.heading;
    [this.tx, this.tz] = this._astern(this.far + 1);
    this.sound(1);
  }

  /** J: sell what's in the hold, wherever you are */
  alt() {
    if (!this.fish) return this.say('Nothing in the hold to sell yet', 1500);
    this._sell();
  }
  /** what the hold would fetch here, € */
  get worth() { return Math.round(this.fish * PRICE * (this.atMarket ? 1 : AFLOAT)); }

  _astern(d) { const p = this.g.player; return [p.x - Math.sin(p.heading) * (5 + d), p.z - Math.cos(p.heading) * (5 + d)]; }

  update(dt) {
    const g = this.g, p = g.player, towed = this.net !== 'in';
    this.prop.visible = towed;
    this.heap.visible = this.fish > 0;
    this.heap.scale.setScalar(0.35 + 0.65 * Math.min(1, this.fish / HOLD));
    p.camExtra = (p.camExtra || 0) + ((towed ? 9 : 0) - (p.camExtra || 0)) * Math.min(1, dt * 1.5); // (back a little, to see the net)
    if (!towed) return;
    // over the stern it goes, the bag of it first and then the warps; hauled, the warps first
    if (this.net === 'out') { if (this.paid < TAIL) this.paid = Math.min(TAIL, this.paid + PAY * dt); else this.far = Math.min(TOW, this.far + PAY * 0.7 * dt); }
    else { const d = (PAY - 4 * Math.min(1, this.kg / BREAK)) * dt; if (this.far > 1) this.far -= d; else this.paid -= d * 1.4; }
    // it follows its warps, as anything towed does, and the tail of it follows the doors
    const [sx, sz] = this._astern(0), dx = this.nx - sx, dz = this.nz - sz, d = Math.hypot(dx, dz) || 1, far = Math.max(1, this.far);
    if (d > far) { this.nx = sx + (dx / d) * far; this.nz = sz + (dz / d) * far; }
    const long = Math.max(1, this.paid), ex = this.tx - this.nx, ez = this.tz - this.nz, e = Math.hypot(ex, ez) || 1, pull = e > long ? long / e : 1;
    this.tx = this.nx + ex * pull; this.tz = this.nz + ez * pull;
    this.nh += wrap(Math.atan2(sx - this.nx, sz - this.nz) - this.nh) * Math.min(1, dt * 3);
    const c = Math.cos(this.nh), s = Math.sin(this.nh);
    this.swing = clamp(ex * pull * c - ez * pull * s, -10, 10);
    this.prop.position.set(this.nx, seaY(), this.nz); this.prop.rotation.set(0, this.nh, 0);
    p.tilt.updateWorldMatrix(true, false);
    const ends = [-1, 1].map((k) => { const B = p.tilt.localToWorld(this.block.set(k, 3.05, -4.95)), X = B.x - this.nx, Z = B.z - this.nz; return [X * c - Z * s, B.y - seaY(), X * s + Z * c]; });
    this.prop.userData.net.set(dt, ends, this.paid / TAIL, this.swing, this.full);
    // the doors shear through the water
    if (p.speed > 1.5 && this.far > 6 && (this.wash = (this.wash || 0) - dt) < 0) { this.wash = 0.22; for (const k of [-3, 3]) g.spray.burst(this.nx + c * k, this.nz - s * k, 0, 0, 0.35); }
    const v = p.speed;
    if (this.net === 'out') {
      this._fill(dt, v);
      const load = this.kg / BREAK;
      const drag = Math.max(0, 1 - dt * (0.06 + 0.4 * load)); p.vx *= drag; p.vz *= drag;
      if (this.kg > HEAVY && (this.groan -= dt) < 0) { this.groan = 1.3; this.sound(2); g.rig.addShake(0.08); }
      if (this.kg > BREAK) this._tear();
    } else if (this.paid <= 0) this._aboard();
  }

  get full() { return Math.min(1.1, this.kg / BREAK); }

  _fill(dt, v) {
    if (this.paid < TAIL) return;
    for (const s of this.S.shoals) {
      const d = Math.hypot(s.x - this.nx, s.z - this.nz);
      if (d > REACH || v < 0.6) continue;
      const kg = Math.min(s.kg, dt * 95 * (1 - (d / REACH) ** 2) * clamp(v / 3.5, 0.25, 1.2));
      s.kg -= kg; this.kg += kg;
      if (s.kg < 25) { free(s.glint, this.g); this.S.shoals.splice(this.S.shoals.indexOf(s), 1); this.S.stir(); break; }
    }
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
    this.say(`${kg} kg aboard${kg > 600 ? ', a fine haul' : ''}. Go round again, or sell it (J)`, 3000);
  }

  _sell() {
    const kg = this.fish, eur = this.worth, there = this.atMarket, [better, top] = this.best(kg);
    this.fish = 0; this.sold += eur;
    this.trophy();
    this.g.audio.fanfare(true);
    this.say(`${num(kg)} kg ${there ? 'on the market’s scales' : 'to a dealer’s launch'}:${this.pay(eur)}${better ? '. Your best catch' : ` (your best: ${num(top)} kg)`}`, 4000);
  }

  get panel() {
    const p = this.g.player, full = this.fish >= HOLD, heavy = this.kg > HEAVY, out = this.net === 'out';
    const list = this.S.shoals.map((s) => ({ s, d: Math.hypot(s.x - p.x, s.z - p.z) })).sort((a, b) => a.d - b.d), to = full || !list.length ? this.place : list[0].s;
    const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz), over = !full && d < 40;
    const [big, sub] = this.net === 'up' ? ['Hauling in', 'the net’s coming aboard']
      : out && heavy ? ['Haul it in now!', `it tears at ${BREAK} kg`]
      : out && p.speed < 0.6 ? ['Drive on slowly', 'a net only fills when it’s moving']
      : out ? ['Drag it under the gulls', 'the net’s well behind you: go right through and out the other side']
      : full ? ['Sell your catch', 'the arrow’s to the fish market']
      : over ? ['Let the net out', 'you’re by the gulls: then drive on slowly'] : ['Find the gulls', 'the arrow’s to the nearest: the fish are under them'];
    return {
      title: 'The trawler', big, sub, dist: d, bearing: Math.atan2(dx, dz) - p.heading,
      rows: [
        { label: 'In the net', value: this.net === 'in' ? 'not out' : `${Math.round(this.kg)} of ${BREAK} kg`, bar: this.net === 'in' ? 0 : this.kg / BREAK, low: heavy },
        { label: 'In the hold', value: `${num(this.fish)} of ${num(HOLD)} kg`, bar: this.fish / HOLD },
      ],
    };
  }
  get hint() {
    const net = this.net === 'out' ? `<kbd>E</kbd> ${this.kg > HEAVY ? 'Haul it in, before it tears' : 'haul the net in'}  ` : this.net === 'in' && this.fish < HOLD ? '<kbd>E</kbd> let the net out  ' : '';
    return `${net}${this.fish ? `<kbd>J</kbd> ${this.atMarket ? 'sell at the full price' : 'sell now'}, €${num(this.worth)}  ` : ''}<kbd>T</kbd> finish`;
  }
  get hintAction() { return this.fish ? 'fish' : null; } // (on a touch screen the pill itself sells)
  get pose() { return this.net === 'in' ? null : [this.nx, 0, this.nz, this.nh, this.swing / 10, this.full]; }

  over(why) {
    if (this.fish && why !== 'teleport') this._sell(); // (the mate sells what's aboard)
    free(this.prop, this.g); free(this.heap, this.g);
    this.g.player.camExtra = 0;
    super.over(why);
  }
}

const num = (v) => Math.round(v).toLocaleString('en-US');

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
