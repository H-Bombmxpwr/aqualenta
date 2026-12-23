// Natural shores. Beaches, rocky islets, marsh mud and river banks shelve gently up out of the water, so
// near them the seabed is the land's own ground: the very height function each island or region was built
// from (islandHeight, a region's height()), carried on below the waterline. Quay-walled land (the city's
// blocks, the port, the arsenal, the fish farms' dikes) has none, and keeps a sheer wall down to the bed.
import { islandsNear, islandHeight } from '../islandLayout.js';
import { regionsNear } from '../regions/index.js';

const SHELF = 30, FADE = 0.45; // m out from a region's land its own ground holds, then falls away like the open bed

/** the natural ground's height (m, datum 0) at grid point (gx, gz); -Infinity where no natural shore is near */
export function shoreGround(gx, gz) {
  let h = -Infinity;
  for (const isl of islandsNear(gx, gz)) {
    if (Math.hypot(gx - isl.cx, gz - isl.cz) > isl.R * 1.6) continue;
    h = Math.max(h, islandHeight(isl, gx, gz));
  }
  for (const r of regionsNear(gx, gz)) {
    if (r.type !== 'lagoon' || !r.K.height) continue;
    if (Math.abs(gx - r.cx) > r.ext || Math.abs(gz - r.cz) > r.ext) continue;
    // (out past its shelf the ground keeps on down to meet the open seabed, never a cliff at the region's edge)
    h = Math.max(h, r.K.height(r, gx, gz) - FADE * Math.max(0, r.K.sdf(r, gx, gz) - SHELF));
  }
  return h;
}
