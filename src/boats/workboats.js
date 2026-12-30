// The working boats: water taxi, topo (cargo), speedboat, police and
// ambulance launches, vaporetto, plus the moored rowing skiff. Each model
// returns the same info the player boat uses (driver seat, stern, cockpit eye)
// so traffic and the player share one set of hulls.
// Also the extras some boats' quirks show: the topo's cargo (unloadable), the
// sailboat's spinnaker and the speedboat's water-skier.
import { col, shade } from '../world/meshbuilder.js';
import { hull, modelSeatedDriver, sole, foredeck, stationAt } from './models.js';

export function modelTaxi(b) {
  const sec = hull(b, {
    L: 9, stations: 14,
    w: (t) => (t < 0.55 ? 1.1 + (0.1 * t) / 0.55 : 1.2 * Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2))),
    h: (t) => 0.75 + 0.3 * Math.max(0, (t - 0.5) / 0.5) ** 2,
    k: (t) => -0.35 + 0.6 * Math.max(0, (t - 0.7) / 0.3) ** 2,
    colors: {
      bottom: col('#5a2f1c'), side: col('#7b4a2b'), stripe: col('#e8e0cc'),
      rim: col('#a8703f'), inner: col('#6a4026'), floor: col('#8a5a34'), transom: col('#7b4a2b'),
    },
  });
  // a flat cockpit sole fore and aft (the driver stands on it), and a varnished foredeck ahead of the cabin
  const wood = col('#8a5530'), cream = col('#efe6d0'), glass = col('#1d2328');
  sole(b, sec, 0.05, 0, 0.98, col('#9a6a40'));
  foredeck(b, sec, stationAt(sec, 2.05), 1, col('#8a4f2a'));
  // cabin, down to the sole
  b.box(-0.9, 0.05, -1.6, 0.9, 1.25, 2.0, wood);
  b.box(-0.91, 1.25, -1.5, 0.91, 1.62, 1.9, glass);
  b.box(-0.95, 1.62, -1.7, 0.95, 1.75, 2.1, cream);
  // windshield slope
  b.quad([-0.9, 1.25, 2.0], [0.9, 1.25, 2.0], [0.85, 1.62, 1.9], [-0.85, 1.62, 1.9], glass, [0, 0.3, 1]);
  // little flag at the stern
  b.box(-0.02, sec(0).h, -4.3, 0.02, sec(0).h + 1.1, -4.26, col('#3a3a3a'));
  b.box(-0.01, sec(0).h + 0.7, -4.75, 0.01, sec(0).h + 1.08, -4.28, col('#b8312f'));
  b.box(-0.012, sec(0).h + 0.82, -4.75, 0.012, sec(0).h + 0.96, -4.28, col('#d8b43c'));
  // a cushioned bench in the aft cockpit for a passenger up front with the driver (port side)
  b.box(-0.8, 0.05, -2.75, -0.05, 0.38, -2.25, shade(wood, 0.8));
  b.box(-0.82, 0.38, -2.78, -0.03, 0.46, -2.22, cream);
  // Taxi drivers here steer standing in the open aft cockpit, over the cabin roof
  return {
    sternZ: -4.5, gunwale: sec(0).h, noOutboard: true, standing: true,
    driver: [0.35, 0.05, -2.5], passenger: [-0.42, 0.46, -2.55], eye: [0.35, 2.75, -2.0],
  };
}

