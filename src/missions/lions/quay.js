// The Lion Quay: where every voyage starts, and where the lions are brought home to. A horseshoe of white stone standing
// in open water off the city, the same in every world, with a plinth for each bronze lion; you start inside it, facing
// out through its mouth to the city. Come back with lions you've found and they're set on their plinths, one by one.
// In a shared world it shows the opener's lions. It stands in the water by itself, so no canal, house or quay of the
// city is any different for it.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../../world/meshbuilder.js';
import { S, toGrid, sdfWorld, cellOpen, lighthouseCell, findStart } from '../../world/layout.js';
import { inRegionLagoon } from '../../world/regions/index.js';
import { seabedDepth } from '../../world/below/seabed.js';
import { lampGlowMesh, trackLampGroup } from '../../environment/nightLights.js';
import { EXTRA_OBSTACLES } from '../../physics/extras.js';
import { getSeed } from '../../core/rng.js';
import { CORE, N_LIONS } from './places.js';

const IN = 13, OUT = 18, DECK = 1.35; // m: the horseshoe's inner and outer edge, and its deck (over the highest tide)
const MOUTH = 1.08; // rad either side of the way out: open water
const ROOM = 44; // m of clear water its middle needs
const PLINTH_R = 15.4, PLINTH_TOP = DECK + 1.25, LION = 1.25;
const HOME_R = 45; // m: this near with lions you've found, they're set on their plinths
const SET_EVERY = 0.8; // s between one and the next
/** plinth k's angle round the horseshoe, from the way out */
const angle = (k) => MOUTH + 0.16 + ((Math.PI - MOUTH - 0.16) * 2 * k) / (N_LIONS - 1);

let memo = null;
/** where this world's stands: { x, z, yaw (the way out) }, the nearest roomy water by the city to where the world
 *  starts, its mouth towards the city; null if there's none within reach */
