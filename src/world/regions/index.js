// Regions: fourteen kinds of place that break up the endless canals and lagoon,
// each a pure function of the seed, placed on a coarse grid (one candidate per
// RG x RG block, most blocks get one) and kept well clear of the start and the
// giant islands, and of each other.
//
// Two families:
//  - towns ('town'): an island of the city itself, ringed by its own lagoon,
//    with its own canal plan and look: the fishing town, the painted village,
//    the glassworks town. The city grid builds them (cell.js asks style()).
//  - lagoon places ('lagoon'): a lagoon of their own with land of their own
//    in it: salt marsh, barrier beach, walled shipyard, abandoned islands,
//    fish farms, mainland port, river with locks, the grand bridge, the sea
//    fortress with its airfield and moored carrier, the ore dock; and the
//    deep trench, which has no land at all, only its own floor far down
//    (bed: world/below/seabed.js takes the deepest). Their land joins the
//    layout's distance field (islandLayout.islandSdf), so collisions, the
//    camera, AI routes and the minimap all agree, and each builds its own
//    geometry cell by cell.
//
// Every region sits in open water that fades into the surrounding city the
// way any lake does (layout.cellOpen smooths the edges), so they merge into
// the rest of the world without seams.
import { hash, vnoise } from '../../core/rng.js';
import { hugeNear } from '../islandLayout.js';
import { CELL, wobble } from './kit.js';
import fishingTown from './fishingTown.js';
import paintedVillage from './paintedVillage.js';
import glassworks from './glassworks.js';
import marsh from './marsh.js';
import lido from './lido.js';
import arsenale from './arsenale.js';
import ruins from './ruins.js';
import fishFarms from './fishFarms.js';
import port from './port.js';
import riverLocks from './riverLocks.js';
import grandBridge from './grandBridge.js';
import deepTrench from './deepTrench.js';
import seaFortress from './seaFortress.js';
import oreDock from './oreDock.js';

export const RG = 2700; // region grid (m): close enough that one is never far away
export const KINDS = { fishingTown, paintedVillage, glassworks, marsh, lido, arsenale, ruins, fishFarms, port, riverLocks, grandBridge, deepTrench, seaFortress, oreDock };
const ORDER = Object.keys(KINDS);

const memo = new Map();
const cached = (key, fn) => {
  let v = memo.get(key);
  if (v === undefined) {
    if (memo.size > 20000) memo.clear();
    v = fn();
    memo.set(key, v);
  }
  return v;
};
export function resetRegions() { memo.clear(); }

function pickName(K, I, J) {
  const a = K.names[Math.floor(hash(I, J, 9890) * K.names.length)];
  return a;
}

// Some kinds sit well together: now and then a block holds a pair, side by
// side in shared water (a marsh beside the fish farms, the port beside the
// shipyard, a village by the ruins), instead of each alone in the city.
const PAIRS = {
  // (a town's partner is never another town: towns stand apart, with water between them. 'town' is any of
  // the three, each as likely, so no town turns up more often than the others)
  fishingTown: ['fishFarms', 'marsh', 'ruins'],
  paintedVillage: ['marsh', 'ruins', 'fishFarms'],
  glassworks: ['ruins', 'arsenale', 'fishFarms'],
  marsh: ['fishFarms', 'town', 'ruins'],
  fishFarms: ['marsh', 'town'],
  ruins: ['marsh', 'town'],
  lido: ['ruins', 'town'],
  arsenale: ['port', 'town', 'seaFortress'],
  port: ['arsenale', 'riverLocks', 'seaFortress', 'oreDock'],
  riverLocks: ['port', 'marsh', 'oreDock'],
  grandBridge: ['marsh', 'ruins', 'fishFarms'],
  deepTrench: ['ruins', 'lido', 'town'],
  seaFortress: ['port', 'arsenale', 'town'],
  oreDock: ['port', 'riverLocks', 'town'],
};
const TOWNS = ['fishingTown', 'paintedVillage', 'glassworks'], TOWN_W = [0.37, 0.25];
const P_PAIR = 0.5;
// the land a region covers, as a radius (its lagoon goes a little past this)
const core = (kind, size) => size.town || size.ext - 300;

