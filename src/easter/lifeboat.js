// The lifeboat: a hidden boat (L, then 8), a small blue and white fibreglass lifeboat with a man at the oars and a
// Bengal tiger staring back at him from under the tarpaulin. No song: only the tiger (audio.js tiger).
// What E does (Tiger, in turn): the tiger roars, the man throws it a fish, flying fish burst over the boat, the tiger
// goes for a swim. Fish sweeten it: grumpy, it growls; fed, it purrs, and in the end lies down at his feet; forgotten
// about, it's grumpy again. Its cinematic scene is easter/lifeboatScene.js, which works the same two by hand (Crew).
import * as THREE from 'three';
import { hull, sole } from '../boats/models.js';
import { col } from '../world/meshbuilder.js';
import { clay, Rig } from './clay.js';

export const LIFEBOAT = { L: 8, beam: 2.7 };
export const FLOOR = 0.24; // m over the water: what they stand on
const GUN = 1.0, SEAT = 0.62;
const TARP = [0.95, 3.85]; // from its open edge to the bow
export const DEN = 1.6, BENCH = -2.95; // where along the boat the tiger lies, and the man sits

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const ease = (x) => { const k = clamp(x); return k * k * (3 - 2 * k); };
const span = (t) => Math.abs(2 * t - 1); // 0 amidships .. 1 at either end: she's the same at both

export function modelLifeboat(b) {
  const { L } = LIFEBOAT, HB = LIFEBOAT.beam / 2;
  const white = col('#f1f2ee'), blue = col('#2467a8'), deep = col('#1b4a7c'), floor = col('#c9cfd0'), rope = col('#e0803a'), wood = col('#a97f50'), box = col('#d9dcd8');
  const W = (t) => HB * (1 - span(t) ** 2.8) ** 0.62, H = (t) => GUN + 0.32 * span(t) ** 2.2;
  const sec = hull(b, {
    L, stations: 26, w: W, h: H, k: (t) => -0.42 + 0.5 * span(t) ** 4, stripeH: 0.2,
    colors: { bottom: deep, side: white, stripe: blue, rim: blue, inner: white, floor, transom: white },
  });
  const tAt = (z) => (z + L / 2) / L, wAt = (z) => W(tAt(z)), hAt = (z) => H(tAt(z));
  sole(b, sec, FLOOR, 0.1, 0.9, floor, 20);
  // the benches down either side, and the thwart across, his
  for (const sg of [-1, 1]) for (let z = -2.3; z < 0.7; z += 0.5) {
    const a = wAt(z) - 0.1, c = wAt(z + 0.5) - 0.1;
    b.quad([sg * a, SEAT, z], [sg * (a - 0.34), SEAT, z], [sg * (c - 0.34), SEAT, z + 0.5], [sg * c, SEAT, z + 0.5], white, [0, 1, 0]);
    b.quad([sg * (a - 0.34), SEAT, z], [sg * (a - 0.34), FLOOR, z], [sg * (c - 0.34), FLOOR, z + 0.5], [sg * (c - 0.34), SEAT, z + 0.5], blue, [-sg, 0, 0]);
  }
  const tw = wAt(BENCH - 0.24) - 0.16; // (short of her side, which narrows aft)
  b.box(-tw, SEAT - 0.07, BENCH - 0.24, tw, SEAT, BENCH + 0.24, white, { bottom: true });
  // what's left of the stores, aft of him: a box, a water can
  b.box(-0.3, FLOOR, -3.6, 0.1, 0.66, -3.3, box); b.box(0.16, FLOOR, -3.55, 0.36, 0.6, -3.35, blue);
  // the grab line, looped along both sides
  for (const sg of [-1, 1]) for (let z = -3.2; z < 3.1; z += 0.8) {
    let was = null;
    for (let k = 0; k <= 5; k++) { const q = z + k * 0.16, p = [sg * (wAt(q) + 0.03), hAt(q) - 0.24 - 0.16 * Math.sin((k / 5) * Math.PI), q]; if (was) b.rod(was, p, 0.014, rope); was = p; }
  }
  // the tarpaulin over her bow: laced down along both sides, arched up at its open edge, sagging between
  const cloth = col('#2f78b8'), fold = col('#286aa5'), hem = col('#e8ecec'), N = 12, M = 14;
  const at = (i, k) => {
    const v = i / N, u = (k / M) * 2 - 1, z = TARP[0] + (TARP[1] - TARP[0]) * v, up = 0.74 * (1 - v) ** 0.8 + 0.05;
    return [u * (wAt(z) + 0.035), hAt(z) - 0.06 * Math.abs(u) ** 8 + up * (1 - u * u) ** 0.7 + 0.035 * Math.sin(v * 17 + u * 3) * (1 - Math.abs(u)), z];
  };
  for (let i = 0; i < N; i++) for (let k = 0; k < M; k++) b.quad(at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k), i === 0 ? hem : k % 5 === 2 ? fold : cloth, [0, 1, 0]);
  for (const [k, z] of [[0, 0.95], [M, 0.95]]) { const p = at(0, k); b.rod([p[0], hAt(z) - 0.3, z], [p[0], p[1] + 0.02, z], 0.03, wood); } // (the poles its edge is hitched to)
  return {
    sternZ: -L / 2, gunwale: GUN, noOutboard: true, hideDriver: true, driver: [0, SEAT, BENCH], passenger: [0, FLOOR, -1.6],
    eye: [0, 1.76, BENCH - 0.42], // his, a little back: the oars in his hands, the tiger looking at him (his head's not drawn then, Crew.update)
    parts: (mat) => new Crew(mat).root,
  };
}

