// The painted village: take the painter's pots and brushes off the raft, then go up and down the canals in your own boat
// and paint any house that stands on the water: its walls, its shutters, its doors. W/S choose which, A/D the colour, and
// the house takes each coat as you choose it. The village keeps your colours, world by world.
//
// The colours are kept as { world's seed: { 'ci,cj': { house: [walls, shutters, doors] } } } (null: as it was). The
// city's builder is given them with each cell (world/world.js paintOf, world/cell.js), and a cell is built again
// when a house in it is painted.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { modelGondolier } from '../boats/models.js';
import { getSeed } from '../core/rng.js';
import { Attraction, kept, mooring, toWorld, sdfWorld, clamp, free, seaY } from './game.js';

const COLOURS = [
  ['as it was', null], ['cherry red', '#d8283c'], ['coral', '#f07a5a'], ['tangerine', '#f08a24'], ['sunflower', '#f6c524'], ['lemon', '#f3e36a'],
  ['lime', '#9ccc3c'], ['leaf green', '#2f9a52'], ['mint', '#9fdcc0'], ['teal', '#1f9a98'], ['sky blue', '#5fb4ec'], ['cobalt', '#2454c0'], ['navy', '#1d2c5c'],
  ['violet', '#7d48bc'], ['lilac', '#c6a4e2'], ['fuchsia', '#de3c98'], ['candy pink', '#f49cc0'], ['cream', '#f6ecd2'], ['white', '#fbfaf5'], ['slate', '#56616c'],
];
const PARTS = ['The walls', 'The shutters', 'The doors'];
const REACH = 19; // m from a house's front
const LEASH = 750; // m from the raft: past that you've gone home with his brushes

/** the houses painted in cell k of this world, for the builder */
export const paintOf = (k) => kept.get('housePaint')?.[getSeed()]?.[k] || null;

function setPaint(k, house, coat) {
  const all = kept.get('housePaint') || {}, here = (all[getSeed()] ||= {}), cell = (here[k] ||= {});
  if (coat.some(Boolean)) cell[house] = coat; else delete cell[house];
  kept.set('housePaint', all);
}

export class HousePaint extends Attraction {
  static id = 'housePaint';
  static kind = 'paintedVillage';
  static verb = 'Borrow the painter’s pots and brushes';
  hold = false;

  static place(reg) {
    const at = mooring(reg, 0, 30), s = Math.sin(at.h), c = Math.cos(at.h);
    return { ...at, h: at.h + Math.PI / 2, rx: at.x + s * 9, rz: at.z + c * 9, yaw: at.h + Math.PI };
  }

  static scenery(g, place) {
    const root = raft(g);
    root.position.set(place.rx, 0, place.rz);
    root.rotation.y = place.yaw;
    g.scene.add(root);
    return { root, update() { root.position.y = seaY() + 0.02 * Math.sin(performance.now() / 1200); }, dispose() { free(root, g); } };
  }

  /** the painter, brush out, on a plank between two ladders */
  static prop(g) {
    const b = new MeshBuilder(false), T = col('#a87a48');
    b.withPlacement(0, 0, 0, 0, () => modelGondolier(b));
    b.box(-1.5, -0.1, -0.3, 1.5, 0, 0.3, T, { bottom: true });
    for (const s of [-1.35, 1.35]) for (const z of [-0.25, 0.25]) b.rod([s, -4, z * 2.2], [s, 0.4, z], 0.04, shade(T, 0.8));
    b.rod([0.17, 1.3, 0.5], [0.17, 1.45, 0.85], 0.025, T); b.box(0.08, 1.4, 0.82, 0.26, 1.5, 1, col('#f4f1ea'));
    for (const [k, c] of ['#d8283c', '#f6c524', '#2454c0'].entries()) b.cyl(-1.1 + k * 0.32, 0, 0, 0.28, 0.12, 0.12, 9, col(c));
    return new THREE.Mesh(b.build(), g.boatMat);
  }
  static heard(g, n, at) { g.audio.whoosh(at); }

  constructor(g, place) {
    super(g, place);
    this.done = 0;
    this.near = null; // the house you're beside: { k, id, x, z (its front's middle), nx, nz, ux, uz, len, top }
    this.at = null; // ...the one you're painting
    this.part = 0; this.coat = [null, null, null];
    this.held = [0, 0]; this.rep = 0; this.look2 = 0;
  }

  start() {
    this.prop = HousePaint.prop(this.g); this.prop.visible = false;
    this.frame = frameMesh(); this.frame.visible = false;
    this.g.scene.add(this.prop, this.frame);
    this.say('Pots and brushes aboard. Go along the canals and stop by any house on the water: E paints it');
  }

