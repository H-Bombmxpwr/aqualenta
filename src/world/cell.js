// Builds all geometry for one grid cell: quay, buildings, roofs, chimneys,
// bridges (on the cell's left/bottom edges), laundry, lanterns, poles, towers.
// Also returns gameplay data: walk paths for pedestrians, pigeon spots,
// moored boats and static obstacles for collisions.
import { hash, rngFrom } from '../core/rng.js';
import {
  S, SLAB_TOP, slab, cellOpen, edgeOn, edgeHW, edgeMajor, edgeAdjCells, lighthouseCell, sdfGrid } from './layout.js';
import { MeshBuilder, col, shade, mix, shades } from './meshbuilder.js';
import { rowV } from './textures.js';
import * as LM from './landmarks.js';
import * as CD from './cityDetail.js';
import { flatRoof, merlons, balustradeRoof, pyramidRoof } from './roofs.js';
import { facadeRelief } from './facadeDetail.js';
import { taxiStands, fruitStands } from '../missions/places.js';
import { buildIslands } from './islands.js';
import { buildGiants } from './giantIslands.js';
import { buildRegions, regionStyle, inRegionLagoon } from './regions/index.js';
import { buildChannelMarkers } from './channels.js';
import { postFits, buoy, BUOY } from './below/buoys.js';
import { groundFootings } from './below/footings.js';

const WALL_COLORS = shades([
  '#d9a55b', '#c8603f', '#e08f6a', '#e3a6a0', '#efdcb5', '#b5523b',
  '#e9c97a', '#ece3d3', '#d98c5f', '#c97b63', '#f0c9a0', '#bf6a4a',
  '#dcb48a', '#e6b8a2', '#a8442f', '#f2e2c4',
]); // (15 close shades of each: see shades)
const ROOF_COLORS = ['#a9543a', '#b8613f', '#9c4a34', '#c06c48', '#8f4631'].map(col);
const STONE = col('#e9e3d6');
const PAVE = col('#cbbfa8');
const BRICK = col('#a5634a');
const ALGAE = col('#4a5a40');
const DARK = col('#2a3226');
const WOOD = col('#6b4a30');
const WOOD_DARK = col('#4a3322');
const CORNICE = col('#ece6da');
const GLOW = col('#ffcf7a');
const IRON = col('#2b2b2b');
const POLE_STRIPES = [['#f1ede4', '#2f5d8c'], ['#f1ede4', '#b33a32'], ['#e8c040', '#1f3f6e'], ['#f1ede4', '#2a7a4a']].map((p) => p.map(col));
const CLOTH = ['#f4f1ea', '#f4f1ea', '#d8463a', '#3b6fb0', '#e8c547', '#7fb3d5', '#e78fae', '#6fa86a', '#ffffff'].map(col);

const FLOOR_H = 3.3, GROUND_H = 3.6;

// ---- deterministic per-side properties shared with neighbours ----
export function fondamenta(ci, cj, s) {
  const sl = slab(ci, cj);
  if (!sl) return 0;
  const side = sl.sides[s];
  if (!side.canal) return 1.3; // calle (alley) between blocks
  if (side.major || side.openBeyond) return 3.4;
  return hash(ci, cj, s + 4000) < 0.32 ? 2.6 : 0;
}

// ---- rare set pieces: pure functions of the layout, so the finder can locate them ----
/** a grand piazza with a cathedral fills this whole block */
export function grandPiazzaAt(ci, cj) {
  const sl = slab(ci, cj);
  if (!sl || sl.x1 - sl.x0 < 44 || sl.z1 - sl.z0 < 44) return false;
  if (!sl.sides.some((d) => d.canal && (d.major || d.openBeyond))) return false;
  return hash(ci, cj, 5200) < 0.012;
}
/** the side (0-3) a campo opens onto, or -1 */
export function campoSide(ci, cj) {
  if (hash(ci, cj, 5100) > 0.09 || grandPiazzaAt(ci, cj)) return -1;
  const sl = slab(ci, cj);
  if (!sl) return -1;
  for (let k = 0; k < 4; k++) {
    const s = (k + Math.floor(hash(ci, cj, 5101) * 4)) % 4;
    const len = s < 2 ? sl.z1 - sl.z0 : sl.x1 - sl.x0;
    if (sl.sides[s].canal && fondamenta(ci, cj, s) >= 2 && len > 36) return s;
  }
  return -1;
}
/** a run of boatsheds (a squero) along this side's waterfront */
export function squeroSide(ci, cj, s) {
  const sl = slab(ci, cj);
  if (!sl || grandPiazzaAt(ci, cj)) return false;
  const d = sl.sides[s];
  return d.canal && !d.major && !d.openBeyond && fondamenta(ci, cj, s) === 0 && hash(ci * 5 + s, cj, 5300) < 0.07;
}
/** a grand canal bridge lined with shops */
export function coveredBridgeOn(br) {
  return br.major && hash(br.i, br.j, br.axis + 3005) < 0.16;
}

// Bridge on an edge, or null. along = grid coordinate along the edge.
export function bridgeOnEdge(axis, i, j) {
  if (!edgeOn(axis, i, j)) return null;
  const [ca, cb] = edgeAdjCells(axis, i, j);
  const A = slab(ca[0], ca[1]), B = slab(cb[0], cb[1]);
  if (!A || !B) return null;
  const major = edgeMajor(axis, i, j);
  if (hash(i, j, axis + 3000) > (major ? 0.18 : 0.45)) return null;
  const lo = axis === 0 ? Math.max(A.z0, B.z0) + 4 : Math.max(A.x0, B.x0) + 4;
  const hi = axis === 0 ? Math.min(A.z1, B.z1) - 4 : Math.min(A.x1, B.x1) - 4;
  if (hi <= lo) return null;
  const hw = edgeHW(axis, i, j);
  const along = lo + (hi - lo) * hash(i, j, axis + 3001);
  const line = axis === 0 ? i * S : j * S;
  return {
    axis, i, j, along, line, hw, major,
    hs: hw + (major ? 4 : 1.8),
    bw: major ? 7.5 : 2.6 + hash(i, j, axis + 3002) * 0.8,
    clear: major ? 7.5 : 2.9 + hw * 0.08,
  };
}

// Deck height & underside at offset a across the bridge (a in [-hs, hs])
export function bridgeProfile(b, a) {
  const x = a / b.hs;
  const top = SLAB_TOP + (b.clear + (b.major ? 1.3 : 0.65) - SLAB_TOP) * Math.pow(Math.max(0, 1 - x * x), 0.6);
  const ah = Math.abs(a);
  const bot = ah < b.hw ? b.clear * Math.sqrt(Math.max(0, 1 - (ah / b.hw) ** 2)) : SLAB_TOP - 0.05;
  return { top, bot };
}
// grid point on bridge: a across, w along offset
export function bridgePoint(b, a, w) {
  return b.axis === 0 ? [b.line + a, b.along + w] : [b.along + w, b.line + a];
}

// ---------------------------------------------------------------------------

/**
 * One cell worked out in full, its geometry as plain arrays ready for the GPU:
 * { data: its gameplay data, parts: [{ key, attrs: { name: [array, itemSize] }, sphere: [x, y, z, r] }] }.
 * It touches nothing on the page, so the same code runs there and in the worker (cellWorker.js).
 */
export function cellParts(ci, cj, detail, paint = null) {
  const data = buildCell(ci, cj, detail, paint), parts = [];
  delete data.paint;
  for (const key of ['facade', 'plain', 'glow', 'terrain', 'cloth', 'afloat']) {
    const b = data[key];
    delete data[key]; // (the builder's own lists are done with: only the finished arrays go on)
    if (!b || b.empty) continue;
    const geo = b.build();
    if (key === 'plain' || key === 'facade') groundFootings(geo); // (what stands in the water reaches the seabed)
    const attrs = {};
    for (const [name, a] of Object.entries(geo.attributes)) attrs[name] = [a.array, a.itemSize];
    // the washing's phase and hang, and what holds a pontoon fast, were put in the uvs (see out, below)
    const uv = attrs.uv[0], of = (k) => Float32Array.from({ length: uv.length / 2 }, (_, i) => uv[i * 2 + k]);
    if (key === 'cloth') { attrs.aPh = [of(0), 1]; attrs.aHang = [of(1), 1]; }
    if (key === 'afloat') attrs.aHeld = [of(1), 1];
    const { center: c, radius } = geo.boundingSphere;
    parts.push({ key, attrs, sphere: [c.x, c.y, c.z, radius] });
  }
  return { data, parts };
}

