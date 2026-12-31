// The fishing boat: a hidden boat (L, then 6), an old wooden shark-fishing boat after the one in the 1975 shark
// film, with a cinematic scene of its own (easter/sharkAttack.js). A 12.8 m white hull with red bottom paint, a
// long plank pulpit off the bow, a wheelhouse amidships with a flying bridge on top and a ladder up, a mast with
// a spotting platform and a boom, a fighting chair on the low open deck aft, and yellow barrels by the transom.
// Here too: the great white shark (modelShark) and a yellow barrel (barrelGeo), for its quirk (SharkBait, E: chum
// the water, and when the fin comes round, a harpoon with a barrel on the line) and for the scene.
import * as THREE from 'three';
import { hull } from './models.js';
import { col, MeshBuilder } from '../world/meshbuilder.js';
import { TIDE } from '../environment/tide.js';
import { sdfWorld } from '../world/layout.js';

export const FISHING = { L: 12.8, beam: 3.9 };
const GUN = 1.35; // the gunwale over the water

export function modelFishingBoat(b) {
  const L = FISHING.L, HB = FISHING.beam / 2;
  const white = col('#ece9e0'), red = col('#7c2b22'), trim = col('#2d4a5a'), wood = col('#8a6a48'), dark = col('#2a2a2a');
  const cream = col('#e3dcc8'), glass = col('#26313a'), roof = col('#c9c2b0'), rope = col('#bfb59c'), yellow = col('#e5b821');
  const steel = col('#8b9094');
  const W = (t) => (t < 0.08 ? HB * (0.86 + t * 1.75) : t < 0.55 ? HB : HB * Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2)));
  const H = (t) => GUN + 0.55 * Math.max(0, (t - 0.45) / 0.55) ** 1.6; // the sheer rising to a high bow
  hull(b, {
    L, stations: 18, w: W, h: H,
    k: (t) => -0.95 + 0.8 * Math.max(0, (t - 0.8) / 0.2) ** 2,
    stripeH: 0.16,
    colors: { bottom: red, side: white, stripe: trim, rim: wood, inner: cream, floor: wood, transom: white },
  });
  const wAt = (z) => W(Math.max(0, Math.min(1, (z + L / 2) / L)));
  // the cockpit's deck aft, low; a foredeck forward following the sheer
  b.box(-HB + 0.2, 0.35, -L / 2 + 0.2, HB - 0.2, 0.45, -0.8, wood);
  for (let z = 2.6; z < L / 2 - 0.05; z += 0.5) {
    const z1 = Math.min(L / 2, z + 0.5), w0 = Math.max(0.03, wAt(z) - 0.05), w1 = Math.max(0.03, wAt(z1) - 0.05);
    const y0 = H((z + L / 2) / L) - 0.05, y1 = H((z1 + L / 2) / L) - 0.05;
    b.quad([-w0, y0, z], [w0, y0, z], [w1, y1, z1], [-w1, y1, z1], white, [0, 1, 0]);
  }
  // the wheelhouse: cream sides, a band of windows, a roof over it all
  const C0 = -0.8, C1 = 2.8, CY = GUN + 1.55;
  b.box(-1.45, 0.45, C0, 1.45, GUN + 0.7, C1, cream);
  b.box(-1.46, GUN + 0.7, C0 + 0.2, 1.46, CY - 0.15, C1 - 0.1, glass);
  for (let z = C0 + 0.9; z < C1 - 0.4; z += 0.9) for (const sg of [-1, 1]) b.box(sg * 1.47 - 0.05, GUN + 0.7, z, sg * 1.47 + 0.05, CY - 0.15, z + 0.12, cream);
  b.box(-1.45, CY - 0.15, C0, 1.45, CY, C1, cream);
  b.box(-1.65, CY, C0 - 0.4, 1.65, CY + 0.12, C1 + 0.2, roof);
  // the flying bridge on its roof: a rail round it, a wheel, and the ladder up from the deck aft
  const FY = CY + 0.12;
  for (const sg of [-1, 1]) b.rod([sg * 1.5, FY + 0.95, C0 - 0.2], [sg * 1.5, FY + 0.95, C1], 0.035, steel);
  b.rod([-1.5, FY + 0.95, C1], [1.5, FY + 0.95, C1], 0.035, steel);
  for (const [x, z] of [[-1.5, C0 - 0.2], [1.5, C0 - 0.2], [-1.5, C1], [1.5, C1], [-1.5, 1], [1.5, 1]]) b.rod([x, FY, z], [x, FY + 0.95, z], 0.03, steel);
  b.box(-0.55, FY, C1 - 0.9, 0.55, FY + 0.85, C1 - 0.6, wood); // the console
  b.cyl(0.25, C1 - 0.95, FY + 0.85, FY + 0.9, 0.24, 0.24, 10, dark);
  for (let y = 0.5; y < FY; y += 0.35) b.rod([-0.35, y, C0 - 0.5 - y * 0.12], [0.35, y, C0 - 0.5 - y * 0.12], 0.025, steel);
  for (const sg of [-1, 1]) b.rod([sg * 0.35, 0.45, C0 - 0.55], [sg * 0.35, FY + 0.6, C0 - 0.5 - FY * 0.12], 0.03, steel);
  // the mast, just ahead of the wheelhouse: a spotting platform up it, its boom swung aft over the deck
  const MZ = C1 + 0.5, MH = 9.5;
  b.rod([0, GUN + 0.3, MZ], [0, MH, MZ], 0.09, wood);
  b.box(-0.5, 6.4, MZ - 0.5, 0.5, 6.5, MZ + 0.5, wood);
  for (const sg of [-1, 1]) b.rod([sg * 0.5, 6.5, MZ], [sg * 0.5, 7.3, MZ], 0.025, steel);
  b.rod([0, 2.6, MZ - 0.1], [0.4, 4.9, -3.8], 0.07, wood); // the boom
  for (const sg of [-1, 1]) b.rod([0, MH - 0.2, MZ], [sg * (HB - 0.1), GUN + 0.3, MZ - 0.8], 0.018, rope); // the shrouds
  b.rod([0, MH - 0.2, MZ], [0, H(1) + 0.1, L / 2 + 2.6], 0.018, rope); // and the forestay, to the end of the pulpit
  // the pulpit: a long plank off the bow, a rail round its end
  const PZ = L / 2 + 3.0, PY = H(1) - 0.05;
  b.box(-0.28, PY, L / 2 - 1.4, 0.28, PY + 0.08, PZ, wood);
  for (const sg of [-1, 1]) {
    b.rod([sg * 0.4, PY + 0.95, L / 2 - 0.4], [sg * 0.4, PY + 0.95, PZ - 0.15], 0.03, steel);
    for (const z of [L / 2 - 0.4, L / 2 + 1.2, PZ - 0.15]) b.rod([sg * 0.3, PY, z], [sg * 0.4, PY + 0.95, z], 0.025, steel);
  }
  b.rod([-0.4, PY + 0.95, PZ - 0.15], [0.4, PY + 0.95, PZ - 0.15], 0.03, steel);
  // aft: the fighting chair on its post, a gin pole, and the yellow barrels by the transom
  b.cyl(0, -3.6, 0.45, 0.9, 0.12, 0.12, 8, steel);
  b.box(-0.4, 0.9, -3.85, 0.4, 1.0, -3.3, wood);
  b.box(-0.4, 1.0, -3.9, 0.4, 1.7, -3.8, wood);
  for (const sg of [-1, 1]) b.box(sg * 0.42 - 0.04, 1.0, -3.85, sg * 0.42 + 0.04, 1.25, -3.35, wood);
  for (const [x, z] of [[-1.25, -5.6], [-0.45, -5.75], [1.2, -5.5]]) barrel(b, x, 0.45, z, yellow);
  b.rod([1.6, 0.45, -1.4], [1.6, 3.4, -1.6], 0.05, steel);
  return {
    sternZ: -L / 2, gunwale: GUN, noOutboard: true, standing: true,
    driver: [0.3, FY, C1 - 1.4], passenger: [-1.0, 0.45, -3.0],
    eye: [0.8, FY + 1.7, C1 - 1.1], // up on the flying bridge, at the wheel (to one side of the mast)
    lights: [[-1.5, FY + 0.95, C1], [1.5, FY + 0.95, C1]],
    plates: [[HB - 0.02, 0.85, -3.6, 2.4, Math.PI / 2], [-HB + 0.02, 0.85, -3.6, 2.4, -Math.PI / 2]],
  };
}

