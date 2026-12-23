// The river with locks (after the Brenta): a broad flat island of farmland in
// its own lagoon, crossed shore to shore by a slow river. Grassy levees, rows
// of poplars, fields in strips, Palladian villas facing the water with their
// porticoes, and on the river two locks and two swing bridges.
//
// The locks and bridges really work (regions/riverWorks.js runs them): a lock's
// gates are shut until you come up to one, then the keeper swings it open,
// shuts it behind you, fills the chamber and opens the far gate; a swing
// bridge turns aside as you come. While shut they block the river: their
// state (MOVING) feeds this region's distance field.
import { hash, rngFrom, vnoise } from '../../core/rng.js';
import { terrainCell, buildPlanned, rngFor, quaySlab, poplar, clamp, smooth, wobble, boxSdf,
  col, shade, mix, GRASS, GRASS2, SAND, SAND_WET, STONE, GLOW } from './kit.js';

export const MOVING = new Map(); // gate / bridge id -> how open (0 shut .. 1 open)
const HW = 12; // the river's half width
const LOCK_HL = 26, LOCK_HW = 4.5; // a lock chamber: half length, half width
const WHEAT = col('#cdb56a'), FIELD2 = col('#9aa65a'), LEVEE = col('#8fa04e'), PATH = col('#c9b98f');
const VILLA = ['#f1ece0', '#efe2c6', '#f2e8d8', '#e9d9b8'].map(col);

// the river's centre line: along t, across = amp sin(k t + ph)
export function riverAt(r, t) {
  const c = r.amp * Math.sin(t * r.k + r.ph), sl = r.amp * r.k * Math.cos(t * r.k + r.ph);
  const n = Math.hypot(1, sl);
  return { x: r.cx + r.dx * t - r.dz * c, z: r.cz + r.dz * t + r.dx * c, tx: (r.dx - r.dz * sl) / n, tz: (r.dz + r.dx * sl) / n };
}
function coords(r, gx, gz) {
  const ax = gx - r.cx, az = gz - r.cz;
  const t = ax * r.dx + az * r.dz, a = -ax * r.dz + az * r.dx;
  const off = a - r.amp * Math.sin(t * r.k + r.ph);
  const sl = r.amp * r.k * Math.cos(t * r.k + r.ph);
  return { t, across: off / Math.hypot(1, sl) };
}
function halfWidth(r, t) {
  let w = HW;
  for (const tk of r.locks) {
    const d = Math.abs(t - tk);
    if (d < LOCK_HL + 18) w = Math.min(w, d < LOCK_HL ? LOCK_HW : LOCK_HW + (HW - LOCK_HW) * smooth((d - LOCK_HL) / 18));
  }
  return w;
}
function shore(r, gx, gz) {
  const dx = gx - r.cx, dz = gz - r.cz, th = Math.atan2(dz, dx);
  return (Math.hypot(dx, dz) - r.R * wobble(th, 0.08, 9930 + (r.I & 7))) * 0.9;
}
function sdf(r, gx, gz) {
  const s = shore(r, gx, gz);
  if (s > 60) return s;
  const { t, across } = coords(r, gx, gz);
  let d = Math.max(s, -(Math.abs(across) - halfWidth(r, t)));
  // shut gates and bridges are walls across the river
  r.locks.forEach((tk, k) => {
    for (const end of [-1, 1]) {
      if ((MOVING.get(`${r.id}:L${k}${end}`) || 0) > 0.85) continue;
      d = Math.min(d, boxSdf(t - (tk + end * LOCK_HL), across, 0.5, LOCK_HW + 1));
    }
  });
  r.bridges.forEach((tb, k) => {
    if ((MOVING.get(`${r.id}:B${k}`) || 0) > 0.85) return;
    d = Math.min(d, boxSdf(t - tb, across, 2.6, HW + 2));
  });
  return d;
}
function height(r, gx, gz) {
  const s = shore(r, gx, gz);
  if (s > 40) return Math.max(-2.5, -0.2 - s * 0.08);
  const { t, across } = coords(r, gx, gz);
  const e = Math.abs(across) - halfWidth(r, t); // m from the water's edge
  // the shelf round the island; the river runs out through it in its own channel (no sandbar across the mouth)
  if (s > -2) return Math.min(Math.max(-2.5, -0.2 - s * 0.08), e < 0 ? Math.max(-3, -0.8 + e * 0.3) : -0.8 + e * 0.33);
  if (e < 0) return Math.max(-3, -0.8 + e * 0.3);
  // the levee, then down to the fields
  const levee = 2.7, plain = 1.6 + vnoise(gx / 160, gz / 160, 9931) * 0.5;
  let h = e < 3 ? 0.2 + (levee - 0.2) * (e / 3) : e < 14 ? levee : e < 30 ? levee + (plain - levee) * smooth((e - 14) / 16) : plain;
  // the beach round the island's edge
  h = Math.min(h, 0.3 - s * 0.05);
  return h;
}