function buildCell(ci, cj, quality, paint) {
  const facade = new MeshBuilder();
  const plain = new MeshBuilder();
  const glow = new MeshBuilder();
  const terrain = new MeshBuilder(); // single-sided ground (island hills)
  const out = {
    facade, plain, glow, terrain,
    paint, fronts: [], // the coats of paint you've given its houses, and the houses you could (attractions/housePaint.js)
    walkPaths: [], pigeonSpots: [], moored: [], obstacles: [], bridges: [], lights: [], lamps: [], cafes: [], parking: [], loaders: [], piers: [],
    navLights: [], // channel markers that light up after dark and in fog: { g, y, kind: 'red'|'green'|'amber' }
    cloth: new MeshBuilder(), // washing hung out to dry: sways in the wind (uv.y = how far below the line)
    afloat: new MeshBuilder(), // what floats on the tide: the docks' pontoons (uv.y = 1 where held fast instead)
  };
  const rng = rngFrom(ci, cj, 9001);
  const grng = rngFrom(ci, cj, 9777); // greenery: its own stream, so adding a tree never moves anything else
  const sl = slab(ci, cj);
  canalMouth(out, ci, cj);

  // Bridges on our left (axis 0, line ci) and bottom (axis 1, line cj) edges.
  for (const [axis, i, j] of [[0, ci, cj], [1, ci, cj]]) {
    const b = bridgeOnEdge(axis, i, j);
    if (b) {
      buildBridge(plain, b);
      out.bridges.push(b);
      out.walkPaths.push(bridgeWalk(b));
    }
  }

  if (!sl) {
    buildOpenWater(out, ci, cj, rng);
    buildIslands(out, ci, cj, quality, building);
    buildGiants(out, ci, cj, quality, building);
    buildRegions(out, ci, cj, quality, building);
    return out;
  }
  // a block of one of the towns (regions/): its own colours, heights and set pieces
  const town = regionStyle(ci, cj);

  const { x0, x1, z0, z1, sides } = sl;
  const f = [0, 1, 2, 3].map((s) => fondamenta(ci, cj, s));

  // ---- ground slab + quay walls ----
  {
    const n = 6;
    for (let a = 0; a < n; a++)
      for (let b = 0; b < n; b++) {
        const ax = x0 + ((x1 - x0) * a) / n, bx = x0 + ((x1 - x0) * (a + 1)) / n;
        const az = z0 + ((z1 - z0) * b) / n, bz = z0 + ((z1 - z0) * (b + 1)) / n;
        plain.quad([ax, SLAB_TOP, az], [bx, SLAB_TOP, az], [bx, SLAB_TOP, bz], [ax, SLAB_TOP, bz], PAVE, [0, 1, 0]);
      }
    const quay = (ax, az, bx, bz, nx, nz) => {
      // white Istrian stone kerb, brick courses, a green algae line at the water
      plain.wall(ax, az, bx, bz, SLAB_TOP - 0.2, SLAB_TOP, STONE, [nx, nz], 6);
      plain.wall(ax, az, bx, bz, 0.48, SLAB_TOP - 0.2, shade(BRICK, 1.06), [nx, nz], 6, shade(BRICK, 0.96));
      plain.wall(ax, az, bx, bz, 0.25, 0.48, shade(BRICK, 0.9), [nx, nz], 6, mix(BRICK, ALGAE, 0.45));
      plain.wall(ax, az, bx, bz, -0.05, 0.25, mix(BRICK, ALGAE, 0.55), [nx, nz], 6, ALGAE);
      plain.wall(ax, az, bx, bz, -2.5, -0.05, ALGAE, [nx, nz], 6, DARK);
    };
    quay(x0, z0, x0, z1, -1, 0);
    quay(x1, z0, x1, z1, 1, 0);
    quay(x0, z0, x1, z0, 0, -1);
    quay(x0, z1, x1, z1, 0, 1);
  }

  // ---- side frames ----
  // P(s,u,d): grid point on side s at along-coordinate u, depth d inward from the slab edge.
  const P = (s, u, d) => {
    switch (s) {
      case 0: return [x0 + d, u];
      case 1: return [x1 - d, u];
      case 2: return [u, z0 + d];
      default: return [u, z1 - d];
    }
  };
  const NRM = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const D = 10 + rng() * 4;
  const special = town && town.noSpecial ? 1 : hash(ci, cj, 5000);
  const isMajorBlock = sides.some((s) => s.major);

  // a campo opening onto one canal, or (rarely) a grand piazza filling the block
  const piazza = grandPiazzaAt(ci, cj);
  const cSide = piazza ? -1 : campoSide(ci, cj);
  const mode = piazza ? 'piazza' : cSide >= 0 ? 'campo' : null;
  const pAlong = (x1 - x0) >= (z1 - z0) ? 0 : 1; // the piazza's long axis

  // gaps where bridges land on this slab (and the campo's opening)
  const gapsFor = (s) => {
    const side = sides[s];
    const g = [];
    if (s === cSide) {
      const mid = s < 2 ? (z0 + z1) / 2 : (x0 + x1) / 2;
      g.push([mid - 12, mid + 12]);
    }
    if (!side.canal) return g;
    const b = bridgeOnEdge(side.axis, side.i, side.j);
    if (b) g.push([b.along - 2.6, b.along + 2.6]);
    return g;
  };

  for (let s = 0; s < 4; s++) {
    const side = sides[s];
    let u0, u1;
    if (s < 2) { u0 = z0 + f[2]; u1 = z1 - f[3]; }
    else { u0 = x0 + f[0] + D; u1 = x1 - f[1] - D; }
    if (u1 - u0 < 3) continue;

    // split run around bridge gaps
    let runs = [[u0, u1]];
    for (const [g0, g1] of gapsFor(s)) {
      const nr = [];
      for (const [a, b] of runs) {
        if (g1 <= a || g0 >= b) { nr.push([a, b]); continue; }
        if (g0 - a > 3) nr.push([a, g0]);
        if (b - g1 > 3) nr.push([g1, b]);
      }
      runs = nr;
    }

    const dF = f[s];
    const onWater = side.canal && dF === 0;
    // the grand piazza has no ordinary frontage: its long sides are arcaded
    // ranges facing in, and its short ends open onto the water
    if (piazza) {
      if ((pAlong === 0) === (s >= 2)) {
        const lo = s < 2 ? z0 + f[2] + 2 : x0 + f[0] + 2, hi = s < 2 ? z1 - f[3] - 2 : x1 - f[1] - 2;
        const n = Math.max(1, Math.round((hi - lo) / 13));
        const nIn = [-NRM[s][0], -NRM[s][1]];
        for (let k = 0; k < n; k++) {
          const ua = lo + ((hi - lo) * k) / n, ub = lo + ((hi - lo) * (k + 1)) / n;
          const c = [P(s, ub, dF + D), P(s, ua, dF + D), P(s, ua, dF), P(s, ub, dF)];
          building(out, rng, c, nIn, {
            base: SLAB_TOP, frontDetails: true, quality, floors: 3, style: 1, roof: 'balustrade',
            color: col('#ece3d2'), arcade: true, deepCornice: true, pilasters: false,
          });
        }
      }
      continue;
    }
    const squero = squeroSide(ci, cj, s);
    for (const [ra, rb] of runs) {
      let u = ra;
      while (u < rb - 0.01) {
        let w = 5.5 + rng() * 7;
        if (rb - (u + w) < 4.5) w = rb - u;
        // water-front facades sit 6 cm proud of the quay wall to avoid z-fighting
        const dFace = onWater ? -0.06 : dF;
        const corners = [P(s, u, dFace), P(s, u + w, dFace), P(s, u + w, dF + D), P(s, u, dF + D)];
        const opts = town ? townFrontage(rng, side, town) : frontageType(rng, side, w);
        const base = onWater ? -0.4 : SLAB_TOP;
        if (squero && w >= 7) CD.boatshed(plain, rng, corners, NRM[s], base);
        else if (opts.church) CD.churchFront(plain, glow, rng, corners, NRM[s], base);
        else building(out, rng, corners, NRM[s], {
          base,
          frontDetails: side.canal || side.openBeyond,
          paintable: town?.paintable && side.canal,
          quality,
          ...opts,
        });
        // mooring poles in front of water doors
        if (side.canal && !side.openBeyond && !squero && rng() < 0.38) {
          const pal = POLE_STRIPES[Math.floor(rng() * POLE_STRIPES.length)];
          // most are left out (they choked the narrow rii): a third survive on
          // wider canals, about one in nine on narrow ones. Hash-picked, so the
          // rng, and with it the rest of the block, stays as it was.
          const keep = side.hw < 4.4 ? 0.11 : 0.33;
          if (hash(ci * 17 + s, cj * 3 + Math.round(u), 7300) < keep) for (const k of [-1, 1]) {
            const [px, pz] = P(s, u + w / 2 + k * 1.3, -1.0);
            laterPole(out, px, pz, 0.13, -1, 3.6, pal, 0.35);
          }
        }
        u += w;
      }
    }

    // lanterns where there is no fondamenta to light: down the calli, and on
    // houses rising straight from the water (hash-placed so the rng, and with
    // it the rest of the city, stays as it was)
    if ((!side.canal || dF < 2) && !squero && s !== cSide && hash(ci * 5 + s, cj, 7100) < (side.canal ? 0.55 : 0.85)) {
      const step = side.canal ? 22 : 15;
      const face = side.canal && dF === 0 ? -0.06 : dF - 0.05;
      for (const [ra, rb] of runs) {
        for (let u = ra + 2.5 + hash(ci, cj * 5 + s, 7101) * step * 0.6; u < rb - 2.5; u += step) {
          const p = P(s, u, face);
          const y = side.canal ? (dF === 0 ? 3.1 : 3.6) : 3.3;
          lamp(plain, glow, p, NRM[s], y);
          out.lamps.push({ g: [p[0] + NRM[s][0] * 0.5, p[1] + NRM[s][1] * 0.5], n: NRM[s], y: y + 0.2, ground: side.canal ? (dF > 0 ? dF : 0) : 1.3, alley: !side.canal });
        }
      }
    }

    // fondamenta extras: lamps, walkers, pigeons, moored boats
    if (side.canal && dF >= 2) {
      const len = (s < 2 ? z1 - z0 : x1 - x0) - 2;
      const ua = (s < 2 ? z0 : x0) + 1, ub = ua + len;
      const pa = P(s, ua, dF * 0.5), pb = P(s, ub, dF * 0.5);
      out.walkPaths.push({ type: 'line', a: pa, b: pb, y: SLAB_TOP });
      for (let k = 0; k < 3; k++) {
        if (rng() < 0.45) {
          const p = P(s, ua + rng() * len, dF * (0.25 + rng() * 0.5));
          out.pigeonSpots.push({ g: p, y: SLAB_TOP });
        }
      }
      // lamps on the facade, every ~16m
      for (let u = ua + 5; u < ub - 3; u += 14 + rng() * 6) {
        const p = P(s, u, dF - 0.05);
        lamp(plain, glow, p, NRM[s], 3.6);
        out.lamps.push({ g: [p[0] + NRM[s][0] * 0.5, p[1] + NRM[s][1] * 0.5], n: NRM[s], y: 3.8, ground: dF });
      }
      let parked = false;
      const brg = bridgeOnEdge(side.axis, side.i, side.j);
      const clearOf = (u, l) => !brg || u > brg.along + brg.bw / 2 + 4 || u + l < brg.along - brg.bw / 2 - 4;
      const inCampo = (u, l) => s === cSide && u + l > (ua + ub) / 2 - 14 && u < (ua + ub) / 2 + 14;
      // a gondola station on the grand waterfronts
      if ((side.major || side.openBeyond) && len > 26 && hash(ci * 13 + s, cj, 5500) < 0.3) {
        const u = ua + 3 + (len - 20) * hash(ci, cj * 13 + s, 5501);
        if (clearOf(u, 15) && !inCampo(u, 15)) {
          const pal = POLE_STRIPES[Math.floor(rng() * POLE_STRIPES.length)]; // drawn either way, so the rest of the block stays put
          // 65% of would-be stations are left out: rows of gondolas moored across the quay were too common
          if (hash(ci * 13 + s, cj, 5502) >= 0.65) {
            CD.gondolaStation(out, P, s, u, pal, (b, x, z, r, y0, y1, pl) => laterPole(out, x, z, r, y0, y1, pl, null));
            parked = true;
          }
        }
      }
      // trees in stone planters along the canal's edge, where the quay is wide and has no café or gondolas
      const cafeHere = dF >= 2.4 && len > 18 && hash(ci * 11 + s, cj, 5400) < 0.35;
      if (dF >= 2.4 && !cafeHere && !parked && grng() < 0.7) {
        const gap = 9 + grng() * 5;
        for (let u = ua + 3 + grng() * 4; u < ub - 3; u += gap) {
          if (!clearOf(u - 1.5, 3) || inCampo(u - 1.5, 3) || grng() < 0.2) continue;
          const p = P(s, u, 0.95);
          plain.box(p[0] - 0.55, SLAB_TOP, p[1] - 0.55, p[0] + 0.55, SLAB_TOP + 0.45, p[1] + 0.55, PLANTER);
          tree(plain, grng, p[0], p[1], SLAB_TOP + 0.45, 0.75 + grng() * 0.25);
        }
      }
      // café terraces under striped awnings
      if (cafeHere) {
        const L = 8 + rng() * 7;
        const u = ua + 2 + (len - L - 4) * rng();
        if (clearOf(u, L) && !inCampo(u, L)) {
          CD.cafe(plain, rng, P, s, u, u + L, dF, NRM[s]);
          out.cafes.push({ g: P(s, u + L / 2, dF * 0.6) });
        }
      }
      // stone steps down into the water
      if (rng() < 0.3) {
        const u = ua + 3 + rng() * (len - 6);
        if (clearOf(u, 3)) {
          for (let k = 0; k < 4; k++) {
            const a = P(s, u, -0.3 * (k + 1)), b2 = P(s, u + 2.4, -0.3 * k);
            plain.box(Math.min(a[0], b2[0]), -0.6, Math.min(a[1], b2[1]), Math.max(a[0], b2[0]), SLAB_TOP - 0.2 - k * 0.25, Math.max(a[1], b2[1]), STONE);
          }
          out.obstacles.push({ g: P(s, u + 1.2, -0.7), r: 1.2, a: 'stone' });
        }
      }
      // parking spot: a marked berth against the quay for the player to park in
      if (side.hw >= 5 && hash(ci * 7 + s, cj, 8800) < 0.07 && len > 16) { // (rarer: one every few blocks)
        const SL = 8, SW = 3;
        const lo = ua + 2, hi = ub - SL - 2;
        let u = lo + (hi - lo) * hash(ci, cj * 5 + s, 8801);
        const b = bridgeOnEdge(side.axis, side.i, side.j);
        if (b && u < b.along + b.bw / 2 + 4 && u + SL > b.along - b.bw / 2 - 4) u = -1e9;
        if (u > lo - 1) {
          parked = true;
          parkingSpot(out, P, s, u, SL, SW, NRM[s]);
        }
      }
      // loading docks: a pontoon with a cargo boat or a vaporetto stop. Cargo docks are the rarer (a third of
      // the quays that could have one keep it), so a delivery is something to look out for; the stops stay as common
      const vap = side.hw >= 10 && len > 36 && hash(ci, cj * 3 + s, 8901) < 0.3;
      if (!parked && side.hw >= 6 && len > 26 && hash(ci * 3 + s, cj, 8900) < 0.28 && (vap || hash(ci, cj * 7 + s, 8903) < 0.33)) {
        const bridge = bridgeOnEdge(side.axis, side.i, side.j);
        const PL = vap ? 16 : 11;
        let u = ua + 3 + (len - PL - 6) * hash(ci, cj, 8902 + s);
        if (bridge && u < bridge.along + bridge.bw / 2 + 5 && u + PL > bridge.along - bridge.bw / 2 - 5) u = -1e9;
        if (u > ua) {
          parked = true;
          loadingDock(out, rng, P, s, u, PL, dF, vap);
        }
      }
      // moored boats along this quay
      if (!parked && (!side.openBeyond || rng() < 0.5)) {
        const gapM = town && town.mooredStep ? town.mooredStep : 0;
        for (let u = ua + 4; u < ub - 8 - gapM * 0.5; u += gapM ? gapM + rng() * 4 : 9 + rng() * 14) {
          if (rng() < (gapM ? 0.45 : 0.55)) {
            const p = P(s, u + (gapM ? 6 : 4), gapM ? -1.9 : -1.1);
            const q = P(s, u + (gapM ? 7 : 5), gapM ? -1.9 : -1.1);
            out.moored.push({ g: p, dir: [q[0] - p[0], q[1] - p[1]], type: town && town.moored ? town.moored(rng, side.major) : rng() < 0.6 ? 'gondola' : 'skiff' });
          }
        }
      }
    }
  }

  // water-taxi stand signs (yellow post, black "TAXI" board)
  for (const st of taxiStands(ci, cj)) {
    const [x, z] = st.gSign;
    plain.cyl(x, z, SLAB_TOP, SLAB_TOP + 2.6, 0.06, 0.06, 6, col('#2b2b2b'));
    const ax = Math.abs(st.nrm[0]) > 0 ? 0.08 : 0.45, az = Math.abs(st.nrm[0]) > 0 ? 0.45 : 0.08;
    plain.box(x - ax, SLAB_TOP + 1.95, z - az, x + ax, SLAB_TOP + 2.55, z + az, col('#f2c230'));
    plain.box(x - ax * 1.05, SLAB_TOP + 2.13, z - az * 0.85, x + ax * 1.05, SLAB_TOP + 2.35, z + az * 0.85, col('#1c1c1c'));
  }

  // fruit stands: a trestle of produce crates under a striped awning, facing the water
  for (const st of fruitStands(ci, cj)) {
    const [x, z] = st.gQuay, along = Math.abs(st.nrm[0]) > 0 ? [0, 1] : [1, 0];
    const half = 1.4, deep = Math.min(0.7, st.dF * 0.25), Y = SLAB_TOP;
    const at = (a, d) => [x + along[0] * a - st.nrm[0] * d, z + along[1] * a - st.nrm[1] * d];
    const bx = (a0, a1, d0, d1, y0, y1, c) => { const p = at(a0, d0), q = at(a1, d1); plain.box(Math.min(p[0], q[0]), y0, Math.min(p[1], q[1]), Math.max(p[0], q[0]), y1, Math.max(p[1], q[1]), c); };
    const wood = col('#8a5a32');
    bx(-half, half, -deep, deep, Y + 0.75, Y + 0.85, wood); // the trestle top
    for (const a of [-half + 0.1, half - 0.2]) for (const d of [-deep + 0.05, deep - 0.15]) bx(a, a + 0.1, d, d + 0.1, Y, Y + 0.75, wood);
    const PRODUCE = ['#e8742a', '#c8282e', '#4f8a2e', '#f2d23c', '#5a2f5a', '#8fbf4a'];
    for (let i = 0; i < 4; i++) {
      const a = -half + 0.1 + i * 0.68, c = col(PRODUCE[(i + Math.floor(hash(ci, cj, 9142 + i) * 6)) % 6]);
      bx(a, a + 0.6, -deep + 0.1, deep - 0.1, Y + 0.85, Y + 1.0, col('#b88a52'));
      bx(a + 0.05, a + 0.55, -deep + 0.15, deep - 0.15, Y + 1.0, Y + 1.12, c);
    }
    // the awning on four poles, red and white
    for (const a of [-half, half]) for (const d of [-deep - 0.2, deep + 0.2]) bx(a - 0.03, a + 0.03, d - 0.03, d + 0.03, Y, Y + 2.3, col('#4a3828'));
    for (let i = 0; i < 6; i++) {
      const a0 = -half - 0.1 + i * ((2 * half + 0.2) / 6);
      bx(a0, a0 + (2 * half + 0.2) / 6, -deep - 0.35, deep + 0.35, Y + 2.3, Y + 2.36, col(i % 2 ? '#f4f1ea' : '#c8282e'));
    }
  }

  // laundry lines across narrow canals on our left/bottom edges
  for (const s of [0, 2]) {
    const side = sides[s];
    if (!side.canal || side.major || side.openBeyond) continue;
    const nci = s === 0 ? ci - 1 : ci, ncj = s === 0 ? cj : cj - 1;
    const ns = s === 0 ? 1 : 3;
    if (f[s] !== 0 || fondamenta(nci, ncj, ns) !== 0) continue;
    const nsl = slab(nci, ncj);
    if (!nsl) continue;
    const lo = s === 0 ? Math.max(z0, nsl.z0) + 3 : Math.max(x0, nsl.x0) + 3;
    const hi = s === 0 ? Math.min(z1, nsl.z1) - 3 : Math.min(x1, nsl.x1) - 3;
    const br = bridgeOnEdge(side.axis, side.i, side.j);
    const count = rng() < (town && town.laundry ? town.laundry : 0.55) ? 1 + Math.floor(rng() * 2) : 0;
    for (let k = 0; k < count; k++) {
      const along = lo + rng() * (hi - lo);
      if (br && Math.abs(along - br.along) < 6) continue;
      const y = 6.5 + rng() * 3;
      const a = s === 0 ? [x0, along] : [along, z0];
      const b = s === 0 ? [nsl.x1, along] : [along, nsl.z1];
      laundry(plain, rng, a, b, y, out.cloth);
    }
  }

  // ---- interior: courtyards, towers, domes ----
  const ix0 = x0 + f[0] + D, ix1 = x1 - f[1] - D, iz0 = z0 + f[2] + D, iz1 = z1 - f[3] - D;
  if (ix1 - ix0 > 6 && iz1 - iz0 > 6) {
    const cx = (ix0 + ix1) / 2, cz = (iz0 + iz1) / 2;
    const iw = ix1 - ix0, ih = iz1 - iz0;
    if (mode) {
      // the campo / piazza keeps its interior open
    } else if (special < 0.11 && iw > 9 && ih > 9) {
      LM.campanile(plain, rng, cx + (rng() - 0.5) * 4, cz + (rng() - 0.5) * 4);
    } else if (special < 0.18 && iw > 16 && ih > 16) {
      LM.domeChurch(plain, rng, cx, cz, Math.min(iw, ih));
    } else if (special < 0.25 && Math.max(iw, ih) > 22 && Math.min(iw, ih) > 12) {
      LM.brickChurch(plain, rng, cx, cz, iw, ih);
    } else if (special < 0.33 && iw > 8 && ih > 8) {
      towerHouses(out, rng, ix0, ix1, iz0, iz1, quality);
    } else if (special < 0.36 && Math.max(iw, ih) > 24) {
      LM.arsenaleTowers(plain, rng, cx, cz, Math.max(iw, ih));
    } else {
      // a few lower inner buildings leaving courtyards
      const mx = ix0 + (ix1 - ix0) * (0.35 + rng() * 0.3);
      const mz = iz0 + (iz1 - iz0) * (0.35 + rng() * 0.3);
      for (const [a0, a1, b0, b1] of [[ix0, mx, iz0, mz], [mx, ix1, iz0, mz], [ix0, mx, mz, iz1], [mx, ix1, mz, iz1]]) {
        if (rng() < 0.42 && a1 - a0 > 4 && b1 - b0 > 4) {
          const ins = 0.8;
          building(out, rng, [[a0 + ins, b0 + ins], [a1 - ins, b0 + ins], [a1 - ins, b1 - ins], [a0 + ins, b1 - ins]], [0, -1], {
            floors: town ? town.floors(rng, false) : 2 + Math.floor(rng() * 4), style: 3, base: SLAB_TOP,
            color: town ? town.color(rng) : WALL_COLORS[Math.floor(rng() * WALL_COLORS.length)],
            frontDetails: false, quality,
          });
        } else if (rng() < 0.4 || grng() < 0.8) {
          garden(plain, grng, a0, a1, b0, b1);
        }
      }
    }
  }
  if (mode === 'campo') {
    CD.campo(plain, rng, ix0, iz0, ix1, iz1, (b, r, x, z) => tree(b, r, x, z));
    out.walkPaths.push({ type: 'line', a: [ix0 + 2, (iz0 + iz1) / 2], b: [ix1 - 2, (iz0 + iz1) / 2], y: SLAB_TOP });
    for (let k = 0; k < 6; k++) out.pigeonSpots.push({ g: [ix0 + rng() * (ix1 - ix0), iz0 + rng() * (iz1 - iz0)], y: SLAB_TOP });
  }
  if (mode === 'piazza') {
    // the open square: between the arcades, from one end to the cathedral
    const qx0 = x0 + f[0] + 2, qx1 = x1 - f[1] - 2, qz0 = z0 + f[2] + 2, qz1 = z1 - f[3] - 2;
    const sx0 = pAlong === 0 ? qx0 : qx0 + D, sx1 = pAlong === 0 ? qx1 : qx1 - D;
    const sz0 = pAlong === 0 ? qz0 + D : qz0, sz1 = pAlong === 0 ? qz1 - D : qz1;
    // paving: a pale stone grid
    for (let x = sx0 + 4; x < sx1 - 2; x += 5) plain.quad([x - 0.12, SLAB_TOP + 0.01, sz0], [x + 0.12, SLAB_TOP + 0.01, sz0], [x + 0.12, SLAB_TOP + 0.01, sz1], [x - 0.12, SLAB_TOP + 0.01, sz1], STONE, [0, 1, 0]);
    for (let z = sz0 + 4; z < sz1 - 2; z += 5) plain.quad([sx0, SLAB_TOP + 0.012, z - 0.12], [sx1, SLAB_TOP + 0.012, z - 0.12], [sx1, SLAB_TOP + 0.012, z + 0.12], [sx0, SLAB_TOP + 0.012, z + 0.12], STONE, [0, 1, 0]);
    const size = pAlong === 0 ? sz1 - sz0 : sx1 - sx0;
    const Lh = Math.min(size * 0.45, 26);
    const ccx = pAlong === 0 ? sx1 - Lh - 2 : (sx0 + sx1) / 2, ccz = pAlong === 0 ? (sz0 + sz1) / 2 : sz1 - Lh - 2;
    CD.cathedral(plain, glow, rng, ccx, ccz, pAlong, size, (b, r, x, z) => LM.campanile(b, r, x, z, 1.45));
    const fx = pAlong === 0 ? ccx - Lh - 26 : ccx, fz = pAlong === 0 ? ccz : ccz - Lh - 26;
    CD.flagpoles(plain, fx, fz, pAlong === 0 ? 0 : 1, pAlong === 0 ? 1 : 0);
    out.walkPaths.push({ type: 'line', a: [sx0 + 3, (sz0 + sz1) / 2], b: [sx1 - 3, (sz0 + sz1) / 2], y: SLAB_TOP });
    for (let k = 0; k < 14; k++) out.pigeonSpots.push({ g: [sx0 + rng() * (sx1 - sx0) * 0.6, sz0 + rng() * (sz1 - sz0)], y: SLAB_TOP });
    out.landmark = 'cathedral';
  }
  if (town) town.reg.K.buildBlock(out, town.reg, ci, cj, sl, rng, quality, building, f);
  if (isMajorBlock) out.grand = true;
  placePoles(out);
  return out;
}

