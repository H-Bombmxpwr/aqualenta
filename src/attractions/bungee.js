// The grand bridge, off one of its towers: a bungee jump from a platform fifty metres over the water. In the air W makes a
// dive of it (you go deeper) and S spreads you out (you don't go so deep); a good jump just touches the water with its
// fingertips. A little boat goes to and fro underneath with a flag on its mast: jump at the right moment, lean with A/D,
// and you can have that too. E jumps; once you've stopped bouncing, E goes up for another.
//
// Drawn in its own frame: the origin on the water under the platform, +z along the bridge, +x away from it.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { modelGondolier } from '../boats/models.js';
import { modelTopo } from '../boats/workboats.js';
import { bridgeLayout, BW } from '../world/regions/grandBridge.js';
import { Attraction, toWorld, clamp, free, seaY } from './game.js';

export const TOP = 50.5; // m: the ankles, standing on the platform
const CORD = 21, REACH = 2.3; // m: the cord slack; from the ankles to the fingertips
const OUT = 27; // m from the bridge's middle to the platform's end
const RUN = 62, FLAG = 5.4; // m: how far the boat goes each way; its flag, over the water

/** dt s of the jump: s = { y (the ankles), v, stiff }, trim -1 spread .. 1 diving */
export function fall(s, trim, dt) {
  const slack = Math.max(0, TOP - s.y - CORD), c = 0.0045 - 0.0034 * trim;
  s.v += (-9.81 + s.stiff * slack - c * s.v * Math.abs(s.v) - (slack ? 0.12 * s.v : 0)) * dt;
  s.y += s.v * dt;
}
/** what a lowest reach of the fingertips (m over the water) is worth */
export const touched = (low) => (low > 0.3 ? null : low > -0.8 ? 'touch' : 'duck');

export class Bungee extends Attraction {
  static id = 'bungee';
  static kind = 'grandBridge';
  static verb = 'Go up the tower and jump';
  static how = { goal: 'Fifty metres down. Touch the water, and take the flag off the little boat as it passes beneath: jump about 4 s before it’s there.', keys: [
    ['E', 'jump'],
    ['W', 'dive: go deeper'],
    ['S', 'spread out: stay higher'],
    ['A D', 'lean along the bridge, over the boat'],
  ] };

  static place(reg) {
    const u = Math.max(...bridgeLayout(reg).sup.filter((p) => p.tower).map((p) => p.u)), at = (a, b) => toWorld(...reg.f.grid(a, b));
    const [ox, oz] = at(u, OUT), [bx, bz] = at(u, OUT - 10), [x, z] = at(u - 14, OUT + 20), yaw = Math.atan2(ox - bx, oz - bz) - Math.PI / 2; // (+x away from the bridge)
    return { x, z, h: yaw + Math.PI / 2 + Math.PI, ox, oz, yaw };
  }

  static scenery(g, place) {
    const root = new THREE.Group(), mesh = platform(g), boat = flagBoat(g);
    root.add(mesh, boat);
    root.position.set(place.ox, 0, place.oz);
    root.rotation.y = place.yaw;
    g.scene.add(root);
    const S = {
      root, boat, a: 0, z: 0, v: 0,
      update(dt) {
        // to and fro under the platform, turning at each end; it goes on whether you jump or not
        S.a += (dt * 5.2) / RUN;
        const z = Math.sin(S.a) * RUN;
        S.v = Math.cos(S.a) * 5.2; S.z = z;
        boat.position.set(1.2 * Math.sin(S.a * 2.3), seaY() + 0.05 * Math.sin(performance.now() / 700), z);
        const want = S.v > 0 ? 0 : Math.PI, d = Math.atan2(Math.sin(want - boat.rotation.y), Math.cos(want - boat.rotation.y));
        boat.rotation.y += d * Math.min(1, dt * 0.9);
      },
      dispose() { free(root, g); },
    };
    return S;
  }

