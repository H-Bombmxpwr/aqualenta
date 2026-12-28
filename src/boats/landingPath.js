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

const TOUCH_V = 80; // m/s (155 kn) over the wire, and for the last SETTLE m before it
const SETTLE = 120, UP_A = 80, DOWN_A = 80; // m/s²: how hard it gathers speed and brakes on the way in
const TURNS = [0.4, 0.6, 0.8, 1]; // rad/s: how hard it banks round, the gentlest that will do
const FINALS = [1000, 700, 450]; // m straight down the centreline at the end, the longest that will do

/** The way in flown for you, from pose A at v m/s to one of `ends` (touchdown poses: a runway has two), down within
 *  `limit` s if it can be: at the speed it has (cruising speed at least), or as much faster, up to `top`, and turning
 *  as much harder as that takes; failing that, the quickest there is. { way: planPath's, end, speed(d): m/s wanted d m
 *  from the touchdown, t: s it takes } */
export function planLanding(A, ends, v, { cruise, top }, limit) {
  const lo = Math.min(top, Math.max(v, cruise)), stop = Math.max(0, v * v - TOUCH_V * TOUCH_V) / (2 * DOWN_A) + SETTLE;
  let best = null;
  for (const turn of TURNS) for (let k = 0; k <= 5; k++) for (const f of [...FINALS, Math.max(FINALS[0], stop)]) for (const end of ends) {
    const peak = lo + ((top - lo) * k) / 5, R = Math.max(150, peak / turn);
    const way = planPath(A, { x: end.x - Math.sin(end.h) * f, z: end.z - Math.cos(end.h) * f, h: end.h }, R, f);
    if (way.L < stop) continue; // (no room to slow down in; the longest straight always has it)
    // (as fast as it may be and still brake in what's left)
    const speed = (d) => Math.min(peak, Math.sqrt(TOUCH_V * TOUCH_V + 2 * 0.85 * DOWN_A * Math.max(0, d - SETTLE)));
    const t = secondsIn(way.L, v, speed);
    if (!best || t < best.t) best = { way, end, speed, t };
    if (t <= limit) return best;
  }
  return best;
}
/** s to touchdown, d m from it at v m/s */
export const secondsIn = (d, v, speed) => timeIn(d, Math.max(1, v), speed, UP_A, DOWN_A);
/** its speed dt s on */
export const paceIn = (v, want, dt) => (want > v ? Math.min(want, v + UP_A * dt) : Math.max(want, v - DOWN_A * dt));
