// What the districts dress their streets with: things hung on a house, stood on a quay or strung over a canal.
// Everything here is only to look at: nothing to bump into, and none of it known to the game.
import { SLAB_TOP, slab } from '../layout.js';
import { regionStyle } from '../regions/index.js';
import { col, shade } from '../color.js';
import { IRON } from '../cell/palette.js';
import { fondamenta, bridgeOnEdge, campoSide, grandPiazzaAt } from '../cell/plan.js';

export { IRON, CORNICE as PALE } from '../cell/palette.js';
export const Y0 = SLAB_TOP;
export const TIMBER = col('#5a4030'), GOLD = col('#d9a93a');
export const pick = (list, r) => list[Math.floor(r() * list.length)];

/** the narrow canals this block sees to (those on its left and bottom sides), where a house stands on either bank:
 *  fn({ lo, hi: how far along it's clear, wall: (u, y) => the points on the two house fronts, clear(u) }) */
export function overCanals({ sides, gardenBy, f, ci, cj, x0, x1, z0, z1, cSide, piazza }, fn) {
  for (const s of [0, 2]) {
    const side = sides[s], [ni, nj] = s === 0 ? [ci - 1, cj] : [ci, cj - 1], back = s + 1;
    if (!side.canal || side.major || side.openBeyond || cSide === s || piazza || gardenBy[s]) continue;
    const n = slab(ni, nj);
    if (!n || regionStyle(ni, nj) || campoSide(ni, nj) === back || grandPiazzaAt(ni, nj)) continue;
    const g = fondamenta(ni, nj, back), br = bridgeOnEdge(side.axis, side.i, side.j);
    const lo = (s === 0 ? Math.max(z0, n.z0) : Math.max(x0, n.x0)) + 6, hi = (s === 0 ? Math.min(z1, n.z1) : Math.min(x1, n.x1)) - 6;
    if (hi - lo < 6) continue;
    fn({
      lo, hi, clear: (u) => !br || Math.abs(u - br.along) > 6,
      wall: (u, y) => (s === 0 ? [[x0 + f[s], y, u], [n.x1 - g, y, u]] : [[u, y, z0 + f[s]], [u, y, n.z1 - g]]),
    });
  }
}

/** a line sagging from a to b: at(t) is the point t of the way along it */
export function line(plain, [a, b], sag, color = IRON, r = 0.02) {
  const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  for (let k = 0; k < 8; k++) plain.rod(at(k / 8), at((k + 1) / 8), r, color);
  return at;
}

/** a piece of cloth from p to q, h m down (cloth: the swaying builder, the hem swings most) */
export function hang(cloth, p, q, h, color, phase) {
  const n = [-(q[2] - p[2]), 0, q[0] - p[0]];
  // (in three lengths, so a long one bends as it swings)
  for (let k = 0; k < 3; k++) {
    const a = (h * k) / 3, b = (h * (k + 1)) / 3, at = (v, d) => [v[0], v[1] - d, v[2]];
    cloth.quad(at(p, a), at(q, a), at(q, b), at(p, b), color, n, [[phase, a * 0.5], [phase, a * 0.5], [phase, b * 0.5], [phase, b * 0.5]]);
  }
}

/** a paper lantern hanging from p. (Its paper's well under full brightness: the street lamps' glow is turned up so far
 *  after dark that a full colour comes out white) */
export function lantern({ glow, plain }, [x, y, z], color, r = 0.17) {
  plain.box(x - 0.015, y - 0.16, z - 0.015, x + 0.015, y, z + 0.015, IRON, { noTop: true });
  glow.cyl(x, z, y - 0.36, y - 0.16, r, r * 0.6, 6, shade(color, 0.34));
  glow.cyl(x, z, y - 0.6, y - 0.36, r * 0.55, r, 6, shade(color, 0.26), { noTop: true });
}

/** on a house front from A to B, facing n: at(u, y, out) is u m along it, y up and `out` m off the wall */
export function onFront({ A, B, n }) {
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / len, uz = (B[1] - A[1]) / len;
  return { len, ux, uz, at: (u, y, out = 0) => [A[0] + ux * u + n[0] * out, y, A[1] + uz * u + n[1] * out] };
}

/** things stood against the houses along a quay, clear of its bridge, its campo and its doors: put(u, place) */
export function alongQuay({ P }, { s, dF, ua, ub, clearOf, inCampo }, r, gap, put) {
  if (dF < 2.4) return;
  for (let u = ua + 3 + r() * gap; u < ub - 4; u += gap * (0.7 + r() * 0.6)) {
    if (!clearOf(u - 2, 4) || inCampo(u - 2, 4)) continue;
    put((d, along = 0) => P(s, u + along, dF - d)); // (d m out from the wall)
  }
}

/** a barrel, a crate or a tub at [x, z] */
export const barrel = (b, [x, z], y = Y0, c = TIMBER) => { b.cyl(x, z, y, y + 0.45, 0.26, 0.32, 8, c, { noTop: true }); b.cyl(x, z, y + 0.45, y + 0.9, 0.32, 0.26, 8, shade(c, 1.1)); };
export const crate = (b, [x, z], y = Y0, c = col('#a07a48'), h = 0.34) => b.box(x - h, y, z - h, x + h, y + h * 1.7, z + h, c);
