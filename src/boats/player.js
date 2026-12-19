// The player's dinghy: model, relaxed arcade boat physics, and soft collisions
// against quay walls (via the layout distance field) and static obstacles.
import * as THREE from 'three';
import { MeshBuilder } from '../world/meshbuilder.js';
import { modelDinghy, modelOutboard, modelSeatedDriver } from './models.js';
import { sdfWorld, sdfNormal } from '../world/layout.js';

const MAX_THRUST = 4.6; // m/s^2
const REVERSE = 0.45;
const QUAD_DRAG = 0.052;
const LIN_DRAG = 0.08;
const LAT_DRAG = 2.4;
const HULL_PTS = [
  [0, 2.05], [0.45, 1.5], [-0.45, 1.5], [0.78, 0.4], [-0.78, 0.4],
  [0.74, -0.9], [-0.74, -0.9], [0.7, -2.05], [-0.7, -2.05],
];

export class PlayerBoat {
  constructor(scene, material) {
    this.root = new THREE.Group();
    this.tilt = new THREE.Group();
    this.root.add(this.tilt);

    const hb = new MeshBuilder(false);
    const info = modelDinghy(hb);
    const hull = new THREE.Mesh(hb.build(), material);
    hull.castShadow = true;
    hull.receiveShadow = true;
    this.tilt.add(hull);

    const mb = new MeshBuilder(false);
    modelOutboard(mb);
    this.motor = new THREE.Mesh(mb.build(), material);
    this.motor.castShadow = true;
    this.motor.position.set(0, info.gunwale - 0.12, info.sternZ);
    this.tilt.add(this.motor);

    const db = new MeshBuilder(false);
    modelSeatedDriver(db);
    this.driver = new THREE.Mesh(db.build(), material);
    this.driver.castShadow = true;
    this.driver.position.set(0.22, info.seatY, -1.62);
    this.tilt.add(this.driver);
    this.headLocal = new THREE.Vector3(0.22, info.seatY + 0.98, -1.5);

    scene.add(this.root);

    this.x = 0; this.z = 0; this.heading = 0;
    this.vx = 0; this.vz = 0; this.yawRate = 0;
    this.throttle = 0; this.steer = 0; this.rpm = 0;
    this.pitch = 0; this.roll = 0; this.heave = 0;
    this.bump = 0; // last impact strength, consumed by audio/camera
    this.time = 0;
  }

  place(x, z, heading) {
    this.x = x; this.z = z; this.heading = heading;
    this.vx = this.vz = this.yawRate = 0;
  }

  get speed() {
    return Math.hypot(this.vx, this.vz);
  }
  get forwardSpeed() {
    return this.vx * Math.sin(this.heading) + this.vz * Math.cos(this.heading);
  }

