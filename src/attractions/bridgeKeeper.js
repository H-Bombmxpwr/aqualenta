// The grand bridge's opening span, and its keeper's lever. The middle of the suspended deck is two leaves (drawn here: the
// rest of the bridge is world/regions/grandBridge.js). Tall ships come up from both sides and can't pass under; people
// keep coming to walk across. Hold W and the gates shut, the last walkers clear the leaves and up they go; hold S to bring
// them down and let the people over. Whoever's kept waiting grumbles, and when the grumbling's at the full the harbour
// master takes the lever off you. Paid for every ship and every walker.
//
// Drawn in its own frame: the origin on the water under the middle, +z along the bridge, +x across it.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { hull } from '../boats/models.js';
import { bridgeLayout, deckY, BW, LEAF } from '../world/regions/grandBridge.js';
import { Attraction, MEDALS, medalFor, kept, toWorld, clamp, free, seaY } from './game.js';

const TIME = 120; // s
const LIFT = 4.6; // s, from down to right up
const OPEN = 1.4; // rad: right up
const LANE = 6.5; // m: ships keep to their right in the opening, and pass each other
const CLEAR = 0.85; // of the way up: a ship may go
const STAND = 46, QUEUE = 44, FROM = 235; // m: where a ship waits, the length it takes in the queue, where it comes from
const SHIP = 7.5, WALK = 3.4, RUN = 6.5; // m/s
const HALF = 20; // m: half a ship's length, and a bit
const AT = [140, 190, 235], PAY = [40, 90, 150, 230]; // points for bronze, silver, gold; and what's paid on top
const PEOPLE = 90;

export class BridgeKeeper extends Attraction {
  static id = 'bridgeKeeper';
  static kind = 'grandBridge';
  static verb = 'Take the bridge keeper’s lever';
  /** a bronze's points once made (sacked after that, it used to give no trophy) */
  static owed() { return (kept.get('bridgeKeeper')?.best || 0) >= AT[0]; }
  static how = { goal: 'Two minutes at the lever. Tall ships need the span up, people need it down: 15 points a ship, 1 a walker. Keep either waiting too long and they grumble; at 100% you’re out.', keys: [
    ['W', 'hold: the gates shut, the span clears, and up it goes'],
    ['S', 'hold: down again'],
    ['E', 'horn'],
  ] };

  static place(reg) {
    const at = (u, v) => toWorld(...reg.f.grid(u, v)), [ox, oz] = at(0, 0), [zx, zz] = at(10, 0), yaw = Math.atan2(zx - ox, zz - oz), c = Math.cos(yaw), s = Math.sin(yaw);
    const x = -26, z = -46;
    return { x: ox + x * c + z * s, z: oz - x * s + z * c, h: yaw + Math.PI / 2, ox, oz, yaw, y: deckY(reg, LEAF), tower: Math.max(...bridgeLayout(reg).sup.map((p) => (p.tower ? p.u : 0))) };
  }

  static scenery(g, place) {
    const root = new THREE.Group(), leaves = [-1, 1].map((s) => { const m = leaf(g, s); m.position.set(0, place.y, s * LEAF); return m; }), fixed = works(g, place.y), gates = [];
    for (const z of [-1, 1]) for (const x of [-1, 1]) { const G = gate(g); G.position.set(x * (BW + 0.1), place.y + 1, z * (LEAF + 3.2)); G.rotation.y = x > 0 ? Math.PI : 0; gates.push(G); }
    root.add(...leaves, fixed, ...gates);
    root.position.set(place.ox, 0, place.oz);
    root.rotation.y = place.yaw;
    g.scene.add(root);
    const S = {
      root, open: 0, shut: 0,
      update(dt, G) {
        // worked by you, or by another player; left alone it's down, with its gates up
        const V = G ? null : [...g.attractions.shown.values()].find((q) => q.K === BridgeKeeper && q.prop && Math.hypot(q.prop.position.x - place.ox, q.prop.position.z - place.oz) < 30);
        const open = G ? G.open : V ? V.prop.rotation.z : 0, shut = G ? (G.shut ? 1 : 0) : open > 0.01 ? 1 : 0;
        S.open += clamp(open - S.open, -dt / LIFT * 1.3, dt / LIFT * 1.3);
        S.shut += (shut - S.shut) * Math.min(1, dt * 4);
        leaves.forEach((m, i) => { m.rotation.x = (i ? 1 : -1) * S.open * OPEN; });
        gates.forEach((q, i) => { q.children[0].rotation.z = (1 - S.shut) * 1.45; q.children[0].userData.i = i; });
      },
      dispose() { free(root, g); },
    };
    return S;
  }

