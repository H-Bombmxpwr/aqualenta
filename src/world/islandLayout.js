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
import { S, cellOpen } from './layout.js';

export const G = 144; // coarse island grid: 2 cells (a literal: layout.js and this module import each other)
const CLEAR = 24; // min distance (m) from an island to any city block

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

const lighthouseCell = (ci, cj) =>
  cellOpen(ci - 1, cj) && cellOpen(ci + 1, cj) && cellOpen(ci, cj - 1) && cellOpen(ci, cj + 1) && hash(ci, cj, 7100) < 0.03;

// Raw candidate for a coarse block, before checking it fits in the water.
function candidate(I, J) {
  return cached(`c${I},${J}`, () => {
    if (hash(I, J, 9500) > 0.58) return null; // ~42% of blocks: open water, no island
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

// Validated island for a coarse block (or null).
export function islandAt(I, J) {
  return cached(`i${I},${J}`, () => {
    const c = candidate(I, J);
    if (!c) return null;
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
      const ext = R * 1.25 + CLEAR;
      let ok = true;
      for (let ci = Math.floor((c.cx - ext) / S); ci <= Math.floor((c.cx + ext) / S) && ok; ci++)
        for (let cj = Math.floor((c.cz - ext) / S); cj <= Math.floor((c.cz + ext) / S) && ok; cj++)
          if (!cellOpen(ci, cj) || lighthouseCell(ci, cj)) ok = false;
      if (!ok) continue;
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
  return d;
}

export function islandsNear(gx, gz, rad = 1) {
  const I = Math.floor(gx / G), J = Math.floor(gz / G);
  const out = [];
  for (let a = -rad; a <= rad; a++) for (let b = -rad; b <= rad; b++) { const i = islandAt(I + a, J + b); if (i) out.push(i); }
  return out;
}

/** terrain height of an island at a grid point (below 0 = under water) */
export function islandHeight(isl, gx, gz) {
  const dx = gx - isl.cx, dz = gz - isl.cz;
  const th = Math.atan2(dz, dx);
  const rho = Math.hypot(dx, dz) / shoreRadius(isl, th);
  if (isl.kind === 'rock') {
    // knobbly rock straight out of the water
    const base = isl.peak * Math.pow(Math.max(0, 1 - rho * rho), 0.7);
    return rho > 1 ? -0.6 * (rho - 1) * 6 - 0.2 : base + vnoise(gx / 2.5, gz / 2.5, 9520) * 0.35 - 0.2;
  }
  if (rho >= 1) return -0.25 - (rho - 1) * 4;
  const beach = 0.86;
  if (rho > beach) return 0.55 * (1 - (rho - beach) / (1 - beach)) - 0.25;
  const t = 1 - rho / beach;
  let h = 0.3 + (isl.peak - 0.3) * Math.pow(t * t * (3 - 2 * t), 1.25);
  if (isl.hill2) {
    const hx = isl.cx + Math.cos(isl.hill2.a) * isl.R * isl.hill2.d, hz = isl.cz + Math.sin(isl.hill2.a) * isl.R * isl.hill2.d;
    const e = Math.hypot(gx - hx, gz - hz) / (isl.R * 0.32);
    h += isl.peak * isl.hill2.s * Math.exp(-e * e) * t;
  }
  h += vnoise(gx / 18, gz / 18, 9521) * isl.peak * 0.12 * t;
  return Math.max(0.3, h);
}

