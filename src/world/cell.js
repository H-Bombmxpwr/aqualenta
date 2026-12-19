// Builds all geometry for one grid cell: quay, buildings, roofs, chimneys,
// bridges (on the cell's left/bottom edges), laundry, lanterns, poles, towers.
// Also returns gameplay data: walk paths for pedestrians, pigeon spots,
// moored boats and static obstacles for collisions.
import { hash, rngFrom } from '../core/rng.js';
import {
  S, SLAB_TOP, slab, cellOpen, edgeOn, edgeHW, edgeMajor, edgeAdjCells, toWorld,
} from './layout.js';
import { MeshBuilder, col, shade, mix } from './meshbuilder.js';
import { rowV } from './textures.js';

const WALL_COLORS = [
  '#d9a55b', '#c8603f', '#e08f6a', '#e3a6a0', '#efdcb5', '#b5523b',
  '#e9c97a', '#ece3d3', '#d98c5f', '#c97b63', '#f0c9a0', '#bf6a4a',
  '#dcb48a', '#e6b8a2', '#a8442f', '#f2e2c4',
].map(col);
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

export function buildCell(ci, cj, quality) {
  const facade = new MeshBuilder();
  const plain = new MeshBuilder();
  const glow = new MeshBuilder();
  const out = {
    facade, plain, glow,
    walkPaths: [], pigeonSpots: [], moored: [], obstacles: [], bridges: [],
  };
  const rng = rngFrom(ci, cj, 9001);
  const sl = slab(ci, cj);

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
    return out;
  }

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
      plain.wall(ax, az, bx, bz, 0.35, SLAB_TOP, STONE, [nx, nz], 6, mix(STONE, BRICK, 0.6));
      plain.wall(ax, az, bx, bz, -0.05, 0.35, BRICK, [nx, nz], 6, ALGAE);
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
  const special = hash(ci, cj, 5000);
  const isMajorBlock = sides.some((s) => s.major);

  // gaps where bridges land on this slab
  const gapsFor = (s) => {
    const side = sides[s];
    if (!side.canal) return [];
    const b = bridgeOnEdge(side.axis, side.i, side.j);
    return b ? [[b.along - 2.6, b.along + 2.6]] : [];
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
    for (const [ra, rb] of runs) {
      let u = ra;
      while (u < rb - 0.01) {
        let w = 5.5 + rng() * 7;
        if (rb - (u + w) < 4.5) w = rb - u;
        const floors = (side.major ? 4 : 3) + Math.floor(rng() * (side.major ? 3 : 3.2));
        const style = side.major && rng() < 0.45 ? 2 : rng() < 0.7 ? 1 : 3;
        // water-front facades sit 6 cm proud of the quay wall to avoid z-fighting
        const dFace = onWater ? -0.06 : dF;
        const corners = [P(s, u, dFace), P(s, u + w, dFace), P(s, u + w, dF + D), P(s, u, dF + D)];
        building(out, rng, corners, NRM[s], {
          floors, style, base: onWater ? -0.4 : SLAB_TOP,
          color: WALL_COLORS[Math.floor(rng() * WALL_COLORS.length)],
          frontDetails: side.canal || side.openBeyond,
          quality,
        });
        // mooring poles in front of water doors
        if (side.canal && rng() < 0.22) {
          const pal = POLE_STRIPES[Math.floor(rng() * POLE_STRIPES.length)];
          for (const k of [-1, 1]) {
            const [px, pz] = P(s, u + w / 2 + k * 1.3, -1.0);
            pole(plain, px, pz, 0.13, -1, 3.6, pal);
            out.obstacles.push({ g: [px, pz], r: 0.35 });
          }
        }
        u += w;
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
      }
      // moored boats along this quay
      if (!side.openBeyond || rng() < 0.5) {
        for (let u = ua + 4; u < ub - 8; u += 9 + rng() * 14) {
          if (rng() < 0.55) {
            const p = P(s, u + 4, -1.1);
            const q = P(s, u + 5, -1.1);
            out.moored.push({ g: p, dir: [q[0] - p[0], q[1] - p[1]], type: rng() < 0.6 ? 'gondola' : 'skiff' });
            out.obstacles.push({ g: P(s, u + 2.5, -1.1), r: 0.9 }, { g: P(s, u + 5.5, -1.1), r: 0.9 });
          }
        }
      }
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
    const count = rng() < 0.55 ? 1 + Math.floor(rng() * 2) : 0;
    for (let k = 0; k < count; k++) {
      const along = lo + rng() * (hi - lo);
      if (br && Math.abs(along - br.along) < 6) continue;
      const y = 6.5 + rng() * 3;
      const a = s === 0 ? [x0, along] : [along, z0];
      const b = s === 0 ? [nsl.x1, along] : [along, nsl.z1];
      laundry(plain, rng, a, b, y);
    }
  }

  // ---- interior: courtyards, towers, domes ----
  const ix0 = x0 + f[0] + D, ix1 = x1 - f[1] - D, iz0 = z0 + f[2] + D, iz1 = z1 - f[3] - D;
  if (ix1 - ix0 > 6 && iz1 - iz0 > 6) {
    const cx = (ix0 + ix1) / 2, cz = (iz0 + iz1) / 2;
    if (special < 0.11 && ix1 - ix0 > 9 && iz1 - iz0 > 9) {
      campanile(plain, rng, cx + (rng() - 0.5) * 4, cz + (rng() - 0.5) * 4);
    } else if (special < 0.2 && ix1 - ix0 > 16 && iz1 - iz0 > 16) {
      church(plain, rng, cx, cz, Math.min(ix1 - ix0, iz1 - iz0));
    } else {
      // a few lower inner buildings leaving courtyards
      const mx = ix0 + (ix1 - ix0) * (0.35 + rng() * 0.3);
      const mz = iz0 + (iz1 - iz0) * (0.35 + rng() * 0.3);
      for (const [a0, a1, b0, b1] of [[ix0, mx, iz0, mz], [mx, ix1, iz0, mz], [ix0, mx, mz, iz1], [mx, ix1, mz, iz1]]) {
        if (rng() < 0.55 && a1 - a0 > 4 && b1 - b0 > 4) {
          const ins = 0.8;
          building(out, rng, [[a0 + ins, b0 + ins], [a1 - ins, b0 + ins], [a1 - ins, b1 - ins], [a0 + ins, b1 - ins]], [0, -1], {
            floors: 2 + Math.floor(rng() * 2), style: 3, base: SLAB_TOP,
            color: WALL_COLORS[Math.floor(rng() * WALL_COLORS.length)],
            frontDetails: false, quality,
          });
        } else if (rng() < 0.4) {
          tree(plain, rng, (a0 + a1) / 2, (b0 + b1) / 2);
        }
      }
    }
  }
  if (isMajorBlock) out.grand = true;
  return out;
}

