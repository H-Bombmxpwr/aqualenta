// The ocean liner: a 228 m four-funnelled steamer of the old school, a hidden
// boat (L then 2 on a big lake; 1 is the party yacht), with its own movie scene
// (easter/maidenVoyage.js). Built life-size: a
// black hull over red, a white band at the sheer, a white superstructure of
// promenade decks with rows of windows, a boat deck lined with lifeboats under
// their davits, four raked buff funnels with black tops, and two tall masts
// with a wire strung between them.
import * as THREE from 'three';
import { hull } from './models.js';
import { col, shade, MeshBuilder } from '../world/meshbuilder.js';
import { WINDOW_GLOW } from '../environment/nightLights.js';

// every window's box, recorded as the model is built, for the night glow (see linerGlow)
let WINS = null, glowGeo = null;

export const LINER = { L: 228, beam: 28 };

export function modelLiner(b) {
  const L = LINER.L, HB = LINER.beam / 2;
  const black = col('#141516'), red = col('#8a2a22'), white = col('#efece3'), buff = col('#d6a04a'), dark = col('#1b1b1d');
  const glass = col('#2a3440'), teak = col('#b48a5a'), wood = col('#e9e2d0'), steel = col('#8a8f92');
  const DECK = 12; // the main deck, above the water
  const wins = [];
  // a window: dark glass by day, and remembered so it can glow at night
  const win = (x0, y0, z0, x1, y1, z1) => { b.box(x0, y0, z0, x1, y1, z1, glass); wins.push([x0, y0, z0, x1, y1, z1]); };
  // a long straight sheer, a counter stern and a plumb, fine bow
  const W = (t) => (t < 0.06 ? HB * (0.7 + t * 5) : t < 0.72 ? HB : HB * Math.sqrt(Math.max(0, 1 - ((t - 0.72) / 0.28) ** 2.4)));
  const H = (t) => DECK + 1.5 * Math.max(0, (t - 0.8) / 0.2) ** 2 + 0.8 * Math.max(0, (0.08 - t) / 0.08);
  hull(b, {
    L, stations: 26,
    w: W,
    h: H,
    k: (t) => -10 + 9 * Math.max(0, (t - 0.9) / 0.1) ** 2,
    stripeH: 1.1,
    inner: false,
    colors: { bottom: red, side: black, stripe: white, rim: white, inner: white, floor: white, transom: black },
  });
  // the main deck, teak: following the hull's own outline from the counter
  // stern right out to the stem (rising with the sheer), so it fits the hull
  // exactly, with no corners hanging over and no looking down inside
  const N = 56;
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N, z0 = -L / 2 + t0 * L, z1 = -L / 2 + t1 * L;
    const w0 = W(t0) * 0.995, w1 = W(t1) * 0.995, y0 = H(t0) - 0.02, y1 = H(t1) - 0.02;
    b.quad([-w0, y0, z0], [w0, y0, z0], [w1, y1, z1], [-w1, y1, z1], teak, [0, 1, 0]);
  }
  // a white band of hull plating along the top, with portholes in rows below
  for (const sg of [-1, 1]) {
    b.box(sg * HB - 0.06, DECK - 3.2, -L * 0.38, sg * HB + 0.06, DECK - 0.4, L * 0.3, white);
    for (const y of [DECK - 6, DECK - 8.2]) for (let z = -L * 0.42; z < L * 0.36; z += 3.2) win(sg * HB - 0.07, y, z, sg * HB + 0.07, y + 0.7, z + 0.7);
  }
  // the superstructure: three promenade decks and the boat deck, a little
  // shorter each way, windows all along
  const S0 = -L * 0.3, S1 = L * 0.22, DH = 3;
  for (let i = 0; i < 4; i++) {
    const y = DECK + i * DH, back = S0 + i * 3, front = S1 - i * 2, w = HB - 1.4 - i * 0.6;
    b.box(-w, y, back, w, y + DH, front, white, { top: shade(white, 0.92) });
    for (const sg of [-1, 1]) for (let z = back + 2; z < front - 2; z += 2.6) win(sg * w - 0.05, y + 0.9, z, sg * w + 0.05, y + 2.1, z + 1.5);
    for (let x = -w + 2; x < w - 2; x += 2.6) win(x, y + 0.9, front - 0.05, x + 1.5, y + 2.1, front + 0.05); // forward windows
  }
  const BOAT = DECK + 4 * DH; // the boat deck
  // the bridge: a narrow white house across the front of the boat deck, wings out to the sides
  const bz = S1 - 8;
  b.box(-HB + 2, BOAT, bz - 5, HB - 2, BOAT + 3.2, bz, white);
  win(-HB + 2.01, BOAT + 1.2, bz - 0.06, HB - 2.01, BOAT + 2.6, bz + 0.06);
  b.box(-HB + 2, BOAT + 3.2, bz - 5.3, HB - 2, BOAT + 3.6, bz + 0.3, white);
  b.box(-HB - 0.6, BOAT + 2.4, bz - 2.5, HB + 0.6, BOAT + 2.7, bz, white); // the bridge wings
  // lifeboats along both sides of the boat deck, each under a pair of davits
  for (let z = S0 + 10; z < bz - 10; z += 10) for (const sg of [-1, 1]) {
    const x = sg * (HB - 3.2);
    b.box(x - 1.2, BOAT + 0.8, z, x + 1.2, BOAT + 2.1, z + 7.5, white, { top: shade(white, 1.05) });
    b.box(x - 1.25, BOAT + 0.8, z, x + 1.25, BOAT + 1.1, z + 7.5, col('#7a4a2a')); // the wooden gunwale
    for (const dz of [0.6, 6.9]) b.rod([sg * (HB - 4.4), BOAT, z + dz], [x, BOAT + 3, z + dz], 0.15, steel);
  }
  // four buff funnels with black tops, raked aft, and ventilators between them
  const F = [L * 0.13, L * 0.03, -L * 0.07, -L * 0.17];
  // only the first three ever smoked: the fourth was a dummy, there for the look (and the galley vents)
  const funnels = F.slice(0, 3).map((fz) => [0, BOAT + 21.2, fz - 3.3]);
  for (const [i, fz] of F.entries()) {
    const H = 21, seg = 7;
    for (let k = 0; k < seg; k++) {
      const y = BOAT + (k / seg) * H, z = fz - k * 0.55;
      b.cyl(0, z, y, y + H / seg + 0.02, 3.6, 3.6, 12, k >= seg - 2 ? dark : buff, k < seg - 1 ? { noTop: true } : {});
    }
    // a pair of cowl ventilators beside each (not the last: that one's a dummy, as was the fashion)
    if (i < 3) for (const sg of [-1, 1]) {
      b.cyl(sg * 6, fz + 5, BOAT, BOAT + 3, 0.5, 0.5, 8, white);
      b.cyl(sg * 6, fz + 5.3, BOAT + 3, BOAT + 4, 0.9, 0.9, 8, white);
    }
  }
  // the forecastle and the well deck forward: hatches, winches and the foremast
  for (const z of [L * 0.27, L * 0.33]) b.box(-4, DECK, z - 3, 4, DECK + 1.2, z + 3, shade(wood, 0.8), { top: col('#5f5a52') });
  for (const sg of [-1, 1]) b.cyl(sg * 7, L * 0.3, DECK, DECK + 1.6, 0.9, 0.9, 8, dark);
  const fm = L * 0.36, am = -L * 0.34, MH = 52;
  b.rod([0, DECK, fm], [0, DECK + MH, fm - 3], 0.55, col('#c49a5a'));
  b.rod([0, DECK + MH * 0.7, fm - 2], [0, DECK + MH * 0.7 + 3.5, fm - 2.2], 1.4, white); // the crow's nest
  // the aft deck: hatches, the mainmast, a docking bridge at the stern
  for (const z of [-L * 0.37, -L * 0.42]) b.box(-4, DECK, z - 3, 4, DECK + 1.2, z + 3, shade(wood, 0.8), { top: col('#5f5a52') });
  b.rod([0, DECK, am], [0, DECK + MH - 4, am - 3], 0.5, col('#c49a5a'));
  b.box(-HB + 1, DECK + 3, -L * 0.45, HB - 1, DECK + 3.4, -L * 0.44, white);
  // the wire between the mastheads, over the funnels
  b.rod([0, DECK + MH, fm - 3], [0, DECK + MH - 4, am - 3], 0.08, dark);
  // a flagstaff at the stern
  b.rod([0, DECK + 1.5, -L / 2 + 2], [0, DECK + 9, -L / 2 + 1], 0.12, white);
  WINS = wins;
  return {
    sternZ: -L / 2, gunwale: DECK, noOutboard: true, hideDriver: true, standing: true,
    driver: [0, BOAT, bz - 2], passenger: [3, BOAT, bz - 3],
    eye: [4, BOAT + 2.2, bz + 0.6], // at the bridge windows (beside the foremast), looking down the foredeck
    deckY: DECK,
    funnels, // its smoke (boats/funnelSmoke.js)
  };
}

/** the liner's windows, lit: a mesh over every window that shows after dark
 * (WINDOW_GLOW fades it in with the nav lights). Build the model first. */
export function linerGlow() {
  if (!glowGeo && WINS) {
    const b = new MeshBuilder(false);
    const white = col('#ffffff');
    // a hair proud of the glass, and lit in a pattern: not every cabin's at home
    WINS.forEach(([x0, y0, z0, x1, y1, z1], i) => {
      if (Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1 > 0.62) return;
      const ex = x1 - x0 < 0.3 ? 0.03 : 0, ez = z1 - z0 < 0.3 ? 0.03 : 0;
      b.box(x0 - ex, y0, z0 - ez, x1 + ex, y1, z1 + ez, white);
    });
    glowGeo = b.build();
  }
  const m = new THREE.Mesh(glowGeo || new THREE.BufferGeometry(), WINDOW_GLOW);
  m.renderOrder = 2;
  m.userData.shared = true; // (the geometry is shared: never disposed with the boat)
  return m;
}
