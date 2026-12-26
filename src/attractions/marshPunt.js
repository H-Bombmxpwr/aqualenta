// The salt marsh: a punt, a camera and a bird book. The camera's up from the start: turn round on the spot (A/D, and W/S for
// the lens), find a bird in the viewfinder, which the lens then closes in on by itself, and take its picture (E). The birds come to you, those not yet in the book first:
// they drop in along the water's edge round a punt lying still, each kind as near as its nerve lets it. The bigger in the
// frame, the nearer the middle and the less it minded you, the better the page in the book, which is kept from world to
// world. J puts the camera down, to pole off somewhere else: come too fast or too close to a bird, and it's off.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { hash } from '../core/rng.js';
import { channelAt } from '../world/regions/marsh.js';
import { kept, deck, toWorld, sdfWorld, clamp, wrap, free, seaY } from './game.js';
import { Loan } from './vehicles.js';

// nerve: m it lets you come, sitting still; leg, neck, bill: m; sc: its size; post: it sits on one
const KINDS = [
  { id: 'heron', name: 'Grey heron', nerve: 21, sc: 1.35, leg: 0.5, neck: 0.5, bill: 0.2, body: '#a4adb4', back: '#6f7b86', head: '#eceeec', legs: '#4c4a40', beak: '#e0a53a' },
  { id: 'egret', name: 'Little egret', nerve: 18, sc: 1.15, leg: 0.42, neck: 0.42, bill: 0.17, body: '#fbfbf8', back: '#ffffff', head: '#fbfbf8', legs: '#23262a', beak: '#23262a' },
  { id: 'flamingo', name: 'Flamingo', nerve: 24, sc: 1.4, leg: 0.68, neck: 0.62, bill: 0.12, body: '#f7b7bd', back: '#f08f9d', head: '#f7c3c6', legs: '#ef7f92', beak: '#2a2527', hook: true },
  { id: 'avocet', name: 'Avocet', nerve: 14, sc: 1, leg: 0.34, neck: 0.2, bill: 0.24, body: '#fafaf6', back: '#1f2023', head: '#1f2023', legs: '#7fa2b8', beak: '#1f2023' },
  { id: 'stilt', name: 'Black-winged stilt', nerve: 13, sc: 1, leg: 0.5, neck: 0.18, bill: 0.18, body: '#fafaf6', back: '#17181b', head: '#f4f2ec', legs: '#ec5c78', beak: '#17181b' },
  { id: 'curlew', name: 'Curlew', nerve: 20, sc: 1.05, leg: 0.3, neck: 0.22, bill: 0.36, body: '#b79a74', back: '#8a6f4e', head: '#b79a74', legs: '#7d8794', beak: '#5a4636', hook: true },
  { id: 'shelduck', name: 'Shelduck', nerve: 15, sc: 1.15, leg: 0.1, neck: 0.16, bill: 0.14, body: '#f8f7f2', back: '#b5642e', head: '#1d4a3a', legs: '#e58a8f', beak: '#e02f35' },
  { id: 'kingfisher', name: 'Kingfisher', nerve: 10, sc: 0.75, leg: 0.03, neck: 0.03, bill: 0.18, body: '#ec7f2e', back: '#1597cf', head: '#1c86c4', legs: '#e0532e', beak: '#22242a', post: true },
];
const BIRDS = 15;
const LOOK = 26; // degrees: the lens as you look round for a bird
const COMPANY = 6, ABOUT = 72; // birds about you at once, and how far off that counts (m)
const WIDE = 34, LONG = 5.5; // degrees: the lens

export class MarshPunt extends Loan {
  static id = 'marshPunt';
  static kind = 'marsh';
  static vehicle = 'punt';
  static verb = 'Photograph the marsh birds from the punt';
  static how = { goal: 'Look round for birds: they come to you. The lens closes in on one by itself. The bigger and nearer the middle, the better the page in your bird book.', keys: [
    ['A D', 'turn round'],
    ['E', 'take the picture'],
    ['W S', 'closer, wider'],
    ['J', 'camera down, to pole somewhere else'],
  ] };

