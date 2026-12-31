// The fish farms: a sluice in the dike of a pond, and a great square lift net hung over the channel before it. Raise the
// sluice (W/S) and the pond runs out through it, and the fish come with the water, over the net. Lift (E) as a shoal is
// over the middle: the net takes a moment to come up, and seconds to go down again, so a big shoal behind a small one is
// worth waiting for. The wider the sluice the faster they come, and the sooner the pond's down to its mud.
//
// Drawn in its own frame: the origin at the dike's edge by the sluice, +z out over the channel, +x along the dike.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { modelGondolier } from '../boats/models.js';
import { greatNet } from '../world/regions/fishFarms.js';
import { Attraction, toWorld, clamp, free, seaY } from './game.js';

const NET = 4.6, NZ = 9; // m: half the net's side, and its middle's distance from the dike
const DOWN = -1.3, UP = 2.6; // m over the water
const RISE = 0.55; // s from the pull till the net's out of the water, all round
const END = 25; // m: where the channel's current has spread and the fish are away
const SHOALS = [ // kg, € a kilo (the big ones are the ones the market wants), m/s with the sluice right up, chance
  { kg: 9, eur: 0.5, v: 4.2, p: 0.5, n: 5, fish: 0.42 },
  { kg: 26, eur: 0.8, v: 3.5, p: 0.33, n: 9, fish: 0.6 },
  { kg: 60, eur: 1.2, v: 4.6, p: 0.17, n: 13, fish: 0.9 },
];
const TROPHY = 100; // kg in one pond
const TAUGHT = 4; // lifts: until then it tells you when
const RUN = 0.062; // of the pond, from one shoal to the next

export class LiftNet extends Attraction {
  static id = 'liftNet';
  static kind = 'fishFarms';
  static verb = 'Work the sluice and the great lift net';
  static how = { goal: 'The pond behind the dike is full of fish. Let its water out through the sluice and they swim out with it, over the net lying under the gold square. Lift it as they cross.', keys: [
    ['W', 'raise the sluice: more water, faster fish'],
    ['S', 'lower it'],
    ['E', 'lift the net: when the square turns green'],
  ] };

  static place(reg) {
    const { u, v } = greatNet(reg), [ox, oz] = toWorld(...reg.f.grid(u, v)), [ax, az] = toWorld(...reg.f.grid(u, v - 10)), yaw = Math.atan2(ax - ox, az - oz), c = Math.cos(yaw), s = Math.sin(yaw);
    return { x: ox + 19 * c + 14 * s, z: oz - 19 * s + 14 * c, h: yaw - Math.PI / 2, ox, oz, yaw };
  }

  static scenery(g, place) {
    const root = new THREE.Group(), { mesh, gate, net, ropes, foam, keeper } = works(g);
    root.add(mesh, gate, net, ropes, foam, keeper);
    root.position.set(place.ox, 0, place.oz);
    root.rotation.y = place.yaw;
    g.scene.add(root);
    const S = {
      root, net, y: UP, open: 0, t: 0,
      update(dt, G) {
        // yours to work, or someone else's; left alone the net hangs dry and the sluice is shut
        const V = G ? null : [...g.attractions.shown.values()].find((q) => q.K === LiftNet && q.prop && Math.hypot(q.prop.position.x - place.ox, q.prop.position.z - place.oz) < 30);
        const e = Math.min(1, dt * 6), y = G ? G.y : V ? V.prop.position.y - seaY() : UP, open = G ? G.open : V ? V.prop.rotation.z : 0;
        S.y += (y - S.y) * (G ? 1 : e); S.open += (open - S.open) * e;
        S.t += dt * (0.4 + S.open * 2.4);
        const w = seaY();
        net.position.set(0, S.y + w * (S.y < 0.5 ? 1 : 0), NZ);
        ropes.scale.y = Math.max(0.1, 9.2 - S.y - 3.3);
        gate.position.y = S.open * 1.5;
        foam.visible = S.open > 0.03; foam.position.y = w + 0.05;
        foam.material.opacity = 0.5 * Math.min(1, S.open * 2); foam.material.map.offset.y = -S.t * 0.5;
        foam.scale.set(0.6 + S.open * 0.5, 1, 0.45 + S.open * 0.6);
      },
      dispose() { foam.material.map.dispose(); free(root, g); },
    };
    return S;
  }

