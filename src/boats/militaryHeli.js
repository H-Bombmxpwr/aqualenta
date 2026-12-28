// The military helicopter, in the Black Hawk's and Seahawk's mould: a long low cabin with a sliding door each side, two
// engines on the roof either side of the rotor's mast, four drooping blades, and a tail rotor canted over on top of a
// swept fin. Olive at the sea fortress (its pads and its flights: life/fortressLife.js), grey on the carriers' decks,
// where the parked ones have their blades swept back and their tail folded round alongside, as a navy's do
// (boats/carrierModel.js). One at the fortress can be taken out (MilitaryHeli in seaHeli.js). No markings: an invented navy's and army's.
import { col, shade } from '../world/meshbuilder.js';
import { loft, slab } from './jet.js';

const HINGE = -5.2; // z where the navy's tail folds
/** its parts that turn: the rotor's hub and the tail rotor's (its axis `cant` rad off level), the blades' lengths (m);
 *  half: how much room it takes on deck, folded and spread [half width, half length] */
export const MILITARY = { hub: [0, 3.42, 0.35], tail: [-0.34, 3.72, -9.35], cant: 0.35, blade: 7.6, tailBlade: 1.55, folded: [2.6, 7.6], spread: [2.2, 10] };
export const LIVERY = {
  army: { body: '#656f4c', dark: '#454c36', door: '#596243' },
  navy: { body: '#7f878e', dark: '#5b6268', door: '#747c83' },
};
const BLADE = col('#26282a'), STEEL = col('#6b7075'), GLASS = col('#26333b'), BLACK = col('#16171a'), TYRE = col('#1b1b1d');

// the fuselage's outline: flat sides, its bottom edges tucked in and its roof's rounded off
const HULL = (s) => {
  const h = s.yt - s.yb, half = [[0.72 * s.w, s.yb], [s.w, s.yb + 0.24 * h], [s.w, s.yb + 0.62 * h], [0.7 * s.w, s.yt]];
  return [...half, ...half.toReversed().map(([x, y]) => [-x, y])];
};

/** nose +z, its wheels on y = 0. rotor: with its blades on (spread, or swept back if folded); open: a door slid back */
export function modelMilitaryHeli(b, { livery = LIVERY.army, folded = false, rotor = false, open = true } = {}) {
  const body = col(livery.body), dark = col(livery.dark), door = col(livery.door);
  loft(b, [
    { z: 5.75, w: 0.3, yb: 0.95, yt: 1.35 }, { z: 5.2, w: 0.72, yb: 0.7, yt: 1.62 }, { z: 4.5, w: 0.98, yb: 0.6, yt: 1.82 }, { z: 3.3, w: 1.14, yb: 0.55, yt: 2.5 },
    { z: 2.6, w: 1.18, yb: 0.55, yt: 2.62 }, { z: -2.4, w: 1.18, yb: 0.55, yt: 2.62 }, { z: -4.0, w: 0.86, yb: 0.85, yt: 2.5 }, { z: HINGE, w: 0.56, yb: 1.2, yt: 2.38 },
  ], body, dark, HULL);
  b.quad([-0.29, 0.97, 5.76], [0.29, 0.97, 5.76], [0.24, 1.33, 5.76], [-0.24, 1.33, 5.76], dark, [0, 0, 1]);
  // the windscreen: two panes and the post between, and the pilots' side windows
  for (const sg of [-1, 1]) {
    b.quad([sg * 0.05, 1.86, 4.53], [sg * 0.66, 1.86, 4.53], [sg * 0.77, 2.46, 3.42], [sg * 0.05, 2.5, 3.42], GLASS, [0, 0.8, 1]);
    b.quad([sg * 1.02, 1.42, 4.42], [sg * 1.16, 1.5, 3.4], [sg * 1.16, 1.98, 3.4], [sg * 1.02, 1.62, 4.42], GLASS, [sg, 0.1, 0.2]);
    b.quad([sg * 1.2, 1.4, 3.2], [sg * 1.2, 1.4, 2.35], [sg * 1.2, 2.0, 2.35], [sg * 1.2, 2.0, 3.2], GLASS, [sg, 0, 0]);
    // the cabin's sliding door on its rail, with two windows: open, it's slid back and you see in
    const slid = open && sg > 0 ? -1.75 : 0, X = sg * 1.2, d0 = -0.7 + slid, d1 = 1.15 + slid;
    if (slid) {
      b.quad([X, 0.85, -0.7], [X, 0.85, 1.15], [X, 2.12, 1.15], [X, 2.12, -0.7], BLACK, [sg, 0, 0]);
      b.box(X - 0.01, 0.9, -0.3, X + 0.06, 1.35, 0.8, col('#5a4a38')); // (the bench inside, its seat backs)
    }
    b.box(Math.min(X, X + sg * 0.06), 0.82, d0, Math.max(X, X + sg * 0.06), 2.14, d1, door);
    for (const k of [0, 1]) b.box(Math.min(X, X + sg * 0.075), 1.42, d0 + 0.2 + k * 0.85, Math.max(X, X + sg * 0.075), 1.95, d0 + 0.8 + k * 0.85, GLASS);
    for (const y of [0.8, 2.16]) b.box(X - 0.04, y - 0.03, -2.4, X + 0.04, y + 0.03, 1.2, dark);
    // the engines, each with its black mouth ahead and its exhaust turned up and out behind
    b.withPlacement(sg * 0.62, 0, 0, 0, () => loft(b, [{ z: -2.5, w: 0.3, yb: 2.5, yt: 2.95 }, { z: -1.2, w: 0.38, yb: 2.5, yt: 3.08 }, { z: 1.15, w: 0.34, yb: 2.52, yt: 3.02 }], body, BLACK, HULL));
    b.rod([sg * 0.66, 2.75, -2.4], [sg * 0.92, 2.9, -3.0], 0.2, BLACK);
    // the main wheels on their struts, and the cabin's step
    b.rod([sg * 1.1, 1.0, 2.5], [sg * 1.42, 0.34, 2.2], 0.08, dark);
    b.box(sg * 1.42 - 0.13, 0, 1.86, sg * 1.42 + 0.13, 0.68, 2.54, TYRE);
    b.box(sg * 1.3 - 0.12, 0.5, -0.5, sg * 1.3 + 0.12, 0.56, 0.9, dark);
  }
  // the gearbox's hump between the engines, and the mast
  loft(b, [{ z: -3.2, w: 0.25, yb: 2.4, yt: 2.6 }, { z: -1.4, w: 0.42, yb: 2.5, yt: 3.1 }, { z: 1.0, w: 0.42, yb: 2.5, yt: 3.1 }, { z: 2.2, w: 0.3, yb: 2.5, yt: 2.66 }], dark, null, HULL);
  b.cyl(MILITARY.hub[0], MILITARY.hub[2], 3.0, MILITARY.hub[1] + 0.12, 0.16, 0.14, 8, STEEL);
  b.cyl(0.4, 4.9, 0.36, 0.62, 0.16, 0.2, 8, BLACK); // the camera ball under the nose
  // the tail, folded round to port on its hinge, or straight out behind
  const a = Math.PI + 0.13;
  if (folded) b.withPlacement(1.15 - HINGE * Math.sin(a), 0, HINGE - 0.3 - HINGE * Math.cos(a), a, () => modelTail(b, body, dark, true));
  else modelTail(b, body, dark, false);
  if (rotor) b.withPlacement(MILITARY.hub[0], MILITARY.hub[1], MILITARY.hub[2], 0, () => modelBlades(b, folded));
}

