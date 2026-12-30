// City set pieces and street detail, all in grid space on the plain builder:
//   arcades and loggias for palazzi, waterfront church fronts, boatsheds
//   (squeri), café terraces, gondola stations, campi with wellheads, the rare
//   grand piazza with its cathedral, and covered shop bridges.
// cell.js decides where they go; these just draw them.
import { col, shade, mix } from './meshbuilder.js';
import { SLAB_TOP, toWorld } from './layout.js';
import { hash } from '../core/rng.js';

const STONE = col('#ece6da'), STONE2 = col('#d9d1c2'), DARK = col('#22201d'), IRON = col('#2b2b2b');
const BRICK = col('#a8573f'), LEAD = col('#7f8a8e'), TERRA = col('#b05c40'), WOOD = col('#6b4a30');
const AWNINGS = [['#b33a32', '#f1ede4'], ['#2f5d8c', '#f1ede4'], ['#2a7a4a', '#f1ede4'], ['#c99a2e', '#7a2e24'], ['#7a2e24', '#e8d9b0']].map((p) => p.map(col));
const PLANT = col('#4f7d3a'), FLOWER = ['#d8344f', '#f08fb0', '#e9e27a', '#ffffff'].map(col);

// A local frame on a facade: a along it from A, d inward (away from the
// outward normal n), y up.
function frame(A, B, n) {
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
  const ux = (B[0] - A[0]) / len, uz = (B[1] - A[1]) / len;
  const L = (a, d, y) => [A[0] + ux * a - n[0] * d, y, A[1] + uz * a - n[1] * d];
  return { len, ux, uz, L, N: [n[0], 0, n[1]] };
}

// A flat arch-topped panel on the facade plane, `proud` metres out:
// rectangle up to the springing line, then a half-round top.
function archPanel(b, f, a0, a1, y0, y1, color, proud = 0.04) {
  const w = a1 - a0, r = w / 2, ys = y1 - r, ac = (a0 + a1) / 2;
  const P = (a, y) => f.L(a, -proud, y);
  if (ys > y0) b.quad(P(a0, y0), P(a1, y0), P(a1, ys), P(a0, ys), color, f.N);
  const segs = 6;
  for (let k = 0; k < segs; k++) {
    const t0 = (k / segs) * Math.PI, t1 = ((k + 1) / segs) * Math.PI;
    b.tri(P(ac, ys), P(ac + Math.cos(t0) * r, ys + Math.sin(t0) * r), P(ac + Math.cos(t1) * r, ys + Math.sin(t1) * r), color, f.N);
  }
}

/** ground-floor arcade: dark arches between stone columns, an impost band above */
export function arcade(b, A, B, n, y0, y1, stone = STONE) {
  const f = frame(A, B, n);
  const bays = Math.max(2, Math.round(f.len / 2.9));
  const bw = f.len / bays;
  for (let k = 0; k < bays; k++) {
    const a0 = k * bw + 0.32, a1 = (k + 1) * bw - 0.32;
    archPanel(b, f, a0, a1, Math.max(y0, SLAB_TOP - 0.3), y1 - 0.55, DARK, 0.05);
  }
  for (let k = 0; k <= bays; k++) {
    const a = Math.min(f.len - 0.2, Math.max(0.2, k * bw));
    const [x, , z] = f.L(a, -0.14, 0);
    b.obox(x, z, f.ux, f.uz, 0.22, 0.16, y0, y1 - 0.4, stone);
  }
  const [mx, , mz] = f.L(f.len / 2, -0.12, 0);
  b.obox(mx, mz, f.ux, f.uz, f.len / 2, 0.14, y1 - 0.45, y1, stone);
}