// Striped mooring poles go in last, once every boat tied up in the block is known: a pole that would stand
// through a moored boat's hull is left out (they used to spear the boats parked along the quay).
const MOORED_SIZE = { gondola: [10.8, 1.44], skiff: [5, 1.5], topo: [8, 2.1], vaporetto: [22, 4.1] }; // L, beam (boats/moored.js)
function laterPole(out, x, z, r, y0, y1, pal, obsR) {
  (out._poles ||= []).push({ x, z, r, y0, y1, pal, obsR });
}
function placePoles(out) {
  for (const p of out._poles || []) {
    let hit = false;
    for (const m of out.moored) {
      const [L, beam] = MOORED_SIZE[m.type] || [11, 3.1];
      const dl = Math.hypot(m.dir[0], m.dir[1]) || 1, ux = m.dir[0] / dl, uz = m.dir[1] / dl, h = Math.max(0, L / 2 - beam / 2);
      const t = Math.max(-h, Math.min(h, (p.x - m.g[0]) * ux + (p.z - m.g[1]) * uz));
      if (Math.hypot(p.x - (m.g[0] + ux * t), p.z - (m.g[1] + uz * t)) < beam / 2 + p.r + 0.25) { hit = true; break; }
    }
    if (hit) continue;
    pole(out.plain, p.x, p.z, p.r, p.y0, p.y1, p.pal);
    out.obstacles.push({ g: [p.x, p.z], r: p.obsR ?? 0.35 });
  }
  delete out._poles;
}

