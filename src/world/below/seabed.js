// The seabed, for the submarines and the world below the waterline. There is no seabed mesh in the world
// data: the depth comes from the distance to land, so quays drop sheer to a couple of metres, canals are a
// few metres deep (periscope depth at most) and the bottom falls away across the open lakes; by a natural
// shore (a beach, a rocky islet, marsh mud) it shelves up to the land's own ground instead (shore.js), and
// in a deep trench (regions/deepTrench.js) it drops on past the lakes' deepest to the trench's own floor.
// Heights are against the datum (TIDE.h = 0); the water over the bottom is depth + TIDE.h.
import { sdfWorld, toGrid, sdfGrid } from '../layout.js';
import { shoreGround } from './shore.js';
import { regionBed } from '../regions/index.js';

const QUAY = 2.6; // m of water hard against a quay (and the floor under quay-walled land)
const SLOPE = 0.45; // m deeper per m out from land
const OPEN = 30, DROP = 0.75; // past 30 m from land the bottom falls away faster (the lakes are deep enough for the big sub)
export const MAX = 55; // m: the deepest the lakes get (only a deep trench goes further)
export const PERISCOPE_WATER = 3.5; // m of water a sub needs to run at periscope depth
export const DEEP_WATER = 12; // m of water a sub needs to dive deep
const LOW_WATER = -0.2; // tide (m) below which the canals are too shallow to dive at all
const CANAL = 20; // m from land: closer than this is canal or harbour, not open lagoon

/** seabed depth (m below datum) at a distance `sdf` from quay-walled land */
export const depthFor = (sdf) => (sdf <= 0 ? 0 : Math.min(MAX, QUAY + SLOPE * sdf + DROP * Math.max(0, sdf - OPEN)));

/** the seabed's height (m, datum 0) under world point (x, z): the walled-quay bed, or a natural shore's ground
 * where that's higher. Under quay-walled land it stays at the walls' foot */
export const bedAt = (x, z) => bedGrid(...toGrid(x, z));

/** the same, at a grid point (where the world's builders work) */
export function bedGrid(gx, gz) {
  const s = sdfGrid(gx, gz);
  const y = Math.max(s <= 0 ? -QUAY : -depthFor(s), shoreGround(gx, gz));
  return s > 0 ? Math.min(y, regionBed(gx, gz)) : y;
}

/** how deep a sub may go at a distance `sdf` from land, with the tide at `tideH` and `depth` m of bed under
 * the datum there: 'surface' | 'periscope' | 'deep' */
export function limitFor(sdf, tideH, depth = depthFor(sdf)) {
  if (sdf <= 0) return 'surface';
  if (sdf < CANAL && tideH < LOW_WATER) return 'surface';
  const water = depth + tideH;
  if (water >= DEEP_WATER) return 'deep';
  return water >= PERISCOPE_WATER ? 'periscope' : 'surface';
}

export const seabedDepth = (x, z) => -bedAt(x, z);
export const diveLimit = (x, z, tideH) => limitFor(sdfWorld(x, z), tideH, seabedDepth(x, z));
