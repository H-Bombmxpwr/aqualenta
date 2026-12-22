// Builds the island geometry (terrain, trees, villas, chapels) from the layout
// in islandLayout.js.
import { hash, rngFrom, vnoise } from '../core/rng.js';
import { S } from './layout.js';
import { col, shade, mix, shades } from './meshbuilder.js';
import { G, islandAt, shoreRadius, islandHeight, islandSdf, forestAt } from './islandLayout.js';

export { islandSdf, islandsNear, shoreRadius } from './islandLayout.js';

// ---------------------------------------------------------------------------
// Geometry

const SAND = col('#dcc89c'), SAND_WET = col('#b9a57d'), ROCK = col('#9b9384'), ROCK2 = col('#86806f');
const FOREST_FLOOR = col('#4f6234');
const GRASS = col('#8c9f4e'), GRASS2 = col('#7d8f45'), WHEAT = col('#cdb56a'), OLIVE_GROUND = col('#97a068'), HILLTOP = col('#738540');
const CYPRESS = col('#2f4a2c'), PINE = col('#45603a'), OLIVE = col('#8a9a72'), TRUNK = col('#6b513a'), VINE = col('#5f7d36');
const WALL_STONE = col('#bfb39a'), PLINTH = col('#a99a80');
const VILLA_COLORS = shades(['#efe2c6', '#e8cf9f', '#e9c98f', '#f1e6d2', '#e2b98a']);

export function cypress(b, x, z, y, s = 1) {
  const h = (7 + s * 4), r = 0.75 * (0.8 + s * 0.4);
  b.cyl(x, z, y - 0.3, y + 0.8, 0.14, 0.12, 5, TRUNK);
  b.cyl(x, z, y + 0.6, y + h * 0.45, r * 0.85, r, 7, CYPRESS, { noTop: true });
  b.cyl(x, z, y + h * 0.45, y + h, r, 0.06, 7, shade(CYPRESS, 1.08));
}
export function umbrellaPine(b, x, z, y, s = 1, lean = [0, 0]) {
  const h = 6 + s * 4, R = 2.6 + s * 1.6;
  const tx = x + lean[0] * h * 0.15, tz = z + lean[1] * h * 0.15;
  b.rod([x, y - 0.3, z], [tx, y + h, tz], 0.18 + s * 0.06, TRUNK);
  b.cyl(tx, tz, y + h - 0.2, y + h + 0.9, R * 0.85, R, 10, PINE);
  b.cyl(tx, tz, y + h + 0.9, y + h + 1.6, R, R * 0.45, 10, shade(PINE, 1.1));
}
// fir / spruce: stacked tiers of cones, dark blue-green, each tree a little different
const FIR = ['#2c4a3a', '#274536', '#35553f', '#2f4d44'].map(col);
export function conifer(b, x, z, y, s = 1, tint = 0) {
  const h = 6 + s * 6, R = 1.5 + s * 1.1, c = FIR[tint % FIR.length];
  b.cyl(x, z, y - 0.3, y + h * 0.22, 0.2, 0.16, 5, TRUNK);
  const tiers = h > 9 ? 4 : 3;
  for (let k = 0; k < tiers; k++) {
    const f = k / tiers;
    const y0 = y + h * (0.16 + f * 0.62), y1 = y0 + h * (0.42 - f * 0.08);
    b.cyl(x, z, y0, y1, R * (1 - f * 0.62), 0.05, 8, shade(c, 0.92 + f * 0.14));
  }
}

export function olive(b, x, z, y, s = 1) {
  const R = 1.2 + s * 0.7;
  b.cyl(x, z, y - 0.2, y + 1.1, 0.16, 0.12, 5, TRUNK);
  b.cyl(x, z, y + 0.9, y + 1.8, R * 0.7, R, 7, OLIVE);
  b.cyl(x, z, y + 1.8, y + 2.6, R, R * 0.35, 7, shade(OLIVE, 1.08));
}

