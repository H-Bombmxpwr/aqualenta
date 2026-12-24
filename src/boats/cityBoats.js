// The city's working boats that keep to a timetable (see life/schedule.js):
// the market boat, heaped with fruit and vegetables under a striped awning,
// out in the morning; and the rubbish boat, white and green with its grab
// crane and a skip, doing the rounds at dawn.
import { col, shade } from '../world/meshbuilder.js';
import { hull, sole } from './models.js';

const CRATE = col('#b88a52');
const PRODUCE = ['#e8742a', '#c8282e', '#4f8a2e', '#f2d23c', '#5a2f5a', '#8fbf4a', '#d9a03a'].map(col);

/** a topo-sized market boat: crates of produce, an awning, a scale and a seller */
export function modelMarketBoat(b) {
  const sec = hull(b, {
    L: 8, stations: 12,
    w: (t) => (t < 0.6 ? 1.05 : 1.05 * Math.sqrt(Math.max(0, 1 - ((t - 0.6) / 0.4) ** 2))),
    h: (t) => 0.7 + 0.25 * Math.max(0, (t - 0.6) / 0.4) ** 2,
    k: (t) => -0.3 + 0.5 * Math.max(0, (t - 0.7) / 0.3) ** 2,
    colors: {
      bottom: col('#3a2a22'), side: col('#2f6b5a'), stripe: col('#f2d23c'),
      rim: col('#6b4a30'), inner: col('#8a7a62'), floor: col('#6e5d48'), transom: col('#2f6b5a'),
    },
  });
  // tiers of crates down both sides, each heaped with something different
  let k = 0;
  for (let z = -2.6; z < 2.4; z += 0.62) {
    for (const x of [-0.5, 0.5]) {
      const tier = 0.45 + (k % 2) * 0.22;
      b.box(x - 0.34, 0.4, z, x + 0.34, tier + 0.1, z + 0.55, CRATE);
      const c = PRODUCE[(k * 3 + (x > 0 ? 2 : 0)) % PRODUCE.length];
      // the heap: a few lumps of colour above the crate
      for (let i = 0; i < 4; i++) {
        const ox = ((i % 2) - 0.5) * 0.3, oz = (Math.floor(i / 2) - 0.5) * 0.24;
        b.box(x + ox - 0.12, tier + 0.1, z + 0.27 + oz - 0.11, x + ox + 0.12, tier + 0.26 + (i % 3) * 0.04, z + 0.27 + oz + 0.11, shade(c, 0.9 + i * 0.05));
      }
      k++;
    }
  }
  // the striped awning on four poles
  const pole = col('#5e4430');
  for (const [x, z] of [[-0.95, -2.8], [0.95, -2.8], [-0.95, 2.6], [0.95, 2.6]]) b.cyl(x, z, 0.5, 2.3, 0.04, 0.04, 5, pole);
  for (let i = 0; i < 8; i++) {
    const x0 = -1.1 + i * 0.275, x1 = x0 + 0.275;
    const y0 = 2.3 + 0.12 * Math.sin((i / 8) * Math.PI), y1 = 2.3 + 0.12 * Math.sin(((i + 1) / 8) * Math.PI);
    b.quad([x0, y0, -3.0], [x1, y1, -3.0], [x1, y1, 2.8], [x0, y0, 2.8], i % 2 ? col('#f4f1ea') : col('#c8282e'), [0, 1, 0]);
  }
  // a hanging scale and a chalk price board
  b.rod([0, 2.3, 0.2], [0, 1.7, 0.2], 0.01, col('#8a8a86'));
  b.box(-0.18, 1.62, 0.05, 0.18, 1.7, 0.35, col('#c9a24a'));
  // (the board hangs on two cords from the awning's edge, in a wooden frame with chalk lines on it: on its own it
  // was a black slab standing in the air beside the hull)
  const frame = col('#6b4a30'), chalk = col('#e8e4d8');
  for (const z of [-0.38, 0.38]) b.rod([1.0, 2.32, z], [1.0, 1.98, z], 0.008, col('#8a8a86'));
  b.box(0.97, 1.5, -0.46, 1.03, 1.98, 0.46, frame);
  b.box(1.03, 1.54, -0.42, 1.045, 1.94, 0.42, col('#2a2e2c'));
  for (const [y, w] of [[1.86, 0.3], [1.77, 0.34], [1.68, 0.26], [1.59, 0.32]]) b.box(1.045, y - 0.012, -w, 1.05, y + 0.012, w * 0.6, chalk);
  return { sternZ: -4, gunwale: sec(0).h, noOutboard: true, driver: [0.5, 0.45, -3.2], eye: [0.5, 1.55, -3.0] };
}

