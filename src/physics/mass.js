// Mass and yaw inertia from a hull's size. Displacement grows with length and
// with beam squared (a beamier hull is also a deeper one), times a "build"
// factor for how heavily it is built: a flat wooden gondola is light for its
// size, a steel vaporetto heavy. Crew is added on top.
//
// Rough results: skiff 0.2 t, dinghy 0.5 t, runabout 1.1 t, taxi 3.6 t,
// vaporetto 40 t, party yacht 900 t, 104 m freighter 8,400 t.

const K = 68; // kg per (m · m²) of L·B²
const CREW = 80; // kg: one person at the helm

/** mass in kg of a hull `length` m long and `beam` m wide */
export function hullMass(length, beam, build = 1, crew = true) {
  return K * length * beam * beam * build + (crew ? CREW : 0);
}

/** yaw moment of inertia (kg·m²) of a hull of mass m, treated as a uniform slab */
export function yawInertia(m, length, beam) {
  return (m * (length * length + beam * beam)) / 12;
}

/** "460 kg", "3.6 t", "8,370 t" */
export function fmtMass(kg) {
  if (kg < 1000) return `${Math.round(kg / 10) * 10} kg`;
  if (kg < 100000) return `${(kg / 1000).toFixed(1)} t`;
  return `${Math.round(kg / 1000).toLocaleString('en-US')} t`;
}

// Fixed things you can hit that are not walls: how much they weigh as far as a
// collision is concerned. A mooring pole flexes and a pontoon floats, so a
// heavy hull barely notices them while a dinghy bounces off; quay steps and
// lighthouses are stone and never give.
export const ANCHOR = {
  pole: 2500, // striped paline, pier piles, berth posts
  pile: 8000, // a bricola: three piles lashed together
  pontoon: 30000, // a floating landing stage
  stone: Infinity,
};