/** a piano-nobile loggia: a run of tall arched windows over a stone balcony */
export function loggia(b, A, B, n, y, h, stone = STONE) {
  const f = frame(A, B, n);
  const span = f.len * (f.len > 14 ? 0.55 : 0.7);
  const a0 = (f.len - span) / 2;
  const k = Math.max(3, Math.round(span / 1.25));
  const w = span / k;
  for (let i = 0; i < k; i++) archPanel(b, f, a0 + i * w + 0.14, a0 + (i + 1) * w - 0.14, y + 0.35, y + h, DARK, 0.06);
  for (let i = 0; i <= k; i++) {
    const [x, , z] = f.L(a0 + i * w, -0.1, 0);
    b.obox(x, z, f.ux, f.uz, 0.1, 0.1, y + 0.35, y + h - 0.2, stone);
  }
  // balcony: slab, balusters and a rail
  const [mx, , mz] = f.L(f.len / 2, -0.55, 0);
  b.obox(mx, mz, f.ux, f.uz, span / 2 + 0.3, 0.55, y + 0.12, y + 0.3, stone);
  const nb = Math.round(span / 0.32);
  for (let i = 0; i <= nb; i++) {
    const [x, , z] = f.L(a0 - 0.2 + ((span + 0.4) * i) / nb, -0.95, 0);
    b.obox(x, z, f.ux, f.uz, 0.05, 0.05, y + 0.3, y + 1.05, stone);
  }
  const [rx, , rz] = f.L(f.len / 2, -0.95, 0);
  b.obox(rx, rz, f.ux, f.uz, span / 2 + 0.3, 0.09, y + 1.05, y + 1.17, stone);
}

/**
 * A church on a frontage plot: corners c (c0->c1 the front, facing n), a
 * white stone front with a pediment, rose window and portal, pitched roof.
 */
