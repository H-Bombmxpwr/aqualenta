// Shared tools for the regions: a local frame (rotated about the region's
// centre), distance helpers, a per-cell terrain mesher, "things by cell"
// planning, and the small props several regions use (reeds, thatched huts,
// poplars, piles, ruined walls).
import { hash, rngFrom, vnoise } from '../../core/rng.js';
import { col, shade, mix } from '../meshbuilder.js';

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

/** signed distance to an axis-aligned box of half sizes (hx, hz) centred at the origin */
export function boxSdf(x, z, hx, hz) {
  const dx = Math.abs(x) - hx, dz = Math.abs(z) - hz;
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0);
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

const plans = new Map();
/**
 * Plan a region once: `make` returns a list of things { x, z, build(out, quality, building) }
 * (grid space); they're bucketed by the cell their anchor falls in.
 */
export function planCells(reg, make) {
  let p = plans.get(reg.id);
  if (p) return p;
  if (plans.size > 24) plans.clear();
  p = new Map();
  for (const t of make()) {
    const k = `${Math.floor(t.x / CELL)},${Math.floor(t.z / CELL)}`;
    if (!p.has(k)) p.set(k, []);
    p.get(k).push(t);
  }
  plans.set(reg.id, p);
  return p;
}
export function buildPlanned(out, reg, make, ci, cj, quality, building) {
  for (const t of planCells(reg, make).get(`${ci},${cj}`) || []) t.build(out, quality, building);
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

/** a wooden pile out of the water (top y1), with an obstacle */
export function pile(out, x, z, y1 = 2.6, r = 0.16) {
  out.plain.cyl(x, z, -1.2, y1, r, r * 0.85, 5, shade(WOOD, 0.85));
  out.obstacles.push({ g: [x, z], r: r + 0.15, a: 'pile' });
}

/**
 * A ruined wall from a to b (grid), base y, broken along the top: its height
 * wanders between lo and hi, with gaps. Gaps are where hash says so.
 */
export function ruinWall(b, a, bb, y, lo, hi, th, color, seed) {
  const len = Math.hypot(bb[0] - a[0], bb[1] - a[1]);
  const n = Math.max(1, Math.round(len / 2.4));
  const dx = (bb[0] - a[0]) / len, dz = (bb[1] - a[1]) / len;
  for (let k = 0; k < n; k++) {
    const r = hash(seed, k, 7700);
    if (r < 0.12) continue; // fallen
    const h = lo + (hi - lo) * hash(seed, k, 7701) * (r < 0.3 ? 0.35 : 1);
    const t = (k + 0.5) * (len / n);
    b.obox(a[0] + dx * t, a[1] + dz * t, dx, dz, len / n / 2 + 0.02, th / 2, y - 0.4, y + h, shade(color, 0.9 + 0.2 * hash(seed, k, 7702)));
  }
}

/** a small rng for a thing, from its region and index */
export const rngFor = (reg, k) => rngFrom(hash(reg.I * 31 + k, reg.J, 9870) * 4294967296);
export { mix, shade, col };
