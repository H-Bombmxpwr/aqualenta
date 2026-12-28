// One building: textured walls floor by floor, what's on them (stone relief, ivy, flower boxes, balconies), its roof,
// and what's on that (funnel chimneys, wooden terraces, roof gardens). Used for the city's blocks, the islands'
// villages and the regions' towns.
import { rngFrom } from '../../core/rng.js';
import { SLAB_TOP, toWorld } from '../layout.js';
import { col, shade, mix, nook } from '../meshbuilder.js';
import { houseWalls } from '../skyline.js';
import { rowV } from '../textures.js';
import * as CD from '../cityDetail.js';
import { flatRoof, merlons, balustradeRoof, pyramidRoof } from '../roofs.js';
import { facadeRelief } from '../facadeDetail.js';
import { tree, ivy } from './greenery.js';
import { ROOF_COLORS, CORNICE, WOOD, WOOD_DARK, IRON, CLOTH, LEAVES, PLANTER, LAWN, BLOOMS, FLOOR_H, GROUND_H } from './palette.js';

const lerp2 = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
/** the height of the top of floor fl (0 the ground floor) */
const floorTop = (fl) => SLAB_TOP + GROUND_H + fl * FLOOR_H;
/** has it a tiled roof, standing out over its walls? */
const eaved = (o) => !['crenel', 'balustrade', 'pyramid'].includes(o.roof);

/**
 * @param out the cell being built (its mesh builders and lists)
 * @param c corners c0..c3 in grid space: c0->c1 is the front
 * @param nf the front's outward normal
 * @param o { floors, style, base, color, quality, frontDetails, paintable, roof, trim, arcade, loggia, rusticated, pilasters, deepCornice,
 *   ivy: how likely it is up each wall, dress: (out, { A, B, n, c, top }, rng) => what its district hangs on it,
 *   against: per side of c, how many floors stand up against a neighbour }
 */