  _find() {
    const p = this.g.player;
    let best = null, bd = REACH;
    this.g.world.near(p.x, p.z, 1, (d, c) => {
      for (const F of d.fronts || []) {
        const [ax, az] = toWorld(...F.a), [bx, bz] = toWorld(...F.b), len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
        const x = (ax + bx) / 2, z = (az + bz) / 2, [ox, oz] = toWorld((F.a[0] + F.b[0]) / 2 + F.n[0], (F.a[1] + F.b[1]) / 2 + F.n[1]), l = Math.hypot(ox - x, oz - z), nx = (ox - x) / l, nz = (oz - z) / l;
        const dx = p.x - x, dz = p.z - z, off = dx * nx + dz * nz;
        if (off < 0) continue; // (behind it)
        const dd = Math.hypot(off, Math.max(0, Math.abs(dx * ux + dz * uz) - len / 2) * 3);
        if (dd < bd) { bd = dd; best = { k: `${c.ci},${c.cj}`, id: F.id, x, z, nx, nz, ux, uz, len, top: F.top }; }
      }
    });
    return best;
  }

  press() {
    const p = this.g.player;
    if (this.at) return this._finish();
    if (!this.near) return this.say('No house within reach of your ladder: go along a canal in the village', 2000);
    if (p.speed > 1.6) return this.say('Stop by the house first', 1500);
    this.at = this.near;
    this.coat = [...(paintOf(this.at.k)?.[this.at.id] || [null, null, null])];
    this.part = 0;
    this.berth = { x: p.x, z: p.z, h: p.heading }; // (the boat waits here, not at the raft)
    p.vx = p.vz = 0;
    this.hold = true;
    this.look = null;
    this.g.audio.chime(1);
    if (!this.done) this.say('Its walls first. A and D change the colour, W and S go on to the shutters and the doors', 3600);
  }

  _finish() {
    const any = this.coat.some(Boolean);
    this.at = null; this.hold = false; this.prop.visible = false;
    this.g.input.resetLever();
    this.g.rig.snap(this.g.player);
    if (!any) return this.say('Left as it was', 1500);
    this.done++;
    this.trophy();
    this.g.audio.fanfare(true);
    this.say(this.done === 1 ? 'A new coat, and the neighbours are leaning out to look. On to the next?' : `${this.done} houses painted so far`, 3200);
  }

  update(dt, k) {
    const p = this.g.player, now = performance.now() / 1000;
    if (!this.at) {
      if ((this.look2 -= dt) < 0) { this.look2 = 0.2; this.near = this._find(); }
      const H = this.near, F = this.frame;
      F.visible = !!H;
      if (H) {
        F.position.set(H.x + H.nx * 0.35, 0.9, H.z + H.nz * 0.35);
        F.rotation.y = Math.atan2(H.nx, H.nz);
        F.scale.set(H.len, H.top - 0.9, 1);
        F.material.opacity = 0.65 + 0.3 * Math.sin(now * 4);
      }
      if (Math.hypot(p.x - this.place.x, p.z - this.place.z) > LEASH) { this.say('The painter whistles for his brushes: they go back to the raft'); this.finish(); }
      return;
    }
    this.frame.visible = false;
    const step = (i, v) => { // one a tap, or a few a second held
      const s = Math.abs(v) > 0.4 ? Math.sign(v) : 0, was = this.held[i];
      this.held[i] = s;
      if (!s || (s === was && (this.rep -= dt) > 0)) return 0;
      this.rep = s !== was ? 0.4 : 0.24;
      return s;
    };
    const a = step(0, k.side), w = step(1, k.up);
    if (w) { this.part = (this.part - w + 3) % 3; this.g.audio.beep(420 + this.part * 90, 0.05); }
    if (a) {
      const i = COLOURS.findIndex(([, c]) => c === this.coat[this.part]);
      this.coat[this.part] = COLOURS[(Math.max(0, i) + a + COLOURS.length) % COLOURS.length][1];
      setPaint(this.at.k, this.at.id, [...this.coat]);
      this.g.world.repaint(this.at.k);
      this.sound(1);
    }
    const P = this.pose, M = this.prop;
    M.visible = true;
    M.position.set(P[0], P[1] + seaY(), P[2]); M.rotation.y = P[3];
  }

  get pose() {
    const H = this.at;
    if (!H) return null;
    const u = H.len / 2 - 1.7, y = [Math.min(H.top - 3.4, 6.4), 4.6, 1.2][this.part];
    return [H.x + H.ux * u + H.nx * 1.1, y, H.z + H.uz * u + H.nz * 1.1, Math.atan2(-H.nx, -H.nz), 0, 0];
  }

