// The ore dock: a long, very tall steel dock standing out into deep water, with a storage pocket for every few
// metres of it and a chute at the foot of each down both sides. Ore trains climb a long ramp on shore, cross the
// water on a steel trestle and run out along the top; the ore drops into the pockets, and a ship lying alongside
// takes it aboard through the chutes. On shore, the railway yard: heaps of ore, sidings, a brick engine shed, an
// office, a water tower, and firs behind.
//
// The dock, its trestle and its shore are straight in the world, not in the grid (whose warp would bow 380 m of
// steel by several metres, and a long ship has to lie flush alongside): everything here is placed in a rigid frame,
// u out along the dock and v across it, and each corner is taken back through toGrid for the builder.
//
// This file is what stands still. The chutes, the ore train, the lights over the berths and the loading are
// life/oreDockLife.js, near the dock only, placed from oreDockPlaces() below.
import { frame, boxSdf, buildPlanned, col, shade, clamp, GLOW, STONE, BRICK, IRON, ALGAE, WOOD_DARK } from './kit.js';
import { hash } from '../../core/rng.js';
import { conifer } from '../islands.js';
import { toWorld, toGrid } from '../layout.js';

const L0 = -470, L1 = -80, LV = 230; // the shore: u from L0 to L1, v either way to LV
const D0 = 90, D1 = 470; // the dock: from the end of the trestle out to its head, 380 m
const HB = 9.5; // the dock's half width at the water
const N = 32, W = (D1 - D0) / N; // the dock's bays
const QY = 1.4; // the shore's height
const Y1 = 14.4, Y2 = 22.6, TOP = 24; // the foot and top of the pockets, and the deck the trains run on
const RAMP0 = -455, BANK = 9; // where the ramp starts, and the height at which its earth bank gives way to steel
const BENT = 17; // m between the trestle's legs
export const CHUTE = { y: 15, v: 8.95, pitch: W / 2, L: 11 }; // the chutes' hinges (height, out from the middle), how far apart, how long

const RUST = col('#7d3a28'), RUST2 = col('#8c4530'), STEEL = col('#5b3a30'), DARK = col('#2a201c'), DECK = col('#6a5344');
const RAIL = col('#8d8a86'), CINDER = col('#7a7064'), ORE = col('#6b3324'), TILE = col('#9a4f36');
const TRIM = col('#d9cdb4'), GLASS = col('#33424c'), EARTH = col('#7c7a4e'), GREEN = col('#3f5a44');

/** the dock's rigid frame in the world: { h (heading of +u), local(u, v) -> [x, z], uv(x, z) -> [u, v] } */
function dockFrame(r) {
  if (r._dock) return r._dock;
  const [cx, cz] = toWorld(...r.f.grid(0, 0)), a = toWorld(...r.f.grid(-300, 0)), b = toWorld(...r.f.grid(300, 0));
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, vx = -uz, vz = ux;
  return (r._dock = {
    h: Math.atan2(ux, uz),
    local: (u, v) => [cx + ux * u + vx * v, cz + uz * u + vz * v],
    uv: (x, z) => [(x - cx) * ux + (z - cz) * uz, (x - cx) * vx + (z - cz) * vz],
  });
}

const railY = (u) => QY + (TOP - QY) * clamp((u - RAMP0) / (L1 - RAMP0), 0, 1);

/** the solid ground and footings: the shore, the trestle's legs in the water, the dock's base */
function sdf(r, gx, gz) {
  const [u, v] = dockFrame(r).uv(...toWorld(gx, gz));
  let d = Math.min(landUV(u, v), boxSdf(u - (D0 + D1) / 2, v, (D1 - D0) / 2, HB));
  if (u > L1 && u < D0 + 40) {
    const k = clamp(Math.round((u - L1) / BENT), 1, Math.floor((D0 - L1) / BENT));
    d = Math.min(d, boxSdf(u - (L1 + k * BENT), v, 1.2, 6));
  }
  return d;
}
const landUV = (u, v) => boxSdf(u - (L0 + L1) / 2, v, (L1 - L0) / 2, LV);
const mapSdf = (r, gx, gz) => landUV(...dockFrame(r).uv(...toWorld(gx, gz)));