// ---- the tiger ----
const ORANGE = col('#e98427'), CREAM = col('#f7ecd6'), BLACK = col('#17120f'), PINK = col('#d98a80'), RED = col('#6d1f22'), AMBER = col('#f6b51e'), TOOTH = col('#fbf7ea');
// its stripes: rings round the body, leaning and breaking up toward the belly, which is cream
const coat = (x, y, z) => {
  if (y < -0.17 || (z > 0.66 && Math.abs(x) < 0.13)) return CREAM; // (its belly, its chest)
  return Math.sin(z * 24 + Math.abs(x) * 9 + 1.3 * Math.sin(y * 13 + z * 3)) > (y < -0.05 ? 0.78 : 0.5) ? BLACK : ORANGE;
};
const legs = (x, y) => (Math.sin(y * 34 + 1) > 0.72 ? BLACK : x * x > 0.0035 || y > -0.05 ? ORANGE : CREAM);

/** a tiger on its joints (a Rig, its root's origin on the ground under its middle, facing +z), about 2.3 m and a tail */
export function makeTiger(mat) {
  const R = new Rig(new THREE.Group());
  R.joint('body', null, [0, 0, 0], clay(mat, (c) => {
    c.ball([0, 0, 0], [0.235, 0.84, 0.26], coat, [Math.PI / 2, 0, 0], 48);
    c.ball([0, 0.01, 0.44], [0.25, 0.32, 0.3], coat, [Math.PI / 2, 0, 0], 34);
    c.ball([0, 0.01, -0.52], [0.24, 0.33, 0.27], coat, [Math.PI / 2, 0, 0], 34);
  }));
  R.joint('neck', 'body', [0, 0.12, 0.62], clay(mat, (c) => {
    const face = (x, y, z) => (y < 0.06 ? CREAM : Math.sin(z * 30 + Math.abs(x) * 26) > 0.72 && Math.abs(x) > 0.07 ? BLACK : ORANGE);
    c.limb([0, -0.06, -0.12], [0, 0.1, 0.18], 0.2, 0.18, (x, y, z) => (y < -0.08 ? CREAM : Math.sin(z * 34) > 0.62 ? BLACK : ORANGE), 18);
    c.ball([0, 0.17, 0.26], [0.215, 0.195, 0.2], face, null, 30);
    for (const s of [-1, 1]) {
      c.ball([s * 0.135, 0.085, 0.26], [0.085, 0.115, 0.08], (x, y, z) => (z < 0.235 ? ORANGE : CREAM), null, 18); // the ruff
      c.ball([s * 0.052, 0.085, 0.44], [0.07, 0.058, 0.08], CREAM); // the muzzle
      c.ball([s * 0.09, 0.262, 0.4], [0.055, 0.03, 0.03], CREAM);
      c.ball([s * 0.086, 0.22, 0.413], [0.042, 0.036, 0.03], BLACK);
      c.ball([s * 0.086, 0.221, 0.422], [0.033, 0.029, 0.028], AMBER);
      c.ball([s * 0.084, 0.221, 0.444], [0.012, 0.015, 0.01], BLACK);
      c.ball([s * 0.155, 0.35, 0.19], [0.075, 0.085, 0.035], BLACK, [0, 0, -s * 0.35]);
      c.ball([s * 0.152, 0.345, 0.213], [0.05, 0.06, 0.022], CREAM, [0, 0, -s * 0.35]);
      for (const [y0, y1, z] of [[0.2, 0.12, 0.33], [0.13, 0.03, 0.31]]) c.limb([s * 0.2, y0, z - 0.03], [s * 0.21, y1, z], 0.014, 0.006, BLACK, 6);
      c.limb([s * 0.035, 0.36, 0.3], [s * 0.05, 0.3, 0.41], 0.013, 0.008, BLACK, 6);
      c.cone([s * 0.042, 0.015, 0.475], 0.014, 0.09, TOOTH, [Math.PI, 0, 0], 7);
      for (const y of [0.075, 0.1]) c.limb([s * 0.09, y, 0.47], [s * 0.3, y + 0.02, 0.44], 0.003, 0.001, TOOTH, 4);
    }
    c.limb([0, 0.225, 0.36], [0, 0.145, 0.475], 0.062, 0.045, ORANGE);
    c.limb([0, 0.37, 0.27], [0, 0.31, 0.4], 0.013, 0.007, BLACK, 6);
    c.ball([0, 0.14, 0.512], [0.042, 0.028, 0.025], PINK);
    c.ball([0, 0.05, 0.36], [0.075, 0.035, 0.12], RED);
  }));
  R.joint('jaw', 'neck', [0, 0.04, 0.27], clay(mat, (c) => {
    c.ball([0, -0.025, 0.11], [0.08, 0.04, 0.12], CREAM);
    c.ball([0, 0.002, 0.11], [0.06, 0.02, 0.1], RED);
    c.ball([0, 0.012, 0.12], [0.04, 0.014, 0.085], PINK);
    for (const s of [-1, 1]) c.cone([s * 0.038, 0.03, 0.195], 0.011, 0.065, TOOTH, null, 7);
  }));
  for (const [s, k] of [[-1, 'r'], [1, 'l']]) {
    R.joint(`f${k}`, 'body', [s * 0.17, -0.02, 0.46], clay(mat, (c) => c.limb([0, 0, 0], [0, -0.38, 0], 0.105, 0.075, legs, 12)));
    R.joint(`f${k}2`, `f${k}`, [0, -0.38, 0], clay(mat, (c) => c.limb([0, 0, 0], [0, -0.35, 0.01], 0.074, 0.056, legs, 12).ball([0, -0.375, 0.05], [0.075, 0.05, 0.1], CREAM)));
    R.joint(`b${k}`, 'body', [s * 0.16, 0, -0.55], clay(mat, (c) => c.ball([0, -0.13, 0], [0.115, 0.22, 0.16], legs, null, 22).limb([0, -0.2, 0.02], [0, -0.37, 0.05], 0.09, 0.066, legs, 12)));
    R.joint(`b${k}2`, `b${k}`, [0, -0.37, 0.05], clay(mat, (c) => c.limb([0, 0, 0], [0, -0.35, -0.04], 0.068, 0.052, legs, 12).ball([0, -0.375, 0.0], [0.07, 0.05, 0.1], CREAM)));
  }
  const ring = (x, y, z) => (Math.sin(z * 44) > 0.25 ? BLACK : ORANGE);
  for (let i = 1; i <= 4; i++) R.joint(`t${i}`, i > 1 ? `t${i - 1}` : 'body', i > 1 ? [0, 0, -0.24] : [0, 0.08, -0.84], clay(mat, (c) => c.limb([0, 0, 0], [0, 0, -0.24], 0.047 - i * 0.004, 0.043 - i * 0.004, i === 4 ? BLACK : ring, 8)));
  return R;
}