/** colour of a terrain triangle by height, slope and field noise */
export function groundColour(isl, a, b, c) {
  const y = (a[1] + b[1] + c[1]) / 3;
  const mx = (a[0] + b[0] + c[0]) / 3, mz = (a[2] + b[2] + c[2]) / 3;
  const span = Math.max(Math.hypot(a[0] - b[0], a[2] - b[2]), Math.hypot(b[0] - c[0], b[2] - c[2]), 0.5);
  const slope = (Math.max(a[1], b[1], c[1]) - Math.min(a[1], b[1], c[1])) / span;
  if (isl.kind === 'rock') return y < 0.1 ? ROCK2 : mix(ROCK, ROCK2, Math.abs(vnoise(mx, mz, 9540)));
  if (y < 0.05) return SAND_WET;
  if (y < 0.6) return SAND;
  if (slope > 0.75) return ROCK;
  if (isl.kind === 'huge') {
    if (slope > 0.9 || y > isl.peak * 0.9) return shade(mix(ROCK, ROCK2, (vnoise(mx / 9, mz / 9, 9544) + 1) / 2), y > isl.peak * 1.05 ? 1.18 : 1);
    if (slope > 0.6) return mix(ROCK, FOREST_FLOOR, 0.45);
    if (forestAt(isl, mx, mz, y) > 0.5) return shade(FOREST_FLOOR, 0.9 + 0.15 * ((vnoise(mx / 5, mz / 5, 9545) + 1) / 2));
  }
  const fs = isl.kind === 'huge' ? 70 : 26; // field size
  const n = vnoise(mx / fs, mz / fs, 9541);
  let c0 = n > 0.32 ? WHEAT : n < -0.3 ? OLIVE_GROUND : mix(GRASS, GRASS2, (vnoise(mx / 7, mz / 7, 9542) + 1) / 2);
  if (y > isl.peak * 0.8) c0 = mix(c0, HILLTOP, 0.5);
  return shade(c0, 0.94 + 0.12 * ((vnoise(mx / 3, mz / 3, 9543) + 1) / 2));
}

/**
 * Build every island whose centre falls in grid cell (ci, cj).
 * out: the cell's builders { facade, plain, glow }; building: cell.js building()
 */
export function buildIslands(out, ci, cj, quality, building) {
  const I0 = Math.floor((ci * S) / G), J0 = Math.floor((cj * S) / G);
  for (let I = I0 - 1; I <= I0 + 1; I++)
    for (let J = J0 - 1; J <= J0 + 1; J++) {
      const isl = islandAt(I, J);
      if (!isl || Math.floor(isl.cx / S) !== ci || Math.floor(isl.cz / S) !== cj) continue;
      buildIsland(out, isl, quality, building);
    }
}