export function modelTopo(b, { cargo = true } = {}) {
  const sec = hull(b, {
    L: 8, stations: 12,
    w: (t) => (t < 0.6 ? 1.05 : 1.05 * Math.sqrt(Math.max(0, 1 - ((t - 0.6) / 0.4) ** 2))),
    h: (t) => 0.7 + 0.25 * Math.max(0, (t - 0.6) / 0.4) ** 2,
    k: (t) => -0.3 + 0.5 * Math.max(0, (t - 0.7) / 0.3) ** 2,
    colors: {
      bottom: col('#2f5e3f'), side: col('#e9e4d8'), stripe: col('#b03a2e'),
      rim: col('#6b4a30'), inner: col('#8a7a62'), floor: col('#6e5d48'), transom: col('#e9e4d8'),
    },
  });
  // a flat deck through the hold (the cargo stands on it) and aft
  sole(b, sec, 0.4, 0, 0.98, col('#7d6a52'));
  // wheelhouse at the stern
  b.box(-0.55, 0.4, -3.4, 0.55, 1.7, -2.3, col('#e9e4d8'));
  b.box(-0.56, 1.2, -3.35, 0.56, 1.55, -2.35, col('#1d2328'));
  b.box(-0.65, 1.7, -3.5, 0.65, 1.8, -2.2, col('#2f5e3f'));
  if (cargo) modelTopoCargo(b);
  // the skipper stands in the wheelhouse; the cockpit view looks over its roof and the cargo
  return {
    sternZ: -4, gunwale: sec(0).h, noOutboard: true, standing: true, hideDriver: true,
    driver: [0, 0.4, -2.85], passenger: [0.45, 0.4, -1.9], eye: [0, 2.7, -2.0],
  };
}

// crates, barrels and sacks in the topo's hold (a separate part so it can be unloaded)
export function modelTopoCargo(b) {
  const cargo = ['#b88a52', '#9e7442', '#c9a46a', '#3f6e8c', '#d9d2c0', '#8c3b2f'].map(col);
  let z = -1.9;
  let k = 0;
  while (z < 2.0) {
    const w = 0.5 + ((k * 37) % 5) * 0.08;
    for (const x of [-0.45, 0.45]) {
      const h = 0.45 + ((k * 13 + (x > 0 ? 7 : 0)) % 4) * 0.12;
      b.box(x - 0.38, 0.4, z, x + 0.38, 0.4 + h, z + w, cargo[(k + (x > 0 ? 3 : 0)) % cargo.length]);
    }
    z += w + 0.08;
    k++;
  }
}

// moored rowing skiff (scenery)
export function modelSkiff(b) {
  hull(b, {
    L: 5, stations: 10,
    w: (t) => (t < 0.6 ? 0.75 : 0.75 * Math.sqrt(Math.max(0, 1 - ((t - 0.6) / 0.4) ** 2))),
    h: (t) => 0.45 + 0.2 * Math.max(0, (t - 0.6) / 0.4) ** 2,
    k: (t) => -0.15 + 0.35 * Math.max(0, (t - 0.7) / 0.3) ** 2,
    colors: {
      bottom: col('#4b3a2a'), side: col('#8a6a48'), stripe: col('#d9cfb8'),
      rim: col('#5e4430'), inner: col('#7a5c3e'), floor: col('#6a4e34'), transom: col('#8a6a48'),
    },
  });
}

