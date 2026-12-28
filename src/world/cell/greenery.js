// What grows in the city: trees, courtyard gardens, and ivy up the walls.
import { hash } from '../../core/rng.js';
import { SLAB_TOP } from '../layout.js';
import { shade, mix, nook } from '../meshbuilder.js';
import { WOOD_DARK, LEAVES, LAWN, HEDGE, BLOOMS, BRICK, CORNICE, IRON } from './palette.js';

/** a leafy crown from y0 to y1, r at its widest: rings of facets, each a little in or out, light on top and dim below */
function crown(plain, x, z, y0, y1, r, g, squat = 0.5) {
  const N = 8, rings = [[0, 0.42], [0.2, 0.84], [squat, 1], [0.78, 0.8], [1, 0.3]];
  const R = rings.map(([, k], i) => Array.from({ length: N }, (_, a) => r * k * (0.88 + 0.24 * hash(Math.round(x * 8) + a, Math.round(z * 8), 7130 + i))));
  const at = (i, a) => { const th = ((a + (i % 2) / 2) / N) * Math.PI * 2, q = R[i][a % N]; return [x + Math.cos(th) * q, y0 + (y1 - y0) * rings[i][0], z + Math.sin(th) * q]; };
  for (let i = 0; i < rings.length - 1; i++) {
    const c = shade(g, 0.78 + 0.14 * i), low = nook(c, 0.5 + 0.17 * i), high = nook(c, Math.min(1, 0.67 + 0.17 * i));
    for (let a = 0; a < N; a++) {
      const th = ((a + 0.5) / N) * Math.PI * 2, n = [Math.cos(th), (i - 1) * 0.6, Math.sin(th)];
      // (every other ring's turned half a facet: triangles, so the facets catch the light unevenly, as leaves do)
      const [p, q, s, t] = [at(i, a), at(i, a + 1), at(i + 1, a), at(i + 1, a + 1)];
      if (i % 2) { plain.tri(p, q, t, [low, low, high], n); plain.tri(p, t, s, [low, high, high], n); }
      else { plain.tri(p, q, s, [low, low, high], n); plain.tri(q, t, s, [low, high, high], n); }
    }
  }
  const top = shade(g, 1.32), last = rings.length - 1;
  for (let a = 0; a < N; a++) plain.tri([x, y1 + r * 0.05, z], at(last, a), at(last, a + 1), top, [0, 1, 0]);
}

/** a city tree: a broad leafy one, a round plane tree or a slim cypress (the kind from where it stands, so the
 *  rng draws the same count whichever it is) */
export function tree(plain, rng, x, z, y0 = SLAB_TOP, k = 1) {
  const h = (4 + rng() * 3) * k;
  const g = LEAVES[Math.floor(rng() * LEAVES.length)];
  const kind = hash(Math.round(x * 4), Math.round(z * 4), 7123);
  if (kind < 0.18) {
    // cypress
    plain.cyl(x, z, y0, y0 + h * 0.2, 0.15 * k, 0.12 * k, 5, WOOD_DARK);
    crown(plain, x, z, y0 + h * 0.12, y0 + h * 1.45, 0.92 * k, shade(g, 0.82), 0.36);
    return;
  }
  plain.cyl(x, z, y0, y0 + h * 0.5, 0.2 * k, 0.15 * k, 6, WOOD_DARK);
  if (kind < 0.5) crown(plain, x, z, y0 + h * 0.38, y0 + h * 1.15, 2.15 * k, g); // a round crown
  else {
    // a broad one: a big crown, and a smaller one leaning out of it
    const a = kind * 40, d = 0.95 * k;
    crown(plain, x, z, y0 + h * 0.34, y0 + h * 1.08, 1.9 * k, g);
    crown(plain, x + Math.cos(a) * d, z + Math.sin(a) * d, y0 + h * 0.5, y0 + h * 1.2, 1.25 * k, shade(g, 1.08));
  }
}

/** a courtyard garden: lawn, a tree or three, shrubs, and sometimes a clipped hedge round it */
export function garden(plain, rng, a0, a1, b0, b1) {
  const ins = 0.9, x0 = a0 + ins, x1 = a1 - ins, z0 = b0 + ins, z1 = b1 - ins, y = SLAB_TOP + 0.03;
  if (x1 - x0 < 2 || z1 - z0 < 2) return;
  plain.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], shade(LAWN, 0.9 + rng() * 0.2), [0, 1, 0]);
  if (rng() < 0.45) {
    const t = 0.35, hh = 0.9;
    plain.box(x0, y, z0, x1, y + hh, z0 + t, HEDGE);
    plain.box(x0, y, z1 - t, x1, y + hh, z1, HEDGE);
    plain.box(x0, y, z0, x0 + t, y + hh, z1, HEDGE);
    plain.box(x1 - t, y, z0, x1, y + hh, z1, HEDGE);
  }
  const n = 1 + Math.floor(rng() * Math.min(3, ((x1 - x0) * (z1 - z0)) / 30));
  for (let k = 0; k < n; k++) tree(plain, rng, x0 + 1.5 + rng() * Math.max(0, x1 - x0 - 3), z0 + 1.5 + rng() * Math.max(0, z1 - z0 - 3));
  for (let k = 0; k < 4; k++) {
    const sx = x0 + 0.8 + rng() * Math.max(0, x1 - x0 - 1.6), sz = z0 + 0.8 + rng() * Math.max(0, z1 - z0 - 1.6), r = 0.4 + rng() * 0.4;
    const c = rng() < 0.3 ? mix(BLOOMS[Math.floor(rng() * BLOOMS.length)], HEDGE, 0.3) : shade(HEDGE, 1 + rng() * 0.3);
    plain.cyl(sx, sz, y, y + r * 1.3, r, r * 0.4, 6, c);
  }
}