export default {
  kind: 'oreDock', type: 'lagoon', label: 'Ore dock', group: 'Shores',
  names: ['Molo del Ferro', 'Pontile Rosso', 'Banchina del Minerale', 'Approdo delle Miniere', 'Molo delle Tramogge', 'Porto Ruggine'],
  size: () => ({ ext: Math.hypot(D1, LV) + 310 }),
  make(r) { r.f = frame(r.cx, r.cz, r.yaw); },
  sdf, mapSdf,
  mapKind: () => 2,
  blocksEdge(r, gx, gz) {
    const [u, v] = r.f.local(gx, gz);
    return boxSdf(u, v, D1 + 60, 90) < 0 || boxSdf(u - (L0 + L1) / 2, v, (L1 - L0) / 2 + 20, LV + 20) < 0; // (clear of the berths too)
  },
  mapShapes(r) {
    if (r._shapes) return r._shapes;
    const F = dockFrame(r), box = (u0, u1, v) => [[u0, -v], [u1, -v], [u1, v], [u0, v]].map(([u, w]) => toGrid(...F.local(u, w)));
    return (r._shapes = [
      { poly: box(RAMP0, D0, 5), fill: '#6e5548' }, // the ramp and trestle
      { poly: box(D0, D1, HB), fill: '#8c4530', stroke: '#3a201a' },
      ...HEAPS.map(([u, v, R]) => ({ poly: Array.from({ length: 10 }, (_, k) => toGrid(...F.local(u + Math.cos(k * 0.628) * R, v + Math.sin(k * 0.628) * R))), fill: '#6b3324' })),
    ]);
  },
  build(out, r, ci, cj, quality, building) { buildPlanned(out, r, () => plan(r), ci, cj, quality, building); },
  /** the lion's boat: off the shore, clear of the ships' berths */
  lionAfloat: true,
  lionSpot(r) {
    const F = dockFrame(r);
    return { g: toGrid(...F.local(L1 + 9, 150)), yaw: F.h + Math.PI / 2 };
  },
  spots(r) {
    const F = dockFrame(r), g = (u, v) => toGrid(...F.local(u, v));
    return [
      { g: g(D1 - 60, -190), look: g(D0 + 120, 0) },
      { g: g(D1 - 60, 190), look: g(D0 + 120, 0) },
      { g: g(D1 + 170, 40), look: g(D1, 0) },
    ];
  },
};

/** where its working parts are, in the world (life/oreDockLife.js, world/showcase.js) */
export function oreDockPlaces(r) {
  if (r._places) return r._places;
  const F = dockFrame(r);
  return (r._places = { id: r.id, name: r.name, ...F, D0, D1, HB, TOP, railY, TRAIN0: L1 + 30 });
}

const HEAPS = [[-370, 90, 26], [-300, 105, 30], [-225, 92, 24], [-360, -120, 24], [-160, 120, 20]]; // the ore on shore: u, v, radius

/** a builder in the dock's own frame: box, quad, rod and cone by (u, y, v), every corner put through the warp */
function rigid(b, r) {
  const F = dockFrame(r), P = ([u, y, v]) => { const [gx, gz] = toGrid(...F.local(u, v)); return [gx, y, gz]; };
  const n3 = ([a, y, c]) => { const [x, z] = r.f.dir(a, c); return [x, y, z]; };
  const quad = (p, q, s, t, c, n) => b.quad(P(p), P(q), P(s), P(t), c, n3(n));
  return {
    P, quad,
    tri: (p, q, s, c, n) => b.tri(P(p), P(q), P(s), c, n3(n)),
    /** o: top (its colour), noTop, bottom, noEnds (no faces across the dock: between bays), noSides */
    box(u0, y0, v0, u1, y1, v1, c, o = {}) {
      if (!o.noTop) quad([u0, y1, v0], [u1, y1, v0], [u1, y1, v1], [u0, y1, v1], o.top || c, [0, 1, 0]);
      if (o.bottom) quad([u0, y0, v0], [u1, y0, v0], [u1, y0, v1], [u0, y0, v1], shade(c, 0.7), [0, -1, 0]);
      if (!o.noSides) for (const [v, s] of [[v0, -1], [v1, 1]]) quad([u0, y0, v], [u1, y0, v], [u1, y1, v], [u0, y1, v], c, [0, 0, s]);
      if (!o.noEnds) for (const [u, s] of [[u0, -1], [u1, 1]]) quad([u, y0, v0], [u, y0, v1], [u, y1, v1], [u, y1, v0], c, [s, 0, 0]);
    },
    rod: (p, q, rad, c) => b.rod(P(p), P(q), rad, c),
    cone(u, v, y0, y1, r0, r1, seg, c, o) { const [gx, , gz] = P([u, 0, v]); b.cyl(gx, gz, y0, y1, r0, r1, seg, c, o); },
    glow(out, u, y, v, s = 0.25) { const [gx, , gz] = P([u, 0, v]); out.glow.box(gx - s, y - s, gz - s, gx + s, y + s, gz + s, GLOW); },
  };
}

