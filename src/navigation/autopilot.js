// Drives the player's boat along the canal network: steers toward path
// waypoints, eases off for junction turns and narrow canals, steers around
// poles and boats, and backs out if it ever gets stuck.
import { PathFollower, steerToward } from './pathFollower.js';
import { sdfWorld, toGrid, cellOpen, S } from '../world/layout.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// open water = the boat's cell and all 8 around it are lake
function openAround(x, z) {
  const [gx, gz] = toGrid(x, z);
  const ci = Math.floor(gx / S), cj = Math.floor(gz / S);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (!cellOpen(ci + a, cj + b)) return false;
  return true;
}
// clear lake water: away from islands, lighthouses and the shore
function lakeClear(x, z, margin) {
  if (sdfWorld(x, z) < margin) return false;
  const [gx, gz] = toGrid(x, z);
  return cellOpen(Math.floor(gx / S), Math.floor(gz / S));
}

export class Autopilot {
  constructor() {
    this.enabled = false;
    this.path = new PathFollower({
      lane: (hw, major) => (major ? hw * 0.3 : hw > 6 ? hw * 0.2 : 0),
      straightBias: 1.5,
    });
  }

  enable(boat) {
    this.open = openAround(boat.x, boat.z);
    this.enabled = this.path.startNear(boat.x, boat.z, boat.heading) || this.open;
    this.stuck = 0;
    this.reverse = 0;
    this.cruise = null;
    return this.enabled;
  }

  // Out on open water: cruise long straight runs and lazy curves instead of
  // zig-zagging along the lake's grid. Looks well ahead for islands,
  // lighthouses and the shore, and swings onto the clearest heading in good time.
  _cruise(boat, dt) {
    const c = this.cruise || (this.cruise = { heading: boat.heading, hold: 0, t: Math.random() * 100 });
    c.t += dt;
    c.hold -= dt;
    const L = boat.length || 4;
    const margin = 10 + L * 0.5;
    const reach = Math.max(110, Math.abs(boat.forwardSpeed) * 7 + L * 4);
    // how far can we run along heading h before hitting anything (up to `far`)
    const run = (h, far) => {
      const fx = Math.sin(h), fz = Math.cos(h);
      for (let d = 15; d <= far; d += 15) if (!lakeClear(boat.x + fx * d, boat.z + fz * d, margin)) return d;
      return far;
    };
    // a slow wander keeps the lines gently curved rather than ruler-straight
    c.heading = wrap(c.heading + Math.sin(c.t * 0.07) * 0.035 * dt);
    if (run(c.heading, reach) < reach && c.hold <= 0) {
      // blocked ahead: pick the heading with the longest clear run, preferring small turns
      let best = c.heading, bestScore = -1;
      for (let k = 1; k <= 12; k++)
        for (const sg of [-1, 1]) {
          const h = wrap(c.heading + sg * k * (Math.PI / 12));
          const r = run(h, reach * 2.5);
          const score = r - k * 6;
          if (score > bestScore) { bestScore = score; best = h; }
        }
      c.heading = best;
      c.hold = 4 + L / 12; // commit to it for a few seconds: no dithering (longer for big boats)
    }
    const ahead = 60;
    let { steer, err } = steerToward(boat, boat.x + Math.sin(c.heading) * ahead, boat.z + Math.cos(c.heading) * ahead);
    steer *= 0.7; // smooth, wide turns
    // long heavy hulls swing a long way once turning: damp the yaw harder so they don't overshoot
    if (L > 12) steer = Math.max(-1, Math.min(1, steer + boat.yawRate * Math.min(2.5, L / 35)));
    const top = boat.vTop || 8;
    let target = top * 0.75;
    if (Math.abs(err) > 0.5) target *= 0.6;
    if (!lakeClear(boat.x + Math.sin(boat.heading) * (margin + 15), boat.z + Math.cos(boat.heading) * (margin + 15), margin * 0.4)) target = Math.min(target, 3);
    return { steer, err, target };
  }

  disable() {
    this.enabled = false;
  }

  // Returns {throttle, steer}
  drive(boat, obstacles = [], dt = 1 / 60) {
    // open water or canals? (with hysteresis, and rejoining the canal network on the way out)
    const nowOpen = openAround(boat.x, boat.z);
    if (this.open && !nowOpen && sdfWorld(boat.x, boat.z) < 30) {
      this.open = false;
      this.path.startNear(boat.x, boat.z, boat.heading);
    } else if (!this.open && nowOpen && sdfWorld(boat.x, boat.z) > 40) {
      this.open = true;
      this.cruise = null;
    }
    let steer, err, cruiseTarget = null;
    if (this.open) ({ steer, err, target: cruiseTarget } = this._cruise(boat, dt));
    else {
      const wp = this.path.update(boat.x, boat.z);
      ({ steer, err } = steerToward(boat, wp.x, wp.z));
    }

    // stuck recovery: back off with opposite lock
    if (this.reverse > 0) {
      this.reverse -= dt;
      return { throttle: -0.7, steer: -this.reverseSteer };
    }
    if (boat.throttle > 0.5 && Math.abs(boat.forwardSpeed) < 0.6) this.stuck += dt;
    else this.stuck = Math.max(0, this.stuck - dt);
    if (this.stuck > 1.2) {
      this.stuck = 0;
      this.reverse = 1.4;
      this.reverseSteer = steer >= 0 ? 1 : -1;
    }

    // avoid poles, moored boats and traffic ahead (local +x is the boat's left)
    const fx = Math.sin(boat.heading), fz = Math.cos(boat.heading);
    const lx = fz, lz = -fx;
    let avoid = 0;
    for (const o of obstacles) {
      const dx = o.x - boat.x, dz = o.z - boat.z;
      const ahead = dx * fx + dz * fz;
      if (ahead <= 0 || ahead > 11) continue;
      const lat = dx * lx + dz * lz;
      const clear = o.r + 1.3;
      if (Math.abs(lat) < clear) avoid += (lat >= 0 ? 1 : -1) * (1 - ahead / 11) * (1 - Math.abs(lat) / clear) * 2.2;
    }
    // keep off the walls: compare clearance ahead-left vs ahead-right
    const probe = (side) => sdfWorld(boat.x + fx * 4 + lx * side * 1.6, boat.z + fz * 4 + lz * side * 1.6);
    const dl = probe(1), dr = probe(-1);
    if (Math.min(dl, dr) < 1.5) avoid += (dr - dl) * 0.25; // + = steer right, toward more room
    steer = Math.max(-1, Math.min(1, steer + avoid));
    let target;
    if (cruiseTarget !== null) target = cruiseTarget;
    else {
      const up = this.path.upcoming(boat.x, boat.z, 32);
      target = up.hw > 8 ? 7.5 : up.hw > 4.5 ? 5.5 : 4.4;
      if (up.turn > 0.5) {
        const slow = 2.6 + (target - 2.6) * Math.min(1, Math.max(0, (up.dist - 6) / 26));
        target = Math.min(target, slow);
      }
      if (Math.abs(err) > 0.6) target = Math.min(target, 2.2);
    }
    const v = boat.forwardSpeed;
    const throttle = Math.max(-0.6, Math.min(1, (target - v) * 0.6 + target / Math.max(9, (boat.vTop || 9))));
    return { throttle, steer };
  }
}
