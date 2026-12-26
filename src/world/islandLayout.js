// Island layout (no geometry): where islands are, their shorelines, heights and
// signed distance. See islands.js for how they are built.
//
// Natural islands out in the lakes, with a Tuscan / Florentine countryside look:
// beaches, rolling hills, cypresses, umbrella pines, olive groves, vineyards,
// golden wheat fields, stone walls, villas, farmhouses with dovecote towers and
// hilltop chapels.
//
// Islands are defined in grid space on a coarse grid (one candidate per G x G
// block). Each is a pure function of the seed, sized from a single rock to big
// hilly islands, kept well clear of the city, and plenty of blocks stay empty
// so there is always free water. Their signed distance joins the city's in
// layout.sdfGrid, so collisions, the camera, AI routes and the minimap all agree.
import { hash, vnoise } from '../core/rng.js';
import { S, cellOpen, lighthouseCell, toGrid, toWorld } from './layout.js';
import { regionSdf, inRegionLagoon } from './regions/index.js';

export const G = 144; // coarse island grid: 2 cells (a literal: layout.js and this module import each other)
export const G2 = 8000; // much coarser grid for the giant islands
const CLEAR = 24; // min distance (m) from an island to any city block

// fits in open water: every cell within ext of (cx, cz) is lake, none has a lighthouse
function fits(cx, cz, ext) {
  for (let ci = Math.floor((cx - ext) / S); ci <= Math.floor((cx + ext) / S); ci++)
    for (let cj = Math.floor((cz - ext) / S); cj <= Math.floor((cz + ext) / S); cj++)
      if (!cellOpen(ci, cj) || lighthouseCell(ci, cj)) return false;
  return true;
}

const memo = new Map();
export function resetIslands() {
  memo.clear();
}
function cached(key, fn) {
  let v = memo.get(key);
  if (v === undefined) {
    if (memo.size > 20000) memo.clear();
    v = fn();
    memo.set(key, v);
  }
  return v;
}


// Raw candidate for a coarse block, before checking it fits in the water.
function candidate(I, J) {
  return cached(`c${I},${J}`, () => {
    if (hash(I, J, 9500) > 0.2) return null; // ~80% of blocks: open water, no island
    const k = hash(I, J, 9501);
    let kind, R;
    if (k < 0.18) { kind = 'rock'; R = 3.5 + hash(I, J, 9502) * 5; }
    else if (k < 0.56) { kind = 'small'; R = 10 + hash(I, J, 9502) * 12; }
    else if (k < 0.84) { kind = 'medium'; R = 25 + hash(I, J, 9502) * 17; }
    else { kind = 'large'; R = 46 + hash(I, J, 9502) * 32; }
    const jit = Math.max(0, G / 2 - R * 1.25);
    return {
      I, J, kind, R,
      cx: (I + 0.5) * G + (hash(I, J, 9503) - 0.5) * 2 * jit,
      cz: (J + 0.5) * G + (hash(I, J, 9504) - 0.5) * 2 * jit,
    };
  });
}

// ---- giant islands: 850-2000 m radius (1.7-4 km across), each sitting in a
// lagoon of its own that the city wraps around (layout.rawOpen opens it).
// Half are wild forest, half carry a sizeable village. They are built cell by
// cell (giantIslands.js), so their size costs nothing extra.
function hugeCandidate(I, J) {
  return cached(`hc${I},${J}`, () => {
    if (hash(I, J, 9600) > 0.27) return null; // plenty of open water stays island-free
    const R = 850 + hash(I, J, 9601) * 1150;
    const jit = G2 * 0.25;
    const cx = (I + 0.5) * G2 + (hash(I, J, 9602) - 0.5) * 2 * jit, cz = (J + 0.5) * G2 + (hash(I, J, 9603) - 0.5) * 2 * jit;
    if (Math.hypot(cx, cz) < R * 1.3 + 900) return null; // keep the start in the city
    return { I, J, R, cx, cz };
  });
}