// A loading dock against the quay: a wooden pontoon on posts with a gangway,
// crates stacked on the fondamenta and a cargo topo tied up alongside, with
// workers carrying crates aboard. On grand canals it can instead be a covered
// vaporetto stop with a vaporetto alongside and passengers walking on and off.
const PONTOON = col('#7a5a3a'), PLANK = col('#9b7a52'), CRATE = col('#a07a48'), SHELTER = col('#e8c547');
// The pontoon floats: it, its shelter and the gangway's foot are built into `afloat`, which rides up and down
// with the tide (world.js), sliding on its fixed posts; the gangway's head stays hinged on the quay
function loadingDock(out, rng, P, s, u, PL, dF, vap) {
  const { plain, afloat } = out;
  const W = vap ? 3.2 : 2.4;
  const boxS = (u0, u1, d0, d1, y0, y1, c, opts) => {
    const a = P(s, u0, d0), b = P(s, u1, d1);
    afloat.box(Math.min(a[0], b[0]), y0, Math.min(a[1], b[1]), Math.max(a[0], b[0]), y1, Math.max(a[1], b[1]), c, opts);
  };
  // pontoon + posts
  boxS(u, u + PL, -0.3, -0.3 - W, -0.3, 0.42, PONTOON, { top: PLANK });
  out.piers.push({ a: P(s, u, -0.3 - W / 2), b: P(s, u + PL, -0.3 - W / 2), w: W, kind: vap ? 'stop' : 'cargo' }); // (the map tells the two apart)
  for (let k = 0; k <= Math.round(PL / 4); k++) {
    const uu = u + (PL * k) / Math.round(PL / 4);
    const [x, z] = P(s, uu, -0.45 - W);
    plain.cyl(x, z, -1, 1.7, 0.14, 0.12, 5, WOOD);
    out.obstacles.push({ g: P(s, uu, -0.3 - W / 2), r: W / 2 + 0.2, a: 'pontoon' });
  }
  // gangway down from the quay
  const ug = u + 1.5;
  const g0 = P(s, ug - 0.6, 0.3), g1 = P(s, ug + 0.6, 0.3), g2 = P(s, ug + 0.6, -0.9), g3 = P(s, ug - 0.6, -0.9);
  // (uv.y 1: the head, held on the quay; 0: the foot, riding with the pontoon)
  afloat.quad([g0[0], SLAB_TOP + 0.02, g0[1]], [g1[0], SLAB_TOP + 0.02, g1[1]], [g2[0], 0.45, g2[1]], [g3[0], 0.45, g3[1]], PLANK, [0, 1, 0],
    [[0, 1], [0, 1], [0, 0], [0, 0]]);
  // the boat alongside
  const beam = vap ? 4.1 : 2.1;
  const dBoat = -0.3 - W - 0.25 - beam / 2;
  const uc = u + PL / 2 + (vap ? 0 : 1);
  const bA = P(s, uc - 1, dBoat), bB = P(s, uc + 1, dBoat);
  out.moored.push({ g: P(s, uc, dBoat), dir: [bB[0] - bA[0], bB[1] - bA[1]], type: vap ? 'vaporetto' : 'topo' });
  const deckY = vap ? 0.75 : 0.5;
  if (vap) {
    // covered waiting shelter on the pontoon
    boxS(u + 3, u + PL - 3, -0.6, -0.4 - W * 0.5, 0.42, 2.6, SHELTER, { top: col('#3a4a52') });
    boxS(u + 2.6, u + PL - 2.6, -0.4, -0.2 - W, 2.6, 2.8, col('#3a4a52'));
    for (let k = 0; k < 4; k++) {
      const uu = u + 3 + ((PL - 6) * k) / 3;
      const [x, z] = P(s, uu, -0.15 - W);
      afloat.cyl(x, z, 0.42, 2.6, 0.06, 0.06, 5, col('#3a4a52'));
    }
    for (let k = 0; k < 4; k++) {
      const ub = u + 4 + rng() * (PL - 8);
      const pts = [
        [P(s, ug + rng() * 6 - 3, dF * 0.6), SLAB_TOP],
        [P(s, ug, 0.3), SLAB_TOP],
        [P(s, ug, -1.2), 0.42],
        [P(s, ub, -0.2 - W), 0.42],
        [P(s, ub, dBoat + 1), deckY],
      ].map(([p, y]) => [p[0], y, p[1]]);
      out.loaders.push({ kind: 'pax', pts });
    }
  } else {
    // crate stacks on the quay and on the boat
    const uq = ug + 2.5;
    for (let k = 0; k < 5; k++) {
      const du = (k % 3) * 0.75, h = Math.floor(k / 3) * 0.6;
      boxS(uq + du, uq + du + 0.65, dF * 0.55, dF * 0.55 + 0.65, SLAB_TOP + h, SLAB_TOP + h + 0.6, shade(CRATE, 0.85 + rng() * 0.3));
    }
    const nW = 2 + Math.floor(rng() * 2);
    for (let k = 0; k < nW; k++) {
      const ub = uc - 2 + rng() * 4;
      const pts = [
        [P(s, uq + 0.8, dF * 0.55 - 0.3), SLAB_TOP],
        [P(s, ug, 0.4), SLAB_TOP],
        [P(s, ug, -1.0), 0.42],
        [P(s, ub, -0.3 - W * 0.8), 0.42],
        [P(s, ub, dBoat + 0.3), deckY],
      ].map(([p, y]) => [p[0], y, p[1]]);
      out.loaders.push({ kind: 'cargo', pts });
    }
  }
}