  static prop() { return new THREE.Object3D(); } // (the others see the leaves themselves move: scenery, above)
  static heard(g, n, at) { if (n === 1) g.audio.hornAt(at); else if (n === 2) g.audio.bump(1, at); }

  constructor(g, place, scenery) {
    super(g, place);
    this.S = scenery;
    this.open = 0; this.shut = false;
    this.left = TIME; this.grumble = 0; this.passed = 0; this.crossed = 0;
    this.ships = []; this.folk = []; this.nextShip = 5; this.nextOne = 0; this.turn = 0;
    this.crew = new THREE.Group();
    this.shipGeo = [tallShip(0), tallShip(1)];
    this.people = new THREE.InstancedMesh(person(), g.boatMat, PEOPLE);
    this.people.frustumCulled = false; this.people.count = 0;
    this.people.setColorAt(0, new THREE.Color(1, 1, 1));
    this.crew.add(this.people);
    scenery.root.add(this.crew);
  }

  start() {
    for (let k = 0; k < 9; k++) this._walker(k % 2 ? 1 : -1, 6 + k * 3); // (some already on their way)
    this.say('Hold W: the gates shut, the span clears and the leaves go up. S brings them down. Keep neither the ships nor the people waiting', 5000);
  }

  _walker(side, back = 0) {
    if (this.folk.length >= PEOPLE) return;
    this.folk.push({ side, z: side * (LEAF + 34 + back), x: (Math.random() - 0.5) * (BW * 2 - 3), v: 0.85 + Math.random() * 0.35, wait: 0, c: PALETTE[Math.floor(Math.random() * PALETTE.length)], ph: Math.random() * 6 });
  }

  press() {
    // E: the horn on the keeper's cabin (no use at all, but nobody can help pulling it)
    this.sound(1);
  }

  /** is there anybody on the leaves? a ship between them? */
  get walkers() { return this.folk.some((p) => Math.abs(p.z) < LEAF + 0.6); }
  get under() { return this.ships.some((s) => Math.abs(s.x) < HALF + BW + 2 && s.going); }

  update(dt, k) {
    this.left -= dt;
    const was = this.open;
    if (k.up > 0.2) {
      if (!this.shut) { this.shut = true; this.sound(2); }
      if (!this.walkers) this.open = Math.min(1, this.open + (dt / LIFT) * Math.min(1, k.up * 1.4));
    } else if (k.up < -0.2) {
      if (this.under) { if (!(this.told > this.t)) { this.told = this.t + 3; this.say('There’s a ship between the leaves!', 1500); } } else this.open = Math.max(0, this.open + (dt / LIFT) * Math.max(-1, k.up * 1.4));
      if (this.open === 0) this.shut = false;
    }
    if ((was < 1 && this.open === 1) || (was > 0 && this.open === 0)) this.sound(2);
    this._ships(dt);
    this._folk(dt);
    this.reached(this.points, AT);
    // the grumbling: the ships' after a while each, the people's as the crowd grows; and it dies down again
    const ships = this.ships.filter((s) => s.wait > 9).length, crowd = Math.max(0, this.folk.filter((p) => p.wait > 5).length - 6);
    this.grumble = clamp(this.grumble + dt * (ships * 1.3 + crowd * 0.07 - (ships + crowd ? 0 : 1.6)), 0, 100);
    if (this.grumble >= 100) this._end(true); else if (this.left <= 0) this._end(false);
  }