function buildIsland(out, isl, quality, building) {
  const { plain, terrain } = out;
  const rng = rngFrom(hash(isl.I, isl.J, 9530) * 4294967296);
  const H = (x, z) => islandHeight(isl, x, z);
  const big = isl.kind === 'medium' || isl.kind === 'large';
  const huge = isl.kind === 'huge';

  // --- terrain: polar grid, rings out past the shoreline ---
  // (the same rings at every detail level: the shoreline mustn't shuffle as cells swap detail while you fly past)
  const NR = { rock: 7, small: 10, medium: 14, large: 18, huge: 29 }[isl.kind];
  const NS = { rock: 20, small: 30, medium: 44, large: 60, huge: 108 }[isl.kind];
  const ringR = (k) => Math.min(1.08, Math.pow(k / NR, 0.85) * 1.08);
  const pt = (k, s) => {
    const th = (s / NS) * Math.PI * 2;
    const r = shoreRadius(isl, th) * ringR(k);
    const x = isl.cx + Math.cos(th) * r, z = isl.cz + Math.sin(th) * r;
    return [x, H(x, z), z];
  };
  const faceCol = (a, b, c) => groundColour(isl, a, b, c);
  const grid = [];
  if (huge) {
    // square terrain grid, fine enough for the river valleys, trimmed to the island
    const step = 8; // (fixed, as above)
    const ext = isl.R * 1.3, n = Math.ceil((ext * 2) / step);
    const V = [];
    for (let a = 0; a <= n; a++) {
      V.push([]);
      for (let b = 0; b <= n; b++) {
        const x = isl.cx - ext + a * step, z = isl.cz - ext + b * step;
        V[a].push([x, H(x, z), z]);
      }
    }
    for (let a = 0; a < n; a++)
      for (let b = 0; b < n; b++) {
        const p = V[a][b], q = V[a + 1][b], r = V[a + 1][b + 1], u = V[a][b + 1];
        if (Math.max(p[1], q[1], r[1], u[1]) < -1.2) continue; // open sea: no ground to draw
        terrain.tri(p, u, r, faceCol(p, u, r), [0, 1, 0]);
        terrain.tri(p, r, q, faceCol(p, r, q), [0, 1, 0]);
      }
  }
  for (let k = 0; k <= (huge ? -1 : NR); k++) {
    grid.push([]);
    for (let s = 0; s < NS; s++) grid[k].push(k === 0 ? [isl.cx, H(isl.cx, isl.cz), isl.cz] : pt(k, s));
  }

  for (let k = 0; k < (huge ? 0 : NR); k++)
    for (let s = 0; s < NS; s++) {
      const s2 = (s + 1) % NS;
      if (k === 0) {
        const a = grid[0][0], b = grid[1][s], c = grid[1][s2];
        terrain.tri(a, b, c, faceCol(a, b, c), [0, 1, 0]);
      } else {
        const a = grid[k][s], b = grid[k][s2], c = grid[k + 1][s2], d = grid[k + 1][s];
        terrain.tri(a, b, c, faceCol(a, b, c), [0, 1, 0]);
        terrain.tri(a, c, d, faceCol(a, c, d), [0, 1, 0]);
      }
    }

  // helpers
  const polar = (rho, th) => {
    const r = shoreRadius(isl, th) * rho;
    return [isl.cx + Math.cos(th) * r, isl.cz + Math.sin(th) * r];
  };

  const occupied = []; // [x, z, r] areas kept clear of trees
  const free = (x, z, r) => occupied.every(([ox, oz, or]) => Math.hypot(x - ox, z - oz) > r + or);
  const density = quality >= 2 ? 1 : quality === 1 ? 0.65 : 0.35;

  // --- rocks: scattered boulders, a lone cypress or pine ---
  if (isl.kind === 'rock') {
    for (let k = 0; k < 4 + Math.floor(rng() * 4); k++) {
      const [x, z] = polar(0.75 + rng() * 0.45, rng() * 6.28);
      const r = 0.4 + rng() * 0.9;
      plain.cyl(x, z, -0.8, r * 0.9, r, r * 0.55, 5, shade(ROCK, 0.85 + rng() * 0.3));
    }
    if (isl.R > 5 && rng() < 0.8) {
      const y = H(isl.cx, isl.cz) - 0.2;
      const pick = rng();
      if (pick < 0.45) cypress(plain, isl.cx, isl.cz, y, 0.3 + rng() * 0.4);
      else if (pick < 0.7) conifer(plain, isl.cx, isl.cz, y, 0.2 + rng() * 0.3, Math.floor(rng() * 4));
      else umbrellaPine(plain, isl.cx, isl.cz, y, 0.3 + rng() * 0.3, [rng() - 0.5, rng() - 0.5]);
    }
    return;
  }

  // placed buildings: set the same placement on all three builders
  const place = (x, y, z, yaw, fn) => {
    for (const b of [out.facade, out.plain, out.glow]) b.setPlacement(x, y, z, yaw);
    fn();
    for (const b of [out.facade, out.plain, out.glow]) b.clearPlacement();
  };
  const footprintY = (x, z, hw, hd, yaw) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    let lo = Infinity, hi = -Infinity;
    for (const [u, v] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd], [0, 0]]) {
      const y = H(x + u * c + v * s, z - u * s + v * c);
      lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    return [lo, hi];
  };
  const SLAB = 0.8; // building() puts the ground floor at SLAB_TOP
  const house = (x, z, yaw, w, d, o) => {
    const [lo, hi] = footprintY(x, z, w / 2 + 1, d / 2 + 1, yaw);
    place(x, hi + 0.15 - SLAB, z, yaw, () => {
      // stone plinth down into the slope
      out.plain.box(-w / 2 - 0.6, lo - (hi + 0.15 - SLAB) - 0.8, -d / 2 - 0.6, w / 2 + 0.6, SLAB, d / 2 + 0.6, PLINTH);
      building(out, rng, [[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]], [0, 1], {
        base: SLAB, frontDetails: true, quality, ...o,
      });
    });
    occupied.push([x, z, Math.max(w, d) * 0.75 + 2]);
    // solid for the amphibious duck boat (boats never get this far ashore)
    out.obstacles.push({ g: [x, z], r: Math.max(w, d) * 0.62 + 0.6, a: 'stone' });
  };

  // --- villa with a cypress avenue down to a stone landing (medium + large) ---
  if (big) {
    const thV = rng() * 6.28;
    const [vx, vz] = polar(isl.kind === 'large' ? 0.3 : 0.2, thV);
    const yaw = -thV + Math.PI / 2; // front faces out toward the avenue
    const w = isl.kind === 'large' ? 13 : 10, d = isl.kind === 'large' ? 9 : 7.5;
    house(vx, vz, yaw, w, d, {
      floors: isl.kind === 'large' ? 3 : 2, style: 1,
      color: VILLA_COLORS[Math.floor(rng() * VILLA_COLORS.length)],
      roof: rng() < 0.3 ? 'balustrade' : undefined,
    });
    // avenue
    for (let rho = 0.3 + 0.12; rho < 0.84; rho += 0.07) {
      for (const side of [-1, 1]) {
        const th = thV + side * (2.6 / shoreRadius(isl, thV)) / Math.max(0.2, rho);
        const [x, z] = polar(rho, th);
        if (rng() < density + 0.2) cypress(plain, x, z, H(x, z) - 0.2, 0.55 + rng() * 0.3);
        occupied.push([x, z, 1.2]);
      }
      const [px, pz] = polar(rho, thV);
      occupied.push([px, pz, 2]);
    }
    // stone landing at the shore
    const [lx, lz] = polar(0.97, thV);
    plain.box(lx - 2, -0.6, lz - 2, lx + 2, 0.45, lz + 2, WALL_STONE);
  }

  // --- farmhouse with a dovecote tower, and a hilltop chapel (large) ---
  if (isl.kind === 'large') {
    const thF = rng() * 6.28;
    const [fx, fz] = polar(0.55, thF);
    if (free(fx, fz, 10)) {
      const yaw = -thF + Math.PI / 2;
      house(fx, fz, yaw, 10, 7, { floors: 2, style: 3, color: col('#d9b98a') });
      const c = Math.cos(yaw), s = Math.sin(yaw);
      house(fx + 6.2 * c, fz - 6.2 * s, yaw, 3.6, 3.6, { floors: 4, style: 3, color: col('#d4ae7f'), roof: 'pyramid' });
    }
    if (isl.hill2) {
      const hx = isl.cx + Math.cos(isl.hill2.a) * isl.R * isl.hill2.d, hz = isl.cz + Math.sin(isl.hill2.a) * isl.R * isl.hill2.d;
      if (free(hx, hz, 8)) chapel(out, place, H, hx, hz, rng() * 6.28, occupied);
    }
  }

  // --- vineyard rows on a slope (medium + large) ---
  if (big && quality > 0) {
    const thV = rng() * 6.28;
    const [vx, vz] = polar(0.5, thV);
    if (free(vx, vz, 9)) {
      const rows = isl.kind === 'large' ? 7 : 5, len = isl.kind === 'large' ? 18 : 12;
      const ax = Math.cos(thV + 1.57), az = Math.sin(thV + 1.57); // rows run around the hill
      const ox = Math.cos(thV), oz = Math.sin(thV);
      for (let r = 0; r < rows; r++) {
        for (let t = -len / 2; t <= len / 2; t += 1.6) {
          const x = vx + ax * t + ox * (r - rows / 2) * 2.2, z = vz + az * t + oz * (r - rows / 2) * 2.2;
          if (islandSdf(x, z) > -2) continue;
          const y = H(x, z);
          plain.box(x - 0.35, y - 0.1, z - 0.35, x + 0.35, y + 1.0, z + 0.35, shade(VINE, 0.9 + rng() * 0.2));
        }
      }
      occupied.push([vx, vz, len / 2 + 3]);
    }
  }

  // --- dry-stone walls across the fields (medium + large) ---
  if (big) {
    for (let w = 0; w < (isl.kind === 'large' ? 3 : 1); w++) {
      const th = rng() * 6.28;
      for (let rho = 0.25; rho < 0.82; rho += 0.035) {
        const [x, z] = polar(rho, th + Math.sin(rho * 9) * 0.05);
        if (!free(x, z, 0.5)) continue;
        const y = H(x, z);
        plain.box(x - 0.5, y - 0.3, z - 0.5, x + 0.5, y + 0.6, z + 0.5, shade(WALL_STONE, 0.9 + rng() * 0.15));
      }
    }
  }

  // --- extra houses: islands get a few homes, not just the one villa ---
  const COTTAGE = ['#e8cf9f', '#efe2c6', '#d9a77f', '#e9c98f', '#dcb98a', '#f1e6d2', '#c98a5a'].map(col);
  const cottage = (rhoLo, rhoHi, wMin, wMax, floors) => {
    for (let tries = 0; tries < 14; tries++) {
      const th = rng() * 6.28, [x, z] = polar(rhoLo + rng() * (rhoHi - rhoLo), th);
      const w = wMin + rng() * (wMax - wMin), d = w * (0.7 + rng() * 0.2);
      const yaw = -th + Math.PI / 2;
      const [lo, hi] = footprintY(x, z, w / 2, d / 2, yaw);
      if (lo < 0.6 || hi - lo > 3 || !free(x, z, Math.max(w, d) * 0.75 + 2)) continue;
      house(x, z, yaw, w, d, { floors, style: 3, color: COTTAGE[Math.floor(rng() * COTTAGE.length)] });
      return true;
    }
    return false;
  };
  const extra = isl.kind === 'small' ? (rng() < 0.45 ? 1 + (rng() < 0.4 ? 1 : 0) : 0)
    : isl.kind === 'medium' ? (rng() < 0.75 ? 1 + Math.floor(rng() * 2) : 0)
      : isl.kind === 'large' ? 2 + Math.floor(rng() * 3) : huge && !isl.town ? 1 + Math.floor(rng() * 3) : 0;
  for (let k = 0; k < extra; k++) cottage(isl.kind === 'small' ? 0.1 : 0.3, isl.kind === 'small' ? 0.45 : 0.7, 5.5, 8, 1 + (rng() < 0.5 ? 1 : 0));

  // --- a village on huge islands: piazza with a church, lanes of houses round it,
  // a row facing the water and a stone quay ---
  if (isl.town) {
    const T = isl.town;
    const ty = isl.town.y + 0.05;
    plain.cyl(T.x, T.z, ty - 0.3, ty, 13, 13, 16, col('#cbbd9f')); // paved piazza
    occupied.push([T.x, T.z, 13]);
    const toCentre = Math.atan2(isl.cx - T.x, isl.cz - T.z);
    // the church on the landward side of the piazza, its front facing the square
    const chX = T.x + Math.sin(toCentre) * 19, chZ = T.z + Math.cos(toCentre) * 19;
    chapel(out, place, H, chX, chZ, toCentre + Math.PI, occupied);
    const TOWN = ['#e8cf9f', '#efe2c6', '#d98c5f', '#e9c98f', '#c9744a', '#f1e6d2', '#dcb98a', '#b8b0a0'].map(col);
    for (let rr = 24; rr < T.r * 0.92; rr += 12 + rng() * 3) {
      const n = Math.floor((2 * Math.PI * rr) / (11 + rng() * 3));
      const off = rng() * 6.28;
      for (let k = 0; k < n; k++) {
        if (rng() < 0.18) continue; // lanes and little gardens between houses
        const a = off + (k / n) * Math.PI * 2;
        const x = T.x + Math.cos(a) * rr, z = T.z + Math.sin(a) * rr;
        const sd = islandSdf(x, z);
        if (sd > -7) continue; // keep off the beach
        const w = 7 + rng() * 4, d = 6 + rng() * 3;
        // houses near the shore face the water, the rest face the piazza
        const facing = sd > -22 ? Math.atan2(x - isl.cx, z - isl.cz) : Math.atan2(T.x - x, T.z - z);
        if (!free(x, z, Math.max(w, d) * 0.55)) continue;
        house(x, z, facing, w, d, { floors: 2 + Math.floor(rng() * 3), style: rng() < 0.5 ? 3 : 1, color: TOWN[Math.floor(rng() * TOWN.length)] });
      }
    }
    // stone quay where the village meets the water
    const sx = T.x + Math.cos(T.th) * (shoreRadius(isl, T.th) * 0.27), sz = T.z + Math.sin(T.th) * (shoreRadius(isl, T.th) * 0.27);
    plain.box(sx - 9, -0.8, sz - 9, sx + 9, 0.5, sz + 9, WALL_STONE);
  }

  // --- docks: a wooden pier out from the beach, with a marked parking berth ---
  const pChance = { small: 0.35, medium: 0.55, large: 0.7, huge: 1 }[isl.kind];
  if (rng() < pChance) {
    const tries = isl.town ? [isl.town.th] : [];
    for (let k = 0; k < 10; k++) tries.push(rng() * 6.28);
    let n = isl.kind === 'huge' ? 2 : 1;
    for (const th of tries) {
      if (n <= 0) break;
      if (pier(out, isl, th, rng, occupied)) n--;
    }
  }

  // --- trees: cypress, umbrella pines and olive groves by zone ---
  // (huge islands are mostly wild woodland: fewer, bigger trees per sample keep it light)
  const step = isl.kind === 'small' ? 4.5 : huge ? 11 : 5.5;
  const ext = isl.R * 1.25;
  for (let x = isl.cx - ext; x <= isl.cx + ext; x += step)
    for (let z = isl.cz - ext; z <= isl.cz + ext; z += step) {
      const tx = x + (rng() - 0.5) * step * 0.8, tz = z + (rng() - 0.5) * step * 0.8;
      const dx = tx - isl.cx, dz = tz - isl.cz;
      const rho = Math.hypot(dx, dz) / shoreRadius(isl, Math.atan2(dz, dx));
      if (rho > 0.8) continue;
      const y = H(tx, tz);
      if (y < 0.8 || !free(tx, tz, 1.5)) continue;
      const n = vnoise(tx / 26, tz / 26, 9541);
      if (n > 0.32) { // wheat field: open, with the odd lone cypress
        if (rng() < 0.04 * density) cypress(plain, tx, tz, y - 0.2, 0.5 + rng() * 0.4);
        continue;
      }
      if (n < -0.3) { // olive grove: denser, smaller trees
        if (rng() < 0.75 * density) olive(plain, tx, tz, y - 0.1, rng());
        continue;
      }
      const r = rng();
      // firs gather on the high ground, and a few are sprinkled everywhere else
      const high = y > isl.peak * 0.6;
      if (high && rng() < 0.3 * density) { conifer(plain, tx, tz, y - 0.2, rng(), Math.floor(rng() * 4)); continue; }
      if (r > (huge && !isl.town ? 0.95 : 0.6) * density) continue;
      if (r < 0.2 * density) cypress(plain, tx, tz, y - 0.2, rng());
      else if (r < 0.31 * density) conifer(plain, tx, tz, y - 0.2, rng(), Math.floor(rng() * 4));
      else if (r < 0.44 * density) umbrellaPine(plain, tx, tz, y - 0.2, rng(), [rng() - 0.5, rng() - 0.5]);
      else olive(plain, tx, tz, y - 0.1, rng());
    }
}

