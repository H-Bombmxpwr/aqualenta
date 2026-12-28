// The planes' automatic landing (boats/jet.js), planned before it's flown: straight on while it slows for the turn, a
// turn, a straight, a turn, and a long straight final down the centreline (Dubins' shortest path for something that can
// only turn so tightly). The plan keeps well inside what the plane does in your own hands: how fast it can turn, how it
// gathers speed and brakes, how fast it sinks. Then it's steered along it with the same helm and throttle you have
// (steerAlong), so it rolls into its turns, and out of them, as it does when you fly it. It used to be moved along the
// line, turning at once and harder than the plane can. And since the whole way in is known, so is how long it takes:
// the countdown on the flight panel.
//
// Pure functions. A pose is { x, z, h }: heading h goes (sin h, cos h), and grows to the left as you look along it.

const SIGHT = 14, SEEN = 2800, LOOKS = 10; // s: how far ahead the planes look at the ground, but no further (m) than you see from
// one: they'd climb for mountains still lost in the haze; how many spots on it a step
const LET_GO = 9; // m/s: how fast a peak they've passed is let go of
const UP = 30, DOWN = 15, HEAVE = 14; // m/s: the fastest they climb and sink; m/s²: how fast one can turn into the other
const STEEP = 0.12; // a very fast one climbs quicker, at this much of its speed (it has less time to, once it sees a mountain)

/** The height a plane holds over the ground (jet.js), smoothly. It used to look at seven spots strung out over up to 6 km
 *  ahead, and climb, sink or fly level at once by what it saw there: over mountains, peaks came and went between the
 *  spots, and it nodded up and flat again the whole way across. */
export class HeightHold {
  top = 0; // the highest ground ahead, or just passed
  slide = 0;

  /** the highest ground to clear: h(d) is its height d m ahead, v the speed. The spots move along a little every step, so
   *  that a few steps see all of the way; what they've seen is held on to meanwhile, and so is a peak just passed */
  look(dt, h, v) {
    const far = Math.min(SEEN, SIGHT * Math.max(25, v));
    this.slide = (this.slide + 0.3) % 1;
    let top = h(0);
    for (let i = 0; i < LOOKS; i++) top = Math.max(top, h(((i + this.slide) / LOOKS) * far));
    return (this.top = Math.max(top, this.top - LET_GO * dt));
  }

  /** the climb (m/s, down negative) from what it was, to make up `off` m at speed v: eased into, and out of again as it gets there */
  climb(dt, off, was, v = 0) {
    const up = Math.max(UP, v * STEEP), heave = HEAVE * (up / UP);
    const want = Math.max(-DOWN, Math.min(up, off * 0.45));
    return was + Math.max(-heave * dt, Math.min(heave * dt, want - was));
  }
}

const TAU = Math.PI * 2;
const mod = (a) => ((a % TAU) + TAU) % TAU;
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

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

// along a leg turning k rad/m from pose P
function along(P, k, s) {
  if (!k) return { x: P.x + Math.sin(P.h) * s, z: P.z + Math.cos(P.h) * s, h: P.h };
  const h = P.h + k * s;
  return { x: P.x - (Math.cos(h) - Math.cos(P.h)) / k, z: P.z + (Math.sin(h) - Math.sin(P.h)) / k, h };
}

/** `lead` m straight on from pose A, the shortest way from there to pose B turning no tighter than R (m), then `final` m
 *  straight on: { L: its length, final, legs: [[turn (rad/m), length]], at(s): { x, z, h } s metres along (past the
 *  end: straight on) } */
export function planPath(A, B, R, final = 0, lead = 0) {
  const A1 = along(A, 0, lead), dz = B.z - A1.z, dx = B.x - A1.x, th = Math.atan2(dx, dz), d = Math.hypot(dx, dz) / R;
  let best = null, len = Infinity;
  for (const w of words(mod(A.h - th), mod(B.h - th), d)) {
    // (a whole turn round that rounding made out of none)
    for (const k of [1, 3]) if (TAU - w[k] < 1e-6) w[k] = 0;
    const l = w[1] + w[2] + w[3];
    if (l < len) { len = l; best = w; }
  }
  const [s1, t, p, q, s2] = best, legs = [[0, lead], [s1 / R, t * R], [0, p * R], [s2 / R, q * R], [0, final]], starts = [{ x: A.x, z: A.z, h: A.h }];
  for (const [k, l] of legs) starts.push(along(starts[starts.length - 1], k, l));
  const L = legs.reduce((n, e) => n + e[1], 0);
  return {
    L, final, legs,
    at(s) {
      let i = 0;
      while (i < legs.length - 1 && s > legs[i][1]) s -= legs[i++][1];
      return along(starts[i], legs[i][0], s);
    },
  };
}

export const TOUCH_V = 80; // m/s (155 kn) over the wire, and for the last SETTLE m before it
const SETTLE = 120;
export const BRAKE = 40, GATHER = 24, BURN = 36; // m/s²: the air brakes out, gathering speed, and with the afterburner lit
const EASY = 0.85; // of the brakes, and
const SHARE = 0.75; // of the helm: what the plan uses of them. The rest is for keeping to it
const LONG = 2500; // m: a straight worth lighting the afterburner for
const STEP = 20; // m between the speeds worked out along the way
const FINALS = [1000, 1600, 2600, 4200, 7000, 12000]; // m straight down the centreline at the end: the shortest there's time to come down in

