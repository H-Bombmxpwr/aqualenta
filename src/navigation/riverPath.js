// Routes along the rivers that cut through the giant islands, for speed trials
// started in a giant island's lagoon. Same shape as PathFollower for the trial
// planner: shift() hands out the next waypoint, wps[0] peeks at the one after.
import { toGrid, toWorld } from '../world/layout.js';
import { hugeNear, shoreRadius } from '../world/islandLayout.js';

const STEP = 6;

function riverGrid(rv, t) {
  const off = rv.amp * Math.sin(t * rv.k + rv.ph);
  return [rv.px + rv.dx * t - rv.dz * off, rv.pz + rv.dz * t + rv.dx * off];
}
function riverPoint(rv, t) {
  return toWorld(...riverGrid(rv, t));
}
// where the river leaves the island at end (-1 or +1), plus `out` metres into the lake
function mouthT(isl, rv, end, out) {
  for (let t = end * isl.R * 1.5; Math.abs(t) > 0; t -= end * 5) {
    const [x, z] = riverGrid(rv, t);
    if (Math.hypot(x - isl.cx, z - isl.cz) < shoreRadius(isl, Math.atan2(z - isl.cz, x - isl.cx))) return t + end * out;
  }
  return end * isl.R;
}

export class RiverPlanner {
  /** a river run from the mouth nearest (x, z), or null if no giant island is close */
  static near(x, z, maxDist = 700) {
    const [gx, gz] = toGrid(x, z);
    let best = null;
    for (const isl of hugeNear(gx, gz))
      for (const rv of isl.rivers || [])
        for (const end of [-1, 1]) {
          const t = mouthT(isl, rv, end, 70);
          const [mx, mz] = riverPoint(rv, t);
          const d = Math.hypot(mx - x, mz - z);
          if (d < maxDist && (!best || d < best.d)) best = { d, isl, rv, t, dir: -end };
        }
    return best && new RiverPlanner(best.isl, best.rv, best.t, best.dir);
  }

  constructor(isl, rv, t, dir) {
    this.isl = isl;
    this.rv = rv;
    this.t = t;
    this.dir = dir;
    this.lo = mouthT(isl, rv, -1, 50);
    this.hi = mouthT(isl, rv, 1, 50);
    this.start = riverPoint(rv, t);
    this.wps = [this._peek()];
  }

  _advance() {
    this.t += this.dir * STEP;
    // out of the far mouth: turn round and run back up the river
    if (this.t > this.hi || this.t < this.lo) { this.dir = -this.dir; this.t += this.dir * STEP * 2; }
  }

  _peek() {
    const save = [this.t, this.dir];
    this._advance();
    const [x, z] = riverPoint(this.rv, this.t);
    [this.t, this.dir] = save;
    return { x, z, hw: this.rv.hw, node: false };
  }

  shift() {
    this._advance();
    const [x, z] = riverPoint(this.rv, this.t);
    this.wps = [this._peek()];
    return { x, z, hw: this.rv.hw, node: false };
  }
}
