// Posts or buoys. A wooden post out in the water is driven into the bottom, which is fine in a canal's few
// metres, but out over the deep lagoon a post reaching the seabed would be a long thin stick from a
// submarine. Where the water is deeper than POST_WATER the builders put a buoy instead: a can floating at
// the surface (lit like the post it stands in for), moored to the seabed by a chain.
import { bedGrid } from './seabed.js';
import { col, shade } from '../meshbuilder.js';

export const POST_WATER = 5; // m: deeper than this, a post becomes a buoy
const RED = col('#b8332a'), YELLOW = col('#e0b23a'), WHITE = col('#ece6da'), CHAIN = col('#2a2622');
export const BUOY = { red: RED, green: col('#2f8a4a'), yellow: YELLOW };

/** is the water at grid point (gx, gz) shallow enough for a post driven into the bottom? */
export const postFits = (gx, gz) => bedGrid(gx, gz) > -POST_WATER;

/** a moored buoy at grid point (gx, gz): returns the height of its top (for a lamp). big: a junction's buoy;
 * tint: its colour (BUOY.red / .green for a canal mouth's two sides), else yellow when lit and red when not */
export function buoy(out, gx, gz, { lit = false, big = false, tint = null } = {}) {
  const b = out.plain, r = big ? 0.85 : 0.6, top = big ? 1.5 : 1.15, c = tint || (lit ? YELLOW : RED);
  b.afloat(() => {
    b.cyl(gx, gz, -0.4, 0.2, r, r, 10, c); // the can, riding low in the water
    b.cyl(gx, gz, 0.2, 0.45, r, r * 0.92, 10, WHITE, { noTop: true }); // a white band
    b.cyl(gx, gz, 0.45, 0.6, r * 0.92, r * 0.5, 10, shade(c, 0.85), { noTop: true });
    b.cyl(gx, gz, 0.6, top, 0.06, 0.06, 5, CHAIN); // the mast for its top mark
    b.cyl(gx, gz, top - 0.25, top, 0.22, 0.02, 6, c); // the top mark: a cone
    b.cyl(gx, gz, bedGrid(gx, gz) - 0.2, -0.4, 0.035, 0.035, 4, CHAIN); // the mooring chain to the bottom
  });
  out.obstacles.push({ g: [gx, gz], r: r + 0.2, a: 'pile' });
  return top;
}