// a yellow barrel standing at (x, y, z): the kind the harpoon line ties to
function barrel(b, x, y, z, c = col('#e5b821')) {
  b.cyl(x, z, y, y + 0.85, 0.3, 0.3, 10, c, { top: true });
  for (const h of [0.2, 0.62]) b.cyl(x, z, y + h, y + h + 0.05, 0.31, 0.31, 10, col('#b38a12'));
}

let BARREL = null;
// the old shark hunter aft: sitting easy on the port gunwale, facing in, his harpoon stood up in his right hand.
// Its own mesh (on your boat, others' and the scene's, where he goes into the shark's mouth); his seat at its origin
export const HUNTER_AT = [1.8, GUN, -4.4]; // (on the boat: port gunwale, by the fighting chair)
let hunterGeo = null;
function hunterGeometry() {
  const b = new MeshBuilder(false), skin = col('#c99a76'), coat = col('#2b3846'), trousers = col('#4a4438'), boot = col('#1e1e1e');
  const cap = col('#5a3a24'), wood = col('#8a6a48'), steel = col('#9aa0a4');
  for (const sg of [-1, 1]) {
    b.box(sg * 0.12 - 0.07, -0.07, -0.05, sg * 0.12 + 0.07, 0.08, 0.45, trousers); // thighs, out over the deck
    b.box(sg * 0.13 - 0.065, -0.85, 0.36, sg * 0.13 + 0.065, -0.05, 0.5, trousers); // shins, hanging
    b.box(sg * 0.13 - 0.07, -0.92, 0.32, sg * 0.13 + 0.07, -0.82, 0.62, boot);
  }
  b.box(-0.21, 0, -0.12, 0.21, 0.6, 0.12, coat); // a heavy coat, leaning back a little
  b.box(0.2, 0.15, -0.05, 0.3, 0.58, 0.07, coat); // the left arm, easy on his knee
  b.box(0.2, 0.08, 0.05, 0.3, 0.17, 0.4, coat);
  b.box(-0.3, 0.3, -0.05, -0.2, 0.58, 0.07, coat); // the right, out to the harpoon
  b.box(-0.32, 0.26, 0.05, -0.22, 0.36, 0.3, coat);
  b.cyl(0, 0, 0.6, 0.84, 0.11, 0.1, 8, skin);
  b.box(-0.09, 0.6, 0.06, 0.09, 0.7, 0.12, col('#8a8378')); // a grizzled beard
  b.cyl(0, 0, 0.82, 0.92, 0.13, 0.12, 8, cap);
  b.box(-0.12, 0.83, 0.08, 0.12, 0.86, 0.24, cap); // its peak
  // the harpoon, its butt on the deck: a long pole, the iron head up top
  b.rod([-0.3, -0.92, 0.34], [-0.3, 1.9, 0.34], 0.025, wood);
  b.rod([-0.3, 1.9, 0.34], [-0.3, 2.25, 0.34], 0.015, steel);
  b.tri([-0.3, 2.25, 0.27], [-0.3, 2.25, 0.41], [-0.3, 2.45, 0.34], steel, [1, 0, 0]);
  b.tri([-0.3, 2.25, 0.41], [-0.3, 2.25, 0.27], [-0.3, 2.45, 0.34], steel, [-1, 0, 0]);
  return b.build();
}

