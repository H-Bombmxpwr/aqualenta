// The painted village: take the painter's pots and brushes off the raft, then go up and down the canals in your own boat
// and paint any house that stands on the water: its walls, its shutters, its doors. W/S choose which, A/D the colour, and
// the house takes each coat as you choose it: at once, straight on to the walls as they stand (_wet), with its shutters and
// doors in a mesh of their own; the block it's in is built again only when you've finished with it. The village keeps your colours, world by world.
//
// The colours are kept as { world's seed: { 'ci,cj': { house: [walls, shutters, doors] } } } (null: as it was). The
// city's builder is given them with each cell (world/world.js paintOf, world/cell.js), and a cell is built again
// when a house in it is painted.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { joinery } from '../world/cell/building.js';
import { modelGondolier } from '../boats/models.js';
import { getSeed } from '../core/rng.js';
import { Attraction, deck, kept, mooring, toWorld, sdfWorld, clamp, free, seaY } from './game.js';

export const COLOURS = [
  ['as it was', null], ['cherry red', '#d8283c'], ['coral', '#f07a5a'], ['tangerine', '#f08a24'], ['sunflower', '#f6c524'], ['lemon', '#f3e36a'],
  ['lime', '#9ccc3c'], ['leaf green', '#2f9a52'], ['mint', '#9fdcc0'], ['teal', '#1f9a98'], ['sky blue', '#5fb4ec'], ['cobalt', '#2454c0'], ['navy', '#1d2c5c'],
  ['violet', '#7d48bc'], ['lilac', '#c6a4e2'], ['fuchsia', '#de3c98'], ['candy pink', '#f49cc0'], ['cream', '#f6ecd2'], ['white', '#fbfaf5'], ['slate', '#56616c'],
];
const PARTS = ['Walls', 'Shutters', 'Doors'];
const REACH = 19; // m from a house's front
const LEASH = 750; // m from the raft: past that you've gone home with his brushes

let wet = null; // the house being painted: { k, id, coat }
/** the houses painted in cell k of this world, for the builder (the one being painted without its shutters and doors: those
 *  are drawn over it for now) */
export function paintOf(k) {
  const all = kept.get('housePaint')?.[getSeed()]?.[k] || null;
  return wet?.k === k ? { ...all, [wet.id]: [wet.coat[0], null, null] } : all;
}

function setPaint(k, house, coat) {
  const all = kept.get('housePaint') || {}, here = (all[getSeed()] ||= {}), cell = (here[k] ||= {});
  if (coat.some(Boolean)) cell[house] = coat; else delete cell[house];
  kept.set('housePaint', all);
}

export class HousePaint extends Attraction {
  static id = 'housePaint';
  static kind = 'paintedVillage';
  static verb = 'Borrow the painter’s pots and brushes';
  static how = { goal: 'Drive along the village’s canals. The house in the gold frame is the one you’d paint: stop by it.', keys: [
    ['E', 'paint that house; then, done with it'],
    ['A D', 'change the colour'],
    ['W S', 'move the painter up and down: top, the walls; half way, the shutters; ground, the doors'],
  ] };
  hold = false;
  /** a house stands painted, in any world (leaving with T used to keep the paint and give no trophy) */
  static owed() { return Object.values(kept.get('housePaint') || {}).some((cells) => Object.values(cells).some((houses) => Object.keys(houses).length)); }

  static place(reg) {
    const at = mooring(reg, 0, 30), s = Math.sin(at.h), c = Math.cos(at.h);
    return { ...at, h: at.h + Math.PI / 2, rx: at.x + s * 9, rz: at.z + c * 9, yaw: at.h + Math.PI };
  }