export function hugeIslandAt(I, J) {
  return cached(`h${I},${J}`, () => {
    const c = hugeCandidate(I, J);
    if (!c) return null;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        if (!a && !b) continue;
        const n = hugeCandidate(I + a, J + b);
        if (n && Math.hypot(n.cx - c.cx, n.cz - c.cz) < (n.R + c.R) * 1.3 + 600 && (n.R > c.R || (n.R === c.R && a + b > 0))) return null;
      }
    const R = c.R;
    const h = (k) => hash(I, J, 9610 + k);
    const isl = {
      id: `H${I},${J}`, I, J, kind: 'huge', R, cx: c.cx, cz: c.cz,
      peak: 110 + h(0) * 130, beach: 0.985, town: null, towns: [],
      harm: [[0.14 * h(1), h(2) * 6.28], [0.09 * h(3), h(4) * 6.28], [0.06 * h(5), h(6) * 6.28], [0.035 * h(7), h(8) * 6.28]],
      hill2: { a: h(10) * 6.28, d: 0.3 + h(11) * 0.3, s: 0.5 + h(12) * 0.4 },
    };
    // towns on levelled stretches of coast: one big town, and a village or two
    // more on the larger islands. The rest is forest, farmland and mountains.
    const nTowns = 2 + (R > 1300 ? 1 : 0) + (h(9) < 0.35 ? 1 : 0);
    for (let k = 0; k < 16 && isl.towns.length < nTowns; k++) {
      const th = hash(I, J, 9630 + k) * 6.28;
      const r = isl.towns.length === 0 ? 150 + R * 0.08 : 75 + hash(I, J, 9640 + k) * 70;
      const rr = shoreRadius(isl, th) - r * 0.85 - 20;
      const t = { th, x: c.cx + Math.cos(th) * rr, z: c.cz + Math.sin(th) * rr, r, y: 2.4 + hash(I, J, 9645 + k) * 2.5, main: isl.towns.length === 0 };
      if (isl.towns.some((o) => Math.hypot(o.x - t.x, o.z - t.z) < (o.r + t.r) * 1.6 + 250)) continue;
      isl.towns.push(t);
    }
    isl.town = isl.towns[0] || null;
    // rivers right across, shore to shore (two on the biggest), clear of the village
    isl.rivers = [];
    const want = R > 1200 ? 2 : 1;
    for (let k = 0; k < 24 && isl.rivers.length < want; k++) {
      const g = (n) => hash(I, J, 9650 + k * 7 + n);
      const dir = g(0) * Math.PI;
      if (isl.rivers.some((r) => Math.abs(Math.sin(r.dir - dir)) < 0.6)) continue;
      const off = (g(1) - 0.5) * R * 0.5;
      const rv = { dir, dx: Math.cos(dir), dz: Math.sin(dir), px: c.cx - Math.sin(dir) * off, pz: c.cz + Math.cos(dir) * off,
        hw: 15 + g(2) * 4, amp: 40 + g(3) * 80, k: (Math.PI * 2) / (700 + g(4) * 700), ph: g(5) * 6.28 };
      if (isl.towns.some((t) => riverDist(rv, t.x, t.z) < t.r * 1.45 + rv.hw + 15)) continue;
      isl.rivers.push(rv);
    }
    return isl;
  });
}

/** is grid cell (ci, cj) inside a giant island's lagoon (forced open water)? */
export function lagoonOpen(ci, cj) {
  const gx = (ci + 0.5) * S, gz = (cj + 0.5) * S;
  return hugeNear(gx, gz).some((h) => Math.hypot(gx - h.cx, gz - h.cz) < h.R * 1.25 + 230);
}
/** distance (m, roughly) from a grid point to the nearest giant island's shore; negative on it */
export function giantShoreDist(gx, gz) {
  let d = 1e9;
  for (const h of hugeNear(gx, gz)) {
    const dx = gx - h.cx, dz = gz - h.cz;
    d = Math.min(d, Math.hypot(dx, dz) - shoreRadius(h, Math.atan2(dz, dx)));
  }
  return d;
}
/** is a grid point on (or within `margin` of) a giant island? */
export function nearGiant(gx, gz, margin = 0) {
  return hugeNear(gx, gz).some((h) => Math.hypot(gx - h.cx, gz - h.cz) < h.R * 1.2 + margin);
}

export function hugeNear(gx, gz) {
  const I = Math.floor(gx / G2), J = Math.floor(gz / G2);
  const out = [];
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const h = hugeIslandAt(I + a, J + b); if (h) out.push(h); }
  return out;
}

