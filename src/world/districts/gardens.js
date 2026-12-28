// The gardens: low pastel villas with walled gardens between them, trees leaning out over the water, flowers on the
// bridges, and the glass palm house.
import { col, shade, shades, mix } from '../color.js';
import { LEAVES, HEDGE, BLOOMS } from '../cell/palette.js';
import { tree } from '../cell/greenery.js';
import { Y0, PALE, pick, onFront, alongQuay } from './kit.js';

const WALLS = shades(['#f2e6c8', '#f0cfc4', '#dfe6cf', '#f4dcae', '#d5e2e4', '#efe9dc']);
const GLASS = col('#a9cfd2'), POT = col('#b0603e');

export default {
  kind: 'gardens', label: 'Garden district', blurb: 'Walled gardens, trees over the water and the glass palm house', sight: 'The palm house',
  walls: WALLS, bridge: 'iron', walled: true, // (walled gardens between its houses)
  far: { walls: shades(['#ecdfc4', '#e6cfc2', '#d8dfca', '#6f8f4e']), roof: col('#b9694c') },

  house(o, { w, canal, grand }, r) {
    if (canal && w > 5.4 && r() < (grand ? 0.2 : 0.34)) return { garden: true };
    return { ...o, color: pick(WALLS, r), floors: Math.min(grand ? 4 : 3, Math.max(2, o.floors - 2)), style: r() < 0.7 ? 1 : 3, ivy: 0.24, dress: canal && r() < 0.5 ? roses : null };
  },

  over() {}, // (nothing: its trees do that)

  /** boxes of flowers along both railings, spilling over */
  onBridge({ plain: b }, at, br, r) {
    for (const s of [-1, 1]) for (let a = -br.hw * 0.75; a <= br.hw * 0.75; a += 0.5) {
      const [x, y, z] = at(a, 0.86, s), c = r() < 0.7 ? pick(BLOOMS, r) : shade(HEDGE, 1.4);
      b.box(x - 0.15, y - 0.12, z - 0.15, x + 0.15, y + 0.06, z + 0.15, POT);
      b.cyl(x, z, y + 0.04, y + 0.2 + r() * 0.1, 0.2, 0.09, 6, c); b.cyl(x, z, y - 0.3 - r() * 0.22, y + 0.06, 0.03, 0.19, 5, mix(c, HEDGE, 0.55), { noTop: true });
    }
  },

  quay(B, Q, r) {
    const b = B.out.plain;
    alongQuay(B, Q, r, 9, (at) => {
      const c = pick(BLOOMS, r);
      for (let k = 0; k < 2; k++) { const [x, z] = at(0.42, k * 0.8); b.cyl(x, z, Y0, Y0 + 0.5, 0.2, 0.3, 7, POT); b.cyl(x, z, Y0 + 0.5, Y0 + 1.15 + k * 0.3, 0.42, 0.16, 7, k ? shade(HEDGE, 1.3) : mix(c, HEDGE, 0.25)); }
    });
  },

  /** the palm house: a long glass vault on iron ribs, with a dome in the middle and palms inside */
  landmark({ out: { plain: b } }, x, z, r) {
    const N = 8, arc = (t, q, h) => [Math.cos(t) * q, Y0 + 1.6 + Math.sin(t) * h];
    b.box(x - 6.4, Y0, z - 4.6, x + 6.4, Y0 + 1.6, z + 4.6, PALE);
    for (let i = 0; i < 6; i++) for (let k = 0; k < N; k++) {
      const x0 = x - 6 + i * 2, [p, y0] = arc((k / N) * Math.PI, 4.3, 5), [q, y1] = arc(((k + 1) / N) * Math.PI, 4.3, 5);
      b.quad([x0 + 0.08, y0, z + p], [x0 + 1.92, y0, z + p], [x0 + 1.92, y1, z + q], [x0 + 0.08, y1, z + q], shade(GLASS, 0.85 + ((i + k) % 3) * 0.1), [0, y0 + y1 - 2 * Y0 - 3.2, p + q]);
      b.rod([x0, y0, z + p], [x0, y1, z + q], 0.09, PALE);
    }
    for (const e of [-6, 6]) for (let k = 0; k < N; k++) { const [p, y0] = arc((k / N) * Math.PI, 4.3, 5), [q, y1] = arc(((k + 1) / N) * Math.PI, 4.3, 5); b.tri([x + e, Y0 + 1.6, z], [x + e, y0, z + p], [x + e, y1, z + q], shade(GLASS, 0.9), [e, 0, 0]); }
    b.cyl(x, z, Y0 + 1.6, Y0 + 7.5, 3.9, 3.9, 14, GLASS, { noTop: true }); b.cyl(x, z, Y0 + 7.5, Y0 + 7.9, 4.2, 4.2, 14, PALE);
    b.dome(x, z, Y0 + 7.9, 3.9, shade(GLASS, 1.08), 14, 5, 1.05);
    for (let k = 0; k < 14; k++) { const t = (k / 14) * 6.2832; for (let j = 0; j < 4; j++) { const a = (j / 5) * 1.5708, c = ((j + 1) / 5) * 1.5708, pt = (e) => [x + Math.cos(t) * Math.cos(e) * 3.98, Y0 + 7.9 + Math.sin(e) * 4.18, z + Math.sin(t) * Math.cos(e) * 3.98]; b.rod(pt(a), pt(c), 0.06, PALE); } }
    b.cyl(x, z, Y0 + 12, Y0 + 14.2, 0.25, 0.04, 6, PALE);
    for (const c of [-5.4, 5.4]) for (const a of [-4.5, 4.5]) tree(b, r, x + a, z + c, Y0, 0.7);
  },
};

/** roses trained up round the door and along under the windows */
function roses({ plain }, F, r) {
  const f = onFront(F), c = pick(BLOOMS, r), g = pick(LEAVES, r), u0 = f.len * (0.15 + r() * 0.3), y1 = Y0 + 3.3;
  plain.trim(() => {
    for (let k = 0; k < 84; k++) {
      const up = k < 26, u = up ? u0 + (r() - 0.5) * 0.5 : u0 + (r() - 0.2) * f.len * 0.45, y = up ? Y0 + (k / 26) * (y1 - Y0) : y1 + (r() - 0.5) * 0.7, q = 0.09 + r() * 0.11;
      if (u < 0.3 || u > f.len - 0.3) continue;
      const p = (a, b2, o) => f.at(u + a, y + b2, o);
      plain.quad(p(-q, 0, 0.12), p(0, -q, 0.28), p(q, 0, 0.12), p(0, q, 0.1), r() < 0.4 ? c : shade(g, 0.7 + r() * 0.6), [F.n[0], 0.4, F.n[1]]);
    }
  });
}