// A parking berth: striped poles at the corners, a painted edge on the quay
// and a blue "P" sign. The spot itself goes to out.parking for gameplay.
const P_BLUE = col('#2f6fb3'), P_WHITE = col('#f4f1ea');
function parkingSpot(out, P, s, u, SL, SW, nrm) {
  const { plain } = out;
  const din = -0.25, dout = -(0.25 + SW);
  for (const [uu, d] of [[u, din], [u + SL, din], [u, dout], [u + SL, dout]]) {
    const [x, z] = P(s, uu, d);
    for (let k = 0; k < 5; k++) plain.cyl(x, z, -0.6 + k * 0.62, -0.6 + (k + 1) * 0.62, 0.14, 0.14, 6, k % 2 ? P_WHITE : P_BLUE, { noTop: k < 4 });
    if (d === dout) out.obstacles.push({ g: [x, z], r: 0.2 });
  }
  // painted kerb along the quay edge
  const a = P(s, u, 0.05), b = P(s, u + SL, 0.05), a2 = P(s, u, 0.35), b2 = P(s, u + SL, 0.35);
  plain.quad([a[0], SLAB_TOP + 0.012, a[1]], [b[0], SLAB_TOP + 0.012, b[1]], [b2[0], SLAB_TOP + 0.012, b2[1]], [a2[0], SLAB_TOP + 0.012, a2[1]], P_BLUE, [0, 1, 0]);
  // sign
  const [sx, sz] = P(s, u + SL / 2, 0.7);
  plain.cyl(sx, sz, SLAB_TOP, SLAB_TOP + 2.4, 0.05, 0.05, 5, col('#8a8f94'));
  const ax = -nrm[1], az = nrm[0]; // along the quay
  const corner = (al, y, off) => [sx + ax * al + nrm[0] * off, y, sz + az * al + nrm[1] * off];
  for (const sg of [1, -1]) {
    const off = 0.06 * sg;
    plain.quad(corner(-0.35, SLAB_TOP + 1.8, off), corner(0.35, SLAB_TOP + 1.8, off), corner(0.35, SLAB_TOP + 2.5, off), corner(-0.35, SLAB_TOP + 2.5, off), P_BLUE, [nrm[0] * sg, 0, nrm[1] * sg]);
    const off2 = 0.075 * sg;
    // the letter P
    plain.quad(corner(-0.16, SLAB_TOP + 1.9, off2), corner(-0.07, SLAB_TOP + 1.9, off2), corner(-0.07, SLAB_TOP + 2.4, off2), corner(-0.16, SLAB_TOP + 2.4, off2), P_WHITE, [nrm[0] * sg, 0, nrm[1] * sg]);
    plain.quad(corner(-0.07, SLAB_TOP + 2.31, off2), corner(0.16, SLAB_TOP + 2.31, off2), corner(0.16, SLAB_TOP + 2.4, off2), corner(-0.07, SLAB_TOP + 2.4, off2), P_WHITE, [nrm[0] * sg, 0, nrm[1] * sg]);
    plain.quad(corner(-0.07, SLAB_TOP + 2.12, off2), corner(0.16, SLAB_TOP + 2.12, off2), corner(0.16, SLAB_TOP + 2.2, off2), corner(-0.07, SLAB_TOP + 2.2, off2), P_WHITE, [nrm[0] * sg, 0, nrm[1] * sg]);
    plain.quad(corner(0.08, SLAB_TOP + 2.12, off2), corner(0.16, SLAB_TOP + 2.12, off2), corner(0.16, SLAB_TOP + 2.4, off2), corner(0.08, SLAB_TOP + 2.4, off2), P_WHITE, [nrm[0] * sg, 0, nrm[1] * sg]);
  }
  out.parking.push({ a: P(s, u, -0.25 - SW / 2), b: P(s, u + SL, -0.25 - SW / 2), len: SL, wid: SW });
}

// Pick a building type for a frontage plot: mostly ordinary houses, with tall
// Gothic palaces and Renaissance palazzi on grand waterfronts, and the odd
// slender tower house on narrow canals.
const GOTHIC_COLORS = shades(['#f1ebe0', '#ead2c4', '#e8dcc8', '#f0d9cf']);
const RENAISSANCE_COLORS = shades(['#e6dccb', '#d9cbb5', '#efe6d6', '#e2d2bf']);
// a town's houses (regions/): its palette and heights, no palaces or towers
function townFrontage(rng, side, town) {
  const r = rng();
  if (side.canal && r < 0.02) return { church: true };
  return { floors: town.floors(rng, side.major || side.openBeyond), style: rng() < 0.6 ? 1 : 3, color: town.color(rng) };
}

function frontageType(rng, side, w) {
  const grand = side.major || side.openBeyond;
  const r = rng();
  if (side.canal && w >= 10.5 && rng() < 0.035) return { church: true };
  if (grand && w >= 8.5 && r < 0.13) {
    return { floors: 6 + Math.floor(rng() * 3), style: 2, roof: 'crenel', color: GOTHIC_COLORS[Math.floor(rng() * 4)], pilasters: true, arcade: rng() < 0.45, loggia: rng() < 0.75 };
  }
  if (grand && w >= 8.5 && r < 0.27) {
    return { floors: 6 + Math.floor(rng() * 4), style: 1, roof: 'balustrade', color: RENAISSANCE_COLORS[Math.floor(rng() * 4)], rusticated: true, deepCornice: true, arcade: rng() < 0.55, loggia: rng() < 0.6 };
  }
  if (w <= 9.5 && r < (grand ? 0.31 : 0.08)) {
    return { floors: 8 + Math.floor(rng() * 4), style: 3, roof: 'pyramid', color: WALL_COLORS[Math.floor(rng() * WALL_COLORS.length)] };
  }
  return {
    floors: (side.major ? 5 : 3) + Math.floor(rng() * 4),
    style: side.major && rng() < 0.45 ? 2 : rng() < 0.7 ? 1 : 3,
    color: WALL_COLORS[Math.floor(rng() * WALL_COLORS.length)],
  };
}

// A cluster of 2-3 slender medieval tower houses in a block interior.
function towerHouses(out, rng, x0, x1, z0, z1, quality) {
  const n = 2 + Math.floor(rng() * 2);
  for (let k = 0; k < n; k++) {
    const sz = 5.5 + rng() * 1.5;
    const x = x0 + sz / 2 + rng() * Math.max(0, x1 - x0 - sz), z = z0 + sz / 2 + rng() * Math.max(0, z1 - z0 - sz);
    const h = sz / 2;
    building(out, rng, [[x - h, z - h], [x + h, z - h], [x + h, z + h], [x - h, z + h]], [0, -1], {
      floors: 8 + Math.floor(rng() * 4), style: rng() < 0.5 ? 3 : 1, base: SLAB_TOP,
      color: WALL_COLORS[Math.floor(rng() * WALL_COLORS.length)],
      roof: rng() < 0.6 ? 'pyramid' : 'crenel', frontDetails: false, quality,
    });
  }
}

/** a house you've painted: its shutters and doors in their own colours, as slatted boards laid over the ones drawn in the
 *  facade's texture (the numbers are that texture's, 256 to a bay and 256 to a floor: textures.js) */
export function joinery(b, A, B, n, o, bays, [, shutters, door]) {
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / len, uz = (B[1] - A[1]) / len, bay = len / bays;
  const board = (k, u0, u1, y0, y1, off, c) => {
    const at = (u, y) => [A[0] + ux * bay * (k + u / 256) + n[0] * off, y, A[1] + uz * bay * (k + u / 256) + n[1] * off];
    b.quad(at(u0, y0), at(u1, y0), at(u1, y1), at(u0, y1), c, [n[0], 0, n[1]]);
  };
  if (shutters) {
    const c = col(shutters), slat = shade(c, 0.72), [pairs, t, u] = o.style === 1 ? [[[48, 87], [169, 208]], 78, 201] : [[[91, 128], [167, 204]], 69, 191];
    for (let fl = 1; fl < o.floors; fl++) {
      const y1 = SLAB_TOP + GROUND_H + fl * FLOOR_H, Y = (v) => y1 - (v / 256) * FLOOR_H;
      for (let k = 0; k < bays; k++) for (const [a, d] of pairs) {
        board(k, a, d, Y(u), Y(t), 0.13, c);
        for (let q = 0; q < 6; q++) { const v = t + ((u - t) * (q + 0.6)) / 6; board(k, a + 4, d - 4, Y(v + 5), Y(v), 0.15, slat); }
      }
    }
  }
  if (door) {
    // (on a quay the ground floor's texture is cut off a little at the foot)
    const c = col(door), y1 = SLAB_TOP + GROUND_H, h = (y1 - o.base) / (o.base > 0 ? 210 : 256), foot = Math.max(o.base, y1 - 246 * h);
    for (let k = 0; k < bays; k++) {
      board(k, 100, 156, foot, y1 - 153 * h, 0.05, c);
      for (const [a, d] of [[106, 125], [131, 150]]) board(k, a, d, foot + 0.15, y1 - 162 * h, 0.07, shade(c, 0.76));
    }
  }
}

