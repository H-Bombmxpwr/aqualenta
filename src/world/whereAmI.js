// What kind of place a world point is in, for the label under the minimap and
// on the big map: a region (painted village, fish farms, abandoned islands...),
// a lighthouse, a giant island's coast or river, an islet, the open lagoon, or
// one of the city's districts. A pure function of the seed, cheap enough to call a few
// times a second.
import { S, toGrid, cellOpen, lighthouseCell, nearestEdge, edgeMajor, edgeBetween } from './layout.js';
import { regionAtPoint } from './regions/index.js';
import { giantShoreDist, hugeNear, riverEdge, islandsNear, shoreRadius } from './islandLayout.js';
import { districtAt } from './districts/index.js';
import { grandPiazzaAt } from './cell/plan.js';
import { quaySite } from '../missions/lions/quay.js';

/** { label, name, district (in the city: districts/index.js) } for world point (x, z) */
export function whereAmI(x, z) {
  const [gx, gz] = toGrid(x, z);
  const ci = Math.floor(gx / S), cj = Math.floor(gz / S);

  const quay = quaySite();
  if (quay && Math.hypot(quay.x - x, quay.z - z) < 40) return { label: 'Lion Quay', name: null };
  const reg = regionAtPoint(gx, gz);
  if (reg) return { label: reg.K.label, name: reg.name };

  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++) if (lighthouseCell(ci + a, cj + b)) return { label: 'Lighthouse', name: null };

  // a giant island: up its river, or along its coast
  for (const h of hugeNear(gx, gz)) {
    const dx = gx - h.cx, dz = gz - h.cz;
    const shore = Math.hypot(dx, dz) - shoreRadius(h, Math.atan2(dz, dx));
    if (shore < 0 && riverEdge(h, gx, gz) < 8) return { label: 'Island river', name: null };
  }
  if (giantShoreDist(gx, gz) < 260) return { label: 'Island coast', name: null };

  // a small island close by
  for (const isl of islandsNear(gx, gz, 1)) {
    if (isl.kind === 'huge') continue;
    const dx = gx - isl.cx, dz = gz - isl.cz;
    if (Math.hypot(dx, dz) - shoreRadius(isl, Math.atan2(dz, dx)) < 70) return { label: 'Island', name: null };
  }

  if (cellOpen(ci, cj)) return { label: 'Open lagoon', name: null };

  // the city
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++) if (grandPiazzaAt(ci + a, cj + b)) return { label: 'Cathedral piazza', name: null };
  const d = districtAt(ci, cj), e = nearestEdge(gx, gz);
  if (e && edgeMajor(...edgeBetween(e.a, e.b))) return { label: 'Grand canal', name: d.name, district: d };
  return { label: d.K.label, name: d.name, district: d };
}
