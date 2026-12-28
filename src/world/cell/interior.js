// The middle of a block, behind its houses: courtyards and gardens, now and then a bell tower, a church or old tower
// houses; or, where the block opens up, a campo or the grand piazza with its cathedral.
import { hash, rngFrom } from '../../core/rng.js';
import { SLAB_TOP } from '../layout.js';
import * as LM from '../landmarks.js';
import * as CD from '../cityDetail.js';
import { building } from './building.js';
import { tree, garden } from './greenery.js';
import { WALL_COLORS, STONE } from './palette.js';

/** (B: the block, see cell.js) */
export function buildInterior(B) {
  if (B.piazza) return grandPiazza(B);
  const { f, D, x0, x1, z0, z1 } = B;
  const I = { x0: x0 + f[0] + D, x1: x1 - f[1] - D, z0: z0 + f[2] + D, z1: z1 - f[3] - D };
  const w = I.x1 - I.x0, h = I.z1 - I.z0;
  if (B.landmark) B.look.landmark(B, (I.x0 + I.x1) / 2, (I.z0 + I.z1) / 2, rngFrom(B.ci, B.cj, 9984));
  else if (B.cSide >= 0) campo(B, I);
  else if (w > 6 && h > 6) landmarkOrCourts(B, I);
}

function landmarkOrCourts(B, { x0, x1, z0, z1 }) {
  const { out, rng, town, ci, cj, quality } = B, { plain } = out;
  const special = town && town.noSpecial ? 1 : hash(ci, cj, 5000);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, h = z1 - z0;
  if (special < 0.11 && w > 9 && h > 9) LM.campanile(plain, rng, cx + (rng() - 0.5) * 4, cz + (rng() - 0.5) * 4);
  else if (special < 0.18 && w > 16 && h > 16) LM.domeChurch(plain, rng, cx, cz, Math.min(w, h));
  else if (special < 0.25 && Math.max(w, h) > 22 && Math.min(w, h) > 12) LM.brickChurch(plain, rng, cx, cz, w, h);
  else if (special < 0.33 && w > 8 && h > 8) towerHouses(out, rng, x0, x1, z0, z1, quality);
  else if (special < 0.36 && Math.max(w, h) > 24) LM.arsenaleTowers(plain, rng, cx, cz, Math.max(w, h));
  else courts(B, x0, x1, z0, z1);
}

/** a few lower inner buildings, leaving courtyards and gardens between them */
function courts({ out, rng, grng, town, look, quality }, x0, x1, z0, z1) {
  const walls = look?.walls || WALL_COLORS;
  const mx = x0 + (x1 - x0) * (0.35 + rng() * 0.3);
  const mz = z0 + (z1 - z0) * (0.35 + rng() * 0.3);
  for (const [a0, a1, b0, b1] of [[x0, mx, z0, mz], [mx, x1, z0, mz], [x0, mx, mz, z1], [mx, x1, mz, z1]]) {
    if (rng() < 0.42 && a1 - a0 > 4 && b1 - b0 > 4) {
      const ins = 0.8;
      building(out, rng, [[a0 + ins, b0 + ins], [a1 - ins, b0 + ins], [a1 - ins, b1 - ins], [a0 + ins, b1 - ins]], [0, -1], {
        floors: town ? town.floors(rng, false) : 2 + Math.floor(rng() * 4), style: 3, base: SLAB_TOP,
        color: town ? town.color(rng) : walls[Math.floor(rng() * walls.length)],
        frontDetails: false, quality,
      });
    } else if (rng() < 0.4 || grng() < 0.8) {
      garden(out.plain, grng, a0, a1, b0, b1);
    }
  }
}

