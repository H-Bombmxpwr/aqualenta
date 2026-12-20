// A smooth route along the canal network for one boat.
//
// It wanders the canal graph (choosing a new direction at each junction, as
// PathFollower does) but turns that into a dense polyline the boat can follow
// continuously: each canal is a straight lane (kept to the right) in grid
// space, and each junction turn is a rounded corner sized so this boat's hull
// clears the inside corner. Points are warped into world space, so the route
// bends with the canals.
//
// The pilot asks it for: where along the route the boat is (projection), a
// carrot point some distance ahead, and how fast it may go given the bends
// ahead (see speedLimit).
import {
  S, toWorld, toGrid, nodeNeighbors, edgeBetween, edgeHW, edgeMajor, nearestEdge, edgeAdjCells, cellOpen, sdfWorld,
} from '../world/layout.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const STEP = 6; // m between route points on straights (grid space)
const AHEAD = 220; // m of route kept ahead of the boat

/** canal info for the edge a->b: half width, major, open (lake on both sides) */
export function edgeInfo(a, b) {
  const [axis, i, j] = edgeBetween(a, b);
  const [ca, cb] = edgeAdjCells(axis, i, j);
  const oa = cellOpen(ca[0], ca[1]), ob = cellOpen(cb[0], cb[1]);
  return { hw: edgeHW(axis, i, j), major: edgeMajor(axis, i, j), open: oa && ob, shore: oa !== ob };
}

export class CanalRoute {
  /**
   * @param {object} o
   * @param {(hw:number, major:boolean, open:boolean)=>number} o.lane  offset right of centre (m)
   * @param {number} o.halfBeam  the boat's half beam (sizes the corners)
   * @param {number} [o.L]  the boat's length (long boats take corners wide)
   * @param {number} [o.straightBias] weight for going straight on at junctions
   * @param {(a:number[], b:number[])=>boolean} [o.allow] edge filter
   * @param {()=>number} [o.random]
   */
  constructor(o) {
    this.lane = o.lane;
    this.halfBeam = o.halfBeam;
    this.L = o.L ?? 4;
    this.straightBias = o.straightBias ?? 1.6;
    this.allow = o.allow || null;
    this.random = o.random || Math.random;
    this.pts = [];
    this.i = 0;
    this.sProj = 0;
    this.offDist = 0;
  }

  /** join the nearest canal, heading the way the boat points */
  startNear(x, z, heading) {
    const [gx, gz] = toGrid(x, z);
    const e = nearestEdge(gx, gz);
    if (!e) return false;
    const [ax, az] = toWorld(e.a[0] * S, e.a[1] * S);
    const [bx, bz] = toWorld(e.b[0] * S, e.b[1] * S);
    let fwd = Math.abs(wrap(Math.atan2(bx - ax, bz - az) - heading)) < Math.PI / 2;
    // chasing: along the canal toward the goal, whichever way we happen to point
    // (only where there's room to turn round: otherwise on to the next junction)
    if (this.goalCost && sdfWorld(x, z) > this.L * 0.55 + this.halfBeam) {
      const G = this.goalEdge;
      const same = (u, v) => u[0] === v[0] && u[1] === v[1];
      if (G && same(G.a, e.a) && same(G.b, e.b)) fwd = G.t > e.t; // on the goal's canal: toward it along it
      else if (G && same(G.a, e.b) && same(G.b, e.a)) fwd = 1 - G.t > e.t;
      else {
        const ca = this.goalCost(e.a), cb = this.goalCost(e.b);
        if (ca !== cb) fwd = cb < ca;
      }
    }
    // (even on a canal it wouldn't choose: it has to get out of it somehow)
    const [from, to] = fwd ? [e.a, e.b] : [e.b, e.a];
    this.startEdge(from, to, x, z);
    return true;
  }

  /** start on edge from->to, with the boat at world (x, z) */
  startEdge(from, to, x, z) {
    this.prev = from;
    this.cur = to;
    const ed = this._edge(from, to);
    // the lane line, joined where the boat is abreast of it (a little ahead)
    const [gx, gz] = toGrid(x, z);
    const along = (gx - ed.ax) * ed.dx + (gz - ed.az) * ed.dz;
    const s0 = Math.min(along + 5, S * 0.8);
    this.startG = [ed.ax + ed.dx * s0, ed.az + ed.dz * s0];
    this.edge = ed;
    this.pts = [{ x, z, hw: ed.hw, open: ed.open, s: 0 }];
    this.i = 0;
    this.sProj = 0;
    this.offDist = 0;
    this._fill();
  }