/** the shark hunter, a mesh (shared geometry, never disposed), seated at the origin facing +z */
export function makeHunter(material) {
  const m = new THREE.Mesh((hunterGeo ||= hunterGeometry()), material);
  m.castShadow = true;
  return m;
}

/** him in his place aboard a boat's tilt group */
export function seatHunter(tilt, material) {
  const m = makeHunter(material);
  m.position.set(...HUNTER_AT);
  m.rotation.y = -Math.PI / 2; // (facing in, across the deck)
  tilt.add(m);
  return m;
}

/** one barrel on its own, standing on its base (shared geometry: never dispose it) */
export function barrelGeo() {
  if (!BARREL) { const b = new MeshBuilder(false); barrel(b, 0, -0.42, 0); BARREL = b.build(); }
  return BARREL;
}

// ---- the shark ----
export const SHARK = { L: 7.6 };

// the great white's colours, and those of the ones the speedboat's skier jumps: light sand against the blue water, and
// warm enough, with black tips to the fins, to show against the white of the wake too
const GREAT_WHITE = { back: '#69727a', under: '#e6e3da' }, BLACKTIP = { back: '#dcbd82', under: '#f3e3bd', tips: '#1d2024' };

/** a shark, nose to +z, its back's line at y = 0: [body, lower jaw (hinged at its local origin), hinge] */
export function modelShark({ back, under, tips } = GREAT_WHITE) {
  const L = SHARK.L, grey = col(back), belly = col(under), dark = col('#3d4247'), mouth = col('#4a1c1c'), tooth = col('#f4f1e6');
  const b = new MeshBuilder(false);
  // a round body thickest about a third of the way back from the nose, narrowing to the tail and a blunt snout
  const R = (t) => Math.max(0.06, 0.82 * (t ** 1.3 * (1 - t) ** 0.7) / (0.65 ** 1.3 * 0.35 ** 0.7));
  // the spine dips toward the tail, so the tail stock rides well under the back: swimming, only the dorsal is up
  const sag = (t) => -0.8 * Math.max(0, 1 - t / 0.4) ** 2;
  const N = 22, S = 12, ring = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, z = -L / 2 + t * L, r = Math.max(0.02, R(t)), pts = [];
    for (let k = 0; k < S; k++) { const a = (k / S) * Math.PI * 2; pts.push([Math.cos(a) * r * 0.82, sag(t) - r + Math.sin(a) * r * 0.95, z]); }
    ring.push(pts);
  }
  for (let i = 0; i < N; i++) for (let k = 0; k < S; k++) {
    const a = ring[i][k], c = ring[i][(k + 1) % S], d = ring[i + 1][(k + 1) % S], e = ring[i + 1][k];
    const my = (a[1] + c[1] + d[1] + e[1]) / 4, ry = (ring[i][S / 4][1] + ring[i][(3 * S) / 4][1]) / 2;
    const nx = (a[0] + c[0]) / 2, ny = my - ry;
    b.quad(a, e, d, c, my > ry - 0.12 ? grey : belly, [nx, ny, 0]);
  }
  const zt = (t) => -L / 2 + t * L, top = (t) => sag(t) - R(t) + R(t) * 0.95; // the back's height at t
  // fins: the tall dorsal, the pectorals swept down and back, the crescent tail, a small second dorsal
  // (each one's last point is its tip)
  const fin = (p0, p1, p2, c) => {
    if (tips && c === grey) {
      const part = (p) => p.map((v, i) => v + (p2[i] - v) * 0.5), q0 = part(p0), q1 = part(p1);
      fin(q0, q1, p2, col(tips));
      b.quad(p0, p1, q1, q0, c, [1, 0, 0]); b.quad(p0, q0, q1, p1, c, [-1, 0, 0]);
      return;
    }
    b.tri(p0, p1, p2, c, [1, 0, 0]); b.tri(p0, p2, p1, c, [-1, 0, 0]);
  };
  fin([0, top(0.5) - 0.05, zt(0.46)], [0, top(0.6) - 0.05, zt(0.62)], [0, top(0.5) + 1.25, zt(0.44)], grey);
  fin([0, top(0.25), zt(0.2)], [0, top(0.28), zt(0.26)], [0, top(0.22) + 0.28, zt(0.19)], grey);
  for (const sg of [-1, 1]) {
    const p0 = [sg * 0.55, -0.95, zt(0.66)], p1 = [sg * 0.6, -0.95, zt(0.56)], p2 = [sg * 1.65, -1.55, zt(0.5)];
    b.tri(p0, p1, p2, dark, [0, -1, 0]); b.tri(p0, p2, p1, grey, [0, 1, 0]);
  }
  const tz = -L / 2 + 0.1, ty = top(0) - 0.25;
  fin([0, ty, tz + 0.35], [0, ty - 0.05, tz - 0.25], [0, ty + 1.2, tz - 1.05], grey); // the upper lobe (its tip stays under, swimming)
  fin([0, ty - 0.05, tz + 0.3], [0, ty - 0.1, tz - 0.25], [0, ty - 1.05, tz - 0.75], grey); // the lower
  // the eyes, the gill slits, and the upper jaw's mouth and teeth (seen when the jaw drops)
  for (const sg of [-1, 1]) {
    const ez = zt(0.86), er = R(0.86);
    b.box(sg * er * 0.72 - 0.05, -er * 0.75, ez - 0.06, sg * er * 0.72 + 0.05, -er * 0.62, ez + 0.06, col('#0b0b0c'));
    for (let k = 0; k < 4; k++) { const gz = zt(0.71 - k * 0.025), gr = R(0.71 - k * 0.025); b.box(sg * gr * 0.8 - 0.02, -gr * 1.3, gz - 0.02, sg * gr * 0.8 + 0.02, -gr * 0.55, gz + 0.02, dark); }
  }
  const HZ = zt(0.8), HY = -R(0.8) * 1.6; // the jaw's hinge, under the head
  b.quad([-0.45, HY + 0.05, HZ], [0.45, HY + 0.05, HZ], [0.12, HY + 0.15, zt(0.97)], [-0.12, HY + 0.15, zt(0.97)], mouth, [0, -1, 0]);
  for (let k = 0; k < 9; k++) {
    const u = k / 8, x = (u - 0.5) * 0.8 * (1 - Math.abs(u - 0.5) * 0.6), z = HZ + 0.15 + (1 - Math.abs(u - 0.5) * 2) * (zt(0.95) - HZ - 0.3);
    fin([x - 0.05, HY + 0.08, z], [x + 0.05, HY + 0.08, z], [x, HY - 0.12, z + 0.02], tooth);
  }
  const body = b.build();
  // the lower jaw: a wedge forward from the hinge, pale under, teeth along its top
  const j = new MeshBuilder(false), JL = zt(0.95) - HZ;
  j.quad([-0.5, 0, 0], [-0.12, 0, JL], [0.12, 0, JL], [0.5, 0, 0], mouth, [0, 1, 0]);
  j.quad([-0.5, -0.3, 0], [0.5, -0.3, 0], [0.12, -0.08, JL], [-0.12, -0.08, JL], belly, [0, -1, 0]);
  for (const sg of [-1, 1]) j.quad([sg * 0.5, 0, 0], [sg * 0.5, -0.3, 0], [sg * 0.12, -0.08, JL], [sg * 0.12, 0, JL], belly, [sg, 0, 0]);
  for (let k = 0; k < 8; k++) {
    const u = k / 7, x = (u - 0.5) * 0.85 * (1 - Math.abs(u - 0.5) * 0.7), z = 0.15 + (1 - Math.abs(u - 0.5) * 2) * (JL - 0.3);
    j.tri([x - 0.05, 0, z], [x + 0.05, 0, z], [x, 0.18, z + 0.02], tooth, [0, 0, 1]);
    j.tri([x - 0.05, 0, z], [x, 0.18, z + 0.02], [x + 0.05, 0, z], tooth, [0, 0, -1]);
  }
  return [body, j.build(), [0, HY, HZ]];
}