// classic: white and mahogany (traffic). runner: the player's gloss-black offshore
// racer with a blood-red stripe, carbon deck and smoked glass
const SPEEDBOAT = {
  classic: { bottom: '#1a2236', side: '#f3f1ea', stripe: '#1f3f6e', rim: '#9a6a3e', inner: '#e9e2d0', floor: '#a87d50', deck: '#7e4526', glass: '#2a343c' },
  runner: { bottom: '#0a0a0c', side: '#121215', stripe: '#b0141c', rim: '#c9c9cc', inner: '#3a2326', floor: '#26262a', deck: '#1d1d21', glass: '#0b0d10', flash: '#b0141c' },
};
export function modelSpeedboat(b, look = 'classic') {
  const pal = SPEEDBOAT[look];
  const sec = hull(b, {
    L: 7, stations: 16,
    w: (t) => (t < 0.5 ? 1.05 + (0.05 * t) / 0.5 : 1.1 * Math.sqrt(Math.max(0, 1 - ((t - 0.5) / 0.5) ** 2))),
    h: (t) => 0.8 + 0.3 * Math.max(0, (t - 0.5) / 0.5) ** 2,
    k: (t) => -0.4 + 0.65 * Math.max(0, (t - 0.65) / 0.35) ** 2,
    stripeH: look === 'runner' ? 0.16 : 0.08,
    colors: {
      bottom: col(pal.bottom), side: col(pal.side), stripe: col(pal.stripe),
      rim: col(pal.rim), inner: col(pal.inner), floor: col(pal.floor), transom: col(pal.side),
    },
  });
  const deck = col(pal.deck);
  for (let i = 0; i < 9; i++) {
    const A = sec(0.55 + i * 0.05), B = sec(0.55 + (i + 1) * 0.05);
    b.quad([-A.w, A.h + 0.02, A.z], [A.w, A.h + 0.02, A.z], [B.w, B.h + 0.02, B.z], [-B.w, B.h + 0.02, B.z], deck, [0, 1, 0]);
  }
  const ws = sec(0.55);
  b.quad([-ws.w * 0.9, ws.h, ws.z], [ws.w * 0.9, ws.h, ws.z], [ws.w * 0.8, ws.h + 0.5, ws.z - 0.35], [-ws.w * 0.8, ws.h + 0.5, ws.z - 0.35], col(pal.glass), [0, 0.5, 1]);
  if (pal.flash) {
    // twin red racing flashes down the foredeck
    for (const x of [-0.22, 0.22]) {
      for (let i = 0; i < 8; i++) {
        const A = sec(0.56 + i * 0.05), B = sec(0.56 + (i + 1) * 0.05);
        const w = 0.07 * (1 - i / 9);
        b.quad([x - w, A.h + 0.035, A.z], [x + w, A.h + 0.035, A.z], [x + w, B.h + 0.035, B.z], [x - w, B.h + 0.035, B.z], col(pal.flash), [0, 1, 0]);
      }
    }
    // stainless rails and twin exhaust pipes out of the transom
    for (const sg of [-1, 1]) b.cyl(sg * 0.45, sec(0).z - 0.05, sec(0).h - 0.42, sec(0).h - 0.3, 0.09, 0.09, 6, col('#c9c9cc'));
  }
  const aft = sec(0.1);
  b.box(-aft.w + 0.1, aft.h - 0.05, aft.z - 0.6, aft.w - 0.1, aft.h + 0.08, aft.z + 0.5, deck);
  // tow post for the water-skier's line
  b.cyl(0, aft.z + 0.2, aft.h, aft.h + 0.55, 0.05, 0.05, 6, col('#c8c8c8'));
  return {
    sternZ: -3.5, gunwale: sec(0).h, noOutboard: true,
    driver: [0.45, 0.25, -0.2], passenger: [-0.45, 0.25, -0.2], eye: [0.45, 1.85, -0.1],
    tow: [0, aft.h + 0.55, aft.z + 0.2],
  };
}