function plan(r) {
  const T = [], F = dockFrame(r);
  const add = (u, v, build) => { const [x, z] = toGrid(...F.local(u, v)); T.push({ x, z, build: (out, q) => build(rigid(out.plain, r), out, q) }); };

  // the dock, bay by bay: a stone base in the water, steel legs braced across and along, the pockets over them with
  // a dark gate at the foot of each, and the deck on top with four tracks
  for (let k = 0; k < N; k++) {
    const u0 = D0 + k * W, u1 = u0 + W;
    add(u0 + W / 2, 0, (b, out, q) => {
      const ends = { noEnds: k > 0 && k < N - 1 };
      b.box(u0, -2.5, -HB, u1, 0.2, HB, ALGAE, { noTop: true, ...ends });
      b.box(u0, 0.2, -HB, u1, 2, HB, shade(STONE, 0.72), { noTop: true, ...ends });
      b.box(u0, 2, -HB, u1, 2.3, HB, STONE, { top: shade(STONE, 0.85), ...ends });
      for (const s of [-1, 1]) {
        b.box(u0 + 0.3, -1.5, s * HB - 0.25, u0 + 0.9, 2.6, s * HB + 0.25, WOOD_DARK); // the fender timbers
        if (k % 3 === 1) b.cone(u0 + W / 2, s * (HB - 1), 2.3, 3.1, 0.35, 0.28, 8, IRON);
        for (const v of [3, 8.4]) b.rod([u0, 2.3, s * v], [u0, Y1, s * v], 0.34, STEEL);
        b.rod([u0, 2.4, s * 8.4], [u1, Y1 - 0.8, s * 8.4], 0.14, STEEL);
        b.rod([u1, 2.4, s * 8.4], [u0, Y1 - 0.8, s * 8.4], 0.14, STEEL);
        // the pockets' face: plates between ribs, a dark gate at the foot of each chute
        b.box(u0, Y1, s * 8.8 - 0.1, u1, Y2, s * 8.8 + 0.1, k % 2 ? RUST : RUST2, { noTop: true, noEnds: true });
        for (const m of [0.25, 0.75]) {
          const u = u0 + W * m;
          b.box(u - 1.1, Y1 + 0.1, s * 8.95 - 0.08, u + 1.1, Y1 + 1.7, s * 8.95 + 0.08, DARK, { noTop: true });
          if (q) b.box(u - W / 4 - 0.12, Y1, s * 9 - 0.12, u - W / 4 + 0.12, Y2, s * 9 + 0.12, STEEL, { noTop: true });
        }
        b.box(u0, 17.6, s * 9 - 0.1, u1, 17.9, s * 9 + 0.1, STEEL, { noEnds: true });
        // the walkway's rail along the deck's edge
        for (const y of [TOP + 0.55, TOP + 1.1]) b.rod([u0, y, s * 9.7], [u1, y, s * 9.7], 0.045, STEEL);
        if (q) for (const m of [0, 0.5]) b.rod([u0 + W * m, TOP, s * 9.7], [u0 + W * m, TOP + 1.1, s * 9.7], 0.05, STEEL);
        // lamps: over the deck, and under it over the water
        if (k % 2 === 0) {
          b.rod([u0 + W / 2, TOP, s * 9.4], [u0 + W / 2, TOP + 5, s * 9.4], 0.09, IRON);
          b.glow(out, u0 + W / 2, TOP + 5.1, s * 9.4, 0.32);
        } else b.glow(out, u0 + W / 2, Y1 - 0.4, s * 9.2, 0.26);
      }
      b.rod([u0, 2.4, -8.4], [u0, Y1 - 0.6, 8.4], 0.14, STEEL);
      b.rod([u0, 2.4, 8.4], [u0, Y1 - 0.6, -8.4], 0.14, STEEL);
      b.box(u0, Y1 - 0.8, -8.9, u1, Y1, 8.9, STEEL, { bottom: true, noTop: true, ...ends });
      if (k === 0 || k === N - 1) b.box(k ? u1 - 0.2 : u0, Y1, -8.9, k ? u1 : u0 + 0.2, Y2, 8.9, RUST, { noTop: true });
      b.box(u0, Y2, -9.9, u1, TOP, 9.9, STEEL, { top: DECK, bottom: true, ...ends });
      for (const v of [-6.6, -2.2, 2.2, 6.6]) for (const g of [-0.72, 0.72]) b.box(u0, TOP, v + g - 0.06, u1, TOP + 0.14, v + g + 0.06, RAIL, { noEnds: true });
    });
  }
  // the head of the dock: a red light on a mast, and buffers where the tracks stop
  add(D1 - 2, 0, (b, out) => {
    for (const v of [-6.6, -2.2, 2.2, 6.6]) b.box(D1 - 1.6, TOP, v - 1.1, D1 - 0.8, TOP + 1.3, v + 1.1, WOOD_DARK);
    b.rod([D1 - 1, TOP, 0], [D1 - 1, TOP + 9, 0], 0.16, STEEL);
    const [gx, , gz] = b.P([D1 - 1, 0, 0]);
    out.glow.box(gx - 0.4, TOP + 9, gz - 0.4, gx + 0.4, TOP + 9.8, gz + 0.4, col('#ff3a22'));
  });

  // the way up: an earth bank, then steel legs, over the shore and on across the water, two tracks on the deck
  const n = Math.round((D0 - RAMP0) / BENT);
  for (let k = 0; k < n; k++) {
    const u0 = RAMP0 + (k * (D0 - RAMP0)) / n, u1 = RAMP0 + ((k + 1) * (D0 - RAMP0)) / n, y0 = railY(u0), y1 = railY(u1);
    add((u0 + u1) / 2, 0, (b, out, q) => {
      if (y1 < BANK) {
        // the bank: grassy sides sloping down to the yard
        for (const s of [-1, 1]) b.quad([u0, y0, s * 5], [u1, y1, s * 5], [u1, QY, s * (5 + (y1 - QY) * 1.3)], [u0, QY, s * (5 + (y0 - QY) * 1.3)], EARTH, [0, 1, s]);
        if (railY(u1 + BENT) >= BANK) b.quad([u1, QY, -14], [u1, QY, 14], [u1, y1, 5], [u1, y1, -5], shade(STONE, 0.75), [1, 0, 0]); // (its end, faced in stone)
      } else {
        for (const s of [-1, 1]) {
          b.quad([u0, y0 - 1.2, s * 5], [u1, y1 - 1.2, s * 5], [u1, y1, s * 5], [u0, y0, s * 5], STEEL, [0, 0, s]);
          b.rod([u0, y0 + 1.1, s * 5], [u1, y1 + 1.1, s * 5], 0.05, STEEL);
        }
        b.quad([u0, y0 - 1.2, -5], [u1, y1 - 1.2, -5], [u1, y1 - 1.2, 5], [u0, y0 - 1.2, 5], shade(STEEL, 0.7), [0, -1, 0]);
        // the legs under it (over the water, on footings: the same ones as in the sdf)
      }
      b.quad([u0, y0, -5], [u1, y1, -5], [u1, y1, 5], [u0, y0, 5], DECK, [0, 1, 0]);
      if (q) for (const v of [-2.2, 2.2]) for (const g of [-0.72, 0.72]) b.quad([u0, y0 + 0.12, v + g - 0.07], [u1, y1 + 0.12, v + g - 0.07], [u1, y1 + 0.12, v + g + 0.07], [u0, y0 + 0.12, v + g + 0.07], RAIL, [0, 1, 0]);
      if (k % 3 === 1 && y1 >= BANK) for (const s of [-1, 1]) { b.rod([u0, y0, s * 5], [u0, y0 + 4.6, s * 5], 0.08, IRON); b.glow(out, u0, y0 + 4.7, s * 5, 0.28); }
    });
  }
  const legs = (u, foot) => add(u, 0, (b) => {
    const y = railY(u) - 1.2;
    if (foot < 0) b.box(u - 1.2, -2.5, -6, u + 1.2, 2, 6, shade(STONE, 0.75), { top: STONE });
    const y0 = foot < 0 ? 2 : foot;
    for (const s of [-1, 1]) {
      b.rod([u, y0, s * 5.4], [u, y, s * 3.6], 0.32, STEEL);
      b.rod([u, y0 + 0.4, s * 5.2], [u, y - 0.4, -s * 3.6], 0.13, STEEL);
    }
    if (y - y0 > 9) b.rod([u, (y + y0) / 2, -4.5], [u, (y + y0) / 2, 4.5], 0.16, STEEL);
  });
  for (let u = L1 - BENT; railY(u) >= BANK; u -= BENT) legs(u, QY);
  for (let k = 1; k <= Math.floor((D0 - L1) / BENT); k++) legs(L1 + k * BENT, -1);

  // the shore: cinder and gravel in tiles, a stone quay round it
  const nu = 8, nv = 9, du = (L1 - L0) / nu, dv = (2 * LV) / nv;
  for (let a = 0; a < nu; a++) for (let c = 0; c < nv; c++) {
    const u0 = L0 + a * du, u1 = u0 + du, v0 = -LV + c * dv, v1 = v0 + dv;
    add((u0 + u1) / 2, (v0 + v1) / 2, (b) => {
      const green = c === 0 || c === nv - 1 || a === 0;
      b.quad([u0, QY, v0], [u1, QY, v0], [u1, QY, v1], [u0, QY, v1], green ? shade(EARTH, 0.95 + hash(a, c, 9924) * 0.06) : shade(CINDER, 0.96 + hash(a, c, 9924) * 0.08), [0, 1, 0]);
      const face = (p, q, nrm) => {
        for (const [ya, yb, C] of [[-2.5, 0, ALGAE], [0, QY - 0.3, shade(BRICK, 0.9)], [QY - 0.3, QY, STONE]]) b.quad([p[0], ya, p[1]], [q[0], ya, q[1]], [q[0], yb, q[1]], [p[0], yb, p[1]], C, nrm);
      };
      if (a === 0) face([u0, v0], [u0, v1], [-1, 0, 0]);
      if (a === nu - 1) face([u1, v0], [u1, v1], [1, 0, 0]);
      if (c === 0) face([u0, v0], [u1, v0], [0, 0, -1]);
      if (c === nv - 1) face([u0, v1], [u1, v1], [0, 0, 1]);
    });
  }
  // the heaps of ore
  HEAPS.forEach(([u, v, R], k) => add(u, v, (b) => {
    b.cone(u, v, QY, QY + R * 0.42, R, 3, 14, shade(ORE, 0.95 + (k % 3) * 0.05), { top: ORE });
    b.cone(u + R * 0.7, v + (k % 2 ? 6 : -6), QY, QY + R * 0.26, R * 0.62, 1.5, 12, shade(ORE, 0.88));
  }));
  // two sidings with a string of ore cars on one
  for (let u0 = L0 + 40; u0 < L1 - 30; u0 += 40) for (const v of [-38, -46]) add(u0 + 20, v, (b, _out, q) => {
    b.box(u0, QY, v - 1.4, u0 + 40, QY + 0.08, v + 1.4, shade(CINDER, 0.8), { noEnds: true, noSides: true });
    for (const g of [-0.72, 0.72]) b.box(u0, QY, v + g - 0.06, u0 + 40, QY + 0.22, v + g + 0.06, RAIL, { noEnds: true });
    if (v === -38 && u0 > -330 && u0 < -180) for (let c = 0; c < 4; c++) oreCar(b, u0 + c * 10 + 5, QY + 0.2, v, q);
  });
  // the engine shed: brick, three arched doors toward the dock, a tiled roof with a lantern along the ridge
  add(-250, -92, (b, out) => {
    b.box(-280, QY, -106, -220, 10, -78, BRICK, { noTop: true });
    b.box(-281, 9.6, -107, -219, 10.3, -77, TRIM, { noTop: true });
    for (const s of [-1, 1]) b.quad([-281, 10.2, -92 + s * 15.5], [-219, 10.2, -92 + s * 15.5], [-219, 16.5, -92], [-281, 16.5, -92], s < 0 ? TILE : shade(TILE, 0.9), [0, 1, s * 0.4]);
    for (const [u, s] of [[-280, -1], [-220, 1]]) b.tri([u, 10, -106], [u, 10, -78], [u, 16.3, -92], BRICK, [s, 0, 0]);
    for (const v of [-101, -92, -83]) { b.box(-219.95, QY, v - 2.6, -219.7, 6.6, v + 2.6, DARK); b.box(-219.9, 6.6, v - 3, -219.6, 7.4, v + 3, TRIM); }
    for (let u = -272; u < -224; u += 9) for (const s of [-1, 1]) b.box(u - 1.6, 3.6, -92 + s * 14.15 - 0.1, u + 1.6, 7.6, -92 + s * 14.15 + 0.1, GLASS);
    b.glow(out, -219, 8.6, -92, 0.3);
  });
  // the office by the water, with a clock, and the water tower
  add(-112, -70, (b, out) => {
    b.box(-124, QY, -80, -100, 9.5, -62, col('#d8c39c'), { noTop: true });
    b.box(-124.6, 9.2, -80.6, -99.4, 9.9, -61.4, TRIM);
    for (const [v0, v1, s] of [[-80.8, -71, -1], [-61.2, -71, 1]]) b.quad([-125, 9.8, v0], [-99, 9.8, v0], [-103, 13.4, v1], [-121, 13.4, v1], TILE, [0, 1, s]);
    for (const [u0, u1, s] of [[-125, -121, -1], [-99, -103, 1]]) b.tri([u0, 9.8, -80.8], [u0, 9.8, -61.2], [u1, 13.4, -71], shade(TILE, 0.9), [s, 1, 0]);
    for (const y of [3, 6.4]) for (const v of [-77, -71, -65]) b.box(-100.1, y, v - 0.9, -99.8, y + 2, v + 0.9, GLASS);
    b.box(-100, QY, -72, -99.75, QY + 2.4, -70, GREEN);
    b.glow(out, -99.3, 5.6, -71, 0.25);
  });
  add(-150, 62, (b) => {
    for (const [du1, dv1] of [[-3, -3], [3, -3], [3, 3], [-3, 3]]) b.rod([-150 + du1, QY, 62 + dv1], [-150 + du1 * 0.8, 13, 62 + dv1 * 0.8], 0.22, STEEL);
    b.cone(-150, 62, 13, 20, 4.4, 4.4, 14, RUST2, { top: RUST });
    b.cone(-150, 62, 20, 22.4, 4.8, 0.3, 14, shade(GREEN, 1.1));
  });
  // lamps along the quay, bollards, and people about
  for (let v = -LV + 20; v < LV; v += 30) if (Math.abs(v) > 12) add(L1 - 3, v, (b, out) => {
    b.rod([L1 - 3, QY, v], [L1 - 3, QY + 4.2, v], 0.09, IRON);
    b.glow(out, L1 - 3, QY + 4.4, v, 0.24);
    b.cone(L1 - 1.4, v + 8, QY, QY + 0.8, 0.3, 0.24, 8, IRON);
  });
  for (const s of [-1, 1]) add(L1 - 10, s * 100, (b, out) => {
    const a = b.P([L1 - 6, 0, s * 20]), c = b.P([L1 - 6, 0, s * (LV - 20)]);
    out.walkPaths.push({ type: 'line', a: [a[0], a[2]], b: [c[0], c[2]], y: QY });
  });
  // firs along the back and the sides
  for (let k = 0; k < 90; k++) {
    const e = hash(k, r.I, 9921), f = hash(k, r.J, 9922), g = hash(k, 3, 9923);
    const [u, v] = k % 3 === 0 ? [L0 + 8 + e * 34, -LV + 8 + f * (2 * LV - 16)] : [L0 + 10 + e * (L1 - L0 - 70), (k % 3 === 1 ? 1 : -1) * (LV - 8 - f * 36)];
    if (Math.abs(v) < 16) continue; // (the ramp's foot)
    add(u, v, (b, out) => { const [x, , z] = b.P([u, 0, v]); conifer(out.plain, x, z, QY, 0.5 + g * 0.8, k % 4); });
  }
  return T;
}

/** an ore car (10 m), full, on rails at height y: here on the siding, and the moving train's (life/oreDockLife.js) */
export function oreCar(b, u, y, v, fine = 1) {
  b.box(u - 4.2, y + 0.9, v - 1.5, u + 4.2, y + 3.3, v + 1.5, RUST, { top: ORE });
  b.quad([u - 3.8, y + 3.3, v - 1.3], [u + 3.8, y + 3.3, v - 1.3], [u + 2.6, y + 4, v], [u - 2.6, y + 4, v], ORE, [0, 1, -0.6]);
  b.quad([u - 3.8, y + 3.3, v + 1.3], [u + 3.8, y + 3.3, v + 1.3], [u + 2.6, y + 4, v], [u - 2.6, y + 4, v], shade(ORE, 0.9), [0, 1, 0.6]);
  if (!fine) return;
  for (const e of [-3, 3]) b.box(u + e - 0.9, y, v - 0.9, u + e + 0.9, y + 0.9, v + 0.9, DARK);
  for (const m of [-2.1, 0, 2.1]) for (const s of [-1, 1]) b.box(u + m - 0.1, y + 0.9, v + s * 1.55 - 0.06, u + m + 0.1, y + 3.3, v + s * 1.55 + 0.06, STEEL);
}
