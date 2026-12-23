// The seabed, for the submarines. There is no seabed mesh in the world data: the depth comes from the
// distance to land, so quays drop to a couple of metres, canals are a few metres deep (periscope depth at
// most), and the bottom falls away across the open lagoon, sloping up again round every island.
// Depths are below the datum (TIDE.h = 0); the water over the bottom is depth + TIDE.h.
import { sdfWorld } from './layout.js';

const QUAY = 2.6; // m of water hard against a quay
const SLOPE = 0.45; // m deeper per m out from land
const MAX = 40; // m: the deepest the lagoon gets
export const PERISCOPE_WATER = 3.5; // m of water a sub needs to run at periscope depth
export const DEEP_WATER = 12; // m of water a sub needs to dive deep
const LOW_WATER = -0.2; // tide (m) below which the canals are too shallow to dive at all
const CANAL = 20; // m from land: closer than this is canal or harbour, not open lagoon

/** seabed depth (m below datum) at a distance `sdf` from land */
export const depthFor = (sdf) => (sdf <= 0 ? 0 : Math.min(MAX, QUAY + SLOPE * sdf));

/** how deep a sub may go at a distance `sdf` from land, with the tide at `tideH`:
 * 'surface' | 'periscope' | 'deep' */
export function limitFor(sdf, tideH) {
  if (sdf <= 0) return 'surface';
  if (sdf < CANAL && tideH < LOW_WATER) return 'surface';
  const water = depthFor(sdf) + tideH;
  if (water >= DEEP_WATER) return 'deep';
  return water >= PERISCOPE_WATER ? 'periscope' : 'surface';
}

export const seabedDepth = (x, z) => depthFor(sdfWorld(x, z));
export const diveLimit = (x, z, tideH) => limitFor(sdfWorld(x, z), tideH);
