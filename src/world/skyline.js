// Which blocks of the city are hidden behind nearer houses. Down on a canal most of the city is: the houses beside you
// stand higher than everything behind them. The houses' walls are drawn, nearest first, into a skyline all the way round
// the eye (for each direction, how steeply you must look up to see over them), and a block that nowhere reaches above
// the skyline in front of it can't be seen.
//
// It always errs towards drawing: a wall counts only for directions it fills completely, a little further off than it is,
// and only for blocks wholly beyond it. So it can be asked afresh for every picture, and nothing ever pops into view.

const BINS = 1024, TAU = Math.PI * 2, W = TAU / BINS;
const RING = 4, RINGS = 40; // m: walls are sorted by distance into rings this wide, out to 160 m (further ones hide hardly anything more)
const BOW = 0.5; // m a wall may bow away from the straight line between its corners, as the canals bend (layout.js: warp)
const NONE = -Infinity;
const COS = Float64Array.from({ length: BINS + 1 }, (_, k) => Math.cos(k * W));
const SIN = Float64Array.from({ length: BINS + 1 }, (_, k) => Math.sin(k * W));

export const WALL = 5; // numbers to a wall in a block's list: ax, az, bx, bz, top (outside is on the left, going from a to b)

export class Skyline {
  constructor() {
    this.slope = new Float64Array(BINS); // how steeply you must look up (rise over run) to see past what's there
    // a direction two neighbours fill between them: how far the one on the near side of it reaches, and the other
    this.upTo = new Float64Array(BINS); this.upToS = new Float64Array(BINS);
    this.from = new Float64Array(BINS); this.fromS = new Float64Array(BINS);
    this.rings = Array.from({ length: RINGS }, () => []);
    this.order = [];
  }

  /**
   * @param eye { x, y, z } where it's seen from
   * @param blocks things with `box` [x0, y0, z0, x1, y1, z1] and `walls` (a flat list, WALL numbers each)
   * @param seen called with (block, whether it may be seen) for each
   */
  look(eye, blocks, seen) {
    const { x, y, z } = eye, { rings, order, slope } = this;
    slope.fill(NONE); this.upTo.fill(-1); this.from.fill(BINS + 1);
    for (const r of rings) r.length = 0;
    order.length = 0;
    for (const b of blocks) {
      const [x0, , z0, x1, , z1] = b.box;
      b.near = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
      order.push(b);
      const w = b.walls;
      if (b.near > RING * RINGS) continue;
      for (let i = 0; i < w.length; i += WALL) {
        const ax = w[i] - x, az = w[i + 1] - z, bx = w[i + 2] - x, bz = w[i + 3] - z;
        if (ax * bz - az * bx <= 0.01) continue; // (seen from inside, or edge on)
        const ring = Math.ceil(Math.sqrt(Math.max(ax * ax + az * az, bx * bx + bz * bz)) / RING);
        if (ring < RINGS) rings[ring].push(ax, az, bx, bz, w[i + 4] - y);
      }
    }
    order.sort((a, b) => a.near - b.near);
    let ring = 0;
    for (const b of order) {
      for (; ring < RINGS && ring * RING <= b.near; ring++) {
        const r = rings[ring];
        for (let i = 0; i < r.length; i += WALL) this._wall(r[i], r[i + 1], r[i + 2], r[i + 3], r[i + 4]);
      }
      seen(b, b.near < 1 || this._shows(b, x, y, z));
    }
  }

  /** raise the skyline by a wall from a to b (from the eye), its top h above the eye */
  _wall(ax, az, bx, bz, h) {
    const lo = angle(ax, az), wide = turn(angle(bx, bz) - lo), hi = lo + wide; // (seen from outside, b is always further round)
    const dx = bx - ax, dz = bz - az, p = ax * dz - az * dx;
    const k0 = Math.floor(lo), k1 = Math.floor(hi);
    if (k0 === k1) return; // (too narrow to fill a direction)
    // the slope over it at direction k's edge. Looking down on it, its nearest point, whichever way you look
    const over = h > 0 ? (d) => h / (d + BOW) : null, down = h > 0 ? 0 : h / Math.max(0.1, p / Math.hypot(dx, dz) - BOW);
    const at = (k) => { const q = k & (BINS - 1); return p / (COS[q] * dz - SIN[q] * dx); };
    let s = over ? Math.min(over(Math.hypot(ax, az)), over(at(k0 + 1))) : down;
    this._from(k0 & (BINS - 1), lo - k0, s);
    let d = over ? at(k0 + 1) : 0;
    for (let k = k0 + 1; k < k1; k++) {
      let v = down;
      if (over) { const e = at(k + 1); v = over(Math.max(d, e)); d = e; }
      const q = k & (BINS - 1);
      if (v > this.slope[q]) this.slope[q] = v;
    }
    s = over ? Math.min(over(Math.hypot(bx, bz)), over(d)) : down;
    this._upTo(k1 & (BINS - 1), hi - k1, s);
  }

  // a wall that fills only the end of a direction (from `t` on), or only its start (up to `t`): with a neighbour that
  // fills the rest, the two together hide what's behind
  _from(q, t, s) {
    this.from[q] = t; this.fromS[q] = s;
    if (this.upTo[q] >= t - 1e-3) this.slope[q] = Math.max(this.slope[q], Math.min(s, this.upToS[q]));
  }
  _upTo(q, t, s) {
    this.upTo[q] = t; this.upToS[q] = s;
    if (this.from[q] <= t + 1e-3) this.slope[q] = Math.max(this.slope[q], Math.min(s, this.fromS[q]));
  }

  /** does any of block b's box stand above the skyline? */
  _shows(b, x, y, z) {
    const [x0, , z0, x1, top, z1] = b.box, X0 = x0 - x, X1 = x1 - x, Z0 = z0 - z, Z1 = z1 - z;
    const mid = angle((X0 + X1) / 2, (Z0 + Z1) / 2);
    let lo = 0, hi = 0, far = 0;
    for (let k = 0; k < 4; k++) {
      const cx = k & 1 ? X1 : X0, cz = k & 2 ? Z1 : Z0;
      let t = turn(angle(cx, cz) - mid);
      if (t > BINS / 2) t -= BINS;
      if (t < lo) lo = t; else if (t > hi) hi = t;
      far = Math.max(far, Math.hypot(cx, cz));
    }
    const s = (top - y) / (top > y ? b.near : far);
    for (let k = Math.floor(mid + lo), end = Math.floor(mid + hi); k <= end; k++) if (this.slope[k & (BINS - 1)] <= s) return true;
    return false;
  }
}

/** the direction of (x, z), 0 .. BINS */
const angle = (x, z) => { const a = Math.atan2(z, x); return (a < 0 ? a + TAU : a) / W; };
/** a difference of directions, brought into 0 .. BINS */
const turn = (t) => (t < 0 ? t + BINS : t >= BINS ? t - BINS : t);

/** a house's outer walls as skyline walls, onto `list`: c its corners in the world, going either way round; `skip(k)`
 *  true for a side that stands against a neighbour at least as tall */
export function houseWalls(list, c, top, skip = () => false) {
  let area = 0;
  for (let k = 0; k < c.length; k++) { const a = c[k], b = c[(k + 1) % c.length]; area += a[0] * b[1] - a[1] * b[0]; }
  for (let k = 0; k < c.length; k++) {
    if (skip(k)) continue;
    const a = c[k], b = c[(k + 1) % c.length];
    // seen from outside, a wall runs from a to b the way angles grow
    if (area < 0) list.push(a[0], a[1], b[0], b[1], top); else list.push(b[0], b[1], a[0], a[1], top);
  }
}