const PIER_WOOD = col('#8b6a44'), PIER_DARK = col('#5e4630'), P_BLUE = col('#2f6fb3'), P_WHITE = col('#f2f2ee');

// A pier from the beach straight out into the water along angle th (from the
// island centre), with a parking berth along one side. Returns false if the
// water out there is not clear (another island, the city, the island itself).
const PIER = { L: 22, W: 1.3, SL: 8, SW: 3, Y: 0.55 };
function pierFrame(isl, th) {
  const dx = Math.cos(th), dz = Math.sin(th); // out to sea
  const px = -dz, pz = dx; // across the pier
  const r0 = shoreRadius(isl, th);
  const root = r0 - Math.min(6, r0 * 0.1); // a few metres up the beach, whatever the island's size
  const at = (along, across) => [isl.cx + dx * (root + along) + px * across, isl.cz + dz * (root + along) + pz * across];
  // Beaches are nearly flat: a few metres up one the sand is barely above mean
  // water, so at high tide (and where the coarse terrain mesh puts the
  // waterline further in) the pier ended in the water. The deck runs inland
  // (back to `land`, a negative along) until the ground is up at deck height
  // under both its edges.
  let land = 0;
  const H = (a, c) => islandHeight(isl, ...at(a, c));
  for (let a = 0; a > -40; a -= 1) {
    land = a;
    if (Math.min(H(a, 0), H(a, -PIER.W), H(a, PIER.W)) >= PIER.Y + 0.08) break;
  }
  land -= 1.5; // tuck the end into the ground
  return { at, px, pz, r0, root, land };
}
/** can a pier go out from the shore at angle th? (open water around it, solid ground at its root) */
export function pierFits(isl, th, side) {
  const { L, W, SW } = PIER;
  const { at, r0, root } = pierFrame(isl, th);
  for (let a = r0 - root + 4; a <= L + 4; a += 3) for (const c of [0, side * (W + SW + 1.5)]) {
    const [x, z] = at(a, c);
    if (islandSdf(x, z) < 2.5) return false;
  }
  const [rx, rz] = at(0, 0);
  return islandSdf(rx, rz) < -1; // not in a river mouth
}
/** where a pier starts (grid space) */
export function pierRoot(isl, th) {
  return pierFrame(isl, th).at(0, 0);
}

