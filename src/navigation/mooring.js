// Tying up: stop beside any quay (or island shore) and press G. The boat is
// warped gently alongside, parallel to the wall with a fender's gap, and held
// there bobbing with the engine off while the camera drifts out to a scenic
// view. Throttle, G again, the autopilot or any teleport casts off.
import { sdfWorld, sdfNormal } from '../world/layout.js';

const GAP = 0.35; // fender gap between hull and quay (m)

export class Mooring {
  constructor() {
    this.active = false;
  }

  /** is the boat stopped close enough to a wall to tie up? */
  canTie(p) {
    return !this.active && p.speed < 1.2 && sdfWorld(p.x, p.z) < p.spec.halfBeam + 2.6 && !p.spec.openWaterOnly;
  }

  /** tie up alongside the nearest wall; returns null, or why not */
  tie(p) {
    if (p.spec.openWaterOnly) return 'Too big to tie up here';
    if (p.speed > 3) return 'Slow down to tie up';
    const d = sdfWorld(p.x, p.z);
    const hb = p.spec.halfBeam;
    if (d > hb + 3.5) return 'Come alongside a quay to tie up';
    const [nx, nz] = sdfNormal(p.x, p.z, 0.5); // points away from the land
    // lie parallel to the wall, facing whichever way along it is closer to our heading
    let h = Math.atan2(-nz, nx);
    if (Math.cos(h - p.heading) < 0) h += Math.PI;
    const tx = p.x + nx * (hb + GAP - d), tz = p.z + nz * (hb + GAP - d);
    // the whole hull must fit along the quay
    const half = p.spec.length * 0.42, fx = Math.sin(h), fz = Math.cos(h);
    for (const s of [-1, 1]) if (sdfWorld(tx + fx * half * s, tz + fz * half * s) < hb * 0.5) return 'No room along this stretch of quay';
    this.active = true;
    this.target = { x: tx, z: tz, h, nx, nz };
    this.t = 0;
    p.tiedUp = true;
    p.moorN = [nx, nz];
    return null;
  }

  /** cast off, with a little push away from the wall */
  release(p) {
    if (!this.active) return;
    this.active = false;
    p.tiedUp = false;
    p.vx = this.target.nx * 0.5;
    p.vz = this.target.nz * 0.5;
  }

  /** hold the boat alongside (in place of its own physics step) */
  step(p, dt) {
    this.t += dt;
    const T = this.target;
    const k = Math.min(1, dt * 1.3);
    // a slow surge along the quay and a breath of swell keep it alive
    const surge = Math.sin(this.t * 0.45) * 0.12;
    const x = T.x + Math.sin(T.h) * surge, z = T.z + Math.cos(T.h) * surge;
    p.vx = (x - p.x) * k / dt;
    p.vz = (z - p.z) * k / dt;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    let dh = T.h - p.heading;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    p.yawRate = (dh * k) / dt;
    p.heading += dh * k;
    p.throttle = 0;
    p.steer = 0;
    p.rpm += (0 - p.rpm) * Math.min(1, dt * 2);
    p.boosting = false;
    if (p._attitude) p._attitude(dt, 0, 0); // let it settle and bob
  }
}
