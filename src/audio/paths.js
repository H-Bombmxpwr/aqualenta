// How a sound gets to you through the world: straight, round a corner, through a block, and back off the walls.
// After Cheng and Haken's real-time room acoustics (J. Acoust. Soc. Am. 128, 2410, 2010): rays find reflected and
// transmitted paths to a listener who hears in stereo, worked out some 15-30 times a second with the sound itself
// gliding between answers. Theirs traces a whole scene on the graphics card; here the world already knows how far
// any point is from land, so a few rays from the listener, walked in strides that long, are cheap enough.
//
// Pure functions: the world comes in as a field { sdf(x, z): m to land (negative on it), normal(x, z): the way out
// to the water, top(x, z): how high what stands there reaches }. Points are { x, y, z }. space.js plays the answers.

export const SOUND = 343; // m/s
const DEEP = 2.5; // m into land before anything stands in the way: a quay's own pavement is open air
const SKIP = 5; // m round either end that never blocks (a café stands against its own wall)

/** one ray from (x, z) along the unit (dx, dz): m to the first wall, or R with none */
export function ray(field, x, z, dx, dz, R) {
  let t = 0;
  for (let k = 0; k < 24 && t < R; k++) {
    const d = field.sdf(x + dx * t, z + dz * t);
    if (d < 0.15) return { dx, dz, d: t, hit: true };
    t += Math.max(0.6, d);
  }
  return { dx, dz, d: Math.min(t, R), hit: false };
}

/**
 * What stands round the listener: n rays all round, and the corners sound can bend round: wherever one ray stops
 * short and the next runs on, the edge between them is one, closed in on by halving the angle. A generator, pausing
 * every few rays so the work can be spread over frames; it returns { rays, corners: [{ x, z }], open: 0..1 }.
 */
export function* survey(field, x, z, n = 24, R = 160) {
  const at = (k) => { const a = (k / n) * Math.PI * 2; return ray(field, x, z, Math.sin(a), Math.cos(a), R); };
  const rays = [], corners = [];
  for (let k = 0; k < n; k++) { rays.push(at(k)); if (k % 4 === 3) yield; }
  for (let k = 0; k < n; k++) {
    let near = rays[k], far = rays[(k + 1) % n], a = k, b = k + 1;
    if (Math.abs(near.d - far.d) < 8) continue;
    if (near.d > far.d) { [near, far] = [far, near]; [a, b] = [b, a]; }
    for (let i = 0; i < 5; i++) {
      const m = (a + b) / 2, r = at(m);
      if (r.d < (near.d + far.d) / 2) { near = r; a = m; } else { far = r; b = m; }
    }
    // just past the edge, on the side that's open
    corners.push({ x: x + far.dx * (near.d + 2), z: z + far.dz * (near.d + 2) });
    yield;
  }
  return { rays, corners, open: rays.reduce((s, r) => s + r.d, 0) / (n * R) };
}
/** the whole survey at once */
export function surveyNow(...args) {
  const g = survey(...args);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}

/** m of buildings (or hillside) on the straight line from a to b */
export function crossed(field, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dz);
  let solid = 0, t = Math.min(SKIP, L / 2);
  const end = L - Math.min(SKIP, L / 2);
  for (let k = 0; k < 60 && t < end; k++) {
    const x = a.x + (dx * t) / L, z = a.z + (dz * t) / L, d = field.sdf(x, z) + DEEP;
    if (d > 0) { t += Math.max(1, d); continue; }
    if (a.y + (dy * t) / L < field.top(x, z)) solid += Math.min(3, end - t);
    t += 3;
  }
  return solid;
}

/**
 * The way a sound at S reaches the listener at L. corners: the survey's.
 * Returns { x, z: where it seems to come from, len: m it travels, gain 0..1 on top of the distance, cut: Hz above
 * which it's dulled, via: 'direct' | 'corner' | 'wall' }
 */
export function solve(field, L, S, corners) {
  const D = Math.hypot(S.x - L.x, S.y - L.y, S.z - L.z), solid = crossed(field, L, S);
  if (solid < 1) return { x: S.x, z: S.z, len: D, gain: 1, cut: 20000, via: 'direct' };
  // through the houses: what's left of it is low and dull
  const wall = { x: S.x, z: S.z, len: D, gain: 0.5 * Math.exp(-solid / 14), cut: 240 + 900 * Math.exp(-solid / 12), via: 'wall' };
  // round a corner that the source can see too, shortest way first
  const ways = corners.map(({ x, z }) => { const a = Math.hypot(x - L.x, z - L.z); return { x, z, a, len: a + Math.hypot(S.x - x, S.z - z) }; });
  ways.sort((p, q) => p.len - q.len);
  for (const q of ways) {
    if (q.len > D * 3 + 60) break;
    if (crossed(field, { x: q.x, y: L.y, z: q.z }, S) >= 1) continue;
    // the sharper the turn at the corner, the more it loses, the high notes first
    const cos = ((q.x - L.x) * (S.x - q.x) + (q.z - L.z) * (S.z - q.z)) / Math.max(1e-6, q.a * (q.len - q.a));
    const bend = Math.acos(Math.max(-1, Math.min(1, cos)));
    const gain = 0.8 * Math.exp(-bend * 0.6);
    if (gain / q.len < wall.gain / D) break;
    return { x: q.x, z: q.z, len: q.len, gain, cut: 600 + 6000 * Math.exp(-bend * 1.2), via: 'corner' };
  }
  return wall;
}

/** the source's first echoes off the walls the survey's rays found: up to n of [{ x, z: its mirror image, len }], soonest first */
export function echoes(field, L, S, rays, n = 2) {
  const found = [], half = (Math.PI / rays.length) * 1.5;
  for (const r of rays) {
    if (!r.hit || r.d < 1) continue;
    const hx = L.x + r.dx * r.d, hz = L.z + r.dz * r.d;
    r.n ||= field.normal(hx, hz); // (kept with the ray: a new ray, a new wall)
    const away = (S.x - hx) * r.n[0] + (S.z - hz) * r.n[1];
    if (away < 0.5) continue; // (behind that wall)
    const x = S.x - 2 * away * r.n[0], z = S.z - 2 * away * r.n[1], len = Math.hypot(x - L.x, z - L.z);
    // a mirror image is only heard where the wall is: along this very ray
    if (Math.acos(Math.max(-1, Math.min(1, ((x - L.x) * r.dx + (z - L.z) * r.dz) / Math.max(1e-6, len)))) > half) continue;
    if (crossed(field, { x: hx + r.n[0], y: L.y, z: hz + r.n[1] }, S) >= 1) continue;
    if (!found.some((e) => Math.hypot(e.x - x, e.z - z) < 6)) found.push({ x, z, len });
  }
  return found.sort((a, b) => a.len - b.len).slice(0, n);
}
