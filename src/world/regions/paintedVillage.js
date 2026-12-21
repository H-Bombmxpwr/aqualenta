// The painted village (after Burano): a small island of the city in its own
// lagoon. Low houses, two or three floors, each painted its own bright colour
// (pink beside blue beside green beside yellow), little canals, washing out
// everywhere, and in the middle a campo with a bell tower leaning well off
// true.
import { hash } from '../../core/rng.js';
import { CELL, col, shade, STONE } from './kit.js';

const BRIGHT = ['#e8445a', '#3b7fd1', '#3fa86a', '#f2c230', '#e07a2e', '#9b5bc0', '#e86fa8', '#2fb5b5', '#d8463a', '#5aa0e0', '#8fc94a', '#f08a5d'].map(col);

export default {
  kind: 'paintedVillage', type: 'town', label: 'Painted village', group: 'Towns',
  names: ['Burano Piccola', 'Mazzorbetto', 'San Mauro', 'Isola dei Colori', 'Torcellina', 'Borgo Merletto'],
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
      laundry: 0.9,
      heart: ci === r.heart[0] && cj === r.heart[1],
    };
  },
  buildBlock(out, r, ci, cj, sl, rng) {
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