// ---------------------------------------------------------------------------
// Building: corners c0..c3 in grid space (c0->c1 is the front facade, front
// normal nf). Floors are textured quads; roof, cornice, chimneys in plain.
function building(out, rng, c, nf, o) {
  const { facade, plain, glow } = out;
  const tint = o.color;
  const base = o.base;
  const top = SLAB_TOP + GROUND_H + (o.floors - 1) * FLOOR_H;
  const edges = [[c[0], c[1]], [c[1], c[2]], [c[2], c[3]], [c[3], c[0]]];
  const cx = (c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4;
  const cz = (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4;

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
          const r = rng();
          const along = ((k + 0.5) / bays) * len;
          const px = A[0] + ux * along + nx * 0.22, pz = A[1] + uz * along + nz * 0.22;
          if (r < 0.14) {
            plain.obox(px, pz, ux, uz, 0.6, 0.2, yb + 0.25, yb + 0.55, col('#b0553a'));
            const fc = col(rng() < 0.5 ? '#d8344f' : rng() < 0.5 ? '#f08fb0' : '#e9e27a');
            plain.obox(px + nx * 0.02, pz + nz * 0.02, ux, uz, 0.55, 0.22, yb + 0.55, yb + 0.85, mix(fc, col('#4e7d3a'), 0.35));
          } else if (r < 0.17 && o.style !== 2) {
            // small iron balcony
            const bx = px + nx * 0.35, bz = pz + nz * 0.35;
            plain.obox(bx, bz, ux, uz, 0.9, 0.55, yb + 0.05, yb + 0.15, CORNICE);
            plain.obox(bx + nx * 0.5, bz + nz * 0.5, ux, uz, 0.9, 0.03, yb + 0.15, yb + 1.0, IRON);
          }
        }
      }
    }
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
    const nCh = rng() < 0.75 ? 1 + Math.floor(rng() * 2) : 0;
    for (let k = 0; k < nCh; k++) {
      const t1 = 0.2 + rng() * 0.6, t2 = 0.2 + rng() * 0.6;
      const p = lerp2(lerp2(c[0], c[1], t1), lerp2(c[3], c[2], t1), t2);
      const cc = rng() < 0.5 ? shade(tint, 0.9) : col('#b8644a');
      plain.box(p[0] - 0.25, top, p[1] - 0.25, p[0] + 0.25, ry + 1.4, p[1] + 0.25, cc);
      plain.cyl(p[0], p[1], ry + 1.4, ry + 2.3, 0.25, 0.62, 6, cc);
      plain.cyl(p[0], p[1], ry + 2.3, ry + 2.55, 0.62, 0.55, 6, shade(cc, 0.8));
    }
    // altana (rooftop wooden terrace)
    if (rng() < 0.09) {
      const p = lerp2(lerp2(c[0], c[1], 0.5), lerp2(c[3], c[2], 0.5), 0.5);
      const py = ry + 0.4;
      plain.box(p[0] - 1.6, py, p[1] - 1.6, p[0] + 1.6, py + 0.18, p[1] + 1.6, WOOD);
      for (const [a, b] of [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]]) {
        plain.box(p[0] + a - 0.07, top, p[1] + b - 0.07, p[0] + a + 0.07, py + 1.1, p[1] + b + 0.07, WOOD_DARK);
      }
      plain.box(p[0] - 1.6, py + 1.0, p[1] - 1.6, p[0] + 1.6, py + 1.1, p[1] - 1.5, WOOD_DARK);
      plain.box(p[0] - 1.6, py + 1.0, p[1] + 1.5, p[0] + 1.6, py + 1.1, p[1] + 1.6, WOOD_DARK);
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

