// The hydrofoil: a slender lagoon runabout on two sets of foils. Below about
// 20 kn it wallows like any heavy hull; above that, out on open water, the
// foils lift the hull clear, the drag all but vanishes and it flies along a
// metre up, at up to ~115 kn. A wake taken across the foils (or a knock) drops it back down.
import { hull } from './models.js';
import { col, shade } from '../world/meshbuilder.js';

const L = 8.4;
// m/s: up on the foils above the first (40 kn: past what it makes on W alone, so it takes the boost,
// Shift, to get there), off below the second (33 kn)
const TAKEOFF = 20.6, LAND = 17;
const LIFT = 1.15; // m the hull rises when it's flying

export function modelHydrofoil(b) {
  // a lagoon foiler in the Venetian launch tradition: ivory topsides with a
  // burgundy sheer stripe, a varnished mahogany deck, a brass-framed screen,
  // cream leather, a red-and-gold pennant astern, and bronze foils below
  const ivory = col('#efe6d2'), burgundy = col('#7a1f2b'), wood = col('#7a3e1f'), seam = col('#d8c7a0');
  const brass = col('#c49a3c'), bronze = col('#9c7a44'), leather = col('#e9dcc0'), glass = col('#2f4550');
  const sec = hull(b, {
    L, stations: 16,
    // long and narrow, a fine entry
    w: (t) => (t < 0.55 ? 1.05 + 0.08 * t : 1.13 * Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2))),
    h: (t) => 0.8 + 0.28 * Math.max(0, (t - 0.55) / 0.45) ** 2,
    k: (t) => -0.32 + 0.55 * Math.max(0, (t - 0.72) / 0.28) ** 2,
    stripeH: 0.16,
    colors: {
      bottom: col('#3b2a26'), side: ivory, stripe: burgundy,
      rim: wood, inner: col('#e8dcc4'), floor: wood, transom: wood,
    },
  });
  // the varnished foredeck, its planks picked out in pale seams, and a brass cleat
  const f0 = sec(0.58), f1 = sec(0.95);
  b.quad([-f0.w, f0.h + 0.02, f0.z], [f0.w, f0.h + 0.02, f0.z], [f1.w, f1.h + 0.02, f1.z], [-f1.w, f1.h + 0.02, f1.z], wood, [0, 1, 0]);
  for (const x of [-0.6, -0.3, 0, 0.3, 0.6]) {
    b.quad([x - 0.015, f0.h + 0.03, f0.z], [x + 0.015, f0.h + 0.03, f0.z], [x * 0.35 + 0.015, f1.h + 0.03, f1.z - 0.1], [x * 0.35 - 0.015, f1.h + 0.03, f1.z - 0.1], seam, [0, 1, 0]);
  }
  b.box(-0.18, f1.h + 0.02, f1.z - 0.6, 0.18, f1.h + 0.1, f1.z - 0.45, brass);
  // a low cabin-top in mahogany and a raked windscreen in a brass frame
  b.box(-0.9, 0.55, 0.2, 0.9, 1.0, 2.0, wood);
  b.box(-0.88, 1.0, 1.15, 0.88, 1.42, 1.22, glass);
  b.rod([-0.9, 1.0, 1.2], [-0.9, 1.44, 1.05], 0.03, brass);
  b.rod([0.9, 1.0, 1.2], [0.9, 1.44, 1.05], 0.03, brass);
  b.rod([-0.9, 1.44, 1.05], [0.9, 1.44, 1.05], 0.03, brass);
  // the open cockpit: cream leather seats, a bench aft
  // a flat sole across the cockpit, over the hull's V, and the seats on pedestals down to it
  b.box(-0.95, 0.05, -2.6, 0.95, 0.12, 0.25, wood);
  for (let z = -2.5; z < 0.2; z += 0.35) b.box(-0.95, 0.121, z, 0.95, 0.125, z + 0.02, seam);
  for (const x of [-0.45, 0.45]) {
    b.box(x - 0.12, 0.12, -0.12, x + 0.12, 0.5, 0.12, brass); // the pedestal
    b.box(x - 0.3, 0.5, -0.3, x + 0.3, 0.85, 0.3, leather);
    b.box(x - 0.3, 0.85, -0.38, x + 0.3, 1.25, -0.28, leather);
  }
  b.box(-0.85, 0.12, -2.35, 0.85, 0.5, -1.85, wood); // the bench's locker base
  b.box(-0.85, 0.5, -2.4, 0.85, 0.85, -1.8, leather);
  b.box(-0.85, 0.85, -2.5, 0.85, 1.2, -2.4, leather);
  // the stern: a brass flagstaff with a red-and-gold pennant
  const sz = -L / 2 + 0.3;
  b.rod([0, 0.85, sz], [0, 2.1, sz - 0.1], 0.025, brass);
  b.tri([0, 2.05, sz - 0.1], [0, 1.65, sz - 0.08], [0, 1.85, sz - 0.75], col('#a8262b'), [1, 0, 0]);
  b.tri([0, 1.65, sz - 0.08], [0, 2.05, sz - 0.1], [0, 1.85, sz - 0.75], col('#a8262b'), [-1, 0, 0]);
  b.box(-0.01, 1.83, sz - 0.6, 0.01, 1.88, sz - 0.2, col('#e0b84a'));
  // the foils: a bow pair on raked struts, and a wide stern foil, in bronze
  const strut = (x, z, top, bot) => b.box(x - 0.06, bot, z - 0.2, x + 0.06, top, z + 0.2, bronze);
  const bowZ = L * 0.28, sternZ = -L * 0.36;
  for (const sg of [-1, 1]) strut(sg * 0.75, bowZ, sec(0.78).k + 0.3, -1.45);
  b.box(-1.7, -1.5, bowZ - 0.3, 1.7, -1.42, bowZ + 0.35, bronze); // bow foil, wider than the hull
  b.box(-1.76, -1.53, bowZ - 0.36, -1.64, -1.15, bowZ + 0.3, brass); // its tip fins
  b.box(1.64, -1.53, bowZ - 0.36, 1.76, -1.15, bowZ + 0.3, brass);
  strut(0, sternZ, sec(0.14).k + 0.25, -1.4);
  b.box(-1.3, -1.45, sternZ - 0.28, 1.3, -1.38, sternZ + 0.3, bronze);
  // the drive leg and its propeller at the foot of the stern strut
  b.cyl(0, sternZ - 0.15, -1.48, -1.25, 0.12, 0.12, 8, bronze);
  return {
    sternZ: -L / 2, gunwale: sec(0).h, noOutboard: true,
    plate: [0, 0.5, -L / 2 - 0.03, 1.5], flag: [-0.75, 0.82, -3.85], // (the pennant's staff is on the centreline)
    driver: [0.45, 0.5, 0], passenger: [-0.45, 0.5, 0], eye: [0.45, 1.95, 0.25], // (over the windscreen, which is dark glass)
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
    const want = open && this.knock <= 0 && (up ? v > LAND : v > TAKEOFF && p.boosting); // (storms too: up on the foils it rides over the chop, see player.js)
    this.foil += ((want ? 1 : 0) - this.foil) * Math.min(1, dt * (want ? 0.9 : 2.6));
    const k = this.foil;
    // the hull's out of the water: the drag all but vanishes, and it keeps on
    // gathering speed, steadily, to ~115 kn (a touch quicker than the
    // speedboat). Only up on the foils (k is how far up); in the water it's a
    // ~37 kn boat (52 kn boosting) that needs the boost to reach the 40 kn it takes to lift.
    m.drag *= 1 - 0.9205 * k;
    m.thrust *= 1 + 0.05 * k;
    // in the water it handles well (see its spec); up on the foils it's a
    // different animal: slow to answer the helm, slow to turn, and it slides
    m.turn *= 1 - 0.5 * k;
    m.response *= 1 - 0.5 * k;
    m.latDrag *= 1 - 0.35 * k;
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
