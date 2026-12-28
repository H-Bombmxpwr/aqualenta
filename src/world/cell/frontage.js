// The houses along one side of a block: the side cut into plots between its bridges, and what stands on each.
import { hash, rngFrom } from '../../core/rng.js';
import { SLAB_TOP } from '../layout.js';
import { col, nook } from '../meshbuilder.js';
import * as CD from '../cityDetail.js';
import { bridgeOnEdge, squeroSide } from './plan.js';
import { building } from './building.js';
import { lamp, laterPole } from './props.js';
import { walledGarden } from './greenery.js';
import { WALL_COLORS, GOTHIC_COLORS, RENAISSANCE_COLORS, POLE_STRIPES, PAVE } from './palette.js';

/** side s of a block (B: see cell.js): its houses, or a piazza's arcades, and the lamps on them where there's no quay */
export function buildFrontage(B, s) {
  const { f, x0, x1, z0, z1, D } = B;
  const u0 = s < 2 ? z0 + f[2] : x0 + f[0] + D, u1 = s < 2 ? z1 - f[3] : x1 - f[1] - D;
  if (u1 - u0 < 3) return false;
  // the grand piazza has no ordinary frontage: its long sides are arcaded
  // ranges facing in, and its short ends open onto the water
  if (B.piazza) {
    if ((B.pAlong === 0) === (s >= 2)) piazzaRange(B, s);
    return false;
  }
  const runs = runsBetweenBridges(B, s, u0, u1), squero = squeroSide(B.ci, B.cj, s);
  for (const [ra, rb] of runs) terrace(B, s, ra, rb, squero);
  if (f[s] > 0 && B.quality > 0) {
    // (on sides 2 and 3 the first houses stand end on, round the corner: the shading runs on along those too)
    const c0 = s < 2 ? u0 : x0 + f[0], c1 = s < 2 ? u1 : x1 - f[1];
    for (const [ra, rb] of runs) footShade(B, s, ra === u0 ? c0 : ra, rb === u1 ? c1 : rb);
  }
  if (!squero) wallLamps(B, s, runs);
  return true;
}

/** the side's length with gaps left where bridges land (and for a campo's opening) */
function runsBetweenBridges({ sides, cSide, x0, x1, z0, z1 }, s, u0, u1) {
  const side = sides[s], gaps = [];
  if (s === cSide) {
    const mid = s < 2 ? (z0 + z1) / 2 : (x0 + x1) / 2;
    gaps.push([mid - 12, mid + 12]);
  }
  const b = side.canal && bridgeOnEdge(side.axis, side.i, side.j);
  if (b) gaps.push([b.along - 2.6, b.along + 2.6]);
  let runs = [[u0, u1]];
  for (const [g0, g1] of gaps) {
    const nr = [];
    for (const [a, c] of runs) {
      if (g1 <= a || g0 >= c) { nr.push([a, c]); continue; }
      if (g0 - a > 3) nr.push([a, g0]);
      if (c - g1 > 3) nr.push([g1, c]);
    }
    runs = nr;
  }
  return runs;
}

function piazzaRange({ out, rng, f, P, NRM, D, x0, x1, z0, z1, quality }, s) {
  const lo = s < 2 ? z0 + f[2] + 2 : x0 + f[0] + 2, hi = s < 2 ? z1 - f[3] - 2 : x1 - f[1] - 2;
  const n = Math.max(1, Math.round((hi - lo) / 13)), dF = f[s];
  const nIn = [-NRM[s][0], -NRM[s][1]];
  for (let k = 0; k < n; k++) {
    const ua = lo + ((hi - lo) * k) / n, ub = lo + ((hi - lo) * (k + 1)) / n;
    building(out, rng, [P(s, ub, dF + D), P(s, ua, dF + D), P(s, ua, dF), P(s, ub, dF)], nIn, {
      base: SLAB_TOP, frontDetails: true, quality, floors: 3, style: 1, roof: 'balustrade',
      color: col('#ece3d2'), arcade: true, deepCornice: true, pilasters: false,
      against: [0, k > 0 ? 3 : 0, 0, k < n - 1 ? 3 : 0],
    });
  }
}

/** a row of houses from ra to rb, side by side */
function terrace({ out, rng, town, look, gardens, sides, f, P, NRM, D, ci, cj, quality }, s, ra, rb, squero) {
  const side = sides[s], dF = f[s], onWater = side.canal && dF === 0;
  // a house waits until the next one's height is known: where the two touch, no wall is built between them
  let waiting = null, before = 0; // (before: the floors of the house last along, 0 if it's not one)
  const house = (next) => {
    const floors = next?.opts.floors || 0;
    if (waiting) building(out, rng, waiting.corners, NRM[s], { ...waiting.opts, against: [0, floors, 0, waiting.before] });
    waiting = next && { ...next, before };
    before = floors;
  };
  let u = ra;
  while (u < rb - 0.01) {
    let w = 5.5 + rng() * 7;
    if (rb - (u + w) < 4.5) w = rb - u;
    // water-front facades sit 6 cm proud of the quay wall to avoid z-fighting
    const dFace = onWater ? -0.06 : dF;
    const corners = [P(s, u, dFace), P(s, u + w, dFace), P(s, u + w, dF + D), P(s, u, dF + D)];
    let opts = town ? townFrontage(rng, side, town) : frontageType(rng, side, w);
    // the district's own way with an ordinary house (from a stream of its own, so nothing else on the block moves);
    // churches, palaces and tower houses stand as they are in all of them
    const hrng = rngFrom(ci * 4 + s, cj, Math.round(u * 8), 9980);
    if (look && !opts.church && !opts.roof) opts = look.house(opts, { w, canal: side.canal, grand: side.major || side.openBeyond }, hrng);
    const base = onWater ? -0.4 : SLAB_TOP;
    if (squero && w >= 7) { house(null); CD.boatshed(out.plain, rng, corners, NRM[s], base); }
    else if (opts.church) { house(null); CD.churchFront(out.plain, out.glow, rng, corners, NRM[s], base); }
    else if (opts.garden) { house(null); walledGarden(out.plain, hrng, corners, NRM[s], base, look.walls); gardens[s].push([u, u + w]); }
    else house({ corners, opts: { base, frontDetails: side.canal || side.openBeyond, paintable: town?.paintable && side.canal, quality, ...opts } });
    // mooring poles in front of water doors
    if (side.canal && !side.openBeyond && !squero && rng() < 0.38) {
      const pal = POLE_STRIPES[Math.floor(rng() * POLE_STRIPES.length)];
      // most are left out (they choked the narrow rii): a third survive on
      // wider canals, about one in nine on narrow ones. Hash-picked, so the
      // rng, and with it the rest of the block, stays as it was.
      const keep = side.hw < 4.4 ? 0.11 : 0.33;
      if (hash(ci * 17 + s, cj * 3 + Math.round(u), 7300) < keep) for (const k of [-1, 1]) {
        const [px, pz] = P(s, u + w / 2 + k * 1.3, -1.0);
        laterPole(out, px, pz, 0.13, -1, 3.6, pal, 0.35);
      }
    }
    u += w;
  }
  house(null);
}

