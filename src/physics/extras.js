// Solid things that aren't part of the city's streamed cells (the air jobs' hospital tower): boats bump
// into EXTRA_OBSTACLES ({ x, z, r, m }) and the helicopter can set down on LANDING_PADS ({ x, z, r, h }, h m
// above the water).
export const EXTRA_OBSTACLES = [];
export const LANDING_PADS = [];
// and drawn on the maps: MAP_MARKS ({ x, z, r, kind: 'isle' | 'ice' }), the land the scenes leave (easter/)
export const MAP_MARKS = [];
// and seas raised for a while (the Iron Runner scene's three big waves): SEAS, functions (x, z) -> metres up there,
// which every boat on the water rides over (boats/player.js, boats/traffic.js); seaLift sums them
export const SEAS = [];
export function seaLift(x, z) {
  let h = 0;
  for (const f of SEAS) h += f(x, z);
  return h;
}
// and land that isn't the city's (the castaway island): GROUNDS, functions (x, z) -> its height there (world y), or
// -Infinity off it, which the duck boat drives up onto and the helicopter sets down on (boats/duckboat.js, seaHeli.js);
// an obstacle with land: true is that land's edge, which the duck boat drives through
export const GROUNDS = [];
export function groundLift(x, z) {
  let h = -Infinity;
  for (const f of GROUNDS) h = Math.max(h, f(x, z));
  return h;
}