export function churchFront(b, glow, rng, c, n, base) {
  const f = frame(c[0], c[1], n);
  const D = Math.hypot(c[3][0] - c[0][0], c[3][1] - c[0][1]);
  const L = f.len, H = 13 + rng() * 6, Hr = H + L * 0.32;
  const stone = rng() < 0.6 ? STONE : col('#e4d6c0');
  const side = rng() < 0.5 ? BRICK : stone;
  const roof = rng() < 0.5 ? LEAD : TERRA;
  const y0 = base;
  // walls
  const W = (a0, d0, a1, d1, nn, colr) => b.quad(f.L(a0, d0, y0), f.L(a1, d1, y0), f.L(a1, d1, H), f.L(a0, d0, H), colr, nn);
  W(0, 0, L, 0, f.N, stone);
  W(L, 0, L, D, [f.ux, 0, f.uz], side);
  W(L, D, 0, D, [-f.N[0], 0, -f.N[2]], side);
  W(0, D, 0, 0, [-f.ux, 0, -f.uz], side);
  // gables and roof
  b.tri(f.L(0, 0, H), f.L(L, 0, H), f.L(L / 2, 0, Hr), stone, f.N);
  b.tri(f.L(L, D, H), f.L(0, D, H), f.L(L / 2, D, Hr), side, [-f.N[0], 0, -f.N[2]]);
  b.quad(f.L(-0.3, -0.2, H), f.L(-0.3, D + 0.2, H), f.L(L / 2, D + 0.2, Hr + 0.25), f.L(L / 2, -0.2, Hr + 0.25), roof, [-f.ux, 1, -f.uz]);
  b.quad(f.L(L + 0.3, D + 0.2, H), f.L(L + 0.3, -0.2, H), f.L(L / 2, -0.2, Hr + 0.25), f.L(L / 2, D + 0.2, Hr + 0.25), shade(roof, 0.88), [f.ux, 1, f.uz]);
  // pediment cornice and pilasters
  const [mx, , mz] = f.L(L / 2, -0.2, 0);
  b.obox(mx, mz, f.ux, f.uz, L / 2 + 0.2, 0.25, H - 0.5, H, STONE2);
  for (const a of [0.35, L * 0.3, L * 0.7, L - 0.35]) {
    const [x, , z] = f.L(a, -0.18, 0);
    b.obox(x, z, f.ux, f.uz, 0.3, 0.18, y0, H - 0.5, STONE2);
  }
  // portal, rose window, statues on the gable
  archPanel(b, f, L / 2 - 1.3, L / 2 + 1.3, SLAB_TOP, SLAB_TOP + 4.6, DARK, 0.06);
  const ry = (SLAB_TOP + 4.6 + H) / 2 + 0.6, rr = Math.min(L * 0.16, (H - ry) * 0.9, 2.4);
  // The wall is a plane between warped endpoints. Put the window on that same
  // plane instead of independently warping its smaller triangles through it.
  const warped = b.warped, glowWarped = glow.warped;
  let windowPoint = f.L;
  if (warped) {
    const A = toWorld(...c[0]), B = toWorld(...c[1]);
    const dx = B[0] - A[0], dz = B[1] - A[1], len = Math.hypot(dx, dz);
    const sign = f.uz * n[0] - f.ux * n[1] > 0 ? 1 : -1;
    windowPoint = (a, d, y) => [A[0] + dx * a / L - sign * dz / len * d, y, A[1] + dz * a / L + sign * dx / len * d];
    b.warped = glow.warped = false;
  }
  try {
    const ring = (r, colr, proud) => {
      for (let k = 0; k < 12; k++) {
        const t0 = (k / 12) * Math.PI * 2, t1 = ((k + 1) / 12) * Math.PI * 2;
        b.tri(windowPoint(L / 2, -proud, ry), windowPoint(L / 2 + Math.cos(t0) * r, -proud, ry + Math.sin(t0) * r), windowPoint(L / 2 + Math.cos(t1) * r, -proud, ry + Math.sin(t1) * r), colr, f.N);
      }
    };
    ring(rr + 0.35, STONE2, 0.05);
    ring(rr, DARK, 0.07);
    glow.tri(windowPoint(L / 2, -0.08, ry), windowPoint(L / 2 + rr * 0.35, -0.08, ry), windowPoint(L / 2, -0.08, ry + rr * 0.35), col('#ffcf7a'), f.N);
  } finally { b.warped = warped; glow.warped = glowWarped; }
  for (const a of [0, L / 2, L]) {
    const [x, , z] = f.L(a, -0.1, 0);
    const y = a === L / 2 ? Hr : H;
    b.cyl(x, z, y, y + 1.6, 0.22, 0.12, 5, STONE);
  }
  // a little bell gable at the back
  const [bx, , bz] = f.L(L / 2, D - 1.5, 0);
  b.box(bx - 1, Hr - 1, bz - 1, bx + 1, Hr + 3.5, bz + 1, side);
  b.cyl(bx, bz, Hr + 3.5, Hr + 5.5, 1.3, 0.05, 4, roof);
}

