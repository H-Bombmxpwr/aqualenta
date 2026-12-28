// The fan boat: an Everglades airboat dressed for the canals. A flat-bottomed punt
// with nothing under the water (no keel, no rudder, no propeller): an
// aircraft-style engine on the stern turns a two-blade propeller inside a
// brass guard cage, and three air rudders in its blast do the steering, worked
// by a stick beside the raised driver's seat. In canal dress: oxblood lacquer
// with a gold-leaf stripe, mahogany decks, red velvet seats with gold piping,
// a brass ferro comb on the bow and a brass lantern. Kept low (cage top about
// 2.5 m) so it fits under the canal bridges.
//
// The propeller and rudders are their own meshes (see player.js) so they can
// spin and swing; this file only builds them.
import { hull } from './models.js';
import { col, shade } from '../world/meshbuilder.js';

export const FAN = {
  L: 5.6,
  hub: [0, 1.5, -2.05], // propeller hub (model space)
  R: 1.0, // propeller radius
  cageZ: -2.3, // plane of the guard cage
  rudderZ: -2.42, // leading edge of the air rudders
  rudderX: [-0.62, 0, 0.62],
};

const LACQUER = '#5a1420', GOLD = '#c9a24a', MAHOGANY = '#7a4526', VELVET = '#8e1f24';
const BRASS = col('#b8913f'), BRASS_DK = col('#8a6a2c'), STEEL = col('#3a3d40'), BLACK = col('#1b1b1d');

/** upholstery colour (seats): the paint shop remaps this one */
export const FAN_COLOURS = { side: LACQUER, stripe: GOLD, uph: VELVET };

