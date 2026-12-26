// The abandoned islands: a scatter of small islands, long left to the
// brambles and the gulls. Each carries a ruin: a roofless monastery round its
// cloister with a broken bell tower, an octagonal fort (an ottagono) with
// embrasures, a long quarantine hospital (a lazzaretto) with its roof fallen
// in, a lone chapel. Rotten piles where the landing stages were.
import { hash, vnoise } from '../../core/rng.js';
import { islandHeight, shoreRadius } from '../islandLayout.js';
import { terrainCell, buildPlanned, rngFor, ruinWall, pile, col, shade, mix, SAND, SAND_WET, GRASS } from './kit.js';
import { cypress, umbrellaPine, olive } from '../islands.js';

const RUIN = col('#c9b79a'), RUIN_BRICK = col('#a5634a'), BRAMBLE = col('#4f5e34'), RUBBLE = col('#9a8f7c');
const KINDS = ['monastery', 'fort', 'lazzaretto', 'chapel', 'fort', 'monastery'];

function isles(r) {
  return r.isles;
}
function sdf(r, gx, gz) {
  let d = 1e3;
  for (const isl of r.isles) {
    const dx = gx - isl.cx, dz = gz - isl.cz, q = Math.hypot(dx, dz);
    if (q - isl.R * 1.3 > d) continue;
    d = Math.min(d, (q - shoreRadius(isl, Math.atan2(dz, dx))) * 0.9);
  }
  return d;
}
// The ground, worked out from the same shore the collisions use (sdf): the
// water's edge sits right on it, then a short steep shingle bank up past
// the reach of the ordinary tides, then the island's own rise inland. (A
// gentle beach put the waterline metres inside the collision line, and
// further still at high tide: you'd stop out in what looked like open water.)
function height(r, gx, gz) {
  let h = -3;
  for (const isl of r.isles) {
    const dx = gx - isl.cx, dz = gz - isl.cz, q = Math.hypot(dx, dz);
    if (q > isl.R * 1.5) continue;
    const e = shoreRadius(isl, Math.atan2(dz, dx)) - q; // m inland of the shore
    let v;
    if (e < 0) v = Math.max(-3, -0.2 + e * 0.18);
    else if (e < 3.5) v = 0.1 + e * 0.3;
    else v = Math.max(1.15, islandHeight(isl, gx, gz) + 0.6);
    h = Math.max(h, v);
  }
  return h;
}
const shoreDist = (r, gx, gz) => sdf(r, gx, gz) / 0.9; // m from the shore (- inland)

