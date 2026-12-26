// The black galleon: a hidden boat (L, then 4), after the pirate ship of the films. Built life-size: a 40 m
// black hull (51 m with the bowsprit), 10.8 m in the beam, high in the stern with a gallery of lit windows,
// three lanterns and quarter galleries; a row of gun ports down each side; a carved woman at the bow with a bird
// in her raised hands; three masts of tattered black square sails, a spanker and jibs, with shrouds and
// ratlines, stays, and a black flag at the main. Its quirk (GalleonFlip): E rolls it right over, to sail on
// upside down, masts under the water and keel to the sky, and E again rolls it back (the camera rolls over
// with it: see camera/cameraRig.js). Its song is public/easter/boat-pirate.mp3 (core/game/boats.js).
import * as THREE from 'three';
import { hull } from '../boats/models.js';
import { col, shade, MeshBuilder } from '../world/meshbuilder.js';
import { WINDOW_GLOW } from '../environment/nightLights.js';

export const GALLEON = { L: 40, beam: 10.8 };

// the stern's windows and lanterns, recorded as the model is built, for the night glow (see galleonGlow)
let LIT = null, glowGeo = null;

const smooth = (a, c, t) => { const x = Math.max(0, Math.min(1, (t - a) / (c - a))); return x * x * (3 - 2 * x); };
// (a fixed scatter for the tatters and the holes: the same ragged sails every time)
const hash = (i, j, s) => { const v = Math.sin(i * 12.9898 + j * 78.233 + s * 37.719) * 43758.5453; return v - Math.floor(v); };