export default {
  kind: 'riverLocks', type: 'lagoon', label: 'River & locks', group: 'Shores',
  names: ['Riviera del Brenta', 'Riviera di Mira', 'Naviglio di Stra', 'Riviera di Dolo', 'Canale di Oriago', 'Naviglio del Sile'],
  size: (h) => { const R = 760 + h(3) * 200; return { ext: R + 300 }; },
  make(r) {
    r.R = r.ext - 300;
    r.dx = Math.cos(r.yaw); r.dz = Math.sin(r.yaw);
    r.amp = 30 + r.h(4) * 40; r.k = (Math.PI * 2) / (950 + r.h(5) * 500); r.ph = r.h(6) * 6.28;
    r.locks = [-0.36 * r.R, 0.34 * r.R];
    r.bridges = [0.02 * r.R, 0.66 * r.R];
  },
  sdf,
  height, // (its ground, above and below the water: the seabed under its shores, world/below/shore.js)
  blocksEdge(r, gx, gz) { return shore(r, gx, gz) < 30; },
  build(out, r, ci, cj, quality, building) {
    terrainCell(out, ci, cj, quality, (x, z) => height(r, x, z), (x, y, z, slope) => {
      if (y < 0.1) return SAND_WET;
      if (y < 0.5) return shore(r, x, z) > -25 ? SAND : mix(LEVEE, SAND_WET, 0.4);
      if (y > 2.3) return shade(LEVEE, 0.95 + 0.1 * ((vnoise(x / 4, z / 4, 9932) + 1) / 2));
      // fields in strips across the land, each its own crop
      const { t, across } = coords(r, x, z);
      const strip = Math.floor(t / 42), side = across > 0 ? 1 : 0;
      const k = hash(strip, side, r.I * 7 + 9933);
      const c = k < 0.35 ? WHEAT : k < 0.65 ? FIELD2 : mix(GRASS, GRASS2, k);
      return shade(c, 0.93 + 0.12 * ((vnoise(x / 6, z / 6, 9934) + 1) / 2));
    }, 12);
    buildPlanned(out, r, () => plan(r), ci, cj, quality, building);
  },
  spots(r) {
    // on the river below the first lock, looking upstream at it; then by the second
    const out = [];
    for (const [tk, back] of [[r.locks[0], -110], [r.locks[1], -110], [r.bridges[0], -90]]) {
      const p = riverAt(r, tk + back), q = riverAt(r, tk);
      out.push({ g: [p.x, p.z], look: [q.x, q.z] });
    }
    return out;
  },
};

