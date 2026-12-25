// An underwater trial's course: a winding way through open deep water, for a sub dived deep. It works like the
// canal planner (navigation/pathFollower.js) as trials.js uses it: shift() hands out the next waypoint and wps[0]
// is the one after. Each step looks ahead and to either side for water deep enough for the sub to stay down
// (deepFor), wandering a little, so the gates (14 m wide) keep clear of the shallows; started in a deep trench, it
// stays inside the trench.
import { deepFor } from '../boats/deepSubs.js';
import { trenchWall } from '../boats/submarine.js';
import { seabedDepth, MAX as LAKE_MAX } from '../world/below/seabed.js';
import { TIDE } from '../environment/tide.js';

const STEP = 10; // m between waypoints
const HW = 8; // half the room the gates want
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** deep enough here for a sub of this type to be down deep (in a trench: well inside the wall that keeps it in) */
export function deepEnough(type, x, z, trench) {
  return deepFor(type, x, z) > 0 && (!trench || seabedDepth(x, z) + TIDE.h > trenchWall(type) + 8);
}

/** over a deep trench here (water deeper than any lake)? */
export function inTrench(x, z) {
  return seabedDepth(x, z) + TIDE.h > LAKE_MAX;
}

export class DeepPlanner {
  /** type: the sub; (x, z, heading): where it starts; random: a seeded generator, or Math.random */
  constructor(type, x, z, heading, random = Math.random) {
    this.type = type;
    this.trench = inTrench(x, z);
    this.random = random;
    this.h = heading;
    this.wander = 0;
    this.at = { x, z };
    this.start = [x, z];
    this.wps = [];
    this.trail = []; // (every waypoint so far: the course keeps clear of its own earlier stretches)
    this.ok = this._clear(x, z, heading);
    for (let k = 0; k < 4 && this.ok; k++) this._grow();
    this.ok = this.ok && this.wps.length >= 4;
  }

  // room at (x, z) facing h: deep water here, and to either side for the gates
  _clear(x, z, h) {
    const rx = Math.cos(h), rz = -Math.sin(h);
    return [-HW, 0, HW].every((s) => deepEnough(this.type, x + rx * s, z + rz * s, this.trench));
  }

  // near the course's own earlier stretch (not the last few waypoints)? A course doubling back on itself would
  // have the regatta's rivals (who find their place by the nearest bit of course) jump ahead
  _crosses(x, z) {
    const T = this.trail;
    for (let i = 0; i < T.length - 8; i++) if ((T[i].x - x) ** 2 + (T[i].z - z) ** 2 < 60 * 60) return true;
    return false;
  }

  // the next waypoint: the heading nearest the wander whose way ahead (20, 40, 70 m) stays deep, turning as far
  // as it must (right round, at a dead end)
  _grow() {
    const last = this.wps.length ? this.wps[this.wps.length - 1] : this.at;
    this.wander = Math.max(-0.5, Math.min(0.5, this.wander + (this.random() - 0.5) * 0.25));
    let best = null;
    for (const spread of [0.6, 1.4, Math.PI]) {
      for (let k = -8; k <= 8; k++) {
        const dh = (spread * k) / 8, h = this.h + dh;
        const sx = Math.sin(h), sz = Math.cos(h);
        if (![STEP, 20, 40, 70].every((d) => this._clear(last.x + sx * d, last.z + sz * d, h))) continue;
        if (spread < Math.PI && this._crosses(last.x + sx * 40, last.z + sz * 40)) continue;
        const cost = Math.abs(wrap(dh - this.wander * 0.4));
        if (!best || cost < best.cost) best = { h, cost };
      }
      if (best) break;
    }
    if (!best) return false;
    // (no sharper than about 25 degrees a step, so it reads as a course and the gates face along it)
    this.h += Math.max(-0.45, Math.min(0.45, wrap(best.h - this.h)));
    const w = { x: last.x + Math.sin(this.h) * STEP, z: last.z + Math.cos(this.h) * STEP, hw: HW };
    this.wps.push(w);
    this.trail.push(w);
    return true;
  }

  /** the next waypoint (and one more is worked out behind it) */
  shift() {
    if (!this._grow() && this.wps.length < 2) {
      // boxed in: the last one again (the course just ends up short)
      const w = this.wps[0] || this.at;
      return { x: w.x, z: w.z, hw: HW };
    }
    return this.wps.shift();
  }
}
