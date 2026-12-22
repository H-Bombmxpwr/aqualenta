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
      // the portico: six columns and a pediment on the river front
      const b = out.plain;
      for (let k = 0; k < 6; k++) {
        const [cx, cz] = at(t - 7 + k * 2.8, off - sg * (hd + 3));
        b.cyl(cx, cz, y, y + 9, 0.45, 0.4, 8, STONE);
      }
      const [a1, a2] = [at(t - 8.5, off - sg * (hd + 3.6)), at(t + 8.5, off - sg * (hd + 3.6))];
      const [m1] = [at(t, off - sg * (hd + 3.6))];
      b.box(Math.min(a1[0], a2[0]) - 0.1, y + 9, Math.min(a1[1], a2[1]) - 0.1, Math.max(a1[0], a2[0]) + 0.1, y + 10, Math.max(a1[1], a2[1]) + 0.1, STONE);
      b.tri([a1[0], y + 10, a1[1]], [a2[0], y + 10, a2[1]], [m1[0], y + 13, m1[1]], STONE, [nx, 0, nz]);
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
export { coords as riverCoords, halfWidth as riverHalfWidth, LOCK_HL, LOCK_HW, HW as RIVER_HW };
