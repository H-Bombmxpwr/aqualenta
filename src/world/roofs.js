// Roof variants for buildings. `c` is the footprint: 4 grid-space corners
// [x, z] in order around the perimeter. All write into a MeshBuilder.
import { shade } from './meshbuilder.js';

function center(c) {
  return [(c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4, (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4];
}

// Iterate edges with direction, length and inward normal.
function edges(c, fn) {
  const [cx, cz] = center(c);
  for (let e = 0; e < 4; e++) {
    const A = c[e], B = c[(e + 1) % 4];
    const dx = B[0] - A[0], dz = B[1] - A[1];
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len, uz = dz / len;
    let ix = -uz, iz = ux; // one perpendicular; flip toward the centre
    const mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2;
    if ((cx - mx) * ix + (cz - mz) * iz < 0) { ix = -ix; iz = -iz; }
    fn(A, B, ux, uz, len, ix, iz, mx, mz);
  }
}

export function flatRoof(b, c, y, color) {
  const P = (p) => [p[0], y, p[1]];
  b.quad(P(c[0]), P(c[1]), P(c[2]), P(c[3]), color, [0, 1, 0]);
}

// Venetian merlons: a low parapet topped by little pointed blocks.
export function merlons(b, c, y, color, spacing = 1.15) {
  edges(c, (A, B, ux, uz, len, ix, iz, mx, mz) => {
    const px = mx + ix * 0.18, pz = mz + iz * 0.18;
    b.obox(px, pz, ux, uz, len / 2, 0.18, y, y + 0.35, color);
    const n = Math.max(1, Math.floor(len / spacing));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n - 0.5;
      const qx = px + ux * t * len, qz = pz + uz * t * len;
      b.obox(qx, qz, ux, uz, spacing * 0.27, 0.16, y + 0.35, y + 0.95, color);
      b.cyl(qx, qz, y + 0.95, y + 1.3, 0.22, 0.02, 4, shade(color, 0.95));
    }
  });
}

// Classical roof balustrade with obelisk finials on the corners.
export function balustradeRoof(b, c, y, color, finials = true) {
  edges(c, (A, B, ux, uz, len, ix, iz, mx, mz) => {
    const px = mx + ix * 0.15, pz = mz + iz * 0.15;
    b.obox(px, pz, ux, uz, len / 2, 0.15, y, y + 0.85, color);
    b.obox(px, pz, ux, uz, len / 2 + 0.05, 0.2, y + 0.85, y + 0.98, shade(color, 1.05));
  });
  if (!finials) return;
  const [cx, cz] = center(c);
  for (const p of c) {
    const dx = cx - p[0], dz = cz - p[1], l = Math.hypot(dx, dz) || 1;
    const x = p[0] + (dx / l) * 0.35, z = p[1] + (dz / l) * 0.35;
    b.box(x - 0.3, y + 0.9, z - 0.3, x + 0.3, y + 1.4, z + 0.3, color);
    b.cyl(x, z, y + 1.4, y + 3.6, 0.22, 0.03, 4, color);
  }
}

export function pyramidRoof(b, c, y, h, color, overhang = 0.3) {
  const [cx, cz] = center(c);
  const ex = c.map(([x, z]) => {
    const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1;
    return [x + (dx / l) * overhang, z + (dz / l) * overhang];
  });
  const apex = [cx, y + h, cz];
  for (let e = 0; e < 4; e++) {
    const A = ex[e], B = ex[(e + 1) % 4];
    b.tri([A[0], y, A[1]], [B[0], y, B[1]], apex, e % 2 ? shade(color, 0.88) : color, [(A[0] + B[0]) / 2 - cx, 0.8, (A[1] + B[1]) / 2 - cz]);
  }
  b.quad([ex[0][0], y, ex[0][1]], [ex[1][0], y, ex[1][1]], [ex[2][0], y, ex[2][1]], [ex[3][0], y, ex[3][1]], shade(color, 0.5), [0, -1, 0]);
}
