// Where the activities live: taxi stands, message bottles and postcard
// viewpoints. Every placement is a pure function of the seed and cell, so it can
// be computed for any cell (even ones not built yet), and the 3D city and the
// gameplay always agree.
import { S, slab, toWorld, edgeOn, edgeMajor, cellOpen, edgeAdjCells } from '../world/layout.js';
import { hash } from '../core/rng.js';
import { fondamenta, bridgeOnEdge } from '../world/cell.js';

const PLACE_A = ['Fondamenta', 'Riva', 'Campo', 'Calle', 'Rio Terà', 'Salizada', 'Corte', 'Ramo'];
const PLACE_B = [
  'dei Mori', 'San Zulian', 'della Misericordia', 'dei Vetrai', 'del Vin', 'degli Ormesini', 'San Barnaba',
  'dei Frari', 'della Sensa', 'del Megio', 'dei Tolentini', 'San Trovaso', 'dei Greci', 'della Pietà',
  'del Forner', 'dei Squeri', 'delle Zattere', 'Santa Marina', 'del Remer', 'dei Biri',
];
const VIEW_NAMES = [
  'Golden hour on the water', 'Bell towers at dusk', 'Domes and gulls', 'The long canal', 'Reflections',
  'Laundry and lanterns', 'Lagoon horizon', 'Palazzo row', 'Bridges in a line', 'Sunset over the basin',
  'A quiet bend', 'Mooring posts', 'Gondolas at rest', 'Rooftop altanas', 'Lighthouse light',
];