  get panel() {
    if (this.at) return { title: PARTS[this.part], big: cap(COLOURS.find(([, c]) => c === this.coat[this.part])?.[0] || 'as it was'), sub: `${this.part + 1} of 3` };
    return { title: 'House painter', big: this.near ? 'A house to paint' : 'Pots and brushes', sub: this.done ? `${this.done} painted` : this.near ? 'the one in the gold frame' : 'go along the village’s canals' };
  }
  get hint() {
    if (this.at) return '<kbd>A</kbd> <kbd>D</kbd> colour  <kbd>W</kbd> <kbd>S</kbd> walls, shutters, doors  <kbd>E</kbd> finished';
    return this.near ? '<kbd>E</kbd> Paint this house  <kbd>T</kbd> give the brushes back' : 'Stop by a house on the water  <kbd>T</kbd> give the brushes back';
  }

  camera(cam, dt) {
    const H = this.at;
    if (!H) return;
    // square on to the house, from as far back over the water as the canal lets it, a little to one side
    let d = 6;
    while (d < 17 && (d < 9 || sdfWorld(H.x + H.nx * (d + 1), H.z + H.nz * (d + 1)) > 0.6)) d += 0.5;
    const y = clamp(H.top * 0.5, 4, 6.5), s = -H.len * 0.18;
    this.aimCamera(cam, dt, [H.x + H.nx * d + H.ux * s, y + 0.8, H.z + H.nz * d + H.uz * s], [H.x, y - 0.4, H.z], 3.2);
  }

  over() { free(this.prop, this.g); free(this.frame, this.g); }
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);

/** a gold frame, one by one, its foot at the origin: stretched round the front of a house */
function frameMesh() {
  const pos = [], t = 0.03, bar = (x0, y0, x1, y1) => pos.push(x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y0, 0, x1, y1, 0, x0, y1, 0);
  bar(-0.5, 0, 0.5, t); bar(-0.5, 1 - t, 0.5, 1); bar(-0.5, 0, -0.5 + t, 1); bar(0.5 - t, 0, 0.5, 1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffb52e, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
}

/** the painter's raft: pots of every colour on a trestle, ladders, splashes all over the boards; its front toward +z */
function raft(g) {
  const b = new MeshBuilder(false), T = col('#8a6a48'), W = col('#f1ede4'), TIN = col('#c4cad0');
  for (let k = 0; k < 9; k++) b.box(-4 + k * 0.89, 0.3, -2, -3.16 + k * 0.89, 0.52, 2, k % 2 ? T : shade(T, 1.14), { bottom: true });
  for (const x of [-3.2, 3.2]) for (const z of [-1.4, 1.4]) b.cyl(x, z, -0.6, 0.3, 0.5, 0.5, 8, col('#4d5a66'));
  b.box(-3, 1.2, -0.9, 1.4, 1.28, 0.2, shade(T, 1.25));
  for (const x of [-2.8, 1.2]) for (const z of [-0.8, 0.1]) b.rod([x, 0.5, z], [x, 1.2, z], 0.05, T);
  const pot = (x, z, y, r, c) => { b.cyl(x, z, y, y + r * 1.7, r, r, 10, TIN, { noTop: true }); b.cyl(x, z, y + r * 1.6, y + r * 1.62, r * 0.96, r * 0.96, 10, c); };
  COLOURS.slice(1).forEach(([, c], k) => { const C = col(c); if (k < 14) pot(-2.75 + (k % 7) * 0.64, k < 7 ? 0 : -0.55, 1.28, 0.2, C); else pot(2.1 + (k % 2) * 0.75, -1.2 + (k - 14) * 0.45, 0.52, 0.3, C); });
  for (let k = 0; k < 16; k++) { const x = -3.7 + ((k * 2.31) % 7.4), z = 0.6 + ((k * 0.77) % 1.3); b.cyl(x, z, 0.52, 0.535, 0.1 + (k % 4) * 0.05, 0.1, 7, col(COLOURS[1 + ((k * 5) % 18)][1])); }
  // two ladders and a sign: a house in five colours
  for (const x of [-2.6, -2]) b.rod([x, 0.5, -1.2], [x, 3.7, -1.9], 0.045, T);
  for (let k = 0; k < 8; k++) b.rod([-2.6, 0.9 + k * 0.38, -1.28 - k * 0.083], [-2, 0.9 + k * 0.38, -1.28 - k * 0.083], 0.03, T);
  b.rod([0.4, 0.5, -1.7], [0.4, 3.9, -1.7], 0.07, T); b.box(-0.7, 2.7, -1.72, 1.5, 3.9, -1.62, W, { bottom: true });
  for (const z of [-1.6, -1.74]) { const n = [0, 0, z > -1.7 ? 1 : -1]; for (let k = 0; k < 5; k++) b.quad([-0.5 + k * 0.38, 2.85, z], [-0.17 + k * 0.38, 2.85, z], [-0.17 + k * 0.38, 3.45 + (k % 2) * 0.2, z], [-0.5 + k * 0.38, 3.45 + (k % 2) * 0.2, z], col(COLOURS[1 + k * 3][1]), n); }
  const m = new THREE.Mesh(b.build(), g.boatMat);
  m.castShadow = true;
  return m;
}