export default {
  kind: 'ruins', type: 'lagoon', label: 'Abandoned islands', group: 'Lagoon',
  water: 230, // the islands stand well apart: keep the water between them open
  names: ['Isole Perse', 'San Giacomo in Paludo', 'Isola del Lazzaretto', 'Poveglia Nuova', 'Sant\u2019Ariano', 'Isola dei Morti', 'San Secondo'],
  size: (h) => ({ ext: 800 + h(3) * 200 }),
  make(r) {
    r.isles = [];
    for (let k = 0; k < 24 && r.isles.length < 6; k++) {
      const g = (n) => hash(r.I * 7 + k, r.J, 9880 + n);
      const R = r.isles.length === 0 ? 70 + g(0) * 25 : 34 + g(0) * 34;
      const a = g(1) * 6.28, d = r.isles.length === 0 ? g(2) * 120 : 150 + g(2) * (r.ext * 0.62 - 150);
      const cx = r.cx + Math.cos(a) * d, cz = r.cz + Math.sin(a) * d;
      if (r.isles.some((o) => Math.hypot(o.cx - cx, o.cz - cz) < (o.R + R) * 1.3 + 70)) continue;
      r.isles.push({
        id: `${r.id}i${k}`, I: r.I * 7 + k, J: r.J, kind: 'small', R, cx, cz, peak: 1.6 + g(3) * 1.4, beach: 0.9,
        harm: [[0.1 * g(4), g(5) * 6.28], [0.07 * g(6), g(7) * 6.28], [0.05 * g(8), g(9) * 6.28]], hill2: null,
        ruin: KINDS[r.isles.length % KINDS.length], yaw: g(10) * 6.28,
      });
    }
  },
  sdf,
  build(out, r, ci, cj, quality) {
    terrainCell(out, ci, cj, quality, (x, z) => height(r, x, z), (x, y, z, slope) => {
      const e = -shoreDist(r, x, z);
      if (e < 0.6) return SAND_WET;
      if (e < 5) return SAND;
      const n = vnoise(x / 12, z / 12, 9881);
      return shade(n > 0.35 ? RUBBLE : mix(BRAMBLE, GRASS, (n + 1) / 2), 0.92 + 0.12 * ((vnoise(x / 3, z / 3, 9882) + 1) / 2));
    }, 20); // 3.6 m: fine enough to keep the bank (and so the shore) where the collisions put it
    buildPlanned(out, r, () => plan(r), ci, cj, quality);
  },
  spots(r) {
    return r.isles.slice(0, 3).map((isl) => {
      const a = isl.yaw + Math.PI, d = shoreRadius(isl, a) + 55;
      return { g: [isl.cx + Math.cos(a) * d, isl.cz + Math.sin(a) * d], look: [isl.cx, isl.cz] };
    });
  },
};