/** the paving a little darker along the foot of the walls on side s, from ua to ub */
function footShade({ out: { plain }, f, P }, s, ua, ub) {
  const y = SLAB_TOP + 0.03, d = f[s], w = Math.min(1.2, d * 0.6), dim = nook(PAVE, 0.32), n = Math.max(1, Math.ceil((ub - ua) / 7));
  const at = (k, off) => { const [x, z] = P(s, ua + ((ub - ua) * k) / n, off); return [x, y, z]; };
  plain.trim(() => { for (let k = 0; k < n; k++) plain.quad(at(k, d), at(k + 1, d), at(k + 1, d - w), at(k, d - w), [dim, dim, PAVE, PAVE], [0, 1, 0]); });
}

/** is u, along a side, in front of one of its gardens (a wall too low for a lamp at the usual height)? */
export const onGarden = (list, u) => list.some(([a, b]) => u > a - 0.3 && u < b + 0.3);

/** lanterns where there is no fondamenta to light: down the calli, and on
 *  houses rising straight from the water (hash-placed so the rng, and with
 *  it the rest of the city, stays as it was) */
function wallLamps({ out, sides, cSide, f, P, NRM, ci, cj, gardens }, s, runs) {
  const side = sides[s], dF = f[s];
  if ((side.canal && dF >= 2) || s === cSide || hash(ci * 5 + s, cj, 7100) >= (side.canal ? 0.55 : 0.85)) return;
  const step = side.canal ? 22 : 15;
  const face = side.canal && dF === 0 ? -0.06 : dF - 0.05;
  for (const [ra, rb] of runs) {
    for (let u = ra + 2.5 + hash(ci, cj * 5 + s, 7101) * step * 0.6; u < rb - 2.5; u += step) {
      const p = P(s, u, face);
      const y = onGarden(gardens[s], u) ? 1.7 : side.canal ? (dF === 0 ? 3.1 : 3.6) : 3.3;
      lamp(out.plain, out.glow, p, NRM[s], y);
      out.lamps.push({ g: [p[0] + NRM[s][0] * 0.5, p[1] + NRM[s][1] * 0.5], n: NRM[s], y: y + 0.2, ground: side.canal ? (dF > 0 ? dF : 0) : 1.3, alley: !side.canal });
    }
  }
}

// a town's houses (regions/): its palette and heights, no palaces or towers
function townFrontage(rng, side, town) {
  const r = rng();
  if (side.canal && r < 0.02) return { church: true };
  return { floors: town.floors(rng, side.major || side.openBeyond), style: rng() < 0.6 ? 1 : 3, color: town.color(rng) };
}

// Pick a building type for a frontage plot: mostly ordinary houses, with tall
// Gothic palaces and Renaissance palazzi on grand waterfronts, and the odd
// slender tower house on narrow canals.
function frontageType(rng, side, w) {
  const grand = side.major || side.openBeyond;
  const r = rng();
  if (side.canal && w >= 10.5 && rng() < 0.035) return { church: true };
  if (grand && w >= 8.5 && r < 0.13) {
    return { floors: 6 + Math.floor(rng() * 3), style: 2, roof: 'crenel', color: GOTHIC_COLORS[Math.floor(rng() * GOTHIC_COLORS.length)], pilasters: true, arcade: rng() < 0.45, loggia: rng() < 0.75 };
  }
  if (grand && w >= 8.5 && r < 0.27) {
    return { floors: 6 + Math.floor(rng() * 4), style: 1, roof: 'balustrade', color: RENAISSANCE_COLORS[Math.floor(rng() * RENAISSANCE_COLORS.length)], rusticated: true, deepCornice: true, arcade: rng() < 0.55, loggia: rng() < 0.6 };
  }
  if (w <= 9.5 && r < (grand ? 0.31 : 0.08)) {
    return { floors: 8 + Math.floor(rng() * 4), style: 3, roof: 'pyramid', color: WALL_COLORS[Math.floor(rng() * WALL_COLORS.length)] };
  }
  return {
    floors: (side.major ? 5 : 3) + Math.floor(rng() * 4),
    style: side.major && rng() < 0.45 ? 2 : rng() < 0.7 ? 1 : 3,
    color: WALL_COLORS[Math.floor(rng() * WALL_COLORS.length)],
  };
}