  static solids(P) { return deck(P.x + Math.cos(P.h) * 12, P.z - Math.sin(P.h) * 12, P.h - Math.PI / 2, 6.2, 3.2); }

  static place(reg) {
    const t = -0.3 * reg.ext, [x, z] = toWorld(...channelAt(reg, t)), [nx, nz] = toWorld(...channelAt(reg, t + 14)), h = Math.atan2(nx - x, nz - z);
    const [sx, sz] = toWorld(...channelAt(reg, t + 13));
    // where they feed: along the water's edge, up the creeks and down the channel, near enough to pole to
    const spots = [];
    for (let k = 0; k < 900 && spots.length < BIRDS; k++) {
      const a = hash(reg.I * 17 + k, reg.J, 9861) * 6.283, d = 45 + hash(reg.I * 17 + k, reg.J, 9862) * 330;
      const [X, Z] = edge(x + Math.sin(a) * d, z + Math.cos(a) * d);
      const s = sdfWorld(X, Z);
      if (s < 0.1 || s > 1.3 || Math.hypot(X - x, Z - z) > 420 || Math.hypot(X - x, Z - z) < 40 || spots.some((q) => Math.hypot(q.x - X, q.z - Z) < 34)) continue;
      const kind = spots.length < KINDS.length ? spots.length : Math.floor(hash(k, reg.J, 9863) * KINDS.length);
      spots.push({ x: X, z: Z, kind, a: hash(k, reg.I, 9864) * 6.283 });
    }
    return { x, z, h, start: { x: sx, z: sz, h }, spots };
  }

  static scenery(g, place) {
    const root = new THREE.Group(), hide = stage(g), s = Math.sin(place.h), c = Math.cos(place.h);
    hide.position.set(place.x + c * 12, 0, place.z - s * 12);
    hide.rotation.y = place.h - Math.PI / 2;
    root.add(hide);
    const birds = place.spots.map((at) => new Bird(g, root, at));
    g.scene.add(root);
    const S = { root, birds, update(dt) { const p = g.player; hide.position.y = seaY() + 0.02 * Math.sin(performance.now() / 1150); for (const b of birds) b.update(dt, p); }, dispose() { free(root, g); } };
    return S;
  }
  static heard(g, n, at) { if (n === 1) g.audio.click(at); else g.audio.flutter(at); }

  constructor(g, place, scenery) {
    super(g, place);
    this.S = scenery;
    this.up = false; // the camera at your eye
    this.yaw = 0; this.pitch = 0; this.fov = WIDE;
    this.shot = 0; // s the last picture stays up
  }

  get book() { return kept.get('marshPunt')?.book || {}; }
  get count() { return Object.keys(this.book).length; }

  start() {
    super.start();
    for (const b of this.S.birds) b.mind = this; // (they mind you, now you've come to look at them)
    const f = (this.finder = document.createElement('div'));
    f.className = 'viewfinder'; f.hidden = true; f.innerHTML = '<i></i><b></b>';
    document.body.append(f);
    this._company(true);
    this._raise();
    this.say('Turn with A and D: the birds come to you. E takes the picture', 3200);
  }

  /** the nearest bird still sitting, those not yet in the book first */
  _nearest() {
    const p = this.g.player, book = this.book;
    let best = null, bd = Infinity;
    for (const b of this.S.birds) {
      if (b.gone) continue;
      const d = Math.hypot(b.x - p.x, b.z - p.z), w = d + (book[b.K.id] ? 160 : 0);
      if (w < bd) { bd = w; best = b; }
    }
    return best;
  }

  /** birds about the punt, those with the poorest page in the book first: there already (first), or flying in, one at a time */
  _company(first = false) {
    const p = this.g.player, book = this.book, B = this.S.birds;
    const about = (b) => !b.gone && Math.hypot(b.at.x - p.x, b.at.z - p.z) < ABOUT;
    const here = new Set(B.filter(about).map((b) => b.K.id));
    const rest = B.filter((b) => !about(b) && !(b.gone && b.m.visible)).map((b) => ({ b, w: (book[b.K.id] || 0) + (here.has(b.K.id) ? 4 : 0) + Math.random() * 0.5 })).sort((a, b) => a.w - b.w);
    for (let n = B.filter(about).length; n < COMPANY && rest.length; n++) {
      const { b } = rest.shift(), at = this._bank(b.K);
      if (!at) continue;
      if (rest.some((q) => q.b.K === b.K)) rest.forEach((q) => { if (q.b.K === b.K) q.w += 4; });
      rest.sort((a, c) => a.w - c.w);
      b.come(at, first);
      if (!first) return;
    }
  }

