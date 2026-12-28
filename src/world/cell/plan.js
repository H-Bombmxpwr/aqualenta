// What stands where in a city block: how wide its quays are, where its bridges cross and which of the rare set pieces
// it holds. Pure functions of the layout, with nothing built, so the finder, the traffic, the jobs and the maps can ask
// about any block, even one that isn't there yet, and always agree with the city that gets built.
import { hash } from '../../core/rng.js';
import { S, SLAB_TOP, slab, edgeOn, edgeHW, edgeMajor, edgeAdjCells } from '../layout.js';

/** how wide the quay is on side s of a block (m): 0 where the houses stand straight in the water */
export function fondamenta(ci, cj, s) {
  const sl = slab(ci, cj);
  if (!sl) return 0;
  const side = sl.sides[s];
  if (!side.canal) return 1.3; // calle (alley) between blocks
  if (side.major || side.openBeyond) return 3.4;
  return hash(ci, cj, s + 4000) < 0.32 ? 2.6 : 0;
}

// ---- rare set pieces ----
/** a grand piazza with a cathedral fills this whole block */
export function grandPiazzaAt(ci, cj) {
  const sl = slab(ci, cj);
  if (!sl || sl.x1 - sl.x0 < 44 || sl.z1 - sl.z0 < 44) return false;
  if (!sl.sides.some((d) => d.canal && (d.major || d.openBeyond))) return false;
  return hash(ci, cj, 5200) < 0.012;
}
/** the side (0-3) a campo opens onto, or -1 */
export function campoSide(ci, cj) {
  if (hash(ci, cj, 5100) > 0.09 || grandPiazzaAt(ci, cj)) return -1;
  const sl = slab(ci, cj);
  if (!sl) return -1;
  for (let k = 0; k < 4; k++) {
    const s = (k + Math.floor(hash(ci, cj, 5101) * 4)) % 4;
    const len = s < 2 ? sl.z1 - sl.z0 : sl.x1 - sl.x0;
    if (sl.sides[s].canal && fondamenta(ci, cj, s) >= 2 && len > 36) return s;
  }
  return -1;
}
/** a run of boatsheds (a squero) along this side's waterfront */
export function squeroSide(ci, cj, s) {
  const sl = slab(ci, cj);
  if (!sl || grandPiazzaAt(ci, cj)) return false;
  const d = sl.sides[s];
  return d.canal && !d.major && !d.openBeyond && fondamenta(ci, cj, s) === 0 && hash(ci * 5 + s, cj, 5300) < 0.07;
}
/** a grand canal bridge lined with shops */
export function coveredBridgeOn(br) {
  return br.major && hash(br.i, br.j, br.axis + 3005) < 0.16;
}

// ---- bridges ----
/** the bridge on an edge, or null. along = grid coordinate along the edge */
export function bridgeOnEdge(axis, i, j) {
  if (!edgeOn(axis, i, j)) return null;
  const [ca, cb] = edgeAdjCells(axis, i, j);
  const A = slab(ca[0], ca[1]), B = slab(cb[0], cb[1]);
  if (!A || !B) return null;
  const major = edgeMajor(axis, i, j);
  if (hash(i, j, axis + 3000) > (major ? 0.18 : 0.45)) return null;
  const lo = axis === 0 ? Math.max(A.z0, B.z0) + 4 : Math.max(A.x0, B.x0) + 4;
  const hi = axis === 0 ? Math.min(A.z1, B.z1) - 4 : Math.min(A.x1, B.x1) - 4;
  if (hi <= lo) return null;
  const hw = edgeHW(axis, i, j);
  const along = lo + (hi - lo) * hash(i, j, axis + 3001);
  const line = axis === 0 ? i * S : j * S;
  return {
    axis, i, j, along, line, hw, major,
    hs: hw + (major ? 4 : 1.8),
    bw: major ? 7.5 : 2.6 + hash(i, j, axis + 3002) * 0.8,
    clear: major ? 7.5 : 2.9 + hw * 0.08,
  };
}

/** deck height and underside at offset a across the bridge (a in [-hs, hs]) */
export function bridgeProfile(b, a) {
  const x = a / b.hs;
  const top = SLAB_TOP + (b.clear + (b.major ? 1.3 : 0.65) - SLAB_TOP) * Math.pow(Math.max(0, 1 - x * x), 0.6);
  const ah = Math.abs(a);
  const bot = ah < b.hw ? b.clear * Math.sqrt(Math.max(0, 1 - (ah / b.hw) ** 2)) : SLAB_TOP - 0.05;
  return { top, bot };
}
/** the grid point on a bridge: a across the canal, w along it */
export function bridgePoint(b, a, w) {
  return b.axis === 0 ? [b.line + a, b.along + w] : [b.along + w, b.line + a];
}
