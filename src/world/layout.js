// The canal city's layout, generated from the seed.
//
// The city lives on an infinite square grid in "grid space". Grid lines may hold
// canals (edges between grid nodes). Each grid cell is a block of land ("slab")
// shrunk away from the canals on its sides, or open water (a basin/lagoon).
// Grid space is mapped to world space by a smooth warp, so canals curve and
// nothing looks like a grid.

import { hash, vnoise, getSeed } from '../core/rng.js';
import { islandSdf, resetIslands, lagoonOpen, giantShoreDist } from './islandLayout.js';
import { regionOpen, regionSdf, regionEdge, regionNoForce, regionMajor, regionBlocksEdge, inRegionLagoon, resetRegions } from './regions/index.js';
import { resetChannels } from './channels.js';

export const S = 72; // cell size (m, grid space)
export const SLAB_TOP = 0.8; // land height above water
const P_EDGE = 0.38;

// ---------- warp ----------
// Every vertex in the world goes through this, a third of the work of building a cell, and one after another they fall
// in the same few squares of the noise: so each layer keeps the hashes at the corners of the square it was last in.
// (the same numbers vnoise gives, for two salts at once)
function warpLayer(s1, s2) {
  let X = NaN, Y = NaN, seed = -1, a, b, c, d, e, f, g, h;
  return (x, y, out) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    if (xi !== X || yi !== Y || seed !== getSeed()) {
      X = xi; Y = yi; seed = getSeed();
      a = hash(xi, yi, s1); b = hash(xi + 1, yi, s1); c = hash(xi, yi + 1, s1); d = hash(xi + 1, yi + 1, s1);
      e = hash(xi, yi, s2); f = hash(xi + 1, yi, s2); g = hash(xi, yi + 1, s2); h = hash(xi + 1, yi + 1, s2);
    }
    const xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    out[0] = (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
    out[1] = (e + (f - e) * u + (g - e) * v + (e - f - g + h) * u * v) * 2 - 1;
  };
}
const WA = 19, WF = 1 / 230, WA2 = 5, WF2 = 1 / 85;
const broad = warpLayer(1, 2), fine = warpLayer(3, 4), _b = [0, 0], _f = [0, 0];
export function warp(gx, gz) {
  broad(gx * WF, gz * WF, _b);
  fine(gx * WF2, gz * WF2, _f);
  return [WA * _b[0] + WA2 * _f[0], WA * _b[1] + WA2 * _f[1]];
}
export function toWorld(gx, gz) {
  const w = warp(gx, gz);
  return [gx + w[0], gz + w[1]];
}
export function toGrid(x, z) {
  let gx = x, gz = z;
  for (let k = 0; k < 6; k++) {
    const w = warp(gx, gz);
    gx = x - w[0];
    gz = z - w[1];
  }
  return [gx, gz];
}

// ---------- memo ----------
let memo = new Map();
function memoGet(key, fn) {
  let v = memo.get(key);
  if (v === undefined) {
    if (memo.size > 150000) memo = new Map();
    v = fn();
    memo.set(key, v);
  }
  return v;
}
export function resetLayoutCache() {
  memo = new Map();
  resetIslands();
  resetRegions();
  resetChannels();
}

// ---------- lines / cells / edges ----------
// axis 0 = "V": edge on line x=i*S spanning z in [j*S,(j+1)*S]
// axis 1 = "H": edge on line z=j*S spanning x in [i*S,(i+1)*S]
const isMajorRaw = (axis, k) => hash(k, axis, 501) < 0.11;
export function majorLine(axis, k) {
  return isMajorRaw(axis, k) && !isMajorRaw(axis, k - 1);
}

// Open water comes in big lakes/lagoon basins separated by big continuous
// mazes of city: one smooth, low-frequency noise octave (plus a gentle second
// one for less round shores), then cleanup so there are no tiny islands of
// buildings in a lake and no lone puddles inside the city.
function rawOpen(ci, cj) {
  return memoGet(`r${ci},${cj}`, () => {
    if (Math.abs(ci) <= 2 && Math.abs(cj) <= 2) return false;
    // the regions (regions/): a lagoon of their own, and the towns' land within it
    const reg = regionOpen(ci, cj);
    if (reg !== null) return reg;
    const x = ((ci + 0.5) * S) / 1500, z = ((cj + 0.5) * S) / 1500;
    const n = vnoise(x, z, 77) * 0.8 + vnoise(x * 2.7, z * 2.7, 78) * 0.2;
    // (0.04: nearly half open water, before the regions and the giant islands' lagoons)
    return n > 0.04 || lagoonOpen(ci, cj); // giant islands bring their own lagoon
  });
}

