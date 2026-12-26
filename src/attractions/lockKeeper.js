// The river's lock, and its keeper's job: boats queue below it to go up and above it to come down. W works the upper gates, S
// the lower ones, E the sluices, that fill the chamber or empty it. Gates only open on level water, and never both pairs.
// Three boats fit at a time: wait for another and the rest wait longer; the quicker a boat's through, the more it pays, and
// one that finds five in the queue turns back.
//
// Places along the river are m from the chamber's middle, + upstream; across it, + to the same side as riverLocks.js.
// The gates themselves are world/regions/riverWorks.js's, worked here by hand.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { hull, modelGondolier } from '../boats/models.js';
import { riverAt, riverHalfWidth, LOCK_HL as HL, LOCK_HW } from '../world/regions/riverLocks.js';
import { Attraction, MEDALS, medalFor, toWorld, clamp, free, seaY } from './game.js';

const TIME = 160; // s
const RISE = 1.2; // m: how much higher the river is above the lock
const FILL = 3.6; // s to fill the chamber or empty it
const LEN = 13, GAP = 14.5, ROOM = 3; // m: a boat, and the length it takes in the chamber; how many fit
const FAR = 190, QUEUE = 5; // m: where they come from; the longest queue anybody will join
const SPEED = 8, SLOW = 7; // m/s: on the river; in and out of the lock
const PROMPT = 38, FAIR = 65; // s from joining the queue to being through, for full pay; for middling
const AT = [10, 16, 22], PAY = [0, 50, 110, 180], EACH = 5; // points for the medals, and what they pay; € a point

const smooth = (k) => { const t = clamp(k, 0, 1); return t * t * (3 - 2 * t); };
/** how high the river stands at rel, with the chamber `level` full: it falls away again far upstream, out of sight */
export function waterAt(rel, level) {
  if (rel < -HL) return 0;
  if (rel < HL) return RISE * level;
  return RISE * (1 - smooth((rel - 120) / 65));
}
/** points for a boat that took t s from joining the queue */
export const fee = (t) => (t < PROMPT ? 3 : t < FAIR ? 2 : 1);

export class LockKeeper extends Attraction {
  static id = 'lockKeeper';
  static kind = 'riverLocks';
  static verb = 'Take over from the lock keeper';
  static how = { goal: 'Let the boats through, up and down. Gates only open on level water, and with the other pair shut. Keep both queues short: they turn back if it’s full.', keys: [
    ['W', 'open or shut the upper gates'],
    ['S', 'open or shut the lower gates'],
    ['E', 'fill the chamber, or empty it'],
  ] };

  static place(reg) {
    const tk = reg.locks[1], P = (rel, across) => { const p = riverAt(reg, tk + rel); return toWorld(p.x - p.tz * across, p.z + p.tx * across); };
    const [ox, oz] = P(0, 0), [ux, uz] = P(5, 0), [x, z] = P(-HL - 58, 6), [nx, nz] = P(-HL - 48, 6);
    return { x, z, h: Math.atan2(nx - x, nz - z), ox, oz, yaw: Math.atan2(ux - ox, uz - oz), P, id: `${reg.id}:L1`, half: (rel) => riverHalfWidth(reg, tk + rel) };
  }