// Validated island for a coarse block (or null).
export function islandAt(I, J) {
  return cached(`i${I},${J}`, () => {
    const c = candidate(I, J);
    if (!c) return null;
    // islets are welcome in a giant's lagoon, just not touching its shore
    if (giantShoreDist(c.cx, c.cz) < c.R * 1.3 + 35) return null;
    if (inRegionLagoon(c.cx, c.cz, c.R * 1.3 + 40)) return null; // the regions bring their own
    // bigger neighbours win overlaps
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        if (!a && !b) continue;
        const n = candidate(I + a, J + b);
        if (!n) continue;
        if (Math.hypot(n.cx - c.cx, n.cz - c.cz) < (n.R + c.R) * 1.25 + 14 && (n.R > c.R || (n.R === c.R && a + b > 0))) return null;
      }
    // shrink until it fits in open water, clear of the city and lighthouses
    for (const s of [1, 0.8, 0.64, 0.5, 0.38]) {
      const R = c.R * s;
      if (R < 3) break;
      if (!fits(c.cx, c.cz, R * 1.25 + CLEAR)) continue;
      const kind = R < 9 ? 'rock' : R < 24 ? 'small' : R < 44 ? 'medium' : 'large';
      const peak = kind === 'rock' ? 1.2 + hash(I, J, 9505) * 1.6
        : kind === 'small' ? 2.5 + hash(I, J, 9505) * 4
          : kind === 'medium' ? 7 + hash(I, J, 9505) * 8 : 13 + hash(I, J, 9505) * 14;
      const h = (k) => hash(I, J, 9510 + k);
      return {
        id: `${I},${J}`, I, J, kind, R, peak, cx: c.cx, cz: c.cz,
        harm: [[0.12 * h(0), h(1) * 6.28], [0.08 * h(2), h(3) * 6.28], [0.05 * h(4), h(5) * 6.28]],
        // a second hill on big islands
        hill2: kind === 'large' || kind === 'medium'
          ? { a: h(6) * 6.28, d: 0.35 + h(7) * 0.25, s: 0.55 + h(8) * 0.35 } : null,
      };
    }
    return null;
  });
}

export function shoreRadius(isl, th) {
  let k = 1;
  isl.harm.forEach(([amp, ph], n) => { k += amp * Math.sin((n + 1) * th + ph); });
  return isl.R * k;
}

/** signed distance (grid space) to the nearest island shore; large when none */
/** distance from a grid point to a river's (gently snaking) centre line */
export function riverDist(rv, gx, gz) {
  const ax = gx - rv.px, az = gz - rv.pz;
  const along = ax * rv.dx + az * rv.dz, across = -ax * rv.dz + az * rv.dx;
  return Math.abs(across - rv.amp * Math.sin(along * rv.k + rv.ph)) * 0.92;
}
/** how far a point is from open river water (negative = in the river) */
export function riverEdge(isl, gx, gz) {
  let e = 1e3;
  for (const rv of isl.rivers || []) e = Math.min(e, riverDist(rv, gx, gz) - rv.hw);
  return e;
}

/** how wooded a giant island is at a point: 0 = open farmland, 1 = deep forest */
export function forestAt(isl, gx, gz, y) {
  let f = vnoise(gx / 330, gz / 330, 9560) * 0.9 + vnoise(gx / 90, gz / 90, 9561) * 0.25 + 0.35;
  if (y > isl.peak * 0.25) f += 0.35; // the mountains are wooded
  if (y > isl.peak * 0.85) f -= 0.8; // bare rocky summits
  return Math.max(0, Math.min(1, f * 1.6 - 0.2));
}

export function islandSdf(gx, gz) {
  const I = Math.floor(gx / G), J = Math.floor(gz / G);
  let d = 1e3;
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++) {
      const isl = islandAt(I + a, J + b);
      if (!isl) continue;
      const dx = gx - isl.cx, dz = gz - isl.cz;
      const r = Math.hypot(dx, dz);
      if (r - isl.R * 1.3 > d) continue;
      d = Math.min(d, (r - shoreRadius(isl, Math.atan2(dz, dx))) * 0.9);
    }
  d = Math.min(d, regionSdf(gx, gz)); // the regions' own land (regions/)
  for (const isl of hugeNear(gx, gz)) {
    const dx = gx - isl.cx, dz = gz - isl.cz;
    const r = Math.hypot(dx, dz);
    if (r - isl.R * 1.4 > d) continue;
    // land is the island minus its rivers
    d = Math.min(d, Math.max((r - shoreRadius(isl, Math.atan2(dz, dx))) * 0.9, -riverEdge(isl, gx, gz)));
  }
  return d;
}

export function islandsNear(gx, gz, rad = 1) {
  const I = Math.floor(gx / G), J = Math.floor(gz / G);
  const out = [];
  for (let a = -rad; a <= rad; a++) for (let b = -rad; b <= rad; b++) { const i = islandAt(I + a, J + b); if (i) out.push(i); }
  return out.concat(hugeNear(gx, gz));
}