// ---------------------------------------------------------------------------
// Building: corners c0..c3 in grid space (c0->c1 is the front facade, front
// normal nf). Floors are textured quads; roof, cornice, chimneys in plain.
function building(out, _rng, c, nf, o) {
  // Its own random streams, seeded from where it stands, so a building comes
  // out the same at every level of detail (and draws nothing from the cell's
  // stream): `rng` for its shape and colours, `drng` only for the details a
  // plainer build leaves out. Otherwise a cell rebuilt in more detail as you
  // come closer would re-roll its houses in front of you.
  const k0 = Math.round(c[0][0] * 8), k1 = Math.round(c[0][1] * 8), k2 = Math.round(c[2][0] * 8), k3 = Math.round(c[2][1] * 8);
  const rng = rngFrom(k0, k1, k2, k3), drng = rngFrom(k0 + 1, k1, k2, k3 ^ 0x5bd1), irng = rngFrom(k0 + 3, k1, k2, k3 ^ 0x1e1e);
  const { facade, plain } = out;
  const coat = out.paint?.[`${k0},${k1}`], tint = coat?.[0] ? col(coat[0]) : o.color;
  const base = o.base;
  const top = SLAB_TOP + GROUND_H + (o.floors - 1) * FLOOR_H;
  const skin = facade.pos.length / 3; // (its walls' first vertex: what the painter recolours, attractions/housePaint.js)
  const edges = [[c[0], c[1]], [c[1], c[2]], [c[2], c[3]], [c[3], c[0]]];
  const cx = (c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4;
  const cz = (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4;

  let front = null;
  for (let e = 0; e < 4; e++) {
    const [A, B] = edges[e];
    const mx = (A[0] + B[0]) / 2 - cx, mz = (A[1] + B[1]) / 2 - cz;
    const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const bays = Math.max(1, Math.round(len / 3.2));
    const segs = Math.max(1, Math.ceil(len / 7));
    const isFront = e === 0;
    for (let fl = 0; fl < o.floors; fl++) {
      const ya = fl === 0 ? base : SLAB_TOP + GROUND_H + (fl - 1) * FLOOR_H;
      const yb = SLAB_TOP + GROUND_H + fl * FLOOR_H;
      const row = fl === 0 ? (isFront ? 0 : 3) : o.style === 2 && !isFront ? 1 : o.style;
      let [v0, v1] = rowV(row);
      if (fl === 0 && row === 0 && base > 0) v0 += (v1 - v0) * 0.18;
      const ca = fl === 0 ? shade(tint, 0.78) : tint;
      for (let sg = 0; sg < segs; sg++) {
        const t0 = sg / segs, t1 = (sg + 1) / segs;
        const ax = A[0] + (B[0] - A[0]) * t0, az = A[1] + (B[1] - A[1]) * t0;
        const bx = A[0] + (B[0] - A[0]) * t1, bz = A[1] + (B[1] - A[1]) * t1;
        facade.quad(
          [ax, ya, az], [bx, ya, bz], [bx, yb, bz], [ax, yb, az],
          [ca, ca, tint, tint], [mx, 0, mz],
          [[bays * t0, v0], [bays * t1, v0], [bays * t1, v1], [bays * t0, v1]],
        );
      }
    }
    if (isFront && o.paintable) {
      out.fronts.push((front = { id: `${k0},${k1}`, a: A, b: B, n: nf, top, base, mid: SLAB_TOP + GROUND_H, bays, style: o.style, floors: o.floors, color: o.color, skin }));
      if (coat) joinery(plain, A, B, nf, o, bays, coat);
    }
    // ivy up a wall here and there (its own rng: the same walls at every level of detail)
    if (irng() < 0.14 && len > 3) {
      const nl = Math.hypot(mx, mz) || 1;
      ivy(plain, irng, A, B, mx / nl, mz / nl, base, top);
    }
    // High quality: real relief on the front facade
    if (isFront && o.frontDetails && o.quality >= 2) {
      const lines = [base];
      for (let fl = 0; fl < o.floors; fl++) lines.push(SLAB_TOP + GROUND_H + fl * FLOOR_H);
      facadeRelief(plain, A, B, nf, {
        floorLines: lines, base, top, style: o.style, bays,
        stone: mix(tint, CORNICE, 0.65),
        rusticated: !!o.rusticated, pilasters: o.pilasters ?? drng() < 0.35,
        deepCornice: o.roof !== 'crenel' && (o.deepCornice ?? drng() < 0.5),
      });
    }
    if (isFront && o.frontDetails && o.quality > 0) {
      if (o.arcade) CD.arcade(plain, A, B, nf, base, SLAB_TOP + GROUND_H, mix(tint, CORNICE, 0.7));
      if (o.loggia && o.floors >= 3) CD.loggia(plain, A, B, nf, SLAB_TOP + GROUND_H, FLOOR_H * 0.92, mix(tint, CORNICE, 0.7));
    }
    // cornice band
    const ox = (mx / (Math.hypot(mx, mz) || 1)) * 0.18, oz = (mz / (Math.hypot(mx, mz) || 1)) * 0.18;
    plain.quad([A[0] + ox, top - 0.35, A[1] + oz], [B[0] + ox, top - 0.35, B[1] + oz], [B[0] + ox, top, B[1] + oz], [A[0] + ox, top, A[1] + oz], CORNICE, [mx, 0, mz]);

    // flower boxes and balconies on the front
    if (isFront && o.frontDetails && o.quality > 0) {
      const ux = (B[0] - A[0]) / len, uz = (B[1] - A[1]) / len;
      const nx = nf[0], nz = nf[1];
      for (let fl = 1; fl < o.floors; fl++) {
        const yb = SLAB_TOP + GROUND_H + (fl - 1) * FLOOR_H;
        for (let k = 0; k < bays; k++) {
          const r = drng();
          const along = ((k + 0.5) / bays) * len;
          const px = A[0] + ux * along + nx * 0.22, pz = A[1] + uz * along + nz * 0.22;
          if (r < 0.24) {
            plain.obox(px, pz, ux, uz, 0.6, 0.2, yb + 0.25, yb + 0.55, col('#b0553a'));
            const fc = col(drng() < 0.5 ? '#d8344f' : drng() < 0.5 ? '#f08fb0' : '#e9e27a');
            plain.obox(px + nx * 0.02, pz + nz * 0.02, ux, uz, 0.55, 0.22, yb + 0.55, yb + 0.85, mix(fc, col('#4e7d3a'), 0.35));
          } else if (r < 0.27 && o.style !== 2) {
            // small iron balcony
            const bx = px + nx * 0.35, bz = pz + nz * 0.35;
            plain.obox(bx, bz, ux, uz, 0.9, 0.55, yb + 0.05, yb + 0.15, CORNICE);
            plain.obox(bx + nx * 0.5, bz + nz * 0.5, ux, uz, 0.9, 0.03, yb + 0.15, yb + 1.0, IRON);
          }
        }
      }
    }
  }

  if (front) front.skinEnd = facade.pos.length / 3;

  // special roofs
  if (o.roof === 'crenel') {
    flatRoof(plain, c, top, shade(tint, 0.55));
    merlons(plain, c, top, o.trim || CORNICE);
    return;
  }
  if (o.roof === 'balustrade') {
    flatRoof(plain, c, top, shade(tint, 0.55));
    balustradeRoof(plain, c, top, o.trim || CORNICE, true);
    return;
  }
  if (o.roof === 'pyramid') {
    pyramidRoof(plain, c, top, 2.5 + rng() * 2.5, ROOF_COLORS[Math.floor(rng() * ROOF_COLORS.length)]);
    return;
  }
  // hip roof
  const rc = ROOF_COLORS[Math.floor(rng() * ROOF_COLORS.length)];
  const o2 = 0.35;
  const ex = c.map(([x, z]) => {
    const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1;
    return [x + (dx / l) * o2 * 1.41, z + (dz / l) * o2 * 1.41];
  });
  const lenA = Math.hypot(ex[1][0] - ex[0][0], ex[1][1] - ex[0][1]);
  const lenB = Math.hypot(ex[2][0] - ex[1][0], ex[2][1] - ex[1][1]);
  const rh = 1.1 + rng() * 0.9;
  const ry = top + rh;
  let R1, R2;
  const lerp2 = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  if (lenA >= lenB) {
    const mA = lerp2(ex[0], ex[3], 0.5), mB = lerp2(ex[1], ex[2], 0.5);
    const t = Math.min(0.49, (lenB / 2) / lenA);
    R1 = lerp2(mA, mB, t); R2 = lerp2(mA, mB, 1 - t);
    roofFaces(plain, ex, [0, 1], R1, R2, top, ry, rc, cx, cz);
  } else {
    const mA = lerp2(ex[0], ex[1], 0.5), mB = lerp2(ex[3], ex[2], 0.5);
    const t = Math.min(0.49, (lenA / 2) / lenB);
    R1 = lerp2(mA, mB, t); R2 = lerp2(mA, mB, 1 - t);
    roofFaces(plain, [ex[1], ex[2], ex[3], ex[0]], [0, 1], R1, R2, top, ry, rc, cx, cz);
  }

  // Venetian funnel chimneys
  if (o.quality > 0) {
    const nCh = drng() < 0.75 ? 1 + Math.floor(drng() * 2) : 0;
    for (let k = 0; k < nCh; k++) {
      const t1 = 0.2 + drng() * 0.6, t2 = 0.2 + drng() * 0.6;
      const p = lerp2(lerp2(c[0], c[1], t1), lerp2(c[3], c[2], t1), t2);
      const cc = drng() < 0.5 ? shade(tint, 0.9) : col('#b8644a');
      plain.box(p[0] - 0.25, top, p[1] - 0.25, p[0] + 0.25, ry + 1.4, p[1] + 0.25, cc);
      plain.cyl(p[0], p[1], ry + 1.4, ry + 2.3, 0.25, 0.62, 6, cc);
      plain.cyl(p[0], p[1], ry + 2.3, ry + 2.55, 0.62, 0.55, 6, shade(cc, 0.8));
    }
    // altana (rooftop wooden terrace)
    if (drng() < 0.26) {
      const p = lerp2(lerp2(c[0], c[1], 0.5), lerp2(c[3], c[2], 0.5), 0.5);
      const py = ry + 0.4;
      plain.box(p[0] - 1.6, py, p[1] - 1.6, p[0] + 1.6, py + 0.18, p[1] + 1.6, WOOD);
      for (const [a, b] of [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]]) {
        plain.box(p[0] + a - 0.07, top, p[1] + b - 0.07, p[0] + a + 0.07, py + 1.1, p[1] + b + 0.07, WOOD_DARK);
      }
      plain.box(p[0] - 1.6, py + 1.0, p[1] - 1.6, p[0] + 1.6, py + 1.1, p[1] - 1.5, WOOD_DARK);
      plain.box(p[0] - 1.6, py + 1.0, p[1] + 1.5, p[0] + 1.6, py + 1.1, p[1] + 1.6, WOOD_DARK);
      // potted plants, and sometimes washing drying on a line
      for (const [a, b2] of [[-1.1, -1.1], [1.1, 1.1]]) {
        plain.box(p[0] + a - 0.25, py + 0.18, p[1] + b2 - 0.25, p[0] + a + 0.25, py + 0.55, p[1] + b2 + 0.25, col('#a0583a'));
        plain.cyl(p[0] + a, p[1] + b2, py + 0.55, py + 1.25, 0.4, 0.15, 6, col(drng() < 0.5 ? '#5d8a3e' : '#7a9a4a'));
      }
      if (drng() < 0.5) for (let k = 0; k < 3; k++) {
        const x = p[0] - 1.2 + k * 0.9;
        (out.cloth || plain).quad([x, py + 1.05, p[1] - 1.55], [x + 0.6, py + 1.05, p[1] - 1.55], [x + 0.6, py + 0.5, p[1] - 1.55], [x, py + 0.5, p[1] - 1.55], CLOTH[Math.floor(drng() * CLOTH.length)], [0, 0, -1], [[k, 0], [k, 0], [k, 0.55], [k, 0.55]]);
      }
    }
    // a roof garden: a planted terrace on posts, with a little tree, shrubs and a vine over a pergola
    if (irng() < 0.3 && Math.min(lenA, lenB) > 6) {
      const p = lerp2(lerp2(c[0], c[1], 0.28), lerp2(c[3], c[2], 0.28), 0.5);
      const py = ry + 0.3, hs = Math.min(Math.min(lenA, lenB) * 0.3, 1.6 + irng() * 0.8);
      plain.box(p[0] - hs, py, p[1] - hs, p[0] + hs, py + 0.25, p[1] + hs, PLANTER);
      plain.box(p[0] - hs + 0.1, py + 0.25, p[1] - hs + 0.1, p[0] + hs - 0.1, py + 0.3, p[1] + hs - 0.1, LAWN);
      for (const [a, b2] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) plain.box(p[0] + a * (hs - 0.1) - 0.07, top, p[1] + b2 * (hs - 0.1) - 0.07, p[0] + a * (hs - 0.1) + 0.07, py + 2.1, p[1] + b2 * (hs - 0.1) + 0.07, WOOD_DARK);
      const vine = LEAVES[Math.floor(irng() * LEAVES.length)];
      plain.box(p[0] - hs, py + 2.0, p[1] - hs, p[0] + hs, py + 2.25, p[1] + hs, shade(vine, 0.9)); // the vine over the pergola
      if (irng() < 0.75) tree(plain, irng, p[0] + (irng() - 0.5), p[1] + (irng() - 0.5), py + 0.3, 0.55);
      for (let k = 0; k < 4; k++) {
        const sx = p[0] + (irng() - 0.5) * hs * 1.5, sz = p[1] + (irng() - 0.5) * hs * 1.5, r = 0.35 + irng() * 0.3;
        const cc = irng() < 0.35 ? mix(BLOOMS[Math.floor(irng() * BLOOMS.length)], vine, 0.3) : shade(vine, 0.8 + irng() * 0.4);
        plain.cyl(sx, sz, py + 0.3, py + 0.3 + r * 1.4, r, r * 0.35, 6, cc);
      }
    }
  }
}

function roofFaces(plain, ex, _ab, R1, R2, y0, y1, rc, cx, cz) {
  // ex: 4 eave corners, ridge R1 near edge ex0-ex3, R2 near ex1-ex2
  const P = (p, y) => [p[0], y, p[1]];
  const out = (a, b) => [(a[0] + b[0]) / 2 - cx, 0.8, (a[1] + b[1]) / 2 - cz];
  const dark = shade(rc, 0.85);
  plain.quad(P(ex[0], y0), P(ex[1], y0), P(R2, y1), P(R1, y1), rc, out(ex[0], ex[1]));
  plain.quad(P(ex[2], y0), P(ex[3], y0), P(R1, y1), P(R2, y1), dark, out(ex[2], ex[3]));
  plain.tri(P(ex[1], y0), P(ex[2], y0), P(R2, y1), shade(rc, 0.93), out(ex[1], ex[2]));
  plain.tri(P(ex[3], y0), P(ex[0], y0), P(R1, y1), shade(rc, 0.93), out(ex[3], ex[0]));
  // soffit so you can't see into the building from below the eaves
  plain.quad(P(ex[0], y0), P(ex[1], y0), P(ex[2], y0), P(ex[3], y0), shade(rc, 0.5), [0, -1, 0]);
}

// Where a canal comes out of the city onto open water, a post each side of its
// mouth: red on one hand, green on the other, lit after dark. Each node of the
// grid is looked at once, by the cell whose corner it is; no rng used.
const RED_POST = [col('#b8322a'), col('#f2ede4')], GREEN_POST = [col('#2f7d46'), col('#f2ede4')];
function canalMouth(out, ci, cj) {
  const i = ci, j = cj;
  // edges at node (i, j): [axis, ei, ej, outward direction (grid), across direction]
  const edges = [[0, i, j, [0, -1], [1, 0]], [0, i, j - 1, [0, 1], [1, 0]], [1, i, j, [-1, 0], [0, 1]], [1, i - 1, j, [1, 0], [0, 1]]];
  for (const [axis, ei, ej, o, a] of edges) {
    if (!edgeOn(axis, ei, ej)) continue;
    const [ca, cb] = edgeAdjCells(axis, ei, ej);
    if (cellOpen(ca[0], ca[1]) || cellOpen(cb[0], cb[1])) continue; // a city canal: land both sides
    const nx = i * S, nz = j * S;
    // it must open onto water: the cell beyond the node, the way out
    const fx = nx + o[0] * 14, fz = nz + o[1] * 14;
    if (!cellOpen(Math.floor(fx / S), Math.floor(fz / S))) continue;
    const hw = edgeHW(axis, ei, ej);
    for (const sgn of [-1, 1]) {
      const x = nx + o[0] * 7 + a[0] * sgn * (hw + 1.6), z = nz + o[1] * 7 + a[1] * sgn * (hw + 1.6);
      if (sdfGrid(x, z) < 1) continue;
      const red = sgn < 0;
      // a striped post where it's shallow enough to drive one in; over deeper water a red or green buoy (below/buoys.js)
      let top = 3.75;
      if (postFits(x, z)) {
        pole(out.plain, x, z, 0.2, -1, 3.4, red ? RED_POST : GREEN_POST);
        out.obstacles.push({ g: [x, z], r: 0.4, a: 'pile' });
      } else top = buoy(out, x, z, { tint: red ? BUOY.red : BUOY.green });
      out.glow.box(x - 0.15, top, z - 0.15, x + 0.15, top + 0.3, z + 0.15, col(red ? '#ff6a5a' : '#6aff8a'));
      out.navLights.push({ g: [x, z], y: top + 0.45, kind: red ? 'red' : 'green' });
    }
  }
}

function pole(b, x, z, r, y0, y1, pal) {
  const band = 0.55;
  let k = 0;
  for (let y = y0; y < y1; y += band, k++) {
    b.box(x - r, y, z - r, x + r, Math.min(y1, y + band), z + r, pal[k % 2], { noTop: y + band < y1 });
  }
  b.cyl(x, z, y1, y1 + 0.3, r * 1.1, 0.02, 4, pal[1]);
}

function lamp(plain, glow, p, n, y) {
  const [x, z] = p;
  const bx = x + n[0] * 0.5, bz = z + n[1] * 0.5;
  // bracket
  plain.obox((x + bx) / 2, (z + bz) / 2, n[0], n[1], 0.28, 0.04, y + 0.55, y + 0.62, IRON);
  // lantern
  glow.box(bx - 0.14, y, bz - 0.14, bx + 0.14, y + 0.45, bz + 0.14, GLOW, { noTop: true });
  plain.cyl(bx, bz, y + 0.45, y + 0.62, 0.24, 0.04, 4, IRON);
}

function laundry(plain, rng, a, b, y, cloth = plain) {
  const n = 10;
  const sag = 0.6;
  const pt = (t) => [a[0] + (b[0] - a[0]) * t, y - sag * 4 * t * (1 - t), a[1] + (b[1] - a[1]) * t];
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  const ux = dx / len, uz = dz / len;
  for (let k = 0; k < n; k++) {
    const p = pt(k / n), q = pt((k + 1) / n);
    plain.quad([p[0], p[1], p[2]], [q[0], q[1], q[2]], [q[0], q[1] - 0.04, q[2]], [p[0], p[1] - 0.04, p[2]], col('#3a3a3a'), [-uz, 0, ux]);
  }
  let t = 0.08 + rng() * 0.1;
  while (t < 0.9) {
    const w = (0.45 + rng() * 0.6) / len;
    const p = pt(t), q = pt(Math.min(0.95, t + w));
    const h = 0.5 + rng() * 0.7;
    const c = CLOTH[Math.floor(rng() * CLOTH.length)];
    // uv: x a phase for this piece, y how far below the line (the hem swings most)
    const ph = rng() * 6.28;
    cloth.quad([p[0], p[1], p[2]], [q[0], q[1], q[2]], [q[0], q[1] - h, q[2]], [p[0], p[1] - h, p[2]], c, [-uz, 0, ux], [[ph, 0], [ph, 0], [ph, h], [ph, h]]);
    t += w + 0.04 + rng() * 0.12;
  }
}

const LEAVES = ['#5d7f3e', '#6e8f45', '#4f7438', '#7d9a4c', '#5f8a4a', '#6b7f3a'].map(col);
const PLANTER = col('#cfc6b4'), LAWN = col('#6f9a4a'), HEDGE = col('#4a6e36');
const BLOOMS = ['#d8344f', '#f08fb0', '#e9e27a', '#f2f0e8', '#b07ad8'].map(col);

// a city tree: a broad leafy one, a round plane tree or a slim cypress (the kind from where it stands, so the
// rng draws the same count whichever it is)
function tree(plain, rng, x, z, y0 = SLAB_TOP, k = 1) {
  const h = (4 + rng() * 3) * k;
  const g = LEAVES[Math.floor(rng() * LEAVES.length)];
  const kind = hash(Math.round(x * 4), Math.round(z * 4), 7123);
  if (kind < 0.18) {
    // cypress
    plain.cyl(x, z, y0, y0 + h * 0.2, 0.15 * k, 0.12 * k, 5, WOOD_DARK);
    plain.cyl(x, z, y0 + h * 0.12, y0 + h * 0.9, 0.75 * k, 0.9 * k, 7, shade(g, 0.8));
    plain.cyl(x, z, y0 + h * 0.9, y0 + h * 1.45, 0.9 * k, 0.05, 7, shade(g, 0.85));
    return;
  }
  plain.cyl(x, z, y0, y0 + h * 0.5, 0.2 * k, 0.15 * k, 5, WOOD_DARK);
  if (kind < 0.5) {
    // a round crown
    plain.cyl(x, z, y0 + h * 0.4, y0 + h * 0.62, 1.1 * k, 2.1 * k, 8, shade(g, 0.92));
    plain.cyl(x, z, y0 + h * 0.62, y0 + h * 0.95, 2.1 * k, 1.8 * k, 8, g);
    plain.cyl(x, z, y0 + h * 0.95, y0 + h * 1.15, 1.8 * k, 0.5 * k, 8, shade(g, 1.12));
    return;
  }
  plain.cyl(x, z, y0 + h * 0.35, y0 + h * 0.8, 1.6 * k, 2.0 * k, 7, g);
  plain.cyl(x, z, y0 + h * 0.8, y0 + h * 1.15, 2.0 * k, 0.6 * k, 7, shade(g, 1.1));
}

// a courtyard garden: lawn, a tree or three, shrubs, and sometimes a clipped hedge round it
function garden(plain, rng, a0, a1, b0, b1) {
  const ins = 0.9, x0 = a0 + ins, x1 = a1 - ins, z0 = b0 + ins, z1 = b1 - ins, y = SLAB_TOP + 0.03;
  if (x1 - x0 < 2 || z1 - z0 < 2) return;
  plain.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], shade(LAWN, 0.9 + rng() * 0.2), [0, 1, 0]);
  if (rng() < 0.45) {
    const t = 0.35, hh = 0.9;
    plain.box(x0, y, z0, x1, y + hh, z0 + t, HEDGE);
    plain.box(x0, y, z1 - t, x1, y + hh, z1, HEDGE);
    plain.box(x0, y, z0, x0 + t, y + hh, z1, HEDGE);
    plain.box(x1 - t, y, z0, x1, y + hh, z1, HEDGE);
  }
  const n = 1 + Math.floor(rng() * Math.min(3, ((x1 - x0) * (z1 - z0)) / 30));
  for (let k = 0; k < n; k++) tree(plain, rng, x0 + 1.5 + rng() * Math.max(0, x1 - x0 - 3), z0 + 1.5 + rng() * Math.max(0, z1 - z0 - 3));
  for (let k = 0; k < 4; k++) {
    const sx = x0 + 0.8 + rng() * Math.max(0, x1 - x0 - 1.6), sz = z0 + 0.8 + rng() * Math.max(0, z1 - z0 - 1.6), r = 0.4 + rng() * 0.4;
    const c = rng() < 0.3 ? mix(BLOOMS[Math.floor(rng() * BLOOMS.length)], HEDGE, 0.3) : shade(HEDGE, 1 + rng() * 0.3);
    plain.cyl(sx, sz, y, y + r * 1.3, r, r * 0.4, 6, c);
  }
}

