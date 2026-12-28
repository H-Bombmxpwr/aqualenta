// The old quarter: narrow brick houses propped apart by arches over the canals, wooden bays leaning out, ivy
// everywhere, and in the middle of it what's left of the old keep.
import { hash } from '../../core/rng.js';
import { col, shade, shades, mix } from '../color.js';
import { tree } from '../cell/greenery.js';
import { Y0, TIMBER, pick, onFront, alongQuay, barrel, overCanals } from './kit.js';

const WALLS = shades(['#a5634a', '#b0714f', '#9a5a44', '#c29468', '#a88660', '#8f5a48']);
const BRICK = col('#9c5a44'), MOSS = col('#55703a'), PANE = col('#3a4650');

export default {
  kind: 'oldQuarter', label: 'Old quarter', blurb: 'Leaning brick, ivy, and the ruined keep', sight: 'The old keep',
  walls: WALLS, ivy: 0.42, bridge: 'brick', far: { walls: shades(['#a5674e', '#b07a56', '#97604c']), roof: col('#94503c') },

  house: (o, { canal }, r) => ({ ...o, color: pick(WALLS, r), style: r() < 0.72 ? 3 : 1, floors: Math.min(6, o.floors), pilasters: false, ivy: 0.42, dress: canal && r() < 0.42 ? bay : null }),

  over(B, r) {
    overCanals(B, ({ lo, hi, clear, wall }) => {
      for (let u = lo + r() * 8; u < hi; u += 11 + r() * 12) {
        if (!clear(u) || r() < 0.35) continue;
        // a brick arch holding the two banks' houses apart
        const [a, b] = wall(u, 6.4), at = (t, y) => [a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t], along = a[0] === b[0] ? [0.3, 0] : [0, 0.3];
        const low = (t) => 5 + 1.15 * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)), N = 8, side = (p, k) => [p[0] + along[0] * k, p[1], p[2] + along[1] * k];
        for (let k = 0; k < N; k++) {
          const t = k / N, q = (k + 1) / N, p0 = at(t, low(t)), p1 = at(q, low(q)), t0 = at(t, 6.8), t1 = at(q, 6.8), c = shade(BRICK, 0.92 + (k % 2) * 0.1);
          for (const m of [-1, 1]) B.out.plain.quad(side(p0, m), side(p1, m), side(t1, m), side(t0, m), c, [along[0] * m, 0, along[1] * m]);
          B.out.plain.quad(side(p0, -1), side(p1, -1), side(p1, 1), side(p0, 1), shade(BRICK, 0.6), [0, -1, 0]);
          B.out.plain.quad(side(t0, -1), side(t1, -1), side(t1, 1), side(t0, 1), mix(BRICK, MOSS, 0.55), [0, 1, 0]);
        }
      }
    });
  },

  quay(B, Q, r) {
    const b = B.out.plain;
    alongQuay(B, Q, r, 14, (at) => {
      if (r() < 0.5) { barrel(b, at(0.4)); barrel(b, at(0.45, 0.7)); return; }
      for (let k = 0; k < 3; k++) for (let j = 0; j < 4 - k; j++) { const [x, z] = at(0.34, j * 0.3 + k * 0.15); b.box(x - 0.13, Y0 + k * 0.25, z - 0.13, x + 0.13, Y0 + k * 0.25 + 0.23, z + 0.13, shade(TIMBER, 1 + ((j + k) % 3) * 0.15)); } // firewood
    });
  },

  /** the keep: a round brick tower broken off at the top, a tree grown up out of it */
  landmark({ out: { plain: b } }, x, z, r) {
    const R = 5.8, N = 18, H = 36, top = (k) => H - 5 * Math.max(0, Math.sin((k / N) * 6.2832 + 0.7)) - 2.2 * hash(Math.round(x) + (k % N), 7, 9981);
    const p = (k, y, q = R) => { const t = (k / N) * 6.2832; return [x + Math.cos(t) * q, y, z + Math.sin(t) * q]; };
    for (let k = 0; k < N; k++) {
      const n = [Math.cos(((k + 0.5) / N) * 6.2832), 0, Math.sin(((k + 0.5) / N) * 6.2832)], y = top(k), foot = mix(BRICK, MOSS, 0.4);
      b.quad(p(k, Y0, R + 0.7), p(k + 1, Y0, R + 0.7), p(k + 1, Y0 + 4), p(k, Y0 + 4), [foot, foot, BRICK, BRICK], n);
      b.quad(p(k, Y0 + 4), p(k + 1, Y0 + 4), p(k + 1, y), p(k, y), shade(BRICK, 0.9 + (k % 3) * 0.07), n);
      b.quad(p(k, y, R - 1), p(k + 1, y, R - 1), p(k + 1, Y0 + 9, R - 1), p(k, Y0 + 9, R - 1), shade(BRICK, 0.7), [-n[0], 0, -n[2]]);
      b.quad(p(k, y), p(k + 1, y), p(k + 1, y, R - 1), p(k, y, R - 1), mix(BRICK, MOSS, 0.6), [0, 1, 0]);
      b.quad(p(k + 1, y), p(k + 1, y, R - 1), p(k + 1, top(k + 1), R - 1), p(k + 1, top(k + 1)), shade(BRICK, 0.8), [-n[2], 0, n[0]]);
      if (k % 4 === 1) for (const h of [8, 13]) { const m = p(k + 0.5, h, R - 0.05); b.obox(m[0], m[2], -n[2], n[0], 0.22, 0.12, h, h + 1.7, col('#1c1a18')); } // arrow slits
      if (r() < 0.5) { const m = p(k + 0.5, 0, R + 0.02), h = Y0 + 3 + r() * (y - 6); b.obox(m[0], m[2], -n[2], n[0], 0.95, 0.1, Y0 + 3.4, h, shade(MOSS, 0.8 + r() * 0.5)); }
    }
    b.cyl(x, z, Y0 + 8.6, Y0 + 9, R - 0.9, R - 0.9, N, MOSS);
    tree(b, r, x + 0.8, z - 0.6, Y0 + 9, 2);
  },
};

/** a wooden bay leaning out over the water on brackets */
function bay({ plain: b }, F, r) {
  const f = onFront(F), u = f.len * (0.3 + r() * 0.4), w = 1.15, y = Y0 + 3.9, h = 2.7, c = shade(TIMBER, 0.9 + r() * 0.6), m = f.at(u, 0, 0.45);
  b.obox(m[0], m[2], f.ux, f.uz, w, 0.5, y, y + h, c, { top: shade(c, 0.8) });
  b.obox(m[0], m[2], f.ux, f.uz, w + 0.12, 0.62, y + h, y + h + 0.14, shade(c, 0.7));
  const g = f.at(u, 0, 0.93);
  for (const k of [-0.72, 0, 0.72]) b.obox(g[0] + f.ux * k, g[2] + f.uz * k, f.ux, f.uz, 0.28, 0.05, y + 1.05, y + h - 0.35, PANE);
  b.quad(f.at(u - w, y, 0), f.at(u + w, y, 0), f.at(u + w, y, 0.95), f.at(u - w, y, 0.95), shade(c, 0.5), [0, -1, 0]);
  for (const k of [-w + 0.2, w - 0.2]) b.rod(f.at(u + k, y - 1, 0.02), f.at(u + k, y, 0.8), 0.07, shade(c, 0.8));
}