export function placeName(id) {
  const h = hash(id.length * 31 + id.charCodeAt(1), id.length, [...id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 100000);
  const k = Math.floor(h * PLACE_A.length * PLACE_B.length);
  return `${PLACE_A[k % PLACE_A.length]} ${PLACE_B[Math.floor(k / PLACE_A.length) % PLACE_B.length]}`;
}

const sideP = (sl, s, u, d) => {
  switch (s) {
    case 0: return [sl.x0 + d, u];
    case 1: return [sl.x1 - d, u];
    case 2: return [u, sl.z0 + d];
    default: return [u, sl.z1 - d];
  }
};
const W = (p) => toWorld(p[0], p[1]);
// edges that border a lake: no bottles or viewpoints out on the open water
const nearOpen = (axis, i, j) => edgeAdjCells(axis, i, j).some(([a, b]) => cellOpen(a, b));

// Taxi stands on quays with a walkway (skipping sides used by parking/docks).
export function taxiStands(ci, cj) {
  const sl = slab(ci, cj);
  if (!sl) return [];
  const out = [];
  for (let s = 0; s < 4; s++) {
    const side = sl.sides[s];
    if (!side.canal) continue;
    const dF = fondamenta(ci, cj, s);
    if (dF < 2) continue;
    if (hash(ci * 4 + s, cj, 9100) >= 0.17) continue;
    if (hash(ci * 7 + s, cj, 8800) < 0.3 || hash(ci * 3 + s, cj, 8900) < 0.28) continue; // parking / dock sides
    const lo = (s < 2 ? sl.z0 : sl.x0) + 7, hi = (s < 2 ? sl.z1 : sl.x1) - 7;
    if (hi <= lo) continue;
    let u = lo + (hi - lo) * hash(ci, cj * 4 + s, 9101);
    const b = bridgeOnEdge(side.axis, side.i, side.j);
    if (b && Math.abs(u - b.along) < b.bw / 2 + 6) u = b.along + (u < b.along ? -1 : 1) * (b.bw / 2 + 7);
    if (u < lo - 3 || u > hi + 3) continue;
    const id = `t${ci},${cj},${s}`;
    out.push({
      id, name: placeName(id),
      gQuay: sideP(sl, s, u, dF * 0.5), gSign: sideP(sl, s, u + 1.4, dF * 0.85), nrm: [[-1, 0], [1, 0], [0, -1], [0, 1]][s],
      quay: W(sideP(sl, s, u, dF * 0.5)), water: W(sideP(sl, s, u, -Math.min(side.hw * 0.55, 2.6))), hw: side.hw,
    });
  }
  return out;
}

// Fruit stands: a market stall on the quay of some canal sides (the fruit boat sells
// here; see abilities.js). Never on a side the taxis, parking or the docks use.
export function fruitStands(ci, cj) {
  const sl = slab(ci, cj);
  if (!sl) return [];
  const out = [];
  for (let s = 0; s < 4; s++) {
    const side = sl.sides[s];
    if (!side.canal) continue;
    const dF = fondamenta(ci, cj, s);
    if (dF < 2.5) continue;
    if (hash(ci * 4 + s, cj, 9100) < 0.17) continue; // a taxi stand's side
    if (hash(ci * 7 + s, cj, 8800) < 0.3 || hash(ci * 3 + s, cj, 8900) < 0.28) continue; // parking / dock sides
    if (hash(ci * 5 + s, cj, 9140) >= 0.16) continue;
    const lo = (s < 2 ? sl.z0 : sl.x0) + 8, hi = (s < 2 ? sl.z1 : sl.x1) - 8;
    if (hi <= lo) continue;
    let u = lo + (hi - lo) * hash(ci, cj * 4 + s, 9141);
    const b = bridgeOnEdge(side.axis, side.i, side.j);
    if (b && Math.abs(u - b.along) < b.bw / 2 + 6) u = b.along + (u < b.along ? -1 : 1) * (b.bw / 2 + 7);
    if (u < lo - 3 || u > hi + 3) continue;
    const id = `f${ci},${cj},${s}`;
    out.push({
      id, name: placeName(id), s, dF,
      gQuay: sideP(sl, s, u, dF * 0.55), nrm: [[-1, 0], [1, 0], [0, -1], [0, 1]][s],
      quay: W(sideP(sl, s, u, dF * 0.5)), water: W(sideP(sl, s, u, -Math.min(side.hw * 0.55, 2.6))),
    });
  }
  return out;
}

// Floating message bottles: mid-canal on some of this cell's left/bottom edges, and out in the lakes.
export function bottles(ci, cj) {
  const out = [];
  for (const axis of [0, 1]) {
    if (!edgeOn(axis, ci, cj) || hash(ci, cj, 9200 + axis) >= 0.03 || nearOpen(axis, ci, cj)) continue;
    let t = 0.2 + 0.6 * hash(ci, cj, 9202 + axis);
    const b = bridgeOnEdge(axis, ci, cj);
    const base = (axis === 0 ? cj : ci) * S;
    if (b && Math.abs(base + t * S - b.along) < b.bw / 2 + 4) t = t < 0.5 ? t + 0.35 : t - 0.35;
    const g = axis === 0 ? [ci * S, base + t * S] : [base + t * S, cj * S];
    out.push({ id: `b${axis}:${ci},${cj}`, x: W(g)[0], z: W(g)[1] });
  }
  return out;
}

// Postcard viewpoints: rings on grand canals and out on the lakes.
export function viewpoints(ci, cj) {
  const out = [];
  for (const axis of [0, 1]) {
    if (!edgeOn(axis, ci, cj) || !edgeMajor(axis, ci, cj) || hash(ci, cj, 9300 + axis) >= 0.06 || nearOpen(axis, ci, cj)) continue;
    const b = bridgeOnEdge(axis, ci, cj);
    let t = 0.3 + 0.4 * hash(ci, cj, 9302 + axis);
    const base = (axis === 0 ? cj : ci) * S;
    if (b && Math.abs(base + t * S - b.along) < b.bw / 2 + 8) t = t < 0.5 ? t + 0.3 : t - 0.3;
    const g = axis === 0 ? [ci * S, base + t * S] : [base + t * S, cj * S];
    const id = `v${axis}:${ci},${cj}`;
    out.push({ id, name: VIEW_NAMES[Math.floor(hash(ci, cj, 9304 + axis) * VIEW_NAMES.length)], x: W(g)[0], z: W(g)[1] });
  }
  return out;
}