/** a boatshed (squero): brick shed with a big arched water door and a gable roof */
export function boatshed(b, rng, c, n, base) {
  const f = frame(c[0], c[1], n);
  const D = Math.hypot(c[3][0] - c[0][0], c[3][1] - c[0][1]);
  const L = f.len, H = 6.2 + rng() * 1.5, Hr = H + L * 0.3;
  const brick = shade(BRICK, 0.9 + rng() * 0.2), roof = TERRA;
  const W = (a0, d0, a1, d1, nn, colr) => b.quad(f.L(a0, d0, base), f.L(a1, d1, base), f.L(a1, d1, H), f.L(a0, d0, H), colr, nn);
  W(0, 0, L, 0, f.N, brick);
  W(L, 0, L, D, [f.ux, 0, f.uz], brick);
  W(L, D, 0, D, [-f.N[0], 0, -f.N[2]], brick);
  W(0, D, 0, 0, [-f.ux, 0, -f.uz], brick);
  b.tri(f.L(0, 0, H), f.L(L, 0, H), f.L(L / 2, 0, Hr), brick, f.N);
  b.tri(f.L(L, D, H), f.L(0, D, H), f.L(L / 2, D, Hr), brick, [-f.N[0], 0, -f.N[2]]);
  b.quad(f.L(-0.4, -0.5, H - 0.2), f.L(-0.4, D, H - 0.2), f.L(L / 2, D, Hr + 0.2), f.L(L / 2, -0.5, Hr + 0.2), roof, [-f.ux, 1, -f.uz]);
  b.quad(f.L(L + 0.4, D, H - 0.2), f.L(L + 0.4, -0.5, H - 0.2), f.L(L / 2, -0.5, Hr + 0.2), f.L(L / 2, D, Hr + 0.2), shade(roof, 0.88), [f.ux, 1, f.uz]);
  // the big water door, with a stone frame, and a boat half out of it
  archPanel(b, f, L * 0.16 - 0.3, L * 0.84 + 0.3, base, H - 0.3, STONE2, 0.04);
  archPanel(b, f, L * 0.16, L * 0.84, base, H - 0.6, DARK, 0.06);
  const oc = [0.42, 0.58];
  for (const a of oc) {
    const [x, , z] = f.L(L * a, -0.06, 0);
    b.cyl(x, z, H + 0.6, H + 1.2, 0.35, 0.35, 8, DARK);
  }
  // timber stacked against the wall and a tarred hull on the slipway
  const [tx, , tz] = f.L(L * 0.9, -0.6, 0);
  for (let k = 0; k < 3; k++) b.obox(tx, tz, f.ux, f.uz, 0.9, 0.35, SLAB_TOP + k * 0.25, SLAB_TOP + (k + 1) * 0.25 - 0.03, shade(WOOD, 1 + k * 0.08));
  if (rng() < 0.7) {
    const [hx, , hz] = f.L(L / 2, 1.5, 0);
    b.obox(hx, hz, -n[0], -n[1], 3.5, 0.65, base + 0.2, base + 1.1, col('#1f1d1b'), { top: col('#5a4632') });
  }
}

/** a café terrace on a fondamenta: striped awning, tables and chairs, planters */
export function cafe(b, rng, P, s, u0, u1, dF, nrm) {
  const pal = AWNINGS[Math.floor(rng() * AWNINGS.length)];
  const yA = SLAB_TOP + 3.2, yB = SLAB_TOP + 2.55, out = Math.min(dF - 0.5, 2.4);
  const N = [nrm[0], 0.6, nrm[1]];
  const stripe = 0.8;
  for (let u = u0, k = 0; u < u1 - 0.01; u += stripe, k++) {
    const v = Math.min(u1, u + stripe);
    const a = P(s, u, dF - 0.05), bq = P(s, v, dF - 0.05), c2 = P(s, v, dF - out), d = P(s, u, dF - out);
    b.quad([a[0], yA, a[1]], [bq[0], yA, bq[1]], [c2[0], yB, c2[1]], [d[0], yB, d[1]], pal[k % 2], N);
    b.quad([d[0], yB, d[1]], [c2[0], yB, c2[1]], [c2[0], yB - 0.3, c2[1]], [d[0], yB - 0.3, d[1]], pal[k % 2], [nrm[0], 0, nrm[1]]);
  }
  // tables with chairs
  for (let u = u0 + 1.2; u < u1 - 0.8; u += 2.3) {
    const [x, z] = P(s, u, dF - out * 0.55);
    b.cyl(x, z, SLAB_TOP, SLAB_TOP + 0.72, 0.05, 0.05, 4, IRON);
    b.cyl(x, z, SLAB_TOP + 0.72, SLAB_TOP + 0.76, 0.42, 0.42, 8, col('#f1ede4'));
    for (const k of [-1, 1]) {
      const [cx, cz] = P(s, u + k * 0.6, dF - out * 0.55);
      b.box(cx - 0.2, SLAB_TOP, cz - 0.2, cx + 0.2, SLAB_TOP + 0.45, cz + 0.2, IRON, { top: col('#9b6b3f') });
    }
  }
  // planters at the ends
  for (const u of [u0 + 0.3, u1 - 0.3]) {
    const [x, z] = P(s, u, dF - out + 0.2);
    b.box(x - 0.3, SLAB_TOP, z - 0.3, x + 0.3, SLAB_TOP + 0.55, z + 0.3, col('#8a5a3c'));
    b.cyl(x, z, SLAB_TOP + 0.55, SLAB_TOP + 1.3, 0.45, 0.2, 6, mix(PLANT, FLOWER[Math.floor(rng() * 4)], 0.25));
  }
}

