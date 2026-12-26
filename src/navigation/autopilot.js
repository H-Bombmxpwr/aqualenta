// The player's autopilot: a Pilot (see pilot.js) driving the player's boat
// through its real controls. It cruises at about three quarters of the boat's
// top speed wherever the water allows, and works out its steering and throttle
// from the boat's own handling (turn rate, helm lag, thrust, drag, brakes), so
// a skiff darts and a vaporetto or barge swings wide without overshooting.
import { Pilot, yawCommand } from './pilot.js';
import { edgeInfo } from './route.js';
import { sailDrive, windStrength } from '../environment/wind.js';

const CRUISE = 0.75; // fraction of top speed

// what the player's boat can do (see PlayerBoat.step for the physics these mirror)
function playerCaps(boat) {
  const sp = boat.spec;
  const turn = sp.turn;
  const damp = sp.speedDamp ?? 0.35;
  const yawAt = (v, thr) => turn * (0.35 + 0.85 * Math.min(1, v / 3.5) + 0.35 * thr) * (1 - damp * Math.min(1, Math.max(0, v - 6) / 10));
  // slidey hulls (low lateral grip) carve wider than their yaw rate says
  const grip = Math.min(1, sp.latDrag / 2) ** 0.35;
  return {
    L: sp.length,
    halfBeam: sp.halfBeam,
    cruise: boat.vTop * CRUISE,
    yawAt,
    yawCap: (v) => yawAt(v, 0.6) * 0.72 * grip,
    // reverse thrust plus water drag at speed, with a margin
    brake: (v) => 0.75 * sp.thrust * (sp.reverse ?? 0.45) + 0.5 * (sp.quadDrag * v * v + sp.linDrag * v) + (sp.coastDrag || 0) * v * 0.5,
  };
}

// the long boats (the vaporetto) keep to the major canals and the open water, like the traffic one
function wideEnough(a, b) {
  const { hw, open, major } = edgeInfo(a, b);
  return open || major || hw >= 7;
}

export class Autopilot {
  constructor() {
    this.enabled = false;
    this.pilot = null;
  }

  enable(boat) {
    const big = boat.spec.length > 15;
    this.type = boat.type;
    this.pilot = new Pilot(playerCaps(boat), {
      lane: (hw, major, open) => (open ? 4 : major ? hw * 0.3 : hw > 6 ? hw * 0.2 : 0),
      straightBias: 1.5,
      // the long boats can't get round the narrow canals
      allow: big ? wideEnough : null,
      mode: boat.spec.openWaterOnly ? 'lake' : 'any',
      seekAfter: [40, 100],
    });
    this.pilot.follow = this.route || null;
    this.enabled = this.pilot.start(this._body(boat));
    return this.enabled;
  }

  disable() {
    this.enabled = false;
  }

  /** for the cinematic camera */
  get path() {
    return this.pilot ? this.pilot.path : null;
  }

  _body(boat) {
    return {
      self: boat, x: boat.x, z: boat.z, heading: boat.heading, yawRate: boat.yawRate,
      vf: boat.forwardSpeed, vx: boat.vx, vz: boat.vz, radius: boat.radius, segHalf: boat.segHalf, L: boat.L,
    };
  }

  /** ctx: {bodies, obstacles}. Returns {throttle, steer} */
  /** a route to follow ([[x, z], ...] to a goal, e.g. the guide's to the map pin), or null to roam */
  setRoute(path) {
    this.route = path && path.length > 1 ? path : null;
    if (this.pilot) this.pilot.follow = this.route;
  }

  drive(boat, ctx, dt = 1 / 60) {
    if (!this.pilot || this.type !== boat.type) { this.enable(boat); this.pilot.follow = this.route || null; } // boat swapped under us
    const cmd = this.pilot.update(this._body(boat), ctx, dt);
    const sp = boat.spec, md = boat.mods || {};
    const v = boat.forwardSpeed;
    // steering: ask for the yaw rate the heading controller wants
    const dir = v < -0.3 ? -1 : 1;
    const yawMax = Math.max(0.05, this.pilot.caps.yawAt(Math.abs(v), Math.abs(boat.throttle)) * (md.turn ?? 1));
    const err = Math.atan2(Math.sin(cmd.heading - boat.heading), Math.cos(cmd.heading - boat.heading));
    const yd = yawCommand(err, yawMax * 0.95, sp.response * (md.response ?? 1));
    // yaw rate is -steer * yawMax * dir (right input turns right = heading decreasing)
    const steer = Math.max(-1, Math.min(1, -yd / (yawMax * dir)));
    // throttle: enough to hold the target against drag, plus a correction
    const t = cmd.speed;
    const drive = boat.sailing ? Math.max(0.15, sailDrive(boat.heading) * windStrength() ** 1.3) * (sp.sailCatch || 1) : 1;
    const T = sp.thrust * (md.thrust ?? 1) * drive;
    let throttle;
    if (t < 0) throttle = v > t ? -1 : -0.3; // backing off
    else if (v > t + 0.4) throttle = Math.max(-1, -(v - t) * 0.6); // brake
    else {
      const hold = (sp.quadDrag * t * t + sp.linDrag * t) / T;
      throttle = hold + ((t - v) * 1.2) / T;
    }
    throttle = Math.max(-1, Math.min(1, throttle));
    return { throttle, steer };
  }
}