  /** a spot on the water's edge for a bird of kind K: in sight of the punt, but no nearer than it likes */
  _bank(K) {
    const p = this.g.player, off = K.nerve + 4;
    for (let k = 0; k < 40; k++) {
      const a = Math.random() * 6.283, d = off + Math.random() * 20, [x, z] = edge(p.x + Math.sin(a) * d, p.z + Math.cos(a) * d), s = sdfWorld(x, z), far = Math.hypot(x - p.x, z - p.z);
      if (s < 0.1 || s > 1.3 || far < off || far > ABOUT - 8 || this.S.birds.some((b) => Math.hypot(b.at.x - x, b.at.z - z) < 7)) continue;
      return { x, z, a: Math.random() * 6.283 };
    }
    return null;
  }

  press() {
    if (this.up) { if (this.shot <= 0) this._click(); return; }
    if (this.g.player.speed > 1.4) return this.say('Let the punt come to rest first', 1500);
    this._raise();
  }

  /** J: the camera down, to pole somewhere else; or up again */
  alt() { if (this.up) this._lower(); else this.press(); }

  _raise() {
    const p = this.g.player, b = this._nearest();
    this.yaw = b ? Math.atan2(b.x - p.x, b.z - p.z) + 0.3 : p.heading; this.pitch = 0;
    this.fov = LOOK; this.own = 0;
    this.berth = { x: p.x, z: p.z, h: p.heading };
    p.vx = p.vz = 0;
    this.up = this.hold = true;
    this.finder.hidden = false;
    this.shot = 0;
  }

  _lower() {
    if (!this.up) return;
    this.up = this.hold = false;
    this.finder.hidden = true;
    const cam = this.g.camera;
    cam.fov = this.fovWas || cam.fov; cam.updateProjectionMatrix();
    this.fovWas = 0;
    this.g.input.resetLever();
    this.g.rig.snap(this.g.player);
  }