  /** the jumper, hung by the ankles from the origin, head down (upright while they stand): and the cord up to the platform */
  static prop(g) {
    const b = new MeshBuilder(false), root = new THREE.Group();
    modelGondolier(b);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 5).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0xf0762a }));
    root.add(new THREE.Mesh(b.build(), g.boatMat), cord);
    root.userData.cord = cord;
    return root;
  }
  static posed(p) {
    const c = p.userData.cord;
    c.scale.y = Math.max(0.1, TOP + 1.2 - (p.position.y - seaY()));
    c.quaternion.copy(p.quaternion).invert();
  }
  static heard(g, n, at) { if (n === 1) g.audio.whoosh(at); else g.audio.splash(0, at); }

  constructor(g, place, scenery) {
    super(g, place);
    this.S = scenery;
    this.jumps = 0; this.eur = 0;
    this._stand();
  }

  _stand() {
    this.phase = 'stand'; // 'fall', 'hang'
    this.s = { y: TOP, v: 0, stiff: 1.01 + Math.random() * 0.06 }; // (no two cords quite alike)
    this.side = 0; this.vs = 0; this.low = TOP; this.flip = 0; this.wait = 0; this.wet = false;
    this.S.boat.userData.flag.visible = true;
    this.look = null;
  }

  start() {
    this.prop = Bungee.prop(this.g);
    this.g.scene.add(this.prop);
    this.say('Fifty metres. W dives deeper, S spreads out and stays higher, A and D lean along the bridge. E when you’re ready', 4600);
  }

  press() {
    if (this.phase === 'stand') { this.phase = 'fall'; this.jumps++; this.s.v = 1.4; this.took = false; this.sound(1); }
    else if (this.phase === 'hang') this._stand();
  }

  update(dt, k) {
    const s = this.s, S = this.S;
    if (this.phase !== 'stand') {
      this.flip = Math.min(1, this.flip + dt * 1.5);
      const trim = this.low < TOP - CORD && s.v > 0 ? 0 : clamp(k.up, -1, 1);
      for (let n = 0; n < 4; n++) fall(s, trim, dt / 4);
      // (D: to the right as the camera sees it, which is back along the bridge)
      this.vs += (-k.side * 5 - this.side * 0.7 - this.vs * 0.9) * dt; this.side = clamp(this.side + this.vs * dt, -5, 5);
      const hands = s.y - REACH;
      if (hands < this.low) this.low = hands;
      // (the trophy's won as you touch the water or take the flag, not when the cord's done swinging: you may have left)
      if (hands < 0.3 && !this.wet) { this.wet = true; this.trophy(); this.sound(2); const [x, z] = this._at(0, this.side); this.g.spray.burst(x, z, 0, 0, hands < -0.4 ? 2.4 : 1); }
      const F = S.boat.userData.flag;
      if (!this.took && F.visible && Math.abs(S.z - this.side) < 2 && hands < FLAG + 1 && s.y > FLAG - 1.4) { this.took = true; F.visible = false; this.trophy(); this.g.audio.chime(3); this.say('You’ve got the flag!', 1600); }
      this.wait += dt;
      if (this.phase === 'fall' && this.wait > 8.5) this._score();
    }
    const [x, y, z, yaw, pitch] = this.pose;
    this.prop.position.set(x, y + seaY(), z);
    this.prop.rotation.set(pitch, yaw, 0, 'YXZ');
    Bungee.posed(this.prop);
  }

  _score() {
    this.phase = 'hang';
    const t = touched(this.low), eur = (t === 'touch' ? 80 : t === 'duck' ? 25 : 0) + (this.took ? 120 : 0);
    this.eur += eur;
    const said = [t === 'touch' ? 'Fingertips in the water, not a hair wet' : t === 'duck' ? `Head first and ${(-this.low).toFixed(1)} m under: a ducking` : `${this.low.toFixed(1)} m short of the water`, this.took ? 'and the flag off the boat' : ''].filter(Boolean).join(', ');
    this.say(`${said}.${this.pay(eur)}`, 4600);
    if (t || this.took) this.g.audio.fanfare(true); // (under counts: that’s certainly touching it)
  }

  _at(x, z) { const { ox, oz, yaw } = this.place, c = Math.cos(yaw), s = Math.sin(yaw); return [ox + x * c + z * s, oz - x * s + z * c]; }

  get pose() {
    const [x, z] = this._at(0, this.side * (this.phase === 'stand' ? 0 : 1));
    return [x, this.s.y, z, this.place.yaw + Math.PI / 2, this.flip * Math.PI * 0.97, 0];
  }
  get panel() {
    const S = this.S, to = (S.v > 0 ? -S.z : S.z) / Math.max(1, Math.abs(S.v));
    if (this.phase === 'stand') return { title: 'Bungee jump', big: to > 0 && to < 20 ? `${Math.round(to)} s` : 'Ready', sub: to > 0 && to < 20 ? 'till the flag’s underneath: you’ll take 4' : 'the boat’s on its way round' };
    if (this.phase === 'fall') return { title: 'Bungee jump', big: `${Math.max(0, this.s.y - REACH).toFixed(1)} m`, sub: `lowest ${Math.max(0, this.low).toFixed(1)} m` };
    return { title: 'Bungee jump', big: touched(this.low) === 'touch' ? 'Touched' : this.took ? 'Flag' : `${Math.max(0, this.low).toFixed(1)} m`, sub: `${this.jumps} jump${this.jumps === 1 ? '' : 's'}` };
  }
  get hint() {
    if (this.phase === 'stand') return '<kbd>E</kbd> jump, then: <kbd>W</kbd> dive  <kbd>S</kbd> spread out  <kbd>A</kbd> <kbd>D</kbd> lean  · <kbd>T</kbd> finish';
    if (this.phase === 'hang') return '<kbd>E</kbd> up again for another  <kbd>T</kbd> back to your boat';
    return '<kbd>W</kbd> dive  <kbd>S</kbd> spread out  <kbd>A</kbd> <kbd>D</kbd> lean';
  }

  camera(cam, dt) {
    const y = this.s.y, w = seaY();
    let e, a, k = 3;
    if (this.phase === 'stand') { e = [this._at(5.5, -5), w + TOP + 4.6]; a = [this._at(1, 5), w + TOP - 7]; }
    else { const h = clamp(y, 3, TOP); e = [this._at(9.5, -6), w + Math.max(3.2, h * 0.92 + 1)]; a = [this._at(0, this.side * 0.6), w + h - 2 - Math.min(5, h * 0.12)]; k = 7; }
    this.aimCamera(cam, dt, [e[0][0], e[1], e[0][1]], [a[0][0], a[1], a[0][1]], k);
  }

  over() {
    free(this.prop, this.g);
    this.S.boat.userData.flag.visible = true;
  }
}

