// Search the procedural layout for places to teleport to: the nearest grand
// (major) canal, or the nearest big lake. Pure functions of the seed.
import { S, toGrid, toWorld, edgeOn, edgeMajor, cellOpen, edgeHW, sdfWorld, lighthouseCell } from './layout.js';
import { bridgeOnEdge, grandPiazzaAt, campoSide, squeroSide, coveredBridgeOn } from './cell.js';
import { slab } from './layout.js';
import { hash } from '../core/rng.js';
import { hugeIslandAt, shoreRadius, G2 } from './islandLayout.js';
import { regionSpots, KINDS } from './regions/index.js';

// Spots closer than this to one of the `avoid` points count as the same place,
// so repeated teleports go somewhere genuinely new.
const AVOID_R = 220;
const avoided = (p, avoid) => avoid.some((a) => Math.hypot(a.x - p[0], a.z - p[1]) < AVOID_R);

// Visit cells in growing square rings around (ci, cj); stop when fn returns a value.
function rings(ci, cj, maxR, fn) {
  for (let r = 0; r <= maxR; r++) {
    for (let a = -r; a <= r; a++)
      for (let b = -r; b <= r; b++) {
        if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue;
        const v = fn(ci + a, cj + b);
        if (v) return v;
      }
  }
  return null;
}

function gridCell(x, z) {
  const [gx, gz] = toGrid(x, z);
  return [Math.floor(gx / S), Math.floor(gz / S)];
}

/** {x, z, heading} in the middle of the nearest major canal, away from bridges */
export function nearestGrandCanal(x, z, minDist = 0, avoid = []) {
  const [ci, cj] = gridCell(x, z);
  return rings(ci, cj, 80, (i, j) => {
    for (const axis of [0, 1]) {
      if (!edgeOn(axis, i, j) || !edgeMajor(axis, i, j) || edgeHW(axis, i, j) < 9) continue;
      const b = bridgeOnEdge(axis, i, j);
      let t = 0.5;
      if (b && Math.abs((axis === 0 ? j : i) * S + t * S - b.along) < b.bw / 2 + 8) t = 0.2;
      const g0 = axis === 0 ? [i * S, (j + t) * S] : [(i + t) * S, j * S];
      const g1 = axis === 0 ? [i * S, (j + t) * S + 2] : [(i + t) * S + 2, j * S];
      const p = toWorld(...g0), q = toWorld(...g1);
      if (Math.hypot(p[0] - x, p[1] - z) < minDist || avoided(p, avoid)) continue;
      return { x: p[0], z: p[1], heading: Math.atan2(q[0] - p[0], q[1] - p[1]) };
    }
    return null;
  });
}

/** {x, z, heading} at the centre of the nearest open cell whose 8 neighbours are open too */
export function nearestLake(x, z, minDist = 0, avoid = []) {
  const [ci, cj] = gridCell(x, z);
  return rings(ci, cj, 110, (i, j) => {
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (!cellOpen(i + a, j + b)) return null;
    if (lighthouseCell(i, j)) return null; // a lighthouse stands here
    const p = toWorld((i + 0.5) * S, (j + 0.5) * S);
    if (Math.hypot(p[0] - x, p[1] - z) < minDist || avoided(p, avoid)) return null;
    if (sdfWorld(p[0], p[1]) < 45) return null; // keep clear of islands
    return { x: p[0], z: p[1], heading: Math.atan2(-p[0] + x, -p[1] + z) + Math.PI };
  });
}

/** {x, z, heading} out on the water near a lighthouse, facing it */
export function nearestLighthouse(x, z, minDist = 0, avoid = []) {
  const [ci, cj] = gridCell(x, z);
  return rings(ci, cj, 140, (i, j) => {
    if (!lighthouseCell(i, j)) return null;
    const c = toWorld((i + 0.5) * S, (j + 0.5) * S);
    if (Math.hypot(c[0] - x, c[1] - z) < minDist || avoided(c, avoid)) return null;
    // stand off ~55 m in whichever direction has clear water
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.3;
      const p = [c[0] + Math.cos(a) * 55, c[1] + Math.sin(a) * 55];
      if (sdfWorld(p[0], p[1]) > 15) return { x: p[0], z: p[1], heading: Math.atan2(c[0] - p[0], c[1] - p[1]) };
    }
    return null;
  });
}

/** {x, z, heading} just off one of the huge islands (its village side if it has one), facing it */
export function nearestBigIsland(x, z, minDist = 0, avoid = []) {
  const [gx, gz] = toGrid(x, z);
  const I0 = Math.floor(gx / G2), J0 = Math.floor(gz / G2);
  for (let r = 0; r <= 3; r++) {
    const found = [];
    for (let a = -r; a <= r; a++)
      for (let b = -r; b <= r; b++) {
        if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue;
        const isl = hugeIslandAt(I0 + a, J0 + b);
        if (!isl) continue;
        const c = toWorld(isl.cx, isl.cz);
        if (Math.hypot(c[0] - x, c[1] - z) < minDist || avoided(c, avoid)) continue;
        const angles = [];
        for (const T of isl.towns || []) angles.push(T.th);
        for (let k = 0; k < 12; k++) angles.push((k / 12) * Math.PI * 2);
        for (const th of angles) {
          const rr = shoreRadius(isl, th) + 60;
          const p = toWorld(isl.cx + Math.cos(th) * rr, isl.cz + Math.sin(th) * rr);
          if (avoided(p, avoid)) break; // been here recently: try another island
          if (sdfWorld(p[0], p[1]) > 18 && cellOpen(...gridCell(p[0], p[1]))) {
            found.push({ x: p[0], z: p[1], heading: Math.atan2(c[0] - p[0], c[1] - p[1]), d: Math.hypot(c[0] - x, c[1] - z) });
            break;
          }
        }
      }
    if (found.length) return found.sort((u, v) => u.d - v.d)[0];
  }
  return null;
}

