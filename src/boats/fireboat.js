// The fireboat: a stout red launch with two brass water cannons (monitors) on
// the cabin roof. E turns the cannons on and off; they swing onto a fire on
// the quay when one's in reach, and otherwise throw a long arc ahead (and
// soak whoever's in the way). Fires break out while you're aboard: see
// missions/fires.js.
import { hull } from './models.js';
import { col } from '../world/meshbuilder.js';

const L = 11;
const REACH = 46; // m: how far the cannons throw
const NOZZLE = [0, 3.1, 1.6]; // the forward monitor (model space)

export function modelFireboat(b) {
  const red = col('#b3221c'), white = col('#efece4'), brass = col('#c49a3c'), dark = col('#1f2326'), glass = col('#1d2328');
  const sec = hull(b, {
    L, stations: 16,
    w: (t) => (t < 0.55 ? 1.35 + 0.08 * t : 1.43 * Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2))),
    h: (t) => 1.0 + 0.3 * Math.max(0, (t - 0.55) / 0.45) ** 2,
    k: (t) => -0.5 + 0.65 * Math.max(0, (t - 0.72) / 0.28) ** 2,
    stripeH: 0.2,
    colors: {
      bottom: col('#2a2220'), side: red, stripe: white,
      rim: dark, inner: col('#d8d2c6'), floor: col('#6a6a66'), transom: red,
    },
  });
  // white wheelhouse with a red roof
  b.box(-1.15, 0.7, -2.4, 1.15, 1.75, 1.2, white);
  b.box(-1.16, 1.75, -2.2, 1.16, 2.2, 1.05, glass);
  b.box(-1.2, 2.2, -2.5, 1.2, 2.35, 1.3, red);
  // the roof monitors: a turret, a barrel and a nozzle (forward, and a second aft)
  for (const [z, s] of [[NOZZLE[2] - 0.6, 1], [-2.0, 0.8]]) {
    b.cyl(0, z, 2.35, 2.75, 0.28 * s, 0.24 * s, 10, brass);
    b.rod([0, 2.75, z], [0, 3.05, z + 0.9 * s], 0.11 * s, brass);
    b.cyl(0, z + 0.95 * s, 3.0, 3.12, 0.08 * s, 0.06 * s, 8, dark);
  }
  // a ladder mast with a blue lamp, and hose reels on deck
  b.rod([0, 2.35, -1.2], [0, 5.2, -1.2], 0.07, white);
  for (let y = 2.7; y < 5; y += 0.45) b.box(-0.22, y, -1.24, 0.22, y + 0.05, -1.16, white);
  b.box(-0.12, 5.2, -1.32, 0.12, 5.45, -1.08, col('#2f6bff'));
  for (const sg of [-1, 1]) {
    b.cyl(sg * 0.75, -3.6, 1.05, 1.6, 0.32, 0.32, 10, red);
    b.cyl(sg * 0.75, -3.6, 1.6, 1.64, 0.1, 0.1, 6, brass);
  }
  // a big number on the bow
  const bow = sec(0.8);
  for (const sg of [-1, 1]) b.quad([sg * (bow.w + 0.01), bow.h - 0.55, bow.z - 0.6], [sg * (bow.w + 0.01), bow.h - 0.55, bow.z + 0.4], [sg * (bow.w + 0.01), bow.h - 0.2, bow.z + 0.4], [sg * (bow.w + 0.01), bow.h - 0.2, bow.z - 0.6], white, [sg, 0, 0]);
  return {
    sternZ: -L / 2, gunwale: sec(0).h, noOutboard: true, standing: true, hideDriver: true,
    driver: [0.4, 0.1, 0], passenger: [-0.5, 0.3, -3], eye: [0.4, 2.55, 1.0],
    lights: [[-0.15, 5.5, -1.2], [0.15, 5.5, -1.2]],
  };
}

/** the fireboat's own behaviour (see abilities.js) */
export class Fireboat {
  constructor(g) {
    this.g = g;
    this.on = false;
    this.acc = 0;
    this.aim = 0; // monitor bearing, relative to the bow
    g.fires.enable(true);
  }

  trigger() {
    this.on = !this.on;
    this.g.audio.waterJet(this.on ? 1 : 0);
    if (this.on) this.g.ui.toast(this.g.fires.fire ? 'Cannons on: get within 45 m and they swing onto the fire' : 'Cannons on', 2200);
  }

  update(dt, p) {
    const g = this.g;
    if (!this.on) return;
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading), rx = fz, rz = -fx;
    const sc = p.spec.scale || 1;
    const nx = p.x + fx * NOZZLE[2] * sc, nz = p.z + fz * NOZZLE[2] * sc, ny = NOZZLE[1] * sc + (p.heave || 0);
    // swing onto a fire in reach; otherwise straight ahead, nudged by the helm
    const f = g.fires.fire;
    let tx, tz, ty = 0.2, onFire = false;
    if (f && !f.out) {
      const dx = f.x - nx, dz = f.z - nz, d = Math.hypot(dx, dz);
      const rel = Math.atan2(dx * fz - dz * fx, dx * fx + dz * fz); // bearing off the bow (+ = port)
      if (d < REACH && Math.abs(rel) < 2.2) { onFire = true; tx = f.x; tz = f.z; ty = f.y; }
    }
    const want = onFire ? Math.atan2((tx - nx) * rx + (tz - nz) * rz, (tx - nx) * fx + (tz - nz) * fz) : -p.steer * 0.35;
    this.aim += (want - this.aim) * Math.min(1, dt * 3);
    const D = onFire ? Math.hypot(tx - nx, tz - nz) : 30;
    const ax = fx * Math.cos(this.aim) + rx * Math.sin(this.aim), az = fz * Math.cos(this.aim) + rz * Math.sin(this.aim);
    if (!onFire) { tx = nx + ax * D; tz = nz + az * D; }
    // a ballistic jet (the spray particles' drag is allowed for: see spray.js)
    const T = 0.6 + D / 38, drag = 0.6;
    const vh = (D * drag) / (1 - Math.exp(-drag * T)), vy = (ty - ny + 0.5 * 9.8 * T * T) / T;
    this.acc += dt * 90;
    while (this.acc >= 1) {
      this.acc -= 1;
      const j = 0.04;
      g.spray.spawn(nx, ny, nz,
        ax * vh * (1 + (Math.random() - 0.5) * j) + p.vx, vy * (1 + (Math.random() - 0.5) * j), az * vh * (1 + (Math.random() - 0.5) * j) + p.vz,
        T + 0.25, 0.45 + Math.random() * 0.4);
    }
    if (onFire) g.fires.douse(dt);
    else {
      // soak whoever's where it comes down
      for (const b of g.traffic.boats) if (Math.hypot(b.x - tx, b.z - tz) < b.spec.L * 0.5 + 2) b.rock = Math.max(b.rock || 0, 0.8);
      if (Math.random() < dt * 4) g.spray.burst(tx, tz, 0, 0, 1.2);
    }
  }

  dispose() {
    this.g.audio.waterJet(0);
    this.g.fires.enable(false);
  }
}