  static scenery(g, place) {
    const root = new THREE.Group(), b = new MeshBuilder(false), at = (rel, across) => { const [x, z] = place.P(rel, across); return [x - place.ox, z - place.oz]; };
    const lamps = [];
    for (const end of [-1, 1]) {
      const [x, z] = at(end * (HL + 0.5), LOCK_HW + 2.2);
      b.cyl(x, z, 2.75, 6.2, 0.12, 0.09, 6, col('#2b2b2b')); b.box(x - 0.42, 6.1, z - 0.42, x + 0.42, 7.1, z + 0.42, col('#f1ede4'));
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), new THREE.MeshBasicMaterial({ color: 0xd83a2a }));
      lamp.position.set(x, 7.45, z); lamps.push({ lamp, end });
    }
    // the keeper by his sluice wheel, at the upper gates
    const [kx, kz] = at(HL - 6, LOCK_HW + 2.4), [wx, wz] = at(HL - 4.6, LOCK_HW + 2);
    b.withPlacement(kx, 2.75, kz, place.yaw, () => modelGondolier(b));
    b.cyl(wx, wz, 2.75, 3.75, 0.14, 0.1, 6, col('#2b2b2b')); b.cyl(wx, wz, 3.75, 3.85, 0.55, 0.55, 12, col('#c8443a'));
    const m = new THREE.Mesh(b.build(), g.boatMat); m.castShadow = true;
    root.add(m, ...lamps.map((q) => q.lamp));
    root.position.set(place.ox, 0, place.oz);
    g.scene.add(root);
    const S = {
      root, held: false,
      update(dt, on) {
        const W = g.riverWorks, V = on ? null : [...g.attractions.shown.values()].find((q) => q.K === LockKeeper && q.prop && Math.hypot(q.prop.position.x - place.ox, q.prop.position.z - place.oz) < 30);
        const want = on ? on.want : V ? { '-1': V.prop.rotation.x, 1: V.prop.rotation.z } : null;
        if (want) { W.hand = { id: place.id, want, mine: !!on }; S.held = true; } else if (S.held) { W.hand = null; S.held = false; }
        const open = W.works.get(place.id)?.open;
        for (const { lamp, end } of lamps) lamp.material.color.setHex(open?.[end] > 0.95 ? 0x3fd873 : 0xd83a2a);
      },
      dispose() { if (S.held) g.riverWorks.hand = null; free(root, g); },
    };
    return S;
  }

  static prop() { return new THREE.Object3D(); } // (the others see the lock's own gates swing: scenery, above)
  static heard(g, n, at) { if (n === 1) g.audio.bump(0.8, at); else if (n === 2) g.audio.splash(0, at); else g.audio.hornAt(at); }

  constructor(g, place, scenery) {
    super(g, place);
    this.S = scenery;
    this.want = { '-1': 0, 1: 0 }; this.level = 0; this.to = 0; // (the chamber: empty, and staying so)
    this.left = TIME; this.points = 0; this.through = 0; this.lost = 0; this.next = 4; this.held = 0;
    this.boats = [];
    this.root = new THREE.Group();
    this.geos = [0, 1, 2].map(riverBoat);
    this.water = g.water.sheetMaterial();
    this.pool = new THREE.Mesh(this._sheet(-HL + 0.2, HL - 0.2, 4, (rel) => Math.min(LOCK_HW + 0.05, place.half(rel)), () => 0), this.water);
    this.reach = new THREE.Mesh(this._sheet(HL - 0.2, FAR + 5, 48, (rel) => place.half(rel) + 1.3, (rel) => waterAt(Math.max(rel, HL), 1)), this.water);
    this.root.add(this.pool, this.reach);
    scenery.root.add(this.root);
    for (const [dir, n] of [[1, 0], [-1, 0], [1, 1]]) this._arrive(dir, HL + 26 + n * 22);
  }

  /** a strip of water along the river, `half(rel)` m to each side, at the heights y(rel) */
  _sheet(r0, r1, n, half, y) {
    const pos = [], idx = [];
    for (let k = 0; k <= n; k++) {
      const rel = r0 + ((r1 - r0) * k) / n;
      for (const s of [-1, 1]) { const [x, z] = this.place.P(rel, s * half(rel)); pos.push(x - this.place.ox, y(rel), z - this.place.oz); }
      if (k) { const a = k * 2 - 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    q.setIndex(idx);
    q.computeVertexNormals();
    if (q.attributes.normal.getY(0) < 0) { q.setIndex(idx.reverse()); q.computeVertexNormals(); }
    return q;
  }

  start() { this.say('W works the upper gates, S the lower, E fills the chamber or empties it. Gates only open on level water. Keep both queues short', 5200); }

  _arrive(dir, from = FAR) {
    if (this.boats.filter((b) => b.dir === dir && !b.in).length >= QUEUE) { this.lost++; this.sound(3); this.say('A boat’s seen the queue and turned back', 1600); return; }
    const m = new THREE.Mesh(this.geos[Math.floor(Math.random() * this.geos.length)], this.g.boatMat);
    m.castShadow = true; m.userData.shared = true;
    this.root.add(m);
    this.boats.push({ dir, s: -from, v: SPEED, t: 0, in: false, slot: 0, m, ph: Math.random() * 6 });
  }

  get swung() { return this.g.riverWorks.works.get(this.place.id)?.open || { '-1': 0, 1: 0 }; }
  /** is there a boat in the gateway at this end? */
  _between(end) { return this.boats.some((b) => Math.abs(b.s * b.dir - end * HL) < 11); }

  /** open or shut the gates at one end, if they'll go */
  gates(end) {
    const name = end > 0 ? 'upper' : 'lower', other = end > 0 ? 'lower' : 'upper';
    if (this.want[end]) {
      if (this._between(end)) return this.say('There’s a boat in the gateway', 1200);
      this.want[end] = 0;
    } else {
      if (this.want[-end] || this.swung[-end] > 0.02) return this.say(`Shut the ${other} gates first`, 1200);
      if (Math.abs(this.level - (end > 0 ? 1 : 0)) > 0.01) return this.say(`The ${name} gates won’t move: ${end > 0 ? 'fill the chamber' : 'empty the chamber'} first`, 1500);
      this.want[end] = 1;
    }
    this.sound(1);
  }

  press() {
    if (this.want[1] || this.want[-1] || this.swung[1] > 0.02 || this.swung[-1] > 0.02) return this.say('Shut the gates first', 1200);
    this.to = this.to ? 0 : 1;
    this.sound(2);
  }

  update(dt, k) {
    this.left -= dt;
    const way = k.up > 0.3 ? 1 : k.up < -0.3 ? -1 : 0;
    if (way && way !== this.held) this.gates(way);
    this.held = way;
    if (this.level !== this.to) {
      this.level = clamp(this.level + Math.sign(this.to - this.level) * (dt / FILL), 0, 1);
      if (Math.random() < dt * 16) { // white water at the sluices: in at the top, or out at the bottom
        const [x, z] = this.place.P(this.to ? HL - 5 : -HL - 4, (Math.random() - 0.5) * 6);
        this.g.spray.burst(x, z, 0, 0, 2.6);
      }
      if (this.level === this.to) this.g.audio.chime(1);
    }
    if ((this.next -= dt) <= 0) { this.next = 6.5 + Math.random() * 3.5; this.last = Math.random() < 0.3 ? this.last || 1 : -(this.last || 1); this._arrive(this.last); }
    this._boats(dt);
    this.root.position.y = seaY();
    this.pool.position.y = RISE * this.level + 0.02; this.pool.visible = this.level > 0.01;
    if (this.left <= 0) this.finish();
  }

  _boats(dt) {
    const open = this.swung, inside = (d) => this.boats.filter((b) => b.dir === d && b.in && b.s < HL + 10);
    for (const dir of [1, -1]) {
      const list = this.boats.filter((b) => b.dir === dir).sort((a, b) => b.s - a.s);
      let n = 0;
      for (const b of list) {
        b.t += dt;
        let to, top = SPEED;
        if (!b.in) {
          // the first in the queue goes in when its gates are right open, the others are all out, and there's room
          const mine = inside(dir);
          if (n === 0 && open[-dir] > 0.97 && this.want[-dir] && b.s > -HL - 40 && !inside(-dir).length && mine.length < ROOM) { b.in = true; b.slot = mine.length; } else to = -(HL + 22) - n * 18;
          n++;
        }
        if (b.in) {
          top = b.s > HL + 16 ? SPEED : SLOW;
          to = open[dir] > 0.97 && this.want[dir] && b.s > -HL + 6 ? FAR + 20 : b.s > HL - 9 ? FAR + 20 : GAP - b.slot * GAP;
          const ahead = list[list.indexOf(b) - 1]; // (and never up the stern of the one in front)
          if (ahead) to = Math.min(to, ahead.s - GAP);
        }
        const want = clamp((to - b.s) * 1.1, 0, top);
        b.v += clamp(want - b.v, -8 * dt, 3 * dt);
        b.s += Math.max(0, Math.min(b.v * dt, Math.max(0, to - b.s)));
        if (b.in && !b.paid && b.s > HL + 12) {
          b.paid = true; this.through++;
          const p = fee(b.t);
          this.points += p; this.g.audio.chime(p); this.reached(this.points, AT);
        }
        this._put(b);
      }
    }
    for (const b of this.boats.filter((q) => q.s > FAR)) { b.m.removeFromParent(); this.boats.splice(this.boats.indexOf(b), 1); }
  }

  /** put a boat's model where it is: keeping to its own side on the river, down the middle in the lock */
  _put(b) {
    const { P, ox, oz } = this.place, spot = (s) => {
      const rel = s * b.dir, side = b.dir > 0 ? -4.5 : rel < 0 ? 1.2 : 4.5;
      return P(rel, side * smooth((Math.abs(rel) - HL - 2) / 14));
    };
    const [x, z] = spot(b.s), [fx, fz] = spot(b.s + 3), [bx, bz] = spot(b.s - 3), rel = b.s * b.dir;
    // (over the sill the boat takes the level it's coming from or going to: they're the same, or the gates would be shut)
    b.m.position.set(x - ox, waterAt(rel, this.level) + 0.03 * Math.sin(this.t * 1.4 + b.ph), z - oz);
    b.m.rotation.y = Math.atan2(fx - bx, fz - bz);
  }

  queue(dir) { return this.boats.filter((b) => b.dir === dir && !b.in && b.v < 2).length; }

  over(why) {
    const p = this.points;
    this.root.removeFromParent();
    this.pool.geometry.dispose(); this.reach.geometry.dispose(); this.water.dispose();
    this.geos.forEach((q) => q.dispose());
    if (why !== 'done') return;
    const n = medalFor(p, AT), [better, top] = this.best(p), eur = this.pay(p * EACH + PAY[n]);
    if (n) { this.trophy(); this.g.audio.fanfare(true); } else this.g.audio.fail();
    this.say(`${this.through} boat${this.through === 1 ? '' : 's'} through${this.lost ? `, ${this.lost} turned back` : ''}: ${p} points${n ? `, ${MEDALS[n - 1]}` : ''}.${eur}${better ? '. Your best shift' : ` (your best: ${top})`}`, 5200);
  }

  get panel() {
    const L = this.level === this.to ? (this.level ? 'full' : 'empty') : this.to ? 'filling' : 'emptying';
    return { title: 'Lock keeper', rows: [this.medals(this.points, AT)], time: Math.max(0, this.left), low: this.left < 15, sub: `waiting: ${this.queue(-1)} above, ${this.queue(1)} below · the chamber’s ${L}` };
  }
  get hint() { return `<kbd>W</kbd> ${this.want[1] ? 'shut' : 'open'} upper gates  <kbd>S</kbd> ${this.want[-1] ? 'shut' : 'open'} lower gates  <kbd>E</kbd> ${this.to ? 'empty' : 'fill'} the chamber  <kbd>T</kbd> back to your boat`; }
  get pose() { return [this.place.ox, 3, this.place.oz, this.place.yaw, this.want[-1], this.want[1]]; }

  camera(cam, dt) {
    // from high over the lower reach, looking upstream: the upper gates at the top of the picture, the lower at the bottom
    const { P } = this.place, [ex, ez] = P(-84, 12), [ax, az] = P(2, 0);
    this.aimCamera(cam, dt, [ex, 52, ez], [ax, 0, az], 2);
  }
}

/** three river boats, 13 m long: a grain barge under its tilt, a market boat stacked with crates, a little passenger launch */
function riverBoat(kind) {
  const b = new MeshBuilder(false), H = [col('#3a2c24'), col('#2f5a4a'), col('#e9e2d0')][kind], S = [col('#c8443a'), col('#e8c547'), col('#2f5d8c')][kind], T = col('#a07a52'), h = 1.15;
  hull(b, {
    L: LEN, stations: 12,
    w: (t) => 1.75 * (t < 0.15 ? 0.7 + t * 2 : t < 0.65 ? 1 : Math.sqrt(Math.max(0, 1 - ((t - 0.65) / 0.35) ** 2.2))),
    h: (t) => h + 0.55 * Math.max(0, (t - 0.72) / 0.28) ** 2 + 0.2 * Math.max(0, 0.15 - t) * 5, k: (t) => -0.45 + 0.9 * Math.max(0, (t - 0.88) / 0.12) ** 2,
    colors: { bottom: col('#5a2f28'), side: H, stripe: S, rim: S, inner: T, floor: shade(T, 0.9), transom: H },
  });
  b.box(-1.4, 0.55, -5.9, 1.4, 0.7, 3.6, T, { top: shade(T, 1.1) });
  if (kind === 0) {
    const C = col('#e3d6b4');
    for (const s of [-1, 1]) { b.quad([s * 1.45, 1.1, -3.2], [s * 1.45, 1.1, 3.6], [s * 0.8, 2.2, 3.6], [s * 0.8, 2.2, -3.2], C, [s, 0.5, 0]); b.quad([s * 0.8, 2.2, -3.2], [s * 0.8, 2.2, 3.6], [0, 2.45, 3.6], [0, 2.45, -3.2], shade(C, 1.05), [s * 0.2, 1, 0]); }
    for (const z of [-3.2, 3.6]) { const f = Math.sign(z); b.quad([-1.45, 0.7, z], [1.45, 0.7, z], [0.8, 2.2, z], [-0.8, 2.2, z], shade(C, 0.82), [0, 0, f]); b.tri([-0.8, 2.2, z], [0.8, 2.2, z], [0, 2.45, z], shade(C, 0.82), [0, 0, f]); }
  } else if (kind === 1) {
    const C = ['#d8642e', '#7fa04a', '#c8443a', '#e8c547'].map(col);
    for (let k = 0; k < 10; k++) { const x = k % 2 ? 0.7 : -0.7, z = -2.6 + Math.floor(k / 2) * 1.35, y = 0.7; b.box(x - 0.6, y, z - 0.55, x + 0.6, y + 0.6, z + 0.55, col('#8a6a48'), { top: C[k % 4] }); }
  } else {
    b.box(-1.3, 0.7, -2.6, 1.3, 1.5, 3, col('#f4f0e4')); b.box(-1.24, 1.5, -2.55, 1.24, 2.2, 2.95, col('#33424c')); b.box(-1.45, 2.2, -2.9, 1.45, 2.32, 3.3, S, { bottom: true });
  }
  b.withPlacement(0, 0.7, -4.9, 0, () => modelGondolier(b));
  return b.build();
}