  // lane line of edge a->b in grid space
  _edge(a, b) {
    const inf = edgeInfo(a, b);
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const rx = -dz, rz = dx; // right of travel
    const off = this.lane(inf.hw, inf.major, inf.open);
    // open water has room to spare whatever the canal "width" says
    const room = inf.open ? 30 : inf.hw;
    return { a, b, dx, dz, rx, rz, off, hw: inf.hw, room, open: inf.open, ax: a[0] * S + rx * off, az: a[1] * S + rz * off };
  }

  _chooseNext(from, at) {
    let nb = nodeNeighbors(at[0], at[1]).filter((n) => n[0] !== from[0] || n[1] !== from[1]);
    if (this.allow) {
      const ok = nb.filter((n) => this.allow(at, n));
      nb = ok.length ? ok : this.allow(at, from) ? [] : nb;
    }
    if (!nb.length) return from;
    if (this.goalCost) {
      // chasing: down the shortest-path field toward the goal (turning back if need be)
      let best = null, bd = Infinity;
      for (const n of [...nb, from]) {
        const d = this.goalCost(n);
        if (d < bd) { bd = d; best = n; }
      }
      if (best) return best;
    }
    const dx = at[0] - from[0], dz = at[1] - from[1];
    const w = nb.map((n) => ((n[0] - at[0]) === dx && (n[1] - at[1]) === dz ? this.straightBias : 1));
    let r = this.random() * w.reduce((s, v) => s + v, 0);
    for (let k = 0; k < nb.length; k++) { r -= w[k]; if (r <= 0) return nb[k]; }
    return nb[nb.length - 1];
  }

  _push(gx, gz, hw, open) {
    const [x, z] = toWorld(gx, gz);
    const l = this.pts[this.pts.length - 1];
    const d = Math.hypot(x - l.x, z - l.z);
    if (d < 0.3) return;
    this.pts.push({ x, z, hw, open, s: l.s + d });
  }

  // Emit the current edge's straight run and the corner at its far node.
  _appendEdge() {
    const E = this.edge;
    const next = this._chooseNext(this.prev, this.cur);
    const F = this._edge(this.cur, next);
    const N = [this.cur[0] * S, this.cur[1] * S];
    const hwMin = Math.min(E.hw, F.hw), open = E.open && F.open;
    const dot = E.dx * F.dx + E.dz * F.dz;
    let entry, exit, corner = null;
    if (dot > 0.5) {
      // straight on: a gentle jog if the lane offset changes
      entry = [N[0] + E.rx * E.off - E.dx * 6, N[1] + E.rz * E.off - E.dz * 6];
      exit = [N[0] + F.rx * F.off + F.dx * 6, N[1] + F.rz * F.off + F.dz * 6];
    } else if (dot < -0.5) {
      // dead end: swing round in a half circle
      const rho = Math.max((E.off + F.off) / 2, Math.min(E.room * 0.7, 6));
      const A = [N[0] + E.rx * E.off, N[1] + E.rz * E.off];
      const C = [A[0] - E.rx * rho, A[1] - E.rz * rho];
      entry = A;
      corner = [];
      for (let k = 1; k < 8; k++) {
        const ph = (k / 8) * Math.PI;
        corner.push([C[0] + E.rx * rho * Math.cos(ph) + E.dx * rho * Math.sin(ph), C[1] + E.rz * rho * Math.cos(ph) + E.dz * rho * Math.sin(ph)]);
      }
      exit = [C[0] - E.rx * rho, C[1] - E.rz * rho];
    } else {
      // a 90° turn: the lanes meet at X; round the corner as much as the
      // inside of the turn leaves room for this hull
      let X = [N[0] + E.rx * E.off + F.rx * F.off, N[1] + E.rz * E.off + F.rz * F.off];
      const right = F.dx === E.rx && F.dz === E.rz;
      let room = right ? Math.min(E.room - E.off, F.room - F.off) : Math.min(E.room + E.off, F.room + F.off);
      // a long hull cuts in as it swings round: take the turn wide, as far out
      // as the outside of the junction allows
      const outRoom = right ? Math.min(E.room + E.off, F.room + F.off) : Math.min(E.room - E.off, F.room - F.off);
      const wide = Math.max(0, Math.min(this.L * 0.12, outRoom - this.halfBeam - 0.8));
      if (wide > 0) {
        const sg = right ? -1 : 1; // toward the outside corner
        X = [X[0] + sg * (E.rx + F.rx) * wide, X[1] + sg * (E.rz + F.rz) * wide];
        room += wide;
      }
      // ...and no longer than the straight left before X (joined late, near a junction)
      const avail = (X[0] - this.startG[0]) * E.dx + (X[1] - this.startG[1]) * E.dz;
      const d = Math.max(1.5, Math.min(S * 0.42, 4 * (room - this.halfBeam - 0.7), avail - 0.5));
      entry = [X[0] - E.dx * d, X[1] - E.dz * d];
      exit = [X[0] + F.dx * d, X[1] + F.dz * d];
      corner = [];
      for (let k = 1; k < 6; k++) {
        const t = k / 6, u = 1 - t;
        corner.push([u * u * entry[0] + 2 * u * t * X[0] + t * t * exit[0], u * u * entry[1] + 2 * u * t * X[1] + t * t * exit[1]]);
      }
    }
    // straight run from where this edge's lane began to the corner entry
    const [sx, sz] = this.startG;
    if ((entry[0] - sx) * E.dx + (entry[1] - sz) * E.dz < 0) entry = [sx, sz]; // already past it
    const len = Math.hypot(entry[0] - sx, entry[1] - sz);
    const n = Math.max(1, Math.ceil(len / STEP));
    for (let k = 1; k <= n; k++) this._push(sx + ((entry[0] - sx) * k) / n, sz + ((entry[1] - sz) * k) / n, E.hw, E.open);
    if (corner) for (const p of corner) this._push(p[0], p[1], hwMin, open);
    this._push(exit[0], exit[1], hwMin, open);
    this.startG = exit;
    this.prev = this.cur;
    this.cur = next;
    this.edge = F;
  }