/** a gondola station: a line of striped poles off the quay, with a few gondolas tied up */
export function gondolaStation(out, P, s, u0, pal, pole) {
  for (let k = 0; k < 6; k++) {
    const [x, z] = P(s, u0 + k * 2.6, -2.2);
    pole(out.plain, x, z, 0.14, -1, 3.4, pal); // (cell.js adds its obstacle, unless a boat is in the way)
  }
  for (let k = 0; k < 5; k += 2) {
    const p = P(s, u0 + k * 2.6 + 1.3, -0.9), q = P(s, u0 + k * 2.6 + 1.3, -0.9 + 1);
    // moored across the quay, bows out: dir points away from the quay
    out.moored.push({ g: P(s, u0 + k * 2.6 + 1.3, -3.6), dir: [p[0] - q[0], p[1] - q[1]], type: 'gondola' });
  }
  // a little kiosk on the quay
  const [kx, kz] = P(s, u0 + 6.5, 1.6);
  out.plain.box(kx - 0.9, SLAB_TOP, kz - 0.9, kx + 0.9, SLAB_TOP + 2.3, kz + 0.9, col('#3b4a5a'), { top: col('#2a333d') });
  out.plain.box(kx - 1.1, SLAB_TOP + 2.3, kz - 1.1, kx + 1.1, SLAB_TOP + 2.45, kz + 1.1, col('#d7cdb8'));
}

/** a campo: the stone wellhead, a couple of trees, benches */
export function campo(b, rng, x0, z0, x1, z1, tree) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  // paving pattern: pale stone lines over the slab
  for (let x = x0 + 3; x < x1 - 2; x += 6) b.quad([x - 0.15, SLAB_TOP + 0.01, z0 + 1], [x + 0.15, SLAB_TOP + 0.01, z0 + 1], [x + 0.15, SLAB_TOP + 0.01, z1 - 1], [x - 0.15, SLAB_TOP + 0.01, z1 - 1], STONE2, [0, 1, 0]);
  // wellhead (vera da pozzo)
  b.cyl(cx, cz, SLAB_TOP, SLAB_TOP + 0.25, 1.4, 1.4, 8, STONE2);
  b.cyl(cx, cz, SLAB_TOP + 0.25, SLAB_TOP + 1.05, 0.9, 1.0, 8, STONE);
  b.cyl(cx, cz, SLAB_TOP + 1.05, SLAB_TOP + 1.2, 1.05, 1.05, 8, STONE2);
  b.cyl(cx, cz, SLAB_TOP + 1.2, SLAB_TOP + 1.22, 0.7, 0.7, 8, DARK);
  for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const r = Math.min(x1 - x0, z1 - z0) * 0.3;
    const bx = cx + a * r, bz = cz + c * r;
    if (rng() < 0.6 || hash(Math.round(bx), Math.round(bz), 7130) < 0.75) tree(b, rng, bx, bz);
    else b.box(bx - (c ? 1.1 : 0.3), SLAB_TOP + 0.35, bz - (a ? 1.1 : 0.3), bx + (c ? 1.1 : 0.3), SLAB_TOP + 0.45, bz + (a ? 1.1 : 0.3), WOOD);
  }
}

/**
 * The grand piazza's cathedral: a cross-shaped stone church with five domes,
 * a mosaic-gold front band, and a very tall campanile at the corner.
 */