function makeRegion(kind, id, I, J, cx, cz, salt) {
  const K = KINDS[kind];
  const h = (k) => hash(I, J, salt + k);
  const { ext, town = 0 } = K.size(h);
  if (Math.hypot(cx, cz) < ext + 1300) return null; // the start stays in the city
  for (const g of hugeNear(cx, cz)) if (Math.hypot(g.cx - cx, g.cz - cz) < g.R * 1.25 + 230 + ext + 300) return null;
  const reg = { id, I, J, kind, K, type: K.type, cx, cz, ext, town, h, yaw: h(2) * Math.PI * 2, name: pickName(K, I, J) };
  K.make(reg);
  return reg;
}

// What kinds block (I, J) holds, decided before anything is built, so that no kind turns up twice in a block
// and the eight around it. Two passes, each settled by rank (hash 9806): a block steers clear of the neighbours
// that rank above it, and they of theirs; the ranks only climb, so the chain always ends.
//  1. its main kind: one no higher neighbour has as its main kind (fourteen kinds, eight neighbours: always one);
//  2. its partner, if it has one: no neighbour's main kind, and no higher neighbour's partner. If its pick is
//     taken, it stands alone.
const rankOf = (I, J) => hash(I, J, 9806);
const around = (I, J, fn) => {
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) if (di || dj) fn(I + di, J + dj);
};
function mainKind(I, J) {
  return cached(`K${I},${J}`, () => {
    if (hash(I, J, 9800) > 0.95) return null;
    const rank = rankOf(I, J), taken = new Set();
    around(I, J, (i, j) => { if (rankOf(i, j) > rank) taken.add(mainKind(i, j)); });
    // (the kinds in this block's own seeded order: each as likely as any other to come first)
    const order = ORDER.map((k, i) => [hash(I, J, 9820 + i), k]).sort((a, b) => a[0] - b[0]).map((e) => e[1]);
    return order.find((k) => !taken.has(k));
  });
}
function partner(I, J) {
  return cached(`Q${I},${J}`, () => {
    const kind = mainKind(I, J);
    if (!kind || hash(I, J, 9802) >= P_PAIR) return null;
    const list = PAIRS[kind];
    let kind2 = list[Math.floor(hash(I, J, 9803) * list.length) % list.length];
    if (kind2 === 'town') {
      // (weighted: the bigger towns fail to fit a little more often, so they're picked a little more)
      const t = hash(I, J, 9805);
      kind2 = t < TOWN_W[0] ? TOWNS[0] : t < TOWN_W[0] + TOWN_W[1] ? TOWNS[1] : TOWNS[2];
    }
    const rank = rankOf(I, J);
    let free = true;
    around(I, J, (i, j) => { if (mainKind(i, j) === kind2 || (rankOf(i, j) > rank && partner(i, j) === kind2)) free = false; });
    return free ? kind2 : null;
  });
}

/** the regions of coarse block (I, J): none, one, or a pair */
export function regionAt(I, J) {
  return cached(`R${I},${J}`, () => {
    const kind = mainKind(I, J);
    if (!kind) return [];
    const kind2 = partner(I, J);
    const h = (k) => hash(I, J, 9810 + k);
    const size = KINDS[kind].size(h);
    // a partner? (seeded apart from the first: its own I, J for its hashes)
    const I2 = I * 2 + 100001, J2 = J * 2 + 100003;
    if (kind2) {
      const size2 = KINDS[kind2].size((k) => hash(I2, J2, 9850 + k));
      // shared water between them, with room for a town's ragged edge (it reaches out ~12% past its radius)
      const sep = core(kind, size) * (size.town ? 1.15 : 1) + core(kind2, size2) * (size2.town ? 1.15 : 1) + 260;
      const room = RG / 2 - 120 - sep / 2 - Math.max(size.ext, size2.ext);
      if (room >= 0) {
        const a = hash(I, J, 9804) * Math.PI * 2, ux = Math.cos(a), uz = Math.sin(a);
        const mx = (I + 0.5) * RG + (h(0) - 0.5) * 2 * room, mz = (J + 0.5) * RG + (h(1) - 0.5) * 2 * room;
        const A = makeRegion(kind, `G${I},${J}`, I, J, mx - (ux * sep) / 2, mz - (uz * sep) / 2, 9810);
        const B = makeRegion(kind2, `G${I},${J}b`, I2, J2, mx + (ux * sep) / 2, mz + (uz * sep) / 2, 9850);
        if (A && B) return [A, B];
      }
    }
    const jit = Math.max(0, RG / 2 - size.ext - 150);
    const cx = (I + 0.5) * RG + (h(0) - 0.5) * 2 * jit, cz = (J + 0.5) * RG + (h(1) - 0.5) * 2 * jit;
    const A = makeRegion(kind, `G${I},${J}`, I, J, cx, cz, 9810);
    return A ? [A] : [];
  });
}