const SERVICE = {
  police: { bottom: '#16223e', side: '#2f5fa8', stripe: '#f1eee6', cabin: '#f1eee6', roof: '#2f5fa8' },
  ambulance: { bottom: '#2a2a2a', side: '#f1eee6', stripe: '#e8742a', cabin: '#f1eee6', roof: '#e8742a' },
};
export function modelService(b, kind = 'police') {
  const pal = SERVICE[kind];
  const sec = hull(b, {
    L: 9, stations: 14,
    w: (t) => (t < 0.55 ? 1.15 + (0.08 * t) / 0.55 : 1.23 * Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2))),
    h: (t) => 0.85 + 0.3 * Math.max(0, (t - 0.5) / 0.5) ** 2,
    k: (t) => -0.4 + 0.6 * Math.max(0, (t - 0.7) / 0.3) ** 2,
    stripeH: 0.18,
    colors: {
      bottom: col(pal.bottom), side: col(pal.side), stripe: col(pal.stripe),
      rim: col('#2a2a2a'), inner: col('#d8d4ca'), floor: col('#6a6a66'), transom: col(pal.side),
    },
  });
  // a flat deck through the open cockpit (over the hull's V), and the cabin built down onto it
  b.box(-0.84, 0.02, -4.35, 0.84, 0.1, 1.7, col('#7a7a74'));
  for (let z = -4.2; z < -1.9; z += 0.45) b.box(-0.84, 0.101, z, 0.84, 0.106, z + 0.04, col('#5e5e5a'));
  b.box(-0.95, 0.1, -1.8, 0.95, 1.35, 1.6, col(pal.cabin));
  b.box(-0.96, 1.35, -1.7, 0.96, 1.7, 1.5, col('#1d2328'));
  b.box(-1.0, 1.7, -1.9, 1.0, 1.82, 1.7, col(pal.roof));
  // light bar: a blue pod to port and a red one to starboard on a dark base
  b.box(-0.42, 1.82, 0.45, 0.42, 1.88, 0.65, col('#2a2a2a'));
  b.box(-0.4, 1.88, 0.47, -0.16, 2.0, 0.63, col('#2f6bff'));
  b.box(0.16, 1.88, 0.47, 0.4, 2.0, 0.63, col('#e3262b'));
  b.box(-0.08, 1.82, -1.6, 0.08, 2.9, -1.45, col('#2a2a2a'));
  // the helm is inside the cabin; the cockpit view sits just over the front of the roof
  return {
    sternZ: -4.5, gunwale: sec(0).h, noOutboard: true, standing: true, hideDriver: true,
    driver: [0.45, 0.1, 0.6], passenger: [-0.5, 0.25, -2.6], eye: [0.35, 2.3, 1.35],
    lights: [[-0.28, 1.97, 0.55], [0.28, 1.97, 0.55]],
  };
}

export function modelVaporetto(b) {
  const L = 22;
  const sec = hull(b, {
    L, stations: 18,
    w: (t) => (t < 0.7 ? 2.05 : 2.05 * Math.sqrt(Math.max(0, 1 - ((t - 0.7) / 0.3) ** 2))) * (t < 0.08 ? 0.9 + t * 1.2 : 1),
    h: (t) => 1.0 + 0.25 * Math.max(0, (t - 0.7) / 0.3) ** 2,
    k: (t) => -0.7 + 0.6 * Math.max(0, (t - 0.8) / 0.2) ** 2,
    stripeH: 0.25,
    colors: {
      bottom: col('#252525'), side: col('#3a3d40'), stripe: col('#111111'),
      rim: col('#2a2a2a'), inner: col('#5a5a5a'), floor: col('#6e6a62'), transom: col('#3a3d40'),
    },
  });
  const white = col('#eeece6'), glass = col('#1b2126'), roof = col('#c9c6bd');
  // the deck, level with the cabin floor, fore and aft of the cabin (following the hull's plan)
  const deck = col('#8a857a'), seam2 = col('#6e6a62');
  for (let i = 0; i < 60; i++) {
    const A = sec(i / 60), B = sec((i + 1) / 60);
    if (A.z >= -8.5 && B.z <= 5.5) continue;
    const y = 0.95;
    b.quad([-A.w * 0.97, y, A.z], [A.w * 0.97, y, A.z], [B.w * 0.97, y, B.z], [-B.w * 0.97, y, B.z], i % 3 ? deck : seam2, [0, 1, 0]);
  }
  b.box(-1.8, 0.9, -8.5, 1.8, 1.7, 5.5, white);
  b.box(-1.81, 1.7, -8.3, 1.81, 2.55, 5.3, glass);
  b.box(-1.85, 2.55, -8.7, 1.85, 2.7, 5.7, roof);
  // wheelhouse on the roof
  b.box(-0.9, 2.7, 3.2, 0.9, 3.6, 5.0, white);
  b.box(-0.91, 3.1, 3.3, 0.91, 3.5, 4.9, glass);
  b.box(-1.0, 3.6, 3.1, 1.0, 3.7, 5.1, roof);
  // line board and open stern deck railing
  b.box(-0.6, 3.0, 5.0, 0.6, 3.45, 5.06, col('#e8a33a'));
  b.box(-1.9, 1.0, -10.8, -1.82, 1.9, -8.6, col('#9a9a96'));
  b.box(1.82, 1.0, -10.8, 1.9, 1.9, -8.6, col('#9a9a96'));
  b.box(-1.9, 1.82, -10.8, 1.9, 1.9, -10.72, col('#9a9a96'));
  // passengers on the stern deck
  for (const [x, z, c] of [[-1.0, -9.6, '#b8312f'], [0.2, -10.1, '#2f4f7a'], [1.1, -9.3, '#e9d9a8']]) {
    b.box(x - 0.2, 1.0, z - 0.12, x + 0.2, 2.3, z + 0.12, col(c));
    b.cyl(x, z, 2.3, 2.55, 0.12, 0.11, 6, col('#d9a77f'));
  }
  // the pilot stands in the roof wheelhouse; the cockpit view is just over it
  return {
    sternZ: -11, gunwale: sec(0).h, noOutboard: true, standing: true, hideDriver: true,
    driver: [0, 2.7, 4.1], passenger: [-1.0, 1.0, -9.6], eye: [0, 4.4, 5.3],
  };
}