// how it holds itself (radians; legs: forward is negative, a knee folding back is positive; the neck: up is negative)
const four = (f, f2, b, b2) => ({ fl: [f, 0, 0], fr: [f, 0, 0], fl2: [f2, 0, 0], fr2: [f2, 0, 0], bl: [b, 0, 0], br: [b, 0, 0], bl2: [b2, 0, 0], br2: [b2, 0, 0] });
export const TIGER = {
  stand: { up: 0.82, ...four(0, 0, 0, 0), t1: [-0.6, 0, 0], t3: [0.5, 0, 0] },
  watch: { up: 0.4, ...four(-0.8, -0.45, -1.2, 2.2), neck: [-0.2, 0, 0], t1: [-0.15, 0, 0] },
  nap: { up: 0.27, ...four(-1.25, -0.25, -1.3, 2.4), neck: [0.32, 0, 0], t1: [-0.1, 0.5, 0], t2: [0, 0.5, 0], t3: [0, 0.4, 0] },
  stalk: { up: 0.7, ...four(0.45, -0.95, -0.6, 1.05), neck: [0.12, 0, 0], jaw: [0.12, 0, 0], t1: [-0.3, 0, 0] },
  roar: { up: 0.8, body: [-0.1, 0, 0], ...four(-0.15, 0.05, 0.1, 0.05), neck: [-0.4, 0, 0], jaw: [0.85, 0, 0], t1: [0.5, 0, 0], t2: [0.3, 0, 0] },
  leap: { up: 0.85, body: [-0.3, 0, 0], ...four(-1.5, -0.1, 0.9, 0.3), neck: [-0.05, 0, 0], jaw: [0.8, 0, 0], t1: [0.4, 0, 0] },
  maul: { up: 0.72, body: [0.12, 0, 0], ...four(-0.75, 0.1, -0.45, 0.8), neck: [0.75, 0, 0], jaw: [0.35, 0, 0], t1: [0.6, 0, 0] },
  rear: { up: 0.98, body: [-0.95, 0, 0], ...four(-0.9, -0.6, 0.75, 0.35), neck: [0.45, 0, 0], jaw: [0.8, 0, 0], t1: [0.1, 0, 0] },
  swim: { up: 0, body: [-0.18, 0, 0], ...four(-0.6, -0.4, 0.5, 0.4), neck: [-0.1, 0, 0], t1: [0.1, 0, 0] },
};