// the way down: 4.9 m/s at the end (3.5° at landing speed), up to 14.9 m/s before that, eased from one to the other
const FLARE = 4.9, SINK = 10, FROM = 4, OVER = 3;
/** the height over the deck to be at, t s before the touchdown */
export function heightAt(t) {
  const x = clamp((t - FROM) / OVER, 0, 1);
  return FLARE * t + SINK * (OVER * (x ** 3 - x ** 4 / 2) + Math.max(0, t - FROM - OVER));
}
/** s it takes to come down from h m over the deck, the push over into it included */
const downFrom = (h) => (h + SINK * (FROM + OVER / 2)) / (FLARE + SINK) + 1;

// how fast it goes along a way, turning at `vt` m/s and starting at v (easy: no faster than this on the straights): { speed(d), time(d): d m from the touchdown }, or
// null if it can't be slow enough in time
function pace(way, v, vt, easy, { cruise, top }) {
  const N = Math.ceil(way.L / STEP), ds = way.L / N, V = new Float64Array(N + 1), T = new Float64Array(N + 1), brake = 2 * BRAKE * EASY * ds;
  // the most it may do at each point, from the end back
  let i = 0, end = way.L;
  for (let j = way.legs.length - 1; j >= 0; j--) {
    const [k, l] = way.legs[j], most = k ? vt : easy || (l > LONG ? top : Math.max(vt, cruise));
    end -= l;
    // (into and out of a turn it's already at the turn's speed: the roll takes a moment)
    for (; i <= N && way.L - i * ds >= end - 1e-6; i++) V[i] = i * ds <= SETTLE ? TOUCH_V : Math.min(most, Math.sqrt(V[i - 1] ** 2 + brake));
  }
  // and what it can be doing there, from where it is now
  let u = v;
  for (let n = N; n >= 0; n--) {
    if (n < N) u = u > V[n] ? Math.max(V[n], Math.sqrt(Math.max(0, u * u - brake))) : Math.min(V[n], Math.sqrt(u * u + 2 * (u < cruise ? GATHER : BURN) * EASY * ds));
    if (u > V[n] + 4 && n < N && (n * ds <= SETTLE || turning(way, way.L - n * ds))) return null;
    V[n] = u;
  }
  for (let n = 1; n <= N; n++) T[n] = T[n - 1] + (2 * ds) / Math.max(2, V[n] + V[n - 1]);
  const read = (A) => (d) => { const q = clamp(d / ds, 0, N), n = Math.min(N - 1, Math.floor(q)); return A[n] + (A[n + 1] - A[n]) * (q - n); };
  return { speed: read(V), time: read(T), t: T[N] };
}
function turning(way, s) {
  for (const [k, l] of way.legs) { if (s < l) return k !== 0 && l > 1; s -= l; }
  return false;
}

/** The way in flown for you, from pose A at v m/s, h m over the deck, to one of `ends` (touchdown poses: a runway has
 *  two), as quick as the plane can fly it. P: { cruise, top: m/s, turn: rad/s, the fastest its helm turns it }.
 *  { way: planPath's, end, speed(d): m/s to be doing d m from the touchdown, time(d): s from there, t: s in all } */
export function planLanding(A, ends, v, h, P) {
  let best = null;
  const turn = P.turn * SHARE, down = downFrom(h);
  for (const f of FINALS) {
    for (const vt of new Set([110, 140, 170, P.cruise, Math.max(P.cruise, v)])) {
      // (straight on first: slowing to the speed it turns at, or only as long as it takes to roll)
      const lead = v * 0.5 + Math.max(0, v * v - vt * vt) / (2 * BRAKE * EASY);
      for (const end of ends) {
        const way = planPath(A, { x: end.x - Math.sin(end.h) * f, z: end.z - Math.cos(end.h) * f, h: end.h }, vt / turn, f, lead);
        // (too close to come down in the time it takes flat out: slower, rather than round the houses)
        let p = null;
        for (const easy of [0, 200, 170, 140, 110]) if (!easy || easy >= vt) { p = pace(way, v, vt, easy, P); if (!p || p.t >= down) break; }
        if (!p || (p.t < down && f !== FINALS[FINALS.length - 1])) continue;
        if (!best || p.t < best.t) best = { way, end, ...p };
      }
    }
    if (best) return best;
  }
  return best;
}

/** Steering along a way: from `pose` at v m/s and turning at yaw rad/s, last reckoned s m along it, with a plane that takes `lag` s to answer the
 *  helm: { s: how far along it is now, off: m to the left of it, rate: rad/s to turn at, left positive } */
export function steerAlong(way, s, pose, v, lag, yaw) {
  let at = way.at(s);
  s += (pose.x - at.x) * Math.sin(at.h) + (pose.z - at.z) * Math.cos(at.h);
  at = way.at(s);
  const off = (pose.x - at.x) * Math.cos(at.h) - (pose.z - at.z) * Math.sin(at.h);
  // the turn there'll be when the plane has answered, and back on to the line, gently
  const on = (t) => way.at(clamp(s + v * t, 0, way.L)).h, bend = angle(on(lag + 0.5) - on(lag - 0.5));
  const back = -clamp((off * 1.1) / Math.max(20, v), -0.35, 0.35);
  return { s, off, rate: bend + 4 * angle(on(lag) + back - pose.h - yaw * lag) };
}