  /** how a bird sits in the frame: { b, off (0 the middle .. 1 the edge), fill (its height, of the frame's) } */
  _framed() {
    const p = this.g.player, half = (this.fov * Math.PI) / 360;
    let best = null;
    for (const b of this.S.birds) {
      const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz);
      if (d > 110) continue;
      const off = Math.hypot(wrap(Math.atan2(dx, dz) - this.yaw), Math.atan2(b.y + b.tall * 0.5 - seaY() - 1.7, d) - this.pitch) / half, fill = Math.atan2(b.tall, d) / (half * 2);
      if (off < 1 && fill > 0.012 && (!best || off < best.off)) best = { b, off, fill };
    }
    return best;
  }

  _click() {
    this.sound(1);
    this.shot = 0.7;
    const F = this._framed();
    this.g.photograph(F ? F.b.K.name : 'The salt marsh');
    this.g.ui.flash();
    if (!F) return this.say('A fine picture of some reeds. It’s in your album', 1600);
    const { b, off, fill } = F, id = b.K.id, was = this.book[id] || 0;
    const stars = b.gone ? 1 : 1 + (fill > 0.2 && off < 0.6 ? 1 : 0) + (fill > 0.34 && off < 0.4 && b.alarm < 0.5 ? 1 : 0);
    const words = ['', 'a record of it, at least', 'a good likeness', 'a page for framing'][stars];
    if (stars === 3) b.leave = 3; // (it's had enough of posing, and makes room for another)
    if (stars <= was) return this.say(`${b.K.name}: ${words}, for your album. The one in the book’s as good`, 2400);
    kept.set('marshPunt', { book: { ...this.book, [id]: stars } });
    const eur = this.pay((stars - was) * 20), n = this.count;
    this.g.audio.chime(stars);
    this.say(`${b.K.name}, ${words}.${eur}. The book’s at ${n} of ${KINDS.length}`, 3400);
    if (n >= 4) this.trophy();
    if (n === KINDS.length && !was) this.g.audio.fanfare(true);
  }

  update(dt, k) {
    if ((this.look2 = (this.look2 || 1.5) - dt) <= 0) { this.look2 = 1.5; if (this.g.player.speed < 1) this._company(); }
    if (!this.up) return;
    this.shot -= dt;
    const z = this.fov / 40;
    this.yaw = wrap(this.yaw - k.side * dt * (0.25 + z * 1.4) * (k.shift ? 2 : 1)); // (D: to the right)
    this.fov = clamp(this.fov * Math.exp(-k.up * dt * 0.9), LONG, WIDE);
    const F = this._framed(), p = this.g.player;
    // the lens closes in on a bird near the middle by itself (never so far that it'd be out of the frame), and opens again
    // to look for the next; W and S have it to themselves for a while
    this.own = k.up ? 3 : (this.own || 0) - dt;
    if (this.own <= 0) {
      const d = F && Math.hypot(F.b.x - p.x, F.b.z - p.z), off = F && Math.abs(wrap(Math.atan2(F.b.x - p.x, F.b.z - p.z) - this.yaw)) * 57.3;
      const to = F ? clamp(Math.max((Math.atan2(F.b.tall, d) * 57.3) / 0.42, (off * 2) / 0.35), LONG, LOOK) : LOOK;
      this.fov += (to - this.fov) * Math.min(1, dt * 1.8);
    }
    // the lens follows the bird up and down by itself; left and right are yours
    const want = F ? Math.atan2(F.b.y + F.b.tall * 0.5 - seaY() - 1.7, Math.hypot(F.b.x - p.x, F.b.z - p.z)) : -0.03;
    this.pitch += (want - this.pitch) * Math.min(1, dt * 2.5);
    this.finder.classList.toggle('sharp', !!F && F.off < 0.4 && F.fill > 0.2);
    this.finder.lastChild.textContent = F ? F.b.K.name : '';
  }

  get panel() {
    const book = this.count, title = `Bird book ${book} of ${KINDS.length}`;
    const rows = [{ label: 'In the book', value: `${this.count} of ${KINDS.length} kinds`, bar: this.count / KINDS.length }]; // (a list stands to the side: the middle's for the birds)
    if (this.up) {
      const F = this._framed(), b = F ? F.b : this._nearest(), q = this.g.player, had = b && this.book[b.K.id];
      if (!b) return { title, rows, big: 'Quiet', sub: 'keep still: they’re on their way' };
      const a = wrap(Math.atan2(b.x - q.x, b.z - q.z) - this.yaw);
      return { title, rows, big: b.K.name, dist: Math.hypot(b.x - q.x, b.z - q.z), bearing: a,
        sub: !F ? `turn ${a > 0 ? 'left' : 'right'} · ${had ? 'already in the book' : 'not in the book yet'}` : b.alarm > 0.5 ? 'it’s seen you' : F.off > 0.6 ? 'nearer the middle' : F.fill < 0.34 || F.off >= 0.4 ? 'the lens is closing in' : 'just right: take it' };
    }
    const b = this._nearest(), p = this.g.player;
    if (!b) return { title, rows, big: 'Quiet', sub: 'they’ll come back' };
    const d = Math.hypot(b.x - p.x, b.z - p.z);
    return { title, rows, big: d < 120 ? b.K.name : 'A bird', low: b.alarm > 0.45, sub: b.alarm > 0.45 ? 'uneasy: stop, or go slower' : this.book[b.K.id] ? 'already in the book' : 'not in the book yet', dist: d, bearing: Math.atan2(b.x - p.x, b.z - p.z) - p.heading };
  }
  get hint() {
    return this.up ? '<kbd>A</kbd> <kbd>D</kbd> turn  <kbd>E</kbd> take the picture  <kbd>W</kbd> <kbd>S</kbd> closer, wider  <kbd>J</kbd> pole somewhere else  <kbd>T</kbd> finish' : '<kbd>E</kbd> raise the camera  <kbd>T</kbd> finish';
  }
  get pose() { const p = this.g.player; return [p.x, 1.2, p.z, p.heading, 0, 0]; }

  camera(cam) {
    if (!this.fovWas) this.fovWas = cam.fov;
    const p = this.g.player, y = seaY() + 1.7 + 0.012 * Math.sin(this.t * 1.3), c = Math.cos(this.pitch);
    cam.position.set(p.x + Math.sin(this.yaw) * 1.2, y, p.z + Math.cos(this.yaw) * 1.2);
    cam.lookAt(cam.position.x + Math.sin(this.yaw) * c, y + Math.sin(this.pitch), cam.position.z + Math.cos(this.yaw) * c);
    if (cam.fov !== this.fov) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }

  over(why) {
    this._lower();
    this.finder.remove();
    for (const b of this.S.birds) { b.mind = null; b.leave = 0; if (b.at !== b.home) { b.at = b.home; b._settle(); } }
    super.over(why);
  }
}