// ---- the man ----
const MAN_SKIN = col('#9a6640'), SHIRT = col('#e8e0ca'), VEST = col('#ef6a26'), STRAP = col('#fbe9c8'), TROUSER = col('#6d6a5c');
/** him, on his joints (origin on the floor under his hips, facing +z), thin and barefoot in a lifejacket */
export function makeMan(mat) {
  const R = new Rig(new THREE.Group());
  R.joint('hips', null, [0, 0, 0], clay(mat, (c) => c.ball([0, 0, 0], [0.15, 0.11, 0.11], TROUSER)));
  R.joint('torso', 'hips', [0, 0.04, 0], clay(mat, (c) => {
    c.ball([0, 0.2, 0], [0.155, 0.26, 0.1], SHIRT, null, 18);
    c.ball([0, 0.38, 0], [0.19, 0.09, 0.09], SHIRT, null, 18);
    for (const s of [-1, 1]) { c.ball([s * 0.075, 0.27, 0.075], [0.075, 0.17, 0.06], VEST); c.ball([s * 0.075, 0.27, -0.06], [0.075, 0.17, 0.055], VEST); }
    c.ring([0, 0.2, 0.005], 0.135, 0.016, STRAP, [Math.PI / 2, 0, 0]);
    c.limb([0, 0.42, 0], [0, 0.52, 0], 0.05, 0.046, MAN_SKIN);
  }));
  R.joint('head', 'torso', [0, 0.52, 0], clay(mat, (c) => {
    const hair = col('#120d0b'), white = col('#f6f3ea');
    c.ball([0, 0.11, 0.005], [0.093, 0.125, 0.105], MAN_SKIN, null, 20);
    c.ball([0, 0.155, -0.02], [0.105, 0.105, 0.112], hair, null, 18);
    for (let k = 0; k < 9; k++) c.ball([Math.sin(k * 2.4) * 0.075, 0.21 + 0.02 * Math.cos(k * 3.1), Math.cos(k * 2.4) * 0.07 - 0.005], 0.042, hair, null, 8); // (it's been a while)
    c.ball([0, 0.095, 0.107], [0.017, 0.026, 0.02], MAN_SKIN, null, 8);
    for (const s of [-1, 1]) {
      c.ball([s * 0.037, 0.128, 0.094], [0.018, 0.014, 0.012], white, null, 10); c.ball([s * 0.036, 0.128, 0.104], 0.007, hair, null, 8);
      c.limb([s * 0.02, 0.153, 0.102], [s * 0.055, 0.155, 0.09], 0.006, 0.005, hair, 6);
    }
    c.ball([0, 0.052, 0.095], [0.024, 0.008, 0.012], col('#6a3a2c'), null, 8);
  }));
  for (const [s, k] of [[-1, 'r'], [1, 'l']]) {
    R.joint(`a${k}`, 'torso', [s * 0.19, 0.39, 0], clay(mat, (c) => c.limb([0, 0, 0], [0, -0.26, 0], 0.056, 0.045, SHIRT)));
    R.joint(`a${k}2`, `a${k}`, [0, -0.26, 0], clay(mat, (c) => c.limb([0, 0, 0], [0, -0.24, 0], 0.037, 0.028, MAN_SKIN).ball([0, -0.28, 0.005], [0.034, 0.05, 0.026], MAN_SKIN)));
    R.joint(`l${k}`, 'hips', [s * 0.085, -0.02, 0], clay(mat, (c) => c.limb([0, 0, 0], [0, -0.4, 0], 0.078, 0.055, TROUSER)));
    R.joint(`l${k}2`, `l${k}`, [0, -0.4, 0], clay(mat, (c) => c.limb([0, 0, 0], [0, -0.16, 0], 0.055, 0.056, TROUSER).limb([0, -0.14, 0], [0, -0.38, 0], 0.036, 0.029, MAN_SKIN).ball([0, -0.41, 0.055], [0.04, 0.03, 0.1], MAN_SKIN)));
  }
  return R;
}

const pair = (n, x, z = 0) => ({ [`${n}l`]: [x, 0, z], [`${n}r`]: [x, 0, -z] });
const pair2 = (n, x, z = 0) => ({ [`${n}l2`]: [x, 0, z], [`${n}r2`]: [x, 0, -z] });
const man = (up, hips, torso, head, a, a2, l, l2, az = 0) => ({ up, hips: [hips, 0, 0], torso: [torso, 0, 0], head: [head, 0, 0], ...pair('a', a, az), ...pair2('a', a2), ...pair('l', l), ...pair2('l', l2) });
export const MAN = {
  row: man(0.48, 0, 0.12, 0, -0.95, -0.55, -1.45, 1.25),
  doze: man(0.48, 0, 0.3, 0.55, -0.35, -0.6, -1.45, 1.25),
  jump: man(0.52, 0, -0.35, -0.1, -1.7, -0.7, -1.5, 1.0, 0.5),
  cower: man(0.47, 0, -0.2, 0.5, -2.1, -1.5, -1.8, 1.7, 0.25),
  easy: man(0.48, 0, -0.35, -0.15, -2.5, -1.9, -1.3, 0.9, 0.5), // (hands behind his head)
  flat: man(0.2, -1.45, 0.1, 0.2, -1.6, -0.9, -0.6, 1.1, 0.35),
  brace: man(0.2, -1.4, 0.15, 0.3, -1.5, -0.2, -0.9, 1.3, 0.3),
  fly: man(0.6, -0.9, -0.2, -0.3, -2.6, -0.2, -0.5, 0.5, 0.7),
  swim: man(0, 0.1, 0, -0.25, -2.5, -0.3, 0.2, 0.3, 0.5),
  kneel: man(0.5, 0, 0, 0, -0.4, -0.5, 0, 1.6),
  offer: { ...man(0.5, 0, 0.12, 0, -0.35, -0.7, 0, 1.6), ar: [-1.4, 0, 0], ar2: [-0.12, 0, 0], torso: [0.05, 0.15, 0] },
  flinch: { ...man(0.5, 0, -0.12, 0, -0.5, -1.1, 0, 1.6), ar: [-1.35, 0, 0], ar2: [-0.1, 0, 0], head: [-0.05, 0.7, 0] },
  lap: { ...man(0.16, 0, -0.18, 0.4, -0.75, -0.55, -1.5, 0.15), al: [-0.85, 0, -0.15], ar: [-1.0, 0, 0.3] },
  toss: { ...man(0.48, 0, 0.1, 0, -0.95, -0.55, -1.45, 1.25), ar: [-2.7, 0, 0], ar2: [-0.5, 0, 0] },
};