/** regions whose lagoon reaches within `margin` of grid point (gx, gz) */
export function regionsNear(gx, gz, margin = 0) {
  const I = Math.floor(gx / RG), J = Math.floor(gz / RG);
  const list = cached(`N${I},${J}`, () => {
    const out = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) out.push(...regionAt(I + a, J + b));
    return out;
  });
  if (!list.length) return list;
  return list.filter((r) => Math.abs(gx - r.cx) < r.ext * 1.15 + margin && Math.abs(gz - r.cz) < r.ext * 1.15 + margin);
}

/** how far out a region's lagoon reaches in the direction of (gx, gz) */
export function extAt(r, gx, gz) {
  return r.ext * wobble(Math.atan2(gz - r.cz, gx - r.cx), 0.1, 9820 + (r.I & 7));
}

// A region's own water hugs what it holds: this far (m) out from its land, a
// little more here and less there, and the city (or whatever else is about)
// takes over beyond. A long barrier beach gets a channel along each side,
// not a great round lake.
const WATER = 400; // (wide enough that a region feels like a place of its own, not a clearing in the city)
const townR = (r, gx, gz) => r.town * wobble(Math.atan2(gz - r.cz, gx - r.cx), 0.12, 9830 + (r.J & 7));
function hugs(r, gx, gz) {
  const d = Math.hypot(gx - r.cx, gz - r.cz);
  if (d > extAt(r, gx, gz)) return false;
  const m = (r.K.water ?? WATER) * (0.8 + 0.4 * (vnoise(gx / 320, gz / 320, 9840 + (r.I & 7)) + 1) / 2);
  if (r.type === 'town') return d < townR(r, gx, gz) + m;
  return (r.K.reach || r.K.sdf)(r, gx, gz) < m; // (reach: a kind with no land of its own measures from something else)
}

/** the region whose water holds (gx, gz), or null */
export function regionAtPoint(gx, gz) {
  for (const r of regionsNear(gx, gz)) if (hugs(r, gx, gz)) return r;
  return null;
}

/** layout.rawOpen: true (a region's water), false (a town's land), or null (no region here) */
export function regionOpen(ci, cj) {
  const gx = (ci + 0.5) * CELL, gz = (cj + 0.5) * CELL;
  const near = regionsNear(gx, gz);
  for (const r of near) if (r.type === 'town' && Math.hypot(gx - r.cx, gz - r.cz) < townR(r, gx, gz)) return false;
  for (const r of near) if (hugs(r, gx, gz)) return true;
  return null;
}

/** the town region holding grid point (gx, gz) (its land and canals), or null */
export function townAt(gx, gz) {
  for (const r of regionsNear(gx, gz)) if (r.type === 'town' && Math.hypot(gx - r.cx, gz - r.cz) < r.town * 1.2) return r;
  return null;
}
const edgeMid = (axis, i, j) => (axis === 0 ? [i * CELL, (j + 0.5) * CELL] : [(i + 0.5) * CELL, j * CELL]);

