// The painted village (after Burano): a small island of the city in its own
// lagoon. Low houses, two or three floors, each painted its own bright colour
// (pink beside blue beside green beside yellow), little canals, washing out
// everywhere, and in the middle a campo with a bell tower leaning well off
// true. Along the fondamenta: striped curtains and awnings over the doors,
// pots of geraniums, benches, and the odd lace-maker's stall.
import { hash } from '../../core/rng.js';
import { CELL, col, shade, mix, shades, STONE, WOOD, WOOD_DARK, canalFronts } from './kit.js';

const BRIGHT = shades(['#e8445a', '#3b7fd1', '#3fa86a', '#f2c230', '#e07a2e', '#9b5bc0', '#e86fa8', '#2fb5b5', '#d8463a', '#5aa0e0', '#8fc94a', '#f08a5d']);

export default {
  kind: 'paintedVillage', type: 'town', label: 'Painted village', group: 'Towns',
  names: ['Colorina Piccola', 'Tintarella', 'Borgo Pastello', 'Isola dei Colori', 'Casette Vive', 'Borgo Merletto'],
  size: (h) => { const town = 190 + h(3) * 70; return { town, ext: town + 270 }; },
  make(r) {
    r.heart = [Math.floor(r.cx / CELL), Math.floor(r.cz / CELL)];
  },
  major: () => 0, // no grand canals: it's all little rii
  style(r, ci, cj) {
    return {
      reg: r,
      color: (rng) => BRIGHT[Math.floor(rng() * BRIGHT.length)],
      floors: (rng) => 2 + Math.floor(rng() * 2),
      noSpecial: true,
      paintable: true, // (you can paint them yourself: attractions/housePaint.js)
      laundry: 0.9,
      heart: ci === r.heart[0] && cj === r.heart[1],
    };
  },
  buildBlock(out, r, ci, cj, sl, rng, quality, _building, fond) {
    if (quality > 0) fondamentaLife(out.plain, sl, fond, ci, cj);
    if (!(ci === r.heart[0] && cj === r.heart[1])) return;
    // the leaning campanile: a brick shaft tipped a few degrees, belfry and spire following it
    const x = (sl.x0 + sl.x1) / 2 + 6, z = (sl.z0 + sl.z1) / 2 + 4;
    const H = 34, lean = 0.075, la = hash(ci, cj, 9910) * 6.28;
    const top = (y) => [x + Math.cos(la) * lean * (y - 0.8), y, z + Math.sin(la) * lean * (y - 0.8)];
    const brick = col('#b8644a'), b = out.plain;
    b.box(x - 3.3, -0.5, z - 3.3, x + 3.3, 1.6, z + 3.3, STONE); // the plinth stays level
    b.rod(top(1.6), top(H - 6), 2.6, brick);
    b.rod(top(H - 6), top(H - 5.4), 2.95, STONE);
    // the belfry: four corner piers and open arches
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p0 = top(H - 5.4), p1 = top(H - 0.6);
      b.rod([p0[0] + a * 2.1, p0[1], p0[2] + c * 2.1], [p1[0] + a * 2.1, p1[1], p1[2] + c * 2.1], 0.5, brick);
    }
    b.rod(top(H - 0.6), top(H), 2.95, STONE);
    const t = top(H), t2 = top(H + 9);
    b.cyl(t[0], t[2], H, H + 0.1, 2.4, 2.4, 8, shade(brick, 0.8));
    b.rod([t[0], H, t[2]], [t2[0], H + 6, t2[2]], 1.2, col('#7f8f86'));
    b.rod([t2[0], H + 6, t2[2]], [t2[0] + Math.cos(la) * 0.3, H + 9, t2[2] + Math.sin(la) * 0.3], 0.35, col('#7f8f86'));
    out.obstacles.push({ g: [x, z], r: 3.4, a: 'stone' });
    out.landmark = 'leaning tower';
  },
  build() {},
  spots(r) {
    const out = [];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + r.h(5) * 6.28, d = r.town + 95;
      out.push({ g: [r.cx + Math.cos(a) * d, r.cz + Math.sin(a) * d], look: [r.cx, r.cz] });
    }
    return out;
  },
};