// ---- fish ----
let fishGeo = null;
/** a flying fish, nose to +z (shared: never dispose it) */
export function fishGeometry() {
  if (!fishGeo) {
    const m = clay(null, (c) => {
      const back = col('#3f6f9c'), side = col('#dfe9ee'), wing = col('#a9cbe0');
      c.ball([0, 0, 0], [0.045, 0.17, 0.055], (x, y) => (y > 0.012 ? back : side), [Math.PI / 2, 0, 0], 14);
      for (const s of [-1, 1]) {
        c.ball([s * 0.11, 0.025, 0.02], [0.11, 0.004, 0.045], wing, [0, s * 0.5, s * 0.2], 8);
        c.ball([0, s * 0.045, -0.2], [0.004, 0.065, 0.025], back, [-s * 0.6, 0, 0], 8);
        c.ball([s * 0.036, 0.012, 0.115], 0.011, BLACK, null, 6);
      }
    });
    fishGeo = m.geometry;
    fishGeo.userData.shared = true;
  }
  return fishGeo;
}

const _d = new THREE.Object3D();
/** a shoal of flying fish bursting out of the water on one side and over the boat; a few land aboard and flap about */
export class Shoal {
  constructor(mat, on, n = 28) {
    this.m = new THREE.InstancedMesh(fishGeometry(), mat, n);
    this.m.userData.shared = true; // (its geometry is)
    this.m.frustumCulled = false;
    this.m.visible = false;
    on.add(this.m);
    this.t = -1; this.n = n;
  }

  /** over s: how long they go on coming; side: from (1: port to starboard) */
  start(over = 2.4, side = 1, aboard = 5) {
    this.t = 0; this.m.visible = true;
    this.fish = Array.from({ length: this.n }, (_, i) => {
      const land = i < aboard, z = land ? -1.9 + i * 0.65 : (Math.random() - 0.5) * 11;
      return { land, at: (land ? 0.3 + i * 0.35 : Math.random() * over), T: land ? 0.9 : 1.2 + Math.random() * 0.5, x0: -side * (6 + Math.random() * 3), x1: land ? (Math.random() - 0.5) * 0.7 : side * (6 + Math.random() * 3), z, dz: (Math.random() - 0.5) * 2, h: 2.1 + Math.random() * 1.3, w: Math.random() * 9 };
    });
    this.end = over + 2.6;
  }

  get on() { return this.t >= 0; }

  update(dt) {
    if (this.t < 0) return;
    this.t += dt;
    if (this.t > this.end) { this.t = -1; this.m.visible = false; return; }
    this.fish.forEach((f, i) => {
      const k = (this.t - f.at) / f.T;
      _d.scale.setScalar(k <= 0 || (k >= 1 && !f.land) ? 0 : 1.25);
      if (k < 1) {
        const y1 = f.land ? FLOOR + 0.05 : -0.4;
        _d.position.set(f.x0 + (f.x1 - f.x0) * k, -0.4 + (y1 + 0.4) * k + 4 * f.h * k * (1 - k), f.z + f.dz * (k - (f.land ? 1 : 0.5)));
        _d.rotation.set(-Math.atan2(4 * f.h * (1 - 2 * k), Math.abs(f.x1 - f.x0)), Math.sign(f.x1 - f.x0) * Math.PI / 2, Math.sin(this.t * 40 + f.w) * 0.2, 'YXZ');
      } else {
        // aboard: slapping about on the floor
        const j = Math.max(0, Math.sin(this.t * 13 + f.w)) * Math.max(0, 1 - (k - 1) * 0.35);
        _d.position.set(f.x1, FLOOR + 0.05 + j * 0.16, f.z);
        _d.rotation.set(0, f.w + this.t * 2, Math.PI / 2 + j, 'YXZ');
      }
      _d.updateMatrix();
      this.m.setMatrixAt(i, _d.matrix);
    });
    this.m.instanceMatrix.needsUpdate = true;
  }
}

// ---- the oars ----
const ASH = col('#c39a63'), LEATHER = col('#5a3a24'), GRIP = col('#8a6238'), BLADE = col('#2467a8');
const LOCK = [1.09, 1.2, BENCH + 0.38]; // the rowlock: out from the middle, up, along
/** an oar, or a length of one, pressed into clay c: along x to side s, from x0 (its handle, if inboard) to x1 (its
 *  blade's tip, if there's a blade), 0 being where it lies in the rowlock */
export function oar(c, s, x0, x1, handle = true, blade = true) {
  const B = 0.82, end = blade ? x1 - B : x1; // (the blade's length)
  c.limb([s * x0, 0, 0], [s * end, 0, 0], 0.029, 0.021, ASH, 12);
  if (handle) c.limb([s * (x0 - 0.02), 0, 0], [s * (x0 + 0.13), 0, 0], 0.021, 0.021, GRIP, 10).ball([s * (x0 + 0.17), 0, 0], [0.05, 0.033, 0.033], ASH, null, 12);
  if (x0 < -0.1 && x1 > 0.2) c.limb([-0.13, 0, 0], [0.13, 0, 0], 0.036, 0.035, LEATHER, 12);
  if (!blade) return c;
  // the blade: narrow at its neck, widest past the middle, its end cut nearly square and rounded, white-tipped
  const half = [[0, 0.02], [0.12, 0.032], [0.3, 0.07], [0.52, 0.088], [0.7, 0.086], [0.79, 0.07], [0.82, 0.04]];
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.02);
  shape.splineThru(half.map(([x, w]) => new THREE.Vector2(s * x, -w)));
  shape.lineTo(s * 0.82, 0.04);
  shape.splineThru(half.toReversed().map(([x, w]) => new THREE.Vector2(s * x, w)));
  c.add(new THREE.ExtrudeGeometry(shape, { depth: 0.016, bevelEnabled: false, curveSegments: 20 }), (x) => (Math.abs(x) > x1 - 0.16 ? CREAM : BLADE), [s * end, 0, -0.008]);
  return c.limb([s * end, 0, 0], [s * (end + 0.45), 0, 0], 0.021, 0.007, BLADE, 8); // (the shaft running out along it)
}

