// World-space gameplay data for a built cell: what boats can hit. Shared by the
// streaming World and by headless tools, so both see the same obstacles.
import { toWorld } from './layout.js';
import { ANCHOR } from '../physics/mass.js';

/**
 * Adds to cell data:
 *  obstaclesW:   [{x, z, r, m}] anchored things (poles, piles, pontoons, stone)
 *  mooredBodies: physics bodies for its moored boats (from fleet, if given)
 */
export function cellGameplay(data, fleet = null) {
  data.obstaclesW = data.obstacles.map((o) => {
    const w = toWorld(o.g[0], o.g[1]);
    return { x: w[0], z: w[1], r: o.r, m: ANCHOR[o.a || (o.r >= 2 ? 'stone' : 'pole')] };
  });
  data.mooredBodies = fleet ? fleet.addCell(data.moored) : [];
  // street lamps (they light up at night)
  data.lampsW = (data.lamps || []).map((l) => { const w = toWorld(l.g[0], l.g[1]); return { x: w[0], y: l.y, z: w[1] }; });
  return data;
}
