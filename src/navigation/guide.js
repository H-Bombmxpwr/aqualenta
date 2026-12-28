// The way there, for the minimap: the shortest route along the canals from the
// boat to a goal (a taxi fare's stand, a delivery, the next trial gate), as a
// world-space polyline. A* over the canal graph's junctions with a city-block
// (Manhattan) estimate, kept to a box round the two ends so it stays cheap.
// Then any run with clear water all the way is pulled straight: across open
// water the line goes direct, while in the city it keeps to the canals. With
// no canal route at all (open water, a goal off the canals) it's one straight
// line, if the water's clear, or nothing (the arrow up top still points).
import { S, toWorld, toGrid, nodeNeighbors, nearestEdge, sdfWorld } from '../world/layout.js';

const CLEAR = 6; // m of water either side for a straight run

/** clear water all the way from a to b? */
function open(a, b) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / 5);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (Math.min(t, 1 - t) * L < 15) continue; // (the ends may be right by a quay)
    if (sdfWorld(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) < CLEAR) return false;
  }
  return true;
}

/** pull a route straight wherever the water allows: from each point, on to the farthest one in clear sight */
function straighten(pts) {
  const out = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    // on while the next point's still in clear sight (in the city that's soon: the canals are narrow)
    let j = i + 1;
    while (j + 1 < pts.length && open(pts[i], pts[j + 1])) j++;
    out.push(pts[j]);
    i = j;
  }
  return out;
}

const MARGIN = 10; // junctions of slack round the box the search may use
const MAX_NODES = 6000; // give up past this many expansions
const SUB = 4; // points per canal (they bend with the city's warp)

const key = (n) => `${n[0]},${n[1]}`;

/** world polyline from (x0, z0) to (x1, z1): along the canals in the city, straight across open water; or null */
export function canalPath(x0, z0, x1, z1) {
  if (open([x0, z0], [x1, z1])) return [[x0, z0], [x1, z1]]; // in sight across the water: go direct
  const r = gridPath(x0, z0, x1, z1);
  return r ? straighten(r) : null;
}

/** canalPath, or the water search run to the end at once (for tests and tools) */
export function canalPathFull(x0, z0, x1, z1) {
  const r = canalPath(x0, z0, x1, z1);
  if (r) return r;
  const job = waterPath(x0, z0, x1, z1);
  let v;
  do v = job.next(); while (!v.done);
  return v.value ? straighten(v.value) : null;
}

// ---- the fallback: A* over the water itself, on a square grid (for goals off the
// canal network: a lion's boat off a region, a stand out on the lagoon's edge) ----
class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(f, v) {
    const a = this.a; a.push([f, v]);
    let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]]; i = m;
      }
    }
    return top[1];
  }
}

/** the last water search's numbers (for tuning) */
export let waterStats = null;
const WATER_MAX = 2500000; // expansions before giving up
const C = 6; // grid step, m: fine enough for the narrowest canals

/** a generator: yields now and then (so it can run a few ms a frame), returns the polyline or null */
function* waterPath(x0, z0, x1, z1) {
  const D = Math.hypot(x1 - x0, z1 - z0);
  const pad = Math.min(2500, 200 + D * 0.5); // (room to swing round an island or a headland)
  const ox = Math.min(x0, x1) - pad, oz = Math.min(z0, z1) - pad;
  const W = Math.ceil((Math.abs(x1 - x0) + pad * 2) / C), H = Math.ceil((Math.abs(z1 - z0) + pad * 2) / C);
  if (W * H > 9e6) return null;
  const pass = new Int8Array(W * H); // 0 unknown, 1 water, -1 not
  const ok = (i, j) => {
    const k = j * W + i;
    if (!pass[k]) pass[k] = sdfWorld(ox + (i + 0.5) * C, oz + (j + 0.5) * C) > 0.6 ? 1 : -1;
    return pass[k] > 0;
  };
  // the nearest water cell to a point (the ends may be by a quay, or on a boat's deck)
  const snap = (x, z, R = 8) => {
    const ci = Math.floor((x - ox) / C), cj = Math.floor((z - oz) / C);
    for (let r = 0; r < R; r++)
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
        if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue;
        const i = ci + a, j = cj + b;
        if (i >= 0 && j >= 0 && i < W && j < H && ok(i, j)) return j * W + i;
      }
    return -1;
  };
  const s0 = snap(x0, z0), s1 = snap(x1, z1, 70); // (a goal ashore, like the hillside lion: to the nearest water, then straight up to it)
  if (s0 < 0 || s1 < 0) return null;
  const ti = s1 % W, tj = (s1 / W) | 0;
  const h = (i, j) => { const dx = Math.abs(i - ti), dz = Math.abs(j - tj); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
  const g = new Float32Array(W * H).fill(Infinity), from = new Int32Array(W * H).fill(-1);
  const heap = new Heap();
  g[s0] = 0;
  heap.push(h(s0 % W, (s0 / W) | 0), s0);
  const STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  let seen = 0, found = false, near = s0, nearH = Infinity;
  const closed = new Uint8Array(W * H);
  while (heap.size && seen++ < WATER_MAX) {
    if ((seen & 2047) === 0) yield;
    const k = heap.pop();
    if (closed[k]) continue;
    closed[k] = 1;
    if (k === s1) { found = true; break; }
    const hk = h(k % W, (k / W) | 0);
    if (hk < nearH) { nearH = hk; near = k; } // (the closest water reached, if the goal never is)
    const i = k % W, j = (k / W) | 0;
    for (const [di, dj, c] of STEPS) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= W || nj >= H || !ok(ni, nj)) continue;
      if (di && dj && !(ok(i + di, j) || ok(i, j + dj))) continue; // no squeezing between two corners of land
      const nk = nj * W + ni, ng = g[k] + c;
      if (ng < g[nk]) { g[nk] = ng; from[nk] = k; heap.push(ng + 1.4 * h(ni, nj), nk); } // (weighted: heads for the goal, near enough the shortest)
    }
  }
  waterStats = { seen, found, emptied: !heap.size, W, H, nearM: Math.round(nearH * C) };
  // no way through the water: as far as the water goes, then straight on (the arrow does the rest)
  const last = found ? s1 : near;
  if (!found && last === s0) return null;
  const out = [];
  for (let k = last; k >= 0; k = from[k]) out.push([ox + ((k % W) + 0.5) * C, oz + (((k / W) | 0) + 0.5) * C]);
  out.reverse();
  // thin it (every few cells) before it's straightened
  const thin = [[x0, z0]];
  for (let i = 2; i < out.length - 1; i += 2) thin.push(out[i]);
  thin.push([x1, z1]);
  return thin;
}