/** a town's say on whether an edge holds a canal (undefined: the usual rules) */
export function regionEdge(axis, i, j) {
  const [gx, gz] = edgeMid(axis, i, j);
  const r = townAt(gx, gz);
  return r && r.K.edge ? r.K.edge(r, axis, i, j) : undefined;
}
/** inside a town that lays out every canal itself: no extra canals forced at its nodes */
export function regionNoForce(i, j) {
  const r = townAt(i * CELL, j * CELL);
  return !!(r && r.K.edge);
}
/** a town's grand canal: its half width (m), 0 = not major, undefined = the usual rules */
export function regionMajor(axis, i, j) {
  const [gx, gz] = edgeMid(axis, i, j);
  const r = townAt(gx, gz);
  if (!r) return undefined;
  return r.K.major ? r.K.major(r, axis, i, j) : 0;
}
/** how a town's blocks look: { reg, ... } or null */
export function regionStyle(ci, cj) {
  const r = townAt((ci + 0.5) * CELL, (cj + 0.5) * CELL);
  return r ? r.K.style(r, ci, cj) : null;
}

/** signed distance to any region's own land (large when none) */
export function regionSdf(gx, gz) {
  let d = 1e3;
  for (const r of regionsNear(gx, gz)) {
    if (r.type !== 'lagoon') continue;
    if (Math.abs(gx - r.cx) > r.ext || Math.abs(gz - r.cz) > r.ext) continue;
    d = Math.min(d, r.K.sdf(r, gx, gz));
  }
  return d;
}
/** the deepest floor any region puts under grid point (gx, gz) (m, datum 0), or 0 where none does */
export function regionBed(gx, gz) {
  let y = 0;
  for (const r of regionsNear(gx, gz)) if (r.K.bed) y = Math.min(y, r.K.bed(r, gx, gz));
  return y;
}
/** the deep water near grid point (gx, gz), for the surface's colour: [{ g, R, rim }] (grid) */
export function deepWaterNear(gx, gz) {
  const out = [];
  for (const r of regionsNear(gx, gz, 2000)) if (r.K.deep) out.push({ ...r.K.deep(r), rim: r.R });
  return out;
}
/** lagoon graph edges a region wants left out of the boat network (inside its works) */
export function regionBlocksEdge(gx, gz) {
  for (const r of regionsNear(gx, gz)) if (r.K.blocksEdge && r.K.blocksEdge(r, gx, gz)) return true;
  return false;
}
/** no lighthouses, islets or scattered posts inside a region's lagoon */
export function inRegionLagoon(gx, gz, margin = 0) {
  return regionsNear(gx, gz, margin).some((r) => Math.hypot(gx - r.cx, gz - r.cz) < extAt(r, gx, gz) + margin);
}

/** build every region's share of an open (lagoon) cell */
export function buildRegions(out, ci, cj, quality, building) {
  const gx = (ci + 0.5) * CELL, gz = (cj + 0.5) * CELL;
  for (const r of regionsNear(gx, gz, CELL)) {
    if (Math.hypot(gx - r.cx, gz - r.cz) > r.ext + CELL * 1.5) continue;
    r.K.build(out, r, ci, cj, quality, building);
  }
}

/** teleport: a spot by the nearest region of this kind: { x: gx, z: gz, look: [gx, gz], reg } in grid space */
export function regionSpots(kind, gx, gz, maxR = 7) {
  const I0 = Math.floor(gx / RG), J0 = Math.floor(gz / RG);
  const found = [];
  for (let a = -maxR; a <= maxR; a++)
    for (let b = -maxR; b <= maxR; b++) {
      for (const r of regionAt(I0 + a, J0 + b)) if (r.kind === kind) found.push({ reg: r, d: Math.hypot(r.cx - gx, r.cz - gz) });
    }
  return found.sort((p, q) => p.d - q.d).map((f) => f.reg);
}

/** for the minimap: does this grid point lie on a region's land? 0 water, 1 land, 2 works (quays, dikes, walls) */
export function regionLand(gx, gz) {
  for (const r of regionsNear(gx, gz)) {
    if (r.type !== 'lagoon') continue;
    if (Math.abs(gx - r.cx) > r.ext || Math.abs(gz - r.cz) > r.ext) continue;
    if (r.K.sdf(r, gx, gz) < 0) return r.K.mapKind ? r.K.mapKind(r, gx, gz) : 1;
  }
  return 0;
}

export const regionKinds = () => ORDER.map((k) => ({ kind: k, label: KINDS[k].label, group: KINDS[k].group }));
export { vnoise };