/** from (x, z), the water's edge near it: where they feed */
function edge(x, z) {
  for (let i = 0; i < 24; i++) {
    const s = sdfWorld(x, z);
    if (s > 0.2 && s < 1.1) break;
    const gx = sdfWorld(x + 1, z) - sdfWorld(x - 1, z), gz = sdfWorld(x, z + 1) - sdfWorld(x, z - 1), l = Math.hypot(gx, gz) || 1;
    x -= (gx / l) * (s - 0.6) * 0.8; z -= (gz / l) * (s - 0.6) * 0.8;
  }
  return [x, z];
}

/** one bird: feeding, uneasy, or gone for a while */
class Bird {
  constructor(g, root, at) {
    const K = (this.K = KINDS[at.kind]);
    this.g = g; this.at = this.home = at;
    this.coming = 0; this.leave = 0; // s before it's down (flying in to you); s before it goes, its picture taken
    this.m = birdMesh(K, g);
    this.tall = K.sc * (K.leg + K.neck + 0.42);
    this.alarm = 0; this.gone = 0; this.t = at.a * 9;
    this.mind = null;
    if (K.post) { const b = new MeshBuilder(false); b.cyl(0, 0, -1.6, 1.1, 0.09, 0.08, 7, col('#5a4a3a')); const m = new THREE.Mesh(b.build(), g.boatMat); root.add(m); this.post = m; }
    root.add(this.m);
    this._settle();
  }

  _settle() {
    this.x = this.at.x; this.z = this.at.z; this.y = this.K.post ? 1.1 : 0;
    this.gone = this.coming = 0; this.alarm = 0; this.yaw = this.at.a;
    this.post?.position.set(this.x, 0, this.z);
    this.m.visible = true;
    for (const w of this.m.userData.wings) w.visible = false;
  }

  /** to a new spot, by the punt: there at once, or in on the wing */
  come(at, now) {
    this.at = at;
    this._settle();
    if (now) return;
    this.coming = 3.5;
    for (const w of this.m.userData.wings) w.visible = true;
  }

  _land(dt) {
    this.coming -= dt;
    if (this.coming <= 0) return this._settle();
    const q = this.coming / 3.5, a = this.at.a, m = this.m, f = Math.sin(this.coming * 13) * 0.8;
    m.position.set(this.at.x + Math.sin(a) * 45 * q, (this.K.post ? 1.1 : seaY()) + 14 * q * q, this.at.z + Math.cos(a) * 45 * q);
    m.rotation.set(0, a + Math.PI, 0, 'YXZ'); m.scale.setScalar(this.K.sc); m.visible = true;
    this.x = m.position.x; this.y = m.position.y; this.z = m.position.z;
    m.userData.wings[0].rotation.z = f; m.userData.wings[1].rotation.z = -f;
  }

