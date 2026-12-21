// The cruise ship: a 190 m white liner that now and then steams across the
// big lakes, as the freighter does (boats/traffic.js), and one of the big
// ships B cycles through on a lake. Built life-size: a navy-and-white hull
// decked over from stern to stem, eight decks of cabins with balconies (a
// near-sheer front with the bridge on top, terraces stepping down aft), a row
// of orange lifeboats under their davits, and on the roof a lido deck: two
// pools with tiled surrounds, hot tubs, a pair of twisting water slides off a
// tower, a bar under awnings, sun loungers and umbrellas, a sports court,
// glass windbreaks round the edge and the raked red funnel.
import { hull } from './models.js';
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { WINDOW_GLOW } from '../environment/nightLights.js';

export const CRUISE = { L: 190, beam: 30 };
let WINS = null, glowGeo = null; // the windows that light up at night (cruiseGlow)

export function modelCruiseShip(b) {
  const L = CRUISE.L, HB = CRUISE.beam / 2;
  const wins = [];
  const white = col('#f2f0ea'), navy = col('#1d2a44'), glass = col('#2a3f55'), orange = col('#e8742a'), red = col('#b52a2a');
  const teak = col('#b48a5a'), water = col('#3fb4d8'), tile = col('#e6eef0'), dark = col('#1b1b1d');
  const W = (t) => (t < 0.08 ? HB * (0.82 + t * 2.2) : t < 0.7 ? HB : HB * Math.sqrt(Math.max(0, 1 - ((t - 0.7) / 0.3) ** 2.2)));
  const H = (t) => 9 + 2.5 * Math.max(0, (t - 0.75) / 0.25) ** 2;
  hull(b, {
    L, stations: 22,
    w: W, h: H,
    k: (t) => -7.5 + 6.5 * Math.max(0, (t - 0.85) / 0.15) ** 2,
    stripeH: 1.2,
    inner: false,
    colors: { bottom: col('#7a2a24'), side: navy, stripe: white, rim: white, inner: white, floor: white, transom: navy },
  });
  // the main deck: following the hull's own outline right out to the stem and
  // the transom, so the hull is closed over (no looking down inside it)
  const N = 48;
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N, z0 = -L / 2 + t0 * L, z1 = -L / 2 + t1 * L;
    const w0 = W(t0) * 0.995, w1 = W(t1) * 0.995, y0 = H(t0) - 0.02, y1 = H(t1) - 0.02;
    b.quad([-w0, y0, z0], [w0, y0, z0], [w1, y1, z1], [-w1, y1, z1], shade(white, 0.9), [0, 1, 0]);
  }
  // a row of portholes along the hull
  for (let z = -L / 2 + 10; z < L * 0.3; z += 4) for (const sg of [-1, 1]) { b.box(sg * HB - 0.05, 5.2, z, sg * HB + 0.05, 5.9, z + 0.8, glass); wins.push([sg * HB - 0.08, 5.2, z, sg * HB + 0.08, 5.9, z + 0.8]); }

  // the superstructure: eight decks of cabins over the straight middle of the
  // hull. The front is near-sheer (each deck a metre and a bit shorter); aft
  // they step down in terraces; the top two draw in a little at the sides.
  const DECKS = 8, DH = 3.1, Y0 = 9;
  const S1 = L * 0.24, S0 = -L * 0.42; // the lowest deck's ends
  const deck = (i) => ({ y: Y0 + i * DH, front: S1 - i * 1.3, back: S0 + i * 4.2, w: HB - 1.4 - (i > 5 ? (i - 5) * 1.2 : 0) });
  for (let i = 0; i < DECKS; i++) {
    const { y, front, back, w } = deck(i);
    b.box(-w, y, back, w, y + DH, front, white, { top: shade(white, 0.93) });
    for (const sg of [-1, 1]) {
      b.box(sg * w - 0.02 * sg, y + 0.9, back + 1, sg * w + 0.02 * sg, y + 2.4, front - 1, glass); // the windows / balcony doors
      for (let z = back + 1.3; z < front - 3; z += 3.2) wins.push([sg * w - 0.06, y + 0.95, z, sg * w + 0.06, y + 2.35, z + 2.6]); // one cabin each
      if (i > 0 && i < 6) {
        b.box(Math.min(sg * w, sg * (w + 0.9)), y, back + 1, Math.max(sg * w, sg * (w + 0.9)), y + 0.12, front - 1, white); // balcony floors
        b.box(sg * (w + 0.9) - 0.04, y + 0.05, back + 1, sg * (w + 0.9) + 0.04, y + 1.05, front - 1, shade(white, 0.85)); // balcony rails
      }
    }
    // windows across the front, and on each terrace's face aft
    for (let x = -w + 1.5; x < w - 1.5; x += 2.4) {
      b.box(x, y + 0.9, front - 0.02, x + 1.6, y + 2.4, front + 0.02, glass);
      b.box(x, y + 0.9, back - 0.02, x + 1.6, y + 2.4, back + 0.02, glass);
      wins.push([x, y + 0.9, front - 0.06, x + 1.6, y + 2.4, front + 0.06], [x, y + 0.9, back - 0.06, x + 1.6, y + 2.4, back + 0.06]);
    }
  }
  const T = deck(DECKS - 1), top = T.y + DH;
  // the bridge: across the front of the top deck, its wings out over the sides
  b.box(-HB - 0.4, top - DH + 0.6, T.front - 6, HB + 0.4, top + 0.2, T.front, white);
  b.box(-HB - 0.41, top - DH + 1.5, T.front - 0.02, HB + 0.41, top - 0.5, T.front + 0.02, glass);
  wins.push([-HB - 0.41, top - DH + 1.5, T.front - 0.06, HB + 0.41, top - 0.5, T.front + 0.06]); // the bridge stays lit
  WINS = wins;
  // lifeboats along the promenade (deck 1), hung just outboard of it, all within its length
  const P = deck(0);
  for (let z = P.back + 14; z <= P.front - 18; z += 9) for (const sg of [-1, 1]) {
    const x = sg * (P.w + 0.4 + 1.3);
    b.box(x - 1.3, Y0 + DH + 0.4, z, x + 1.3, Y0 + DH + 2.4, z + 7.5, orange, { top: shade(orange, 1.1) });
    for (const dz of [1, 6.5]) b.box(Math.min(sg * P.w, sg * (P.w + 2.8)), Y0 + DH + 2.4, z + dz, Math.max(sg * P.w, sg * (P.w + 2.8)), Y0 + DH + 2.7, z + dz + 0.3, white); // davits
  }

  // ---- the lido deck, on the roof ----
  const R0 = T.back + 1, R1 = T.front - 6.5, RW = T.w - 0.6, Y = top; // its extent (z, half width) and level
  b.box(-RW, Y, R0, RW, Y + 0.15, R1, teak); // teak planking edge to edge
  // glass windbreaks all round the edge, on white posts
  const gl = col('#9fc3cf');
  for (const sg of [-1, 1]) {
    b.box(sg * RW - 0.06, Y + 0.15, R0, sg * RW + 0.06, Y + 1.4, R1, gl);
    for (let z = R0; z <= R1; z += 6) b.box(sg * RW - 0.12, Y + 0.15, z, sg * RW + 0.12, Y + 1.5, z + 0.25, white);
  }
  b.box(-RW, Y + 0.15, R0 - 0.06, RW, Y + 1.4, R0 + 0.06, gl);
  // the funnel: aft, raked, red with a black top, on a white casing
  const fz = R0 + 9;
  b.box(-5, Y + 0.15, fz - 7, 5, Y + 1.5, fz + 7, white);
  for (let k = 0; k < 6; k++) {
    const y = Y + 1.5 + k * 2, z = fz - k * 0.6;
    b.box(-4, y, z - 6, 4, y + 2, z + 6, k > 4 ? dark : red);
  }
  // a pool: tiled surround, a raised white coping, water set just below it
  const pool = (cz, hl, hw) => {
    b.box(-hw - 2, Y + 0.15, cz - hl - 2, hw + 2, Y + 0.3, cz + hl + 2, tile);
    for (const sg of [-1, 1]) {
      b.box(sg * hw - 0.25, Y + 0.3, cz - hl - 0.25, sg * hw + 0.25, Y + 0.65, cz + hl + 0.25, white);
      b.box(-hw - 0.25, Y + 0.3, cz + sg * hl - 0.25, hw + 0.25, Y + 0.65, cz + sg * hl + 0.25, white);
    }
    b.box(-hw + 0.25, Y + 0.3, cz - hl + 0.25, hw - 0.25, Y + 0.5, cz + hl - 0.25, water);
  };
  const PA = R1 - 16, PB = R1 - 44; // the main pool forward, the second one amidships
  pool(PA, 7, 5.5);
  pool(PB, 6, 4.5);
  // two round hot tubs between them
  for (const sg of [-1, 1]) {
    b.cyl(sg * 7.5, (PA + PB) / 2, Y + 0.15, Y + 0.75, 1.9, 1.9, 14, white);
    b.cyl(sg * 7.5, (PA + PB) / 2, Y + 0.75, Y + 0.78, 1.6, 1.6, 14, water);
  }
  // sun loungers in rows down both sides of the pools, each with a towel stripe
  const lounger = (x, z) => {
    b.box(x - 0.4, Y + 0.15, z, x + 0.4, Y + 0.45, z + 1.9, white);
    b.box(x - 0.4, Y + 0.45, z + 1.4, x + 0.4, Y + 0.95, z + 1.9, white); // the raised back
    b.box(x - 0.3, Y + 0.46, z + 0.3, x + 0.3, Y + 0.48, z + 1.3, col('#2f7fb5'));
  };
  for (const sg of [-1, 1]) for (let z = PB - 7; z < PA + 7; z += 2.6) {
    if (Math.abs(z - (PA + PB) / 2) < 3) continue; // (the hot tubs)
    lounger(sg * 9.6, z);
    lounger(sg * 11.2, z);
  }
  // umbrellas between the loungers: a pole and a striped cone
  for (const sg of [-1, 1]) for (const z of [PB - 4, PB + 4, PA - 4, PA + 4]) {
    b.box(sg * 10.4 - 0.06, Y + 0.15, z - 0.06, sg * 10.4 + 0.06, Y + 2.5, z + 0.06, white);
    b.cyl(sg * 10.4, z, Y + 2.3, Y + 2.9, 1.7, 0.05, 10, (z > PB ? 1 : 0) ? col('#f2f0ea') : col('#d8553a'), { noTop: true });
  }
  // the bar under its awning, aft of the second pool, with stools
  const bz = PB - 13;
  b.box(-5, Y + 0.15, bz - 1.2, 5, Y + 1.2, bz + 1.2, col('#6b4a30'), { top: col('#e9e2d0') });
  for (let x = -4; x <= 4; x += 2) b.cyl(x, bz + 2.1, Y + 0.15, Y + 0.85, 0.25, 0.25, 8, col('#8a8f92'));
  for (const sg of [-1, 1]) b.box(sg * 5.6 - 0.1, Y + 0.15, bz - 2.5, sg * 5.6 + 0.1, Y + 3.2, bz - 2.3, white);
  b.box(-6.2, Y + 3.2, bz - 3, 6.2, Y + 3.35, bz + 3, col('#2f7fb5')); // the awning
  // the water slides: a tower aft of the bar, and two tubes that twist down
  // round it and run out forward into the second pool
  const tz = bz - 10, tx = 0, TH = 11;
  b.box(tx - 2.2, Y + 0.15, tz - 2.2, tx + 2.2, Y + TH, tz + 2.2, col('#e8c040'));
  b.box(tx - 2.6, Y + TH, tz - 2.6, tx + 2.6, Y + TH + 0.3, tz + 2.6, white); // the platform
  b.cyl(tx, tz, Y + TH + 0.3, Y + TH + 2.6, 2.6, 0.3, 8, col('#2f9fd0'), { noTop: true }); // its pointed roof
  for (const [sg, c] of [[1, col('#3fc0a0')], [-1, col('#e8553a')]]) {
    // a helix out from the platform round the tower, dropping as it goes,
    // then a straight run down into the pool's aft end
    const pts = [];
    const turns = 1.25, n = 30, r = 4.2;
    for (let i = 0; i <= n; i++) {
      const f = i / n, a = sg * (Math.PI / 2 + f * turns * Math.PI * 2);
      pts.push([tx + Math.cos(a) * r, Y + TH - 0.5 - f * (TH - 4.2), tz + Math.sin(a) * r]);
    }
    const last = pts[pts.length - 1];
    pts.push([sg * 2.2, Y + 2.6, (last[2] + PB - 6) / 2], [sg * 1.6, Y + 1.0, PB - 6.2]);
    for (let i = 0; i + 1 < pts.length; i++) b.rod(pts[i], pts[i + 1], 0.55, c);
  }
  // a sports court forward of the main pool, netted, with a white line round it
  const cz = R1 - 3.5;
  b.box(-6, Y + 0.15, cz - 3, 6, Y + 0.2, cz + 3, col('#3f7d55'));
  b.box(-6, Y + 0.2, cz - 0.05, 6, Y + 1.1, cz + 0.05, white);
  // mast and radar on the bridge roof
  const br = T.front - 3;
  b.rod([0, top + 0.2, br], [0, top + 10, br - 2], 0.3, white);
  b.box(-3, top + 7, br - 2.4, 3, top + 7.4, br - 1.6, white);
  return {
    sternZ: -L / 2, gunwale: 9, deckY: 9, noOutboard: true, standing: true, driver: [0, top, br], hideDriver: true,
    eye: [0, top + 1.2, T.front + 0.6], // at the bridge windows, looking down over the bow
    funnels: [[0, Y + 13.6, fz - 3]], // its smoke (boats/funnelSmoke.js)
  };
}

/** the lit windows, for after dark (driven by WINDOW_GLOW in environment/nightLights.js) */
export function cruiseGlow() {
  if (!glowGeo && WINS) {
    const b = new MeshBuilder(false);
    const white = col('#ffffff');
    // not every cabin's at home: about two in three lit, the bridge always
    WINS.forEach(([x0, y0, z0, x1, y1, z1], i) => {
      if (i < WINS.length - 1 && Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1 > 0.66) return;
      b.box(x0, y0, z0, x1, y1, z1, white);
    });
    glowGeo = b.build();
  }
  const m = new THREE.Mesh(glowGeo || new THREE.BufferGeometry(), WINDOW_GLOW);
  m.renderOrder = 2;
  m.userData.shared = true; // (the geometry is shared: never disposed with the boat)
  return m;
}