function plan(r) {
  const T = [];
  const at = (t, across) => { const p = riverAt(r, t); return [p.x - p.tz * across, p.z + p.tx * across, p]; };
  // lock chambers: stone walls both sides, a keeper's house, steps
  r.locks.forEach((tk, k) => {
    for (const sg of [-1, 1]) for (let s = -2; s < 2; s++) {
      const tm = tk + (s + 0.5) * (LOCK_HL / 2);
      const [x, z, p] = at(tm, sg * (LOCK_HW + 3));
      T.push({ x, z, build(out) { quaySlab(out.plain, x, z, p.tx, p.tz, LOCK_HL / 4 + 0.1, 3, 2.75, STONE); } });
    }
    const [hx, hz, p] = at(tk, -(LOCK_HW + 16));
    T.push({ x: hx, z: hz, build(out, quality, building) {
      const rng = rngFor(r, 300 + k);
      const C = [[-5, -4], [5, -4], [5, 4], [-5, 4]].map(([a, b]) => at(tk + a, -(LOCK_HW + 16) + b).slice(0, 2));
      building(out, rng, [C[3], C[2], C[1], C[0]], [-p.tz, p.tx], { base: 2.7, frontDetails: true, quality, floors: 2, style: 3, color: col('#e8cf9f') });
      out.glow.box(hx - 0.2, 6.6, hz - 0.2, hx + 0.2, 6.9, hz + 0.2, GLOW);
    } });
  });
  // the swing bridges' fixed abutments on both banks (the decks swing: riverWorks.js)
  r.bridges.forEach((tb) => {
    for (const sg of [-1, 1]) {
      const [x, z, p] = at(tb, sg * (HW + 4));
      T.push({ x, z, build(out) { quaySlab(out.plain, x, z, p.tx, p.tz, 4, 4, 2.75, STONE); } });
      // the road away from the bridge
      for (let k = 1; k <= 5; k++) {
        const [rx, rz] = at(tb, sg * (HW + 8 + k * 12));
        T.push({ x: rx, z: rz, build(out) { out.plain.obox(rx, rz, -p.tz, p.tx, 6.2, 2.6, 1.8, 2.75, PATH); } });
      }
    }
  });
  // poplars along the levees, skipping the locks and bridges
  for (let t = -r.R * 0.95; t < r.R * 0.95; t += 16) {
    if (r.locks.some((tk) => Math.abs(t - tk) < 60) || r.bridges.some((tb) => Math.abs(t - tb) < 30)) continue;
    for (const sg of [-1, 1]) {
      if (hash(Math.round(t), sg, r.I * 7 + 9935) < 0.25) continue;
      const [x, z] = at(t, sg * (HW + 9));
      if (shore(r, x, z) > -20) continue;
      T.push({ x, z, build(out) { poplar(out.plain, x, z, height(r, x, z), hash(Math.round(t), sg, 9936)); } });
    }
  }
  farms(r, T);
  // villas facing the river, a portico of columns and a pediment, gardens in front
  for (let t = -r.R * 0.8, i = 0; t < r.R * 0.8; t += 95, i++) {
    if (r.locks.some((tk) => Math.abs(t - tk) < 70) || r.bridges.some((tb) => Math.abs(t - tb) < 40)) continue;
    const sg = i % 2 ? 1 : -1, rng = rngFor(r, 500 + i);
    if (rng() < 0.25) continue;
    const off = sg * (HW + 46);
    const [x, z, p] = at(t, off);
    if (shore(r, x, z) > -40) continue;
    T.push({ x, z, build(out, quality, building) {
      const hw = 11 + rng() * 4, hd = 8;
      const nx = -p.tz * -sg, nz = p.tx * -sg; // facing the river
      const C = [[-hw, hd], [hw, hd], [hw, -hd], [-hw, -hd]].map(([a, b]) => at(t + a, off - sg * b).slice(0, 2)); // the front (c0 -> c1) on the river side
      const y = height(r, x, z);
      building(out, rng, C, [nx, nz], { base: y, frontDetails: true, quality, floors: 3, style: 1, color: VILLA[Math.floor(rng() * VILLA.length)], roof: 'balustrade', deepCornice: true });
      // the portico: a temple front on the river side (a stepped podium, six columns with bases and capitals,
      // an entablature, and a pediment roofed in tiles), built square to the front wall in its own frame
      const b = out.plain;
      {
        const [fx, fz] = at(t, off - sg * hd);
        const ox = at(t, off - sg * (hd + 1))[0] - fx, oz = at(t, off - sg * (hd + 1))[1] - fz, ol = Math.hypot(ox, oz) || 1;
        b.withPlacement(fx, y, fz, Math.atan2(ox / ol, oz / ol), () => portico(b));
      }
      // the garden: clipped hedges down to the river, a pair of statues
      for (const sx of [-1, 1]) {
        const [gx, gz] = at(t + sx * 6, off - sg * (hd + 14));
        b.box(gx - 1.6, y, gz - 1.6, gx + 1.6, y + 1.1, gz + 1.6, col('#3f5a30'));
        const [sx2, sz2] = at(t + sx * 3, off - sg * (hd + 22));
        b.cyl(sx2, sz2, y, y + 1.2, 0.4, 0.4, 6, STONE);
        b.cyl(sx2, sz2, y + 1.2, y + 2.6, 0.22, 0.12, 6, col('#efe8da'));
      }
    } });
  }
  return T;
}
const PORTICO_ROOF = col('#a4553a'), TYMPANUM = col('#e2d9c6'), CAP = col('#f3eee2');
/** a Palladian portico in local space: the front wall at z = 0, the river toward +z, the ground at y = 0 */
function portico(b) {
  const W = 8.8, D = 5.6, P = 1.1, COL_TOP = 8.9, ENT = 1.3, RIDGE = 3.0;
  // the podium and its steps down to the garden
  b.box(-W, 0, -0.3, W, P, D, STONE, { top: shade(STONE, 0.95) });
  for (let k = 0; k < 3; k++) b.box(-W * 0.55, 0, D + k * 0.45, W * 0.55, P - (k + 1) * (P / 3.4), D + (k + 1) * 0.45, shade(STONE, 0.97 - k * 0.02));
  // six columns: a square base, a tapering shaft, a capital and abacus
  for (let k = 0; k < 6; k++) {
    const cx = -W + 1.1 + k * ((2 * W - 2.2) / 5), cz = D - 0.9;
    b.box(cx - 0.6, P, cz - 0.6, cx + 0.6, P + 0.35, cz + 0.6, STONE);
    b.cyl(cx, cz, P + 0.35, COL_TOP - 0.55, 0.46, 0.38, 12, STONE, { noTop: true });
    b.cyl(cx, cz, COL_TOP - 0.55, COL_TOP - 0.25, 0.4, 0.58, 12, CAP, { noTop: true });
    b.box(cx - 0.64, COL_TOP - 0.25, cz - 0.64, cx + 0.64, COL_TOP, cz + 0.64, CAP);
  }
  // pilasters against the wall behind the end columns
  for (const sx of [-1, 1]) b.box(sx * (W - 1.1) - 0.5, P, -0.05, sx * (W - 1.1) + 0.5, COL_TOP, 0.25, CAP, { noTop: true });
  // the entablature (architrave, frieze, cornice), with a coffered-looking ceiling under it
  b.box(-W, COL_TOP, -0.3, W, COL_TOP + ENT * 0.55, D, STONE, { bottom: true, top: shade(STONE, 0.9) });
  b.box(-W - 0.3, COL_TOP + ENT * 0.55, -0.3, W + 0.3, COL_TOP + ENT, D + 0.3, CAP, { bottom: true });
  // the pediment: a triangular gable on the front, a tiled roof running back into the house
  const y0 = COL_TOP + ENT, y1 = y0 + RIDGE, e = W + 0.3, z0 = -0.3, z1 = D + 0.3;
  b.tri([-e, y0, z1], [e, y0, z1], [0, y1, z1], TYMPANUM, [0, 0, 1]);
  b.tri([-e, y0, z0], [e, y0, z0], [0, y1, z0], TYMPANUM, [0, 0, -1]);
  for (const sx of [-1, 1]) {
    b.quad([sx * (e + 0.25), y0 - 0.12, z0], [sx * (e + 0.25), y0 - 0.12, z1 + 0.35], [0, y1 + 0.18, z1 + 0.35], [0, y1 + 0.18, z0], PORTICO_ROOF, [sx * RIDGE, e, 0]);
    // the raking cornice along each sloping edge
    b.rod([sx * (e + 0.2), y0 + 0.05, z1 + 0.2], [0, y1 + 0.12, z1 + 0.2], 0.2, CAP);
  }
  b.box(-0.35, y1 - 0.1, z0, 0.35, y1 + 0.35, z1 + 0.4, shade(PORTICO_ROOF, 0.85)); // the ridge
  // a round window (oculus) in the tympanum
  b.box(-0.5, y0 + RIDGE * 0.22, z1 + 0.01, 0.5, y0 + RIDGE * 0.5, z1 + 0.06, col('#3b4a58'), { noTop: true });
}

