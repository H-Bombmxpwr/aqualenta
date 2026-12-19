// Drives the player's boat along the canal network: steers toward path
// waypoints, eases off for junction turns and narrow canals, steers around
// poles and boats, and backs out if it ever gets stuck.
import { PathFollower, steerToward } from './pathFollower.js';
import { sdfWorld } from '../world/layout.js';

export class Autopilot {
  constructor() {
    this.enabled = false;
    this.path = new PathFollower({
      lane: (hw, major) => (major ? hw * 0.3 : hw > 6 ? hw * 0.2 : 0),
      straightBias: 1.5,
    });
  }

  enable(boat) {
    this.enabled = this.path.startNear(boat.x, boat.z, boat.heading);
    this.stuck = 0;
    this.reverse = 0;
    return this.enabled;
  }

  disable() {
    this.enabled = false;
  }

  // Returns {throttle, steer}
  drive(boat, obstacles = [], dt = 1 / 60) {
    const wp = this.path.update(boat.x, boat.z);
    let { steer, err } = steerToward(boat, wp.x, wp.z);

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
    const up = this.path.upcoming(boat.x, boat.z, 32);
    let target = up.hw > 8 ? 7.5 : up.hw > 4.5 ? 5.5 : 4.4;
    if (up.turn > 0.5) {
      const slow = 2.6 + (target - 2.6) * Math.min(1, Math.max(0, (up.dist - 6) / 26));
      target = Math.min(target, slow);
    }
    if (Math.abs(err) > 0.6) target = Math.min(target, 2.2);
    const v = boat.forwardSpeed;
    const throttle = Math.max(-0.6, Math.min(1, (target - v) * 0.6 + target / 9));
    return { throttle, steer };
  }
}