function gridPath(x0, z0, x1, z1) {
  const [ga, gb] = [toGrid(x0, z0), toGrid(x1, z1)];
  const ea = nearestEdge(ga[0], ga[1]), eb = nearestEdge(gb[0], gb[1]);
  if (!ea || !eb || ea.dist > S * 0.6 || eb.dist > S * 0.6) return null;
  // the same canal: straight along it
  const same = (key(ea.a) === key(eb.a) && key(ea.b) === key(eb.b)) || (key(ea.a) === key(eb.b) && key(ea.b) === key(eb.a));
  if (same) return [[x0, z0], [x1, z1]];
  const lo = [Math.min(ea.a[0], eb.a[0]) - MARGIN, Math.min(ea.a[1], eb.a[1]) - MARGIN];
  const hi = [Math.max(ea.a[0], eb.a[0]) + MARGIN, Math.max(ea.a[1], eb.a[1]) + MARGIN];
  const goals = new Map([[key(eb.a), eb.t], [key(eb.b), 1 - eb.t]]); // node -> share of its canal still to go
  const h = (n) => Math.abs(n[0] - eb.a[0]) + Math.abs(n[1] - eb.a[1]);
  const g = new Map(), from = new Map(), open = [];
  const push = (n, cost, prev) => {
    const k = key(n);
    if (g.has(k) && g.get(k) <= cost) return;
    g.set(k, cost); from.set(k, prev);
    open.push({ n, f: cost + h(n), cost });
  };
  // start from both ends of the boat's canal, costed by how far along it they are
  push(ea.a, ea.t, null);
  push(ea.b, 1 - ea.t, null);
  let end = null, best = Infinity, seen = 0;
  while (open.length && seen++ < MAX_NODES) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const { n, cost } = open[bi];
    open[bi] = open[open.length - 1]; open.pop();
    if (cost > g.get(key(n)) || cost >= best) continue;
    const k = key(n);
    if (goals.has(k) && cost + goals.get(k) < best) { best = cost + goals.get(k); end = n; }
    for (const m of nodeNeighbors(n[0], n[1])) {
      if (m[0] < lo[0] || m[1] < lo[1] || m[0] > hi[0] || m[1] > hi[1]) continue;
      push(m, cost + 1, n);
    }
  }
  if (!end) return null;
  // junctions back to the start, then out to world space with the bends
  const nodes = [];
  for (let n = end; n; n = from.get(key(n))) nodes.unshift(n);
  const out = [[x0, z0]];
  for (let i = 0; i < nodes.length; i++) {
    const [ni, nj] = nodes[i];
    if (i > 0) {
      const [pi, pj] = nodes[i - 1];
      for (let s = 1; s < SUB; s++) {
        const t = s / SUB;
        out.push(toWorld((pi + (ni - pi) * t) * S, (pj + (nj - pj) * t) * S));
      }
    }
    out.push(toWorld(ni * S, nj * S));
  }
  out.push([x1, z1]);
  return out;
}

/** keeps a route to the current goal, worked out again when the boat or the goal moves on.
 * Near goals (or in sight) are found at once; far ones off the canal network by a water
 * search that runs a few ms a frame, the old line staying up meanwhile */
export class Guide {
  /** round: takes a route and gives it back clear of what stands in open water (the Lion Quay) */
  constructor(round = (path) => path) {
    this.round = round;
    this.path = null;
    this.goal = null;
    this.t = 0;
    this.job = null;
  }

  /** goal: { x, z } or null. Returns the polyline (or null) */
  update(dt, player, goal) {
    this.t -= dt;
    if (!goal) { this.path = this.goal = null; this.job = null; return null; }
    const moved = !this.goal || Math.hypot(goal.x - this.goal.x, goal.z - this.goal.z) > 5;
    if (moved) this.path = null;
    if (moved || (this.t <= 0 && !this.job)) {
      const far = Math.hypot(goal.x - player.x, goal.z - player.z);
      this.t = far > 600 ? 4 : 0.6; // (long ways: less often)
      this.goal = { x: goal.x, z: goal.z };
      const r = canalPath(player.x, player.z, goal.x, goal.z);
      if (r) { this.path = this.round(r); this.job = null; }
      else this.job = { it: waterPath(player.x, player.z, goal.x, goal.z) };
    }
    // the water search: a slice of it each frame
    if (this.job) {
      const t0 = performance.now();
      let v;
      do v = this.job.it.next(); while (!v.done && performance.now() - t0 < 4);
      if (v.done) {
        this.job = null;
        if (v.value) this.path = this.round(straighten(v.value));
      }
    }
    if (this.path) this.path[0] = [player.x, player.z];
    return this.path;
  }
}
