// The planes' automatic landing, planned in one piece before it's flown (boats/jet.js): a turn, a straight, a turn, and
// a long straight final down the centreline (Dubins' shortest path for something that can only turn so tightly). Each
// piece runs into the next without a kink, so the plane is on the centreline and pointing down it from far out; it used
// to steer for the line and be eased onto it at the end, which showed as a slide sideways over the last few hundred
// metres. And since the whole way in is known, so is how long it takes: the countdown on the flight panel.
//
// Pure functions. A pose is { x, z, h }: heading h goes (sin h, cos h), and grows to the left as you look along it.

const SIGHT = 14, LOOKS = 10; // s: how far ahead the planes look at the ground; how many spots on it a step
const LET_GO = 9; // m/s: how fast a peak they've passed is let go of
const UP = 30, DOWN = 15, HEAVE = 14; // m/s: the fastest they climb and sink; m/s²: how fast one can turn into the other

/** The height a plane holds over the ground (jet.js), smoothly. It used to look at seven spots strung out over up to 6 km
 *  ahead, and climb, sink or fly level at once by what it saw there: over mountains, peaks came and went between the
 *  spots, and it nodded up and flat again the whole way across. */
export class HeightHold {
  top = 0; // the highest ground ahead, or just passed
  slide = 0;

  /** the highest ground to clear: h(d) is its height d m ahead, v the speed. The spots move along a little every step, so
   *  that a few steps see all of the way; what they've seen is held on to meanwhile, and so is a peak just passed */
  look(dt, h, v) {
    const far = SIGHT * Math.max(25, v);
    this.slide = (this.slide + 0.3) % 1;
    let top = h(0);
    for (let i = 0; i < LOOKS; i++) top = Math.max(top, h(((i + this.slide) / LOOKS) * far));
    return (this.top = Math.max(top, this.top - LET_GO * dt));
  }

  /** the climb (m/s, down negative) from what it was, to make up `off` m: eased into, and out of again as it gets there */
  climb(dt, off, was) {
    const want = Math.max(-DOWN, Math.min(UP, off * 0.45));
    return was + Math.max(-HEAVE * dt, Math.min(HEAVE * dt, want - was));
  }
}

const TAU = Math.PI * 2;
const mod = (a) => ((a % TAU) + TAU) % TAU;

// Dubins' four turn-straight-turn paths, for turns of radius 1 (a, b: the headings at either end, from the line
// between them, d long): [first turn's sign, its angle, the straight, second turn's angle, second turn's sign]
function words(a, b, d) {
  const sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b), c = Math.cos(a - b), out = [];
  const add = (s1, p2, t, q, s2) => { if (p2 >= 0) out.push([s1, mod(t), Math.sqrt(p2), mod(q), s2]); };
  const l = Math.atan2(cb - ca, d + sa - sb), r = Math.atan2(ca - cb, d - sa + sb);
  add(1, 2 + d * d - 2 * c + 2 * d * (sa - sb), l - a, b - l, 1);
  add(-1, 2 + d * d - 2 * c + 2 * d * (sb - sa), a - r, r - b, -1);
  const p1 = -2 + d * d + 2 * c + 2 * d * (sa + sb), p3 = -2 + d * d + 2 * c - 2 * d * (sa + sb);
  if (p1 >= 0) { const m = Math.atan2(-ca - cb, d + sa + sb) - Math.atan2(-2, Math.sqrt(p1)); add(1, p1, m - a, m - b, -1); }
  if (p3 >= 0) { const m = Math.atan2(ca + cb, d - sa - sb) - Math.atan2(2, Math.sqrt(p3)); add(-1, p3, a - m, b - m, 1); }
  return out;
}

/** the shortest way from pose A to pose B turning no tighter than R (m), then `final` m straight on:
 *  { L: its length, final, at(s): { x, z, h } s metres along (past the end: straight on) } */
export function planPath(A, B, R, final = 0) {
  const dz = B.z - A.z, dx = B.x - A.x, th = Math.atan2(dx, dz), d = Math.hypot(dx, dz) / R;
  let best = null, len = Infinity;
  for (const w of words(mod(A.h - th), mod(B.h - th), d)) {
    // (a whole turn round that rounding made out of none)
    for (const k of [1, 3]) if (TAU - w[k] < 1e-6) w[k] = 0;
    const l = w[1] + w[2] + w[3];
    if (l < len) { len = l; best = w; }
  }
  const [s1, t, p, q, s2] = best, legs = [[s1 / R, t * R], [0, p * R], [s2 / R, q * R], [0, final]], starts = [{ x: A.x, z: A.z, h: A.h }];
  // along a leg turning k rad/m from pose P
  const go = (P, k, s) => {
    if (!k) return { x: P.x + Math.sin(P.h) * s, z: P.z + Math.cos(P.h) * s, h: P.h };
    const h = P.h + k * s;
    return { x: P.x - (Math.cos(h) - Math.cos(P.h)) / k, z: P.z + (Math.sin(h) - Math.sin(P.h)) / k, h };
  };
  for (const [k, l] of legs) starts.push(go(starts[starts.length - 1], k, l));
  const L = legs.reduce((n, e) => n + e[1], 0);
  return {
    L, final,
    at(s) {
      let i = 0;
      while (i < 3 && s > legs[i][1]) s -= legs[i++][1];
      return go(starts[i], legs[i][0], s);
    },
  };
}

/** the way in to touch down at T { x, z, h } from pose A: turns no tighter than R, and `final` m straight down the
 *  centreline at the end; a shorter final (never under `least`) when you're too close in for the full one, and it
 *  would mean going right round again */
export function planLanding(A, T, R, final, least) {
  const way = (f) => planPath(A, { x: T.x - Math.sin(T.h) * f, z: T.z - Math.cos(T.h) * f, h: T.h }, R, f);
  let best = way(final);
  for (let f = final - 250; f >= least; f -= 250) { const w = way(f); if (w.L < best.L - R * 4) best = w; }
  return best;
}

/** seconds to fly the last d m from speed v, wanting speed(d) at each point, gaining `up` and shedding `down` m/s² */
export function timeIn(d, v, speed, up, down) {
  let t = 0;
  for (const ds = 10; d > 0; d -= ds) {
    const w = speed(d), dt = Math.min(ds, d) / Math.max(1, v);
    v = w > v ? Math.min(w, v + up * dt) : Math.max(w, v - down * dt);
    t += dt;
  }
  return t;
}