// Spinnaker: a big striped balloon sail flying forward of the mast. Built in
// the mast-foot frame (y up from the deck, +z forward); side = +1/-1 for the
// clew to starboard/port. foreZ = how far forward of the mast the bow is.
export function modelSpinnaker(b, foreZ, side = 1) {
  const bands = ['#c8362b', '#f1c232', '#1f5fa8', '#f4f1ea'].map(col);
  const N = 6, M = 8;
  // u across (luff at the bow 0 .. leech 1), v up (foot 0 .. head 1)
  const P = (u, v) => {
    const head = [0, 7.6, 0.4];
    const foot = [side * (0.2 + u * 2.6), 0.9 + u * 0.3, foreZ + 0.4 - u * 1.4];
    const x = foot[0] * (1 - v) + head[0] * v, y = foot[1] * (1 - v) + head[1] * v, z = foot[2] * (1 - v) + head[2] * v;
    const belly = Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 1.15)) * 1.6;
    return [x + side * belly * 0.6, y, z + belly];
  };
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const a = P(i / N, j / M), c = P((i + 1) / N, j / M), d = P((i + 1) / N, (j + 1) / M), e = P(i / N, (j + 1) / M);
    b.quad(a, c, d, e, bands[Math.floor((j / M) * 4) % 4], [side * 0.3, 0.2, 1]);
  }
}

// Water-skier, standing on two skis with the handle in both hands (local +z forward,
// handle at about [0, 1.05, 0.45]).
export function modelWaterSkier(b) {
  const skin = col('#d9a77f'), suit = col('#202024'), shorts = col('#47759b'), ski = col('#f1c232');
  for (const x of [-0.17, 0.17]) b.box(x - 0.06, 0, -0.75, x + 0.06, 0.04, 0.85, ski);
  b.box(-0.2, 0.04, -0.12, -0.06, 0.55, 0.08, skin);
  b.box(0.06, 0.04, -0.12, 0.2, 0.55, 0.08, skin);
  b.box(-0.2, 0.55, -0.15, 0.2, 0.8, 0.12, shorts);
  // leaning back against the pull
  b.box(-0.21, 0.8, -0.22, 0.21, 1.35, 0.06, suit);
  // Open leather jacket, white tee, broad lapels and swept-back hair.
  b.box(-0.095, 0.82, 0.061, 0.095, 1.32, 0.075, col('#f5f0e7'));
  for (const x of [-1, 1]) b.rod([x * 0.17, 1.32, 0.085], [x * 0.08, 1.12, 0.085], 0.035, col('#42424a'));
  b.box(-0.27, 1.05, -0.02, -0.19, 1.15, 0.45, suit);
  b.box(0.19, 1.05, -0.02, 0.27, 1.15, 0.45, suit);
  b.box(-0.3, 1.02, 0.42, 0.3, 1.08, 0.48, col('#2b2b2b')); // handle
  b.cyl(0, -0.08, 1.35, 1.6, 0.12, 0.11, 7, skin);
  b.box(-0.13, 1.57, -0.2, 0.13, 1.7, 0.03, col('#241b18'));
  b.cyl(0, 0.015, 1.64, 1.76, 0.14, 0.1, 8, col('#30221b'));
}

