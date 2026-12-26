// Giant islands (1.7-4 km across, see islandLayout.hugeIslandAt) are built one
// cell at a time: each 72 m cell builds the terrain, trees, houses and piers
// that fall inside it, so an island of any size costs the same as the city
// around it, and nothing far away is built at all.
//
// What goes where is planned once per island (planFor): the village, farmsteads
// with their hamlets, hilltop chapels and piers. Trees are placed on a fixed
// world lattice with per-point hashes, so neighbouring cells always agree.
import { hash, rngFrom, vnoise } from '../core/rng.js';
import { S } from './layout.js';
import { col } from './meshbuilder.js';
import * as LM from './landmarks.js';
import { hugeNear, islandHeight, islandSdf, shoreRadius, riverEdge, forestAt, cableCut } from './islandLayout.js';
import { cypress, umbrellaPine, conifer, olive, chapel, groundColour, pierFits, pierRoot, pierBuild } from './islands.js';

const PLINTH = col('#a99a80'), PAVING = col('#cbbd9f'), QUAY = col('#bfb39a');
const TOWN = ['#e8cf9f', '#efe2c6', '#d98c5f', '#e9c98f', '#c9744a', '#f1e6d2', '#dcb98a', '#b8b0a0'].map(col);
const FARM = ['#e8cf9f', '#efe2c6', '#d9a77f', '#e9c98f', '#dcb98a', '#f1e6d2', '#c98a5a'].map(col);
const cellKey = (x, z) => `${Math.floor(x / S)},${Math.floor(z / S)}`;

const plans = new Map();
function planFor(isl) {
  const key = `${isl.id}|${isl.cx.toFixed(1)}|${isl.R.toFixed(1)}`;
  let p = plans.get(key);
  if (p) return p;
  if (plans.size > 24) plans.clear();
  p = makePlan(isl);
  plans.set(key, p);
  return p;
}