// ---- the two of them aboard ----
const _t = new THREE.Vector3(), _arm = new THREE.Vector3(), _want = new THREE.Quaternion();
const ACTS = { roar: 3.4, fish: 3.6, shoal: 5, swim: 14 }; // s each takes
const FORGET = 80; // s: how long a fish keeps it sweet
export class Crew {
  constructor(mat) {
    this.root = new THREE.Group();
    this.tiger = makeTiger(mat); this.man = makeMan(mat);
    this.fish = new THREE.Mesh(fishGeometry(), mat);
    this.fish.userData.shared = true; this.fish.visible = false;
    this.shoal = new Shoal(mat, this.root);
    // the oars, each turning in its rowlock on the gunwale, its handle where his hand reaches
    this.oars = [-1, 1].map((s) => {
      const p = new THREE.Group(), lock = clay(mat, (c) => { const iron = col('#8d959b'); c.limb([0, -0.14, 0], [0, -0.05, 0], 0.013, 0.013, iron, 8); for (const z of [-1, 1]) c.tube([[0, -0.05, 0], [0, -0.035, z * 0.045], [0, 0.03, z * 0.052], [0, 0.06, z * 0.046]], 0.011, iron, 6); });
      p.add(clay(mat, (c) => oar(c, s, -0.62, 3.4)));
      p.position.set(s * LOCK[0], LOCK[1], LOCK[2]);
      lock.position.copy(p.position);
      p.rotation.order = 'YZX'; // (feathered about itself, then dipped, then swung)
      this.root.add(p, lock);
      return p;
    });
    this.grip = 1; // (how firmly he has hold of them)
    this.root.add(this.tiger.root, this.man.root, this.fish);
    this.act = null; this.t = 0; this.time = Math.random() * 9; this.love = 0; // (0 grumpy .. 3 at his feet)
    this.next = 6; // s to its next noise by itself
    this.g = null; this.at = null; // (the game, and whose boat it is: null yours, heard right here)
    this.byHand = false; // (the scene moves them)
    this.place(0, DEN, Math.PI);
    this.man.root.position.set(0, FLOOR, BENCH);
    this._pose(TIGER.watch, MAN.row, 1);
    this._row(0);
    this.root.userData = { crew: this, update: (dt, boat) => this.update(dt, boat) };
  }

  /** the tiger: where across and along the boat, which way it faces, how high its feet */
  place(x, z, yaw, y = FLOOR) { this.tiger.root.position.set(x, y, z); this.tiger.root.rotation.y = yaw; }

  _pose(tiger, m, k) {
    this.tiger.pose(tiger, k); this.tiger.j.body.position.y = this.tiger.up;
    if (m) { this.man.pose(m, k); this.man.j.hips.position.y = this.man.up; }
  }

  /** both towards these poses, about `rate` times a second */
  pose(tiger, m, dt, rate = 7) { this._pose(tiger, m, 1 - Math.exp(-dt * rate)); }

  sound(kind) { this.g?.audio.tiger(kind, this.at); }

  /** begin one of the ACTS; false while another's going on */
  start(act) {
    if (this.act || !ACTS[act]) return false;
    this.act = act; this.t = 0; this.did = 0;
    if (act === 'shoal') this.shoal.start();
    return true;
  }

  /** once, as an act passes `at` seconds: the n-th thing it does */
  _once(n, at) { if (this.did >= n || this.t < at) return false; this.did = n; return true; }

  /** a splash beside the boat: at x, z of its own frame */
  _splash(x, z, n, boat) {
    if (!this.g) return;
    const c = Math.cos(boat.heading), s = Math.sin(boat.heading);
    this.g.spray.burst(boat.x + x * c + z * s, boat.z - x * s + z * c, 0, 0, n);
    if (!this.at) this.g.audio.splash(n * 2); // (the others are told of your splashes anyway: net.event)
  }