  /** (what the others see of it is the net itself, moved by the pose: scenery, above) */
  static prop() { return new THREE.Object3D(); }
  static heard(g, n, at) { if (n === 1) g.audio.splash(0, at); else g.audio.bump(0.5, at); }

  constructor(g, place, scenery) {
    super(g, place);
    this.S = scenery;
    this.y = UP; this.net = 'dry'; // 'dry' until the first lowering, 'down', 'up' (coming up), 'held', 'going' (down)
    this.open = 0; this.pond = 1; this.kg = 0; this.eur = 0; this.next = 0.03; this.wait = 0; this.lifts = 0;
    this.shoals = [];
    this.fish = new THREE.Group(); scenery.root.add(this.fish);
    // where the net lies, marked on the water while it's down
    this.mark = new THREE.Mesh(new THREE.RingGeometry(NET * 1.375, NET * 1.4142, 4, 1).rotateZ(Math.PI / 4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb52e, transparent: true, opacity: 0.85, depthWrite: false }));
    scenery.root.add(this.mark);
    this.heap = new THREE.Group(); scenery.net.add(this.heap);
  }

  start() {
    this.net = 'going';
    this.say('The pond behind the dike is full of fish. Let its water out through the sluice, and catch them as they swim out over the net', 6000);
  }

  /** a shoal that a pull now would bring up */
  get ripe() { return this.net === 'down' && this.shoals.some((s) => { const z = s.z + s.K.v * s.pace * (0.3 + 0.7 * this.open) * RISE; return z > NZ - 2 && z < NZ + 2; }); }

  press() {
    if (this.net !== 'down') return;
    this.net = 'up'; this.wait = 0; this.lifts++;
    this.sound(2);
  }

  update(dt, k) {
    const gate = this.open;
    this.open = clamp(this.open + k.up * dt * 0.55, 0, 1);
    if (gate < 0.02 && this.open >= 0.02) this.sound(2);
    const run = this.pond > 0 ? this.open : 0;
    this.pond = Math.max(0, this.pond - (run * dt) / 46);
    if (run && (this.next -= (run * dt) / 46) <= 0) { this.next = RUN * (0.7 + Math.random() * 0.6); this._shoal(); }
    this.mark.visible = this.y < 0; this.mark.position.set(0, seaY() + 0.05, NZ);
    this.mark.material.color.setHex(this.lifts < TAUGHT && this.ripe ? 0x7dff9a : 0xffb52e); // (green: pull!)
    this._swim(dt);
    this._net(dt);
    if (this.pond <= 0 && !this.shoals.length && this.net === 'down') this.finish();
  }

  _shoal() {
    let r = Math.random(), i = 0;
    while (r > SHOALS[i].p && i < SHOALS.length - 1) r -= SHOALS[i++].p;
    const K = SHOALS[i], m = shoalMesh(K);
    this.fish.add(m);
    this.shoals.push({ K, m, z: -0.6, x: 0, a: Math.random() * 6.28, side: (Math.random() - 0.5) * 4.4, kg: K.kg * (0.8 + Math.random() * 0.4), pace: 0.8 + Math.random() * 0.45 });
  }

  _swim(dt) {
    for (const s of [...this.shoals]) {
      const go = s.K.v * s.pace * (0.3 + 0.7 * this.open) * (s.z < 4 ? 1.25 : 1);
      s.z += go * dt;
      s.a += dt * 1.6;
      s.x = s.side * Math.min(1, s.z / 7) + Math.sin(s.a) * 0.5;
      s.m.position.set(s.x, seaY() + 0.04, s.z);
      s.m.rotation.y = Math.cos(s.a) * 0.18;
      s.m.material.opacity = 0.72 * clamp((END - s.z) / 6, 0, 1);
      if (s.z > END) this._gone(s);
    }
  }
  _gone(s) { this.shoals.splice(this.shoals.indexOf(s), 1); free(s.m, this.g); }

  _net(dt) {
    if (this.net === 'up') {
      const was = this.y;
      this.y = Math.min(UP, this.y + (dt * (0 - DOWN)) / RISE * (this.y < 0 ? 1 : 1.5));
      if (was < 0 && this.y >= 0) this._catch();
      if (this.y >= UP) { this.net = 'held'; this.wait = 0.8; }
    } else if (this.net === 'held') {
      if ((this.wait -= dt) <= 0) { this.net = 'going'; for (const c of [...this.heap.children]) free(c, this.g); }
    } else if (this.net === 'going') {
      this.y -= dt * 2.4;
      if (this.y <= DOWN) { this.y = DOWN; this.net = 'down'; }
    }
    this.heap.children.forEach((c, i) => { c.position.y = c.userData.y + 0.22 * Math.abs(Math.sin(this.t * 13 + i * 2.1)); c.rotation.z = Math.sin(this.t * 17 + i) * 0.7; });
  }

  /** the net breaks the surface: what's over it comes up in it */
  _catch() {
    let kg = 0, eur = 0;
    for (const s of [...this.shoals]) {
      const r = 0.8 + s.K.n * 0.09, over = (a) => clamp((NET + r - Math.abs(a)) / (2 * r), 0, 1), q = over(s.x) * over(s.z - NZ);
      if (q < 0.12) continue;
      kg += s.kg * q; eur += s.kg * q * s.K.eur;
      this._gone(s);
    }
    const y = this.S.root;
    this.sound(1);
    this.g.spray.burst(y.position.x + Math.sin(y.rotation.y) * NZ, y.position.z + Math.cos(y.rotation.y) * NZ, 0, 0, 1.6);
    if (kg < 1) return this.say('Up it comes, with a crab', 1300);
    this.kg += kg; this.eur += eur;
    this.reached(Math.round(this.kg), [TROPHY]);
    for (let i = 0; i < Math.min(16, 2 + kg / 4); i++) { const f = fishMesh(); f.position.set((Math.random() - 0.5) * 3.4, 0, (Math.random() - 0.5) * 3.4); f.userData.y = -0.75; f.rotation.y = Math.random() * 6; this.heap.add(f); }
    this.g.audio.chime(kg > 45 ? 3 : kg > 20 ? 2 : 1);
    this.say(kg > 45 ? `${Math.round(kg)} kg! The net’s creaking` : `${Math.round(kg)} kg`, 1400);
  }

  over(why) {
    free(this.fish, this.g); free(this.heap, this.g); free(this.mark, this.g);
    const kg = Math.round(this.kg);
    if (why === 'teleport' || !kg) return;
    const [better, top] = this.best(kg), eur = this.pay(Math.round(this.eur));
    if (kg >= TROPHY) this.g.audio.fanfare(true);
    this.say(`${kg} kg in ${this.lifts} lift${this.lifts === 1 ? '' : 's'}.${eur}${better ? '. Your best pond yet' : ` (your best: ${top} kg)`}`, 4600);
  }

  get panel() {
    const some = this.shoals.some((s) => s.z < NZ + 2), pct = (v) => `${Math.round(v * 100)}%`;
    const [big, sub] = this.net === 'going' ? ['The net’s going down', 'it lies in the gold square, under the water']
      : this.net === 'up' || this.net === 'held' ? ['Up she comes', 'only what’s over the net comes with it']
      : this.pond > 0 && this.open < 0.03 ? ['Raise the sluice', 'hold W: the water runs out of the pond, and the fish with it']
      : this.lifts < TAUGHT && this.ripe ? ['Lift now!', 'press E: the shoal’s over the net']
      : some ? ['Fish coming', this.lifts < TAUGHT ? 'wait until they’re over the gold square (it turns green), then E' : 'the bigger the shoal, the better it pays']
      : this.pond > 0 ? ['Wait for a shoal', 'they swim out of the sluice toward the gold square'] : ['The pond’s empty', 'paid as soon as the last of them have gone by'];
    return { title: 'The lift net', big, sub, rows: [
      { label: 'Caught', value: `${Math.round(this.kg)} kg · ${TROPHY} for the trophy`, bar: this.kg / TROPHY },
      { label: 'Water left in the pond', value: pct(this.pond), bar: this.pond },
      { label: 'Sluice', value: this.open < 0.03 ? 'shut' : `${pct(this.open)} up`, bar: this.open },
    ] };
  }
  get hint() { return '<kbd>W</kbd> <kbd>S</kbd> sluice up (faster fish), down (slower)  <kbd>E</kbd> lift the net  <kbd>T</kbd> finish'; }
  get pose() { return [this.place.ox, this.y, this.place.oz, this.place.yaw, 0, this.open]; }

  camera(cam, dt) {
    const { ox, oz, yaw } = this.place, c = Math.cos(yaw), s = Math.sin(yaw), y = seaY();
    const at = (x, z) => [ox + x * c + z * s, oz - x * s + z * c];
    const [ex, ez] = at(-7, 19), [lx, lz] = at(0.2, 7);
    this.aimCamera(cam, dt, [ex, y + 11, ez], [lx, y + 0.6, lz], 2.6);
  }
}