// ---- the fields: crops on the strips the ground is painted in (the same strip, the same crop), and a
// farmhouse here and there. A patch is a strip's width (42 m along the river) by 40 m across; rows run across.
const STRIP = 42, PATCH = 40;
const CORN = col('#5f8a3a'), CORN_TOP = col('#c9b66a'), VINE = col('#3f6a2e'), POST = col('#7a6248'), BALE = col('#d9c27a');
const TRUNK = col('#6b5440'), LEAF = col('#5a8a3c'), LEAF2 = col('#6f9a45'), FRUIT = col('#d8642e'), HAY = col('#cdb36a');
const FARM = ['#e8cf9f', '#e6c08e', '#efd9b0'].map(col);

/** what a strip grows (as terrainCell paints it): 'wheat', 'green' (vines or maize) or 'grass' (an orchard or pasture) */
function cropOf(r, strip, side) {
  const k = hash(strip, side, r.I * 7 + 9933);
  return k < 0.35 ? 'wheat' : k < 0.65 ? 'green' : 'grass';
}

/** a point on the fields: t along the river's straight axis, across from the river's line (as coords() gives
 *  them), and the across direction there, which is the same everywhere, so rows keep to their strips */
function fieldAt(r, t, across) {
  const a = across + r.amp * Math.sin(t * r.k + r.ph);
  return [r.cx + r.dx * t - r.dz * a, r.cz + r.dz * t + r.dx * a, { tx: r.dx, tz: r.dz }];
}