export { modelSeatedDriver };

// a bragozzo: Chioggia's flat-bottomed fishing boat, moored with its two
// painted lug sails brailed half up (the fishing town's harbour). sail: colour index
const BRAGOZZO_SAILS = [['#d9862e', '#9b2a22'], ['#c9452e', '#e8c547'], ['#e0a43a', '#2f5d8c'], ['#b8402e', '#f1ede4']];
/** set: under way, its sails let right down and drawing (else brailed half up, as moored) */
export function modelBragozzo(b, sail = 0, set = false) {
  const sec = hull(b, {
    L: 11, stations: 14,
    w: (t) => 1.55 * Math.sqrt(Math.max(0.04, 1 - ((t - 0.45) / 0.55) ** 2)),
    h: (t) => 0.95 + 0.5 * Math.abs(t - 0.45) ** 2,
    k: (t) => -0.35 + 0.3 * Math.max(0, (t - 0.75) / 0.25) ** 2,
    colors: {
      bottom: col('#2b2420'), side: col('#2f2a26'), stripe: col('#e8c547'),
      rim: col('#c9452e'), inner: col('#6a4e34'), floor: col('#7a5c3e'), transom: col('#2f2a26'),
    },
  });
  const [s0, s1] = BRAGOZZO_SAILS[sail % BRAGOZZO_SAILS.length].map(col);
  const mast = col('#5e4430');
  // two masts, the main amidships and a smaller one forward, each with a lug sail
  for (const [z, H, w] of [[-0.6, 8.5, 2.6], [3.2, 6, 1.8]]) {
    b.cyl(0, z, 0.6, H, 0.09, 0.07, 6, mast);
    // the sail: a quad with a painted band (a sun, a cross: here just a band)
    const y0 = H * (set ? 0.16 : 0.42), y1 = H - 0.4;
    b.quad([0.05, y0, z - w * 0.4], [0.05, y0, z + w * 0.9], [0.05, y1, z + w * 0.7], [0.05, y1, z - w * 0.6], s0, [1, 0, 0]);
    b.quad([-0.05, y0, z - w * 0.4], [-0.05, y0, z + w * 0.9], [-0.05, y1, z + w * 0.7], [-0.05, y1, z - w * 0.6], s0, [-1, 0, 0]);
    const ym = (y0 + y1) / 2;
    for (const x of [0.06, -0.06]) b.quad([x, ym - 0.35, z - w * 0.45], [x, ym - 0.35, z + w * 0.85], [x, ym + 0.35, z + w * 0.8], [x, ym + 0.35, z - w * 0.5], s1, [Math.sign(x), 0, 0]);
    b.rod([0, y1, z - w * 0.6], [0, y1 + 0.5, z + w * 0.75], 0.04, mast); // the yard
  }
  // a big rudder blade and a cabin hatch
  const st = sec(0.02);
  b.box(-0.06, -0.6, st.z - 0.9, 0.06, st.h, st.z - 0.05, col('#c9452e'));
  b.box(-0.7, 0.9, -3.2, 0.7, 1.35, -2.0, col('#5e4430'));
}
