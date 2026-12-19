// The boats the player can drive: model + handling.
// thrust m/s^2, quadDrag/linDrag set top speed (bigger boats are faster),
// latDrag = grip (lower drifts more), turn = yaw authority, hull = collision
// sample points (local x, z). Attitude: pitchHz/rollHz = natural frequency of
// the hull rocking, damp = damping ratio (lower = bouncier), trim/bank = how
// much the bow lifts and the hull leans into turns.
import { modelDinghy, modelSmallSkiff, modelRunabout, modelBarge, modelGondola, modelSailboat } from './models.js';
import { buildYacht } from '../easter/yachtModel.js';

const hullPts = (hl, hw) => [
  [0, hl], [hw * 0.58, hl * 0.72], [-hw * 0.58, hl * 0.72], [hw, hl * 0.2], [-hw, hl * 0.2],
  [hw * 0.95, -hl * 0.45], [-hw * 0.95, -hl * 0.45], [hw * 0.9, -hl], [-hw * 0.9, -hl],
];
const boxPts = (hl, hw) => [
  [0, hl], [hw * 0.8, hl * 0.9], [-hw * 0.8, hl * 0.9], [hw, hl * 0.6], [-hw, hl * 0.6], [hw, 0], [-hw, 0],
  [hw, -hl * 0.6], [-hw, -hl * 0.6], [hw, -hl], [-hw, -hl],
];