export function cellOpen(ci, cj) {
  return memoGet(`o${ci},${cj}`, () => {
    if (Math.abs(ci) <= 1 && Math.abs(cj) <= 1) return false;
    let n4 = 0, n8 = 0;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        if (!a && !b) continue;
        if (rawOpen(ci + a, cj + b)) { n8++; if (!a || !b) n4++; }
      }
    // land blocks mostly surrounded by water join the lake
    if (!rawOpen(ci, cj)) return n4 >= 3 || n8 >= 6;
    // a region's own land or water close to it is never paved over with city
    if (regionSdf((ci + 0.5) * S, (cj + 0.5) * S) < 60) return true;
    // isolated open cells stay city
    return n8 >= 3;
  });
}

const edgeHash = (axis, i, j) => hash(i, j, axis + 1000);

// Every node gets at least two canals: if the random draw leaves a node with
// fewer, its lowest-hash edges are switched on. No dead ends, and the network
// stays connected.
function nodeForced(i, j) {
  return memoGet(`n${i},${j}`, () => {
    if (regionNoForce(i, j)) return []; // a town that lays out its own canals
    const es = [
      [0, i, j], [0, i, j - 1], [1, i, j], [1, i - 1, j],
    ].map((e) => ({ e, h: edgeHash(e[0], e[1], e[2]), on: edgeBase(e[0], e[1], e[2]) }));
    let deg = es.filter((x) => x.on).length;
    const forced = [];
    es.sort((a, b) => a.h - b.h);
    for (const x of es) {
      if (deg >= 2) break;
      if (!x.on) { forced.push(x.e.join(',')); deg++; }
    }
    return forced;
  });
}
// Canal regardless of neighbours: random draw, major line, or bordering open water.
function edgeBase(axis, i, j) {
  const [ca, cb] = edgeAdjCells(axis, i, j);
  if (cellOpen(ca[0], ca[1]) || cellOpen(cb[0], cb[1])) return true;
  const own = regionEdge(axis, i, j); // a town's own canal plan
  if (own !== undefined) return own || edgeMajor(axis, i, j);
  if (edgeMajor(axis, i, j)) return true;
  return edgeHash(axis, i, j) < P_EDGE;
}

export function edgeAdjCells(axis, i, j) {
  return axis === 0 ? [[i - 1, j], [i, j]] : [[i, j - 1], [i, j]];
}
export function edgeNodes(axis, i, j) {
  return axis === 0 ? [[i, j], [i, j + 1]] : [[i, j], [i + 1, j]];
}

export function edgeOn(axis, i, j) {
  return memoGet(`e${axis},${i},${j}`, () => {
    let on = edgeBase(axis, i, j);
    if (!on) {
      const key = `${axis},${i},${j}`;
      const [na, nb] = edgeNodes(axis, i, j);
      on = nodeForced(na[0], na[1]).includes(key) || nodeForced(nb[0], nb[1]).includes(key);
    }
    return on && !edgeBlockedByIsland(axis, i, j);
  });
}

// Lake edges that run through (or too close to) an island are taken out of the
// boat network, so AI boats, the autopilot and trial routes go around islands.
function edgeBlockedByIsland(axis, i, j) {
  const [ca, cb] = edgeAdjCells(axis, i, j);
  if (!cellOpen(ca[0], ca[1]) || !cellOpen(cb[0], cb[1])) return false; // islands never touch the city
  for (let k = 0; k <= 12; k++) {
    const t = k / 12;
    const gx = axis === 0 ? i * S : (i + t) * S, gz = axis === 0 ? (j + t) * S : j * S;
    if (islandSdf(gx, gz) < 8) return true;
  }
  // inside a region's works (the shipyard's basin, the fish farm's channels, the port's docks)
  return regionBlocksEdge(axis === 0 ? i * S : (i + 0.5) * S, axis === 0 ? (j + 0.5) * S : j * S);
}