  update(dt, boat) {
    this.time += dt;
    this.shoal.update(dt);
    this._row(dt, boat);
    if (this.byHand) return;
    this.man.j.head.visible = !!this.at || this.g?.rig.mode !== 'cockpit';
    this.love = Math.max(0, this.love - dt / FORGET);
    const T = this.tiger, near = this.love > 2.2; // (it lies at his feet)
    const den = near ? [0, -1.25] : [0, DEN];
    let tp = near ? TIGER.nap : TIGER.watch, mp = MAN.row, rate = 6, yaw = Math.PI, at = [den[0], FLOOR, den[1]];
    if (this.act) {
      this.t += dt;
      const t = this.t;
      if (this.act === 'roar') {
        // out from under the tarpaulin, and the roar full in his face
        at = [0, FLOOR, den[1] + ((near ? -0.3 : 0.55) - den[1]) * (ease(t / 0.7) - ease((t - 2.5) / 0.9))];
        tp = t < 0.7 ? TIGER.stalk : t < 2.5 ? TIGER.roar : TIGER.stalk; mp = t > 0.6 && t < 2.8 ? MAN.cower : MAN.row; rate = 11;
        if (this._once(1, 0.6)) this.sound('roar');
      } else if (this.act === 'fish') {
        // his arm back, over it goes, and the tiger up on its hind legs to take it out of the air
        mp = t < 0.7 ? MAN.toss : t < 1.3 ? { ...MAN.row, ar: [-1.2, 0, 0], ar2: [0, 0, 0] } : MAN.row;
        const from = [-0.25, 1.75, BENCH + 0.1], to = [0, 1.62, near ? -1.9 : 0.15], k = clamp((t - 0.7) / 0.75);
        this.fish.visible = t < 1.45;
        this.fish.position.set(from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k + 2.4 * k * (1 - k), from[2] + (to[2] - from[2]) * k);
        this.fish.rotation.set(k * 7, 0, 0);
        at = [0, FLOOR, den[1] + ((near ? -1.0 : 0.75) - den[1]) * (ease(t / 0.8) - ease((t - 2.6) / 0.9))];
        tp = t < 0.8 ? TIGER.stand : t < 1.75 ? TIGER.rear : t < 2.6 ? { ...TIGER.stand, jaw: [0.2 + 0.2 * Math.sin(t * 16), 0, 0] } : TIGER.stalk; rate = 11;
        if (this._once(1, 1.45)) { this.sound('snap'); this.love = Math.min(3, this.love + 1.05); }
        if (this._once(2, 2.4)) this.sound(this.love > 1 ? 'purr' : 'growl');
      } else if (this.act === 'shoal') {
        // its head going every way at once, snapping
        at = [0, FLOOR, den[1] + ((near ? den[1] : 0.7) - den[1]) * (ease(t / 0.6) - ease((t - 4) / 0.9))];
        tp = { ...(t < 4 ? TIGER.stand : TIGER.stalk), neck: [-0.55 + 0.35 * Math.sin(t * 5.3), 0.8 * Math.sin(t * 3.1), 0], jaw: [0.35 + 0.35 * Math.sin(t * 9), 0, 0] };
        mp = t < 3.4 ? MAN.cower : MAN.row; rate = 10;
        if (this._once(1, 0.35)) this._splash(-5, 0, 2, boat);
        if (this._once(2, 1.2)) this.sound('snap');
        if (this._once(3, 2.1)) { this.sound('snap'); this._splash(5, 1, 2, boat); }
        if (this._once(4, 3.1)) this.sound('snap');
      } else {
        // over the side, once round the boat, back in over the stern quarter, and a good shake
        const swim = clamp((t - 1.1) / 10), a = swim * Math.PI * 2, X = 2.5, Z = 5.3;
        mp = t > 1 && t < 11.4 ? MAN.easy : MAN.cower; rate = 9;
        if (t < 1.1 || t > 11.1) {
          const out = t < 1.1, k = ease(out ? (t - 0.35) / 0.75 : (t - 11.1) / 0.8), q = out ? k : 1 - k, z0 = out ? den[1] : 0.4;
          at = [X * q, FLOOR + (-0.1 - FLOOR) * q + 4.4 * q * (1 - q), z0 * (1 - q)];
          yaw = out ? Math.PI / 2 : t < 12.2 ? -Math.PI / 2 : Math.PI;
          tp = k > 0.02 && k < 0.98 ? TIGER.leap : TIGER.stand;
          if (t > 11.9) { const s = Math.sin(t * 34) * (t < 13.1 ? 1 : 0); at = [0, FLOOR, 0.4 + (den[1] - 0.4) * ease((t - 13.1) / 0.9)]; tp = { ...TIGER.stand, body: [0, 0, s * 0.3], neck: [0.1, 0, -s * 0.5] }; rate = 26; }
        } else {
          at = [X * Math.cos(a), -0.1 + 0.03 * Math.sin(t * 5), -Z * Math.sin(a)];
          yaw = Math.atan2(-X * Math.sin(a), -Z * Math.cos(a));
          const p = Math.sin(t * 7) * 0.5;
          tp = { ...TIGER.swim, fl: [-0.7 + p, 0, 0], fr: [-0.7 - p, 0, 0], bl: [0.4 - p, 0, 0], br: [0.4 + p, 0, 0] };
        }
        if (this._once(1, 1.1)) this._splash(X, 0, 4, boat);
        if (this._once(2, 5)) this.sound('purr');
        if (this._once(3, 11.15)) this._splash(X, 0, 3, boat);
        if (this._once(4, 12)) this._splash(1.6, 0.4, 2, boat);
      }
      if (t >= ACTS[this.act]) { this.act = null; this.fish.visible = false; }
    } else if ((this.next -= dt) <= 0) {
      this.sound(this.love > 1 ? 'purr' : 'growl');
      this.next = 14 + Math.random() * 16;
      this.bare = this.love > 1 ? 0 : 1.6; // (a growl shows its teeth)
    }
    this.bare = Math.max(0, (this.bare || 0) - dt);
    // breathing, its tail going, its eyes on him
    const tail = Math.sin(this.time * (this.love > 1 ? 0.9 : 2.2)) * 0.45;
    tp = { ...tp, t1: [...(tp.t1 || [0, 0, 0])], t2: [0, tail, 0], t4: [0.3, tail, 0] };
    tp.t1[1] += tail * 0.6;
    if (!this.act) {
      tp.up += 0.008 * Math.sin(this.time * 2.1);
      tp.neck = [(tp.neck?.[0] || 0), 0.12 * Math.sin(this.time * 0.5), 0.06 * Math.sin(this.time * 0.33)];
      tp.jaw = [this.bare ? 0.35 : 0.03, 0, 0];
    }
    this.off = mp !== MAN.row; // (he's busy with something else)
    this.pose(tp, this.off ? mp : this._rowing(), dt, rate);
    this.grip += ((this.off ? 0 : 1) - this.grip) * (1 - Math.exp(-dt * 7));
    this.hold(this.grip > 0.97 ? 1 : this.grip);
    const P = T.root.position, k = this.act ? 1 : 1 - Math.exp(-dt * 2.2);
    P.set(P.x + (at[0] - P.x) * k, P.y + (at[1] - P.y) * k, P.z + (at[2] - P.z) * k);
    const dy = Math.atan2(Math.sin(yaw - T.root.rotation.y), Math.cos(yaw - T.root.rotation.y));
    T.root.rotation.y += dy * (1 - Math.exp(-dt * 9));
  }