function laundry(plain, rng, a, b, y) {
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
    plain.quad([p[0], p[1], p[2]], [q[0], q[1], q[2]], [q[0], q[1] - h, q[2]], [p[0], p[1] - h, p[2]], c, [-uz, 0, ux]);
    t += w + 0.04 + rng() * 0.12;
  }
}

function tree(plain, rng, x, z) {
  const h = 4 + rng() * 3;
  plain.cyl(x, z, SLAB_TOP, SLAB_TOP + h * 0.5, 0.2, 0.15, 5, WOOD_DARK);
  const g = col(rng() < 0.5 ? '#5d7f3e' : '#6e8f45');
  plain.cyl(x, z, SLAB_TOP + h * 0.35, SLAB_TOP + h * 0.8, 1.6, 2.0, 7, g);
  plain.cyl(x, z, SLAB_TOP + h * 0.8, SLAB_TOP + h * 1.15, 2.0, 0.6, 7, shade(g, 1.1));
}

function campanile(plain, rng, x, z) {
  const hw = 3 + rng() * 0.8;
  const H = 36 + rng() * 18;
  const brick = col(rng() < 0.5 ? '#a8553f' : '#b5654a');
  // shaft with pilasters
  plain.box(x - hw, SLAB_TOP, z - hw, x + hw, H, z + hw, brick, { sideBottom: shade(brick, 0.8) });
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    plain.box(x + a * hw - 0.35, SLAB_TOP, z + b * hw - 0.35, x + a * hw + 0.35, H, z + b * hw + 0.35, shade(brick, 1.08));
  }
  // belfry
  const by = H, bh = 6;
  plain.box(x - hw - 0.3, by, z - hw - 0.3, x + hw + 0.3, by + 0.5, z + hw + 0.3, STONE);
  plain.box(x - hw, by + 0.5, z - hw, x + hw, by + bh, z + hw, STONE);
  const dark = col('#1c1c1c');
  for (let k = -1; k <= 1; k++) {
    const o = k * hw * 0.6, w = hw * 0.22;
    const y0 = by + 1.4, y1 = by + bh - 1.2;
    plain.quad([x + o - w, y0, z - hw - 0.02], [x + o + w, y0, z - hw - 0.02], [x + o + w, y1, z - hw - 0.02], [x + o - w, y1, z - hw - 0.02], dark, [0, 0, -1]);
    plain.quad([x + o - w, y0, z + hw + 0.02], [x + o + w, y0, z + hw + 0.02], [x + o + w, y1, z + hw + 0.02], [x + o - w, y1, z + hw + 0.02], dark, [0, 0, 1]);
    plain.quad([x - hw - 0.02, y0, z + o - w], [x - hw - 0.02, y0, z + o + w], [x - hw - 0.02, y1, z + o + w], [x - hw - 0.02, y1, z + o - w], dark, [-1, 0, 0]);
    plain.quad([x + hw + 0.02, y0, z + o - w], [x + hw + 0.02, y0, z + o + w], [x + hw + 0.02, y1, z + o + w], [x + hw + 0.02, y1, z + o - w], dark, [1, 0, 0]);
  }
  plain.box(x - hw - 0.4, by + bh, z - hw - 0.4, x + hw + 0.4, by + bh + 0.6, z + hw + 0.4, STONE);
  // spire
  const sp = rng() < 0.5 ? col('#6f8f7d') : brick;
  const sy = by + bh + 0.6;
  if (rng() < 0.65) {
    plain.cyl(x, z, sy, sy + hw * 3.2, hw * 1.12, 0.05, 4, sp);
  } else {
    plain.box(x - hw * 0.7, sy, z - hw * 0.7, x + hw * 0.7, sy + 3, z + hw * 0.7, STONE);
    plain.cyl(x, z, sy + 3, sy + 3 + hw * 2.2, hw * 0.75, 0.05, 8, sp);
  }
  plain.cyl(x, z, sy + hw * 3.2 - 0.2, sy + hw * 3.2 + 1.2, 0.15, 0.02, 4, col('#d4a640'));
}