  _fill() {
    let guard = 0;
    while (this.pts[this.pts.length - 1].s - this.sProj < AHEAD && guard++ < 20) this._appendEdge();
    // drop what is well behind
    if (this.i > 30) {
      this.pts.splice(0, 20);
      this.i -= 20;
    }
  }

  /** advance the boat's projection onto the route; sets sProj, offDist */
  update(x, z) {
    const P = this.pts;
    let best = null;
    // look a few segments on from the current one (never back)
    for (let k = this.i; k < Math.min(P.length - 1, this.i + 12); k++) {
      const a = P[k], b = P[k + 1];
      const vx = b.x - a.x, vz = b.z - a.z, l2 = vx * vx + vz * vz || 1e-6;
      const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / l2));
      const d = Math.hypot(x - a.x - vx * t, z - a.z - vz * t);
      if (!best || d < best.d - 0.01) best = { k, t, d };
      else if (d > best.d + 20) break;
    }
    if (best) {
      this.i = best.k;
      const a = P[best.k], b = P[best.k + 1];
      this.sProj = a.s + (b.s - a.s) * best.t;
      this.offDist = best.d;
    }
    this._fill();
  }

  /** half width of the canal here */
  get hw() {
    return this.pts[Math.min(this.i + 1, this.pts.length - 1)].hw;
  }
  get open() {
    return this.pts[Math.min(this.i + 1, this.pts.length - 1)].open;
  }

  /** point at route distance s (+ tangent) */
  at(s) {
    const P = this.pts;
    for (let k = this.i; k < P.length - 1; k++) {
      const a = P[k], b = P[k + 1];
      if (b.s >= s) {
        const t = (s - a.s) / Math.max(1e-6, b.s - a.s);
        const l = b.s - a.s || 1;
        return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, tx: (b.x - a.x) / l, tz: (b.z - a.z) / l, hw: b.hw };
      }
    }
    const a = P[P.length - 2], b = P[P.length - 1], l = b.s - a.s || 1;
    return { x: b.x, z: b.z, tx: (b.x - a.x) / l, tz: (b.z - a.z) / l, hw: b.hw };
  }

  /**
   * The fastest the boat may go right now so that it can still slow down for
   * every bend ahead. yawCap(v): the yaw rate (rad/s) the boat can hold at
   * speed v; brake: m/s² it can shed; L: its length.
   */
  speedLimit(yawCap, brake, L, vNow) {
    const P = this.pts;
    const range = (vNow * vNow) / (2 * brake) + 25 + L;
    let lim = Infinity;
    for (let k = this.i + 1; k < P.length - 1; k++) {
      const dist = P[k].s - this.sProj;
      if (dist > range) break;
      const a = P[k - 1], b = P[k], c = P[k + 1];
      const th = Math.abs(wrap(Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z)));
      if (th < 0.02) continue;
      const kappa = th / Math.max(0.5, (c.s - a.s) / 2);
      // speed at which the boat can turn this tightly (yawCap itself depends on speed)
      let v = yawCap(4) / kappa;
      v = yawCap(v) / kappa;
      v = yawCap(v) / kappa;
      lim = Math.min(lim, Math.sqrt(v * v + 2 * brake * Math.max(0, dist - L * 0.35)));
    }
    return lim;
  }

  /** a point roughly `ahead` metres along the route (cinematic camera) */
  pointAhead(x, z, ahead) {
    const p = this.at(this.sProj + ahead);
    return { x: p.x, z: p.z };
  }
}