export function cathedral(b, glow, rng, cx, cz, along, size, campanile) {
  // `along`: 0 = the nave runs along x, 1 = along z
  const Lh = Math.min(size * 0.45, 26), Wh = Math.min(size * 0.25, 14);
  const ax = along === 0 ? Lh : Wh, az = along === 0 ? Wh : Lh;
  const H = 22;
  const stone = col('#efe7d6');
  b.box(cx - ax, SLAB_TOP, cz - az, cx + ax, H, cz + az, stone, { sideBottom: shade(stone, 0.85) });
  // transept: arms as long as the nave is wide, across the nave
  const nw = Math.min(ax, az);
  b.box(cx - nw * 1.6, SLAB_TOP, cz - nw * 1.6, cx + nw * 1.6, H - 2, cz + nw * 1.6, shade(stone, 0.97));
  b.box(cx - ax - 0.4, H, cz - az - 0.4, cx + ax + 0.4, H + 0.8, cz + az + 0.4, STONE2);
  // five domes on drums
  const dome = (x, z, r, y) => {
    b.cyl(x, z, y, y + r * 0.7, r, r, 12, stone);
    b.dome(x, z, y + r * 0.7, r * 1.02, LEAD, 12, 4, 1.15);
    b.cyl(x, z, y + r * 0.7 + r * 1.15, y + r * 0.7 + r * 1.15 + 2.2, 0.5, 0.15, 6, col('#d4a640'));
  };
  const dr = Math.min(ax, az) * 0.55;
  dome(cx, cz, dr * 1.2, H + 0.8);
  const off = Math.max(ax, az) * 0.62;
  for (const k of [-1, 1]) {
    if (along === 0) dome(cx + k * off, cz, dr, H + 0.8);
    else dome(cx, cz + k * off, dr, H + 0.8);
    if (along === 0) dome(cx, cz + k * nw * 1.2, dr * 0.85, H - 1.2);
    else dome(cx + k * nw * 1.2, cz, dr * 0.85, H - 1.2);
  }
  // golden mosaic band and dark portals on both ends
  for (const k of [-1, 1]) {
    for (let p = -2; p <= 2; p++) {
      const w = (along === 0 ? az : ax) * 0.17;
      const c0 = p * w * 2.3;
      const x = along === 0 ? cx + k * (ax + 0.05) : cx + c0, z = along === 0 ? cz + c0 : cz + k * (az + 0.05);
      const nn = along === 0 ? [k, 0, 0] : [0, 0, k];
      const q = (a0, a1, y0, y1, colr, g = b) => {
        if (along === 0) g.quad([x, y0, z + a0], [x, y0, z + a1], [x, y1, z + a1], [x, y1, z + a0], colr, nn);
        else g.quad([x + a0, y0, z], [x + a1, y0, z], [x + a1, y1, z], [x + a0, y1, z], colr, nn);
      };
      q(-w, w, SLAB_TOP, SLAB_TOP + (p ? 5 : 7.5), DARK);
      q(-w, w, SLAB_TOP + (p ? 6 : 8.5), SLAB_TOP + (p ? 9 : 12), col('#d9a93a'), glow);
    }
  }
  // the campanile stands free in the square, off one front corner
  if (along === 0) campanile(b, rng, cx - ax - 12, cz + size * 0.3);
  else campanile(b, rng, cx + size * 0.3, cz - az - 12);
}

/** procuratie: long arcaded ranges along the sides of the grand piazza */
export function flagpoles(b, x, z, ux, uz) {
  for (const k of [-1, 0, 1]) {
    const px = x + ux * k * 9, pz = z + uz * k * 9;
    b.cyl(px, pz, SLAB_TOP, SLAB_TOP + 1.2, 0.6, 0.5, 8, col('#8a7140'));
    b.cyl(px, pz, SLAB_TOP + 1.2, SLAB_TOP + 15, 0.13, 0.08, 6, col('#c9b27a'));
    const c = [col('#b33a32'), col('#e8c547'), col('#2f5d8c')][k + 1];
    b.quad([px, SLAB_TOP + 14.6, pz], [px + 2.4, SLAB_TOP + 14.3, pz], [px + 2.4, SLAB_TOP + 12.9, pz], [px, SLAB_TOP + 13.2, pz], c, [0, 0, 1]);
  }
}

