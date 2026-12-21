// The hydrofoil: a slender lagoon runabout on two sets of foils. Below about
// 20 kn it wallows like any heavy hull; above that, out on open water, the
// foils lift the hull clear, the drag all but vanishes and it flies along a
// metre up. A wake taken across the foils (or a knock) drops it back down.
import { hull } from './models.js';
import { col, shade } from '../world/meshbuilder.js';

const L = 8.4;
const TAKEOFF = 10.3, LAND = 8.2; // m/s: up on the foils above the first, off below the second
const LIFT = 1.15; // m the hull rises when it's flying

export function modelHydrofoil(b) {
  const white = col('#f2efe8'), teal = col('#1f7f86'), steel = col('#5c6468'), glass = col('#1c2329');
  const sec = hull(b, {
    L, stations: 16,
    // long and narrow, a fine entry
    w: (t) => (t < 0.55 ? 1.05 + 0.08 * t : 1.13 * Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2))),
    h: (t) => 0.8 + 0.28 * Math.max(0, (t - 0.55) / 0.45) ** 2,
    k: (t) => -0.32 + 0.55 * Math.max(0, (t - 0.72) / 0.28) ** 2,
    stripeH: 0.16,
    colors: {
      bottom: col('#22333a'), side: white, stripe: teal,
      rim: col('#c9c4b8'), inner: col('#e8e4da'), floor: col('#9a8f7c'), transom: white,
    },
  });
  // foredeck and a low wraparound cabin
  const f0 = sec(0.58), f1 = sec(0.95);
  b.quad([-f0.w, f0.h + 0.02, f0.z], [f0.w, f0.h + 0.02, f0.z], [f1.w, f1.h + 0.02, f1.z], [-f1.w, f1.h + 0.02, f1.z], white, [0, 1, 0]);
  b.box(-0.95, 0.55, -0.6, 0.95, 1.25, 1.9, white);
  b.box(-0.96, 1.25, -0.4, 0.96, 1.62, 1.75, glass);
  b.box(-1.0, 1.62, -0.7, 1.0, 1.72, 1.95, teal);
  // cockpit seats aft
  for (const x of [-0.45, 0.45]) b.box(x - 0.3, 0.5, -2.2, x + 0.3, 0.95, -1.6, col('#e2ddd0'));
  // the foils: a bow pair on raked struts, and a wide stern foil
  const strut = (x, z, top, bot) => b.box(x - 0.05, bot, z - 0.18, x + 0.05, top, z + 0.18, steel);
  const bowZ = L * 0.28, sternZ = -L * 0.36;
  for (const sg of [-1, 1]) strut(sg * 0.75, bowZ, sec(0.78).k + 0.3, -1.45);
  b.box(-1.55, -1.5, bowZ - 0.3, 1.55, -1.42, bowZ + 0.35, steel); // bow foil, wider than the hull
  b.box(-1.6, -1.53, bowZ - 0.36, -1.48, -1.2, bowZ + 0.3, shade(steel, 0.9)); // its tip fins
  b.box(1.48, -1.53, bowZ - 0.36, 1.6, -1.2, bowZ + 0.3, shade(steel, 0.9));
  strut(0, sternZ, sec(0.14).k + 0.25, -1.4);
  b.box(-1.2, -1.45, sternZ - 0.28, 1.2, -1.38, sternZ + 0.3, steel);
  // the drive leg and its propeller at the foot of the stern strut
  b.cyl(0, sternZ - 0.15, -1.48, -1.25, 0.12, 0.12, 8, steel);
  return {
    sternZ: -L / 2, gunwale: sec(0).h, noOutboard: true,
    driver: [0.35, 0.5, -0.1], passenger: [-0.4, 0.5, -1.9], eye: [0.35, 1.55, 0.6],
  };
}

/** the hydrofoil's own behaviour (see abilities.js) */
export class Hydrofoil {
  constructor(g) {
    this.g = g;
    this.foil = 0; // 0 hull in the water .. 1 flying
    this.knock = 0; // seconds before it can lift again
    this.told = false;
  }

  pre(dt, p, m) {
    this.knock -= dt;
    // knocked off the foils by a hard bump
    if (p.bump > 1.4 && this.foil > 0.3) this._drop(p, 'Knocked off the foils!');
    const v = p.forwardSpeed;
    const open = (p.sea || 0) > 0.45;
    const up = this.foil > 0.5;
    const want = open && this.knock <= 0 && (up ? v > LAND : v > TAKEOFF) && (p.chop || 0) < 0.65;
    this.foil += ((want ? 1 : 0) - this.foil) * Math.min(1, dt * (want ? 0.9 : 2.6));
    const k = this.foil;
    m.drag *= 1 - 0.88 * k; // the hull's out of the water
    m.latDrag *= 1 + 0.8 * k; // and the foils bite in the turns
    m.turn *= 1 - 0.3 * k;
  }

  update(dt, p) {
    const g = this.g;
    if (this.foil > 0.85 && !this.told) {
      this.told = true;
      g.audio.whoosh();
      g.ui.toast('Up on the foils! Mind the other boats’ wakes', 2400);
    }
    if (this.foil < 0.1) this.told = false;
    // a wake across the foils at speed brings it down
    if (this.foil > 0.5 && this._crossingWake(p)) this._drop(p, 'A wake caught the foils!');
    p.lift = this.foil * LIFT;
    // smooth riding: the foils fly over the swell
    p.pitch *= 1 - 0.7 * this.foil;
    p.roll = p.roll * (1 - 0.5 * this.foil) - p.yawRate * 0.12 * this.foil; // and it banks into turns like a plane
    // thin plumes where the struts cut the water
    if (this.foil > 0.4 && p.speed > 8) {
      const fx = Math.sin(p.heading), fz = Math.cos(p.heading), rx = fz, rz = -fx;
      const n = Math.round(50 * dt + Math.random() * 0.5);
      for (let i = 0; i < n; i++) {
        const [ox, oz] = [[0.75, L * 0.28], [-0.75, L * 0.28], [0, -L * 0.36]][Math.floor(Math.random() * 3)];
        g.spray.spawn(p.x + rx * ox + fx * oz, 0.15, p.z + rz * ox + fz * oz,
          -fx * p.speed * 0.3 + rx * (Math.random() - 0.5) * 2, 1.2 + Math.random() * 1.5, -fz * p.speed * 0.3 + rz * (Math.random() - 0.5) * 2,
          0.5 + Math.random() * 0.4, 0.25 + Math.random() * 0.2);
      }
    }
  }

  _drop(p, msg) {
    this.knock = 2.5;
    this.foil = Math.min(this.foil, 0.35);
    p.pitchVel += 0.5;
    p.rollVel += (Math.random() - 0.5) * 0.8;
    this.g.spray.burst(p.x, p.z, 0, 0, 2.5);
    this.g.audio.bump(1.5);
    this.g.ui.toast(msg, 1800);
  }

  _crossingWake(p) {
    for (const b of this.g.traffic.boats) {
      if (!b.wake || b.speed < 3) continue;
      const fx = Math.sin(b.heading), fz = Math.cos(b.heading);
      const dx = p.x - b.x, dz = p.z - b.z;
      const along = -(dx * fx + dz * fz) - b.spec.L * 0.5;
      if (along < 1 || along > 30) continue;
      const lat = Math.abs(dx * fz - dz * fx);
      if (Math.abs(Math.sin(p.heading - b.heading)) > 0.35 && Math.abs(lat - (b.spec.beam * 0.5 + along * 0.35)) < 1.2) return true;
    }
    return false;
  }
}
