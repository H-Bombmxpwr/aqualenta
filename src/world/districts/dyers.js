// The dyers' district: strong colours on every wall, long lengths of fresh-dyed cloth hung to dry over the canals and on
// racks up on the roofs, vats of colour along the quays, and the drying tower with the best of it.
import { col, shade, shades } from '../color.js';
import { Y0, TIMBER, pick, onFront, hang, alongQuay, overCanals, line } from './kit.js';

const WALLS = shades(['#3f6ea8', '#c8443a', '#d98a2a', '#7a4a8e', '#2f8a86', '#e0b23c', '#b8486e']);
const DYES = ['#1f4fa8', '#c8202e', '#e8a81e', '#6a2f8e', '#0f8a80', '#e0532a', '#d83a78', '#f2ead8'].map(col);

export default {
  kind: 'dyers', label: 'Dyers’ district', blurb: 'Fresh-dyed cloth hung out over the canals', sight: 'The drying tower',
  walls: WALLS, bridge: 'wood', far: { walls: shades(['#4a72a2', '#c0564a', '#cf9440', '#7d5a8c', '#4a8f8a']), roof: col('#a9573f') },

  house: (o, { canal }, r) => ({ ...o, color: pick(WALLS, r), floors: Math.min(5, Math.max(3, o.floors)), dress: canal && r() < 0.45 ? skeins : r() < 0.5 ? rack : null }),

  over(B, r) {
    overCanals(B, ({ lo, hi, clear, wall }) => {
      for (let u = lo + r() * 5; u < hi; u += 7 + r() * 9) {
        if (!clear(u)) continue;
        const at = line(B.out.plain, wall(u, 9.4 + r() * 1.6), 0.7);
        for (let t = 0.12 + r() * 0.08; t < 0.8;) {
          const w = 0.13 + r() * 0.1;
          hang(B.out.cloth, at(t), at(t + w), 2.2 + r() * 1.6, pick(DYES, r), r() * 6);
          t += w + 0.03 + r() * 0.08;
        }
      }
    });
  },

  quay(B, Q, r) {
    const b = B.out.plain;
    alongQuay(B, Q, r, 12, (at) => {
      for (let k = 0; k < 2 + Math.floor(r() * 2); k++) { // vats
        const [x, z] = at(0.62, k * 1.25);
        b.cyl(x, z, Y0, Y0 + 0.85, 0.5, 0.56, 9, TIMBER, { noTop: true }); b.cyl(x, z, Y0 + 0.4, Y0 + 0.48, 0.57, 0.57, 9, col('#2b2b2b'), { noTop: true });
        b.cyl(x, z, Y0 + 0.7, Y0 + 0.74, 0.5, 0.5, 9, pick(DYES, r));
      }
    });
  },

  /** the drying tower: four tall posts, a floor every few metres, and the cloth let down between them */
  landmark({ out: { plain: b, cloth } }, x, z, r) {
    const H = 42, w = 4;
    b.box(x - 5.2, Y0, z - 5.2, x + 5.2, Y0 + 5, z + 5.2, col('#8a4a34')); b.box(x - 5.5, Y0 + 5, z - 5.5, x + 5.5, Y0 + 5.4, z + 5.5, TIMBER, { bottom: true });
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.box(x + a * w - 0.24, Y0 + 5, z + c * w - 0.24, x + a * w + 0.24, H, z + c * w + 0.24, TIMBER);
    for (let y = Y0 + 11; y <= H; y += 6) {
      b.box(x - w - 0.5, y, z - w - 0.5, x + w + 0.5, y + 0.25, z + w + 0.5, shade(TIMBER, 1.25), { bottom: true });
      for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) {
        b.rod([x + ax * w, y - 5.8, z + az * w], [x + bx * w, y, z + bz * w], 0.1, TIMBER);
        for (let k = 0; k < 4; k++) if (r() < 0.8) {
          const p = (t) => [x + (ax + (bx - ax) * t) * (w + 0.45), y, z + (az + (bz - az) * t) * (w + 0.45)];
          hang(cloth, p(0.05 + k * 0.23), p(0.25 + k * 0.23), 3.6 + r() * 2, pick(DYES, r), r() * 6);
        }
      }
    }
    b.cyl(x, z, H + 0.2, H + 4.5, 6.2, 0.2, 4, col('#9a4a34'));
  },
};

/** hanks of wool on a rail under the windows */
function skeins({ plain, cloth }, F, r) {
  const f = onFront(F), y = Y0 + 6.3, a = f.len * 0.12, b = f.len * 0.88;
  plain.rod(f.at(a, y, 0.5), f.at(b, y, 0.5), 0.04, TIMBER);
  for (const u of [a, b]) plain.rod(f.at(u, y, 0), f.at(u, y, 0.5), 0.04, TIMBER);
  for (let u = a + 0.2; u < b - 0.4; u += 0.55 + r() * 0.3) hang(cloth, f.at(u, y, 0.5), f.at(u + 0.34, y, 0.5), 1 + r() * 0.7, pick(DYES, r), u);
}

/** a drying rack standing on the roof */
function rack({ plain, cloth }, { c, top }, r) {
  const x = (c[0][0] + c[2][0]) / 2, z = (c[0][1] + c[2][1]) / 2, y = top + 4.6, turn = r() < 0.5, at = (a, b) => (turn ? [x + a, y, z + b] : [x + b, y, z + a]);
  for (const b of [-1.1, 1.1]) {
    const p = at(-2, b), q = at(2, b);
    plain.rod(p, q, 0.05, TIMBER);
    for (const e of [p, q]) plain.rod([e[0], top, e[2]], e, 0.06, TIMBER);
    for (let k = 0; k < 3; k++) hang(cloth, at(-1.9 + k * 1.3, b), at(-0.8 + k * 1.3, b), 1.9 + r(), pick(DYES, r), r() * 6);
  }
}