export function modelGalleon(b) {
  const L = GALLEON.L, HB = GALLEON.beam / 2;
  const tar = col('#1b1816'), black = col('#161415'), wale = col('#2c2520'), rail = col('#2a221c'), inner = col('#2e2620');
  const plank = col('#4a3d31'), dark = col('#0b0a0a'), iron = col('#1f1f22'), wood = col('#3a3029'), carve = col('#5a4a3c');
  const rope = col('#2b2622'), sailA = col('#141414'), sailB = col('#1f1d1b'), glass = col('#2a2016'), white = col('#e9e4d8');
  const lit = [];
  const litBox = (x0, y0, z0, x1, y1, z1) => { b.box(x0, y0, z0, x1, y1, z1, glass); lit.push([x0, y0, z0, x1, y1, z1]); };

  // the hull: a broad stern and a full, rounded bow; the sheer stepping up to the quarterdeck and the poop aft
  // and to the forecastle forward, with the waist low between them
  const W = (t) => (t < 0.08 ? HB * (0.78 + t * 2.75) : t < 0.6 ? HB : HB * Math.sqrt(Math.max(0, 1 - ((t - 0.6) / 0.4) ** 2.2)));
  const H = (t) => 4.6 + 2.2 * smooth(0.32, 0.29, t) + 2.0 * smooth(0.16, 0.13, t) + 2.4 * smooth(0.72, 0.75, t) + 0.6 * Math.max(0, (t - 0.9) / 0.1) ** 2;
  const K = (t) => -3.7 + 2.2 * Math.max(0, (t - 0.85) / 0.15) ** 2 + 0.8 * Math.max(0, (0.05 - t) / 0.05);
  hull(b, {
    L, stations: 30, w: W, h: H, k: K, stripeH: 0.45,
    colors: { bottom: tar, side: black, stripe: wale, rim: rail, inner, floor: inner, transom: black },
  });
  const tz = (z) => (z + L / 2) / L; // z -> t along the hull
  const wAt = (z) => W(Math.max(0, Math.min(1, tz(z))));
  // a deck at height y from za to zb, following the hull's own outline
  const deck = (za, zb, y) => {
    for (let z = za; z < zb - 1e-6; z += 1) {
      const z1 = Math.min(zb, z + 1), w0 = wAt(z) * 0.97, w1 = wAt(z1) * 0.97;
      b.quad([-w0, y, z], [w0, y, z], [w1, y, z1], [-w1, y, z1], plank, [0, 1, 0]);
    }
  };
  const POOP = 7.4, QD = 5.4, WAIST = 3.0, FC = 5.6;
  deck(-20, -14.6, POOP); deck(-20, -7.6, QD); deck(-8.2, 10.6, WAIST); deck(9.6, 19.6, FC);
  // the bulkheads across the breaks of the decks, each with a pair of doors
  for (const [z, y0, y1] of [[-7.6, WAIST, QD], [-14.6, QD, POOP], [10.0, WAIST, FC]]) {
    const w = wAt(z) * 0.97;
    b.box(-w, y0, z - 0.1, w, y1, z + 0.1, wood);
    for (const sg of [-1, 1]) b.box(sg * 1.6 - 0.55, y0, z - 0.14, sg * 1.6 + 0.55, y0 + 1.9, z + 0.14, dark);
  }
  // the wales: dark strakes along the sides
  for (const y of [0.9, 2.9]) for (let z = -19.5; z < 18; z += 1) {
    const w0 = wAt(z) + 0.03, w1 = wAt(z + 1) + 0.03;
    for (const sg of [-1, 1]) b.quad([sg * w0, y, z], [sg * w1, y, z + 1], [sg * w1, y + 0.22, z + 1], [sg * w0, y + 0.22, z], wale, [sg, 0, 0]);
  }
  // gun ports down each side, lids raised, a gun run out of each; and a few lighter guns along the waist
  for (let z = -14; z <= 14; z += 2.5) for (const sg of [-1, 1]) {
    const x = sg * (wAt(z) + 0.04);
    b.box(x - 0.05, 1.45, z - 0.45, x + 0.05, 2.3, z + 0.45, dark);
    b.quad([x, 2.3, z - 0.47], [x, 2.3, z + 0.47], [x + sg * 0.55, 2.95, z + 0.47], [x + sg * 0.55, 2.95, z - 0.47], black, [sg, -0.6, 0]);
    b.rod([x - sg * 0.3, 1.85, z], [x + sg * 1.1, 1.85, z], 0.13, iron);
  }
  for (let z = -5.5; z <= 8.5; z += 3.5) for (const sg of [-1, 1]) b.rod([sg * (wAt(z) - 1.4), WAIST + 0.6, z], [sg * (wAt(z) + 0.6), WAIST + 0.75, z], 0.1, iron);

  // the stern: two tiers of windows across the transom with a gallery between, a carved band and the taffrail
  // on top with its three lanterns (lit), quarter galleries out on each side, and the rudder
  const zs = -L / 2 - 0.06, sw = wAt(-20) - 0.3;
  for (const [y0, y1] of [[4.4, 5.3], [6.3, 7.3]]) {
    b.box(-sw, y0 - 0.15, zs - 0.06, sw, y1 + 0.15, zs + 0.06, wood);
    for (let i = 0; i < 5; i++) { const x = -sw + 0.45 + i * ((2 * sw - 0.9) / 5); litBox(x, y0, zs - 0.1, x + ((2 * sw - 0.9) / 5) - 0.3, y1, zs - 0.05); }
  }
  b.box(-sw - 0.2, 5.6, zs - 1.0, sw + 0.2, 5.75, zs, plank); // the stern gallery's floor
  for (let x = -sw; x <= sw + 0.01; x += 0.6) b.rod([x, 5.75, zs - 0.95], [x, 6.3, zs - 0.95], 0.04, carve);
  b.rod([-sw - 0.2, 6.3, zs - 0.95], [sw + 0.2, 6.3, zs - 0.95], 0.06, carve);
  b.box(-sw, 7.9, zs - 0.1, sw, 8.7, zs + 0.02, carve); // the carved band
  b.box(-sw - 0.1, 8.7, zs - 0.15, sw + 0.1, 9.2, zs + 0.4, wood, { top: shade(wood, 1.1) }); // the taffrail
  for (const x of [-3, 0, 3]) {
    b.rod([x, 9.2, zs - 0.2], [x, 9.6, zs - 0.8], 0.06, iron);
    litBox(x - 0.28, 9.4, zs - 1.15, x + 0.28, 10.3, zs - 0.6);
    b.box(x - 0.34, 10.3, zs - 1.2, x + 0.34, 10.45, zs - 0.55, iron);
  }
  for (const sg of [-1, 1]) {
    const x0 = sg * wAt(-17), x1 = sg * (wAt(-17) + 0.9);
    b.box(Math.min(x0, x1), 4.6, -19.6, Math.max(x0, x1), 8.4, -15.4, wood, { top: shade(wood, 1.1) });
    for (const z of [-19.0, -17.8, -16.6]) litBox(x1 - sg * 0.05 - 0.03, 6.0, z, x1 - sg * 0.05 + 0.03, 7.3, z + 0.8);
    b.box(Math.min(x0, x1) - 0.1, 8.4, -19.8, Math.max(x0, x1) + 0.1, 8.6, -15.2, carve);
  }
  b.box(-0.18, -3.4, -20.9, 0.18, 5.4, -20.1, wood); // the rudder

  // the bow: the knee of the head, a beakhead grating, and the figurehead: a woman leaning out under the
  // bowsprit, arms raised, a bird with its wings spread in her hands
  b.quad([0, -1.5, 19.9], [0, 6.0, 21.8], [0, 5.2, 22.1], [0, -1.6, 20.3], wood, [1, 0, 0]);
  b.box(-1.2, 5.9, 19.2, 1.2, 6.05, 21.6, plank);
  for (const sg of [-1, 1]) b.rod([sg * 1.2, 6.05, 19.3], [sg * 0.3, 6.8, 21.6], 0.06, carve); // the head rails
  b.rod([0, 4.1, 21.2], [0, 5.5, 22.0], 0.32, carve); // her body, in a long gown
  b.rod([0, 3.4, 20.9], [0, 4.3, 21.25], 0.22, carve);
  b.box(-0.17, 5.55, 21.95, 0.17, 5.95, 22.3, carve); // her head
  b.box(-0.2, 5.6, 21.85, 0.2, 6.05, 22.05, wood); // and her hair, down her back
  for (const sg of [-1, 1]) b.rod([sg * 0.26, 5.35, 21.9], [sg * 0.14, 6.25, 22.75], 0.07, carve); // her arms
  b.box(-0.12, 6.25, 22.65, 0.12, 6.45, 23.05, carve); // the bird
  for (const sg of [-1, 1]) b.quad([sg * 0.1, 6.4, 22.7], [sg * 0.75, 6.85, 22.6], [sg * 0.85, 6.7, 22.95], [sg * 0.1, 6.38, 23.0], carve, [0, 1, 0]);
  // the bowsprit and jib-boom
  const BS0 = [0, 6.6, 17], BS1 = [0, 10.2, 27], JB1 = [0, 11.8, 32];
  b.rod(BS0, BS1, 0.36, wood); b.rod([0, 9.8, 25.5], JB1, 0.18, wood);

  // a square sail hanging from a yard: a grid of cells billowing forward, torn more toward the foot (cells
  // missing, half-cells hanging), the foot ragged
  const sail = (mz, yTop, yFoot, hwTop, hwFoot, seed) => {
    const NX = 8, NY = 6, P = [];
    for (let j = 0; j <= NY; j++) {
      const v = j / NY, row = [];
      for (let i = 0; i <= NX; i++) {
        const u = (i / NX) * 2 - 1, hw = hwTop + (hwFoot - hwTop) * v;
        const rag = j === NY ? hash(i, j, seed) * 1.4 : 0;
        row.push([u * hw, yTop - v * (yTop - yFoot) + rag, mz + 0.7 + (1 - u * u) * Math.sin(Math.PI * Math.min(1, v * 1.1)) * 1.3]);
      }
      P.push(row);
    }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const v = (j + 0.5) / NY, r = hash(i, j, seed + 1), c = hash(i, j, seed + 2) < 0.5 ? sailA : sailB;
      if (r < 0.03 + 0.3 * v ** 3) continue; // a hole
      const a = P[j][i], q = P[j][i + 1], d = P[j + 1][i + 1], e = P[j + 1][i];
      if (r < 0.06 + 0.5 * v ** 3) b.tri(a, q, r < 0.04 + 0.4 * v ** 3 ? d : e, c, [0, 0, 1]); // half of it torn away
      else b.quad(a, q, d, e, c, [0, 0, 1]);
    }
  };
  // a mast at z from a deck at y0: [z, y0, lower top, topmast top, truck, [[yard y, half-length, foot y, foot half]...]]
  const MASTS = [
    [12.5, FC, 21, 31.5, 39, [[19, 8.5, 9.5, 9], [29, 6.5, 21.6, 8.3], [36.5, 4.5, 32, 6.2]]],
    [1.0, WAIST, 22, 34, 44, [[20, 9.5, 8.5, 10], [31, 7.2, 22.6, 9], [40.5, 5, 34.6, 6.8]]],
    [-10.5, QD, 17, 26, 32, [[24, 5.2, 17.6, 6.4], [30, 3.6, 26.6, 4.9]]],
  ];
  MASTS.forEach(([z, y0, top, tt, truck, yards], m) => {
    b.rod([0, y0, z], [0, top + 1, z], 0.42, wood);
    b.box(-1.4, top, z - 1.1, 1.4, top + 0.18, z + 1.1, wood); // the top
    b.rod([0, top, z], [0, tt + 1, z], 0.28, wood);
    b.box(-0.9, tt, z - 0.5, 0.9, tt + 0.14, z + 0.5, wood); // the crosstrees
    b.rod([0, tt, z], [0, truck, z], 0.16, wood);
    b.cyl(0, z, truck, truck + 0.3, 0.25, 0.25, 6, wood); // the truck
    // the yards and their sails; the fore course is hauled up to its yard
    yards.forEach(([y, hl, fy, fh], k) => {
      b.rod([-hl, y, z + 0.45], [hl, y, z + 0.45], 0.2 - k * 0.04, wood);
      if (m === 0 && k === 0) { b.rod([-hl + 0.6, y - 0.35, z + 0.75], [hl - 0.6, y - 0.35, z + 0.75], 0.32, sailA); return; }
      sail(z, y - 0.1, fy, hl - 0.4, fh, m * 10 + k);
    });
    // the shrouds, up from the sides to the top, with ratlines across them
    const t0 = tz(z), cw = W(t0) + 0.35, cy = H(t0) - 0.5, S = 5;
    for (const sg of [-1, 1]) {
      const foot = (i) => [sg * cw, cy, z - 1.8 + i * 0.75], head = (i) => [sg * 0.45, top, z - 0.4 + i * 0.2];
      for (let i = 0; i < S; i++) b.rod(foot(i), head(i), 0.045, rope);
      for (let y = cy + 0.9; y < top - 0.6; y += 0.9) {
        const f = (y - cy) / (top - cy), p = (i) => foot(i).map((q, n) => q + (head(i)[n] - q) * f);
        b.rod(p(0), p(S - 1), 0.025, rope);
      }
      // the topmast shrouds, from the edge of the top up to the crosstrees, ratlined too
      for (let i = 0; i < 3; i++) b.rod([sg * 1.3, top + 0.2, z - 0.6 + i * 0.6], [sg * 0.3, tt, z - 0.2 + i * 0.2], 0.035, rope);
      for (let y = top + 1; y < tt - 0.5; y += 1) {
        const f = (y - top) / (tt - top), x = sg * (1.3 - f);
        b.rod([x, y, z - 0.6 + f * 0.4], [x, y, z + 0.6 - f * 0.4], 0.02, rope);
      }
      // a pair of backstays from the topmast head down to the side, aft
      for (const d of [3.5, 5.5]) b.rod([sg * 0.3, tt, z], [sg * (wAt(z - d) + 0.3), H(tz(z - d)) - 0.4, z - d], 0.04, rope);
    }
  });
  const mast = (m, y) => [0, y, MASTS[m][0]];
  // the stays, forward from each mast
  for (const [a, c] of [[mast(0, 21), [0, 8.6, 22.5]], [mast(0, 31.5), [0, 10.1, 26.5]], [mast(0, 39), JB1], [mast(1, 22), [0, FC + 1, 11.5]], [mast(1, 34), mast(0, 21.5)], [mast(1, 44), mast(0, 31.8)], [mast(2, 17), [0, WAIST + 1, 2.3]], [mast(2, 26), mast(1, 22.5)]])
    b.rod(a, c, 0.06, rope);
  // the jibs, on the stays to the bowsprit and jib-boom: one torn half away
  b.tri([0, 30, 13.6], [0, 11.0, 26.2], [0, 12.0, 17.5], sailA, [1, 0, 0]);
  b.tri([0, 37.5, 13.2], [0, 12.2, 31.2], [0, 22, 20], sailB, [1, 0, 0]);
  b.tri([0, 22, 20], [0, 12.2, 31.2], [0, 13.5, 24], sailA, [1, 0, 0]);
  // the spanker aft of the mizzen: gaff and boom, the sail between them ragged along its foot
  const mz = MASTS[2][0];
  b.rod([0, 16, mz - 0.4], [0, 19.5, -18.5], 0.16, wood);
  b.rod([0, QD + 2.2, mz - 0.4], [0, QD + 2.6, -21.5], 0.16, wood);
  for (let k = 0; k < 5; k++) {
    const f0 = k / 5, f1 = (k + 1) / 5, lerp = (p, q, f) => p.map((v, n) => v + (q[n] - v) * f);
    const g0 = lerp([0, 15.8, mz - 0.5], [0, 19.3, -18.4], f0), g1 = lerp([0, 15.8, mz - 0.5], [0, 19.3, -18.4], f1);
    const b0 = lerp([0, QD + 2.6, mz - 0.5], [0, QD + 3.0, -21.3], f0), b1 = lerp([0, QD + 2.6, mz - 0.5], [0, QD + 3.0, -21.3], f1);
    b0[1] += hash(k, 0, 77) * 2; b1[1] += hash(k + 1, 0, 77) * 2;
    if (k === 3) b.tri(g0, g1, b0, sailB, [1, 0, 0]);
    else b.quad(g0, g1, b1, b0, k % 2 ? sailA : sailB, [1, 0, 0]);
  }
  // the black flag at the main truck, a white skull over crossed bones on both faces
  const ft = MASTS[1][4];
  b.quad([0, ft - 0.2, 1.0], [0, ft - 0.2, -2.8], [0, ft - 2.6, -3.0], [0, ft - 2.5, 1.0], black, [1, 0, 0]);
  for (const sg of [-1, 1]) {
    const x = sg * 0.03;
    b.box(x - 0.01, ft - 1.35, -1.35, x + 0.01, ft - 0.75, -0.75, white);
    b.quad([x, ft - 2.05, -1.9], [x, ft - 1.95, -2.0], [x, ft - 1.15, -0.2], [x, ft - 1.25, -0.1], white, [sg, 0, 0]);
    b.quad([x, ft - 2.05, -0.1], [x, ft - 1.95, -0.0], [x, ft - 1.15, -1.8], [x, ft - 1.25, -1.9], white, [sg, 0, 0]);
  }

  // on deck: the wheel and binnacle on the quarterdeck, a capstan, gratings and a ship's boat in the waist
  const WZ = -11.5;
  b.box(-0.2, QD, WZ - 0.2, 0.2, QD + 0.9, WZ + 0.2, wood);
  b.cyl(0, WZ, QD + 1.4, QD + 1.48, 0.12, 0.12, 6, wood);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, a1 = ((k + 1) / 8) * Math.PI * 2, c = [0, QD + 1.45, WZ - 0.15];
    const p = (r, q) => [Math.cos(q) * r, c[1] + Math.sin(q) * r, c[2]];
    b.rod(p(0.1, a), p(1.0, a), 0.03, carve); // the spokes, out past the rim for handles
    b.rod(p(0.75, a), p(0.75, a1), 0.05, wood);
  }
  b.box(-0.35, QD, WZ + 1.4, 0.35, QD + 1.1, WZ + 2.0, wood, { top: shade(wood, 1.15) }); // the binnacle
  b.cyl(0, -3.5, WAIST, WAIST + 1.1, 0.55, 0.45, 8, wood); // the capstan
  for (const z of [3.8, 7.2]) b.box(-1.5, WAIST, z - 1.1, 1.5, WAIST + 0.35, z + 1.1, wood, { top: shade(plank, 0.6) });
  b.box(-1.0, WAIST + 0.35, -1.5, 1.0, WAIST + 1.1, 2.8, wood, { top: shade(wood, 0.7) }); // the ship's boat on the hatch
  LIT = lit;
  return {
    sternZ: -L / 2, gunwale: H(0.5), noOutboard: true, standing: true, hideDriver: true,
    driver: [0, QD, WZ - 0.9], passenger: [1.6, WAIST, 0],
    eye: [1.2, POOP + 1.9, -15.2], // up at the poop's forward edge behind the wheel, looking over it and down the waist (off the centre line: the mizzen's dead ahead)
    deckY: WAIST,
  };
}