function plan(r) {
  const T = [];
  r.isles.forEach((isl, n) => {
    const H = (x, z) => height(r, x, z);
    const y0 = Math.max(0.5, H(isl.cx, isl.cz)) - 0.1;
    const c = Math.cos(isl.yaw), s = Math.sin(isl.yaw);
    const P = (u, v) => [isl.cx + u * c - v * s, isl.cz + u * s + v * c];
    const seed = r.I * 131 + r.J * 17 + n * 7;
    const add = (u, v, fn) => { const [x, z] = P(u, v); T.push({ x, z, build: (out) => fn(out, x, z) }); };
    // the island falls away from its centre (where y0 was measured): footings
    // carry everything down to the lowest ground beneath it, so nothing floats
    const low = (pts) => Math.min(...pts.map(([x, z]) => H(x, z)));
    const footing = (b, A, B, th, color) => {
      const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const n = Math.max(1, Math.ceil(len / 3));
      const dx = (B[0] - A[0]) / (len || 1), dz = (B[1] - A[1]) / (len || 1);
      for (let k = 0; k < n; k++) {
        const t0 = (k / n) * len, t1 = ((k + 1) / n) * len, tm = (t0 + t1) / 2;
        const g = low([[A[0] + dx * t0, A[1] + dz * t0], [A[0] + dx * tm, A[1] + dz * tm], [A[0] + dx * t1, A[1] + dz * t1]]);
        if (g < y0 - 0.35) b.obox(A[0] + dx * tm, A[1] + dz * tm, dx, dz, (t1 - t0) / 2 + 0.02, th / 2 + 0.05, g - 0.6, y0 - 0.3, color);
      }
    };
    const wall = (a, b, lo, hi, color, th = 0.9) => {
      const A = P(...a), B = P(...b), m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
      T.push({ x: m[0], z: m[1], build: (out) => {
        footing(out.plain, A, B, th, shade(color, 0.72));
        ruinWall(out.plain, A, B, y0, lo, hi, th, color, seed + a[0] * 3 + b[1]);
      } });
    };
    const ring = (x, z, R) => low([[x, z], ...Array.from({ length: 8 }, (_, k) => [x + Math.cos(k * 0.785) * R, z + Math.sin(k * 0.785) * R])]);
    const sz = Math.min(isl.R * 0.4, 26);
    if (isl.ruin === 'monastery') {
      // the cloister: four ranges round a square, the church along one side
      for (const [a, b] of [[[-sz, -sz], [sz, -sz]], [[sz, -sz], [sz, sz]], [[sz, sz], [-sz, sz]], [[-sz, sz], [-sz, -sz]]]) {
        wall(a, b, 1.2, 5.5, RUIN);
        wall([a[0] * 0.6, a[1] * 0.6], [b[0] * 0.6, b[1] * 0.6], 0.6, 3.2, RUIN, 0.6); // the cloister arcade
      }
      wall([-sz, sz + 12], [sz, sz + 12], 2.5, 8.5, RUIN_BRICK, 1.1);
      wall([-sz, sz], [-sz, sz + 12], 2, 7.5, RUIN_BRICK, 1.1);
      wall([sz, sz], [sz, sz + 12], 1.5, 6, RUIN_BRICK, 1.1);
      add(sz + 5, sz + 6, (out, x, z) => {
        // the broken campanile: a stump with a jagged top, a belfry opening, ivy up one side
        const B = out.plain;
        B.box(x - 3.2, Math.min(y0, ring(x, z, 3.2)) - 0.6, z - 3.2, x + 3.2, y0 + 1.2, z + 3.2, shade(RUIN, 0.8));
        B.box(x - 2.8, y0 + 1.2, z - 2.8, x + 2.8, y0 + 11, z + 2.8, RUIN_BRICK);
        B.box(x - 2.8, y0 + 11, z - 2.8, x - 0.6, y0 + 13.5, z + 2.8, RUIN_BRICK);
        B.box(x - 0.6, y0 + 11, z - 2.8, x + 2.8, y0 + 12.2, z - 1.4, RUIN_BRICK);
        B.box(x - 2.86, y0 + 8, z - 0.7, x - 2.8, y0 + 10.2, z + 0.7, col('#2a211b'), { noTop: true });
        B.box(x + 2.8, y0 + 1.5, z - 1.8, x + 2.92, y0 + 9.5, z + 0.6, col('#3d5a2a'));
        out.obstacles.push({ g: [x, z], r: 3.5, a: 'stone' });
      });
      add(0, 0, (out, x, z) => cypress(out.plain, x, z, y0, 1.1));
    } else if (isl.ruin === 'fort') {
      add(0, 0, (out, x, z) => {
        const R = Math.min(isl.R * 0.55, 24), b = out.plain;
        // octagonal walls, battered, with embrasures on top; a gun platform within
        const g = Math.min(y0, ring(x, z, R + 1.6));
        if (g < y0 - 0.35) b.cyl(x, z, g - 0.6, y0 - 0.5, R + 1.6, R + 1.6, 8, shade(RUIN, 0.8), { noTop: true });
        b.cyl(x, z, y0 - 0.6, y0 + 4.2, R + 1.6, R, 8, shade(RUIN, 0.92), { noTop: true });
        b.cyl(x, z, y0 + 4.2, y0 + 4.4, R, R - 3, 8, mix(BRAMBLE, GRASS, 0.5), { noTop: true });
        b.cyl(x, z, y0 - 0.3, y0 + 2.2, R - 3, R - 3.5, 8, shade(RUIN, 0.75), { top: mix(BRAMBLE, RUBBLE, 0.4) });
        for (let k = 0; k < 16; k++) {
          if (hash(seed, k, 9883) < 0.3) continue; // fallen
          const a = (k / 16) * Math.PI * 2 + Math.PI / 16;
          b.box(x + Math.cos(a) * (R - 1.4) - 1.1, y0 + 4.2, z + Math.sin(a) * (R - 1.4) - 1.1, x + Math.cos(a) * (R - 1.4) + 1.1, y0 + 5.3, z + Math.sin(a) * (R - 1.4) + 1.1, RUIN);
        }
        b.box(x - 3, y0 + 2.2, z - 2, x + 3, y0 + 5, z + 2, RUIN_BRICK); // the powder house
        olive(b, x + 6, z - 4, y0 + 2.2, 0.8);
      });
    } else if (isl.ruin === 'lazzaretto') {
      const L = Math.min(isl.R * 0.7, 42), W = 6;
      wall([-L, -W], [L, -W], 1.5, 6, RUIN, 0.8);
      wall([-L, W], [L, W], 1, 5.5, RUIN, 0.8);
      wall([-L, -W], [-L, W], 4.5, 7.5, RUIN, 0.8);
      wall([L, -W], [L, W], 0.8, 4, RUIN, 0.8);
      add(-L * 0.5, 0, (out, x, z) => {
        // what's left of the roof: a few rafters and a sagging section of tiles
        const b = out.plain;
        for (let k = -3; k <= 3; k++) {
          const [a1, a2] = [P(-L * 0.5 + k * 4, -W), P(-L * 0.5 + k * 4, W)];
          if (hash(seed, k, 9884) < 0.4) continue;
          b.rod([a1[0], y0 + 5, a1[1]], [(a1[0] + a2[0]) / 2, y0 + 7, (a1[1] + a2[1]) / 2], 0.15, col('#4a3322'));
        }
        const q = [P(-L * 0.9, -W), P(-L * 0.25, -W), P(-L * 0.25, 0), P(-L * 0.9, 0)];
        b.quad([q[0][0], y0 + 5.2, q[0][1]], [q[1][0], y0 + 4.6, q[1][1]], [q[2][0], y0 + 6.4, q[2][1]], [q[3][0], y0 + 7, q[3][1]], col('#9c4a34'), [0, 1, 0]);
      });
      add(L * 0.4, 0, (out, x, z) => umbrellaPine(out.plain, x, z, H(x, z) - 0.1, 0.9, [0.3, 0.2]));
    } else {
      // a lone chapel, walls and the gable end standing
      wall([-6, -10], [6, -10], 4.5, 7.5, RUIN, 1);
      wall([-6, -10], [-6, 10], 1.5, 5, RUIN, 1);
      wall([6, -10], [6, 10], 1, 4, RUIN, 1);
      add(0, 12, (out, x, z) => cypress(out.plain, x, z, H(x, z) - 0.1, 0.8));
    }
    // brambles and trees gone wild round the ruin
    for (let k = 0; k < 22; k++) {
      const rng = rngFor(r, n * 50 + k);
      const a = rng() * 6.28, d = (0.45 + rng() * 0.4) * isl.R;
      const x = isl.cx + Math.cos(a) * d, z = isl.cz + Math.sin(a) * d;
      if (H(x, z) < 0.7) continue;
      T.push({ x, z, build(out) {
        const y = H(x, z) - 0.1;
        const q = rng();
        if (q < 0.3) cypress(out.plain, x, z, y, 0.4 + rng() * 0.6);
        else if (q < 0.45) umbrellaPine(out.plain, x, z, y, 0.5 + rng() * 0.5, [rng() - 0.5, rng() - 0.5]);
        else if (q < 0.55) olive(out.plain, x, z, y, 0.6 + rng() * 0.4);
        else out.plain.dome(x, z, y - 0.3, 1.6 + rng() * 1.6, shade(BRAMBLE, 0.85 + rng() * 0.3), 7, 3, 0.7);
      } });
    }
    // the rotten piles of an old landing stage
    const a = isl.yaw + Math.PI, r0 = shoreRadius(isl, a);
    for (let k = 0; k < 6; k++) for (const sg of [-1, 1]) {
      if (hash(seed, k * 2 + sg, 9885) < 0.35) continue;
      const x = isl.cx + Math.cos(a) * (r0 + 3 + k * 4) - Math.sin(a) * sg * 1.6, z = isl.cz + Math.sin(a) * (r0 + 3 + k * 4) + Math.cos(a) * sg * 1.6;
      T.push({ x, z, build: (out) => pile(out, x, z, 0.6 + hash(seed, k, 9886) * 1.4, 0.14) });
    }
  });
  return T;
}
export { isles, height as ruinsHeight };