function pier(out, isl, th, rng, occupied) {
  const side = rng() < 0.5 ? 1 : -1;
  if (!pierFits(isl, th, side)) return false;
  const [rx, rz] = pierRoot(isl, th);
  if (!occupied.every(([ox, oz, or]) => Math.hypot(rx - ox, rz - oz) > or + 3)) return false;
  pierBuild(out, isl, th, side);
  occupied.push([rx, rz, 4]);
  return true;
}

/** the pier itself: deck, piles, a parking berth on one side and a P sign */
export function pierBuild(out, isl, th, side) {
  const { plain } = out;
  const { L, W, SL, SW, Y } = PIER;
  const { at, px, pz, land } = pierFrame(isl, th);
  // deck planks, from dry ground out to the end
  const a0 = at(land, -W), a1 = at(land, W), b0 = at(L, -W), b1 = at(L, W);
  plain.quad([a0[0], Y, a0[1]], [a1[0], Y, a1[1]], [b1[0], Y, b1[1]], [b0[0], Y, b0[1]], PIER_WOOD, [0, 1, 0]);
  for (const sg of [-1, 1]) {
    const c0 = at(land, sg * W), c1 = at(L, sg * W);
    plain.quad([c0[0], Y - 0.3, c0[1]], [c1[0], Y - 0.3, c1[1]], [c1[0], Y, c1[1]], [c0[0], Y, c0[1]], PIER_DARK, [sg * px, 0, sg * pz]);
  }
  // piles, which are also what you can bump into
  for (let a = 4; a <= L; a += 4.5)
    for (const sg of [-1, 1]) {
      const [x, z] = at(a, sg * (W + 0.1));
      if (islandSdf(x, z) < 0.5) continue; // the inland part lies on the beach
      plain.cyl(x, z, -1.2, Y + 0.25, 0.16, 0.16, 6, PIER_DARK);
      out.obstacles.push({ g: [x, z], r: 0.3 });
    }
  // the berth, alongside the outer part of the pier
  const u0 = L - SL - 1.5;
  const din = side * (W + 0.25), dout = side * (W + 0.25 + SW);
  for (const [u, d] of [[u0, din], [u0 + SL, din], [u0, dout], [u0 + SL, dout]]) {
    const [x, z] = at(u, d);
    for (let k = 0; k < 5; k++) plain.cyl(x, z, -0.6 + k * 0.62, -0.6 + (k + 1) * 0.62, 0.14, 0.14, 6, k % 2 ? P_WHITE : P_BLUE, { noTop: k < 4 });
    out.obstacles.push({ g: [x, z], r: 0.2 });
  }
  // painted edge along the berth, and a P sign on the pier
  const e0 = at(u0, side * (W - 0.4)), e1 = at(u0 + SL, side * (W - 0.4)), e2 = at(u0 + SL, side * W), e3 = at(u0, side * W);
  plain.quad([e0[0], Y + 0.01, e0[1]], [e1[0], Y + 0.01, e1[1]], [e2[0], Y + 0.01, e2[1]], [e3[0], Y + 0.01, e3[1]], P_BLUE, [0, 1, 0]);
  const [sx, sz] = at(u0 + SL / 2, side * (W - 0.6));
  plain.cyl(sx, sz, Y, Y + 2.3, 0.05, 0.05, 5, col('#8a8f94'));
  plain.box(sx - 0.33, Y + 1.75, sz - 0.33, sx + 0.33, Y + 2.4, sz + 0.33, P_BLUE);
  plain.box(sx - 0.2, Y + 1.85, sz - 0.34, sx - 0.1, Y + 2.3, sz + 0.34, P_WHITE);
  plain.box(sx - 0.34, Y + 2.2, sz - 0.2, sx + 0.34, Y + 2.3, sz + 0.12, P_WHITE);
  const cm = side * (W + 0.25 + SW / 2);
  out.parking.push({ a: at(u0, cm), b: at(u0 + SL, cm), len: SL, wid: SW });
  out.piers.push({ a: at(land, 0), b: at(L, 0), w: W * 2 });
}

