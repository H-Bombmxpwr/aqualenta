// The glassworks town (after Murano): an island of the city in its own
// lagoon, cut in two by one wide grand canal. Brick and ochre houses, and
// behind them the furnace halls: long brick sheds with tall chimneys whose
// mouths glow at night, furnace doors burning orange, and shop windows full of
// coloured glass along the grand canal. A lighthouse marks the canal's mouth.
import { hash, rngFrom } from '../../core/rng.js';
import * as LM from '../landmarks.js';
import { CELL, col, shade } from './kit.js';

const BRICKY = ['#b5523b', '#a8442f', '#c8603f', '#d9a55b', '#bf6a4a', '#e9c97a', '#c97b63', '#9c4a34', '#d98c5f'].map(col);
const GLASS = ['#3fb0e8', '#e8445a', '#5fd07a', '#f2c230', '#b06ae0', '#ff8c3a'].map(col);
const FIRE = col('#ff9a3c'), HALL = col('#9c4a34'), ROOF = col('#7a4030');

export default {
  kind: 'glassworks', type: 'town', label: 'Glassworks', group: 'Towns',
  names: ['Murano Nuova', 'Isola dei Vetrai', 'San Donato', 'Fornaci', 'Borgo del Vetro', 'Santo Stefano'],
  size: (h) => { const town = 300 + h(3) * 90; return { town, ext: town + 260 }; },
  make(r) {
    r.axis = r.h(4) < 0.5 ? 0 : 1;
    r.l0 = Math.round((r.axis === 0 ? r.cx : r.cz) / CELL);
  },
  major(r, axis, i, j) {
    return axis === r.axis && (axis === 0 ? i : j) === r.l0 ? 13 : 0;
  },
  style(r) {
    return {
      reg: r,
      color: (rng) => BRICKY[Math.floor(rng() * BRICKY.length)],
      floors: (rng, grand) => (grand ? 3 : 2) + Math.floor(rng() * 2),
      noSpecial: true,
    };
  },
  buildBlock(out, r, ci, cj, sl, rng) {
    const { plain, glow } = out;
    // shop windows full of glass on the grand canal fronts
    for (let s = 0; s < 4; s++) {
      const side = sl.sides[s];
      if (!side.major) continue;
      const vertical = s < 2, n = s === 0 ? -1 : s === 1 ? 1 : s === 2 ? -1 : 1;
      const d = (s === 0 ? sl.x0 : s === 1 ? sl.x1 : s === 2 ? sl.z0 : sl.z1) + (s === 0 || s === 2 ? 3.4 : -3.4) + n * 0.08;
      const lo = (vertical ? sl.z0 : sl.x0) + 4, hi = (vertical ? sl.z1 : sl.x1) - 4;
      for (let u = lo; u < hi - 2; u += 4.2) {
        if (hash(ci * 7 + s, Math.round(u), 9920) < 0.35) continue;
        const c = GLASS[Math.floor(hash(ci, Math.round(u), 9921) * GLASS.length)];
        const P = (uu, y) => (vertical ? [d, y, uu] : [uu, y, d]);
        glow.quad(P(u, 1.3), P(u + 2.4, 1.3), P(u + 2.4, 3.3), P(u, 3.3), shade(c, 0.85), vertical ? [n, 0, 0] : [0, 0, n]);
      }
    }
    // a furnace hall in most block interiors
    if (hash(ci, cj, 9922) > 0.65) return;
    const w = sl.x1 - sl.x0, h = sl.z1 - sl.z0;
    if (w < 40 || h < 40) return;
    const cx = (sl.x0 + sl.x1) / 2, cz = (sl.z0 + sl.z1) / 2;
    const along = w > h, L = (along ? w : h) / 2 - 16, W = Math.min(7, (along ? h : w) / 2 - 15);
    if (L < 8 || W < 4) return;
    const box = (u0, u1, v0, v1, y0, y1, c, o) => (along ? plain.box(cx + u0, y0, cz + v0, cx + u1, y1, cz + v1, c, o) : plain.box(cx + v0, y0, cz + u0, cx + v1, y1, cz + u1, c, o));
    box(-L, L, -W, W, 0.8, 7.5, HALL);
    for (const sg of [-1, 1]) {
      const a = along ? [[cx - L - 0.5, 7.5, cz + sg * (W + 0.5)], [cx + L + 0.5, 7.5, cz + sg * (W + 0.5)], [cx + L + 0.5, 10.5, cz], [cx - L - 0.5, 10.5, cz]]
        : [[cx + sg * (W + 0.5), 7.5, cz - L - 0.5], [cx + sg * (W + 0.5), 7.5, cz + L + 0.5], [cx, 10.5, cz + L + 0.5], [cx, 10.5, cz - L - 0.5]];
      plain.quad(...a, ROOF, along ? [0, 1, sg] : [sg, 1, 0]);
      // furnace doors glowing along the long walls
      for (let u = -L + 4; u < L - 2; u += 7) {
        const p = along ? [cx + u, cz + sg * (W + 0.05)] : [cx + sg * (W + 0.05), cz + u];
        glow.box(p[0] - (along ? 0.9 : 0.04), 0.9, p[1] - (along ? 0.04 : 0.9), p[0] + (along ? 0.9 : 0.04), 2.6, p[1] + (along ? 0.04 : 0.9), FIRE);
      }
    }
    // the chimneys: tall brick stacks with a glowing mouth
    const rr = rngFrom(ci, cj, 9923);
    for (const k of [-0.55, 0.45]) {
      const u = k * L, p = along ? [cx + u, cz] : [cx, cz + u], Hc = 20 + rr() * 9;
      plain.cyl(p[0], p[1], 7, Hc, 1.3, 0.9, 8, shade(HALL, 1.1));
      plain.cyl(p[0], p[1], Hc, Hc + 0.8, 1.15, 1.15, 8, col('#3a2a24'), { noTop: true });
      glow.cyl(p[0], p[1], Hc + 0.2, Hc + 0.6, 0.8, 0.8, 8, FIRE);
    }
  },
  build(out, r, ci, cj, quality) {
    // Murano's lighthouse at one mouth of the grand canal
    const c = r.axis === 0 ? r.cz : r.cx, line = r.l0 * CELL;
    const along = c - (r.town + 110);
    const g = r.axis === 0 ? [line + 45, along] : [along, line + 45];
    if (Math.floor(g[0] / CELL) !== ci || Math.floor(g[1] / CELL) !== cj) return;
    const { lamp, r: rad } = LM.lighthouse(out.plain, out.glow, rngFrom(ci, cj, 9924), g[0], g[1]);
    out.obstacles.push({ g, r: rad, a: 'stone' });
    out.lights.push({ g, y: lamp });
  },
  spots(r) {
    const line = r.l0 * CELL, c = r.axis === 0 ? r.cz : r.cx, out = [];
    for (const end of [-1, 1]) for (const k of [0.7, 0.55, 0.85]) {
      const a = c + end * r.town * k;
      out.push(r.axis === 0 ? { g: [line, a], look: [line, c] } : { g: [a, line], look: [c, line] });
    }
    return out;
  },
};
