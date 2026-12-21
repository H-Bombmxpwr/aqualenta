// The cruise ship: a 190 m white liner that now and then steams across the
// big lakes, as the freighter does. Traffic only (boats/traffic.js): far too
// big to drive. Built life-size: a navy-and-white hull, eight decks of cabins
// with balconies stepping back toward the stern, a row of orange lifeboats,
// the pool deck and a raked funnel in the line's red.
import { hull } from './models.js';
import { col, shade } from '../world/meshbuilder.js';

export const CRUISE = { L: 190, beam: 30 };

export function modelCruiseShip(b) {
  const L = CRUISE.L, HB = CRUISE.beam / 2;
  const white = col('#f2f0ea'), navy = col('#1d2a44'), glass = col('#2a3f55'), orange = col('#e8742a'), red = col('#b52a2a'), teak = col('#b48a5a'), blue = col('#3fa6c8');
  const sec = hull(b, {
    L, stations: 22,
    w: (t) => (t < 0.08 ? HB * (0.82 + t * 2.2) : t < 0.7 ? HB : HB * Math.sqrt(Math.max(0, 1 - ((t - 0.7) / 0.3) ** 2.2))),
    h: (t) => 9 + 2.5 * Math.max(0, (t - 0.75) / 0.25) ** 2,
    k: (t) => -7.5 + 6.5 * Math.max(0, (t - 0.85) / 0.15) ** 2,
    stripeH: 1.2,
    inner: false,
    colors: { bottom: col('#7a2a24'), side: navy, stripe: white, rim: white, inner: white, floor: white, transom: navy },
  });
  // the main deck
  const d0 = sec(0.02), d1 = sec(0.86);
  b.box(-HB + 0.5, 8, d0.z + 1, HB - 0.5, 9.1, d1.z, white);
  // a row of portholes along the hull
  for (let z = -L / 2 + 10; z < L * 0.3; z += 4) for (const sg of [-1, 1]) b.box(sg * HB - 0.05, 5.2, z, sg * HB + 0.05, 5.9, z + 0.8, glass);
  // the superstructure: decks of cabins, each a little shorter, balconies all along
  const DECKS = 8, DH = 3.1;
  for (let i = 0; i < DECKS; i++) {
    const y = 9.1 + i * DH, back = -L / 2 + 14 + i * 2.5, front = L * 0.22 - i * 3.2, w = HB - 1.2 - (i > 5 ? (i - 5) * 1.5 : 0);
    b.box(-w, y, back, w, y + DH, front, white, { top: shade(white, 0.93) });
    for (const sg of [-1, 1]) {
      b.box(sg * w - 0.02 * sg, y + 0.9, back + 1, sg * w + 0.02 * sg, y + 2.4, front - 1, glass); // the windows / balcony doors
      if (i < 6) b.box(sg * (w + 0.9) - 0.04, y + 0.05, back + 1, sg * (w + 0.9) + 0.04, y + 1.05, front - 1, shade(white, 0.85)); // balcony rails
      if (i < 6) b.box(Math.min(sg * w, sg * (w + 0.9)), y, back + 1, Math.max(sg * w, sg * (w + 0.9)), y + 0.12, front - 1, white); // balcony floors
    }
    // the bridge front, glazed, on the top deck forward
    if (i === DECKS - 1) {
      b.box(-w - 3, y, front - 6, w + 3, y + DH, front, white);
      b.box(-w - 3.01, y + 1, front - 0.02, w + 3.01, y + 2.5, front + 0.02, glass);
    }
  }
  const top = 9.1 + DECKS * DH;
  // lifeboats hung outboard of deck 2
  for (let z = -40; z <= 50; z += 9) for (const sg of [-1, 1]) {
    const x = sg * (HB - 0.3);
    b.box(x - 1.3, 12.2, z, x + 1.3, 14.2, z + 7.5, orange, { top: shade(orange, 1.1) });
  }
  // the pool deck: teak, two blue pools, a water slide, sun loungers
  b.box(-HB + 2, top, -30, HB - 2, top + 0.2, 45, teak);
  b.box(-7, top + 0.2, 0, 7, top + 0.3, 14, blue);
  b.box(-5, top + 0.2, 22, 5, top + 0.3, 30, blue);
  for (let z = -24; z < 40; z += 3) for (const sg of [-1, 1]) if (z < -2 || z > 32) b.box(sg * 9 - 0.5, top + 0.2, z, sg * 9 + 0.5, top + 0.5, z + 1.8, white);
  b.rod([8, top + 0.3, 16], [10, top + 9, 8], 0.6, col('#3fc0a0'));
  b.rod([10, top + 9, 8], [6, top + 4, -2], 0.6, col('#e8c040'));
  // the funnel: raked aft, red with a black top
  for (let k = 0; k < 6; k++) {
    const y = top + 0.2 + k * 2, z = -48 - k * 0.6;
    b.box(-4, y, z - 6, 4, y + 2, z + 6, k > 4 ? col('#1b1b1d') : red);
  }
  // masts and radar on the bridge roof
  const br = L * 0.22 - (DECKS - 1) * 3.2 - 3;
  b.rod([0, top, br], [0, top + 12, br - 2], 0.3, white);
  b.box(-3, top + 9, br - 2.4, 3, top + 9.4, br - 1.6, white);
  return { sternZ: -L / 2, gunwale: 9, noOutboard: true, driver: [0, top, br], hideDriver: true };
}