  step(dt, input, obstacles) {
    this.time += dt;
    // smooth controls
    this.throttle += (input.throttle - this.throttle) * Math.min(1, dt * 3);
    this.steer += (input.steer - this.steer) * Math.min(1, dt * 5);

    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const rx = fz, rz = -fx; // local +x
    let vf = this.vx * fx + this.vz * fz;
    let vl = this.vx * rx + this.vz * rz;

    const thrust = this.throttle >= 0 ? this.throttle * MAX_THRUST : this.throttle * MAX_THRUST * REVERSE;
    vf += (thrust - QUAD_DRAG * vf * Math.abs(vf) - LIN_DRAG * vf) * dt;
    vl -= vl * Math.min(1, LAT_DRAG * dt);

    // outboard steering: works with thrust even at low speed; right input = turn right
    const authority = 0.35 + 0.85 * Math.min(1, Math.abs(vf) / 3.5) + 0.35 * Math.abs(this.throttle);
    const highSpeedDamp = 1 - 0.3 * Math.min(1, Math.max(0, vf - 4) / 5);
    const dir = vf < -0.3 ? -1 : 1;
    const targetYaw = -this.steer * authority * highSpeedDamp * dir * 0.95;
    this.yawRate += (targetYaw - this.yawRate) * Math.min(1, dt * 3.2);
    this.heading += this.yawRate * dt;

    // turning bleeds a little speed into drift
    vl += this.yawRate * vf * 0.08 * dt;

    const nfx = Math.sin(this.heading), nfz = Math.cos(this.heading);
    const nrx = nfz, nrz = -nfx;
    this.vx = nfx * vf + nrx * vl;
    this.vz = nfz * vf + nrz * vl;
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    this._collide(obstacles);

    // engine rpm for audio: idle .15, rises with throttle and load
    const targetRpm = 0.15 + 0.7 * Math.abs(this.throttle) + 0.15 * Math.min(1, Math.abs(vf) / 8);
    this.rpm += (targetRpm - this.rpm) * Math.min(1, dt * 2.5);

    // visual attitude
    const s = Math.abs(vf);
    const hump = Math.exp(-((s - 4.5) ** 2) / 6) * 0.07;
    const targetPitch = -(hump + 0.025 * Math.min(1, s / 8) + 0.03 * Math.max(0, this.throttle) * Math.max(0, 1 - s / 6));
    this.pitch += (targetPitch - this.pitch) * Math.min(1, dt * 2);
    const targetRoll = -this.yawRate * Math.min(1, s / 4) * 0.09;
    this.roll += (targetRoll - this.roll) * Math.min(1, dt * 2.5);
    const t = this.time;
    this.heave = Math.sin(t * 1.7) * 0.025 + Math.sin(t * 2.9 + 1) * 0.015;
  }

  _collide(obstacles) {
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const rx = fz, rz = -fx;
    const margin = 0.05;
    for (let iter = 0; iter < 2; iter++) {
      for (const [lx, lz] of HULL_PTS) {
        const px = this.x + rx * lx + fx * lz, pz = this.z + rz * lx + fz * lz;
        const d = sdfWorld(px, pz);
        if (d < margin) {
          const [nx, nz] = sdfNormal(px, pz);
          this._resolve(nx, nz, margin - d, lx, lz);
        }
      }
      for (const o of obstacles) {
        for (const lz of [1.2, -1.0]) {
          const px = this.x + fx * lz, pz = this.z + fz * lz;
          const dx = px - o.x, dz = pz - o.z;
          const dist = Math.hypot(dx, dz);
          const R = o.r + 0.85;
          if (dist < R && dist > 1e-4) this._resolve(dx / dist, dz / dist, R - dist, 0, lz);
        }
      }
    }
  }

  _resolve(nx, nz, pen, lx, lz) {
    this.x += nx * pen;
    this.z += nz * pen;
    const vn = this.vx * nx + this.vz * nz;
    if (vn < 0) {
      const e = 0.25;
      this.vx -= (1 + e) * vn * nx;
      this.vz -= (1 + e) * vn * nz;
      this.vx *= 0.94;
      this.vz *= 0.94;
      // glancing hits at bow/stern turn the boat away from the wall
      const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
      const side = fx * nz - fz * nx;
      this.yawRate += side * Math.sign(lz) * Math.min(1.2, -vn * 0.25);
      this.bump = Math.max(this.bump, -vn);
    }
    void lx;
  }

  updateVisual(dt) {
    this.root.position.set(this.x, 0, this.z);
    this.root.rotation.y = this.heading;
    this.tilt.position.y = this.heave + 0.02;
    this.tilt.rotation.set(this.pitch + Math.sin(this.time * 1.3) * 0.012, 0, this.roll + Math.sin(this.time * 1.1 + 2) * 0.015, 'YXZ');
    // tiller swings opposite to the turn
    this.motor.rotation.y += (this.steer * 0.5 - this.motor.rotation.y) * Math.min(1, dt * 6);
    this.driver.rotation.y = this.motor.rotation.y * 0.25;
  }

  headWorld(target) {
    return target.copy(this.headLocal).applyMatrix4(this.tilt.matrixWorld);
  }
}