const SHARK_GEOS = {};
/** a shark: a group with its body and its hinged jaw (group.userData.jaw: rotation.x > 0 opens it). Shared geometry.
 *  blacktip: a light sandy one with black fin tips, instead of the great white */
export function makeShark(mat, blacktip = false) {
  const [body, jaw, hinge] = (SHARK_GEOS[blacktip] ||= modelShark(blacktip ? BLACKTIP : GREAT_WHITE)), g = new THREE.Group();
  const m = new THREE.Mesh(body, mat), jw = new THREE.Group(), jm = new THREE.Mesh(jaw, mat);
  m.castShadow = true;
  jw.position.set(...hinge);
  jw.add(jm);
  g.add(m, jw);
  g.userData.jaw = jw;
  return g;
}

// ---- its quirk (E): chum, then the barrel ----
// E: chum over the side, a red slick spreading astern; a few seconds later a fin comes up out of the deep and
// circles the boat. E then: the harpoon, with a yellow barrel on the line: the shark goes down, and the barrel
// shows where, bobbing off as it runs, until the line parts. Others in the world see the fin and the barrel too.
const CIRCLE = 18, SWIM = 4.2, DEEP = -2.6, FIN = -0.5; // (FIN: its back under, only the dorsal up)
const STRIKE_T = 2.4; // s: up out of the water at the chum and back under

