// The glassworks town (after Murano): an island of the city in its own
// lagoon, cut in two by one wide grand canal. Brick and ochre houses, and
// behind them the furnace halls: long brick sheds with tall chimneys whose
// mouths glow at night, furnace doors burning orange, and shop windows full of
// coloured glass along the grand canal. A lighthouse marks the canal's mouth.
// At the heart, on the grand canal, a great blue glass comet on a plinth;
// heaps of broken coloured glass (cullet) wait by the furnace doors.
import { hash, rngFrom } from '../../core/rng.js';
import * as LM from '../landmarks.js';
import { CELL, col, shade, mix, shades, STONE, sailingRound } from './kit.js';

const BRICKY = shades(['#b5523b', '#a8442f', '#c8603f', '#d9a55b', '#bf6a4a', '#e9c97a', '#c97b63', '#9c4a34', '#d98c5f']);
const GLASS = ['#3fb0e8', '#e8445a', '#5fd07a', '#f2c230', '#b06ae0', '#ff8c3a'].map(col);
const FIRE = col('#ff9a3c'), HALL = col('#9c4a34'), ROOF = col('#7a4030');

export default {
  kind: 'glassworks', type: 'town', label: 'Glassworks', group: 'Towns',
  names: ['Vetraria Nuova', 'Isola dei Vetrai', 'Soffiera Alta', 'Fornaci', 'Borgo del Vetro', 'Isola delle Perle'],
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
  buildBlock(out, r, ci, cj, sl, rng, quality, _building, fond) {
    const { plain, glow } = out;
    if (r.heartCell === undefined) r.heartCell = heartOf(r);
    if (ci === r.heartCell[0] && cj === r.heartCell[1]) comet(out, r, sl);
    // shop windows full of glass on the grand canal fronts, and here and
    // there down the side canals too
    for (let s = 0; s < 4; s++) {
      const side = sl.sides[s];
      const w = fond ? fond[s] : 3.4;
      if (!side.canal || (!side.major && w < 2)) continue;
      const vertical = s < 2, n = s === 0 ? -1 : s === 1 ? 1 : s === 2 ? -1 : 1;
      const d = (s === 0 ? sl.x0 : s === 1 ? sl.x1 : s === 2 ? sl.z0 : sl.z1) + (s === 0 || s === 2 ? w : -w) + n * 0.08;
      const lo = (vertical ? sl.z0 : sl.x0) + 4, hi = (vertical ? sl.z1 : sl.x1) - 4;
      for (let u = lo; u < hi - 2; u += 4.2) {
        if (hash(ci * 7 + s, Math.round(u), 9920) < (side.major ? 0.35 : 0.8)) continue;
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
    // heaps of cullet by the hall's ends, waiting to be melted down
    if (quality > 0) for (const e of [-1, 1]) {
      const u = e * (L + 3), p = along ? [cx + u, cz + W * 0.4] : [cx + W * 0.4, cz + u];
      for (let q = 0; q < 5; q++) {
        const c = GLASS[Math.floor(hash(ci * 3 + q, cj + e, 9925) * GLASS.length)];
        const a = q * 1.26 + e, rr2 = 1.4 - q * 0.15;
        plain.cyl(p[0] + Math.cos(a) * 1.2, p[1] + Math.sin(a) * 1.2, 0.8, 1.6 + rr2 * 0.6, rr2, 0.15, 5, mix(c, col('#ffffff'), 0.15));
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
  // sailboats round the glass island too
  ...sailingRound(),
  spots(r) {
    const line = r.l0 * CELL, c = r.axis === 0 ? r.cz : r.cx, out = [];
    for (const end of [-1, 1]) for (const k of [0.7, 0.55, 0.85]) {
      const a = c + end * r.town * k;
      out.push(r.axis === 0 ? { g: [line, a], look: [line, c] } : { g: [a, line], look: [c, line] });
    }
    return out;
  },
};

// the block at the town's heart, on the grand canal
function heartOf(r) {
  const c = Math.floor((r.axis === 0 ? r.cz : r.cx) / CELL);
  return r.axis === 0 ? [r.l0, c] : [c, r.l0];
}

// The glass comet: a burst of long blue and clear glass rays on a stone
// plinth, standing on the grand canal's quay.
function comet(out, r, sl) {
  const { plain, glow } = out;
  // on the quay of the side facing the grand canal
  const s = sl.sides.findIndex((d) => d.major);
  const mid = [(sl.x0 + sl.x1) / 2, (sl.z0 + sl.z1) / 2];
  const g = s === 0 ? [sl.x0 + 9, mid[1]] : s === 1 ? [sl.x1 - 9, mid[1]] : s === 2 ? [mid[0], sl.z0 + 9] : s === 3 ? [mid[0], sl.z1 - 9] : mid;
  const [x, z] = g, y = 6.5;
  plain.box(x - 2.2, 0.8, z - 2.2, x + 2.2, 2.2, z + 2.2, STONE);
  plain.cyl(x, z, 2.2, y - 1.2, 0.45, 0.3, 8, col('#2b2b2b'));
  const BLUE = [col('#2f7fe0'), col('#5fb7f2'), col('#bfe6ff'), col('#1f4fb0')];
  const rr = rngFrom(r.I, r.J, 9926);
  for (let k = 0; k < 26; k++) {
    // rays all round, the long ones streaming back as the comet's tail
    const th = rr() * Math.PI * 2, ph = (rr() - 0.5) * 1.8;
    const tail = k < 8, len = tail ? 5 + rr() * 3 : 1.6 + rr() * 1.8;
    const dx = Math.cos(th) * Math.cos(ph), dy = Math.sin(ph), dz = Math.sin(th) * Math.cos(ph);
    const tdx = tail ? -0.9 + dx * 0.3 : dx, tdy = tail ? 0.35 + dy * 0.3 : dy, tdz = tail ? dz * 0.3 : dz;
    plain.rod([x, y, z], [x + tdx * len, y + tdy * len, z + tdz * len], tail ? 0.16 : 0.12, BLUE[k % 4]);
  }
  glow.cyl(x, z, y - 0.6, y + 0.6, 0.6, 0.6, 8, col('#9fd8ff'));
  out.obstacles.push({ g, r: 2.6, a: 'stone' });
  out.landmark = 'glass comet';
}
