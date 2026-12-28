// Extra facade relief for High quality: string courses between floors,
// window sills / balconies, corner pilasters, a rusticated base and a deep
// cornice. Applied to the street/canal-facing front of a building.

const SILL_Y = { 1: 0.5, 2: 0.42, 3: 0.66 }; // sill height above each floor line, per texture row
const WIN_W = { 1: 0.34, 2: 0.78, 3: 0.32 }; // window width as a fraction of the bay

/**
 * @param b      MeshBuilder (plain material)
 * @param A,B    front facade endpoints [x, z] (grid space)
 * @param n      outward normal [nx, nz]
 * @param o      { floorLines:number[], base, top, style, stone, bays, rusticated, pilasters, deepCornice }
 */
export function facadeRelief(b, A, B, n, o) {
  if (Math.hypot(B[0] - A[0], B[1] - A[1]) < 1) return;
  b.trim(() => relief(b, A, B, n, o)); // (all but the cornice, which throws a shadow down the wall)
  if (o.deepCornice) cornice(b, A, B, n, o);
}

function relief(b, A, B, n, o) {
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const ux = (B[0] - A[0]) / len, uz = (B[1] - A[1]) / len;
  const [nx, nz] = n;
  const mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2;
  const stone = o.stone;

  // string courses on every floor line above the ground floor
  for (let k = 1; k < o.floorLines.length - 1; k++) {
    const y = o.floorLines[k];
    b.obox(mx + nx * 0.08, mz + nz * 0.08, ux, uz, len / 2 + 0.03, 0.08, y - 0.12, y + 0.05, stone);
  }

  // sills (or balcony slabs for gothic rows) under every window
  const bw = len / o.bays;
  const win = WIN_W[o.style] || 0.34;
  for (let fl = 1; fl < o.floorLines.length - 1; fl++) {
    const sy = o.floorLines[fl] + (SILL_Y[o.style] || 0.5);
    for (let k = 0; k < o.bays; k++) {
      const t = (k + 0.5) * bw;
      const cx = A[0] + ux * t, cz = A[1] + uz * t;
      if (o.style === 2) {
        b.obox(cx + nx * 0.25, cz + nz * 0.25, ux, uz, bw * win * 0.5 + 0.1, 0.25, sy - 0.1, sy + 0.02, stone);
      } else {
        b.obox(cx + nx * 0.1, cz + nz * 0.1, ux, uz, bw * win * 0.5 + 0.12, 0.1, sy - 0.07, sy + 0.04, stone);
        // shallow lintel above the window
        b.obox(cx + nx * 0.06, cz + nz * 0.06, ux, uz, bw * win * 0.5 + 0.08, 0.06, sy + 2.05, sy + 2.18, stone);
      }
    }
  }

  // corner pilasters
  if (o.pilasters) {
    for (const [px, pz] of [[A[0] + ux * 0.25, A[1] + uz * 0.25], [B[0] - ux * 0.25, B[1] - uz * 0.25]]) {
      b.obox(px + nx * 0.07, pz + nz * 0.07, ux, uz, 0.25, 0.07, o.base, o.top - 0.3, stone);
    }
  }

  // rusticated ground floor: banded stone with grooves
  if (o.rusticated) {
    const y1 = o.floorLines[1];
    const bands = Math.max(3, Math.round((y1 - o.base) / 0.55));
    for (let k = 0; k < bands; k++) {
      const ya = o.base + ((y1 - o.base) * k) / bands, yb = o.base + ((y1 - o.base) * (k + 1)) / bands - 0.06;
      b.obox(mx + nx * 0.09, mz + nz * 0.09, ux, uz, len / 2, 0.09, ya, yb, stone);
    }
  }
}

function cornice(b, A, B, [nx, nz], { top, stone }) {
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / len, uz = (B[1] - A[1]) / len;
  const mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2;
  b.obox(mx + nx * 0.28, mz + nz * 0.28, ux, uz, len / 2 + 0.25, 0.28, top - 0.55, top - 0.05, stone);
  b.obox(mx + nx * 0.4, mz + nz * 0.4, ux, uz, len / 2 + 0.35, 0.4, top - 0.05, top + 0.1, stone);
}