export function chapel(out, place, H, x, z, yaw, occupied) {
  const b = out.plain;
  const stone = col('#e6dcc7'), roof = col('#b4573a'), dark = col('#2b2b2b');
  const lo = Math.min(H(x - 4, z - 6), H(x + 4, z + 6), H(x + 4, z - 6), H(x - 4, z + 6));
  const y0 = Math.max(H(x, z), lo) + 0.1;
  out.obstacles.push({ g: [x, z], r: 6, a: 'stone' }); // (for the duck boat ashore)
  place(x, y0, z, yaw, () => {
    b.box(-3.6, lo - y0 - 0.6, -5.5, 3.6, 0, 5.5, PLINTH);
    b.box(-3, 0, -5, 3, 5, 5, stone);
    // gabled roof
    for (const sg of [-1, 1]) b.quad([sg * 3.3, 5, -5.2], [sg * 3.3, 5, 5.2], [0, 7.2, 5.2], [0, 7.2, -5.2], roof, [sg, 1, 0]);
    for (const zz of [-5.02, 5.02]) b.tri([-3, 5, zz], [3, 5, zz], [0, 7.2, zz], stone, [0, 0, Math.sign(zz)]);
    // door + rose window on the front
    b.quad([-0.8, 0, 5.03], [0.8, 0, 5.03], [0.8, 2.6, 5.03], [-0.8, 2.6, 5.03], dark, [0, 0, 1]);
    b.quad([-0.55, 3.0, 5.04], [0.55, 3.0, 5.04], [0.55, 4.1, 5.04], [-0.55, 4.1, 5.04], dark, [0, 0, 1]);
    // slim bell tower at the back corner, with a pyramid cap
    b.box(1.6, 0, -6.6, 3.8, 11, -4.4, stone);
    b.box(1.5, 9, -6.7, 3.9, 9.3, -4.3, col('#d2c6ad'));
    for (const [px, pz, nx, nz] of [[2.7, -6.62, 0, -1], [2.7, -4.38, 0, 1], [1.58, -5.5, -1, 0], [3.82, -5.5, 1, 0]]) {
      const ax = nz !== 0 ? 0.45 : 0, az = nx !== 0 ? 0.45 : 0;
      b.quad([px - ax, 9.6, pz - az], [px + ax, 9.6, pz + az], [px + ax, 10.7, pz + az], [px - ax, 10.7, pz - az], dark, [nx, 0, nz]);
    }
    b.cyl(2.7, -5.5, 11, 13.5, 1.6, 0.05, 4, roof);
  });
  occupied.push([x, z, 9]);
}