export function edgeMajor(axis, i, j) {
  const own = regionMajor(axis, i, j); // a town has its own grand canal, or none
  if (own !== undefined) return own > 0;
  return majorLine(axis, axis === 0 ? i : j);
}

// half width of the canal on an edge (0 if no canal)
export function edgeHW(axis, i, j) {
  if (!edgeOn(axis, i, j)) return 0;
  const line = axis === 0 ? i : j;
  const own = regionMajor(axis, i, j);
  if (own) return own;
  if (edgeMajor(axis, i, j)) return 10.5 + 3.5 * hash(line, axis, 502);
  const [ca, cb] = edgeAdjCells(axis, i, j);
  if (cellOpen(ca[0], ca[1]) || cellOpen(cb[0], cb[1])) return 4;
  return 3.3 + 2.1 * hash(i, j, axis + 2000);
}

// Land slab of a cell, in grid space. null if the cell is open water.
// sides: 0 = -x (left), 1 = +x (right), 2 = -z (bottom), 3 = +z (top)
export function slab(ci, cj) {
  return memoGet(`s${ci},${cj}`, () => {
    if (cellOpen(ci, cj)) return null;
    const sides = [
      sideInfo(0, ci, cj, ci - 1, cj),
      sideInfo(0, ci + 1, cj, ci + 1, cj),
      sideInfo(1, ci, cj, ci, cj - 1),
      sideInfo(1, ci, cj + 1, ci, cj + 1),
    ];
    return {
      ci, cj, sides,
      x0: ci * S + sides[0].hw,
      x1: (ci + 1) * S - sides[1].hw,
      z0: cj * S + sides[2].hw,
      z1: (cj + 1) * S - sides[3].hw,
    };
  });
}
function sideInfo(axis, i, j, nci, ncj) {
  const hw = edgeHW(axis, i, j);
  return {
    axis, i, j, hw,
    canal: hw > 0,
    major: hw > 0 && edgeMajor(axis, i, j),
    openBeyond: cellOpen(nci, ncj),
  };
}

// ---------- distance field ----------
function boxSdf(px, pz, s) {
  const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
  const hx = (s.x1 - s.x0) / 2, hz = (s.z1 - s.z0) / 2;
  const dx = Math.abs(px - cx) - hx, dz = Math.abs(pz - cz) - hz;
  const ox = Math.max(dx, 0), oz = Math.max(dz, 0);
  return Math.hypot(ox, oz) + Math.min(Math.max(dx, dz), 0);
}

/** distance to the city's blocks alone (no islands or regions); at most 60 */
export function slabSdfGrid(gx, gz) {
  const ci = Math.floor(gx / S), cj = Math.floor(gz / S);
  let d = 60;
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++) {
      const s = slab(ci + a, cj + b);
      if (s) d = Math.min(d, boxSdf(gx, gz, s));
    }
  return d;
}

// Distance from a grid-space point to the nearest land (negative = on land).
export function sdfGrid(gx, gz) {
  let d = slabSdfGrid(gx, gz);
  if (d > 20) d = Math.min(d, islandSdf(gx, gz)); // islands sit >= 24 m from the city
  return d;
}
export function sdfWorld(x, z) {
  const g = toGrid(x, z);
  return sdfGrid(g[0], g[1]);
}
export function sdfNormal(x, z, e = 0.25) {
  const dx = sdfWorld(x + e, z) - sdfWorld(x - e, z);
  const dz = sdfWorld(x, z + e) - sdfWorld(x, z - e);
  const l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
}

// ---------- graph ----------
export function nodeNeighbors(i, j) {
  const out = [];
  if (edgeOn(0, i, j)) out.push([i, j + 1]);
  if (edgeOn(0, i, j - 1)) out.push([i, j - 1]);
  if (edgeOn(1, i, j)) out.push([i + 1, j]);
  if (edgeOn(1, i - 1, j)) out.push([i - 1, j]);
  return out;
}
export function edgeBetween(a, b) {
  if (a[0] === b[0]) return [0, a[0], Math.min(a[1], b[1])];
  return [1, Math.min(a[0], b[0]), a[1]];
}

function segDist(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz)));
  return [Math.hypot(px - ax - vx * t, pz - az - vz * t), t];
}