  _ships(dt) {
    if ((this.nextShip -= dt) <= 0) {
      this.nextShip = 11.5 - 4 * (1 - this.left / TIME) + Math.random() * 3;
      this.turn = Math.random() < 0.3 ? this.turn : 1 - this.turn;
      const side = this.turn ? 1 : -1;
      if (this.ships.filter((s) => s.side === side && !s.going).length < 3) {
        const m = new THREE.Mesh(this.shipGeo[Math.random() < 0.5 ? 0 : 1], this.g.boatMat);
        m.castShadow = true; m.userData.shared = true;
        m.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
        this.crew.add(m);
        this.ships.push({ side, x: side * FROM, v: SHIP, wait: 0, going: false, m, ph: Math.random() * 6 });
      }
    }
    for (const side of [-1, 1]) {
      const list = this.ships.filter((s) => s.side === side && s.x * side > -FROM).sort((a, b) => a.x * side - b.x * side);
      let n = 0;
      for (const s of list) {
        const d = s.x * side; // m short of the bridge (beyond it: less than 0)
        if (!s.going) {
          // it may go once the leaves are up
          if (this.open > CLEAR && n === 0 && d < STAND + 12) s.going = true;
          const to = STAND + n * QUEUE, want = s.going ? SHIP : clamp((d - to) * 0.35, 0, SHIP);
          s.v += clamp(want - s.v, -3 * dt, 1.6 * dt);
          n++;
          if (!s.going && s.v < 0.8) { s.wait += dt; if (s.wait > 9 && !s.hooted) { s.hooted = true; this.sound(1); } }
        } else s.v += clamp(SHIP * 1.25 - s.v, -2 * dt, 2.2 * dt);
        s.x -= side * s.v * dt;
        if (s.going && !s.done && s.x * side < -HALF - 4) { s.done = true; this.passed++; s.wait = 0; this.g.audio.chime(2); }
        s.m.position.set(s.x, seaY() + 0.06 * Math.sin(this.t * 0.9 + s.ph), side * LANE);
        s.m.rotation.z = 0.02 * Math.sin(this.t * 0.7 + s.ph);
      }
    }
    for (const s of this.ships.filter((q) => q.x * q.side < -FROM)) { this.ships.splice(this.ships.indexOf(s), 1); s.m.removeFromParent(); }
  }

  _folk(dt) {
    if ((this.nextOne -= dt) <= 0) { this.nextOne = 1.15 - 0.35 * (1 - this.left / TIME) + Math.random() * 0.5; this._walker(Math.random() < 0.5 ? 1 : -1); }
    const gate = LEAF + 3.8, held = { 1: 0, '-1': 0 };
    this.folk.sort((a, b) => a.z * a.side - b.z * b.side);
    for (const p of this.folk) {
      const d = p.z * p.side;
      let v = WALK * p.v;
      if (d > gate - 0.3 && this.shut) { // the gate's down: they gather behind it, four abreast
        const row = Math.floor(held[p.side]++ / 4), to = gate + row * 1.1;
        if (d - v * dt < to) { v = Math.max(0, (d - to) / dt); p.wait += dt; } else p.wait = Math.max(0, p.wait);
      } else { if (d < gate) p.wait = 0; if (this.shut && Math.abs(p.z) < LEAF + 1) v = RUN; }
      p.go = v; p.z -= p.side * v * dt;
      if (!p.over && p.z * p.side < -LEAF) { p.over = true; this.crossed++; }
    }
    this.folk = this.folk.filter((p) => p.z * p.side > -LEAF - 38);
    const M = this.people, y0 = this.place.y;
    this.folk.forEach((p, i) => {
      D.position.set(p.x, y0 + (p.go > 0.3 ? Math.abs(Math.sin(this.t * 7 + p.ph)) * 0.09 : 0), p.z);
      D.rotation.set(0, p.side > 0 ? Math.PI : 0, p.go > 0.3 ? 0.05 * Math.sin(this.t * 7 + p.ph) : 0);
      D.updateMatrix();
      M.setMatrixAt(i, D.matrix); M.setColorAt(i, p.c);
    });
    M.count = this.folk.length;
    M.instanceMatrix.needsUpdate = true; if (M.instanceColor) M.instanceColor.needsUpdate = true;
  }

  get points() { return this.passed * 15 + this.crossed; }