const WHITE = col('#f4f1ea'), POT = col('#b0553a'), LEAF = col('#4e7d3a');
const BLOOM = ['#e0304a', '#f2f2f2', '#f08fb0', '#e9e27a'].map(col);

// The village's doorsteps: every few doors a striped curtain-awning in the
// house's own loud colour, geraniums by the door, a bench, a lace stall.
function fondamentaLife(b, sl, fond, ci, cj) {
  canalFronts(sl, fond, ({ s, fond: w, n, P, lo, hi }) => {
    if (w < 2) return; // houses straight out of the water: nothing on their doorsteps
    const out = (p, k) => [p[0] + n[0] * k, p[1], p[2] + n[2] * k];
    for (let u = lo + 5, k = 0; u < hi - 5; u += 3.6, k++) {
      const h = hash(ci * 4 + s, k, 9930);
      if (h < 0.4) {
        // a striped awning over a door: canvas in four strips, white between
        const c = BRIGHT[Math.floor(hash(ci, cj * 7 + k, 9931) * BRIGHT.length)];
        for (let q = 0; q < 4; q++) {
          const u0 = u + q * 0.5, u1 = u0 + 0.5, cc = q % 2 ? WHITE : c;
          const a = P(u0, 2.95, w), bb = P(u1, 2.95, w), d = out(P(u1, 2.35, w), 1.2), e = out(P(u0, 2.35, w), 1.2);
          b.quad(a, bb, d, e, cc, [n[0] * 0.5, 0.85, n[2] * 0.5]);
          b.quad(e, d, bb, a, shade(cc, 0.75), [-n[0] * 0.5, -0.85, -n[2] * 0.5]);
        }
        // and the door curtain hanging below it
        b.quad(out(P(u + 0.3, 0.85, w), 0.06), out(P(u + 1.7, 0.85, w), 0.06), out(P(u + 1.7, 2.3, w), 0.06), out(P(u + 0.3, 2.3, w), 0.06), mix(c, WHITE, 0.45), n);
      } else if (h < 0.62) {
        // a pot of geraniums
        const p = out(P(u + 1, 0.8, w), 0.45);
        b.cyl(p[0], p[2], 0.8, 1.25, 0.24, 0.3, 6, POT);
        b.cyl(p[0], p[2], 1.25, 1.7, 0.36, 0.16, 6, mix(BLOOM[Math.floor(h * 97) % 4], LEAF, 0.3));
      } else if (h < 0.7) {
        // a bench against the wall
        const a = out(P(u, 0, w), 0.5), c2 = out(P(u + 1.8, 0, w), 0.5);
        const dx = c2[0] - a[0], dz = c2[2] - a[2], m = Math.hypot(dx, dz) || 1;
        b.obox((a[0] + c2[0]) / 2, (a[2] + c2[2]) / 2, dx / m, dz / m, 0.9, 0.22, 1.2, 1.3, WOOD);
        for (const t of [0.15, 0.85]) b.obox(a[0] + dx * t, a[2] + dz * t, dx / m, dz / m, 0.05, 0.18, 0.8, 1.2, WOOD_DARK);
      } else if (h < 0.73) {
        // a lace-maker's stall: a table under a white cloth, a parasol
        const p = out(P(u + 1.2, 0, w), 1.1);
        b.cyl(p[0], p[2], 0.8, 1.6, 0.7, 0.7, 6, WHITE);
        b.cyl(p[0], p[2], 1.6, 3.0, 0.04, 0.04, 4, WOOD_DARK);
        b.cyl(p[0], p[2], 2.9, 3.4, 1.3, 0.05, 8, BRIGHT[(k * 15) % BRIGHT.length]);
      }
    }
  });
}