/** terrain height of an island at a grid point (below 0 = under water) */
const GIANT_PLAIN = 1.3; // a giant island's lowest land behind the beach (m): above high tide (0.42) and acqua alta (1.0)

export function islandHeight(isl, gx, gz) {
  let h = landHeight(isl, gx, gz);
  if (isl.rivers && isl.rivers.length) {
    // the river valley: a deep bed, then low banks rising gently into the hills.
    // Applied to the beach and shallows too, so river mouths open cleanly to the lake.
    const e = riverEdge(isl, gx, gz);
    if (e < 0) h = Math.min(h, Math.max(-3, -0.6 + e * 0.35));
    else h = Math.min(h, 0.3 + e * 0.12 + Math.max(0, e - 12) * 0.3);
  }
  return h;
}

function landHeight(isl, gx, gz) {
  const dx = gx - isl.cx, dz = gz - isl.cz;
  const th = Math.atan2(dz, dx);
  const rho = Math.hypot(dx, dz) / shoreRadius(isl, th);
  if (isl.kind === 'rock') {
    // knobbly rock straight out of the water
    const base = isl.peak * Math.pow(Math.max(0, 1 - rho * rho), 0.7);
    return rho > 1 ? -0.6 * (rho - 1) * 6 - 0.2 : base + vnoise(gx / 2.5, gz / 2.5, 9520) * 0.35 - 0.2;
  }
  if (isl.kind === 'huge') {
    // giants: the waterline sits exactly on the shore the collisions use
    // (a 1.5 km island's beach is tens of metres wide, so work in metres)
    // The beach climbs steadily to the coastal plain (GIANT_PLAIN, above the
    // usual high tide), never dipping behind its crest: a low strip there
    // flooded at high water and looked like a sliver of land offshore.
    const out = (rho - 1) * isl.R;
    if (out >= 0) return -0.08 - Math.min(3, out * 0.12);
    if (rho > isl.beach) {
      const k = Math.min(1, -out / ((1 - isl.beach) * isl.R));
      return -0.02 + (GIANT_PLAIN + 0.02) * k * (2 - k);
    }
  }
  if (rho >= 1) return -0.25 - (rho - 1) * 4;
  const beach = isl.beach || 0.86;
  if (rho > beach) return 0.55 * (1 - (rho - beach) / (1 - beach)) - 0.25;
  const t = 1 - rho / beach;
  let h = 0.3 + (isl.peak - 0.3) * Math.pow(t * t * (3 - 2 * t), 1.25);
  if (isl.hill2) {
    const hx = isl.cx + Math.cos(isl.hill2.a) * isl.R * isl.hill2.d, hz = isl.cz + Math.sin(isl.hill2.a) * isl.R * isl.hill2.d;
    const e = Math.hypot(gx - hx, gz - hz) / (isl.R * 0.32);
    h += isl.peak * isl.hill2.s * Math.exp(-e * e) * t;
  }
  if (isl.kind === 'huge') {
    // a mountain range inland: sharp ridged peaks, rising out of rolling
    // foothills, with a low coastal plain for the towns
    const m = Math.min(1, Math.max(0, (t - 0.08) / 0.45));
    const m2 = m * m * (3 - 2 * m);
    const ridge = (s, seed) => { const v = 1 - Math.abs(vnoise(gx / s, gz / s, seed)); return v * v; };
    h += (ridge(520, 9524) * 0.95 + ridge(190, 9525) * 0.35 + ridge(70, 9526) * 0.1) * isl.peak * m2;
    h += vnoise(gx / 380, gz / 380, 9522) * isl.peak * 0.12 * t;
    h += vnoise(gx / 110, gz / 110, 9523) * 6 * t;
    h += vnoise(gx / 28, gz / 28, 9521) * 1.6 * Math.min(1, t * 4);
  } else h += vnoise(gx / 18, gz / 18, 9521) * isl.peak * 0.12 * t;
  h = Math.max(isl.kind === 'huge' ? GIANT_PLAIN : 0.3, h);
  for (const T of isl.towns || []) {
    // level the town site, blending back into the hills at its edge
    const e = Math.hypot(gx - T.x, gz - T.z) / T.r;
    if (e < 1.5) {
      const w = e < 1 ? 1 : 1 - (e - 1) / 0.5;
      h += (T.y + Math.max(0, e - 0.6) * 4 - h) * w * w * (3 - 2 * w);
    }
  }
  return h;
}

const SPAN = 105, ROOM = 13; // m: the most between two of the cable car's supports, and the least from it down to the ground