export function building(out, _rng, c, nf, o) {
  // Its own random streams, seeded from where it stands, so a building comes
  // out the same at every level of detail (and draws nothing from the cell's
  // stream): `rng` for its shape and colours, `drng` only for the details a
  // plainer build leaves out, `irng` for its roof garden. Otherwise a cell rebuilt
  // in more detail as you come closer would re-roll its houses in front of you.
  const k0 = Math.round(c[0][0] * 8), k1 = Math.round(c[0][1] * 8), k2 = Math.round(c[2][0] * 8), k3 = Math.round(c[2][1] * 8);
  const rng = rngFrom(k0, k1, k2, k3), drng = rngFrom(k0 + 1, k1, k2, k3 ^ 0x5bd1), irng = rngFrom(k0 + 3, k1, k2, k3 ^ 0x1e1e);
  const { facade, plain } = out;
  const coat = out.paint?.[`${k0},${k1}`], tint = coat?.[0] ? col(coat[0]) : o.color;
  const top = floorTop(o.floors - 1);
  const skin = facade.pos.length / 3; // (its walls' first vertex: what the painter recolours, attractions/housePaint.js)
  const cx = (c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4;
  const cz = (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4;

  let front = null;
  for (let e = 0; e < 4; e++) {
    const A = c[e], B = c[(e + 1) % 4], isFront = e === 0;
    const mx = (A[0] + B[0]) / 2 - cx, mz = (A[1] + B[1]) / 2 - cz; // (outward, near enough)
    const len = Math.hypot(B[0] - A[0], B[1] - A[1]), bays = Math.max(1, Math.round(len / 3.2));
    const shut = Math.min(o.floors, o.against?.[e] || 0); // floors of this wall up against a neighbour's, never seen
    wall(facade, A, B, mx, mz, len, bays, isFront, tint, o, shut);
    if (isFront && o.paintable) {
      out.fronts.push((front = { id: `${k0},${k1}`, a: A, b: B, n: nf, top, base: o.base, mid: SLAB_TOP + GROUND_H, bays, style: o.style, floors: o.floors, color: o.color, skin }));
      if (coat) plain.trim(() => joinery(plain, A, B, nf, o, bays, coat));
    }
    const nl = Math.hypot(mx, mz) || 1;
    if (!shut && len > 3) {
      const vrng = rngFrom(k0 + 5 + e, k1, k2, k3 ^ 0x1e1e); // (each wall's own, whatever its neighbours)
      if (vrng() < (o.ivy ?? 0.14)) ivy(plain, vrng, A, B, mx / nl, mz / nl, o.base, top, o.quality);
    }
    if (isFront && o.frontDetails) stonework(plain, drng, A, B, nf, bays, top, tint, o);
    if (shut < o.floors) {
      // cornice band
      const ox = (mx / nl) * 0.18, oz = (mz / nl) * 0.18;
      plain.quad([A[0] + ox, top - 0.35, A[1] + oz], [B[0] + ox, top - 0.35, B[1] + oz], [B[0] + ox, top, B[1] + oz], [A[0] + ox, top, A[1] + oz], CORNICE, [mx, 0, mz]);
    }
    if (isFront && o.dress && o.quality > 0) o.dress(out, { A, B, n: nf, c, top }, rngFrom(k0 + 11, k1, k2, k3 ^ 0x1e1e));
    if (isFront && o.frontDetails && o.quality > 0) plain.trim(() => windowBoxes(plain, drng, A, B, nf, len, bays, o));
  }
  if (front) front.skinEnd = facade.pos.length / 3;
  const at = c.map(([x, z]) => (facade.xf ? facade.xf([x, 0, z]) : [x, 0, z]));
  houseWalls(out.walls, at.map(([x, , z]) => toWorld(x, z)), top + at[0][1], (e) => (o.against?.[e] || 0) >= o.floors);

  if (o.roof === 'crenel') {
    flatRoof(plain, c, top, shade(tint, 0.55));
    merlons(plain, c, top, o.trim || CORNICE);
  } else if (o.roof === 'balustrade') {
    flatRoof(plain, c, top, shade(tint, 0.55));
    balustradeRoof(plain, c, top, o.trim || CORNICE, true);
  } else if (o.roof === 'pyramid') {
    pyramidRoof(plain, c, top, 2.5 + rng() * 2.5, ROOF_COLORS[Math.floor(rng() * ROOF_COLORS.length)]);
  } else {
    const { ry, span } = hipRoof(plain, rng, c, top, cx, cz);
    if (o.quality > 0) {
      chimneys(plain, drng, c, top, ry, tint);
      if (drng() < 0.26) altana(out, drng, c, top, ry);
      if (irng() < 0.3 && span > 6) roofGarden(plain, irng, c, top, ry, span);
    }
  }
}

// ---- the walls ----

function wall(facade, A, B, mx, mz, len, bays, isFront, tint, o, shut) {
  const segs = Math.max(1, Math.ceil(len / 7)); // (cut into lengths, to follow the bend of the canals)
  for (let fl = shut; fl < o.floors; fl++) {
    const ya = fl === 0 ? o.base : floorTop(fl - 1), yb = floorTop(fl);
    const row = fl === 0 ? (isFront ? 0 : 3) : o.style === 2 && !isFront ? 1 : o.style;
    let [v0, v1] = rowV(row);
    if (fl === 0 && row === 0 && o.base > 0) v0 += (v1 - v0) * 0.18;
    // darker at its foot, and up under the eaves
    const foot = fl === 0 ? nook(tint, 0.62) : tint, head = fl === o.floors - 1 && eaved(o) ? nook(tint, 0.6) : tint;
    for (let sg = 0; sg < segs; sg++) {
      const t0 = sg / segs, t1 = (sg + 1) / segs;
      const ax = A[0] + (B[0] - A[0]) * t0, az = A[1] + (B[1] - A[1]) * t0;
      const bx = A[0] + (B[0] - A[0]) * t1, bz = A[1] + (B[1] - A[1]) * t1;
      facade.quad(
        [ax, ya, az], [bx, ya, bz], [bx, yb, bz], [ax, yb, az],
        [foot, foot, head, head], [mx, 0, mz],
        [[bays * t0, v0], [bays * t1, v0], [bays * t1, v1], [bays * t0, v1]],
      );
    }
  }
}

/** the front's own stone: sills, quoins and string courses close to, an arcade or a loggia on the palaces */
function stonework(plain, drng, A, B, nf, bays, top, tint, o) {
  if (o.quality >= 2) {
    const lines = [o.base];
    for (let fl = 0; fl < o.floors; fl++) lines.push(floorTop(fl));
    facadeRelief(plain, A, B, nf, {
      floorLines: lines, base: o.base, top, style: o.style, bays,
      stone: mix(tint, CORNICE, 0.65),
      rusticated: !!o.rusticated, pilasters: o.pilasters ?? drng() < 0.35,
      deepCornice: o.roof !== 'crenel' && (o.deepCornice ?? drng() < 0.5),
    });
  }
  if (o.quality > 0) {
    if (o.arcade) CD.arcade(plain, A, B, nf, o.base, SLAB_TOP + GROUND_H, mix(tint, CORNICE, 0.7));
    if (o.loggia && o.floors >= 3) CD.loggia(plain, A, B, nf, SLAB_TOP + GROUND_H, FLOOR_H * 0.92, mix(tint, CORNICE, 0.7));
  }
}

/** flower boxes and small iron balconies under the front's windows */
function windowBoxes(plain, drng, A, B, [nx, nz], len, bays, o) {
  const ux = (B[0] - A[0]) / len, uz = (B[1] - A[1]) / len;
  for (let fl = 1; fl < o.floors; fl++) {
    const yb = floorTop(fl - 1);
    for (let k = 0; k < bays; k++) {
      const r = drng();
      const along = ((k + 0.5) / bays) * len;
      const px = A[0] + ux * along + nx * 0.22, pz = A[1] + uz * along + nz * 0.22;
      if (r < 0.24) {
        plain.obox(px, pz, ux, uz, 0.6, 0.2, yb + 0.25, yb + 0.55, col('#b0553a'));
        const fc = col(drng() < 0.5 ? '#d8344f' : drng() < 0.5 ? '#f08fb0' : '#e9e27a');
        plain.obox(px + nx * 0.02, pz + nz * 0.02, ux, uz, 0.55, 0.22, yb + 0.55, yb + 0.85, mix(fc, col('#4e7d3a'), 0.35));
      } else if (r < 0.27 && o.style !== 2) {
        const bx = px + nx * 0.35, bz = pz + nz * 0.35;
        plain.obox(bx, bz, ux, uz, 0.9, 0.55, yb + 0.05, yb + 0.15, CORNICE);
        plain.obox(bx + nx * 0.5, bz + nz * 0.5, ux, uz, 0.9, 0.03, yb + 0.15, yb + 1.0, IRON);
      }
    }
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

// ---- the roof ----

/** a tiled hip roof with eaves; returns its ridge's height and its shorter span */
function hipRoof(plain, rng, c, top, cx, cz) {
  const rc = ROOF_COLORS[Math.floor(rng() * ROOF_COLORS.length)];
  const eaves = 0.6;
  const ex = c.map(([x, z]) => {
    const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1;
    return [x + (dx / l) * eaves * 1.41, z + (dz / l) * eaves * 1.41];
  });
  const lenA = Math.hypot(ex[1][0] - ex[0][0], ex[1][1] - ex[0][1]);
  const lenB = Math.hypot(ex[2][0] - ex[1][0], ex[2][1] - ex[1][1]);
  const rh = 1.1 + rng() * 0.9;
  const ry = top + rh;
  // the ridge runs along the longer way
  if (lenA >= lenB) {
    const mA = lerp2(ex[0], ex[3], 0.5), mB = lerp2(ex[1], ex[2], 0.5);
    const t = Math.min(0.49, (lenB / 2) / lenA);
    roofFaces(plain, ex, lerp2(mA, mB, t), lerp2(mA, mB, 1 - t), top, ry, rc, cx, cz);
  } else {
    const mA = lerp2(ex[0], ex[1], 0.5), mB = lerp2(ex[3], ex[2], 0.5);
    const t = Math.min(0.49, (lenA / 2) / lenB);
    roofFaces(plain, [ex[1], ex[2], ex[3], ex[0]], lerp2(mA, mB, t), lerp2(mA, mB, 1 - t), top, ry, rc, cx, cz);
  }
  return { ry, span: Math.min(lenA, lenB) };
}

function roofFaces(plain, ex, R1, R2, y0, y1, rc, cx, cz) {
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

/** a chimney or two, their pots flared like funnels */
function chimneys(plain, drng, c, top, ry, tint) {
  const nCh = drng() < 0.75 ? 1 + Math.floor(drng() * 2) : 0;
  for (let k = 0; k < nCh; k++) {
    const t1 = 0.2 + drng() * 0.6, t2 = 0.2 + drng() * 0.6;
    const p = lerp2(lerp2(c[0], c[1], t1), lerp2(c[3], c[2], t1), t2);
    const cc = drng() < 0.5 ? shade(tint, 0.9) : col('#b8644a');
    plain.box(p[0] - 0.25, top, p[1] - 0.25, p[0] + 0.25, ry + 1.4, p[1] + 0.25, cc);
    plain.cyl(p[0], p[1], ry + 1.4, ry + 2.3, 0.25, 0.62, 6, cc);
    plain.cyl(p[0], p[1], ry + 2.3, ry + 2.55, 0.62, 0.55, 6, shade(cc, 0.8));
  }
}

/** an altana: a wooden terrace over the roof, with potted plants and sometimes washing out on a line */
function altana(out, drng, c, top, ry) {
  const { plain } = out;
  const p = lerp2(lerp2(c[0], c[1], 0.5), lerp2(c[3], c[2], 0.5), 0.5);
  const py = ry + 0.4;
  plain.box(p[0] - 1.6, py, p[1] - 1.6, p[0] + 1.6, py + 0.18, p[1] + 1.6, WOOD);
  for (const [a, b] of [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]]) {
    plain.box(p[0] + a - 0.07, top, p[1] + b - 0.07, p[0] + a + 0.07, py + 1.1, p[1] + b + 0.07, WOOD_DARK);
  }
  plain.box(p[0] - 1.6, py + 1.0, p[1] - 1.6, p[0] + 1.6, py + 1.1, p[1] - 1.5, WOOD_DARK);
  plain.box(p[0] - 1.6, py + 1.0, p[1] + 1.5, p[0] + 1.6, py + 1.1, p[1] + 1.6, WOOD_DARK);
  for (const [a, b2] of [[-1.1, -1.1], [1.1, 1.1]]) {
    plain.box(p[0] + a - 0.25, py + 0.18, p[1] + b2 - 0.25, p[0] + a + 0.25, py + 0.55, p[1] + b2 + 0.25, col('#a0583a'));
    plain.cyl(p[0] + a, p[1] + b2, py + 0.55, py + 1.25, 0.4, 0.15, 6, col(drng() < 0.5 ? '#5d8a3e' : '#7a9a4a'));
  }
  if (drng() < 0.5) for (let k = 0; k < 3; k++) {
    const x = p[0] - 1.2 + k * 0.9;
    (out.cloth || plain).quad([x, py + 1.05, p[1] - 1.55], [x + 0.6, py + 1.05, p[1] - 1.55], [x + 0.6, py + 0.5, p[1] - 1.55], [x, py + 0.5, p[1] - 1.55], CLOTH[Math.floor(drng() * CLOTH.length)], [0, 0, -1], [[k, 0], [k, 0], [k, 0.55], [k, 0.55]]);
  }
}

/** a roof garden: a planted terrace on posts, with a little tree, shrubs and a vine over a pergola */
function roofGarden(plain, irng, c, top, ry, span) {
  const p = lerp2(lerp2(c[0], c[1], 0.28), lerp2(c[3], c[2], 0.28), 0.5);
  const py = ry + 0.3, hs = Math.min(span * 0.3, 1.6 + irng() * 0.8);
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