// a spot out on the canal off side s of block (ci, cj): `along` metres along
// the canal from the side's middle, facing `face` ('block' or 'along')
function offSide(ci, cj, s, along, face) {
  const sl = slab(ci, cj);
  const vertical = s < 2; // sides 0/1 run along z
  const line = s === 0 ? ci * S : s === 1 ? (ci + 1) * S : s === 2 ? cj * S : (cj + 1) * S;
  const mid = vertical ? (sl.z0 + sl.z1) / 2 : (sl.x0 + sl.x1) / 2;
  const g = vertical ? [line, mid + along] : [mid + along, line];
  const p = toWorld(...g);
  const tgt = face === 'block' ? toWorld((sl.x0 + sl.x1) / 2, (sl.z0 + sl.z1) / 2) : toWorld(...(vertical ? [line, mid] : [mid, line]));
  // the middle of that side's frontage, for anything that wants to look at it
  const look = toWorld(...(vertical ? [s === 0 ? sl.x0 : sl.x1, mid] : [mid, s === 2 ? sl.z0 : sl.z1]));
  return { x: p[0], z: p[1], heading: Math.atan2(tgt[0] - p[0], tgt[1] - p[1]), look };
}

/** {x, z, heading} near one of the city's rare set pieces */
export function nearestLandmark(kind, x, z, minDist = 0, avoid = []) {
  const [ci, cj] = gridCell(x, z);
  const ok = (spot) => spot && sdfWorld(spot.x, spot.z) > 1.5 && Math.hypot(spot.x - x, spot.z - z) >= minDist && !avoided([spot.x, spot.z], avoid);
  return rings(ci, cj, 120, (i, j) => {
    if (kind === 'bridge') {
      for (const axis of [0, 1]) {
        const b = bridgeOnEdge(axis, i, j);
        if (!b || !coveredBridgeOn(b)) continue;
        const g = axis === 0 ? [b.line, b.along - 34] : [b.along - 34, b.line];
        const c = axis === 0 ? [b.line, b.along] : [b.along, b.line];
        const p = toWorld(...g), q = toWorld(...c);
        const spot = { x: p[0], z: p[1], heading: Math.atan2(q[0] - p[0], q[1] - p[1]) };
        if (ok(spot)) return spot;
      }
      return null;
    }
    const sl = slab(i, j);
    if (!sl) return null;
    if (kind === 'cathedral') {
      if (!grandPiazzaAt(i, j)) return null;
      // look in from an open end of the square, where the water is
      const ends = (sl.x1 - sl.x0) >= (sl.z1 - sl.z0) ? [0, 1] : [2, 3];
      for (const s of ends) if (sl.sides[s].canal) { const spot = offSide(i, j, s, 0, 'block'); if (ok(spot)) return spot; }
      return null;
    }
    if (kind === 'campo') {
      const s = campoSide(i, j);
      if (s < 0) return null;
      const spot = offSide(i, j, s, 0, 'block');
      return ok(spot) ? spot : null;
    }
    if (kind === 'shipyard') {
      for (let s = 0; s < 4; s++) {
        if (!squeroSide(i, j, s)) continue;
        const spot = offSide(i, j, s, -22, 'along');
        if (ok(spot)) return spot;
      }
    }
    return null;
  });
}


/**
 * {x, z, heading, name} by the nearest region of this kind (regions/): one of
 * the spots it offers, on the water, facing what there is to see. A region
 * visited recently (its centre near an `avoid` point) is skipped for the next.
 */
export function nearestRegion(kind, x, z, minDist = 0, avoid = []) {
  if (!KINDS[kind]) return null;
  const [gx, gz] = toGrid(x, z);
  for (const reg of regionSpots(kind, gx, gz)) {
    const c = toWorld(reg.cx, reg.cz);
    if (avoid.some((a) => Math.hypot(a.x - c[0], a.z - c[1]) < reg.ext)) continue;
    const cands = reg.K.spots(reg).slice();
    // fallback: anywhere round the lagoon with clear water
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, d = (reg.town || reg.ext * 0.5) + 120;
      cands.push({ g: [reg.cx + Math.cos(a) * d, reg.cz + Math.sin(a) * d], look: [reg.cx, reg.cz] });
    }
    for (const s of cands) {
      const p = toWorld(s.g[0], s.g[1]);
      if (Math.hypot(p[0] - x, p[1] - z) < minDist || sdfWorld(p[0], p[1]) < 4) continue;
      const q = toWorld(s.look[0], s.look[1]);
      return { x: p[0], z: p[1], heading: Math.atan2(q[0] - p[0], q[1] - p[1]), name: reg.name, region: reg, center: c };
    }
  }
  return null;
}