/** a giant island's cable car, from the shore beside its town to a summit near (attractions/hangGlider.js runs it), one
 *  straight line from end to end in the world as it's seen (the grid's own lines are bent by the warp): { base, top: { x, z
 *  (grid), y (its ground) }, a (the bottom end), ux, uz (the way up) in the world, len, line: [[metres along, height]] }: the
 *  cable's supports, a pylon at each between the ends; or null, if no shore of it will do */
export function cableway(isl) {
  return cached(`w${isl.id}`, () => {
    let best = null;
    const T = isl.town, STEP = 40;
    for (let k = -12; k <= 12; k++) {
      const th = (T ? T.th : 0) + (k * (T ? T.r : 200) * 0.32) / isl.R, r = shoreRadius(isl, th) - 16;
      const x = isl.cx + Math.cos(th) * r, z = isl.cz + Math.sin(th) * r;
      if (riverEdge(isl, x, z) < 40 || isl.towns.some((t) => Math.hypot(t.x - x, t.z - z) < t.r * 1.15 + 20)) continue;
      for (let a = -4; a <= 4; a++) {
        const q = th + Math.PI + a * 0.14, up = [islandHeight(isl, x, z)];
        for (let n = 1; n <= 25; n++) {
          const d = n * STEP, tx = x + Math.cos(q) * d, tz = z + Math.sin(q) * d, y = (up[n] = islandHeight(isl, tx, tz));
          if (n < 6 || y < 90) continue;
          // a straight line wants a slope that keeps close under it: no pylons as tall as towers, no shoulder in the way
          let tall = 0, under = Infinity;
          for (let i = 1; i < n; i++) { const c = up[0] + ((y - up[0]) * i) / n + 5.5 - up[i]; tall = Math.max(tall, c); under = Math.min(under, c); }
          const s = y - d * 0.1 - Math.abs(k) * 1.5 - Math.max(0, tall - 30) * 1.5 - Math.max(0, ROOM - under) * 3;
          if (!best || s > best.s) best = { s, x, z, tx, tz, y };
        }
      }
    }
    if (!best) return null;
    const { x, z, tx, tz } = best, a = toWorld(x, z), b = toWorld(tx, tz), d = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / d, uz = (b[1] - a[1]) / d, y0 = islandHeight(isl, x, z);
    // the supports: the line pulled tight over the ground with trees' room under it (straight, but for a shoulder of the
    // hill it can't clear)
    const over = (u) => islandHeight(isl, ...toGrid(a[0] + ux * u, a[1] + uz * u)) + ROOM, line = [[0, y0 + 5.5]];
    while (line[line.length - 1][0] < d) {
      const [u0, h0] = line[line.length - 1];
      let to = [d, best.y + 5.5], m = (to[1] - h0) / (d - u0);
      for (let u = u0 + 60; u < d - 25; u += 10) { const h = over(u), n = (h - h0) / (u - u0); if (n > m) { m = n; to = [u, h]; } }
      // (a hollow in the slope would leave a long bare span of it: pylons up to it all the way along)
      for (let k = 1, n = Math.ceil((to[0] - u0) / SPAN); k < n; k++) line.push([u0 + ((to[0] - u0) * k) / n, h0 + ((to[1] - h0) * k) / n]);
      line.push(to);
    }
    return { base: { x, z, y: y0 }, top: { x: tx, z: tz, y: best.y }, a, ux, uz, len: d, line };
  });
}

/** the cable's height u metres along: it hangs a little between its supports */
export function cableY(W, u) {
  const L = W.line;
  let i = 1;
  while (i < L.length - 1 && L[i][0] < u) i++;
  const [a, ha] = L[i - 1], [b, hb] = L[i];
  const t = (u - a) / (b - a);
  return ha + (hb - ha) * t - (b - a) ** 2 * 0.0003 * t * (1 - t);
}

/** kept clear of trees and houses for it: the cut under the cable, and round the two stations (and the glider's run) */
export function cableCut(isl, gx, gz) {
  const W = cableway(isl);
  if (!W) return false;
  if (Math.hypot(gx - W.base.x, gz - W.base.z) > W.len + 80) return false;
  const [x, z] = toWorld(gx, gz), u = (x - W.a[0]) * W.ux + (z - W.a[1]) * W.uz, v = Math.abs((x - W.a[0]) * W.uz - (z - W.a[1]) * W.ux);
  return (u > -20 && u < W.len + 20 && v < 7) || Math.hypot(gx - W.base.x, gz - W.base.z) < 16 || Math.hypot(gx - W.top.x, gz - W.top.z) < 34;
}

