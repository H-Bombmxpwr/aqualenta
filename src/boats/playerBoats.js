// The boats the player can drive: model + handling.
// thrust m/s^2, quadDrag/linDrag set top speed (bigger boats are faster),
// latDrag = grip (lower drifts more), turn = yaw authority, hull = collision
// sample points (local x, z). Attitude: pitchHz/rollHz = natural frequency of
// the hull rocking, damp = damping ratio (lower = bouncier), trim/bank = how
// much the bow lifts and the hull leans into turns.
import { modelDinghy, modelSmallSkiff, modelRunabout, modelBarge } from './models.js';

const hullPts = (hl, hw) => [
  [0, hl], [hw * 0.58, hl * 0.72], [-hw * 0.58, hl * 0.72], [hw, hl * 0.2], [-hw, hl * 0.2],
  [hw * 0.95, -hl * 0.45], [-hw * 0.95, -hl * 0.45], [hw * 0.9, -hl], [-hw * 0.9, -hl],
];
const boxPts = (hl, hw) => [
  [0, hl], [hw * 0.8, hl * 0.9], [-hw * 0.8, hl * 0.9], [hw, hl * 0.6], [-hw, hl * 0.6], [hw, 0], [-hw, 0],
  [hw, -hl * 0.6], [-hw, -hl * 0.6], [hw, -hl], [-hw, -hl],
];

// top speeds (m/s): skiff ~12, dinghy ~15, runabout ~21, barge ~16
export const PLAYER_BOATS = {
  skiff: {
    name: 'Skiff',
    blurb: 'small and nimble, quick off the line',
    model: (b) => modelSmallSkiff(b),
    thrust: 8.2, quadDrag: 0.052, linDrag: 0.06, latDrag: 2.9, turn: 1.4, response: 5.2,
    hull: hullPts(1.62, 0.66), halfBeam: 0.62, length: 3.3, camDist: 6.2, camHeight: 2.2,
    pitchHz: 1.5, rollHz: 1.7, damp: 0.32, trim: 1.1, bank: 1.15,
  },
  dinghy: {
    name: 'Dinghy',
    blurb: 'the classic all-rounder',
    model: (b) => {
      const info = modelDinghy(b);
      return { ...info, driver: [0.22, info.seatY, -1.62], motorScale: 1 };
    },
    thrust: 7.6, quadDrag: 0.03, linDrag: 0.05, latDrag: 2.1, turn: 1.18, response: 4.5,
    hull: hullPts(2.05, 0.78), halfBeam: 0.75, length: 4.2, camDist: 7, camHeight: 2.4,
    pitchHz: 1.25, rollHz: 1.45, damp: 0.34, trim: 1, bank: 1,
  },
  runabout: {
    name: 'Runabout',
    blurb: 'bigger and fastest, but heavier in the turns',
    model: (b) => modelRunabout(b),
    thrust: 9.4, quadDrag: 0.0193, linDrag: 0.04, latDrag: 1.7, turn: 0.95, response: 3.4,
    hull: hullPts(2.9, 1.0), halfBeam: 0.98, length: 5.8, camDist: 8.5, camHeight: 2.9,
    pitchHz: 1.0, rollHz: 1.15, damp: 0.38, trim: 1.25, bank: 1.2,
  },
  barge: {
    name: 'Barge',
    blurb: 'a heavy motor barge for open water: surprisingly quick, slow to turn',
    model: (b) => modelBarge(b),
    // the 13 m model is shown at 4x: a 52 m lake freighter
    scale: 4,
    thrust: 5, quadDrag: 0.011, linDrag: 0.03, latDrag: 0.8, turn: 0.32, response: 0.9,
    hull: boxPts(26, 8.6), halfBeam: 8.6, length: 52, camDist: 62, camHeight: 21,
    pitchHz: 0.22, rollHz: 0.28, damp: 0.6, trim: 0.15, bank: 0.2,
    openWaterOnly: true,
  },
};

export const BOAT_ORDER = ['skiff', 'dinghy', 'runabout'];