/** a cluster of 2-3 slender medieval tower houses */
function towerHouses(out, rng, x0, x1, z0, z1, quality) {
  const n = 2 + Math.floor(rng() * 2);
  for (let k = 0; k < n; k++) {
    const sz = 5.5 + rng() * 1.5;
    const x = x0 + sz / 2 + rng() * Math.max(0, x1 - x0 - sz), z = z0 + sz / 2 + rng() * Math.max(0, z1 - z0 - sz);
    const h = sz / 2;
    building(out, rng, [[x - h, z - h], [x + h, z - h], [x + h, z + h], [x - h, z + h]], [0, -1], {
      floors: 8 + Math.floor(rng() * 4), style: rng() < 0.5 ? 3 : 1, base: SLAB_TOP,
      color: WALL_COLORS[Math.floor(rng() * WALL_COLORS.length)],
      roof: rng() < 0.6 ? 'pyramid' : 'crenel', frontDetails: false, quality,
    });
  }
}

function campo({ out, rng }, { x0, x1, z0, z1 }) {
  CD.campo(out.plain, rng, x0, z0, x1, z1, (b, r, x, z) => tree(b, r, x, z));
  out.walkPaths.push({ type: 'line', a: [x0 + 2, (z0 + z1) / 2], b: [x1 - 2, (z0 + z1) / 2], y: SLAB_TOP });
  for (let k = 0; k < 6; k++) out.pigeonSpots.push({ g: [x0 + rng() * (x1 - x0), z0 + rng() * (z1 - z0)], y: SLAB_TOP });
}

/** the open square: between the arcades, from one end to the cathedral */
function grandPiazza({ out, rng, f, D, pAlong, x0, x1, z0, z1 }) {
  const { plain, glow } = out;
  const qx0 = x0 + f[0] + 2, qx1 = x1 - f[1] - 2, qz0 = z0 + f[2] + 2, qz1 = z1 - f[3] - 2;
  const sx0 = pAlong === 0 ? qx0 : qx0 + D, sx1 = pAlong === 0 ? qx1 : qx1 - D;
  const sz0 = pAlong === 0 ? qz0 + D : qz0, sz1 = pAlong === 0 ? qz1 - D : qz1;
  // paving: a pale stone grid
  for (let x = sx0 + 4; x < sx1 - 2; x += 5) plain.quad([x - 0.12, SLAB_TOP + 0.01, sz0], [x + 0.12, SLAB_TOP + 0.01, sz0], [x + 0.12, SLAB_TOP + 0.01, sz1], [x - 0.12, SLAB_TOP + 0.01, sz1], STONE, [0, 1, 0]);
  for (let z = sz0 + 4; z < sz1 - 2; z += 5) plain.quad([sx0, SLAB_TOP + 0.012, z - 0.12], [sx1, SLAB_TOP + 0.012, z - 0.12], [sx1, SLAB_TOP + 0.012, z + 0.12], [sx0, SLAB_TOP + 0.012, z + 0.12], STONE, [0, 1, 0]);
  const size = pAlong === 0 ? sz1 - sz0 : sx1 - sx0;
  const Lh = Math.min(size * 0.45, 26);
  const ccx = pAlong === 0 ? sx1 - Lh - 2 : (sx0 + sx1) / 2, ccz = pAlong === 0 ? (sz0 + sz1) / 2 : sz1 - Lh - 2;
  CD.cathedral(plain, glow, rng, ccx, ccz, pAlong, size, (b, r, x, z) => LM.campanile(b, r, x, z, 1.45));
  const fx = pAlong === 0 ? ccx - Lh - 26 : ccx, fz = pAlong === 0 ? ccz : ccz - Lh - 26;
  CD.flagpoles(plain, fx, fz, pAlong === 0 ? 0 : 1, pAlong === 0 ? 1 : 0);
  out.walkPaths.push({ type: 'line', a: [sx0 + 3, (sz0 + sz1) / 2], b: [sx1 - 3, (sz0 + sz1) / 2], y: SLAB_TOP });
  for (let k = 0; k < 14; k++) out.pigeonSpots.push({ g: [sx0 + rng() * (sx1 - sx0) * 0.6, sz0 + rng() * (sz1 - sz0)], y: SLAB_TOP });
  out.landmark = 'cathedral';
}
