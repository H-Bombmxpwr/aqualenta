// The merchants' district: tall stone palaces with arcades on the water and loggias over them, their houses' colours
// hung out in long banners, goods stacked along the quays, and the exchange's clock tower over it all.
import { col, shade, shades } from '../color.js';
import { Y0, GOLD, PALE, pick, onFront, hang, alongQuay, barrel, crate, overCanals, line } from './kit.js';

const WALLS = shades(['#ece3d2', '#e6d3b0', '#efdcc4', '#e3b9a0', '#d9c8a8', '#e8c9ad']);
const COLOURS = [['#24407a', '#d9a93a'], ['#8e1f2c', '#e8d9b0'], ['#1f5a4a', '#d9a93a'], ['#5a2a5e', '#e8d9b0']].map((p) => p.map(col));
const BALES = ['#c9b48a', '#b89a62', '#a8583a', '#4a6a8a'].map(col);

export default {
  kind: 'merchants', label: 'Merchants’ district', blurb: 'Stone palaces, arcades on the water and the exchange clock', sight: 'The Exchange',
  walls: WALLS, bridge: 'stone', far: { walls: shades(['#e8dcc6', '#dfcfae', '#e2c0a6']), roof: col('#b5624a') },

  house(o, { w, canal }, r) {
    const color = pick(WALLS, r);
    if (!canal || w < 6.5 || r() < 0.4) return { ...o, color, floors: Math.max(4, o.floors) };
    const k = r();
    return {
      ...o, color, floors: Math.max(5, o.floors), style: r() < 0.6 ? 2 : 1, roof: k < 0.35 ? 'balustrade' : k < 0.5 ? 'crenel' : undefined,
      arcade: r() < 0.7, loggia: r() < 0.65, rusticated: r() < 0.4, deepCornice: true, pilasters: true, dress: r() < 0.4 ? banners : null,
    };
  },

  over(B, r) {
    overCanals(B, ({ lo, hi, clear, wall }) => {
      const u = lo + r() * (hi - lo);
      if (r() > 0.45 || !clear(u)) return;
      const at = line(B.out.plain, wall(u, 9.5 + r() * 2), 0.9), pair = pick(COLOURS, r);
      for (let k = 1; k < 12; k++) { // pennants
        const p = at((k - 0.3) / 12), q = at((k + 0.3) / 12), m = at(k / 12), ph = r() * 6;
        B.out.cloth.tri(p, q, [m[0], m[1] - 0.8, m[2]], pair[k % 2], [-(q[2] - p[2]), 0, q[0] - p[0]], [[ph, 0], [ph, 0], [ph, 0.8]]);
      }
    });
  },

  quay(B, Q, r) {
    const b = B.out.plain;
    alongQuay(B, Q, r, 13, (at) => {
      const c = pick(BALES, r);
      crate(b, at(0.45), Y0, c, 0.4); crate(b, at(0.45, 0.85), Y0, shade(c, 0.9), 0.38); crate(b, at(0.5, 0.42), Y0 + 0.68, shade(c, 1.1), 0.34);
      if (r() < 0.6) { barrel(b, at(0.4, 1.7)); if (r() < 0.6) barrel(b, at(0.42, 2.35)); }
    });
  },

  /** the exchange: an arcaded hall, and its clock tower */
  landmark({ out: { plain: b } }, x, z, r) {
    const stone = PALE, H = 38, w = 3.1, trim = shade(PALE, 0.86);
    b.box(x - 5.5, Y0, z - 5.5, x + 5.5, Y0 + 8, z + 5.5, pick(WALLS, r)); b.box(x - 6, Y0 + 8, z - 6, x + 6, Y0 + 8.7, z + 6, stone, { bottom: true });
    for (let y = Y0 + 8.7, k = 0; y < H; y += 4.2, k++) b.box(x - w, y, z - w, x + w, Math.min(H, y + 3.9), z + w, k % 2 ? stone : shade(stone, 0.95)), b.box(x - w - 0.2, Math.min(H, y + 3.9), z - w - 0.2, x + w + 0.2, Math.min(H, y + 4.2), z + w + 0.2, trim, { bottom: true });
    // a dial on every face: blue, a gold ring and hands
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const cy = H - 4.4, disc = (rad, off, c) => { for (let k = 0; k < 16; k++) { const p = (a) => { const t = (a / 16) * 6.2832; return [x + nx * (w + off) + nz * Math.cos(t) * rad, cy + Math.sin(t) * rad, z + nz * (w + off) + nx * Math.cos(t) * rad]; }; b.tri([x + nx * (w + off), cy, z + nz * (w + off)], p(k), p(k + 1), c, [nx, 0, nz]); } };
      disc(2.35, 0.24, GOLD); disc(2.05, 0.28, col('#27437c'));
      const hand = (t, l, c) => b.rod([x + nx * (w + 0.34), cy, z + nz * (w + 0.34)], [x + nx * (w + 0.34) + nz * Math.sin(t) * l, cy + Math.cos(t) * l, z + nz * (w + 0.34) + nx * Math.sin(t) * l], 0.07, c);
      hand(0.9, 1.7, GOLD); hand(-1.1, 1.15, GOLD);
    }
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.box(x + a * 2.4 - 0.45, H, z + c * 2.4 - 0.45, x + a * 2.4 + 0.45, H + 4.2, z + c * 2.4 + 0.45, stone);
    b.cyl(x, z, H + 1.4, H + 3.2, 1.1, 0.7, 10, GOLD); // the bell
    b.box(x - 3.4, H + 4.2, z - 3.4, x + 3.4, H + 4.8, z + 3.4, trim, { bottom: true });
    b.cyl(x, z, H + 4.8, H + 11, 3.3, 0.15, 8, col('#6f8f86')); b.dome(x, z, H + 11, 0.55, GOLD, 8, 3, 1.6);
  },
};

/** two or three long banners from the second floor of a palace */
function banners({ cloth, plain }, F, r) {
  const f = onFront(F), [c, d] = pick(COLOURS, r), n = f.len > 9 ? 3 : 2, y = Math.min(F.top - 2, Y0 + 11.5);
  for (let k = 0; k < n; k++) {
    const u = (f.len * (k + 0.5)) / n, ph = r() * 6;
    plain.rod(f.at(u - 0.6, y, 0.55), f.at(u + 0.6, y, 0.55), 0.035, GOLD); plain.rod(f.at(u, y, 0), f.at(u, y, 0.55), 0.03, GOLD);
    hang(cloth, f.at(u - 0.5, y, 0.55), f.at(u + 0.5, y, 0.55), 4.2, k % 2 ? d : c, ph);
    hang(cloth, f.at(u - 0.16, y, 0.58), f.at(u + 0.16, y, 0.58), 3.9, k % 2 ? c : d, ph);
  }
}
