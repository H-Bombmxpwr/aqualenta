// The boats the player can choose from: model + handling.
// thrust m/s^2, quadDrag/linDrag set top speed, latDrag = grip (lower drifts more),
// turn = yaw authority, hull = collision sample points (local x, z).
import { modelDinghy, modelSmallSkiff, modelRunabout } from './models.js';

const hullPts = (hl, hw) => [
  [0, hl], [hw * 0.58, hl * 0.72], [-hw * 0.58, hl * 0.72], [hw, hl * 0.2], [-hw, hl * 0.2],
  [hw * 0.95, -hl * 0.45], [-hw * 0.95, -hl * 0.45], [hw * 0.9, -hl], [-hw * 0.9, -hl],
];

export const PLAYER_BOATS = {
  skiff: {
    name: 'Skiff',
    blurb: 'small and nimble, quick off the line',
    model: (b) => modelSmallSkiff(b),
    thrust: 7.4, quadDrag: 0.05, linDrag: 0.07, latDrag: 2.9, turn: 1.4, response: 5.2,
    hull: hullPts(1.62, 0.66), halfBeam: 0.62, length: 3.3, camDist: 6.2, camHeight: 2.2,
  },
  dinghy: {
    name: 'Dinghy',
    blurb: 'the classic all-rounder',
    model: (b) => {
      const info = modelDinghy(b);
      return { ...info, driver: [0.22, info.seatY, -1.62], motorScale: 1 };
    },
    thrust: 7.0, quadDrag: 0.034, linDrag: 0.06, latDrag: 2.1, turn: 1.18, response: 4.5,
    hull: hullPts(2.05, 0.78), halfBeam: 0.75, length: 4.2, camDist: 7, camHeight: 2.4,
  },
  runabout: {
    name: 'Runabout',
    blurb: 'bigger and fastest, but heavier in the turns',
    model: (b) => modelRunabout(b),
    thrust: 7.8, quadDrag: 0.027, linDrag: 0.05, latDrag: 1.7, turn: 0.95, response: 3.4,
    hull: hullPts(2.9, 1.0), halfBeam: 0.98, length: 5.8, camDist: 8.5, camHeight: 2.9,
  },
};

export const BOAT_ORDER = ['skiff', 'dinghy', 'runabout'];
