// Shared tools for the regions: a local frame (rotated about the region's
// centre), distance helpers, a per-cell terrain mesher, "things by cell"
// planning, and the small props several regions use (reeds, thatched huts,
// poplars, piles, ruined walls).
import { hash, rngFrom, vnoise } from '../../core/rng.js';
import { col, shade, mix, shades } from '../meshbuilder.js';
import { postFits, buoy } from '../below/buoys.js';
export { shades };

export const CELL = 72; // grid cell size (layout.S, as a literal: layout imports the regions)
export const QUAY = col('#bfb39a'), STONE = col('#e9e3d6'), BRICK = col('#a5634a'), ALGAE = col('#4a5a40');
export const WOOD = col('#6b4a30'), WOOD_DARK = col('#4a3322'), IRON = col('#2b2b2b'), GLOW = col('#ffcf7a');
export const THATCH = col('#b59a5e'), THATCH_DARK = col('#8f7744');
export const REED = col('#9c9a55'), REED2 = col('#b8a964'), MUD = col('#6e5f46'), MUD_WET = col('#56493a');
export const GRASS = col('#7d8f45'), GRASS2 = col('#8c9f4e'), SAND = col('#dcc89c'), SAND_WET = col('#b9a57d');

export const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** a rotated frame about (cx, cz): grid <-> local (u along `yaw`, v across) */
export function frame(cx, cz, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return {
    cx, cz, yaw, c, s,
    local: (gx, gz) => { const dx = gx - cx, dz = gz - cz; return [dx * c + dz * s, -dx * s + dz * c]; },
    grid: (u, v) => [cx + u * c - v * s, cz + u * s + v * c],
    // a direction in the local frame -> grid
    dir: (du, dv) => [du * c - dv * s, du * s + dv * c],
  };
}

/**
 * Walk a town block's canal fronts (for the towns' street furniture): fn gets
 * the side s, its layout info, fond (the quay's width there: 0 = houses
 * straight out of the water), the outward normal n, the span lo..hi along
 * it, and P(u, y, inset), a grid point inset metres in from the canal edge.
 */
export function canalFronts(sl, fond, fn) {
  for (let s = 0; s < 4; s++) {
    const side = sl.sides[s];
    if (!side.canal) continue;
    const vertical = s < 2, sg = s === 0 || s === 2 ? 1 : -1;
    const edge = s === 0 ? sl.x0 : s === 1 ? sl.x1 : s === 2 ? sl.z0 : sl.z1;
    const P = (u, y, inset) => { const d = edge + sg * inset; return vertical ? [d, y, u] : [u, y, d]; };
    fn({ s, side, fond: fond ? fond[s] : 0, n: vertical ? [-sg, 0, 0] : [0, 0, -sg], vertical, P, lo: vertical ? sl.z0 : sl.x0, hi: vertical ? sl.z1 : sl.x1 });
  }
}