export class SharkBait {
  constructor(g, p) {
    this.g = g;
    this.state = 'idle'; this.t = 0;
    this.mat = g.boatMat;
    this.shark = null; this.barrel = null; this.slick = null;
    this.hunter = seatHunter(p.tilt, p.material); // (the old hand aft, harpoon in hand)
  }

  get msg() {
    return { idle: 'E: chum the water', chum: '', strike: '', circling: 'E: harpoon it (a barrel on the line)', hooked: '' }[this.state];
  }

  trigger(p) {
    const g = this.g;
    if (this.state === 'idle') {
      if (sdfWorld(p.x, p.z) < 20) return g.ui.toast('Out on open water: no shark comes into the canals', 2400);
      this.state = 'chum'; this.t = 0;
      this._slick(p);
      g.audio.splash(4);
      g.ui.toast('Chum over the side… now wait', 2200);
    } else if (this.state === 'circling') {
      // the harpoon: the barrel flies out to the fin
      const s = this.shark.position;
      this.throwT = 0; this.from = [p.x, TIDE.h + 3, p.z]; this.to = [s.x, s.z];
      this.barrel ||= new THREE.Mesh(barrelGeo(), this.mat);
      this.barrel.visible = true;
      g.scene.add(this.barrel);
      this.state = 'hooked'; this.t = 0;
      g.audio.whoosh();
      g.ui.toast('Harpoon away, the barrel on the line!', 2000);
    }
  }

