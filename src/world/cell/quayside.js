// What a quay (fondamenta) is for: people walking, lamps, trees, cafés, steps to the water, and boats tied up along it
// at gondola stations, parking berths, loading docks and vaporetto stops. Then the washing strung over narrow canals.
import { hash, rngFrom } from '../../core/rng.js';
import { SLAB_TOP, slab } from '../layout.js';
import { MeshBuilder } from '../meshbuilder.js';
import * as CD from '../cityDetail.js';
import { bridgeOnEdge, fondamenta } from './plan.js';
import { tree } from './greenery.js';
import { onGarden } from './frontage.js';
import { lamp, laterPole, laundry } from './props.js';
import { loadingDock, parkingSpot } from './docks.js';
import { STONE, PLANTER, POLE_STRIPES } from './palette.js';

/** the quay along side s of a block (B: see cell.js), if it has one */
export function buildQuayside(B, s) {
  const { sides, f, x0, x1, z0, z1, cSide } = B, side = sides[s], dF = f[s];
  if (!side.canal || dF < 2) return;
  const len = (s < 2 ? z1 - z0 : x1 - x0) - 2, ua = (s < 2 ? z0 : x0) + 1, ub = ua + len;
  const brg = bridgeOnEdge(side.axis, side.i, side.j);
  const Q = {
    s, side, dF, len, ua, ub,
    // is the stretch from u, l long, clear of the bridge's foot by `gap` m?
    clearOf: (u, l, gap = 4) => !brg || u > brg.along + brg.bw / 2 + gap || u + l < brg.along - brg.bw / 2 - gap,
    inCampo: (u, l) => s === cSide && u + l > (ua + ub) / 2 - 14 && u < (ua + ub) / 2 + 14,
  };
  walkersAndLamps(B, Q);
  const gondolas = gondolaStation(B, Q);
  const cafeHere = dF >= 2.4 && len > 18 && hash(B.ci * 11 + s, B.cj, 5400) < 0.35;
  if (dF >= 2.4 && !cafeHere && !gondolas) quayTrees(B, Q);
  if (cafeHere) cafe(B, Q);
  waterSteps(B, Q);
  // one kind of berth to a quay; the loose boats fill the quays with none
  const parking = parkingBerth(B, Q);
  if (!gondolas && !parking && !dock(B, Q)) mooredBoats(B, Q);
  if (B.look && B.quality > 0 && !cafeHere) B.look.quay(B, Q, rngFrom(B.ci * 4 + s, B.cj, 9982));
}

function walkersAndLamps({ out, rng, P, NRM, gardens }, { s, dF, len, ua, ub }) {
  out.walkPaths.push({ type: 'line', a: P(s, ua, dF * 0.5), b: P(s, ub, dF * 0.5), y: SLAB_TOP });
  for (let k = 0; k < 3; k++) {
    if (rng() < 0.45) {
      const p = P(s, ua + rng() * len, dF * (0.25 + rng() * 0.5));
      out.pigeonSpots.push({ g: p, y: SLAB_TOP });
    }
  }
  // lamps on the facade, every ~16m
  for (let u = ua + 5; u < ub - 3; u += 14 + rng() * 6) {
    const p = P(s, u, dF - 0.05);
    const y = onGarden(gardens[s], u) ? 1.7 : 3.6;
    lamp(out.plain, out.glow, p, NRM[s], y);
    out.lamps.push({ g: [p[0] + NRM[s][0] * 0.5, p[1] + NRM[s][1] * 0.5], n: NRM[s], y: y + 0.2, ground: dF });
  }
}

/** a gondola station on the grand waterfronts */
function gondolaStation({ out, rng, P, ci, cj }, { s, side, len, ua, clearOf, inCampo }) {
  if (!(side.major || side.openBeyond) || len <= 26 || hash(ci * 13 + s, cj, 5500) >= 0.3) return false;
  const u = ua + 3 + (len - 20) * hash(ci, cj * 13 + s, 5501);
  if (!clearOf(u, 15) || inCampo(u, 15)) return false;
  const pal = POLE_STRIPES[Math.floor(rng() * POLE_STRIPES.length)]; // drawn either way, so the rest of the block stays put
  // 65% of would-be stations are left out: rows of gondolas moored across the quay were too common
  if (hash(ci * 13 + s, cj, 5502) < 0.65) return false;
  CD.gondolaStation(out, P, s, u, pal, (b, x, z, r, y0, y1, pl) => laterPole(out, x, z, r, y0, y1, pl, null));
  return true;
}

/** trees in stone planters along the canal's edge, where the quay is wide and has no café or gondolas */
function quayTrees({ out, grng, P }, { s, ua, ub, clearOf, inCampo }) {
  if (grng() >= 0.7) return;
  const gap = 9 + grng() * 5;
  for (let u = ua + 3 + grng() * 4; u < ub - 3; u += gap) {
    if (!clearOf(u - 1.5, 3) || inCampo(u - 1.5, 3) || grng() < 0.2) continue;
    const p = P(s, u, 0.95);
    out.plain.box(p[0] - 0.55, SLAB_TOP, p[1] - 0.55, p[0] + 0.55, SLAB_TOP + 0.45, p[1] + 0.55, PLANTER);
    tree(out.plain, grng, p[0], p[1], SLAB_TOP + 0.45, 0.75 + grng() * 0.25);
  }
}