/** signed distance to an axis-aligned box of half sizes (hx, hz) centred at the origin */
export function boxSdf(x, z, hx, hz) {
  const dx = Math.abs(x) - hx, dz = Math.abs(z) - hz;
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0);
}
/** signed distance to a closed polygon (negative inside) */
export function polySdf(P, x, z) {
  let d = Infinity, s = 1;
  for (let i = 0, j = P.length - 1; i < P.length; j = i, i++) {
    const [ax, az] = P[i], [bx, bz] = P[j], ex = bx - ax, ez = bz - az, wx = x - ax, wz = z - az;
    const h = Math.max(0, Math.min(1, (wx * ex + wz * ez) / (ex * ex + ez * ez))), qx = wx - ex * h, qz = wz - ez * h;
    d = Math.min(d, qx * qx + qz * qz);
    const c1 = z >= az, c2 = z < bz, c3 = ex * wz > ez * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * Math.sqrt(d);
}
/** distance from (px, pz) to segment a-b */
export function segDist(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz || 1;
  const t = clamp(((px - ax) * vx + (pz - az) * vz) / l2, 0, 1);
  return Math.hypot(px - ax - vx * t, pz - az - vz * t);
}
/**
 * A distance estimate from a smooth field f (land where f > 0): -f / |grad f|,
 * so the shoreline is exact and distances near it are close to true.
 */
export function fieldSdf(f, gx, gz, e = 1.5) {
  const v = f(gx, gz);
  const gxv = (f(gx + e, gz) - f(gx - e, gz)) / (2 * e), gzv = (f(gx, gz + e) - f(gx, gz - e)) / (2 * e);
  const g = Math.max(Math.hypot(gxv, gzv), 0.004);
  return clamp(-v / g, -60, 60);
}

/** a shoreline wobble: a radius multiplier from the angle (1 +- amp) */
export function wobble(th, amp, salt) {
  return 1 + amp * vnoise(Math.cos(th) * 2.2 + 9, Math.sin(th) * 2.2 + 9, salt);
}

const plans = new WeakMap(); // (by the region itself: another seed makes regions of its own, so it never gets this one's)
let planning = null; // the rngs handed out (rngFor) while a plan's being made
/**
 * Plan a region once: `make` returns a list of things { x, z, build(out, quality, building) }
 * (grid space); they're bucketed by the cell their anchor falls in.
 */
export function planCells(reg, make) {
  let p = plans.get(reg);
  if (p) return p;
  p = new Map();
  planning = [];
  for (const t of make()) {
    const k = `${Math.floor(t.x / CELL)},${Math.floor(t.z / CELL)}`;
    if (!p.has(k)) p.set(k, []);
    p.get(k).push(t);
  }
  p.rngs = planning;
  planning = null;
  for (const rng of p.rngs) rng.mark();
  plans.set(reg, p);
  return p;
}
export function buildPlanned(out, reg, make, ci, cj, quality, building) {
  const p = planCells(reg, make), here = p.get(`${ci},${cj}`);
  if (!here) return;
  // the plan is made once and kept, but a cell's built many times (nearer, further off, on every player's machine):
  // whatever its things draw from the plan's rngs starts from the same place each time, or a villa would change size
  for (const rng of p.rngs) rng.rewind();
  for (const t of here) t.build(out, quality, building);
}

/**
 * Terrain for one cell from a height function: a square grid aligned across
 * cells (so seams match). colour(mx, y, mz, slope) per triangle.
 */
export function terrainCell(out, ci, cj, quality, H, colour, n0 = 12) {
  const n = quality >= 2 ? n0 : quality === 1 ? Math.round(n0 * 0.75) : Math.round(n0 / 2), st = CELL / n;
  const x0 = ci * CELL, z0 = cj * CELL;
  const V = [];
  let land = false;
  for (let a = 0; a <= n; a++) {
    V.push([]);
    for (let b = 0; b <= n; b++) {
      const x = x0 + a * st, z = z0 + b * st, y = H(x, z);
      if (y > -1.2) land = true;
      V[a].push([x, y, z]);
    }
  }
  if (!land) return false;
  const tri = (p, q, r) => {
    const y = (p[1] + q[1] + r[1]) / 3, mx = (p[0] + q[0] + r[0]) / 3, mz = (p[2] + q[2] + r[2]) / 3;
    const slope = (Math.max(p[1], q[1], r[1]) - Math.min(p[1], q[1], r[1])) / st;
    out.terrain.tri(p, q, r, colour(mx, y, mz, slope), [0, 1, 0]);
  };
  for (let a = 0; a < n; a++)
    for (let b = 0; b < n; b++) {
      const p = V[a][b], q = V[a + 1][b], r = V[a + 1][b + 1], u = V[a][b + 1];
      if (Math.max(p[1], q[1], r[1], u[1]) < -1.2) continue;
      tri(p, u, r);
      tri(p, r, q);
    }
  return true;
}

/** a stone-edged slab of flat land, an oriented box (centre, unit dir, half sizes), top at y */
export function quaySlab(b, cx, cz, dx, dz, hl, hw, y, top = QUAY) {
  b.obox(cx, cz, dx, dz, hl, hw, y - 0.25, y, STONE, { top });
  b.obox(cx, cz, dx, dz, hl, hw, -0.05, y - 0.25, shade(BRICK, 0.95), { noTop: true });
  b.obox(cx, cz, dx, dz, hl, hw, -2.5, -0.05, ALGAE, { noTop: true });
}

/** a clump of reeds: thin blades round (x, z), standing on ground y */
export function reeds(b, rng, x, z, y, s = 1) {
  const n = 5 + Math.floor(rng() * 5);
  for (let k = 0; k < n; k++) {
    const a = rng() * 6.28, r = rng() * 1.1 * s;
    const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, h = (1.2 + rng() * 1.1) * s;
    const lx = (rng() - 0.5) * 0.5, lz = (rng() - 0.5) * 0.5, w = 0.09;
    const c = rng() < 0.5 ? REED : REED2;
    b.tri([px - w, y, pz], [px + w, y, pz], [px + lx, y + h, pz + lz], c, [0, 0, 1]);
    b.tri([px, y, pz - w], [px, y, pz + w], [px + lx, y + h, pz + lz], shade(c, 0.9), [1, 0, 0]);
  }
}

/** a casone: a lagoon fisherman's thatched hut, door facing yaw */
export function casone(b, x, z, y, yaw, s = 1) {
  b.withPlacement(x, y, z, yaw, () => {
    const w = 2.6 * s, d = 3.6 * s, h = 1.6 * s;
    b.box(-w, 0, -d, w, h, d, THATCH_DARK);
    // the steep thatch down nearly to the ground
    for (const sg of [-1, 1]) b.quad([sg * (w + 0.4), h - 0.9, -d - 0.3], [sg * (w + 0.4), h - 0.9, d + 0.3], [0, h + 3.2 * s, d + 0.3], [0, h + 3.2 * s, -d - 0.3], THATCH, [sg, 0.6, 0]);
    for (const sg of [-1, 1]) b.tri([-(w + 0.4), h - 0.9, sg * (d + 0.3)], [w + 0.4, h - 0.9, sg * (d + 0.3)], [0, h + 3.2 * s, sg * (d + 0.3)], shade(THATCH, 0.85), [0, 0, sg]);
    b.box(-0.45, 0, d + 0.31, 0.45, 1.7, d + 0.36, WOOD_DARK);
  });
}

/** a Lombardy poplar: tall and narrow */
export function poplar(b, x, z, y, s = 1) {
  const h = 11 + s * 6;
  b.cyl(x, z, y - 0.3, y + 1.4, 0.18, 0.15, 5, col('#6b5a44'));
  b.cyl(x, z, y + 1.2, y + h * 0.7, 0.9 + s * 0.3, 1.25 + s * 0.3, 7, col('#4d6a36'), { noTop: true });
  b.cyl(x, z, y + h * 0.7, y + h, 1.25 + s * 0.3, 0.1, 7, col('#557440'));
}

/** a wooden pile out of the water (top y1), with an obstacle; returns the height of its top, for a lamp */
export function pile(out, x, z, y1 = 2.6, r = 0.16, lit = false) {
  if (!postFits(x, z)) return buoy(out, x, z, { lit }); // (over deep water: a buoy, much lower: below/buoys.js)
  out.plain.cyl(x, z, -1.2, y1, r, r * 0.85, 5, shade(WOOD, 0.85));
  out.obstacles.push({ g: [x, z], r: r + 0.15, a: 'pile' });
  return y1;
}

/**
 * A ruined wall from a to b (grid), base y, broken along the top: its height
 * wanders between lo and hi, with gaps. Gaps are where hash says so.
 */
export function ruinWall(b, a, bb, y, lo, hi, th, color, seed) {
  // A ruined wall: one masonry course along its whole length, broken down
  // to a ragged top that rises and falls smoothly (not a row of pillars), with
  // arched window gaps where it still stands tall, a damp dark plinth, ivy
  // over parts of it and rubble heaped at its foot.
  const len = Math.hypot(bb[0] - a[0], bb[1] - a[1]);
  if (len < 0.5) return;
  const dx = (bb[0] - a[0]) / len, dz = (bb[1] - a[1]) / len, px = -dz, pz = dx;
  const W = 0.8, n = Math.max(1, Math.round(len / W)), w = len / n;
  const ph = hash(seed, 0, 7703) * 6.28, ph2 = hash(seed, 1, 7703) * 6.28;
  const top = (t) => {
    // a long swell, a shorter one, and the odd collapse
    const f = 0.5 + 0.32 * Math.sin(t * 0.09 + ph) + 0.18 * Math.sin(t * 0.31 + ph2);
    const gap = hash(seed, Math.floor(t / 5), 7704) < 0.14 ? 0.25 : 1;
    return Math.round((lo + (hi - lo) * f * gap) / 0.5) * 0.5;
  };
  const damp = shade(mix(color, col('#5f6150'), 0.35), 0.9), ivy = mix(color, col('#4f7a34'), 0.7), ivy2 = mix(color, col('#62853e'), 0.6);
  const winEvery = 4.8, sill = 1.8, lintel = 3.8;
  const seg = (t0, t1, y0, y1, c) => {
    if (y1 - y0 < 0.05) return;
    const tm = (t0 + t1) / 2;
    b.obox(a[0] + dx * tm, a[1] + dz * tm, dx, dz, (t1 - t0) / 2 + 0.01, th / 2, y + y0, y + y1, c);
  };
  // the plinth: full length, damp-stained
  seg(0, len, -0.4, Math.min(lo, 1), damp);
  // the wall above, in runs of equal height; windows cut where it's tall
  let k0 = 0;
  const colTop = (k) => top((k + 0.5) * w);
  const inWin = (k) => { const t = (k + 0.5) * w, m = t % winEvery; return m > 1.6 && m < 3.0 && t > 1.5 && t < len - 1.5; };
  for (let k = 1; k <= n; k++) {
    if (k < n && colTop(k) === colTop(k0) && inWin(k) === inWin(k0)) continue;
    const h = colTop(k0), t0 = k0 * w, t1 = k * w, c = shade(color, 0.9 + 0.18 * hash(seed, k0, 7702));
    if (inWin(k0) && h > lintel + 0.8) {
      seg(t0, t1, Math.min(lo, 1), sill, c);
      seg(t0, t1, lintel, h, c);
      // a round arch head: a little block in from each side of the opening
      seg(t0, t1, lintel - 0.35, lintel, c);
    } else seg(t0, t1, Math.min(lo, 1), h, c);
    k0 = k;
  }
  // ivy: hanging sheets on both faces, here and there
  for (let k = 0; k < len / 6; k++) {
    if (hash(seed, k, 7705) < 0.45) continue;
    const hw = Math.min(0.35 + hash(seed, k, 7707) * 0.55, len / 2 - 0.3);
    const t = Math.min(len - hw - 0.2, Math.max(hw + 0.2, (k + 0.2 + hash(seed, k, 7706) * 0.6) * 6)), h = top(t);
    if (h < 1.5 || hw < 0.3) continue;
    const side = hash(seed, k, 7708) < 0.5 ? -1 : 1;
    const cx = a[0] + dx * t + px * side * (th / 2 + 0.06), cz = a[1] + dz * t + pz * side * (th / 2 + 0.06);
    b.obox(cx, cz, dx, dz, hw, 0.08, y + h * (0.15 + hash(seed, k, 7709) * 0.3), y + h + 0.15, hash(seed, k, 7710) < 0.5 ? ivy : ivy2);
  }
  // rubble at its foot
  for (let k = 0; k < len / 3; k++) {
    if (hash(seed, k, 7711) < 0.5) continue;
    const t = (k + hash(seed, k, 7712)) * 3, side = hash(seed, k, 7713) < 0.5 ? -1 : 1, off = th / 2 + 0.4 + hash(seed, k, 7714) * 1.3;
    const cx = a[0] + dx * t + px * side * off, cz = a[1] + dz * t + pz * side * off, r = 0.3 + hash(seed, k, 7715) * 0.45;
    b.obox(cx, cz, dx * 0.8 + px * 0.6, dz * 0.8 + pz * 0.6, r, r * 0.8, y - 0.3, y + r * 0.9, shade(color, 0.75 + 0.2 * hash(seed, k, 7716)));
  }
}

/** a small rng for a thing, from its region and index */
export function rngFor(reg, k) {
  const rng = rngFrom(hash(reg.I * 31 + k, reg.J, 9870) * 4294967296);
  if (planning) planning.push(rng);
  return rng;
}
export { mix, shade, col };

/**
 * A town's sailboats: a loop of water round it (a rounded square, `out` m past the town's edge), and which
 * boats sail it. Spread into a region's definition; traffic.js (_loopBoats) eases the loop out into clear
 * water, and spawns and keeps them further off than ordinary traffic so they're seen from all over the town.
 */
export function sailingRound(boats = ['sailBragozzo1', 'sailBragozzo2', 'sailBragozzo3'], count = 3, out = 120) {
  return {
    trafficLoop(r) {
      if (r._loop) return r._loop;
      const pts = [], R = r.town + out, n = 24;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
        const m = Math.pow(Math.pow(Math.abs(c), 4) + Math.pow(Math.abs(sn), 4), -0.25); // (rounded square)
        pts.push([r.cx + c * R * m, r.cz + sn * R * m]);
      }
      return (r._loop = pts);
    },
    loopBoats: boats, loopCount: count, loopClear: 14, loopFar: 650,
  };
}
