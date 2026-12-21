// Stat bars for the boat picker, worked out from each boat's physics so they
// always match how it actually drives: top speed, acceleration, handling and size. 0..1.
import { PLAYER_BOATS, BOAT_ORDER } from './playerBoats.js';
import { fmtMass } from '../physics/mass.js';

const KN = 1.944;

function topSpeed(s) {
  if (s.sail) return 14 / KN; // on a beam reach in a fresh breeze (see wind.js)
  if (s.statTop) return s.statTop; // its real top speed comes from its quirk (the hydrofoil's foils)
  const { thrust: T, quadDrag: q, linDrag: l } = s;
  return (-l + Math.sqrt(l * l + 4 * q * T)) / (2 * q);
}

// pull off the line: thrust (m/s²) on a log scale, 0.5 .. 22
const punch = (s) => Math.log((s.sail ? s.thrust * 0.8 : s.thrust) / 0.5) / Math.log(22 / 0.5);

const handling = (s) => s.turn * (s.response / (s.response + 1.5)) * (s.latDrag / (s.latDrag + 1));

const clamp = (x) => Math.max(0.04, Math.min(1, x));
const RANGE = (() => {
  const ks = [...BOAT_ORDER, 'barge'];
  const h = ks.map((k) => handling(PLAYER_BOATS[k]));
  return { hMax: Math.max(...h) };
})();

/** { speed, accel, handling, size } in 0..1, plus the raw figures for labels */
export function boatStats(type) {
  const s = PLAYER_BOATS[type];
  const v = topSpeed(s);
  return {
    speed: clamp((v * KN) / 112), kn: Math.round(v * KN),
    accel: clamp(punch(s)),
    handling: clamp(handling(s) / RANGE.hMax),
    // size is weight: it decides who shoves whom in a collision
    size: clamp(Math.log(s.mass / 120) / Math.log(9e6 / 120)), m: s.length, mass: s.mass, massLabel: fmtMass(s.mass),
  };
}