/** the platform, out from the tower on a lattice arm, stayed from above; a wind sock */
function platform(g) {
  const b = new MeshBuilder(false), IR = col('#3a4a44'), W = col('#8a6a48'), R = col('#d8442e'), WH = col('#f3efe4'), back = -(OUT - BW - 2.2);
  const y = TOP - 0.1;
  for (const z of [-0.9, 0.9]) { b.rod([back, y - 0.3, z], [1, y - 0.3, z], 0.12, IR); b.rod([back, y - 3.4, z * 0.6], [-1, y - 0.5, z], 0.09, IR); }
  for (let x = back; x < 0; x += 2) { b.rod([x, y - 0.3, -0.9], [x + 2, y - 0.3, 0.9], 0.05, IR); b.box(x, y - 0.18, -0.9, x + 1.9, y - 0.08, 0.9, x % 4 ? W : shade(W, 1.12), { bottom: true }); }
  b.box(-2.4, y - 0.2, -1.8, 0.55, y, 1.8, WH, { bottom: true, top: W });
  b.quad([0.56, y - 0.5, -1.8], [0.56, y - 0.5, 1.8], [0.56, y, 1.8], [0.56, y, -1.8], R, [1, 0, 0]);
  for (const z of [-1.75, 1.75]) { b.rod([-2.4, y + 1.05, z], [0.4, y + 1.05, z], 0.05, R); for (const x of [-2.4, -1, 0.4]) b.rod([x, y, z], [x, y + 1.05, z], 0.05, WH); }
  for (const z of [-0.9, 0.9]) for (let x = back; x < -2.4; x += 3) b.rod([x, y, z], [x, y + 1, z], 0.035, IR);
  for (const z of [-0.9, 0.9]) b.rod([back, y + 1, z], [-2.4, y + 1, z], 0.035, IR);
  // the davit the cord's made fast to
  b.rod([-1.9, y, 1.5], [-1.5, y + 3.4, 1.2], 0.09, IR); b.rod([-1.5, y + 3.4, 1.2], [0.6, y + 3.2, 0], 0.08, IR);
  b.rod([-2.3, y, -1.6], [-2.3, y + 4.4, -1.6], 0.05, WH);
  for (let k = 0; k < 4; k++) b.rod([-2.3 - k * 0.5, y + 4.3 - k * 0.12, -1.6], [-2.8 - k * 0.5, y + 4.18 - k * 0.12, -1.6], 0.3 - k * 0.05, k % 2 ? WH : R);
  const m = new THREE.Mesh(b.build(), g.boatMat);
  m.castShadow = true;
  return m;
}

/** the little boat that goes round underneath, its flag at the masthead */
function flagBoat(g) {
  const b = new MeshBuilder(false), root = new THREE.Group();
  modelTopo(b, { cargo: false });
  b.rod([0, 0.4, 0.4], [0, FLAG + 0.6, 0.4], 0.05, col('#e9e2d0'));
  const f = new THREE.BufferGeometry(), pos = [], cols = [];
  for (let k = 0; k < 5; k++) { // (a gold pennant with a red stripe, waving a little)
    const z = (q) => 0.35 - q * 0.42, x = (q) => 0.12 * Math.sin(q * 1.4), h = (q) => 0.55 * (1 - q * 0.11);
    const Q = [[k, -1], [k + 1, -1], [k + 1, 1], [k, -1], [k + 1, 1], [k, 1]], c = new THREE.Color(k % 2 ? 0xd8283c : 0xffc22e);
    for (const [q, s] of Q) { pos.push(x(q), FLAG + s * h(q), z(q)); cols.push(c.r, c.g, c.b); }
  }
  f.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); f.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const flag = new THREE.Mesh(f, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  root.add(new THREE.Mesh(b.build(), g.boatMat), flag);
  root.userData.flag = flag;
  return root;
}
