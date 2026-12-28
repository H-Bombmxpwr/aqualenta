// What stands in the water: lighthouses out in the basins, the channels' posts, and the red and green marks where a
// canal comes out of the city.
import { S, cellOpen, edgeOn, edgeHW, edgeAdjCells, lighthouseCell, sdfGrid } from '../layout.js';
import { col } from '../meshbuilder.js';
import * as LM from '../landmarks.js';
import { inRegionLagoon } from '../regions/index.js';
import { buildChannelMarkers } from '../channels.js';
import { postFits, buoy, BUOY } from '../below/buoys.js';
import { pole } from './props.js';

const RED_POST = [col('#b8322a'), col('#f2ede4')], GREEN_POST = [col('#2f7d46'), col('#f2ede4')];

/** Where a canal comes out of the city onto open water, a post each side of its
 *  mouth: red on one hand, green on the other, lit after dark. Each node of the
 *  grid is looked at once, by the cell whose corner it is; no rng used. */
export function canalMouth(out, ci, cj) {
  const i = ci, j = cj;
  // edges at node (i, j): [axis, ei, ej, outward direction (grid), across direction]
  const edges = [[0, i, j, [0, -1], [1, 0]], [0, i, j - 1, [0, 1], [1, 0]], [1, i, j, [-1, 0], [0, 1]], [1, i - 1, j, [1, 0], [0, 1]]];
  for (const [axis, ei, ej, o, a] of edges) {
    if (!edgeOn(axis, ei, ej)) continue;
    const [ca, cb] = edgeAdjCells(axis, ei, ej);
    if (cellOpen(ca[0], ca[1]) || cellOpen(cb[0], cb[1])) continue; // a city canal: land both sides
    const nx = i * S, nz = j * S;
    // it must open onto water: the cell beyond the node, the way out
    const fx = nx + o[0] * 14, fz = nz + o[1] * 14;
    if (!cellOpen(Math.floor(fx / S), Math.floor(fz / S))) continue;
    const hw = edgeHW(axis, ei, ej);
    for (const sgn of [-1, 1]) {
      const x = nx + o[0] * 7 + a[0] * sgn * (hw + 1.6), z = nz + o[1] * 7 + a[1] * sgn * (hw + 1.6);
      if (sdfGrid(x, z) < 1) continue;
      const red = sgn < 0;
      // a striped post where it's shallow enough to drive one in; over deeper water a red or green buoy (below/buoys.js)
      let top = 3.75;
      if (postFits(x, z)) {
        pole(out.plain, x, z, 0.2, -1, 3.4, red ? RED_POST : GREEN_POST);
        out.obstacles.push({ g: [x, z], r: 0.4, a: 'pile' });
      } else top = buoy(out, x, z, { tint: red ? BUOY.red : BUOY.green });
      out.glow.box(x - 0.15, top, z - 0.15, x + 0.15, top + 0.3, z + 0.15, col(red ? '#ff6a5a' : '#6aff8a'));
      out.navLights.push({ g: [x, z], y: top + 0.45, kind: red ? 'red' : 'green' });
    }
  }
}

/** an open cell's own things: a lighthouse, and the lines of posts (bricole) marking the channels across the lagoon */
export function buildOpenWater(out, ci, cj, rng) {
  // lighthouses: rare, and only well out in a basin (see layout.lighthouseCell)
  if (lighthouseCell(ci, cj)) {
    const x = (ci + 0.3 + rng() * 0.4) * S, z = (cj + 0.3 + rng() * 0.4) * S;
    const { lamp, r } = LM.lighthouse(out.plain, out.glow, rng, x, z);
    out.obstacles.push({ g: [x, z], r, a: 'stone' });
    out.lights.push({ g: [x, z], y: lamp });
  }
  if (!inRegionLagoon((ci + 0.5) * S, (cj + 0.5) * S)) buildChannelMarkers(out, ci, cj);
}