function church(plain, rng, x, z, size) {
  const L = Math.min(size - 2, 26), W = Math.min(size - 2, 15);
  const H = 15 + rng() * 5;
  const stone = col('#ece6d8');
  plain.box(x - W / 2, SLAB_TOP, z - L / 2, x + W / 2, H, z + L / 2, stone, { sideBottom: shade(stone, 0.85) });
  plain.box(x - W / 2 - 0.3, H, z - L / 2 - 0.3, x + W / 2 + 0.3, H + 0.6, z + L / 2 + 0.3, shade(stone, 1.03));
  // pitched roof along z
  const lead = col('#7f8a8e');
  plain.quad([x - W / 2 - 0.3, H + 0.6, z - L / 2], [x, H + 4.5, z - L / 2], [x, H + 4.5, z + L / 2], [x - W / 2 - 0.3, H + 0.6, z + L / 2], lead, [-1, 1, 0]);
  plain.quad([x + W / 2 + 0.3, H + 0.6, z - L / 2], [x, H + 4.5, z - L / 2], [x, H + 4.5, z + L / 2], [x + W / 2 + 0.3, H + 0.6, z + L / 2], lead, [1, 1, 0]);
  plain.tri([x - W / 2, H + 0.6, z - L / 2], [x + W / 2, H + 0.6, z - L / 2], [x, H + 4.5, z - L / 2], stone, [0, 0, -1]);
  plain.tri([x - W / 2, H + 0.6, z + L / 2], [x + W / 2, H + 0.6, z + L / 2], [x, H + 4.5, z + L / 2], stone, [0, 0, 1]);
  // drum + dome + lantern
  const r = W * 0.36;
  const dy = H + 3;
  plain.cyl(x, z, dy, dy + 4.5, r, r, 12, stone);
  plain.cyl(x, z, dy + 4.5, dy + 5, r + 0.3, r + 0.3, 12, shade(stone, 1.05));
  plain.dome(x, z, dy + 5, r + 0.2, lead, 12, 5, 1.15);
  const ly = dy + 5 + (r + 0.2) * 1.15;
  plain.cyl(x, z, ly - 0.3, ly + 1.8, 0.9, 0.9, 8, stone);
  plain.cyl(x, z, ly + 1.8, ly + 3.2, 1.0, 0.05, 8, lead);
  plain.box(x - 0.06, ly + 3.2, z - 0.06, x + 0.06, ly + 4.6, z + 0.06, col('#d4a640'));
  plain.box(x - 0.45, ly + 4.0, z - 0.06, x + 0.45, ly + 4.15, z + 0.06, col('#d4a640'));
}