/** the rubbish boat: white and green, a skip amidships and a grab crane forward */
export function modelRubbishBoat(b, { crane = true } = {}) {
  const sec = hull(b, {
    L: 8.5, stations: 12,
    w: (t) => (t < 0.62 ? 1.12 : 1.12 * Math.sqrt(Math.max(0, 1 - ((t - 0.62) / 0.38) ** 2))),
    h: (t) => 0.75 + 0.22 * Math.max(0, (t - 0.6) / 0.4) ** 2,
    k: (t) => -0.35 + 0.5 * Math.max(0, (t - 0.72) / 0.28) ** 2,
    stripeH: 0.18,
    colors: {
      bottom: col('#24402c'), side: col('#eeece6'), stripe: col('#2f8a4a'),
      rim: col('#3a3a3a'), inner: col('#6a6a66'), floor: col('#5a5a56'), transom: col('#eeece6'),
    },
  });
  // a flat steel deck from stern to bow (the skip, the wheelhouse and the crane all stand on it)
  sole(b, sec, 0.1, 0, 0.98, col('#5a5a56'));
  // the skip: a green steel box, full to the brim with bags
  const green = col('#2f6e3e');
  b.box(-0.95, 0.1, -2.2, 0.95, 1.55, 1.2, green);
  b.box(-1.0, 1.45, -2.25, 1.0, 1.55, 1.25, shade(green, 0.8));
  const bags = ['#1d1d1f', '#3a5a8c', '#e9e2d0', '#2a2a2a', '#5e7a3a'].map(col);
  for (let i = 0; i < 9; i++) {
    const x = -0.6 + (i % 3) * 0.6, z = -1.8 + Math.floor(i / 3) * 1.0;
    b.box(x - 0.25, 1.5, z - 0.3, x + 0.25, 1.82 + (i % 2) * 0.08, z + 0.3, bags[i % bags.length]);
  }
  // the grab crane: a yellow post, a jib reaching out over the side and the grab hanging from it
  // (yours, as a player boat, is a working one: see boats/garbageBarge.js; here just its base)
  const yel = col('#e3b52a'), steel = col('#3a3d40');
  if (crane) {
    b.box(-0.2, 0.6, 1.6, 0.2, 2.9, 2.0, yel);
    b.rod([0, 2.8, 1.8], [-1.9, 3.3, 2.6], 0.09, yel);
    b.rod([-1.9, 3.3, 2.6], [-1.9, 2.3, 2.6], 0.015, steel);
    b.box(-2.15, 1.9, 2.35, -1.65, 2.3, 2.85, steel);
  } else {
    b.box(-0.5, 0.1, 0.9, 0.5, 0.62, 2.2, steel); // the foredeck's crane plinth, on the deck
  }
  // a little wheelhouse aft
  b.box(-0.6, 0.1, -3.6, 0.6, 1.75, -2.6, col('#eeece6'));
  b.box(-0.61, 1.25, -3.55, 0.61, 1.6, -2.65, col('#1d2328'));
  b.box(-0.7, 1.75, -3.7, 0.7, 1.85, -2.5, col('#2f8a4a'));
  // a crewman in an orange vest on the foredeck
  if (crane) {
    b.box(0.35, 0.45, 2.5, 0.65, 1.35, 2.75, col('#e8742a'));
    b.cyl(0.5, 2.62, 1.35, 1.6, 0.11, 0.1, 6, col('#d9a77f'));
  }
  // the helm's in the little wheelhouse aft: the cockpit view looks out over its roof, past the skip
  return { sternZ: -4.25, gunwale: sec(0).h, noOutboard: true, hideDriver: true, driver: [0, 0.1, -3.1], eye: [0, 2.95, -2.55], deckY: 0.6 };
}