function farms(r, T) {
  const at = (t, across) => fieldAt(r, t, across);
  const start = HW + 34; // (past the levee and the poplars)
  const villaSlot = (t, sg, across) => {
    // the villas stand every 95 m, alternate sides, out to about HW + 80, with their gardens
    for (let tv = -r.R * 0.8, i = 0; tv < r.R * 0.8; tv += 95, i++) if ((i % 2 ? 1 : -1) === sg && Math.abs(t - tv) < 34 && across < HW + 84) return true;
    return false;
  };
  for (let s0 = Math.floor(-r.R / STRIP); s0 * STRIP < r.R; s0++) {
    for (const sg of [-1, 1]) {
      const side = sg > 0 ? 1 : 0, crop = cropOf(r, s0, side);
      const tc = s0 * STRIP + STRIP / 2;
      const vineyard = hash(s0, side, r.I * 7 + 9940) < 0.5, orchard = hash(s0, side, r.I * 7 + 9941) < 0.5;
      const farmAt = hash(s0, side, r.I * 7 + 9942) < 0.22 ? Math.floor(2 + hash(s0, side, 9943) * 6) : -1; // which patch holds the farmhouse
      for (let k = 0; ; k++) {
        const ac = start + k * PATCH + PATCH / 2;
        const [x, z, p] = at(tc, sg * ac);
        if (shore(r, x, z) > -22 || k > 40) break;
        if (villaSlot(tc, sg, ac)) continue;
        if (k === farmAt) { T.push({ x, z, build(out, quality, building) { farmhouse(out, r, at, tc, sg * ac, sg, p, building, quality); } }); continue; }
        T.push({ x, z, build(out, quality) { patch(out.plain, r, at, s0, sg, ac, crop, vineyard, orchard, quality); } });
      }
    }
  }
}