  _end(sacked) {
    this.sacked = sacked;
    this.finish();
  }

  over(why) {
    const p = this.points;
    if (why === 'done') {
      const n = this.sacked ? 0 : medalFor(p, AT), [better, top] = this.best(p), eur = this.pay(Math.round(this.passed * 9 + this.crossed * 0.6) + PAY[n]);
      if (n) { this.trophy(); this.g.audio.fanfare(true); } else this.g.audio.fail();
      this.say(`${this.sacked ? 'The harbour master’s had enough grumbling, and taken the lever. ' : ''}${this.passed} ships and ${this.crossed} people: ${p} points${n ? `, ${MEDALS[n - 1]}` : ''}.${eur}${better ? '. Your best watch' : ` (your best: ${top})`}`, 5600);
    }
    this.open = 0;
    this.crew.removeFromParent();
    this.people.geometry.dispose(); this.people.dispose();
    this.shipGeo.forEach((q) => q.dispose());
  }

  get panel() {
    const w = this.ships.filter((s) => s.wait > 0 && !s.going).length, f = this.folk.filter((p) => p.wait > 0).length;
    return { title: 'Bridge keeper', time: Math.max(0, this.left), low: this.grumble > 60, sub: `waiting: ${w} ship${w === 1 ? '' : 's'}, ${f} people`,
      rows: [this.medals(this.points, AT), { label: 'Grumbling', value: this.grumble > 60 ? 'let them by!' : `${Math.round(this.grumble)}%`, bar: this.grumble / 100, low: this.grumble > 60 }] };
  }
  get hint() { return '<kbd>W</kbd> raise the span  <kbd>S</kbd> lower it  <kbd>E</kbd> horn  <kbd>T</kbd> back to your boat'; }
  get pose() { return [this.place.ox, this.place.y + 6, this.place.oz, this.place.yaw, 0, this.open]; }

  camera(cam, dt) {
    const { ox, oz, yaw, y } = this.place, c = Math.cos(yaw), s = Math.sin(yaw), at = (x, z) => [ox + x * c + z * s, oz - x * s + z * c];
    const [ex, ez] = at(-52, -64), [ax, az] = at(9, 3);
    this.aimCamera(cam, dt, [ex, y + 34, ez], [ax, y - 6, az], 2);
  }
}

const D = new THREE.Object3D();
const PALETTE = ['#c8443a', '#2f5d8c', '#e8c547', '#f2ece0', '#4f8a5a', '#8a4fa0', '#e08a4a', '#5a6a78'].map((c) => new THREE.Color(c));