export function modelFanboat(b) {
  const L = FAN.L;
  const sec = hull(b, {
    L, stations: 14,
    // a wide, square-ish punt that narrows only a little at the bow
    w: (t) => (t < 0.68 ? 1.18 : 1.18 - 0.42 * ((t - 0.68) / 0.32) ** 2),
    // low sides, the bow sweeping up like a spoon
    h: (t) => 0.5 + 0.32 * Math.max(0, (t - 0.72) / 0.28) ** 2,
    // a dead-flat bottom (it rides on the water, it doesn't sit in it) that curls up at the bow
    k: (t) => -0.1 + 0.62 * Math.max(0, (t - 0.7) / 0.3) ** 2,
    stripeH: 0.09,
    colors: {
      bottom: col('#2a2622'), side: col(LACQUER), stripe: col(GOLD),
      rim: col(MAHOGANY), inner: col('#d8cfbd'), floor: col('#8a5a32'), transom: col(LACQUER),
    },
  });
  const mah = col(MAHOGANY), velvet = col(VELVET), gold = col(GOLD);

  // mahogany foredeck, planked
  for (let i = 0; i < 7; i++) {
    const A = sec(0.7 + i * 0.042), B = sec(0.7 + (i + 1) * 0.042);
    b.quad([-A.w, A.h + 0.02, A.z], [A.w, A.h + 0.02, A.z], [B.w, B.h + 0.02, B.z], [-B.w, B.h + 0.02, B.z], i % 2 ? mah : shade(mah, 0.9), [0, 1, 0]);
  }
  // the ferro's little cousin: a brass comb on the bow, and a brass lantern
  const bow = sec(0.985);
  b.box(-0.025, bow.h - 0.05, bow.z - 0.12, 0.025, bow.h + 0.55, bow.z + 0.02, BRASS);
  for (let i = 0; i < 4; i++) {
    const y = bow.h + 0.02 + i * 0.11;
    b.box(-0.02, y, bow.z - 0.02, 0.02, y + 0.04, bow.z + 0.2, BRASS);
  }
  b.box(-0.025, bow.h + 0.5, bow.z - 0.2, 0.025, bow.h + 0.58, bow.z + 0.26, BRASS);
  const lz = sec(0.78).z, ly = sec(0.78).h;
  b.cyl(0.75, lz, ly, ly + 0.42, 0.025, 0.025, 5, BRASS);
  b.box(0.67, ly + 0.42, lz - 0.08, 0.83, ly + 0.62, lz + 0.08, col('#f3d27a'));
  b.box(0.65, ly + 0.62, lz - 0.1, 0.85, ly + 0.66, lz + 0.1, BRASS);

  // passenger bench across the middle: red velvet, gold piping
  const pb = sec(0.56);
  b.box(-0.95, pb.k + 0.25, pb.z - 0.28, 0.95, pb.h + 0.05, pb.z + 0.28, velvet);
  b.box(-0.97, pb.h + 0.03, pb.z - 0.3, 0.97, pb.h + 0.07, pb.z + 0.3, gold);
  b.box(-0.95, pb.h + 0.05, pb.z - 0.32, 0.95, pb.h + 0.5, pb.z - 0.2, velvet);

  // the raised driver's seat: a brass frame, velvet cushion and back
  const sz = -0.75, sy = 1.25;
  for (const [x, z] of [[-0.38, sz - 0.3], [0.38, sz - 0.3], [-0.38, sz + 0.3], [0.38, sz + 0.3]]) b.cyl(x, z, sec(0.36).k + 0.2, sy, 0.035, 0.035, 5, BRASS);
  b.box(-0.42, sy - 0.04, sz - 0.34, 0.42, sy, sz + 0.34, BRASS_DK); // seat pan
  b.box(-0.4, sy, sz - 0.32, 0.4, sy + 0.12, sz + 0.32, velvet); // cushion
  b.box(-0.4, sy + 0.12, sz - 0.36, 0.4, sy + 0.75, sz - 0.24, velvet); // back
  b.box(-0.42, sy + 0.72, sz - 0.38, 0.42, sy + 0.78, sz - 0.22, gold);
  b.box(-0.22, 0.5, sz + 0.42, 0.22, 0.56, sz + 0.62, BRASS_DK); // footrest
  // the steering stick on the left, linked back to the rudders
  b.rod([-0.55, 0.45, sz + 0.1], [-0.55, sy + 0.55, sz + 0.35], 0.03, BLACK);
  b.box(-0.59, sy + 0.5, sz + 0.3, -0.51, sy + 0.66, sz + 0.42, col('#2a1a12'));
  b.rod([-0.55, 0.5, sz + 0.1], [-0.55, FAN.hub[1] + 0.5, FAN.rudderZ - 0.05], 0.012, STEEL);

  // the engine: a black crankcase with two banks of brass-capped cylinders, exhausts up
  const ez = -1.55;
  b.box(-0.32, 0.45, ez - 0.4, 0.32, 1.0, ez + 0.35, BLACK);
  for (const sg of [-1, 1])
    for (let i = 0; i < 3; i++) {
      const z = ez - 0.28 + i * 0.24;
      b.box(sg * 0.3, 0.85, z - 0.08, sg * 0.52, 1.15, z + 0.08, STEEL);
      b.box(sg * 0.42, 1.15, z - 0.09, sg * 0.56, 1.22, z + 0.09, BRASS);
      b.rod([sg * 0.5, 1.2, z], [sg * 0.62, 1.75, z - 0.12], 0.035, col('#4a4440'));
    }
  b.box(-0.12, 1.0, ez - 0.45, 0.12, FAN.hub[1] + 0.12, ez - 0.25, BLACK); // drive to the hub
  b.box(-0.08, FAN.hub[1] - 0.08, ez - 0.5, 0.08, FAN.hub[1] + 0.08, FAN.hub[0] + FAN.hub[2] + 0.05, STEEL);

  // the guard cage: a brass hoop round the disc, spokes, and a few guard wires
  const cz = FAN.cageZ, cy = FAN.hub[1], R = FAN.R + 0.12, N = 20;
  const ring = (r, z) => {
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
      b.rod([Math.cos(a0) * r, cy + Math.sin(a0) * r, z], [Math.cos(a1) * r, cy + Math.sin(a1) * r, z], 0.03, BRASS);
    }
  };
  ring(R, cz);
  ring(R, cz + 0.42);
  ring(R * 0.5, cz);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    b.rod([c * R * 0.5, cy + s * R * 0.5, cz], [c * R, cy + s * R, cz], 0.015, BRASS);
    b.rod([c * R, cy + s * R, cz], [c * R, cy + s * R, cz + 0.42], 0.02, BRASS);
  }
  // braces down to the deck
  const deckZ = sec(0.08).h;
  for (const sg of [-1, 1]) {
    b.rod([sg * R * 0.8, cy - R * 0.6, cz + 0.2], [sg * 0.95, deckZ, cz + 0.35], 0.035, BRASS_DK);
    b.rod([sg * R * 0.8, cy - R * 0.6, cz + 0.2], [sg * 0.7, deckZ, ez], 0.03, BRASS_DK);
  }
  // the rudders' top and bottom rails
  for (const y of [cy + R * 0.92, cy - R * 0.92]) b.rod([-0.85, y, FAN.rudderZ], [0.85, y, FAN.rudderZ], 0.022, BRASS);

  return {
    sternZ: -L / 2, gunwale: sec(0).h, deckY: 0.5, noOutboard: true,
    driver: [0, sy + 0.12, sz + 0.05], passenger: [0.4, pb.h + 0.05, pb.z + 0.05], eye: [0, sy + 1.12, sz + 0.25],
    fan: true, flag: [0.82, R + cy + 0.05, cz + 0.2], plate: [0, 0.3, -L / 2 - 0.01, 1.5],
  };
}

/** the two-blade propeller, hub at the origin, spinning about z */
export function modelFanProp(b) {
  const wood = col('#6b3f22'), tip = col('#c9a24a');
  b.box(-0.09, -0.09, -0.14, 0.09, 0.09, 0.14, BLACK); // hub
  for (const sg of [-1, 1]) {
    // a blade: wide at the root, twisted a little, gilded tip
    b.quad([sg * 0.08, -0.1, 0.02], [sg * FAN.R * 0.85, -0.06, -0.03], [sg * FAN.R * 0.85, 0.06, 0.03], [sg * 0.08, 0.12, -0.02], wood, [0, 0, 1]);
    b.quad([sg * 0.08, -0.1, 0.0], [sg * FAN.R * 0.85, -0.06, -0.05], [sg * FAN.R * 0.85, 0.06, 0.01], [sg * 0.08, 0.12, -0.04], wood, [0, 0, -1]);
    b.box(Math.min(sg * FAN.R * 0.85, sg * FAN.R), -0.06, -0.04, Math.max(sg * FAN.R * 0.85, sg * FAN.R), 0.06, 0.04, tip);
  }
}

/** one air rudder: a vertical vane hinged at its leading edge (the origin), trailing back along -z */
export function modelFanRudder(b) {
  const h = FAN.R * 0.82;
  const lac = col(LACQUER);
  b.box(-0.02, -h, -0.4, 0.02, h, 0, lac);
  b.box(-0.03, -h, -0.06, 0.03, h, 0.0, BRASS);
  b.box(-0.025, -h, -0.42, 0.025, h, -0.37, col(GOLD));
}