/** the stern windows and lanterns, lit after dark (WINDOW_GLOW fades them in with the nav lights). Build the
 *  model first */
export function galleonGlow() {
  if (!glowGeo && LIT) {
    const b = new MeshBuilder(false), white = col('#ffffff');
    for (const [x0, y0, z0, x1, y1, z1] of LIT) b.box(x0 - 0.02, y0, z0 - 0.02, x1 + 0.02, y1, z1 + 0.02, white);
    glowGeo = b.build();
  }
  const m = new THREE.Mesh(glowGeo || new THREE.BufferGeometry(), WINDOW_GLOW);
  m.renderOrder = 2;
  m.userData.shared = true; // (the geometry is shared: never disposed with the boat)
  return m;
}

const FLIP_TIME = 3.2; // s to roll right over (or back)

/** the galleon's quirk: E rolls it right over to go on upside down, and E again rolls it back (p.flip, the roll in
 *  radians: player.js), the camera with it. Upright it sails by the wind, as the sailboat does, with the quick tack on
 *  G since E's taken; masts under, it drives without it (player.js: sailing) */
export class GalleonFlip {
  constructor(g, p) {
    this.g = g;
    this.u = 0; // 0 upright .. 1 upside down
    this.want = 0;
    p.flip = 0;
  }

  get msg() {
    const p = this.g.player;
    if (this.want) return 'E: roll back up';
    return p.throttle > 0.4 && p.sailEff < 0.3 ? 'In irons: turn across the wind to fill the sails' : 'E: up is down · G: quick tack';
  }

  tack(p) {
    if (this.want || !p.sailing) return this.g.ui.toast('Roll back up first: the sails are under the water', 1800);
    this.g.abilities.quickTack(p, 10); // (a long hull: it takes its time coming round)
    this.g.ui.toast('Ready about… tacking through the wind', 1800);
  }

  trigger() {
    this.want = this.want ? 0 : 1;
    this.g.audio.whoosh();
    this.g.ui.toast(this.want ? 'Up is down' : 'Rolling back up', 1800);
  }

  update(dt, p) {
    this.u += Math.sign(this.want - this.u) * Math.min(Math.abs(this.want - this.u), dt / FLIP_TIME);
    p.flip = smooth(0, 1, this.u) * Math.PI;
  }

  dispose(p) { p.flip = 0; }
}
