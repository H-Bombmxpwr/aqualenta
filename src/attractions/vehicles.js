// The boats that belong to an attraction and stay there: the barrier beach's jet ski, the fishing town's trawler, the salt
// marsh's punt. They're ordinary player boats (boats/playerBoats.js), only never chosen: `loan`, so they never become
// your own boat and aren't in the Boats panel or the V rotation. Loan is the game you play in one (attractions/game.js).
import { hull } from '../boats/models.js';
import { modelBragozzo } from '../boats/workboats.js';
import { col, shade } from '../world/meshbuilder.js';
import { Attraction } from './game.js';

function modelJetSki(b) {
  const W = col('#f4f2ec'), R = col('#e2572b'), K = col('#1f2226'), G = col('#3b4046');
  const w = (t) => (t < 0.55 ? 0.52 : 0.52 * Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2)));
  const h = (t) => 0.3 + 0.22 * Math.max(0, (t - 0.5) / 0.5) ** 1.5;
  hull(b, {
    L: 3.2, stations: 12, inner: false, w, h,
    k: (t) => -0.2 + 0.42 * Math.max(0, (t - 0.6) / 0.4) ** 2,
    colors: { bottom: K, side: W, stripe: R, rim: R, inner: K, floor: K, transom: K },
  });
  // the hull closed from end to end (or the water shows inside it), the footwells' rails, the long saddle and the cowl up to the bars
  for (let k = 0; k < 12; k++) {
    const t = k / 12, u = (k + 1) / 12, z = -1.6 + t * 3.2, y = -1.6 + u * 3.2;
    b.quad([-w(t), h(t) - 0.02, z], [w(t), h(t) - 0.02, z], [w(u), h(u) - 0.02, y], [-w(u), h(u) - 0.02, y], t < 0.6 ? G : W, [0, 1, 0]);
  }
  b.quad([-0.4, 0.28, 0.1], [0.4, 0.28, 0.1], [0.26, 0.98, 0.18], [-0.26, 0.98, 0.18], K, [0, 0, -1]); // the cowl's back
  for (const s of [-1, 1]) b.box(s * 0.44 - 0.07, 0.3, -1.45, s * 0.44 + 0.07, 0.46, 0.35, W);
  b.box(-0.2, 0.3, -1.3, 0.2, 0.72, 0.2, K, { top: shade(K, 1.5) });
  b.quad([-0.34, 0.32, 1.35], [0.34, 0.32, 1.35], [0.26, 0.98, 0.42], [-0.26, 0.98, 0.42], R, [0, 0.8, 0.6]);
  for (const s of [-1, 1]) b.quad([s * 0.34, 0.32, 1.35], [s * 0.26, 0.98, 0.42], [s * 0.26, 0.98, 0.18], [s * 0.4, 0.32, 0.1], W, [s, 0.2, 0]);
  b.quad([-0.26, 0.98, 0.42], [0.26, 0.98, 0.42], [0.26, 0.98, 0.18], [-0.26, 0.98, 0.18], K, [0, 1, 0]);
  b.rod([0, 0.95, 0.28], [0, 1.12, 0.1], 0.04, K);
  b.rod([-0.36, 1.14, 0.06], [0.36, 1.14, 0.06], 0.03, K);
  b.box(-0.12, 0, -1.72, 0.12, 0.2, -1.55, G); // the jet's nozzle
  return { sternZ: -1.6, gunwale: 0.4, deckY: 0.4, noOutboard: true, driver: [0, 0.74, -0.32], eye: [0, 1.75, 0] };
}

/** the net's drum and its frame aft, on the painted-sail boat under full sail, and its skipper at the tiller */
function modelTrawler(b) {
  modelBragozzo(b, 2, true);
  const IRON = col('#3b3a38'), NET = col('#7f8a5a'), PLANK = col('#8a6844'), Y = 0.62;
  // a deck to stand it all on, plank by plank, in to the curve of the hull
  const inside = (z) => 1.55 * Math.sqrt(Math.max(0, 1 - ((z / 11 + 0.05) / 0.55) ** 2)) * 0.9 - 0.06;
  for (let z = -5.1; z < 4.6; z += 0.3) { const w = Math.min(inside(z), inside(z + 0.3)); if (w > 0.15) b.box(-w, Y - 0.08, z, w, Y, z + 0.3, Math.round(z / 0.3) % 2 ? PLANK : shade(PLANK, 0.9)); }
  b.box(-0.66, Y, -3.16, 0.66, 0.92, -2.04, col('#4c3626')); // (the cabin's coaming, down to it)
  // the gallows over the stern, with the two blocks the warps run through
  for (const s of [-1, 1]) {
    b.rod([s * 0.98, Y, -4.2], [s * 1.0, 3.3, -4.9], 0.08, IRON); b.rod([s * 1.0, 3.3, -4.9], [s * 0.72, Y, -5], 0.06, IRON);
    b.box(s * 1.0 - 0.09, 3.02, -5.02, s * 1.0 + 0.09, 3.26, -4.86, col('#d9a441'), { bottom: true });
  }
  b.rod([-1.05, 3.3, -4.9], [1.05, 3.3, -4.9], 0.08, IRON);
  // the drum's stands and its two cheeks
  for (const s of [-1, 1]) {
    for (const z of [-4.15, -3.45]) b.rod([s * 0.9, Y, z], [s * 0.9, 1.35, -3.8], 0.05, IRON);
    for (let k = 0; k < 10; k++) { const a = (k / 10) * 6.283, c = ((k + 1) / 10) * 6.283; b.tri([s * 0.81, 1.35, -3.8], [s * 0.81, 1.35 + Math.sin(a) * 0.52, -3.8 + Math.cos(a) * 0.52], [s * 0.81, 1.35 + Math.sin(c) * 0.52, -3.8 + Math.cos(c) * 0.52], IRON, [s, 0, 0]); }
  }
  for (let k = 0; k < 7; k++) { const a = (k / 7) * 6.283, c = ((k + 1) / 7) * 6.283; b.quad([-0.8, 1.35 + Math.sin(a) * 0.4, -3.8 + Math.cos(a) * 0.4], [0.8, 1.35 + Math.sin(a) * 0.4, -3.8 + Math.cos(a) * 0.4], [0.8, 1.35 + Math.sin(c) * 0.4, -3.8 + Math.cos(c) * 0.4], [-0.8, 1.35 + Math.sin(c) * 0.4, -3.8 + Math.cos(c) * 0.4], k % 2 ? NET : shade(NET, 0.8), [0, Math.sin(a), Math.cos(a)]); }
  for (let k = 0; k < 4; k++) b.box(-0.9 + k * 0.45, Y, 0.4, -0.5 + k * 0.45, Y + 0.35, 1.1, k % 2 ? col('#2f5d8c') : col('#d9d2c0')); // fish boxes amidships
  return { sternZ: -5.4, gunwale: 1.0, deckY: 1.0, noOutboard: true, driver: [0, 1.35, -2.6], eye: [0, 2.7, -2.4] };
}