function makePlan(isl) {
  const H = (x, z) => islandHeight(isl, x, z);
  const rng = rngFrom(hash(isl.I, isl.J, 9700) * 4294967296);
  const houses = []; // {x, z, yaw, w, d, o, seed}
  const byCell = new Map(); // cell key -> houses (by centre)
  const things = []; // {kind, x, z, ...} single features, also by cell
  const near = (x, z, r) => houses.some((h) => Math.abs(h.x - x) < r + h.rad && Math.abs(h.z - z) < r + h.rad && Math.hypot(h.x - x, h.z - z) < r + h.rad);
  const footprint = (x, z, hw, hd, yaw) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    let lo = Infinity, hi = -Infinity;
    for (const [u, v] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd], [0, 0]]) {
      const y = H(x + u * c + v * s, z - u * s + v * c);
      lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    return [lo, hi];
  };
  const addHouse = (x, z, yaw, w, d, o, maxSlope = 3.5) => {
    const [lo, hi] = footprint(x, z, w / 2 + 1, d / 2 + 1, yaw);
    if (lo < 0.6 || hi - lo > maxSlope || riverEdge(isl, x, z) < 6 || cableCut(isl, x, z)) return false;
    const h = { x, z, yaw, w, d, o, rad: Math.max(w, d) * 0.72 + 1.5, seed: Math.floor(rng() * 4294967296) };
    houses.push(h);
    const k = cellKey(x, z);
    if (!byCell.has(k)) byCell.set(k, []);
    byCell.get(k).push(h);
    return true;
  };
  const addThing = (t) => { things.push(t); t.cell = cellKey(t.x, t.z); };

  // --- the village: a piazza and church, rings of houses cut by radial lanes,
  // the shore row facing the water, and a stone quay ---
  for (const T of isl.towns) {
    addThing({ kind: 'piazza', x: T.x, z: T.z, r: T.main ? 16 : 11, y: T.y });
    const toCentre = Math.atan2(isl.cx - T.x, isl.cz - T.z);
    const cd = T.main ? 23 : 17;
    addThing({ kind: 'church', x: T.x + Math.sin(toCentre) * cd, z: T.z + Math.cos(toCentre) * cd, yaw: toCentre + Math.PI });
    houses.push({ x: T.x, z: T.z, rad: T.main ? 18 : 13, ghost: true }, { x: T.x + Math.sin(toCentre) * cd, z: T.z + Math.cos(toCentre) * cd, rad: 9, ghost: true });
    const lanes = 6 + Math.floor(rng() * 3), lane0 = rng() * 6.28;
    for (let rr = T.main ? 26 : 20; rr < T.r * 0.95; rr += 12.5 + rng() * 2.5) {
      const n = Math.floor((2 * Math.PI * rr) / (11 + rng() * 2.5));
      const off = rng() * 6.28;
      for (let k = 0; k < n; k++) {
        if (rng() < 0.12) continue; // little gardens and alleys
        const a = off + (k / n) * Math.PI * 2;
        // radial lanes out from the piazza
        let laneGap = Infinity;
        for (let l = 0; l < lanes; l++) laneGap = Math.min(laneGap, Math.abs(Math.sin(a - lane0 - (l / lanes) * Math.PI * 2)) * rr);
        if (laneGap < 5) continue;
        const x = T.x + Math.cos(a) * rr, z = T.z + Math.sin(a) * rr;
        const sd = islandSdf(x, z);
        if (sd > -8) continue;
        const w = 7 + rng() * 4, d = 6 + rng() * 3;
        const facing = sd > -24 ? Math.atan2(x - isl.cx, z - isl.cz) : Math.atan2(T.x - x, T.z - z);
        if (near(x, z, Math.max(w, d) * 0.5)) continue;
        const centre = 1 - rr / T.r; // taller toward the piazza
        addHouse(x, z, facing, w, d, { floors: 2 + Math.floor(rng() * 2 + centre * 2.2), style: rng() < 0.5 ? 3 : 1, color: TOWN[Math.floor(rng() * TOWN.length)] }, 5);
      }
    }
    const sr = shoreRadius(isl, T.th);
    const qx = isl.cx + Math.cos(T.th) * (sr - 4), qz = isl.cz + Math.sin(T.th) * (sr - 4);
    addThing({ kind: 'quay', x: qx, z: qz, th: T.th });
  }

  // --- farmsteads, often with a neighbour or two: a hamlet ---
  const ext = isl.R * 1.1, step = 190;
  for (let x = isl.cx - ext; x < isl.cx + ext; x += step)
    for (let z = isl.cz - ext; z < isl.cz + ext; z += step) {
      if (rng() > 0.4) continue;
      const fx = x + rng() * step, fz = z + rng() * step;
      const dx = fx - isl.cx, dz = fz - isl.cz;
      if (Math.hypot(dx, dz) > shoreRadius(isl, Math.atan2(dz, dx)) * 0.9) continue;
      if (isl.towns.some((T) => Math.hypot(fx - T.x, fz - T.z) < T.r * 1.4)) continue;
      const y = H(fx, fz);
      if (y < 1.5 || y > isl.peak * 0.4 || forestAt(isl, fx, fz, y) > 0.6) continue; // farms on the open lowland
      const yaw = rng() * 6.28;
      if (!addHouse(fx, fz, yaw, 9 + rng() * 4, 7 + rng() * 2, { floors: 2, style: 3, color: FARM[Math.floor(rng() * FARM.length)] })) continue;
      const extra = rng() < 0.55 ? 1 + Math.floor(rng() * 3) : 0;
      for (let k = 0; k < extra; k++) {
        const a = rng() * 6.28, r = 16 + rng() * 10;
        const hx = fx + Math.cos(a) * r, hz = fz + Math.sin(a) * r;
        if (near(hx, hz, 5)) continue;
        addHouse(hx, hz, yaw + (rng() < 0.5 ? 0 : Math.PI / 2), 6 + rng() * 3, 5.5 + rng() * 2, { floors: 1 + Math.floor(rng() * 2), style: 3, color: FARM[Math.floor(rng() * FARM.length)] });
      }
    }

  // --- chapels on a few hilltops ---
  const hx = isl.cx + Math.cos(isl.hill2.a) * isl.R * isl.hill2.d, hz = isl.cz + Math.sin(isl.hill2.a) * isl.R * isl.hill2.d;
  for (const [cx, cz] of [[hx, hz], [isl.cx + (rng() - 0.5) * isl.R * 0.3, isl.cz + (rng() - 0.5) * isl.R * 0.3]]) {
    if (riverEdge(isl, cx, cz) < 30 || near(cx, cz, 12)) continue;
    addThing({ kind: 'chapel', x: cx, z: cz, yaw: rng() * 6.28 });
    houses.push({ x: cx, z: cz, rad: 9, ghost: true });
  }

  // --- lighthouses on the headlands: where the coast bulges furthest out ---
  const heads = [];
  for (let k = 0; k < 90; k++) {
    const th = (k / 90) * Math.PI * 2;
    const r = shoreRadius(isl, th);
    if (r > shoreRadius(isl, th - 0.07) && r > shoreRadius(isl, th + 0.07)) heads.push([r, th]);
  }
  heads.sort((a, b) => b[0] - a[0]);
  let lights = 0;
  const wantLights = 1 + Math.floor(rng() * 2) + (isl.R > 1400 ? 1 : 0);
  for (const [r, th] of heads) {
    if (lights >= wantLights) break;
    const x = isl.cx + Math.cos(th) * (r - 9), z = isl.cz + Math.sin(th) * (r - 9);
    if (riverEdge(isl, x, z) < 40 || isl.towns.some((T) => Math.hypot(x - T.x, z - T.z) < T.r * 1.3)) continue;
    if (things.some((t) => t.kind === 'lighthouse' && Math.hypot(t.x - x, t.z - z) < 600)) continue;
    addThing({ kind: 'lighthouse', x, z, seed: Math.floor(rng() * 4294967296) });
    houses.push({ x, z, rad: 12, ghost: true });
    lights++;
  }

  // --- piers with parking berths: by the village first, then round the coast ---
  const want = 3 + Math.floor(isl.R / 600);
  const tries = isl.towns.flatMap((T) => [T.th + 0.06, T.th - 0.07]);
  for (let k = 0; k < 28; k++) tries.push(((k + rng() * 0.6) / 28) * Math.PI * 2);
  let got = 0;
  for (const th of tries) {
    if (got >= want) break;
    const side = rng() < 0.5 ? 1 : -1;
    if (!pierFits(isl, th, side)) continue;
    const [x, z] = pierRoot(isl, th);
    if (things.some((t) => t.kind === 'pier' && Math.hypot(t.x - x, t.z - z) < 120)) continue;
    addThing({ kind: 'pier', x, z, th, side });
    got++;
  }
  return { houses, byCell, things };
}