function buildBridge(b, br) {
  const N = br.major ? 22 : 16;
  const half = br.bw / 2;
  const brick = col(br.major ? '#e6e0d2' : '#b06048');
  const under = shade(brick, 0.6);
  const top = col('#d8d0c0');
  const cap = col('#efe9dc');
  const P = (a, y, w) => {
    const g = bridgePoint(br, a, w);
    return [g[0], y, g[1]];
  };
  const wx = br.axis === 0 ? 0 : 1, wz = br.axis === 0 ? 1 : 0;
  for (let k = 0; k < N; k++) {
    const a0 = -br.hs + (2 * br.hs * k) / N, a1 = -br.hs + (2 * br.hs * (k + 1)) / N;
    const p0 = bridgeProfile(br, a0), p1 = bridgeProfile(br, a1);
    // deck
    b.quad(P(a0, p0.top, -half), P(a1, p1.top, -half), P(a1, p1.top, half), P(a0, p0.top, half), top, [0, 1, 0]);
    // sides
    for (const sgn of [-1, 1]) {
      const n = [wx * sgn, 0, wz * sgn];
      b.quad(P(a0, p0.bot, sgn * half), P(a1, p1.bot, sgn * half), P(a1, p1.top, sgn * half), P(a0, p0.top, sgn * half), [under, under, brick, brick], n);
      // parapet
      const pw = 0.22, ph = br.major ? 1.1 : 0.9;
      const inner = sgn * (half - pw);
      b.quad(P(a0, p0.top, sgn * half), P(a1, p1.top, sgn * half), P(a1, p1.top + ph, sgn * half), P(a0, p0.top + ph, sgn * half), brick, n);
      b.quad(P(a0, p0.top, inner), P(a1, p1.top, inner), P(a1, p1.top + ph, inner), P(a0, p0.top + ph, inner), brick, [-n[0], 0, -n[2]]);
      b.quad(P(a0, p0.top + ph, inner), P(a1, p1.top + ph, inner), P(a1, p1.top + ph, sgn * half), P(a0, p0.top + ph, sgn * half), cap, [0, 1, 0]);
    }
    // underside
    if (Math.abs(a0) < br.hw || Math.abs(a1) < br.hw)
      b.quad(P(a0, p0.bot, -half), P(a1, p1.bot, -half), P(a1, p1.bot, half), P(a0, p0.bot, half), under, [0, -1, 0]);
  }
}

function bridgeWalk(br) {
  return { type: 'bridge', bridge: br };
}

function buildOpenWater(out, ci, cj, rng) {
  const { plain } = out;
  // clusters of bricole (mooring piles) marking channels
  const n = 1 + Math.floor(rng() * 4);
  for (let k = 0; k < n; k++) {
    const x = (ci + 0.15 + rng() * 0.7) * S, z = (cj + 0.15 + rng() * 0.7) * S;
    const lean = 0.35;
    const wood = shade(WOOD, 0.8 + rng() * 0.3);
    const parts = 3;
    for (let p = 0; p < parts; p++) {
      const a = (p / parts) * Math.PI * 2;
      const bx = x + Math.cos(a) * lean, bz = z + Math.sin(a) * lean;
      plain.cyl(bx, bz, -1, 3.2 + rng() * 0.6, 0.16, 0.13, 5, wood);
    }
    plain.cyl(x, z, 2.2, 2.45, 0.6, 0.6, 6, IRON, { noTop: true });
    out.obstacles.push({ g: [x, z], r: 0.8 });
  }
}