function modelPunt(b) {
  const T = col('#3b2f25'), D = col('#8a6d48');
  hull(b, {
    L: 9, stations: 12,
    w: (t) => 0.42 + 0.3 * Math.sin(Math.PI * Math.min(1, Math.max(0, t * 0.9 + 0.05))),
    h: (t) => 0.36 + 0.3 * Math.abs(t - 0.5) ** 2 * 3,
    k: (t) => -0.12 + 0.36 * Math.max(0, Math.abs(t - 0.5) * 2 - 0.6) ** 1.4,
    colors: { bottom: col('#221c17'), side: T, stripe: col('#4d6b46'), rim: D, inner: D, floor: shade(D, 0.8), transom: T },
  });
  for (const z of [-1.4, 0.8, 2.6]) b.box(-0.62, 0.24, z - 0.14, 0.62, 0.3, z + 0.14, D);
  b.box(-0.55, 0.05, -4.3, 0.55, 0.5, -3.2, D); // the platform the poler stands on
  // the camera on its tripod, amidships, and a wicker creel
  for (const a of [0, 2.1, 4.2]) b.rod([0, 0.95, 1.7], [Math.cos(a) * 0.35, 0.1, 1.7 + Math.sin(a) * 0.35], 0.02, col('#2b2b2b'));
  b.box(-0.14, 0.93, 1.55, 0.14, 1.15, 1.85, col('#23211f')); b.cyl(0, 1.9, 0.98, 1.08, 0.06, 0.06, 8, col('#a9c6cf'));
  b.cyl(0.25, -0.4, 0.08, 0.42, 0.22, 0.26, 9, col('#a88a55'));
  return { sternZ: -4.4, gunwale: 0.5, noOutboard: true, gondolier: true, driver: [0, 0.5, -3.75], passenger: [0, 0.15, 0], eye: [0, 2.2, -3.4] };
}

const oval = (hl, hw) => [[0, hl], [hw * 0.6, hl * 0.7], [-hw * 0.6, hl * 0.7], [hw, 0], [-hw, 0], [hw, -hl], [-hw, -hl]];

export const VEHICLES = {
  jetski: {
    name: 'Jet ski', loan: true, model: modelJetSki,
    thrust: 14, quadDrag: 0.0135, linDrag: 0.06, latDrag: 3.1, turn: 2.0, response: 8.5, speedDamp: 0.2, carve: 0.05,
    hull: oval(1.6, 0.52), halfBeam: 0.52, length: 3.2, camDist: 6.4, camHeight: 2.3,
    pitchHz: 1.5, rollHz: 1.5, damp: 0.34, trim: 1.1, bank: 1.7, bounce: 0.4,
  },
  trawler: {
    name: 'Trawler', loan: true, model: modelTrawler,
    thrust: 1.9, quadDrag: 0.02, linDrag: 0.09, latDrag: 2.2, turn: 0.72, response: 1.8, speedDamp: 0.1,
    hull: oval(5.5, 1.55), halfBeam: 1.55, length: 11, camDist: 15, camHeight: 5.4,
    pitchHz: 0.6, rollHz: 0.6, damp: 0.42, trim: 0.3, bank: 0.35, build: 1.1,
  },
  punt: {
    name: 'Punt', loan: true, model: modelPunt,
    thrust: 2.8, quadDrag: 0.06, linDrag: 0.16, latDrag: 3, turn: 1.15, response: 3,
    hull: oval(4.5, 0.7), halfBeam: 0.7, length: 9, camDist: 9.5, camHeight: 3.4,
    pitchHz: 0.7, rollHz: 0.85, damp: 0.5, trim: 0.1, bank: 0.25, noEngine: true, spool: 0.7, build: 0.5,
  },
};

/** a game played at the helm of the attraction's own boat (static vehicle): yours waits at the ring, and you're back in it
 *  at the end */
export class Loan extends Attraction {
  hold = false;

  start() {
    const g = this.g, p = g.player;
    this.was = p.type;
    this._put(this.C.vehicle, this.place.start || this.place);
  }

  _put(type, at) {
    const g = this.g, p = g.player;
    g.setBoat(type);
    p.place(at.x, at.z, at.h);
    p.throttle = 0;
    p.updateVisual(0);
    g.wakes.forEach((w) => w.clear());
    g.input.resetLever();
    g.rig.snap(p);
  }

  over(why) {
    if (why === 'teleport') this.g.setBoat(this.was); // (you're put where you're going)
    else this._put(this.was, this.place);
  }
}