  update(dt, p) {
    this.t += dt;
    if (this.coming > 0) return this._land(dt);
    if (this.leave > 0 && (this.leave -= dt) <= 0 && !this.gone) return this._off(p, true);
    const d = Math.hypot(this.x - p.x, this.z - p.z), m = this.m;
    if (this.gone) return this._fly(dt, Math.hypot(this.at.x - p.x, this.at.z - p.z));
    m.visible = d < 420;
    // it lets a still boat come to `nerve`; a moving one is noticed from further off, and alarms it faster
    const v = p.speed, near = this.K.nerve * (1 + v * 0.45);
    if (d < near) this.alarm += dt * (0.05 + (1 - d / near) * 0.5 + v * 0.13); else this.alarm = Math.max(0, this.alarm - dt * 0.14);
    if (this.alarm >= 1) return this._off(p);
    const up = this.alarm > 0.45;
    if (up) this.yaw += wrap(Math.atan2(p.x - this.x, p.z - this.z) + 0.9 - this.yaw) * Math.min(1, dt * 3);
    else if (!this.K.post && Math.sin(this.t * 0.37) > 0.6) this.yaw += dt * 0.35 * Math.sin(this.t * 0.11); // (a slow turn, feeding)
    if (!this.K.post) this.y = seaY() - 0.12; // (wading)
    m.position.set(this.x, this.y, this.z);
    // feeding: it dips its bill now and then; uneasy: stock still, stretched up
    const dip = up || this.K.post ? 0 : Math.max(0, Math.sin(this.t * 0.8)) ** 6 * 0.55;
    m.rotation.set(dip, this.yaw, 0, 'YXZ');
    m.scale.setScalar(this.K.sc); if (up) m.scale.y *= 1.08;
  }

  _off(p, quiet = false) {
    this.gone = 0.001;
    this.yaw = Math.atan2(this.x - p.x, this.z - p.z) + Math.sin(this.at.a) * 0.6;
    for (const w of this.m.userData.wings) w.visible = true;
    if (this.mind) this.mind.sound(2);
    if (this.mind && !quiet && Math.hypot(this.x - p.x, this.z - p.z) < 60) this.mind.say(`Off goes the ${this.K.name.toLowerCase()}. Slower, next time`, 1800);
  }

  _fly(dt, d) {
    this.gone += dt;
    const v = 4 + Math.min(9, this.gone * 3), m = this.m;
    this.x += Math.sin(this.yaw) * v * dt; this.z += Math.cos(this.yaw) * v * dt; this.y += dt * Math.min(4, 1 + this.gone * 2);
    m.position.set(this.x, this.y, this.z); m.rotation.set(-0.12, this.yaw, 0, 'YXZ');
    const f = Math.sin(this.gone * 13) * 0.8;
    m.userData.wings[0].rotation.z = f; m.userData.wings[1].rotation.z = -f;
    if (this.gone > 11) m.visible = false;
    if (this.gone > 35 && d > 45 && !this.mind) this._settle(); // (back when you've moved on)
  }
}