function patch(b, r, at, s0, sg, ac, crop, vineyard, orchard, quality) {
  const t0 = s0 * STRIP + 2.5, t1 = s0 * STRIP + STRIP - 2.5; // (a track between strips)
  const nearRoad = (t) => r.bridges.some((tb) => Math.abs(t - tb) < 6) || r.locks.some((tk) => Math.abs(t - tk) < 8);
  const lo = quality === 0 ? 2 : 1; // (Low: every other row)
  const row = (t, w, h0, h1, c, top) => {
    if (nearRoad(t)) return;
    const [x, z, p] = at(t, sg * ac);
    const ends = [at(t, sg * (ac - PATCH / 2 + 2)), at(t, sg * (ac + PATCH / 2 - 2))];
    if (ends.some(([ex, ez]) => shore(r, ex, ez) > -14)) return;
    const y = height(r, x, z);
    b.obox(x, z, -p.tz, p.tx, PATCH / 2 - 2, w / 2, y - 0.25, y + h1 - h0, c, top ? { top } : undefined);
  };
  const hv = (a, k) => hash(s0 * 31 + a, Math.round(ac) + k, r.I * 7 + 9950);
  if (crop === 'wheat') {
    const tone = shade(WHEAT, 0.92 + hv(0, 0) * 0.12);
    for (let i = 0, t = t0; t < t1; t += 2.1 * lo, i++) row(t, 1.2, 0, 0.75, tone, shade(tone, 1.08));
    // a few round bales where it's been cut
    if (hv(1, 0) < 0.45) for (let i = 0; i < 3; i++) {
      const [x, z] = at(t0 + 4 + hv(2, i) * (t1 - t0 - 8), sg * (ac - 14 + hv(3, i) * 28));
      const y = height(r, x, z);
      b.cyl(x, z, y - 0.1, y + 1.3, 0.75, 0.75, 8, BALE, { top: shade(BALE, 0.88) });
    }
  } else if (crop === 'green' && vineyard) {
    // vines on wires between posts: a leafy hedge on a row of posts
    for (let t = t0 + 1; t < t1; t += 3 * lo) {
      row(t, 0.7, 0, 1.6, VINE, shade(VINE, 1.15));
      for (let a = -PATCH / 2 + 3; a <= PATCH / 2 - 3; a += 8) {
        const [x, z] = at(t, sg * (ac + a));
        if (shore(r, x, z) > -14 || nearRoad(t)) continue;
        const y = height(r, x, z);
        b.cyl(x, z, y - 0.2, y + 1.9, 0.07, 0.07, 4, POST);
      }
    }
  } else if (crop === 'green') {
    // maize: tall green rows, the tassels gold on top
    for (let t = t0; t < t1; t += 1.7 * lo) row(t, 0.8, 0, 2.3, CORN, CORN_TOP);
  } else if (orchard) {
    // fruit trees in a grid, a few oranges showing
    for (let t = t0 + 2; t < t1; t += 6.5 * lo) for (let a = -PATCH / 2 + 3.5; a < PATCH / 2 - 2; a += 6.5) {
      if (nearRoad(t)) continue;
      const [x, z] = at(t, sg * (ac + a));
      if (shore(r, x, z) > -14) continue;
      const y = height(r, x, z), s = 0.85 + hv(4, Math.round(a)) * 0.3;
      b.cyl(x, z, y - 0.2, y + 1.3 * s, 0.16, 0.13, 5, TRUNK);
      b.cyl(x, z, y + 1.1 * s, y + 2.4 * s, 1.3 * s, 1.5 * s, 7, LEAF, { noTop: true });
      b.cyl(x, z, y + 2.4 * s, y + 3.4 * s, 1.5 * s, 0.4 * s, 7, LEAF2);
      if (quality > 0 && hv(5, Math.round(a)) < 0.5) b.box(x + 1.2 * s, y + 1.9 * s, z - 0.15, x + 1.5 * s, y + 2.2 * s, z + 0.15, FRUIT);
    }
  } else {
    // pasture: haystacks with a pole up the middle, here and there
    for (let i = 0; i < 2 + Math.floor(hv(6, 0) * 3); i++) {
      const [x, z] = at(t0 + 4 + hv(7, i) * (t1 - t0 - 8), sg * (ac - 15 + hv(8, i) * 30));
      if (shore(r, x, z) > -14) continue;
      const y = height(r, x, z);
      b.cyl(x, z, y - 0.2, y + 1.6, 1.6, 1.4, 8, HAY, { noTop: true });
      b.cyl(x, z, y + 1.6, y + 3.2, 1.4, 0.15, 8, shade(HAY, 1.06));
      b.cyl(x, z, y + 3.1, y + 3.8, 0.06, 0.06, 4, POST);
    }
  }
}

/** a farmhouse in its patch, facing the river, with a barn beside it and a yard */
function farmhouse(out, r, at, t, off, sg, p, building, quality) {
  const rng = rngFor(r, 900 + Math.round(t) * 3 + (sg > 0 ? 1 : 0));
  const [x, z] = at(t, off);
  const y = height(r, x, z);
  const hw = 7 + rng() * 3, hd = 5.5;
  const nx = -p.tz * -sg, nz = p.tx * -sg;
  const C = [[-hw, hd], [hw, hd], [hw, -hd], [-hw, -hd]].map(([a, b]) => at(t + a, off - sg * b).slice(0, 2));
  building(out, rng, C, [nx, nz], { base: y, frontDetails: quality > 0, quality, floors: 2, style: 3, color: FARM[Math.floor(rng() * FARM.length)] });
  // the barn: a long low shed with a dark roof, open on the yard side
  const [bx, bz, bp] = at(t + hw + 9, off);
  const by = height(r, bx, bz);
  out.plain.obox(bx, bz, -bp.tz, bp.tx, 9, 4.5, by - 0.2, by + 4.2, col('#a8744c'), { top: col('#6a4a36') });
  // the yard: beaten earth in front, a stack of hay
  const [yx, yz] = at(t, off - sg * (hd + 7));
  out.plain.obox(yx, yz, -p.tz, p.tx, 6, hw + 6, y - 0.25, y + 0.05, PATH);
  out.plain.cyl(yx + 4, yz, y, y + 1.4, 1.2, 1.0, 8, HAY, { noTop: true });
  out.plain.cyl(yx + 4, yz, y + 1.4, y + 2.6, 1.0, 0.1, 8, shade(HAY, 1.06));
}

export { coords as riverCoords, halfWidth as riverHalfWidth, LOCK_HL, LOCK_HW, HW as RIVER_HW };