  static solids(P) { return deck(P.rx, P.rz, P.yaw, 8.2, 4); }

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
    this.look2 = 0;
  }

  start() {
    this.prop = HousePaint.prop(this.g); this.prop.visible = false;
    this.g.scene.add(this.prop);
    this.frame = new Frame(this.g.scene);
    this.say('Pots and brushes aboard. Drive along the village’s canals: the house in the gold frame is the one you’d paint', 4200);
  }

  _find() {
    const p = this.g.player;
    let best = null, bd = REACH;
    this.g.world.near(p.x, p.z, 1, (d, c) => {
      for (const F of d.fronts || []) {
        const [ax, az] = toWorld(...F.a), [bx, bz] = toWorld(...F.b), len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
        const x = (ax + bx) / 2, z = (az + bz) / 2, [ox, oz] = toWorld((F.a[0] + F.b[0]) / 2 + F.n[0], (F.a[1] + F.b[1]) / 2 + F.n[1]);
        const out = (ox - x) * -uz + (oz - z) * ux > 0 ? 1 : -1, nx = -uz * out, nz = ux * out; // (square out from the wall as it stands: the world's warp has bent the grid's own)
        const dx = p.x - x, dz = p.z - z, off = dx * nx + dz * nz;
        if (off < 0) continue; // (behind it)
        const dd = Math.hypot(off, Math.max(0, Math.abs(dx * ux + dz * uz) - len / 2) * 3);
        if (dd < bd) { bd = dd; best = { k: `${c.ci},${c.cj}`, id: F.id, x, z, nx, nz, ux, uz, len, top: F.top, F }; }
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
    wet = { k: this.at.k, id: this.at.id, coat: this.coat };
    if (this.coat[1] || this.coat[2]) this.g.world.repaint(this.at.k); // (its old shutters and doors off)
    this._wet();
    this.part = 0;
    this.berth = { x: p.x, z: p.z, h: p.heading }; // (the boat waits here, not at the raft)
    p.vx = p.vz = 0;
    this.hold = true;
    this.look = null;
    this.g.audio.chime(1);
  }

  /** the coat it has now, on the house as it stands */
  _wet() {
    const { F, k } = this.at, W = this.g.world, wall = W.cells.get(k)?.meshes.find((m) => m.material === W.mats.facade);
    if (wall) {
      const C = wall.geometry.attributes.color, c = this.coat[0] ? col(this.coat[0]) : F.color;
      for (let v = F.skin; v < F.skinEnd; v++) C.setXYZ(v, c[0], c[1], c[2]); // (not its fourth, the shading in its corners)
      C.clearUpdateRanges(); C.addUpdateRange(F.skin * C.itemSize, (F.skinEnd - F.skin) * C.itemSize);
      C.needsUpdate = true;
    }
    this._undress();
    if (!this.coat[1] && !this.coat[2]) return;
    const b = new MeshBuilder();
    joinery(b, F.a, F.b, F.n, F, F.bays, this.coat);
    this.dress = new THREE.Mesh(b.build(), W.mats.plain);
    this.dress.userData.keepMat = true;
    this.g.scene.add(this.dress);
  }
  _undress() { if (this.dress) free(this.dress, this.g); this.dress = null; }

  /** the coat's dry: kept, its trophy won (however you leave: E, or T from up the ladder), and the block built again with
   *  it (its shutters and doors stay drawn over it until it is) */
  _dry() {
    const { k, id } = this.at;
    wet = null;
    setPaint(k, id, [...this.coat]);
    if (this.coat.some(Boolean)) this.trophy();
    this.g.world.repaint(k);
    this.drying = k;
  }

  _finish() {
    const any = this.coat.some(Boolean);
    this._dry();
    this.at = null; this.hold = false; this.prop.visible = false;
    this.g.input.resetLever();
    this.g.rig.snap(this.g.player);
    if (!any) return this.say('Left as it was', 1500);
    this.done++;
    this.g.audio.fanfare(true);
    this.say(this.done === 1 ? 'A new coat, and the neighbours are leaning out to look. On to the next?' : `${this.done} houses painted so far`, 3200);
  }

  update(dt, k) {
    const p = this.g.player, W = this.g.world, pulse = 0.75 + 0.25 * Math.sin(performance.now() / 250);
    if (this.drying) { const c = W.cells.get(this.drying); if (!c || W._built(c, c.detail)) { this.drying = null; if (!this.at) this._undress(); } }
    if (!this.at) {
      if ((this.look2 -= dt) < 0) { this.look2 = 0.2; this.near = this._find(); }
      const H = this.near;
      this.frame.show(H, H && H.F.base, H && H.top, pulse, 0.12);
      if (Math.hypot(p.x - this.place.x, p.z - this.place.z) > LEASH) { this.say('The painter whistles for his brushes: they go back to the raft'); this.finish(); }
      return;
    }
    const F = this.at.F, a = this.steps(dt, 0, k), w = this.steps(dt, 1, k);
    if (w) { this.part = (this.part - w + 9) % 3; this.g.audio.beep(420 + this.part * 90, 0.05); }
    if (a) {
      const i = COLOURS.findIndex(([, c]) => c === this.coat[this.part]);
      this.coat[this.part] = COLOURS[(Math.max(0, i) + a + COLOURS.length * 8) % COLOURS.length][1];
      this._wet();
      this.sound(1);
    }
    // the frame's round the part in hand: the whole front, the floors with shutters, the ground floor
    this.frame.show(this.at, this.part === 1 ? F.mid : F.base, this.part === 2 ? F.mid : F.top, 0.7 * pulse, 0);
    const P = this.pose, M = this.prop;
    M.visible = true;
    M.position.set(P[0], P[1] + seaY(), P[2]); M.rotation.y = P[3];
  }

  get pose() {
    const H = this.at;
    if (!H) return null;
    const u = H.len / 2 - 1.7, y = [Math.min(H.top - 3.4, 6.4), 4.6, 1.2][this.part];
    return [H.x + H.ux * u + H.nx * 1.1, y - seaY(), H.z + H.uz * u + H.nz * 1.1, Math.atan2(-H.nx, -H.nz), 0, 0];
  }

  get panel() {
    const named = (c) => cap(COLOURS.find(([, q]) => q === c)?.[0] || 'as it was');
    if (this.at) return {
      title: 'House painter', big: named(this.coat[this.part]), sub: ['at the top of the ladder: S for the shutters', 'half way up: W the walls, S the doors', 'on the ground: W for the shutters'][this.part],
      rows: PARTS.map((label, i) => ({ label, value: named(this.coat[i]), on: i === this.part, dot: this.coat[i] || 'transparent' })),
    };
    return { title: 'House painter', big: this.near ? 'Paint this house?' : 'Find a house', sub: this.near ? 'the one in the gold frame: stop, then E' : 'go along the village’s canals, close to the houses' };
  }
  get hint() {
    if (this.at) return '<kbd>A</kbd> <kbd>D</kbd> change colour  <kbd>W</kbd> <kbd>S</kbd> walls, shutters, doors  <kbd>E</kbd> done with this house';
    return this.near ? '<kbd>E</kbd> paint this house  <kbd>T</kbd> finish' : 'Go up close to a house on the water  <kbd>T</kbd> finish';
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

  over() {
    if (this.at) this._dry();
    this._undress();
    free(this.prop, this.g); free(this.frame.root, this.g);
  }
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);

/** a gold frame round the front of a house, or some floors of it: laid along its wall as it stands (which the world's warp may
 *  bow), a little out from it, and drawn over whatever's on it */
class Frame {
  constructor(scene) {
    const mesh = () => { const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xffb52e, transparent: true, side: THREE.DoubleSide, depthWrite: false, depthTest: false, fog: false })); m.frustumCulled = false; return m; };
    this.root = new THREE.Group();
    this.edge = mesh(); this.pane = mesh();
    this.root.add(this.pane, this.edge);
    this.root.renderOrder = 6;
    scene.add(this.root);
  }

  /** H: the house (null: hide it), y0 to y1 of it; how bright its edge and the pane inside it are */
  show(H, y0, y1, edge, pane) {
    this.root.visible = !!H;
    if (!H) return;
    this.edge.material.opacity = edge; this.pane.material.opacity = pane; this.pane.visible = pane > 0;
    const key = `${H.k} ${H.id} ${y0} ${y1}`;
    if (key === this.key) return;
    this.key = key;
    const { a, b } = H.F, n = Math.ceil(H.len / 2), t = 0.2 / H.len, out = 0.25;
    const at = (q) => { const [x, z] = toWorld(a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q); return [x + H.nx * out, z + H.nz * out]; };
    const strip = (pos, q0, q1, lo, hi) => { const [x, z] = at(q0), [X, Z] = at(q1); pos.push(x, lo, z, X, lo, Z, X, hi, Z, x, lo, z, X, hi, Z, x, hi, z); };
    const E = [], P = [];
    for (let k = 0; k < n; k++) { strip(E, k / n, (k + 1) / n, y0, y0 + 0.2); strip(E, k / n, (k + 1) / n, y1 - 0.2, y1); strip(P, k / n, (k + 1) / n, y0, y1); }
    strip(E, 0, t, y0, y1); strip(E, 1 - t, 1, y0, y1);
    for (const [m, pos] of [[this.edge, E], [this.pane, P]]) { m.geometry.dispose(); m.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); }
  }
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
