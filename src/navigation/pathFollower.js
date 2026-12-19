// Follows the canal graph: produces a stream of world-space waypoints along
// canal edges (with a lane offset to keep right) and picks a new direction at
// every junction. Shared by the player's autopilot and AI traffic.
import {
  S, toWorld, toGrid, nodeNeighbors, edgeBetween, edgeHW, edgeMajor, nearestEdge,
} from '../world/layout.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class PathFollower {
  /**
   * @param {object} o
   * @param {(hw:number, major:boolean)=>number} o.lane lane offset (m, + = right)
   * @param {()=>number} [o.random]
   * @param {number} [o.straightBias] weight for going straight at junctions
   */
  constructor(o = {}) {
    this.lane = o.lane || ((hw) => hw * 0.3);
    this.random = o.random || Math.random;
    this.straightBias = o.straightBias ?? 1.8;
    this.allow = o.allow || null; // optional (fromNode, toNode) => boolean edge filter
    this.wps = []; // {x, z, node?:bool, turn, hw}
    this.prev = null;
    this.cur = null;
  }

  // Attach to the nearest canal, heading roughly along `heading`.
  startNear(x, z, heading) {
    const [gx, gz] = toGrid(x, z);
    const e = nearestEdge(gx, gz);
    if (!e) return false;
    const [ax, az] = toWorld(e.a[0] * S, e.a[1] * S);
    const [bx, bz] = toWorld(e.b[0] * S, e.b[1] * S);
    const dirAB = Math.atan2(bx - ax, bz - az);
    const forward = Math.abs(wrap(dirAB - heading)) < Math.PI / 2;
    const [from, to] = forward ? [e.a, e.b] : [e.b, e.a];
    const t = forward ? e.t : 1 - e.t;
    this.startEdge(from, to, t);
    return true;
  }

  startEdge(a, b, t = 0) {
    this.prev = a;
    this.cur = b;
    this.wps = [];
    this._pushEdge(a, b, t);
    this._extend();
  }

  _pushEdge(a, b, tStart) {
    const [axis, i, j] = edgeBetween(a, b);
    const hw = edgeHW(axis, i, j);
    const off = this.lane(hw, edgeMajor(axis, i, j));
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const rx = -dz, rz = dx; // right of travel (grid space)
    for (const t of [0.25, 0.5, 0.75]) {
      if (t <= tStart + 0.05) continue;
      const gx = (a[0] + dx * t) * S + rx * off, gz = (a[1] + dz * t) * S + rz * off;
      const [x, z] = toWorld(gx, gz);
      this.wps.push({ x, z, hw, turn: 0 });
    }
    this._lastDir = [dx, dz];
    this._lastOff = off;
    this._lastHw = hw;
  }

  _chooseNext(from, at) {
    let nb = nodeNeighbors(at[0], at[1]).filter((n) => n[0] !== from[0] || n[1] !== from[1]);
    if (this.allow) {
      const ok = nb.filter((n) => this.allow(at, n));
      nb = ok.length ? ok : this.allow(at, from) ? [] : nb;
    }
    if (!nb.length) return from; // dead end: turn around
    const dx = at[0] - from[0], dz = at[1] - from[1];
    const weights = nb.map((n) => ((n[0] - at[0]) === dx && (n[1] - at[1]) === dz ? this.straightBias : 1));
    let r = this.random() * weights.reduce((s, w) => s + w, 0);
    for (let k = 0; k < nb.length; k++) {
      r -= weights[k];
      if (r <= 0) return nb[k];
    }
    return nb[nb.length - 1];
  }

  _extend() {
    while (this.wps.length < 8) {
      const next = this._chooseNext(this.prev, this.cur);
      // node waypoint, offset by the average of incoming and outgoing right vectors
      const [inx, inz] = this._lastDir;
      const outx = next[0] - this.cur[0], outz = next[1] - this.cur[1];
      const [axis, i, j] = edgeBetween(this.cur, next);
      const hwOut = edgeHW(axis, i, j);
      const offOut = this.lane(hwOut, edgeMajor(axis, i, j));
      const turn = Math.abs(wrap(Math.atan2(outx, outz) - Math.atan2(inx, inz)));
      const k = turn > 0.1 ? 0.6 : 1;
      const gx = this.cur[0] * S + (-inz * this._lastOff + -outz * offOut) * 0.5 * k;
      const gz = this.cur[1] * S + (inx * this._lastOff + outx * offOut) * 0.5 * k;
      const [x, z] = toWorld(gx, gz);
      this.wps.push({ x, z, hw: Math.min(this._lastHw, hwOut), turn, node: true });
      this.prev = this.cur;
      this.cur = next;
      this._pushEdge(this.prev, this.cur, 0);
    }
  }

  // Pop the next waypoint (extending the path as needed). Used for route planning.
  shift() {
    const w = this.wps.shift();
    this._extend();
    return w;
  }

  // Advance past reached waypoints; returns the current target.
  update(x, z) {
    let guard = 0;
    while (this.wps.length > 1 && guard++ < 4) {
      const w = this.wps[0], n = this.wps[1];
      const d = Math.hypot(w.x - x, w.z - z);
      // passed if within radius or beyond the waypoint along the path
      const px = n.x - w.x, pz = n.z - w.z;
      const beyond = (x - w.x) * px + (z - w.z) * pz > 0;
      // junction waypoints must really be reached, or boats cut the corner
      // into the buildings; ordinary ones may also be passed alongside
      const reached = w.node ? d < Math.max(3.5, Math.min(7, w.hw)) || (beyond && d < 9) : d < 4.5 || beyond;
      if (reached) this.wps.shift();
      else break;
    }
    this._extend();
    return this.wps[0];
  }

  // Look a distance ahead along the path for upcoming turns: returns {turn, dist, hw}
  upcoming(x, z, range = 30) {
    let px = x, pz = z, acc = 0, worst = 0, hw = 99, dist = range;
    for (const w of this.wps) {
      acc += Math.hypot(w.x - px, w.z - pz);
      if (acc > range) break;
      hw = Math.min(hw, w.hw);
      if (w.node && w.turn > worst) { worst = w.turn; dist = acc; }
      px = w.x; pz = w.z;
    }
    return { turn: worst, dist, hw };
  }

  // Point roughly `ahead` metres along the path (used by cinematic camera)
  pointAhead(x, z, ahead) {
    let px = x, pz = z, acc = 0;
    for (const w of this.wps) {
      const d = Math.hypot(w.x - px, w.z - pz);
      if (acc + d >= ahead) {
        const t = (ahead - acc) / d;
        return { x: px + (w.x - px) * t, z: pz + (w.z - pz) * t };
      }
      acc += d; px = w.x; pz = w.z;
    }
    return { x: px, z: pz };
  }
}

// Steering helper: input steer [-1,1] to head toward (tx,tz).
export function steerToward(boat, tx, tz) {
  const desired = Math.atan2(tx - boat.x, tz - boat.z);
  const err = wrap(desired - boat.heading);
  return { steer: Math.max(-1, Math.min(1, -err * 2.2 + boat.yawRate * 0.25)), err };
}