// Nearest canal edge to a grid point: { a:[i,j], b:[i,j], t, dist }
export function nearestEdge(gx, gz) {
  const ci = Math.floor(gx / S), cj = Math.floor(gz / S);
  let best = null;
  for (let a = -1; a <= 2; a++)
    for (let b = -1; b <= 2; b++) {
      const i = ci + a, j = cj + b;
      for (const [axis, ei, ej] of [[0, i, j], [1, i, j]]) {
        if (!edgeOn(axis, ei, ej)) continue;
        const [na, nb] = edgeNodes(axis, ei, ej);
        const [d, t] = segDist(gx, gz, na[0] * S, na[1] * S, nb[0] * S, nb[1] * S);
        if (!best || d < best.dist) best = { a: na, b: nb, t, dist: d };
      }
    }
  return best;
}

// A good spawn: middle of a narrow canal near the origin.
export function findStart() {
  return { ...memoGet('start', () => {
    // in the thick of a proper city, not a little island town with water all round: the nearest canal to
    // 0, 0 whose neighbourhood (9 x 9 cells, ~650 m across) is mostly built
    const built = (ci, cj) => { let n = 0; for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) if (!cellOpen(ci + a, cj + b)) n++; return n / 81; };
    for (const need of [0.72, 0.55, 0])
      for (let r = 0; r < (need ? 40 : 8); r++) {
        const s = startOnRing(r, (ca, cb) => !need || Math.min(built(...ca), built(...cb)) >= need);
        if (s) return s;
      }
    return { x: 0, z: 0, heading: 0, a: [0, 0], b: [0, 1] };
  }) };
}

function startOnRing(r, ok) {
  {
    for (let i = -r; i <= r; i++)
      for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; // (this ring only)
        for (const axis of [0, 1]) {
          if (!edgeOn(axis, i, j) || edgeMajor(axis, i, j)) continue;
          const [ca, cb] = edgeAdjCells(axis, i, j);
          if (cellOpen(...ca) || cellOpen(...cb) || !ok(ca, cb)) continue;
          const [na, nb] = edgeNodes(axis, i, j);
          const gx = ((na[0] + nb[0]) / 2) * S, gz = ((na[1] + nb[1]) / 2) * S;
          const [wx, wz] = toWorld(gx, gz);
          const [ax, az] = toWorld(na[0] * S, na[1] * S);
          const [bx, bz] = toWorld(nb[0] * S, nb[1] * S);
          return { x: wx, z: wz, heading: Math.atan2(bx - ax, bz - az), a: na, b: nb };
        }
      }
  }
  return null;
}

// a cell that could take a lighthouse: rare, and only well out in a basin (all four neighbours open)
function lighthouseSpot(ci, cj) {
  return memoGet(`lhs${ci},${cj}`, () => hash(ci, cj, 7100) < 0.01
    && cellOpen(ci, cj) && cellOpen(ci - 1, cj) && cellOpen(ci + 1, cj) && cellOpen(ci, cj - 1) && cellOpen(ci, cj + 1)
    && giantShoreDist((ci + 0.5) * S, (cj + 0.5) * S) > 70 && !inRegionLagoon((ci + 0.5) * S, (cj + 0.5) * S, 150));
}
const LIGHTHOUSE_GAP = 9; // cells (~650 m): no two lighthouses are ever closer than this

/** a lighthouse stands in this cell: of the possible spots within LIGHTHOUSE_GAP, only the one that hashes lowest */
export function lighthouseCell(ci, cj) {
  return memoGet(`lh${ci},${cj}`, () => {
    if (!lighthouseSpot(ci, cj)) return false;
    const mine = hash(ci, cj, 7100);
    for (let a = -LIGHTHOUSE_GAP; a <= LIGHTHOUSE_GAP; a++)
      for (let b = -LIGHTHOUSE_GAP; b <= LIGHTHOUSE_GAP; b++) {
        if ((!a && !b) || a * a + b * b > LIGHTHOUSE_GAP * LIGHTHOUSE_GAP) continue;
        const h = hash(ci + a, cj + b, 7100);
        if (h < mine && lighthouseSpot(ci + a, cj + b)) return false;
      }
    return true;
  });
}