  _slick(p) {
    if (!this.slick) {
      this.slick = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({ color: 0x7a3326, transparent: true, opacity: 0.3, depthWrite: false }));
      this.slick.rotation.x = -Math.PI / 2;
      this.g.scene.add(this.slick);
    }
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    this.slick.position.set(p.x - fx * 9, TIDE.h + 0.04, p.z - fz * 9);
    this.slick.visible = true; this.slickT = 0;
  }

  update(dt, p) {
    const g = this.g;
    this.t += dt;
    if (this.slick && this.slick.visible) {
      this.slickT += dt;
      this.slick.scale.setScalar(1.5 + this.slickT * 0.3); // (to ~10 m across, drifting out)
      this.slick.material.opacity = Math.max(0, 0.3 - this.slickT / 100);
      if (this.slickT > 30) this.slick.visible = false;
    }
    if (this.state === 'chum' && this.t > 5) {
      // up from the deep under the slick, jaws open, for the chum
      this.shark ||= makeShark(this.mat);
      g.scene.add(this.shark);
      this.state = 'strike'; this.t = 0;
      g.ui.toast('Something takes the chum…', 1800);
    }
    if (this.state === 'strike') {
      // out of the water nose first, mouth wide, and back down in a burst of spray; then round the boat
      const s = this.shark, sl = this.slick ? this.slick.position : { x: p.x, z: p.z }, k = this.t / STRIKE_T;
      const y = k < 0.45 ? -3 + 3.6 * Math.sin((k / 0.45) * Math.PI / 2) : 0.6 - 3.2 * ((k - 0.45) / 0.55) ** 1.5;
      s.position.set(sl.x, TIDE.h + y, sl.z);
      s.rotation.set(-1.1 * Math.sin(Math.min(1, k * 1.4) * Math.PI), Math.atan2(p.x - sl.x, p.z - sl.z), 0);
      s.userData.jaw.rotation.x = k < 0.5 ? 0.8 * Math.sin((k / 0.5) * Math.PI) : 0;
      if (!this.broke && y > -0.5) { this.broke = true; g.spray.burst(sl.x, sl.z, 0, 0, 3); g.audio.splash(8); }
      if (k > 0.75 && !this.fell) { this.fell = true; g.spray.burst(sl.x, sl.z, 0, 0, 4); g.audio.splash(10); }
      if (k >= 1) {
        this.state = 'circling'; this.t = 0; this.broke = this.fell = false;
        this.ang = Math.atan2(sl.z - p.z, sl.x - p.x); this.r = Math.hypot(sl.x - p.x, sl.z - p.z);
        g.ui.toast('A fin…', 1600);
      }
    }
    if (this.state === 'circling') {
      // in toward the boat, then round and round it, weaving
      this.r += (CIRCLE - this.r) * Math.min(1, dt * 0.25);
      this.ang += (SWIM / this.r) * dt;
      const r = this.r + Math.sin(this.t * 0.7) * 3;
      this._at(p.x + Math.cos(this.ang) * r, FIN, p.z + Math.sin(this.ang) * r, -this.ang, dt);
      if (this.t > 90) this._gone(); // (it loses interest)
    }
    if (this.state === 'hooked') {
      // down it goes, running off in wide circles with the barrel bobbing after it, until the line parts
      const s = this.shark.position;
      this.ang += (SWIM * 1.4 / 40) * dt;
      const cx = this.to[0], cz = this.to[1]; // (round where it was struck)
      const tx = cx + Math.cos(this.ang) * Math.min(40, this.t * 4), tz = cz + Math.sin(this.ang) * Math.min(40, this.t * 4);
      this._at(s.x + (tx - s.x) * Math.min(1, dt * 1.5), Math.max(DEEP, s.y - TIDE.h - dt * 1.5), s.z + (tz - s.z) * Math.min(1, dt * 1.5), -this.ang, dt);
      const k = Math.min(1, (this.throwT += dt) / 0.8);
      if (k < 1) {
        const [x0, y0, z0] = this.from;
        this.barrel.position.set(x0 + (this.to[0] - x0) * k, y0 + 4 * k * (1 - k) - (y0 - TIDE.h) * k, z0 + (this.to[1] - z0) * k);
      } else {
        if (!this.splashed) { this.splashed = true; g.spray.burst(this.barrel.position.x, this.barrel.position.z, 0, 0, 3); g.audio.splash(6); }
        const bp = this.barrel.position;
        bp.x += (s.x - bp.x) * Math.min(1, dt * 2); bp.z += (s.z - bp.z) * Math.min(1, dt * 2);
        bp.y = TIDE.h + 0.15 + Math.sin(this.t * 3) * 0.12;
        this.barrel.rotation.set(Math.PI / 2 + Math.sin(this.t * 2) * 0.3, -this.ang, 0);
        if (Math.random() < dt * 3) g.spray.burst(bp.x, bp.z, 0, 0, 0.7);
      }
      if (this.t > 25) { this._gone(); g.ui.toast('The line parts, and it’s gone', 2000); }
    }
  }

  // the shark here, swimming: heading h (radians, its nose's way), a sway of the tail
  _at(x, y, z, h, dt) {
    const s = this.shark;
    s.position.set(x, TIDE.h + y, z);
    s.rotation.set(0, h + Math.sin(this.t * 4) * 0.08, 0);
    s.userData.jaw.rotation.x = 0;
    this.splashT = (this.splashT || 0) - dt;
    if (y > -1.2 && this.splashT <= 0) { this.splashT = 0.4; this.g.spray.burst(x, z, 0, 0, 0.4); } // (the fin cutting the water)
  }

  _gone() {
    this.state = 'idle'; this.t = 0; this.splashed = false;
    if (this.shark) this.shark.removeFromParent();
    if (this.barrel) this.barrel.removeFromParent();
  }

  /** what other players see: the shark [x, z, h, y] and the barrel's [x, z] once it's in the water */
  get net() {
    if (!this.shark || !this.shark.parent) return null;
    const s = this.shark.position, b = this.barrel && this.barrel.parent && this.splashed ? this.barrel.position : null;
    const r1 = (v) => Math.round(v * 10) / 10;
    return b ? [r1(s.x), r1(s.z), r1(this.shark.rotation.y), r1(s.y - TIDE.h), r1(b.x), r1(b.z)] : [r1(s.x), r1(s.z), r1(this.shark.rotation.y), r1(s.y - TIDE.h)];
  }

  /** (the scene takes over: nothing of this left about) */
  clear() { this._gone(); if (this.slick) this.slick.visible = false; }

  dispose() {
    this.clear();
    this.hunter.removeFromParent();
    if (this.slick) { this.slick.removeFromParent(); this.slick.geometry.dispose(); this.slick.material.dispose(); }
  }
}