/** ivy up part of a wall: a ragged fan of narrow green strips, highest where it took root, with its leaves standing
 *  proud of it, a hand's breadth off the plaster. (No leaves on a house far off, quality 0: they were nearly half of
 *  everything drawn out there, and too small to see) */
export function ivy(plain, rng, A, B, nx, nz, y0, top, quality) {
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const w = Math.min(len * 0.7, 1.8 + rng() * 3.5), t0 = rng() * (len - w), strips = Math.max(4, Math.round(w / 0.4));
  const ux = (B[0] - A[0]) / len, uz = (B[1] - A[1]) / len;
  const hMax = y0 + Math.min(top - y0, 3.5 + rng() * 5), g = LEAVES[Math.floor(rng() * LEAVES.length)];
  const root = rng(); // where along the patch it climbs highest
  const px = (u, o) => A[0] + ux * u + nx * o, pz = (u, o) => A[1] + uz * u + nz * o;
  const at = (k) => t0 + (k / strips) * w, H = [];
  for (let k = 0; k < strips; k++) {
    const a = at(k), b = at(k + 1), near = 1 - Math.abs((k + 0.5) / strips - root) * 1.6;
    const h = (H[k] = y0 + (hMax - y0) * Math.max(0.12, near) * (0.55 + rng() * 0.45));
    const off = 0.06 + rng() * 0.03;
    plain.quad([px(a, off), y0, pz(a, off)], [px(b, off), y0, pz(b, off)], [px(b, off), h, pz(b, off)], [px(a, off), h, pz(a, off)], shade(g, 0.7 + rng() * 0.35), [nx, 0, nz]);
  }
  if (!quality) return;
  // leaves, standing proud of it every way (after all the strips, so those come out the same with or without)
  plain.trim(() => {
    for (let k = 0; k < strips; k++) {
      const a = at(k), b = at(k + 1), h = H[k];
      for (let c = Math.max(4, Math.round((h - y0) * 3.2)); c > 0; c--) {
        const y = y0 + (h - y0) * (0.03 + rng() * 1.02), u = a + (b - a) * (rng() * 1.6 - 0.3), o = 0.1 + rng() * 0.1, r = 0.13 + rng() * 0.15;
        const tip = rng() * 0.16, turn = (rng() - 0.5) * 0.9, dx = Math.cos(turn) * r, dy = Math.sin(turn) * r; // (its lower edge out from the wall)
        const P = (s, t, q) => [px(u + s, q), y + t, pz(u + s, q)];
        plain.quad(P(-dx, -dy, o), P(dy, -dx, o + tip), P(dx, dy, o), P(-dy, dx, o - 0.03), shade(g, 0.62 + rng() * 0.75), [nx, 0.5, nz]);
      }
    }
  });
}

/** a garden behind a wall, where a house might have stood: c its corners, the front first, n the way that faces, base
 *  the foot of its front wall, walls the plaster colours round about */
export function walledGarden(b, r, c, n, base, walls) {
  const of = (list) => list[Math.floor(r() * list.length)], Y0 = SLAB_TOP;
  const top = Y0 + 2.1 + r() * 0.5, wall = mix(BRICK, of(walls), 0.35), mid = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  const in_ = (u, d) => mid(mid(c[0], c[1], u), mid(c[3], c[2], u), d), y = Y0 + 0.03, L = Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]);
  b.quad(...c.map(([x, z]) => [x, y, z]), shade(LAWN, 0.9 + r() * 0.2), [0, 1, 0]);
  const run = (p, q, foot) => { const m = mid(p, q, 0.5), l = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / l, uz = (q[1] - p[1]) / l; b.obox(m[0], m[1], ux, uz, l / 2, 0.17, foot, top, wall); b.obox(m[0], m[1], ux, uz, l / 2 + 0.06, 0.26, top, top + 0.16, CORNICE); };
  const g0 = mid(c[0], c[1], 0.5 - 0.7 / L), g1 = mid(c[0], c[1], 0.5 + 0.7 / L);
  run(c[0], g0, base); run(g1, c[1], base); run(c[1], c[2], Y0); run(c[3], c[0], Y0);
  for (let k = 0; k <= 5; k++) { const p = mid(g0, g1, k / 5); b.rod([p[0], Y0 + 0.1, p[1]], [p[0], top - 0.1 + Math.sin((k / 5) * Math.PI) * 0.5, p[1]], 0.03, IRON); } // the gate
  if (base < 0) b.quad([g0[0], base, g0[1]], [g1[0], base, g1[1]], [g1[0], Y0, g1[1]], [g0[0], Y0, g0[1]], nook(BRICK, 0.6), [n[0], 0, n[1]]);
  // trees by the wall, leaning over it, and shrubs further in
  for (let u = 0.2 + r() * 0.1; u < 0.95; u += 2.9 / L + r() * 0.2) if (Math.abs(u - 0.5) > 0.12) { const p = in_(u, 0.12); tree(b, r, p[0], p[1], Y0, 1 + r() * 0.25); }
  for (let k = 0; k < 6; k++) { const p = in_(0.12 + r() * 0.76, 0.35 + r() * 0.55), q = 0.45 + r() * 0.5; b.cyl(p[0], p[1], y, y + q * 1.3, q, q * 0.4, 7, r() < 0.5 ? mix(of(BLOOMS), HEDGE, 0.3) : shade(HEDGE, 1 + r() * 0.3)); }
}
