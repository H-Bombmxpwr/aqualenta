// World-space gameplay data for a built cell: what boats can hit. Shared by the
// streaming World and by headless tools, so both see the same obstacles.
import { toWorld } from './layout.js';
import { ANCHOR } from '../physics/mass.js';

/**
 * Adds to cell data:
 *  obstaclesW:   [{x, z, r, m, float}] anchored things (poles, piles, pontoons, stone); float: it rides on the
 *                water with nothing under it, so a submerged sub passes beneath
 *  mooredBodies: physics bodies for its moored boats (from fleet, if given)
 */
export function cellGameplay(data, fleet = null) {
  data.obstaclesW = data.obstacles.map((o) => {
    const w = toWorld(o.g[0], o.g[1]);
    return { x: w[0], z: w[1], r: o.r, m: ANCHOR[o.a || (o.r >= 2 ? 'stone' : 'pole')], float: !!o.float };
  });
  data.mooredBodies = fleet ? fleet.addCell(data.moored) : [];
  // café terraces (their chatter carries over the water)
  data.cafesW = (data.cafes || []).map((c) => { const w = toWorld(c.g[0], c.g[1]); return { x: w[0], z: w[1] }; });
  // street lamps (they light up at night)
  data.lampsW = (data.lamps || []).map((l) => {
    const w = toWorld(l.g[0], l.g[1]);
    const n = l.n || [0, 0];
    const w2 = toWorld(l.g[0] + n[0], l.g[1] + n[1]);
    const nx = w2[0] - w[0], nz = w2[1] - w[1], nl = Math.hypot(nx, nz) || 1;
    // nx, nz: out from the wall; ground: width of pavement in front (0 = water)
    return { x: w[0], y: l.y, z: w[1], nx: nx / nl, nz: nz / nl, ground: l.ground ?? 0, alley: !!l.alley };
  });
  return data;
}