/** shops along a grand bridge: two rows of little roofed shops and a raised central arch */
export function coveredBridge(b, br, bridgeProfile, bridgePoint) {
  const N = 14;
  const half = br.bw / 2;
  const P = (a, y, w) => { const g = bridgePoint(br, a, w); return [g[0], y, g[1]]; };
  const wx = br.axis === 0 ? 0 : 1, wz = br.axis === 0 ? 1 : 0;
  const shop = [col('#efe2c6'), col('#e8cf9f'), col('#f1e6d2')];
  for (let k = 0; k < N; k++) {
    const a0 = -br.hs * 0.85 + (1.7 * br.hs * k) / N, a1 = -br.hs * 0.85 + (1.7 * br.hs * (k + 1)) / N;
    if (Math.abs((a0 + a1) / 2) < br.hs * 0.12) continue; // the central arch stays open
    const t0 = bridgeProfile(br, a0).top, t1 = bridgeProfile(br, a1).top;
    for (const sg of [-1, 1]) {
      const wIn = sg * (half - 2.1), wOut = sg * (half - 0.25);
      const c = shop[(k + (sg > 0 ? 1 : 0)) % 3];
      const n = [wx * -sg, 0, wz * -sg];
      // shopfront (facing the walkway), with a dark opening
      b.quad(P(a0, t0, wIn), P(a1, t1, wIn), P(a1, t1 + 3, wIn), P(a0, t0 + 3, wIn), c, n);
      b.quad(P(a0 + 0.3, t0 + 0.1, wIn - sg * 0.02), P(a1 - 0.3, t1 + 0.1, wIn - sg * 0.02), P(a1 - 0.3, t1 + 2.1, wIn - sg * 0.02), P(a0 + 0.3, t0 + 2.1, wIn - sg * 0.02), DARK, n);
      // back wall over the water, end walls
      b.quad(P(a0, t0, wOut), P(a1, t1, wOut), P(a1, t1 + 3, wOut), P(a0, t0 + 3, wOut), shade(c, 0.9), [-n[0], 0, -n[2]]);
      b.quad(P(a0, t0, wIn), P(a0, t0, wOut), P(a0, t0 + 3, wOut), P(a0, t0 + 3, wIn), shade(c, 0.85), [-wz, 0, -wx]);
      b.quad(P(a1, t1, wOut), P(a1, t1, wIn), P(a1, t1 + 3, wIn), P(a1, t1 + 3, wOut), shade(c, 0.85), [wz, 0, wx]);
      // lean-to roof sloping out over the water
      b.quad(P(a0, t0 + 3.6, wIn - sg * 0.3), P(a1, t1 + 3.6, wIn - sg * 0.3), P(a1, t1 + 3, wOut + sg * 0.3), P(a0, t0 + 3, wOut + sg * 0.3), TERRA, [0, 1, 0]);
    }
  }
  // central arch: two stone piers and a pediment over the crown
  const top = bridgeProfile(br, 0).top;
  for (const sg of [-1, 1]) {
    const [x, , z] = P(0, 0, sg * (half - 0.5));
    b.box(x - 0.6, top, z - 0.6, x + 0.6, top + 5.5, z + 0.6, STONE);
  }
  b.quad(P(-0.6, top + 5.5, -half), P(0.6, top + 5.5, -half), P(0.6, top + 5.5, half), P(-0.6, top + 5.5, half), STONE2, [0, 1, 0]);
  for (const a of [-0.6, 0.6]) b.tri(P(a, top + 5.5, -half), P(a, top + 5.5, half), P(a, top + 7.2, 0), STONE, [a > 0 ? wz : -wz, 0, a > 0 ? wx : -wx]);
}
