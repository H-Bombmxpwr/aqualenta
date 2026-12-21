// The hydrofoil: a slender lagoon runabout on two sets of foils. Below about
// 20 kn it wallows like any heavy hull; above that, out on open water, the
// foils lift the hull clear, the drag all but vanishes and it flies along a
// metre up, at up to ~170 kn. A wake taken across the foils (or a knock) drops it back down.
import { hull } from './models.js';
import { col, shade } from '../world/meshbuilder.js';

const L = 8.4;
const TAKEOFF = 10.3, LAND = 9.5; // m/s: up on the foils above the first (20 kn), off below the second (18.5 kn)
const LIFT = 1.15; // m the hull rises when it's flying

export function modelHydrofoil(b) {
  // a racing foiler: graphite hull, a safety-orange flash, a bubble canopy,
  // twin tail fins and bright yellow foils you can see from across the lagoon
  const hullC = col('#2c3138'), orange = col('#ff6a1a'), deck = col('#3b4048'), foilC = col('#f2c230');
  const glass = col('#2f5566'), frame = col('#1a1d21'), steel = col('#8a9096');
  const sec = hull(b, {
    L, stations: 16,
    // long and narrow, a fine entry
    w: (t) => (t < 0.55 ? 1.05 + 0.08 * t : 1.13 * Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2))),
    h: (t) => 0.8 + 0.28 * Math.max(0, (t - 0.55) / 0.45) ** 2,
    k: (t) => -0.32 + 0.55 * Math.max(0, (t - 0.72) / 0.28) ** 2,
    stripeH: 0.2,
    colors: {
      bottom: col('#16191c'), side: hullC, stripe: orange,
      rim: orange, inner: deck, floor: col('#4a4f57'), transom: hullC,
    },
  });
  // a flush foredeck with an orange arrow down its spine
  const f0 = sec(0.58), f1 = sec(0.95);
  b.quad([-f0.w, f0.h + 0.02, f0.z], [f0.w, f0.h + 0.02, f0.z], [f1.w, f1.h + 0.02, f1.z], [-f1.w, f1.h + 0.02, f1.z], deck, [0, 1, 0]);
  b.quad([-0.12, f0.h + 0.03, f0.z], [0.12, f0.h + 0.03, f0.z], [0.02, f1.h + 0.03, f1.z - 0.2], [-0.02, f1.h + 0.03, f1.z - 0.2], orange, [0, 1, 0]);
  // the bubble canopy: a low teardrop of tinted glass in stepped rings, on a dark frame
  b.box(-0.9, 0.55, -0.9, 0.9, 0.95, 2.1, frame);
  const rings = [[0.82, 0.95, 1.12, -0.7, 1.95], [0.7, 1.12, 1.32, -0.5, 1.6], [0.5, 1.32, 1.46, -0.2, 1.1]];
  for (const [hw, y0, y1, z0, z1] of rings) b.box(-hw, y0, z0, hw, y1, z1, glass);
  b.rod([0, 1.46, -0.2], [0, 1.46, 1.1], 0.06, orange); // the canopy's spine
  b.rod([-0.85, 0.95, -0.8], [0, 1.6, -0.8], 0.06, orange); // and a roll hoop behind it
  b.rod([0.85, 0.95, -0.8], [0, 1.6, -0.8], 0.06, orange);
  // two seats aft, open
  for (const x of [-0.45, 0.45]) b.box(x - 0.3, 0.5, -2.3, x + 0.3, 0.95, -1.6, col('#e9e3d6'));
  // twin raked tail fins at the transom, orange-tipped
  for (const sg of [-1, 1]) {
    const x = sg * 0.8, z = -L / 2 + 0.35;
    b.quad([x, 0.9, z], [x, 0.9, z + 1.2], [x, 1.9, z + 0.1], [x, 1.9, z - 0.5], hullC, [sg, 0, 0]);
    b.quad([x, 0.9, z + 1.2], [x, 0.9, z], [x, 1.9, z - 0.5], [x, 1.9, z + 0.1], hullC, [-sg, 0, 0]);
    b.box(x - 0.05, 1.9, z - 0.55, x + 0.05, 2.05, z + 0.15, orange);
  }
  // the foils: a bow pair on raked struts, and a wide stern foil (yellow)
  const strut = (x, z, top, bot) => b.box(x - 0.06, bot, z - 0.2, x + 0.06, top, z + 0.2, steel);
  const bowZ = L * 0.28, sternZ = -L * 0.36;
  for (const sg of [-1, 1]) strut(sg * 0.75, bowZ, sec(0.78).k + 0.3, -1.45);
  b.box(-1.7, -1.5, bowZ - 0.3, 1.7, -1.42, bowZ + 0.35, foilC); // bow foil, wider than the hull
  b.box(-1.76, -1.53, bowZ - 0.36, -1.64, -1.15, bowZ + 0.3, orange); // its tip fins
  b.box(1.64, -1.53, bowZ - 0.36, 1.76, -1.15, bowZ + 0.3, orange);
  strut(0, sternZ, sec(0.14).k + 0.25, -1.4);
  b.box(-1.3, -1.45, sternZ - 0.28, 1.3, -1.38, sternZ + 0.3, foilC);
  // the drive leg and its propeller at the foot of the stern strut
  b.cyl(0, sternZ - 0.15, -1.48, -1.25, 0.12, 0.12, 8, steel);
  return {
    sternZ: -L / 2, gunwale: sec(0).h, noOutboard: true,
    driver: [0.35, 0.5, -0.1], passenger: [-0.4, 0.5, -1.9], eye: [0.3, 1.82, -0.25], // just over the canopy, as the racer's helmet would be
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
    if (p.bump > 1.1 && this.foil > 0.3) this._drop(p, 'Knocked off the foils!');
    const v = p.forwardSpeed;
    const open = (p.sea || 0) > 0.45;
    const up = this.foil > 0.5;
    const want = open && this.knock <= 0 && (up ? v > LAND : v > TAKEOFF) && (p.chop || 0) < 0.5;
    this.foil += ((want ? 1 : 0) - this.foil) * Math.min(1, dt * (want ? 0.9 : 2.6));
    const k = this.foil;
    // the hull's out of the water: the drag all but vanishes and the drive,
    // no longer pushing a hull, gets its full bite: ~170 kn flat out. Only up
    // on the foils (k is how far up); in the water it's a ~23 kn boat.
    m.drag *= 1 - 0.96 * k;
    m.thrust *= 1 + 1.6 * k;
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