/** Build the parts of any giant island that fall in cell (ci, cj). */
export function buildGiants(out, ci, cj, quality, building) {
  const mx = (ci + 0.5) * S, mz = (cj + 0.5) * S;
  for (const isl of hugeNear(mx, mz)) {
    const dx = mx - isl.cx, dz = mz - isl.cz;
    if (Math.hypot(dx, dz) > shoreRadius(isl, Math.atan2(dz, dx)) * 1.08 + S) continue;
    buildPart(out, isl, ci, cj, quality, building);
  }
}

function buildPart(out, isl, ci, cj, quality, building) {
  const { plain, terrain } = out;
  const H = (x, z) => islandHeight(isl, x, z);
  const x0 = ci * S, z0 = cj * S;

  // --- terrain: a square grid, aligned across cells so the seams match ---
  const n = quality >= 2 ? 12 : quality === 1 ? 9 : 6, st = S / n;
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
  if (!land) return;
  for (let a = 0; a < n; a++)
    for (let b = 0; b < n; b++) {
      const p = V[a][b], q = V[a + 1][b], r = V[a + 1][b + 1], u = V[a][b + 1];
      if (Math.max(p[1], q[1], r[1], u[1]) < -1.2) continue;
      terrain.tri(p, u, r, groundColour(isl, p, u, r), [0, 1, 0]);
      terrain.tri(p, r, q, groundColour(isl, p, r, q), [0, 1, 0]);
    }

  const plan = planFor(isl);
  const place = (x, y, z, yaw, fn) => {
    for (const b of [out.facade, out.plain, out.glow]) b.setPlacement(x, y, z, yaw);
    fn();
    for (const b of [out.facade, out.plain, out.glow]) b.clearPlacement();
  };
  const SLAB = 0.8;
  const footprintY = (x, z, hw, hd, yaw) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    let lo = Infinity, hi = -Infinity;
    for (const [u, v] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd], [0, 0]]) {
      const y = H(x + u * c + v * s, z - u * s + v * c);
      lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    return [lo, hi];
  };

  // --- houses whose centre is in this cell ---
  for (const h of plan.byCell.get(`${ci},${cj}`) || []) {
    const { x, z, yaw, w, d, o } = h;
    const [lo, hi] = footprintY(x, z, w / 2 + 1, d / 2 + 1, yaw);
    const rng = rngFrom(h.seed);
    out.obstacles.push({ g: [x, z], r: Math.max(w, d) * 0.62 + 0.6, a: 'stone' }); // (for the duck boat ashore)
    place(x, hi + 0.15 - SLAB, z, yaw, () => {
      out.plain.box(-w / 2 - 0.6, lo - (hi + 0.15 - SLAB) - 0.8, -d / 2 - 0.6, w / 2 + 0.6, SLAB, d / 2 + 0.6, PLINTH);
      building(out, rng, [[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]], [0, 1], { base: SLAB, frontDetails: true, quality, ...o });
    });
  }

  // --- single features: piazza, church, chapels, quay, piers ---
  for (const t of plan.things) {
    if (t.cell !== `${ci},${cj}`) continue;
    if (t.kind === 'piazza') plain.cyl(t.x, t.z, t.y - 0.25, t.y + 0.05, t.r, t.r, 18, PAVING);
    else if (t.kind === 'church' || t.kind === 'chapel') chapel(out, place, H, t.x, t.z, t.yaw, []);
    else if (t.kind === 'quay') plain.box(t.x - 10, -0.8, t.z - 10, t.x + 10, 0.55, t.z + 10, QUAY);
    else if (t.kind === 'pier') pierBuild(out, isl, t.th, t.side);
    else if (t.kind === 'lighthouse') {
      const y = Math.max(0, H(t.x, t.z));
      out.plain.setPlacement(0, y, 0, 0);
      out.glow.setPlacement(0, y, 0, 0);
      const { lamp, r } = LM.lighthouse(out.plain, out.glow, rngFrom(t.seed), t.x, t.z);
      out.plain.clearPlacement();
      out.glow.clearPlacement();
      out.obstacles.push({ g: [t.x, t.z], r, a: 'stone' });
      out.lights.push({ g: [t.x, t.z], y: lamp + y });
    }
  }

  // --- trees on a fixed world lattice: thick forest where forestAt says so,
  // open countryside (fields, olive groves, scattered trees) elsewhere ---
  const density = quality >= 2 ? 1 : quality === 1 ? 0.7 : 0.45;
  const step = quality >= 2 ? 7 : quality === 1 ? 9 : 12;
  const nearHouses = [];
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const h of plan.byCell.get(`${ci + a},${cj + b}`) || []) nearHouses.push(h);
  for (const h of plan.houses) if (h.ghost && Math.abs(h.x - (x0 + S / 2)) < S + h.rad && Math.abs(h.z - (z0 + S / 2)) < S + h.rad) nearHouses.push(h);
  const towns = isl.towns.filter((T) => Math.hypot(T.x - (x0 + S / 2), T.z - (z0 + S / 2)) < T.r * 1.1 + S);
  for (let ix = Math.ceil(x0 / step); ix * step < x0 + S; ix++)
    for (let iz = Math.ceil(z0 / step); iz * step < z0 + S; iz++) {
      const rng = rngFrom(hash(ix, iz, 9710) * 4294967296);
      const tx = ix * step + (rng() - 0.5) * step * 0.85, tz = iz * step + (rng() - 0.5) * step * 0.85;
      const y = H(tx, tz);
      if (y < 0.9 || cableCut(isl, tx, tz)) continue;
      if (towns.some((T) => Math.hypot(tx - T.x, tz - T.z) < T.r * 1.02)) continue;
      if (nearHouses.some((h) => Math.hypot(tx - h.x, tz - h.z) < h.rad + 2)) continue;
      // nothing grows on cliffs
      if (Math.abs(H(tx + 2, tz) - y) + Math.abs(H(tx, tz + 2) - y) > 3.4) continue;
      const f = forestAt(isl, tx, tz, y);
      if (f > 0.5) {
        // forest: dense and tall, firs up high, pines and cypress lower down
        if (rng() > (0.55 + f * 0.45) * density) continue;
        const up = y / isl.peak;
        const pick = rng();
        if (up > 0.3 || pick < 0.5) conifer(plain, tx, tz, y - 0.3, 0.6 + rng() * 0.9, Math.floor(rng() * 4));
        else if (pick < 0.72) umbrellaPine(plain, tx, tz, y - 0.2, 0.5 + rng() * 0.6, [rng() - 0.5, rng() - 0.5]);
        else if (pick < 0.92) cypress(plain, tx, tz, y - 0.2, 0.5 + rng() * 0.6);
        else olive(plain, tx, tz, y - 0.1, rng());
        continue;
      }
      if ((ix + iz) % 2) continue; // the countryside is sparser
      const zone = vnoise(tx / 70, tz / 70, 9541);
      if (zone > 0.32) { // open wheat fields, the odd cypress
        if (rng() < 0.05 * density) cypress(plain, tx, tz, y - 0.2, 0.5 + rng() * 0.4);
        continue;
      }
      if (zone < -0.3) { // olive groves
        if (rng() < 0.75 * density) olive(plain, tx, tz, y - 0.1, rng());
        continue;
      }
      const r = rng();
      if (r > 0.6 * density) continue;
      if (r < 0.2 * density) cypress(plain, tx, tz, y - 0.2, rng());
      else if (r < 0.32 * density) conifer(plain, tx, tz, y - 0.2, 0.3 + rng() * 0.9, Math.floor(rng() * 4));
      else if (r < 0.45 * density) umbrellaPine(plain, tx, tz, y - 0.2, rng(), [rng() - 0.5, rng() - 0.5]);
      else olive(plain, tx, tz, y - 0.1, rng());
    }
}
