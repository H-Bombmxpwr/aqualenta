// Search the procedural layout for places to teleport to: the nearest grand
// (major) canal, or the nearest big lake. Pure functions of the seed.
import { S, toGrid, toWorld, edgeOn, edgeMajor, cellOpen, edgeHW, sdfWorld, lighthouseCell } from './layout.js';
import { bridgeOnEdge } from './cell.js';
import { hash } from '../core/rng.js';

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
