// The lantern district, best after dark: deep-coloured houses, paper lanterns strung over every small canal and hung
// from the walls, food stalls on the quays, and the lantern tower lit from inside, floor by floor.
import { col, shade, shades } from '../color.js';
import { Y0, IRON, GOLD, pick, onFront, lantern, alongQuay, overCanals, line } from './kit.js';

const WALLS = shades(['#2f5a62', '#5a3452', '#3c4470', '#7a3440', '#4a5a4a', '#8a5a34']);
const LIGHTS = ['#ffb43c', '#ff7a22', '#ff3a1e', '#ffb43c', '#3ad8b4'].map(col);
const AWNING = [['#8e1f2c', '#e8d9b0'], ['#1f5a62', '#e8d9b0'], ['#5a2a5e', '#d9a93a']].map((p) => p.map(col)), ROOF = col('#3a4a50');

export default {
  kind: 'lanterns', label: 'Lantern district', blurb: 'Paper lanterns over the water: come after dark', sight: 'The lantern tower',
  walls: WALLS, bridge: 'stone', far: { walls: shades(['#4a6a70', '#6a4a62', '#4e5678', '#7c4a50']), roof: col('#8a4a3c') },

  house: (o, { canal }, r) => ({ ...o, color: pick(WALLS, r), style: r() < 0.4 ? 2 : 1, floors: Math.min(6, o.floors), dress: canal && r() < 0.6 ? lights : null }),

  over(B, r) {
    overCanals(B, ({ lo, hi, clear, wall }) => {
      for (let u = lo + r() * 4; u < hi; u += 6 + r() * 7) {
        if (!clear(u)) continue;
        const ends = wall(u, 6.6 + r() * 2.4), at = line(B.out.plain, ends, 0.8), n = Math.max(4, Math.round(Math.hypot(ends[1][0] - ends[0][0], ends[1][2] - ends[0][2]) / 1.5)), first = Math.floor(r() * 5);
        for (let k = 1; k < n; k++) lantern(B.out, at(k / n), LIGHTS[(first + k) % 5], 0.2);
      }
    });
  },

  /** a lantern on a tall post at each corner, and a string of them from post to post */
  onBridge(out, at, br, r) {
    for (const s of [-1, 1]) {
      const ends = [-1, 1].map((e) => at(e * br.hw * 0.9, 0, s));
      for (const p of ends) out.plain.rod(p, [p[0], p[1] + 3.1, p[2]], 0.06, IRON);
      const mid = at(0, 3, s)[1], on = line(out.plain, ends.map((p) => [p[0], Math.max(mid, p[1] + 3.1), p[2]]), 0.45), n = Math.max(3, Math.round(br.hw * 1.3));
      for (const p of ends) if (mid > p[1] + 3.1) out.plain.rod([p[0], p[1] + 3.1, p[2]], [p[0], mid, p[2]], 0.06, IRON);
      for (let k = 0; k <= n; k++) lantern(out, on(k / n), pick(LIGHTS, r), 0.16);
    }
  },

  quay(B, Q, r) {
    const { plain: b } = B.out;
    alongQuay(B, Q, r, 13, (at) => {
      // a stall: a counter, a striped awning over it and lanterns along that
      const [c, d] = pick(AWNING, r), box = (a0, a1, d0, d1, y0, y1, k) => { const p = at(d0, a0), q = at(d1, a1); b.box(Math.min(p[0], q[0]), y0, Math.min(p[1], q[1]), Math.max(p[0], q[0]), y1, Math.max(p[1], q[1]), k, { bottom: true }); };
      box(-1.3, 1.3, 0.35, 1, Y0, Y0 + 0.95, col('#6b4a30')); box(-1.36, 1.36, 0.3, 1.08, Y0 + 0.95, Y0 + 1.02, col('#a07a48'));
      for (let k = 0; k < 6; k++) box(-1.5 + k * 0.5, -1 + k * 0.5, 0.05, 1.45, Y0 + 2.25, Y0 + 2.33, k % 2 ? c : d);
      for (const a of [-1.4, 1.4]) box(a - 0.04, a + 0.04, 1.3, 1.38, Y0, Y0 + 2.25, IRON);
      for (const a of [-0.9, 0, 0.9]) { const p = at(1.4, a); lantern(B.out, [p[0], Y0 + 2.25, p[1]], pick(LIGHTS, r), 0.15); }
    });
  },

  /** the lantern tower: eight sides, five tall floors of lit paper under spreading eaves */
  landmark({ out }, x, z) {
    const { plain: b, glow } = out;
    b.cyl(x, z, Y0, Y0 + 1.4, 6.4, 6.1, 8, col('#8a8478'));
    let y = Y0 + 1.4;
    for (let k = 0; k < 5; k++) {
      const q = 4.8 - k * 0.55, h = 6 - k * 0.25;
      b.cyl(x, z, y, y + 0.9, q, q, 8, WALLS[k % 2 ? 40 : 5]);
      glow.cyl(x, z, y + 0.9, y + h - 0.5, q - 0.12, q - 0.12, 8, shade(LIGHTS[k % 2], 0.2), { noTop: true });
      for (let a = 0; a < 8; a++) { const t = (a / 8) * 6.2832, px = x + Math.cos(t) * q, pz = z + Math.sin(t) * q; b.rod([px, y + 0.9, pz], [px, y + h, pz], 0.13, col('#3a2420')); }
      b.cyl(x, z, y + h - 0.5, y + h, q, q, 8, WALLS[k % 2 ? 40 : 5]);
      b.cyl(x, z, y + h, y + h + 1, q + 1.5, q - 0.4, 8, ROOF); b.cyl(x, z, y + h - 0.1, y + h, q + 1.5, q + 1.5, 8, GOLD);
      for (let a = 0; a < 8; a++) { const t = (a / 8) * 6.2832; lantern(out, [x + Math.cos(t) * (q + 1.35), y + h - 0.1, z + Math.sin(t) * (q + 1.35)], LIGHTS[(a + k) % 5], 0.2); }
      y += h + 0.8;
    }
    b.cyl(x, z, y, y + 3.4, 1.7, 0.1, 8, ROOF); b.cyl(x, z, y + 3.2, y + 5, 0.16, 0.03, 6, GOLD);
  },
};

/** lanterns on brackets along a house front */
function lights(out, F, r) {
  const f = onFront(F), n = Math.max(2, Math.round(f.len / 3.2)), y = Y0 + 3.4;
  for (let k = 0; k < n; k++) {
    if (r() < 0.25) continue;
    const u = (f.len * (k + 0.5)) / n + 1, p = f.at(Math.min(f.len - 0.4, u), y, 0.6);
    out.plain.rod(f.at(Math.min(f.len - 0.4, u), y, 0), p, 0.03, IRON);
    lantern(out, p, pick(LIGHTS, r));
  }
}