/** one fish on the net: a silver sliver, flapping */
function fishMesh() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.3, 0.1, 0, 0, -0.1, 0, 0, 0.1, 0, 0, 0, 0, -0.22, -0.1, 0, 0, 0, 0, -0.2, 0.11, 0, -0.36, -0.11, 0, -0.36], 3));
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xe4eef2, side: THREE.DoubleSide }));
}

/** a shoal just under the surface: pale backs, nose to the current's run */
function shoalMesh(K) {
  const pos = [], L = K.fish * 1.35;
  for (let i = 0; i < K.n; i++) {
    const a = i * 2.4, r = 0.34 * Math.sqrt(i + 0.3) * (0.7 + L * 0.6), x = Math.cos(a) * r, z = Math.sin(a) * r * 1.3, w = L * 0.2;
    pos.push(x, 0, z + L * 0.6, x + w, 0, z, x - w, 0, z, x + w, 0, z, x, 0, z - L * 0.45, x - w, 0, z, x, 0, z - L * 0.4, x + w, 0, z - L * 0.75, x - w, 0, z - L * 0.75);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xc9eef2, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
}

/** the sluice, the net on its boom, the keeper at the winch */
function works(g) {
  const b = new MeshBuilder(false), T = col('#6b4d34'), D = col('#4a3524'), ST = col('#b9ad96'), IR = col('#33302c');
  // the culvert through the dike: two stone cheeks, a lintel, the slot the gate slides in
  for (const s of [-1, 1]) { b.box(s * 1.7 - 0.45, -1.6, -3.4, s * 1.7 + 0.45, 1.9, 0.5, ST); b.box(s * 1.25 - 0.1, -1.2, -0.5, s * 1.25 + 0.1, 4, -0.2, T); }
  b.box(-1.5, 3.85, -0.55, 1.5, 4.1, -0.15, T, { bottom: true });
  b.box(-1.25, 1.25, -3.2, 1.25, 1.45, -0.7, T, { bottom: true });
  b.box(-1.25, -1.4, -2.6, 1.25, 1.2, -2.4, col('#14201f'));
  // the mast, the boom out over the channel, its stays
  b.rod([-3.2, 0.9, -3], [-3.2, 9.4, -2.4], 0.17, T);
  b.rod([-3.2, 1.6, -2.9], [0, 9.2, NZ], 0.13, T);
  b.rod([-3.2, 9.3, -2.4], [0, 9.2, NZ], 0.035, IR); b.rod([-3.2, 9.3, -2.4], [-6.5, 1, -5], 0.03, IR);
  // the winch on the dike, with its big wheel
  for (const s of [-0.5, 0.5]) b.rod([-4.8, 0.9, -3 + s], [-4.8, 2, -3 + s], 0.07, T);
  b.rod([-4.8, 1.95, -3.7], [-4.8, 1.95, -2.3], 0.12, D);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283, c = ((k + 1) / 8) * 6.283; b.rod([-4.8 + Math.cos(a) * 0.7, 1.95 + Math.sin(a) * 0.7, -2.3], [-4.8 + Math.cos(c) * 0.7, 1.95 + Math.sin(c) * 0.7, -2.3], 0.04, T); if (k % 2) b.rod([-4.8, 1.95, -2.3], [-4.8 + Math.cos(a) * 0.7, 1.95 + Math.sin(a) * 0.7, -2.3], 0.03, T); }
  for (const [k, c] of ['#2f5d8c', '#d9d2c0', '#b5523b'].entries()) b.box(2.8 + k * 0.75, 1.15, -3.4, 3.45 + k * 0.75, 1.55, -2.6, col(c));
  const mesh = new THREE.Mesh(b.build(), g.boatMat);
  mesh.castShadow = true;
  // the gate: boards, with a rack to raise it by
  const q = new MeshBuilder(false);
  for (let k = 0; k < 5; k++) q.box(-1.15, -1.3 + k * 0.46, -0.42, 1.15, -0.86 + k * 0.46, -0.28, k % 2 ? T : shade(T, 1.25), { bottom: true });
  q.box(-0.08, 0.9, -0.4, 0.08, 2.5, -0.3, IR);
  const gate = new THREE.Mesh(q.build(), g.boatMat);
  // the net: its bowed arms to one point, and the mesh sagging between their ends
  const n = new MeshBuilder(false), root = new THREE.Group();
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { n.rod([0, 3.3, 0], [x * NET * 0.62, 2.5, z * NET * 0.62], 0.06, T); n.rod([x * NET * 0.62, 2.5, z * NET * 0.62], [x * NET, 0, z * NET], 0.05, T); }
  const arms = new THREE.Mesh(n.build(), g.boatMat), geo = new THREE.PlaneGeometry(NET * 2, NET * 2, 16, 16).rotateX(-Math.PI / 2), P = geo.attributes.position;
  for (let i = 0; i < P.count; i++) { const x = P.getX(i) / NET, z = P.getZ(i) / NET; P.setY(i, -0.95 * (1 - x * x) * (1 - z * z) - 0.15 * (2 - x * x - z * z)); }
  const line = [], at = (i, j) => { const k = j * 17 + i; return [P.getX(k), P.getY(k), P.getZ(k)]; };
  for (let j = 0; j < 17; j++) for (let i = 0; i < 17; i++) { if (i < 16) line.push(...at(i, j), ...at(i + 1, j)); if (j < 16) line.push(...at(i, j), ...at(i, j + 1)); }
  const lines = new THREE.BufferGeometry(); lines.setAttribute('position', new THREE.Float32BufferAttribute(line, 3));
  root.add(arms, new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: 0x2f4a44 })), new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x6f8f86, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })));
  // the rope up to the boom's end: hung from there, as long as it has to be
  const ropes = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 5).translate(0, -0.5, 0), new THREE.MeshBasicMaterial({ color: 0x3a3128 }));
  ropes.position.set(0, 9.2, NZ);
  // the water rushing out: streaks running with it, wider as it goes
  const F = new THREE.PlaneGeometry(1, 1, 6, 10).rotateX(-Math.PI / 2), Q = F.attributes.position, U = F.attributes.uv;
  for (let i = 0; i < Q.count; i++) { const z = Q.getZ(i) + 0.5; Q.setXYZ(i, Q.getX(i) * (2.2 + z * 7), 0, z * 17); U.setY(i, z * 1.6); }
  const foam = new THREE.Mesh(F, new THREE.MeshBasicMaterial({ map: streaks(), color: 0xeaf6f8, transparent: true, opacity: 0.5, depthWrite: false }));
  foam.position.z = 0.2;
  const k = new MeshBuilder(false); modelGondolier(k);
  const keeper = new THREE.Mesh(k.build(), g.boatMat);
  keeper.position.set(-4.9, 1.15, -1.6); keeper.rotation.y = Math.PI;
  return { mesh, gate, net: root, ropes, foam, keeper };
}

/** white water: soft streaks along the run of it, fading at its sides and its end */
function streaks() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const x = c.getContext('2d');
  for (let k = 0; k < 70; k++) {
    const u = (k * 37.7) % 60, v = (k * 53.3) % 128, l = 12 + ((k * 17) % 26), a = 0.5 * (1 - Math.abs(u - 30) / 32);
    x.fillStyle = `rgba(255,255,255,${a})`;
    x.fillRect(2 + u, v, 1.6, l); x.fillRect(2 + u, v - 128, 1.6, l);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