export function quaySite() {
  if (memo && memo.seed === getSeed()) return memo.site;
  memo = { seed: getSeed(), site: null };
  const s = findStart();
  for (let r = 0; r < 2400 && !memo.site; r += 12) {
    const n = Math.max(1, Math.round((r * Math.PI * 2) / 12));
    for (let k = 0; k < n && !memo.site; k++) {
      const a = (k / n) * Math.PI * 2, x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r;
      if (sdfWorld(x, z) < ROOM || !roomy(x, z)) continue;
      memo.site = { x, z, yaw: Math.atan2(s.x - x, s.z - z) };
    }
  }
  return memo.site;
}
/** a route ([[x, z], ...]) kept clear of the quay's stone: out and in by its mouth, and round it, not through it */
export function roundQuay(path, at = quaySite()) {
  if (!at || !path) return path;
  const sin = Math.sin(at.yaw), cos = Math.cos(at.yaw), R = 30, CLEAR = 23; // m: the way round it, and what counts as clear
  // (in its own frame: the mouth is towards +z, an angle is from there towards +x)
  const own = path.map(([x, z]) => [(x - at.x) * cos - (z - at.z) * sin, (x - at.x) * sin + (z - at.z) * cos]);
  const polar = (a, r) => [Math.sin(a) * r, Math.cos(a) * r], len = (p) => Math.hypot(p[0], p[1]), inside = (p) => len(p) < OUT;
  const near = (p, q) => {
    const dx = q[0] - p[0], dz = q[1] - p[1], t = Math.max(0, Math.min(1, -(p[0] * dx + p[1] * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(p[0] + dx * t, p[1] + dz * t);
  };
  const out = [own[0]];
  const to = (q) => {
    const p = out[out.length - 1];
    if (near(p, q) < Math.min(CLEAR, len(p) - 0.1, len(q) - 0.1)) {
      // off along a tangent, round the shorter way, and on along another
      const a = Math.atan2(p[0], p[1]), full = Math.PI * 2, turn = (((Math.atan2(q[0], q[1]) - a) % full) + full) % full;
      const off = Math.acos(Math.min(1, R / len(p))), end = Math.acos(Math.min(1, R / len(q)));
      const s = turn <= Math.PI ? 1 : -1, sweep = Math.max(0, (s > 0 ? turn : full - turn) - off - end), n = Math.max(1, Math.ceil(sweep / 0.35));
      for (let k = 0; k <= n; k++) out.push(polar(a + s * (off + (sweep * k) / n), R));
    }
    out.push(q);
  };
  for (let i = 1; i < own.length; i++) {
    const p = own[i - 1], q = own[i];
    if (inside(p) && inside(q)) { out.push(q); continue; }
    if (inside(p)) out.push([0, R]);
    if (inside(q)) { to([0, R]); out.push(q); } else to(q);
  }
  return out.length === own.length ? path : out.map(([x, z]) => [at.x + x * cos + z * sin, at.z - x * sin + z * cos]);
}
/** by the city (a cell of it next door, so no marked channel runs here), with no lighthouse or other place near */
function roomy(x, z) {
  const [gx, gz] = toGrid(x, z), ci = Math.floor(gx / S), cj = Math.floor(gz / S);
  let city = false;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    if (lighthouseCell(ci + a, cj + b)) return false;
    if (!cellOpen(ci + a, cj + b)) city = true;
  }
  return city && !inRegionLagoon(gx, gz, 40);
}

/** a curved block of stone from angle a0 to a1 (from +z towards +x), r0 to r1 out, y0 to y1 up */
function arc(b, a0, a1, r0, r1, y0, y1, color, top = color, n = 28) {
  const at = (r, a, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
  for (let k = 0; k < n; k++) {
    const p = a0 + ((a1 - a0) * k) / n, q = a0 + ((a1 - a0) * (k + 1)) / n, m = (p + q) / 2, out = [Math.sin(m), 0, Math.cos(m)];
    b.quad(at(r0, p, y1), at(r1, p, y1), at(r1, q, y1), at(r0, q, y1), top, [0, 1, 0]);
    b.quad(at(r1, p, y0), at(r1, q, y0), at(r1, q, y1), at(r1, p, y1), color, out);
    b.quad(at(r0, p, y0), at(r0, q, y0), at(r0, q, y1), at(r0, p, y1), color, [-out[0], 0, -out[2]]);
  }
  for (const [a, sg] of [[a0, -1], [a1, 1]]) b.quad(at(r0, a, y0), at(r1, a, y0), at(r1, a, y1), at(r0, a, y1), color, [Math.cos(a) * sg, 0, -Math.sin(a) * sg]);
}

/** the quay, its mouth towards +z, standing on the bottom `depth` m down; and where its lamps are */
function modelQuay(b, depth) {
  const stone = col('#e9dfca'), paving = col('#d9ccb2'), wet = col('#8d8a74'), brass = col('#d8ac3e'), iron = col('#2b2622'), red = col('#8e1c22');
  const a0 = MOUTH, a1 = Math.PI * 2 - MOUTH, lamps = [];
  arc(b, a0, a1, IN, OUT, -depth - 0.5, 0.35, wet);
  arc(b, a0, a1, IN, OUT, 0.35, DECK, stone, paving);
  arc(b, a0, a1, IN - 0.7, IN, -1.5, 0.75, shade(stone, 0.9)); // a landing step all along the inside
  arc(b, a0, a1, OUT - 0.45, OUT, DECK, DECK + 0.8, shade(stone, 0.95), stone); // the parapet on the lagoon side
  for (let k = 0; k < N_LIONS; k++) {
    const a = angle(k), x = Math.sin(a), z = Math.cos(a);
    b.withPlacement(x * PLINTH_R, DECK, z * PLINTH_R, a + Math.PI, () => {
      b.box(-0.95, 0, -0.95, 0.95, 0.2, 0.95, shade(stone, 0.85));
      b.box(-0.72, 0.2, -0.72, 0.72, 1.08, 0.72, stone);
      b.box(-0.85, 1.08, -0.85, 0.85, PLINTH_TOP - DECK, 0.85, shade(stone, 1.05));
      b.box(-0.45, 0.45, 0.72, 0.45, 0.85, 0.75, brass); // its name plate
    });
    // between each two: a clipped bay tree in a tub, or a lamp
    if (k === N_LIONS - 1) continue;
    const m = (a + angle(k + 1)) / 2, tx = Math.sin(m) * (OUT - 1.3), tz = Math.cos(m) * (OUT - 1.3);
    if (k % 4 === 1) {
      b.cyl(tx, tz, DECK, DECK + 3.6, 0.09, 0.06, 6, iron);
      b.box(tx - 0.2, DECK + 3.6, tz - 0.2, tx + 0.2, DECK + 4.1, tz + 0.2, col('#ffd98a'));
      b.box(tx - 0.26, DECK + 4.1, tz - 0.26, tx + 0.26, DECK + 4.2, tz + 0.26, iron);
      lamps.push({ x: tx, y: DECK + 4, z: tz, nx: -Math.sin(m), nz: -Math.cos(m), ground: 3 });
    } else {
      b.cyl(tx, tz, DECK, DECK + 0.55, 0.36, 0.46, 8, col('#a4522e'));
      b.cyl(tx, tz, DECK + 0.55, DECK + 1.1, 0.07, 0.07, 5, col('#5b4330'));
      b.cyl(tx, tz, DECK + 1.1, DECK + 2.5, 0.62, 0.12, 8, col(k % 2 ? '#3f6b3a' : '#4a7741'));
    }
  }
  // at each side of the mouth a pillar with a lantern, and at the back a tall mast with a crimson flag
  for (const a of [a0 + 0.06, a1 - 0.06]) {
    const x = Math.sin(a) * PLINTH_R, z = Math.cos(a) * PLINTH_R;
    b.cyl(x, z, DECK, DECK + 0.4, 0.8, 0.8, 8, shade(stone, 0.9));
    b.cyl(x, z, DECK + 0.4, DECK + 4.6, 0.5, 0.42, 10, stone);
    b.cyl(x, z, DECK + 4.6, DECK + 4.95, 0.45, 0.72, 10, shade(stone, 1.05));
    b.box(x - 0.3, DECK + 4.95, z - 0.3, x + 0.3, DECK + 5.7, z + 0.3, col('#ffd98a'));
    b.cyl(x, z, DECK + 5.7, DECK + 6.2, 0.46, 0.05, 8, brass);
    lamps.push({ x, y: DECK + 5.4, z, nx: -Math.sin(a), nz: -Math.cos(a), ground: 0 });
  }
  const mz = -(OUT - 0.9);
  b.cyl(0, mz, DECK, DECK + 1, 0.6, 0.45, 8, stone);
  b.cyl(0, mz, DECK + 1, 15, 0.14, 0.07, 6, col('#6b4a30'));
  b.box(-0.18, 14.9, mz - 0.18, 0.18, 15.25, mz + 0.18, brass);
  for (const s of [-1, 1]) {
    const z = mz + s * 0.02, g = mz + s * 0.08;
    b.quad([0.1, 11.2, z], [5.2, 10.7, z], [5.2, 14.1, z], [0.1, 14.6, z], red, [0, 0, s]);
    b.quad([2.65, 11.4, g], [4, 12.6, g], [2.65, 13.9, g], [1.3, 12.7, g], brass, [0, 0, s]); // a gold lozenge on it
  }
  return lamps;
}

export class LionQuay {
  /** lions: the collection it shows (index.js), for its shapes, its save and its hooks */
  constructor(lions) {
    this.L = lions;
    this.root = new THREE.Group();
    lions.group.add(this.root);
    this.solids = [];
    this.wait = 0;
    this.flash = 0;
    this.glow = new THREE.Sprite(lions.haloMat.clone()); // a flash of gold over each as it's set down
    this.glow.visible = false;
    this.m = new THREE.Matrix4();
  }

  /** stand it in the world whose seed is set */
  setup() {
    this.clear();
    const at = this.site = quaySite();
    if (!at) return;
    const b = new MeshBuilder(false), lamps = modelQuay(b, seabedDepth(at.x, at.z));
    const { mat, geos } = this.L, sin = Math.sin(at.yaw), cos = Math.cos(at.yaw);
    const quay = new THREE.Mesh(b.build(), mat);
    quay.castShadow = quay.receiveShadow = true;
    this.statues = new THREE.InstancedMesh(geos.statue, mat, N_LIONS);
    this.statues.castShadow = true;
    this.statues.frustumCulled = false; // (its bounds are one lion's)
    this.lamps = lampGlowMesh(lamps);
    if (this.lamps) {
      // (its own matrix: the pools of light lie on a city pavement's height, and this deck is higher)
      this.lamps.matrix.makeTranslation(0, DECK - 0.8, 0);
      trackLampGroup(this.lamps, true);
      this.root.add(this.lamps);
    }
    this.root.position.set(at.x, 0, at.z);
    this.root.rotation.y = at.yaw;
    this.root.add(quay, this.statues, this.glow);
    this.quay = quay;
    this.shown = null;
    // what a boat bumps into: a row of round stones all along it
    for (let a = MOUTH + 0.1; a <= Math.PI * 2 - MOUTH - 0.1 + 1e-6; a += 0.13) {
      const x = Math.sin(a) * 15.2, z = Math.cos(a) * 15.2;
      this.solids.push({ x: at.x + x * cos + z * sin, z: at.z - x * sin + z * cos, r: 2.8, m: Infinity });
    }
    EXTRA_OBSTACLES.push(...this.solids);
  }

  clear() {
    for (const o of this.solids.splice(0)) EXTRA_OBSTACLES.splice(EXTRA_OBSTACLES.indexOf(o), 1);
    if (this.lamps) { trackLampGroup(this.lamps, false); this.lamps.traverse((o) => o.geometry && o.geometry.dispose()); this.lamps = null; }
    if (this.quay) { this.quay.geometry.dispose(); this.statues.dispose(); this.quay = null; }
    this.root.clear();
  }

  /** where a boat `length` m long lies in it, facing out: { x, z, heading }, or null */
  berth(length) {
    if (!this.site) return null;
    const { x, z, yaw } = this.site, on = Math.max(-5, length / 2 - 11); // (its stern clear of the landing step)
    return { x: x + Math.sin(yaw) * on, z: z + Math.cos(yaw) * on, heading: yaw };
  }

  /** how far off it is (Infinity: this world has none) */
  dist(x, z) { return this.site ? Math.hypot(this.site.x - x, this.site.z - z) : Infinity; }

  /** your own lions on their plinths, one bit each: what a shared world's other players are sent */
  get mask() { return CORE.reduce((m, c, k) => (this.home.includes(c.id) ? m | (1 << k) : m), 0); }
  /** the lions brought home, by id (saved); one you no longer have (a cheat) isn't there either */
  get home() { return (this.L.data.home || []).filter((id) => this.L.data.core.includes(id)); }

  /** others: the opener's mask in someone else's world, or null for your own */
  update(dt, player, others = null) {
    if (!this.site) return;
    if (others == null) this._bring(dt, player);
    const mask = others ?? this.mask;
    if (mask !== this.shown) this._show(mask);
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt / 1.4);
      this.glow.visible = this.flash > 0;
      this.glow.material.opacity = this.flash;
      this.glow.scale.setScalar(4 + (1 - this.flash) * 9);
    }
  }

  /** back with lions that aren't on their plinths yet: down they go */
  _bring(dt, player) {
    const { core } = this.L.data;
    if ((this.wait -= dt) > 0 || (player.lift || 0) > 12 || this.dist(player.x, player.z) > HOME_R) return;
    const home = this.home, id = core.find((q) => !home.includes(q));
    if (!id) return;
    home.push(id);
    this.L.data.home = home;
    this.L._save();
    this.wait = SET_EVERY;
    const k = CORE.findIndex((c) => c.id === id), a = angle(k), { ui, audio } = this.L.h;
    this.glow.position.set(Math.sin(a) * PLINTH_R, PLINTH_TOP + 1, Math.cos(a) * PLINTH_R);
    this.flash = 1;
    audio.chime(2);
    if (home.length === core.length) ui.toast(home.length === N_LIONS ? 'Every lion is home' : `${CORE[k].name} on its plinth: ${home.length} of ${N_LIONS} home`, 4000);
  }

  _show(mask) {
    this.shown = mask;
    let n = 0;
    for (let k = 0; k < N_LIONS; k++) {
      if (!(mask & (1 << k))) continue;
      const a = angle(k);
      this.m.makeRotationY(a + Math.PI).scale(new THREE.Vector3(LION, LION, LION)).setPosition(Math.sin(a) * PLINTH_R, PLINTH_TOP, Math.cos(a) * PLINTH_R);
      this.statues.setMatrixAt(n++, this.m);
    }
    this.statues.count = n;
    this.statues.instanceMatrix.needsUpdate = true;
  }

  get markers() { return this.site ? [{ x: this.site.x, z: this.site.z, kind: 'lionQuay' }] : []; }
}
