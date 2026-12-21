// The cruise ship: a 190 m white liner that now and then steams across the
// big lakes, as the freighter does (boats/traffic.js), and one of the big
// ships B cycles through on a lake. Built life-size: a navy-and-white hull
// decked over from stern to stem, eight decks of cabins with balconies (a
// near-sheer front with the bridge on top and the captain's post out on its
// starboard wing, terraces stepping down aft), a row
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
/** where the helicopter sits on the foredeck (filled in by the model) */
export const HELI = { z: 70, y: 10 };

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
  // the captain's post: an enclosed bridge wing on the starboard side (local -x),
  // standing out past the hull so the ship is conned looking down its flank
  // when docking. A real room: floor, roof and walls, open windows ahead and
  // outboard (mullions, no glass to see through), the docking console with its
  // screens and joystick, the captain's chair, a chart table, a lamp, a plant
  // and a picture. You stand at the back of it (the cockpit view) behind the
  // captain at the console.
  const WX0 = -HB - 4.2, WX1 = -HB - 0.4, WY = top - DH + 0.6, WZ0 = T.front - 6, WZ1 = T.front + 0.6;
  const WT = top + 0.2, sill = WY + 1.05, head = WT - 0.35, wood = col('#7a4f2e'), floor = col('#5d6670');
  b.box(WX0, WY - 0.9, WZ0, WX1, WY, WZ1, shade(white, 0.85), { top: floor }); // the floor, and its underside
  b.box(WX0 - 0.2, WT, WZ0 - 0.2, WX1, WT + 0.3, WZ1 + 0.2, white, { bottom: shade(white, 0.95) }); // the roof
  b.box(WX0, WY, WZ0, WX1, WT, WZ0 + 0.15, white); // the aft wall
  // ahead: a low wall to the sill, a header, and mullions between the panes
  b.box(WX0, WY, WZ1 - 0.15, WX1, sill, WZ1, white);
  b.box(WX0, head, WZ1 - 0.15, WX1, WT, WZ1, white);
  for (let k = 0; k <= 3; k++) { const x = WX0 + ((WX1 - WX0) * k) / 3; b.box(x - 0.06, sill, WZ1 - 0.12, x + 0.06, head, WZ1, dark); }
  // outboard: the same, along the side
  b.box(WX0, WY, WZ0, WX0 + 0.15, sill, WZ1, white);
  b.box(WX0, head, WZ0, WX0 + 0.15, WT, WZ1, white);
  for (let k = 0; k <= 4; k++) { const z = WZ0 + ((WZ1 - WZ0) * k) / 4; b.box(WX0, sill, z - 0.06, WX0 + 0.12, head, z + 0.06, dark); }
  const capX = (WX0 + WX1) / 2;
  // the console along the front windows: dark, with lit screens and a joystick
  b.box(WX0 + 0.3, WY, WZ1 - 1.0, WX1 - 0.3, WY + 1.0, WZ1 - 0.2, dark, { top: col('#2c3138') });
  for (const x of [capX - 1.1, capX, capX + 1.1]) b.box(x - 0.42, WY + 1.0, WZ1 - 0.6, x + 0.42, WY + 1.45, WZ1 - 0.5, col('#3f8fd0'));
  b.rod([capX - 0.5, WY + 1.0, WZ1 - 0.75], [capX - 0.5, WY + 1.25, WZ1 - 0.75], 0.05, col('#c9c9c9')); // the joystick
  b.box(capX + 0.4, WY + 1.0, WZ1 - 0.85, capX + 0.7, WY + 1.08, WZ1 - 0.7, col('#d23a2e')); // a red button
  // the captain's chair, set back from the console
  b.box(capX - 0.35, WY, WZ1 - 2.3, capX + 0.35, WY + 0.6, WZ1 - 1.7, col('#2a2d33'));
  b.box(capX - 0.35, WY + 0.6, WZ1 - 2.45, capX + 0.35, WY + 0.95, WZ1 - 2.3, col('#2a2d33')); // a low back: the captain shows over it
  // a chart table against the inboard wall, a chart on it
  b.box(WX1 - 1.1, WY, WZ0 + 1.2, WX1 - 0.15, WY + 0.95, WZ0 + 2.6, wood);
  b.box(WX1 - 1.0, WY + 0.95, WZ0 + 1.3, WX1 - 0.25, WY + 0.97, WZ0 + 2.4, col('#e8dcb8'));
  // a plant in the aft corner, a picture of the ship's first captain, a ceiling lamp
  b.cyl(WX0 + 0.55, WZ0 + 0.55, WY, WY + 0.45, 0.25, 0.2, 8, col('#8a4a2a'));
  b.cyl(WX0 + 0.55, WZ0 + 0.55, WY + 0.45, WY + 1.1, 0.35, 0.1, 7, col('#3f7d3a'));
  b.box(capX - 0.4, WY + 1.4, WZ0 + 0.16, capX + 0.4, WY + 2.0, WZ0 + 0.2, col('#c9a24a'));
  b.box(capX - 0.32, WY + 1.48, WZ0 + 0.2, capX + 0.32, WY + 1.92, WZ0 + 0.22, col('#4a5a6a'));
  b.box(capX - 0.3, WT - 0.08, (WZ0 + WZ1) / 2 - 0.3, capX + 0.3, WT, (WZ0 + WZ1) / 2 + 0.3, col('#fff2c8'));
  wins.push([capX - 0.3, WT - 0.09, (WZ0 + WZ1) / 2 - 0.3, capX + 0.3, WT - 0.01, (WZ0 + WZ1) / 2 + 0.3]); // the lamp's lit at night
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
  // the radar mast on the bridge roof: a tapered pylon with a platform of
  // radomes and a scanner (no crossbar: from the bow it read as a cross)
  const br = T.front - 3;
  b.box(-1.1, top + 0.2, br - 3.2, 1.1, top + 4.2, br - 0.8, white);
  b.box(-0.7, top + 4.2, br - 2.8, 0.7, top + 7.2, br - 1.2, white);
  b.box(-2.6, top + 7.2, br - 3.4, 2.6, top + 7.5, br - 0.6, shade(white, 0.92)); // the platform
  for (const x of [-1.6, 1.6]) b.cyl(x, br - 2, top + 7.5, top + 9.1, 0.9, 0.35, 10, white); // radomes
  b.box(-2.4, top + 8.3, br - 1.05, 2.4, top + 8.6, br - 0.75, dark); // the scanner
  b.rod([0, top + 7.5, br - 2], [0, top + 11, br - 2], 0.09, white); // a light pole
  b.box(-0.18, top + 11, br - 2.18, 0.18, top + 11.3, br - 1.82, col('#ffd86a'));

  // ---- the foredeck: mooring deck, helipad and the breakwater ----
  const tAt = (z) => (z + L / 2) / L, yAt = (z) => H(tAt(z)), wAt = (z) => W(tAt(z));
  const F0 = deck(0).front, F1 = L / 2 - 2.5;
  const paint = col('#5f716b'), steel = col('#3a3d42'), yellow = col('#f2c230');
  // the painted deck, a hand's breadth over the plating, inside a white bulwark
  const NF = 20;
  for (let i = 0; i < NF; i++) {
    const z0 = F0 + ((F1 - F0) * i) / NF, z1 = F0 + ((F1 - F0) * (i + 1)) / NF;
    const w0 = wAt(z0) - 1.2, w1 = wAt(z1) - 1.2;
    if (w1 < 0.5) break;
    b.quad([-w0, yAt(z0) + 0.04, z0], [w0, yAt(z0) + 0.04, z0], [w1, yAt(z1) + 0.04, z1], [-w1, yAt(z1) + 0.04, z1], paint, [0, 1, 0]);
    for (const sg of [-1, 1]) {
      const o0 = (wAt(z0) - 0.15) * sg, o1 = (wAt(z1) - 0.15) * sg;
      b.quad([o0, yAt(z0), z0], [o1, yAt(z1), z1], [o1, yAt(z1) + 1.3, z1], [o0, yAt(z0) + 1.3, z0], white, [sg, 0, 0]); // bulwark
    }
  }
  // the breakwater: a V of steel wall that throws green water aside before it reaches the cabins
  const bw = F0 + 9, bwY = yAt(bw);
  for (const sg of [-1, 1]) {
    const e = [sg * (wAt(bw) - 1.3), bwY, bw - 2], m = [0, bwY, bw + 5];
    b.quad(e, m, [m[0], m[1] + 1.8, m[2]], [e[0], e[1] + 1.8, e[2]], white, [sg * 0.6, 0, 0.8]);
  }
  // the helipad: a yellow ring and an H, between the breakwater and the bow.
  // The deck rises toward the bow here, so everything on it is laid on the slope
  const hz = bw + 17, HR = Math.min(8, wAt(hz) - 2.5);
  const lay = (x0, z0, x1, z1, c, dy) => b.quad([x0, yAt(z0) + dy, z0], [x1, yAt(z0) + dy, z0], [x1, yAt(z1) + dy, z1], [x0, yAt(z1) + dy, z1], c, [0, 1, 0]);
  const disc = (r, c, dy) => {
    for (let k = 0; k < 28; k++) {
      const a0 = (k / 28) * Math.PI * 2, a1 = ((k + 1) / 28) * Math.PI * 2;
      const P = (a) => { const x = Math.cos(a) * r, z = hz + Math.sin(a) * r; return [x, yAt(z) + dy, z]; };
      b.quad([0, yAt(hz) + dy, hz], [0, yAt(hz) + dy, hz], P(a1), P(a0), c, [0, 1, 0]);
    }
  };
  disc(HR, yellow, 0.08);
  disc(HR - 0.7, col('#2f3f3a'), 0.1);
  lay(-2.4, hz - 2.6, -1.5, hz + 2.6, white, 0.12);
  lay(1.5, hz - 2.6, 2.4, hz + 2.6, white, 0.12);
  lay(-1.5, hz - 0.45, 1.5, hz + 0.45, white, 0.12);
  HELI.z = hz; HELI.y = yAt(hz) + 0.1;
  // the mooring deck at the bow: two windlasses, their chains to the hawse pipes, bollards
  const wz = L / 2 - 20, wy = yAt(wz) + 0.04;
  for (const sg of [-1, 1]) {
    const x = sg * 3.2;
    b.box(x - 1.3, wy, wz - 1.2, x + 1.3, wy + 0.5, wz + 1.2, steel); // its bed
    b.cyl(x, wz, wy + 0.5, wy + 1.6, 0.95, 0.95, 12, col('#b23a2e')); // the gypsy, red
    b.cyl(x, wz, wy + 1.6, wy + 1.8, 1.15, 1.15, 12, steel);
    const hz2 = wz + 9, hx = sg * (wAt(hz2) - 1.6), hy2 = yAt(hz2) + 0.1;
    b.rod([x, wy + 0.8, wz + 0.9], [hx, hy2, hz2], 0.16, col('#55585e')); // the chain
    b.cyl(hx, hz2, hy2 - 0.05, hy2 + 0.15, 0.55, 0.55, 10, steel); // the hawse pipe
    // the anchor, stowed in its pocket on the hull side
    const az = hz2 - 1, ax = sg * (wAt(az) + 0.02), ay = yAt(az) - 3.2;
    b.box(Math.min(ax, ax + sg * 0.25), ay - 1.6, az - 0.9, Math.max(ax, ax + sg * 0.25), ay + 0.4, az + 0.9, dark);
    // bollards along each side
    for (let z = F0 + 4; z < L / 2 - 8; z += 12) {
      const bx = sg * (wAt(z) - 2.2), by = yAt(z) + 0.04;
      for (const dz of [-0.6, 0.6]) b.cyl(bx, z + dz, by, by + 0.8, 0.28, 0.28, 8, steel);
    }
  }
  // a jack staff at the stem, and the forward capstan
  b.rod([0, yAt(F1 - 1) + 1.2, F1 - 1], [0, yAt(F1 - 1) + 6, F1 - 1.2], 0.1, white);
  b.cyl(0, wz - 7, yAt(wz - 7), yAt(wz - 7) + 0.9, 0.6, 0.5, 10, steel);
  return {
    sternZ: -L / 2, gunwale: 9, deckY: 9, noOutboard: true, standing: true, driver: [capX, WY + 0.15, WZ1 - 2.0], // the captain, in the chair at the console
    eye: [capX - 0.55, WY + 1.95, WZ1 - 3.1], eyeBehind: true, // you: just over the captain’s right shoulder (starboard, -x)
    helipad: [0, HELI.y, HELI.z], // where the helicopter sits (boats/cruiseHeli.js)
    searchlight: [0, yAt(L / 2 - 9), L / 2 - 9], // (on the deck right forward, past the helipad and the windlasses)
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