// top speeds: skiff ~35 kn, dinghy ~45 kn, runabout ~62 kn, barge (ship) 59 kn
export const PLAYER_BOATS = {
  // Sizes step up by 1.5x: skiff 2.3 m -> dinghy 3.4 m -> runabout 5.2 m.
  // Top speeds follow (27.5 -> 41 -> 62 kn) and handling gets a little heavier at each step.
  skiff: {
    name: 'Skiff',
    blurb: 'tiny and the sharpest: made for the narrow canals',
    model: (b) => modelSmallSkiff(b),
    // shown at 0.695x of the 3.3 m model: a 2.3 m skiff, ~27.5 kn, quick off the line
    scale: 0.695,
    thrust: 10, quadDrag: 0.04413, linDrag: 0.08, latDrag: 4.2, turn: 1.95, response: 10, speedDamp: 0.05, carve: 0.03,
    hull: hullPts(1.62 * 0.695, 0.66 * 0.695), halfBeam: 0.43, length: 2.29, camDist: 5.2, camHeight: 1.9,
    pitchHz: 1.5, rollHz: 1.7, damp: 0.32, trim: 1.1, bank: 1.15,
  },
  dinghy: {
    name: 'Dinghy',
    blurb: 'the in-between: quick, handy, at home anywhere',
    model: (b) => {
      const info = modelDinghy(b);
      // driver sits centred on the stern thwart
      return { ...info, driver: [0, info.seatY, -1.55], motorScale: 1 };
    },
    // shown at 0.819x of the 4.2 m model: a 3.4 m dinghy, ~40 kn
    scale: 0.819,
    // handles between the skiff and the runabout
    thrust: 10.38, quadDrag: 0.02198, linDrag: 0.05, latDrag: 3.0, turn: 1.45, response: 6.5, speedDamp: 0.18, carve: 0.07,
    hull: hullPts(2.05 * 0.819, 0.78 * 0.819), halfBeam: 0.64, length: 3.44, camDist: 6.2, camHeight: 2.1,
    pitchHz: 1.25, rollHz: 1.45, damp: 0.34, trim: 1, bank: 1,
  },
  runabout: {
    name: 'Runabout',
    blurb: 'bigger and fastest, but heavier in the turns',
    model: (b) => modelRunabout(b),
    // shown at 0.889x of the 5.8 m model: a 5.2 m runabout (the heaviest handling of the three)
    scale: 0.889,
    thrust: 14.26, quadDrag: 0.01272, linDrag: 0.04, latDrag: 1.7, turn: 0.95, response: 3.4,
    twinWake: 0.40, // a wake behind each of the two outboards
    hull: hullPts(2.9 * 0.889, 1.0 * 0.889), halfBeam: 0.87, length: 5.16, camDist: 8, camHeight: 2.8,
    pitchHz: 1.0, rollHz: 1.15, damp: 0.38, trim: 1.25, bank: 1.2,
  },
  gondola: {
    name: 'Gondola',
    blurb: 'rowed by a gondolier: slow, graceful, all vibes',
    model: (b) => {
      modelGondola(b);
      return {
        sternZ: -5.2, gunwale: 0.4, noOutboard: true, gondolier: true,
        driver: [0, 0.56, -4.2], passenger: [0, 0.15, -0.75], eye: [0, 2.25, -3.9],
      };
    },
    // ~4.5 kn top speed, unhurried response
    thrust: 0.6, quadDrag: 0.05, linDrag: 0.15, latDrag: 2.4, turn: 0.62, response: 1.6,
    hull: hullPts(5.3, 0.72), halfBeam: 0.72, length: 10.8, camDist: 12, camHeight: 3.6,
    pitchHz: 0.6, rollHz: 0.75, damp: 0.5, trim: 0.1, bank: 0.25,
    noEngine: true, spool: 0.5,
  },
  sailboat: {
    name: 'Sailboat',
    blurb: 'no engine: sail across the wind, not into it',
    model: (b) => {
      const info = modelSailboat(b);
      return {
        ...info, sternZ: -3.5, noOutboard: true, sail: true,
        driver: [-0.45, info.seatY, -2.6], passenger: [0.45, info.seatY, -1.6],
      };
    },
    // ~14 kn on a beam reach, crawling head to wind (see environment/wind.js)
    sail: true,
    thrust: 3.2, quadDrag: 0.05, linDrag: 0.08, latDrag: 2.6, turn: 0.95, response: 2.6, spool: 0.6, reverse: 0.12,
    hull: hullPts(3.6, 1.2), halfBeam: 1.2, length: 7.2, camDist: 15, camHeight: 5.5,
    pitchHz: 0.7, rollHz: 0.5, damp: 0.45, trim: 0.25, bank: 0.15,
    noEngine: true,
  },
  barge: {
    name: 'Barge',
    blurb: 'a heavy motor barge for open water: surprisingly quick, slow to turn',
    model: (b) => modelBarge(b),
    // the 13 m model is shown at 8x: a 104 m lake freighter. Slow to get going
    // (low thrust, low drag) but it still reaches 59 kn given room.
    scale: 8,
    // heavy steering: slow to start a turn, slow to stop one, and it slides wide
    thrust: 0.91, quadDrag: 0.00087, linDrag: 0.0036, latDrag: 0.35, turn: 0.15, response: 0.32,
    spool: 0.22, coastDrag: 0.045, reverse: 1.6,
    hull: boxPts(52, 17.2), halfBeam: 17.2, length: 104, camDist: 120, camHeight: 40,
    heavy: true, // no spring pitch / roll: see PlayerBoat._attitude
    // a big slow diesel: about an octave and a half lower, darker, much louder, with sub-bass
    engineSound: { pitch: 0.35, tone: 0.3, gain: 2.4, rumble: 1 },
    pitchHz: 0.22, rollHz: 0.28, damp: 0.6, trim: 0.15, bank: 0.2,
    openWaterOnly: true,
    phaseSmall: true,
    wake: { life: 26, spread: 0.32, scale: 6, churn: 1 },
  },
};

// hidden (L on open water): the 73 m party yacht. Not in BOAT_ORDER or the menu.
PLAYER_BOATS.yacht = {
  name: 'Yacht',
  blurb: '',
  model: (b) => buildYacht(b),
  // built life-size; ~32 kn flat out, slow to get going and to turn
  thrust: 1.6, quadDrag: 0.0055, linDrag: 0.01, latDrag: 0.5, turn: 0.2, response: 0.45,
  spool: 0.3, coastDrag: 0.03, reverse: 0.6,
  hull: boxPts(35.5, 6.6), halfBeam: 6.8, length: 73, camDist: 92, camHeight: 30,
  pitchHz: 0.25, rollHz: 0.3, damp: 0.6, trim: 0.1, bank: 0.1,
  heavy: true, openWaterOnly: true, phaseSmall: true, hidden: true,
  wake: { life: 22, spread: 0.32, scale: 4.5, churn: 0.8 },
  engineSound: { pitch: 0.5, tone: 0.45, gain: 1.6, rumble: 0.7 },
};

export const BOAT_ORDER = ['skiff', 'dinghy', 'runabout', 'sailboat', 'gondola'];