/** a bird standing, its feet at the origin, facing +z; its wings are shown when it flies */
function birdMesh(K, g) {
  const b = new MeshBuilder(false), B = col(K.body), K2 = col(K.back), H = col(K.head), L = col(K.legs), Q = col(K.beak), y = K.leg;
  for (const s of [-1, 1]) if (K.leg > 0.05) b.rod([s * 0.05, 0, 0], [s * 0.05, y + 0.06, 0], 0.013, L);
  // the body: an egg laid along z, back a different colour, a tail behind
  const ring = (z, r, up) => Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * 6.283; return [Math.sin(a) * r, y + 0.17 + up + Math.cos(a) * r * 1.05, z]; });
  const R = [[-0.34, 0.015, 0.05], [-0.24, 0.075, 0.03], [-0.08, 0.125, 0], [0.08, 0.12, 0.01], [0.2, 0.07, 0.06], [0.25, 0.03, 0.09]].map((q) => ring(...q));
  for (let i = 0; i < R.length - 1; i++) for (let k = 0; k < 8; k++) { const top = k < 2 || k > 5, a = ((k + 0.5) / 8) * 6.283; b.quad(R[i][k], R[i][k + 1], R[i + 1][k + 1], R[i + 1][k], top ? K2 : k === 2 || k === 5 ? shade(B, 0.95) : B, [Math.sin(a), Math.cos(a), 0]); }
  // the neck in an S, the head, the bill (hook: turned down at its end)
  const n0 = [0, y + 0.24, 0.2], n1 = [0, y + 0.26 + K.neck * 0.55, 0.3], n2 = [0, y + 0.3 + K.neck, 0.24];
  b.rod(n0, n1, 0.036, K.neck > 0.3 ? B : H); b.rod(n1, n2, 0.03, H);
  const hy = n2[1] + 0.02;
  b.dome(0, 0.26, hy - 0.05, 0.062, H, 8, 4, 1.3); b.dome(0, 0.26, hy - 0.05, 0.06, H, 8, 3, -0.6);
  for (const s of [-1, 1]) b.box(s * 0.05 - 0.008, hy, 0.28, s * 0.05 + 0.008, hy + 0.018, 0.3, col('#0b0b0c'));
  const e = [0, hy - (K.hook ? 0.03 : 0.01), 0.3 + K.bill * 0.65];
  b.rod([0, hy - 0.005, 0.3], e, 0.016, Q); b.rod(e, [0, hy - (K.hook ? 0.1 : 0.025), 0.3 + K.bill], 0.01, Q);
  const root = new THREE.Group();
  const m = new THREE.Mesh(b.build(), g.boatMat);
  m.castShadow = true;
  const wings = [-1, 1].map((s) => {
    const w = new MeshBuilder(false);
    w.quad([0, 0, 0.12], [s * 0.42, 0.03, 0.14], [s * 0.42, 0.03, -0.12], [0, 0, -0.16], K2, [0, 1, 0]);
    w.tri([s * 0.42, 0.03, 0.14], [s * 0.8, 0, -0.1], [s * 0.42, 0.03, -0.12], shade(K2, 0.6), [0, 1, 0]);
    const q = new THREE.Mesh(w.build(), g.boatMat);
    q.position.set(s * 0.08, y + 0.26, 0); q.visible = false;
    return q;
  });
  root.add(m, ...wings);
  root.userData.wings = wings;
  return root;
}

/** the birdwatchers' stage: a moored float with a reed-thatched hide on it, a slit to look through, and a board of birds */
function stage(g) {
  const b = new MeshBuilder(false), T = col('#7d6243'), TH = col('#b59a5e');
  for (let k = 0; k < 8; k++) b.box(-3 + k * 0.76, 0.2, -1.6, -2.28 + k * 0.76, 0.42, 1.6, k % 2 ? T : shade(T, 1.14), { bottom: true });
  for (const x of [-2.4, 2.4]) for (const z of [-1.1, 1.1]) b.cyl(x, z, -0.6, 0.2, 0.42, 0.42, 8, col('#4b4438'));
  b.box(-2.8, 0.42, -1.5, 0.8, 1.45, 0.3, T); b.box(-2.8, 1.72, -1.5, 0.8, 2.2, 0.3, T, { bottom: true });
  for (const x of [-2.75, 0.75]) b.box(x - 0.06, 1.45, 0.18, x + 0.06, 1.72, 0.3, T);
  for (const s of [-1, 1]) b.quad([-3.1, 2.05, -0.6 + s * 1.2], [1.1, 2.05, -0.6 + s * 1.2], [1.1, 3.1, -0.6], [-3.1, 3.1, -0.6], s > 0 ? TH : shade(TH, 0.8), [0, 1, s]);
  for (const x of [-3.05, 1.05]) b.tri([x, 2.05, -1.8], [x, 2.05, 0.6], [x, 3.1, -0.6], shade(TH, 0.7), [Math.sign(x), 0, 0]);
  b.rod([1.9, 0.4, 0.6], [1.9, 2.3, 0.6], 0.06, T); b.box(1.25, 1.4, 0.62, 2.55, 2.3, 0.68, col('#efe8d6'), { bottom: true });
  for (let k = 0; k < 6; k++) { const x = 1.42 + (k % 3) * 0.4, y = 1.98 - Math.floor(k / 3) * 0.38; b.box(x, y, 0.68, x + 0.24, y + 0.1, 0.7, col(KINDS[k].back)); b.box(x + 0.17, y + 0.1, 0.68, x + 0.22, y + 0.24, 0.7, col(KINDS[k].head)); }
  const m = new THREE.Mesh(b.build(), g.boatMat);
  m.castShadow = true;
  return m;
}