// ivy up part of a wall: a ragged fan of narrow green strips, highest where it took root, with leafy
// clumps standing proud of it, a hand's breadth off the plaster
function ivy(plain, rng, A, B, nx, nz, y0, top) {
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const w = Math.min(len * 0.7, 1.8 + rng() * 3.5), t0 = rng() * (len - w), strips = Math.max(4, Math.round(w / 0.4));
  const ux = (B[0] - A[0]) / len, uz = (B[1] - A[1]) / len;
  const hMax = y0 + Math.min(top - y0, 3.5 + rng() * 5), g = LEAVES[Math.floor(rng() * LEAVES.length)];
  const root = rng(); // where along the patch it climbs highest
  const px = (u, o) => A[0] + ux * u + nx * o, pz = (u, o) => A[1] + uz * u + nz * o;
  for (let k = 0; k < strips; k++) {
    const a = t0 + (k / strips) * w, b = t0 + ((k + 1) / strips) * w;
    const near = 1 - Math.abs((k + 0.5) / strips - root) * 1.6;
    const h = y0 + (hMax - y0) * Math.max(0.12, near) * (0.55 + rng() * 0.45);
    const off = 0.06 + rng() * 0.03;
    plain.quad([px(a, off), y0, pz(a, off)], [px(b, off), y0, pz(b, off)], [px(b, off), h, pz(b, off)], [px(a, off), h, pz(a, off)], shade(g, 0.7 + rng() * 0.35), [nx, 0, nz]);
    // a clump or two of leaves on the strip
    for (let c = 0; c < 4; c++) {
      if (rng() < 0.3) continue;
      const cy = y0 + (h - y0) * (0.2 + rng() * 0.85), cu = a + (b - a) * rng(), r = 0.3 + rng() * 0.35;
      plain.obox(px(cu, 0.1 + rng() * 0.12), pz(cu, 0.1 + rng() * 0.12), ux, uz, r, 0.08, cy - r * 0.8, cy + r * 0.7, shade(g, 0.75 + rng() * 0.5));
    }
  }
}

