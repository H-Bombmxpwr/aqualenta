// Footings. Whatever the world builds standing in the water (quay walls, mooring and pier posts, pontoon legs,
// dikes, breakwaters, bridge piers, plinths) its builder stops a metre or two under the surface, which is all
// anyone saw from a boat. From a submarine they'd hang in the murk, so once a cell is built every vertex
// below SUNK is drawn on down to the seabed under it (and a little into it): each footing lands exactly
// where its own thing was spawned, and nothing new has to be placed to match. What floats (a moored ship's
// hull, marked by MeshBuilder.afloat) is left as it is.
import { bedAt } from './seabed.js';

const SUNK = -0.45; // m: lower than this, a vertex belongs to something standing in the water (pontoons float at -0.3)
const BURY = 0.6; // m pushed into the bed, so the seabed's 5 m grid never shows a gap at a footing

/** draw the underwater parts of a mesh down to the seabed: pos, its corners in the world [x, y, z, ...], changed in
 *  place; floats, the runs of them that float: [[from, to], ...] in order */
export function groundFootings(pos, floats = []) {
  const memo = new Map(); // (a wall's or post's vertices share spots: one seabed lookup each)
  for (let i = 0, f = 0; i < pos.length; i += 3) {
    while (f < floats.length && i / 3 >= floats[f][1]) f++;
    if (f < floats.length && i / 3 >= floats[f][0]) continue; // (afloat)
    if (pos[i + 1] >= SUNK) continue;
    const k = Math.round(pos[i] * 4) * 1e8 + Math.round(pos[i + 2] * 4); // (to 25 cm, as one number)
    let bed = memo.get(k);
    if (bed === undefined) memo.set(k, (bed = bedAt(pos[i], pos[i + 2]) - BURY));
    if (bed < pos[i + 1]) pos[i + 1] = bed;
  }
}
