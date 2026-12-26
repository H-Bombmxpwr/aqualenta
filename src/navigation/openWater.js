// Out on the open water: cruise long straight runs and lazy curves instead of
// zig-zagging along the lake's grid of "canals". Looks well ahead (further for
// faster, longer boats) for islands, lighthouses and the shore, and swings
// onto the clearest heading in good time. Every so often (unless told to stay
// out on the lake) it picks a canal mouth on the shore and heads into the city.
import { S, toGrid, toWorld, sdfWorld, cellOpen, nodeNeighbors } from '../world/layout.js';
import { edgeInfo } from './route.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const LOOK = 0.25; // s between looks well ahead (a boat covers a few metres in that, of the 110 m or more it looks)

/** open water = the cell at (x, z) and all 8 around it are lake */
export function openAround(x, z) {
  const [gx, gz] = toGrid(x, z);
  const ci = Math.floor(gx / S), cj = Math.floor(gz / S);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (!cellOpen(ci + a, cj + b)) return false;
  return true;
}

// clear lake water at (x, z): away from islands, lighthouses and the shore
function lakeClear(x, z, margin) {
  if (sdfWorld(x, z) < margin) return false;
  const [gx, gz] = toGrid(x, z);
  return cellOpen(Math.floor(gx / S), Math.floor(gz / S));
}

/**
 * The nearest place where a canal leaves the lake for the city: a shore node
 * with a canal running inland between two blocks. Returns {node, inland,
 * x, z (a point out on the water in front of it), hx, hz (unit, into the canal)}.
 */
export function findCanalMouth(x, z, allow, heading, minDist = 60, rings = 7) {
  const [gx, gz] = toGrid(x, z);
  const i0 = Math.round(gx / S), j0 = Math.round(gz / S);
  let best = null;
  for (let a = -rings; a <= rings; a++)
    for (let b = -rings; b <= rings; b++) {
      const node = [i0 + a, j0 + b];
      let water = 0;
      for (const [p, q] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) if (cellOpen(node[0] + p, node[1] + q)) water++;
      if (water < 2) continue;
      for (const nb of nodeNeighbors(node[0], node[1])) {
        const e = edgeInfo(node, nb);
        if (e.open || e.shore) continue; // must run between two blocks
        if (allow && !allow(node, nb)) continue;
        const dx = nb[0] - node[0], dz = nb[1] - node[1];
        const [ax, az] = toWorld((node[0] - dx * 0.35) * S, (node[1] - dz * 0.35) * S);
        if (sdfWorld(ax, az) < 6) continue;
        const [nx, nz] = toWorld(node[0] * S, node[1] * S);
        const d = Math.hypot(ax - x, az - z);
        if (d < minDist) continue;
        // prefer mouths roughly ahead
        const ahead = Math.cos(wrap(Math.atan2(ax - x, az - z) - heading));
        const score = d * (1.6 - 0.6 * ahead);
        if (!best || score < best.score) {
          const l = Math.hypot(nx - ax, nz - az) || 1;
          best = { score, node, inland: nb, x: ax, z: az, hx: (nx - ax) / l, hz: (nz - az) / l };
        }
      }
    }
  return best;
}

export class OpenCourse {
  /**
   * @param {object} o
   * @param {number} o.L  boat length
   * @param {boolean} [o.stay] never head for the city (lake-only boats)
   * @param {[number,number]} [o.seekAfter] seconds of cruising before heading for a canal
   * @param {(a,b)=>boolean} [o.allow] which canals it may enter
   */
  constructor(o) {
    this.L = o.L;
    this.stay = !!o.stay;
    this.seekAfter = o.seekAfter || [50, 110];
    this.allow = o.allow || null;
    this.random = o.random || Math.random;
  }

  reset(body) {
    this.heading = body.heading;
    this.hold = 0;
    this.t = this.random() * 100;
    this.cruiseT = 0;
    this.seekIn = this.seekAfter[0] + this.random() * (this.seekAfter[1] - this.seekAfter[0]);
    this.goal = null;
    // (the distance field only measures out to 60 m: ask for less than that)
    this.margin = Math.min(10 + this.L * 0.5, 48);
  }

  // how far along heading h before hitting anything (up to far)
  _run(x, z, h, far) {
    const fx = Math.sin(h), fz = Math.cos(h);
    const step = Math.max(10, far / 16);
    for (let d = step; d <= far; d += step) if (!lakeClear(x + fx * d, z + fz * d, this.margin)) return d;
    return far;
  }

  /** the heading to steer for. Sets this.enter = {from, to} once at a canal mouth. */
  update(body, dt) {
    this.t += dt;
    this.hold -= dt;
    this.cruiseT += dt;
    this.enter = null;
    const L = this.L, v = Math.abs(body.vf);
    // look further the faster and longer the boat: it needs that room to turn
    const reach = Math.max(110, v * 7 + L * 4);
    if (!this.stay && !this.goal && this.cruiseT > this.seekIn) {
      this.goal = findCanalMouth(body.x, body.z, this.allow, body.heading);
      if (!this.goal) this.seekIn += 30;
      this.lookT = 0;
    }
    if (this.goal) {
      const g = this.goal;
      const dx = g.x - body.x, dz = g.z - body.z, d = Math.hypot(dx, dz);
      if (d < 14 + L * 0.3) {
        this.enter = { from: g.node, to: g.inland };
        return { heading: Math.atan2(g.hx, g.hz), near: d };
      }
      // aim at the mouth, swinging wide of anything in the way. Looked at afresh a few times a second, not every physics
      // step: it's some 270 distances to land, and a slow computer takes several steps a frame
      if ((this.lookT = (this.lookT || 0) - dt) > 0) return { heading: this.heading, near: d };
      this.lookT = LOOK;
      const want = Math.atan2(dx, dz);
      const margin = this.margin;
      this.margin = Math.min(margin, 8); // the shore is the destination: hug it closer
      let best = want, bestScore = -Infinity;
      for (let k = -8; k <= 8; k++) {
        const h = wrap(want + k * (Math.PI / 16));
        const r = this._run(body.x, body.z, h, Math.min(d, reach));
        const score = (r >= Math.min(d, reach) - 1 ? 200 : r) - Math.abs(k) * 8;
        if (score > bestScore) { bestScore = score; best = h; }
      }
      this.margin = margin;
      this.heading = best;
      if (this.cruiseT > this.seekIn + 120) { this.goal = null; this.cruiseT = 0; } // can't get there: forget it
      return { heading: best, near: d };
    }
    // a slow wander keeps the lines gently curved rather than ruler-straight
    this.heading = wrap(this.heading + Math.sin(this.t * 0.07) * 0.035 * dt);
    if (this.hold <= 0 && (this.lookT = (this.lookT || 0) - dt) <= 0 && (this.lookT = LOOK) && this._run(body.x, body.z, this.heading, reach) < reach) {
      // blocked ahead: take the heading with the longest clear run, preferring small turns
      let best = this.heading, bestScore = -Infinity;
      for (let k = 1; k <= 12; k++)
        for (const sg of [-1, 1]) {
          const h = wrap(this.heading + sg * k * (Math.PI / 12));
          const score = this._run(body.x, body.z, h, reach * 2.5) - k * 6;
          if (score > bestScore) { bestScore = score; best = h; }
        }
      this.heading = best;
      this.hold = 4 + L / 12; // commit for a few seconds: no dithering
    }
    return { heading: this.heading, near: Infinity };
  }

  pointAhead(body, ahead) {
    return { x: body.x + Math.sin(this.heading) * ahead, z: body.z + Math.cos(this.heading) * ahead };
  }
}