// the boom from the hinge back, its wheel, the swept fin with the tail rotor on top, and the big level tailplane
// (folded: its halves stood up)
function modelTail(b, body, dark, folded) {
  loft(b, [{ z: HINGE - 0.02, w: 0.55, yb: 1.22, yt: 2.37 }, { z: -8.0, w: 0.3, yb: 1.6, yt: 2.25 }, { z: -8.7, w: 0.22, yb: 1.7, yt: 2.25 }], body, dark, HULL);
  slab(b, [[0.09, 1.9, -7.7], [0.09, 3.85, -9.0], [0.09, 3.95, -9.65], [0.09, 1.7, -8.8]], [0.18, 0, 0], body);
  slab(b, [[0.1, 3.5, -8.77], [0.1, 3.87, -9.0], [0.1, 3.97, -9.67], [0.1, 3.5, -9.5]], [0.2, 0, 0], dark);
  b.rod([-0.05, MILITARY.tail[1] - 0.04, MILITARY.tail[2]], [MILITARY.tail[0], ...MILITARY.tail.slice(1)], 0.1, STEEL);
  for (const sg of [-1, 1]) {
    if (folded) slab(b, [[sg * 0.2, 1.8, -7.9], [sg * 0.26, 3.4, -8.1], [sg * 0.26, 3.4, -8.75], [sg * 0.2, 1.8, -8.9]], [sg * 0.08, 0, 0], body);
    else slab(b, [[sg * 0.1, 1.86, -7.9], [sg * 2.1, 1.86, -8.1], [sg * 2.1, 1.86, -8.75], [sg * 0.1, 1.86, -8.9]], [0, 0.1, 0], body);
  }
  b.rod([0, 1.7, -7.2], [0, 0.3, -7.5], 0.06, dark);
  b.box(-0.1, 0, -7.78, 0.1, 0.5, -7.28, TYRE);
  if (folded) modelTailRotor(b, true);
}

/** the four blades round their hub (at the origin), drooping toward their swept tips; folded, all swept back over the tail */
export function modelBlades(b, folded = false) {
  const R = MILITARY.blade;
  b.cyl(0, 0, -0.1, 0.12, 0.34, 0.3, 8, STEEL);
  for (let k = 0; k < 4; k++) {
    const a = folded ? Math.PI + (k - 1.5) * 0.13 : (k * Math.PI) / 2 + 0.4, y = folded ? k * 0.05 - 0.05 : 0;
    b.withPlacement(0, y, 0, a, () => {
      b.box(-0.08, -0.05, 0.25, 0.08, 0.05, 0.9, STEEL);
      const P = (x, z) => [x, 0.03 - 0.5 * (z / R) ** 2, z]; // (at rest they droop; spinning, the eye takes them for a disc)
      for (const [z0, z1] of [[0.8, 2.8], [2.8, 5], [5, R - 0.6]]) slab(b, [P(-0.22, z0), P(0.22, z0), P(0.22, z1), P(-0.22, z1)], [0, 0.05, 0], BLADE);
      slab(b, [P(-0.22, R - 0.6), P(0.22, R - 0.6), P(0.02, R), P(-0.26, R)], [0, 0.05, 0], shade(BLADE, 1.5));
    });
  }
}

/** the tail rotor's four blades, turning about x at the origin (on: put where it goes on the model instead) */
export function modelTailRotor(b, on = false) {
  const R = MILITARY.tailBlade, [x0, y0, z0] = on ? MILITARY.tail : [0, 0, 0];
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2 + 0.5, c = Math.cos(a), s = Math.sin(a), P = (r, w) => [x0, y0 + c * r - s * w, z0 + s * r + c * w];
    slab(b, [P(0.1, -0.09), P(R, -0.09), P(R, 0.09), P(0.1, 0.09)], [0.05, 0, 0], BLADE);
  }
}