function buildBridge(b, br) {
  const N = br.major ? 22 : 16;
  const half = br.bw / 2;
  const h = hash(br.i, br.j, br.axis + 3006);
  // grand canals get white stone; smaller canals brick, iron railings or timber
  const kind = br.major ? 'stone' : h < 0.6 ? 'brick' : h < 0.86 ? 'iron' : 'wood';
  const brick = col(kind === 'stone' ? '#e6e0d2' : kind === 'wood' ? '#6b4a30' : kind === 'iron' ? '#c9b8a0' : '#b06048');
  const under = shade(brick, 0.6);
  const top = col(kind === 'wood' ? '#8b6a44' : '#d8d0c0');
  const cap = col(kind === 'wood' ? '#5a3e28' : '#efe9dc');
  const P = (a, y, w) => {
    const g = bridgePoint(br, a, w);
    return [g[0], y, g[1]];
  };
  const wx = br.axis === 0 ? 0 : 1, wz = br.axis === 0 ? 1 : 0;
  for (let k = 0; k < N; k++) {
    const a0 = -br.hs + (2 * br.hs * k) / N, a1 = -br.hs + (2 * br.hs * (k + 1)) / N;
    const p0 = bridgeProfile(br, a0), p1 = bridgeProfile(br, a1);
    // deck: alternating treads read as steps (planks on timber bridges)
    b.quad(P(a0, p0.top, -half), P(a1, p1.top, -half), P(a1, p1.top, half), P(a0, p0.top, half), k % 2 ? shade(top, 0.86) : top, [0, 1, 0]);
    // sides, with faint brick courses
    const face = shade(brick, 0.95 + 0.07 * (k % 2));
    for (const sgn of [-1, 1]) {
      const n = [wx * sgn, 0, wz * sgn];
      b.quad(P(a0, p0.bot, sgn * half), P(a1, p1.bot, sgn * half), P(a1, p1.top, sgn * half), P(a0, p0.top, sgn * half), [under, under, face, face], n);
      // white Istrian stone trim round the arch
      if ((Math.abs(a0) < br.hw || Math.abs(a1) < br.hw) && kind !== 'wood') {
        const o = sgn * (half + 0.03);
        b.quad(P(a0, p0.bot, o), P(a1, p1.bot, o), P(a1, Math.min(p1.top, p1.bot + 0.32), o), P(a0, Math.min(p0.top, p0.bot + 0.32), o), col('#efe9dc'), n);
      }
      const pw = 0.22, ph = br.major ? 1.1 : 0.9;
      const inner = sgn * (half - pw);
      if (kind === 'iron' || kind === 'wood') {
        // railings: a top rail and uprights
        const rc = kind === 'iron' ? col('#2b2b2b') : cap;
        const rw = sgn * (half - 0.06);
        b.rod(P(a0, p0.top + 0.95, rw), P(a1, p1.top + 0.95, rw), kind === 'iron' ? 0.035 : 0.06, rc);
        b.rod(P(a0, p0.top, rw), P(a0, p0.top + 0.95, rw), kind === 'iron' ? 0.025 : 0.05, rc);
        if (kind === 'iron') b.rod(P(a0, p0.top + 0.12, rw), P(a1, p1.top + 0.12, rw), 0.025, rc);
        continue;
      }
      // parapet
      b.quad(P(a0, p0.top, sgn * half), P(a1, p1.top, sgn * half), P(a1, p1.top + ph, sgn * half), P(a0, p0.top + ph, sgn * half), face, n);
      b.quad(P(a0, p0.top, inner), P(a1, p1.top, inner), P(a1, p1.top + ph, inner), P(a0, p0.top + ph, inner), face, [-n[0], 0, -n[2]]);
      b.quad(P(a0, p0.top + ph, inner), P(a1, p1.top + ph, inner), P(a1, p1.top + ph, sgn * half), P(a0, p0.top + ph, sgn * half), cap, [0, 1, 0]);
    }
    // underside
    if (Math.abs(a0) < br.hw || Math.abs(a1) < br.hw)
      b.quad(P(a0, p0.bot, -half), P(a1, p1.bot, -half), P(a1, p1.bot, half), P(a0, p0.bot, half), under, [0, -1, 0]);
  }
  if (coveredBridgeOn(br)) CD.coveredBridge(b, br, bridgeProfile, bridgePoint);
}

function bridgeWalk(br) {
  return { type: 'bridge', bridge: br };
}

function buildOpenWater(out, ci, cj, rng) {
  const { plain } = out;
  // lighthouses: rare, and only well out in a basin (see layout.lighthouseCell)
  if (lighthouseCell(ci, cj)) {
    const x = (ci + 0.3 + rng() * 0.4) * S, z = (cj + 0.3 + rng() * 0.4) * S;
    const { lamp, r } = LM.lighthouse(plain, out.glow, rng, x, z);
    out.obstacles.push({ g: [x, z], r, a: 'stone' });
    out.lights.push({ g: [x, z], y: lamp });
  }
  // bricole: lines of posts marking the channels across the lagoon (channels.js)
  if (!inRegionLagoon((ci + 0.5) * S, (cj + 0.5) * S)) buildChannelMarkers(out, ci, cj);
}

