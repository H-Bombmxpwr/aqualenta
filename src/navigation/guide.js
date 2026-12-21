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

/** keeps a route to the current goal, worked out again when the boat or the goal moves on */
export class Guide {
  constructor() {
    this.path = null;
    this.goal = null;
    this.t = 0;
  }

  /** goal: { x, z } or null. Returns the polyline (or null) */
  update(dt, player, goal) {
    this.t -= dt;
    if (!goal) { this.path = this.goal = null; return null; }
    const moved = !this.goal || Math.hypot(goal.x - this.goal.x, goal.z - this.goal.z) > 5;
    if (moved || this.t <= 0) {
      this.t = 0.6;
      this.goal = { x: goal.x, z: goal.z };
      this.path = canalPath(player.x, player.z, goal.x, goal.z);
    } else if (this.path) this.path[0] = [player.x, player.z];
    return this.path;
  }
}