  // the oars, in time with the throttle: blades in the water and square to it while they sweep aft, out of it and laid
  // flat while they come forward again (the other way about, going astern); held level and still when it's shut, or
  // when he's let go of them
  _row(dt, boat) {
    const go = boat?.throttle || 0, busy = this.byHand || this.off, pull = busy ? 0 : clamp(Math.abs(go));
    this.stroke = (this.stroke || 0) + dt * pull * (boat?.boosting ? 4.6 : 3.2);
    this.work = (this.work || 0) + (Math.min(1, pull * 2) - (this.work || 0)) * Math.min(1, dt * 3);
    const w = this.work, rest = 1 - w, f = Math.sin(this.stroke) * w, wet = ease(0.5 + Math.cos(this.stroke) * (go < 0 ? -1.3 : 1.3));
    this.oars.forEach((o, i) => { const s = i ? 1 : -1; o.rotation.set((1 - wet) * w * 1.35 + rest * 1.35, s * (f * 0.34 + rest * 0.12), -s * (w * (0.27 + 0.13 * wet) + rest * 0.22)); });
    this.swing = f;
  }
  _rowing() { return { ...MAN.row, torso: [0.14 + (this.swing || 0) * 0.2, 0, 0] }; }

  /** his hands on the oars' handles, wherever they are: k, how firmly (0 lets his arms go where the pose has them) */
  hold(k) {
    if (k < 0.01) return;
    const J = this.man.j, U = 0.26, L = 0.28; // (shoulder to elbow, elbow to palm)
    J.torso.updateWorldMatrix(true, false);
    this.root.updateWorldMatrix(true, false);
    for (const [i, n, s] of [[0, 'ar', -1], [1, 'al', 1]]) {
      const o = this.oars[i], a = J[n];
      _t.set(-s * 0.56, 0, 0).applyEuler(o.rotation).add(o.position);
      J.torso.worldToLocal(this.root.localToWorld(_t)).sub(a.position);
      const d = Math.min(_t.length(), U + L - 0.005), bend = Math.PI - Math.acos(clamp((U * U + L * L - d * d) / (2 * U * L), -1, 1));
      _arm.set(0, -U - L * Math.cos(bend), L * Math.sin(bend)).normalize();
      a.quaternion.slerp(_want.setFromUnitVectors(_arm, _t.normalize()), k);
      const e = J[`${n}2`].rotation;
      e.set(e.x + (-bend - e.x) * k, e.y * (1 - k), e.z * (1 - k));
    }
  }
}

// ---- its quirk (E) ----
const TURN = [['roar', 'The tiger roars'], ['fish', 'Throw the tiger a fish'], ['shoal', 'Flying fish'], ['swim', 'The tiger takes a swim']];
export const CAT_ACTS = TURN.map(([a]) => a); // (what others are told of: net.event, as cat-roar and so on)

export class Tiger {
  constructor(g, p) {
    this.g = g; this.i = 0; this.pay = 0;
    this.crew = p.parts.userData.crew;
    this.crew.g = g;
    g.audio.tigerReady();
    this.msgKey = true;
  }

  get msg() { return this.crew.act || this.g.cutscene ? '' : TURN[this.i][1]; }

  trigger(p) {
    const g = this.g, act = TURN[this.i][0];
    if (this.crew.act) return;
    if (act === 'swim' && p.speed > 3) return g.ui.toast('Slow down first: it won’t jump in at this speed', 2200);
    this.crew.start(act);
    g.mp.event(`cat-${act}`);
    if (act === 'roar') { g.traffic.clearWay(p, { radius: 170, hold: 5, shift: 3 }); this.rock = 0.6; }
    if (act === 'shoal') this.pay = 3.6;
    this.i = (this.i + 1) % TURN.length;
  }

  update(dt, p) {
    const c = this.crew;
    // forgotten about, it's grumpy: it starts again with a roar
    if (this.fed && c.love === 0 && !c.act) this.i = 0;
    this.fed = c.love > 0;
    if (this.rock > 0 && (this.rock -= dt) <= 0) { p.pitchVel += 0.5; p.rollVel += 0.4; }
    if (this.pay > 0 && (this.pay -= dt) <= 0) {
      const eur = 5 + Math.floor(Math.random() * 8);
      this.g.jobs.earn(eur);
      this.g.ui.toast(`Five flying fish aboard, less what the tiger had: +€${eur}`, 2600);
    }
  }
}