/** a café terrace under a striped awning */
function cafe({ out, rng, P, NRM }, { s, dF, len, ua, clearOf, inCampo }) {
  const L = 8 + rng() * 7;
  const u = ua + 2 + (len - L - 4) * rng();
  if (!clearOf(u, L) || inCampo(u, L)) return;
  CD.cafe(out.plain, rng, P, s, u, u + L, dF, NRM[s]);
  out.cafes.push({ g: P(s, u + L / 2, dF * 0.6) });
}

/** stone steps down into the water */
function waterSteps({ out, rng, P }, { s, len, ua, clearOf }) {
  if (rng() >= 0.3) return;
  const u = ua + 3 + rng() * (len - 6);
  if (!clearOf(u, 3)) return;
  for (let k = 0; k < 4; k++) {
    const a = P(s, u, -0.3 * (k + 1)), b = P(s, u + 2.4, -0.3 * k);
    out.plain.box(Math.min(a[0], b[0]), -0.6, Math.min(a[1], b[1]), Math.max(a[0], b[0]), SLAB_TOP - 0.2 - k * 0.25, Math.max(a[1], b[1]), STONE);
  }
  out.obstacles.push({ g: P(s, u + 1.2, -0.7), r: 1.2, a: 'stone' });
}

/** a marked berth against the quay for the player to park in: one every few blocks */
function parkingBerth({ out, P, NRM, ci, cj }, { s, side, len, ua, ub, clearOf }) {
  if (side.hw < 5 || hash(ci * 7 + s, cj, 8800) >= 0.07 || len <= 16) return false;
  const SL = 8, SW = 3, lo = ua + 2, hi = ub - SL - 2;
  const u = lo + (hi - lo) * hash(ci, cj * 5 + s, 8801);
  if (!clearOf(u, SL)) return false;
  parkingSpot(out, P, s, u, SL, SW, NRM[s]);
  return true;
}

/** a loading dock: a pontoon with a cargo boat, or a vaporetto stop. Cargo docks are the rarer (a third of the quays
 *  that could have one keep it), so a delivery is something to look out for; the stops stay as common */
function dock({ out, rng, P, ci, cj }, { s, side, dF, len, ua, clearOf }) {
  const vap = side.hw >= 10 && len > 36 && hash(ci, cj * 3 + s, 8901) < 0.3;
  if (side.hw < 6 || len <= 26 || hash(ci * 3 + s, cj, 8900) >= 0.28 || !(vap || hash(ci, cj * 7 + s, 8903) < 0.33)) return false;
  const PL = vap ? 16 : 11;
  const u = ua + 3 + (len - PL - 6) * hash(ci, cj, 8902 + s);
  if (!clearOf(u, PL, 5)) return false;
  loadingDock(out, rng, P, s, u, PL, dF, vap);
  return true;
}

function mooredBoats({ out, rng, P, town }, { s, side, ua, ub }) {
  if (side.openBeyond && rng() >= 0.5) return;
  const gapM = town && town.mooredStep ? town.mooredStep : 0;
  for (let u = ua + 4; u < ub - 8 - gapM * 0.5; u += gapM ? gapM + rng() * 4 : 9 + rng() * 14) {
    if (rng() < (gapM ? 0.45 : 0.55)) {
      const p = P(s, u + (gapM ? 6 : 4), gapM ? -1.9 : -1.1);
      const q = P(s, u + (gapM ? 7 : 5), gapM ? -1.9 : -1.1);
      out.moored.push({ g: p, dir: [q[0] - p[0], q[1] - p[1]], type: town && town.moored ? town.moored(rng, side.major) : rng() < 0.6 ? 'gondola' : 'skiff' });
    }
  }
}

/** laundry lines across the narrow canals on the block's left and bottom edges (each canal hung once, by one block) */
export function hangLaundry({ out, rng, town, gardenBy, sides, f, ci, cj, x0, x1, z0, z1 }) {
  for (const s of [0, 2]) {
    const side = sides[s];
    if (!side.canal || side.major || side.openBeyond) continue;
    const nci = s === 0 ? ci - 1 : ci, ncj = s === 0 ? cj : cj - 1;
    if (f[s] !== 0 || fondamenta(nci, ncj, s === 0 ? 1 : 3) !== 0) continue;
    const nsl = slab(nci, ncj);
    if (!nsl) continue;
    const lo = s === 0 ? Math.max(z0, nsl.z0) + 3 : Math.max(x0, nsl.x0) + 3;
    const hi = s === 0 ? Math.min(z1, nsl.z1) - 3 : Math.min(x1, nsl.x1) - 3;
    const br = bridgeOnEdge(side.axis, side.i, side.j);
    const count = rng() < (town && town.laundry ? town.laundry : 0.55) ? 1 + Math.floor(rng() * 2) : 0;
    for (let k = 0; k < count; k++) {
      const along = lo + rng() * (hi - lo);
      if (br && Math.abs(along - br.along) < 6) continue;
      const y = 6.5 + rng() * 3;
      const a = s === 0 ? [x0, along] : [along, z0];
      const b = s === 0 ? [nsl.x1, along] : [along, nsl.z1];
      // (no line to a garden's wall: hung on nothing, so what's drawn from rng after it stays put)
      const to = gardenBy[s] ? new MeshBuilder() : null;
      laundry(to || out.plain, rng, a, b, y, to || out.cloth);
    }
  }
}