/** one leaf of the span, its hinge at the origin, reaching in toward the middle (s: which side it's on) */
function leaf(g, s) {
  const b = new MeshBuilder(false), PAVE = col('#8f7a5e'), GIRDER = col('#3a4a44'), IRON = col('#2b2b2b'), R = col('#c8443a'), W = col('#f1ede4'), w = BW + 0.4, z = (d) => -s * d;
  for (let k = 0; k < 17; k++) b.quad([-w, 0, z(k)], [w, 0, z(k)], [w, 0, z(k + 0.96)], [-w, 0, z(k + 0.96)], k % 2 ? PAVE : shade(PAVE, 1.1), [0, 1, 0]);
  b.quad([-w, -0.35, z(0)], [w, -0.35, z(0)], [w, -0.35, z(LEAF)], [-w, -0.35, z(LEAF)], shade(GIRDER, 0.7), [0, -1, 0]);
  for (const x of [-1, 1]) {
    // the girder, deep at the hinge and shallow at the tip
    for (const o of [-0.2, 0.2]) b.quad([x * w + o, -1.9, z(0)], [x * w + o, -0.6, z(LEAF)], [x * w + o, 0.1, z(LEAF)], [x * w + o, 0.1, z(0)], GIRDER, [o * 5, 0, 0]);
    b.quad([x * w - 0.2, -1.9, z(0)], [x * w + 0.2, -1.9, z(0)], [x * w + 0.2, -0.6, z(LEAF)], [x * w - 0.2, -0.6, z(LEAF)], shade(GIRDER, 0.7), [0, -1, 0]);
    for (const y of [0.55, 1.1]) b.rod([x * w, y, z(0)], [x * w, y, z(LEAF - 0.2)], 0.05, IRON);
    for (let d = 0; d <= LEAF; d += 2.1) b.rod([x * w, 0, z(Math.min(d, LEAF - 0.2))], [x * w, 1.15, z(Math.min(d, LEAF - 0.2))], 0.045, IRON);
  }
  for (let k = 0; k < 10; k++) b.quad([-w + k * w / 5, -0.6, z(LEAF)], [-w + (k + 1) * w / 5, -0.6, z(LEAF)], [-w + (k + 1) * w / 5, 0.02, z(LEAF)], [-w + k * w / 5, 0.02, z(LEAF)], k % 2 ? R : W, [0, 0, -s]);
  const m = new THREE.Mesh(b.build(), g.boatMat);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** what stays put: the hinge posts, their wheels, and the keeper's cabin with its lamp */
function works(g, y) {
  const b = new MeshBuilder(false), GIRDER = col('#3a4a44'), IRON = col('#2b2b2b'), W = col('#f1ede4'), R = col('#c8443a'), T = col('#7d9a8a'), GL = col('#9cc3d2');
  for (const s of [-1, 1]) for (const x of [-1, 1]) {
    b.box(x * (BW + 1.7) - 0.7, y - 2, s * LEAF - 0.9, x * (BW + 1.7) + 0.7, y + 3.4, s * LEAF + 0.9, GIRDER, { bottom: true });
    b.dome(x * (BW + 1.7), s * LEAF, y + 3.4, 0.6, col('#d8b04a'), 8, 4);
    for (let k = 0; k < 10; k++) { const a = (k / 10) * 6.283, c = ((k + 1) / 10) * 6.283, X = x * (BW + 2.5); b.rod([X, y + Math.sin(a) * 1.2, s * LEAF + Math.cos(a) * 1.2], [X, y + Math.sin(c) * 1.2, s * LEAF + Math.cos(c) * 1.2], 0.12, IRON); if (k % 2) b.rod([X, y, s * LEAF], [X, y + Math.sin(a) * 1.2, s * LEAF + Math.cos(a) * 1.2], 0.06, IRON); }
  }
  const cx = -(BW + 3.6), cz = -(LEAF + 5);
  b.box(cx - 2, y - 0.5, cz - 2.2, cx + 2.8, y, cz + 2.2, GIRDER, { bottom: true });
  b.rod([cx - 1.5, y - 0.5, cz], [-BW, y - 3.6, cz], 0.16, GIRDER);
  b.box(cx - 1.7, y, cz - 1.8, cx + 1.7, y + 1.1, cz + 1.8, R); b.box(cx - 1.65, y + 1.1, cz - 1.75, cx + 1.65, y + 2.3, cz + 1.75, GL, { noTop: true });
  for (const x of [-1.65, 1.65]) for (const z of [-1.75, 0, 1.75]) b.box(cx + x - 0.08, y + 1.1, cz + z - 0.08, cx + x + 0.08, y + 2.3, cz + z + 0.08, W);
  b.box(cx - 2, y + 2.3, cz - 2.1, cx + 2, y + 2.5, cz + 2.1, W, { bottom: true });
  b.cyl(cx, cz, y + 2.5, y + 3.6, 2.4, 0.2, 4, T); b.rod([cx, y + 3.5, cz], [cx, y + 5.4, cz], 0.05, IRON);
  b.quad([cx, y + 5.4, cz], [cx, y + 4.8, cz], [cx, y + 4.8, cz + 1.2], [cx, y + 5.4, cz + 1.2], R, [1, 0, 0]);
  const m = new THREE.Mesh(b.build(), g.boatMat);
  m.castShadow = true;
  return m;
}

/** half a gate: a striped arm on a hinge, that comes down across the deck */
function gate(g) {
  const b = new MeshBuilder(false), root = new THREE.Group(), arm = new THREE.Group();
  for (let k = 0; k < 7; k++) b.box(k * 0.98, -0.07, -0.06, (k + 1) * 0.98, 0.07, 0.06, k % 2 ? col('#c8443a') : col('#f4f1ea'), { bottom: true });
  const m = new THREE.Mesh(b.build(), g.boatMat);
  arm.add(m); root.add(arm);
  return root;
}

/** somebody walking: one shape for all of them, coloured by the coat */
function person() {
  const b = new MeshBuilder(false), C = col('#ffffff'), L = col('#5a5550'), S = col('#e2b48c');
  b.box(-0.17, 0, -0.1, -0.02, 0.8, 0.1, L); b.box(0.02, 0, -0.1, 0.17, 0.8, 0.1, L);
  b.box(-0.24, 0.78, -0.15, 0.24, 1.42, 0.15, C); b.dome(0, 0, 1.44, 0.14, S, 7, 3, 1.5);
  const q = b.build();
  q.scale(1.25, 1.25, 1.25); // (seen from a good way up)
  return q;
}

/** a three-master under most of her sail, 34 m long with her masts well over the deck of the bridge; bow at +z */
function tallShip(kind) {
  const b = new MeshBuilder(false), H = kind ? col('#1f3a34') : col('#2a2421'), S = kind ? col('#c4613a') : col('#f1ead8'), T = col('#8a6238'), Y = col('#e0b23c'), L = 34;
  hull(b, {
    L, stations: 14,
    w: (t) => 3.7 * Math.min(1, 0.72 + t * 1.4) * (t < 0.6 ? 1 : Math.sqrt(Math.max(0, 1 - ((t - 0.6) / 0.4) ** 2.2))),
    h: (t) => 2.7 + 1.4 * Math.max(0, 0.3 - t) * 3 + 1.5 * Math.max(0, t - 0.7) * 2.4, k: (t) => -1.4 + 2.2 * Math.max(0, (t - 0.85) / 0.15) ** 2,
    colors: { bottom: col('#6a2f28'), side: H, stripe: Y, rim: T, inner: T, floor: shade(T, 1.15), transom: H },
  });
  b.box(-2.6, 2.2, -16, 2.6, 4.4, -10.5, T, { top: shade(T, 1.2) }); b.box(-1.4, 2.2, -2.5, 1.4, 3.3, 2, shade(T, 0.9));
  b.rod([0, 4.2, 15], [0, 7.4, 23], 0.2, T);
  for (const [z, top, w] of [[9.5, 27, 5.2], [0, 31, 6], [-9.5, 25, 4.8]]) {
    b.cyl(0, z, 1.5, top, 0.3, 0.12, 7, T);
    for (let k = 0; k < 3; k++) {
      const y0 = 7 + k * (top - 9) / 3, y1 = y0 + (top - 9) / 3 - 0.7, w0 = w * (1 - k * 0.18), w1 = w * (1 - (k + 1) * 0.18);
      b.rod([-w1 - 0.3, y1 + 0.1, z + 0.3], [w1 + 0.3, y1 + 0.1, z + 0.3], 0.1, T);
      // a square sail, bellied forward: three strips each way, seen from both sides
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        const P = (a, c) => { const w2 = w0 + (w1 - w0) * c; return [(a * 2 - 1) * w2, y0 + (y1 - y0) * c, z + 0.35 + 1.5 * Math.sin(Math.PI * a) * Math.sin(Math.PI * (0.15 + c * 0.75))]; };
        const q = [P(i / 3, j / 3), P((i + 1) / 3, j / 3), P((i + 1) / 3, (j + 1) / 3), P(i / 3, (j + 1) / 3)];
        b.quad(...q, S, [0, 0, 1]); b.quad(...q.map(([x, y, zz]) => [x, y, zz - 0.06]), shade(S, 0.86), [0, 0, -1]);
      }
    }
    for (const x of [-1, 1]) b.rod([x * 3.4, 2.8, z - 1.4], [0, top - 5, z], 0.05, H);
  }
  b.tri([0, 7.2, 22.4], [0, 23, 9.8], [0, 7, 11], S, [1, 0, 0]);
  b.quad([0, 31, 0], [0, 30, 0], [0, 30.1, -2.4], [0, 30.8, -2.4], kind ? Y : col('#c8443a'), [1, 0, 0]);
  return b.build();
}
