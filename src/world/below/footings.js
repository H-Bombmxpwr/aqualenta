// Footings. Whatever the world builds standing in the water (quay walls, mooring and pier posts, pontoon legs,
// dikes, breakwaters, bridge piers, plinths) its builder stops a metre or two under the surface, which is all
// anyone saw from a boat. From a submarine they'd hang in the murk, so once a cell is built every vertex
// below SUNK is drawn on down to the seabed under it (and a little into it): each footing lands exactly
// where its own thing was spawned, and nothing new has to be placed to match. What floats (a moored ship's
// hull, marked by MeshBuilder.afloat) is left as it is.
import { bedAt } from './seabed.js';

const SUNK = -0.45; // m: lower than this, a vertex belongs to something standing in the water (pontoons float at -0.3)
const BURY = 0.6; // m pushed into the bed, so the seabed's 5 m grid never shows a gap at a footing

/** draw the underwater parts of a built (world-space) geometry down to the seabed */
export function groundFootings(geo) {
  const pos = geo.attributes.position, a = pos.array, floats = geo.userData.afloat || [];
  const memo = new Map(); // (a wall's or post's vertices share spots: one seabed lookup each)
  let moved = false;
  for (let v = 0, f = 0; v < pos.count; v++) {
    while (f < floats.length && v >= floats[f][1]) f++;
    if (f < floats.length && v >= floats[f][0]) continue; // (afloat)
    const i = v * 3;
    if (a[i + 1] >= SUNK) continue;
    const k = `${Math.round(a[i] * 4)},${Math.round(a[i + 2] * 4)}`;
    let bed = memo.get(k);
    if (bed === undefined) memo.set(k, (bed = bedAt(a[i], a[i + 2]) - BURY));
    if (bed < a[i + 1]) { a[i + 1] = bed; moved = true; }
  }
  if (moved) {
    pos.needsUpdate = true;
    geo.computeBoundingSphere();
  }
  return geo;
}
