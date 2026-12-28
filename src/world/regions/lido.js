// The barrier beach (after the Lido): a long thin island of sand and pines.
// One side (the "sea" side) is a wide beach with rows of striped bathing huts
// and umbrellas; the other a stone-edged lagoon front with a promenade, Liberty
// villas and a grand hotel. A harbour mouth cuts it in two, guarded by long
// stone breakwaters with red and green lights at their heads.
import { hash, rngFrom, vnoise } from '../../core/rng.js';
import { frame, clamp, terrainCell, buildPlanned, rngFor, quaySlab, segDist,
  col, shade, mix, SAND, SAND_WET, GRASS, STONE, GLOW, IRON } from './kit.js';
import { umbrellaPine } from '../islands.js';

const HUTS = [['#f1ede4', '#2f6fa8'], ['#f1ede4', '#c8443a'], ['#f1ede4', '#2a8a5a'], ['#f2e2c4', '#e8a03a']].map((p) => p.map(col));
const VILLAS = ['#efe2c6', '#e8cf9f', '#f1e6d2', '#e9c98f', '#dcd5c5', '#f0c9a0'].map(col);
const PINE_GROUND = col('#7d7a4a'), DUNE = col('#d2bf90');
const GAP = 80; // half width of the harbour mouth

function halfWidth(r, u) {
  return r.W * (1 + 0.15 * vnoise(u / 300, r.I, 9860));
}
function islandSdf(r, u, v) {
  const L = r.L, w = halfWidth(r, u);
  // a capsule along u with rounded ends
  let d = Math.abs(u) <= L ? Math.abs(v) - w : Math.hypot(Math.abs(u) - L, v) - w;
  d = Math.max(d, GAP - Math.abs(u - r.gap)); // the harbour mouth
  return d * 0.95;
}
function jettySdf(r, u, v) {
  // breakwaters out to sea (v > 0) from both sides of the mouth
  let d = 1e3;
  for (const sg of [-1, 1]) d = Math.min(d, segDist(u, v, r.gap + sg * (GAP + 4), 0, r.gap + sg * (GAP + 4) + sg * 12, r.W + 230) - 5);
  return d;
}
function sdf(r, gx, gz) {
  const [u, v] = r.f.local(gx, gz);
  return Math.min(islandSdf(r, u, v), jettySdf(r, u, v));
}
function height(r, gx, gz) {
  const [u, v] = r.f.local(gx, gz);
  const s = islandSdf(r, u, v);
  if (s > 0) return (v > 0 ? -0.1 - s * 0.03 : -0.3 - s * 0.2); // the sea side shelves gently
  const w = halfWidth(r, u);
  if (v < 0) {
    // the lagoon front: a stone quay, then the promenade and the villas, rising into the dunes
    const from = v + w; // m in from the lagoon edge
    if (from < 60) return 1.1;
    return 1.1 + clamp((from - 60) / 40, 0, 1) * (1.5 + vnoise(u / 60, v / 60, 9861) * 0.8);
  }
  // the sea side: the beach climbs from the water to the dunes
  const toSea = w - v;
  if (toSea < 70) return Math.min(2.2, 0.05 + toSea * 0.03);
  return 2.2 + vnoise(u / 50, v / 50, 9862) * 0.9;
}

export default {
  kind: 'lido', type: 'lagoon', label: 'Barrier beach', group: 'Shores',
  names: ['Lido delle Dune', 'Lido dei Pini', 'Isola Lunga', 'Lido delle Conchiglie', 'Litorale del Faro', 'Lido del Gabbiano'],
  size: (h) => { const L = 1050 + h(3) * 250; return { ext: L + 380 }; },
  make(r) {
    r.L = r.ext - 380;
    r.W = 115 + r.h(4) * 35;
    r.gap = (r.h(5) - 0.5) * r.L * 0.7;
    r.f = frame(r.cx, r.cz, r.yaw);
  },
  sdf,
  height, // (its ground, above and below the water: the seabed under its shores, world/below/shore.js)
  blocksEdge(r, gx, gz) {
    const [u, v] = r.f.local(gx, gz);
    return Math.abs(u - r.gap) < GAP + 20 && v > 0 && v < r.W + 240; // the breakwaters
  },
  build(out, r, ci, cj, quality, building) {
    terrainCell(out, ci, cj, quality, (x, z) => height(r, x, z), (x, y, z, slope) => {
      const [u, v] = r.f.local(x, z);
      if (y < 0.08) return SAND_WET;
      const w = halfWidth(r, u);
      if (v < 0 && v + w < 60) return v + w < 8 ? STONE : col('#cbbfa8'); // quay and promenade
      if (v > 0 && w - v < 75) return shade(SAND, 0.96 + 0.08 * ((vnoise(x / 4, z / 4, 9863) + 1) / 2));
      if (v > 0 && w - v < 95) return DUNE;
      return mix(PINE_GROUND, GRASS, (vnoise(x / 20, z / 20, 9864) + 1) / 3);
    }, 12);
    buildPlanned(out, r, () => plan(r), ci, cj, quality, building);
  },
  spots(r) {
    const out = [];
    // in the harbour mouth, looking along it out to sea; then off the lagoon front
    out.push({ g: r.f.grid(r.gap, -r.W - 90), look: r.f.grid(r.gap, r.W) });
    for (const u of [0, -0.4, 0.4]) out.push({ g: r.f.grid(u * r.L, -r.W - 80), look: r.f.grid(u * r.L, 0) });
    return out;
  },
};

function plan(r) {
  const T = [];
  const f = r.f;
  const [dxu, dzu] = f.dir(1, 0), [dxv, dzv] = f.dir(0, 1);
  const yawU = Math.atan2(dxu, dzu); // facing +u
  // the lagoon quay wall, in 48 m pieces
  for (let u = -r.L + 40; u < r.L - 40; u += 48) {
    if (Math.abs(u + 24 - r.gap) < GAP + 30) continue;
    const um = u + 24, w = halfWidth(r, um), [x, z] = f.grid(um, -w + 3);
    T.push({ x, z, build(out) { quaySlab(out.plain, x, z, dxu, dzu, 24.2, 3.2, 1.1, STONE); } });
  }
  // breakwaters: big stones in a long row, lights at the heads
  for (const sg of [-1, 1]) {
    const u0 = r.gap + sg * (GAP + 4);
    for (let v = 0; v < r.W + 230; v += 12) {
      const [x, z] = f.grid(u0 + sg * 12 * (v / (r.W + 230)), v);
      const k = v;
      T.push({ x, z, build(out) {
        const rr = rngFrom(Math.round(x), Math.round(z), 9865);
        out.plain.obox(x, z, dxv, dzv, 6.4, 4.4, -1.5, 1.4 + rr() * 0.4, shade(col('#b7ae9c'), 0.9 + rr() * 0.2));
        if (k + 12 >= r.W + 230) {
          const c = sg < 0 ? col('#c8443a') : col('#2a8a5a');
          out.plain.cyl(x, z, 1.6, 7, 0.7, 0.55, 8, c);
          out.glow.cyl(x, z, 7, 7.9, 0.4, 0.4, 8, col('#ffe3a0'));
          out.navLights.push({ g: [x, z], y: 8.3, kind: sg < 0 ? 'red' : 'green' });
        }
      } });
    }
  }
  // bathing huts in rows on the beach, umbrellas in front, in bands with gaps
  for (let u = -r.L + 80; u < r.L - 80; u += 6) {
    if (Math.abs(u - r.gap) < GAP + 40) continue;
    const band = Math.floor((u + 10000) / 90);
    if (hash(band, r.I, 9866) < 0.3) continue; // a free beach
    const w = halfWidth(r, u), pal = HUTS[Math.floor(hash(band, r.J, 9867) * HUTS.length)];
    const [x, z] = f.grid(u, w - 62);
    T.push({ x, z, build(out) {
      const y = height(r, x, z);
      out.plain.withPlacement(x, y, z, yawU, () => {
        const b = out.plain;
        b.box(-1.25, 0, -1.4, 1.25, 2.2, 1.4, pal[0]);
        for (let k = -1; k <= 1; k += 0.5) b.box(-1.27, 0.2, k - 0.12, 1.27, 2.0, k + 0.12, pal[1], { noTop: true });
        b.quad([-1.45, 2.2, -1.6], [1.45, 2.2, -1.6], [1.45, 2.7, 0], [-1.45, 2.7, 0], pal[1], [0, 1, -1]);
        b.quad([-1.45, 2.2, 1.6], [1.45, 2.2, 1.6], [1.45, 2.7, 0], [-1.45, 2.7, 0], pal[1], [0, 1, 1]);
      });
    } });
    if (Math.floor(u / 6) % 2 === 0) for (const k of [1, 2]) {
      const [ux, uz] = f.grid(u, w - 62 + k * 16);
      T.push({ x: ux, z: uz, build(out) {
        const y = height(r, ux, uz);
        out.plain.cyl(ux, uz, y, y + 2.4, 0.04, 0.04, 4, IRON);
        out.plain.cyl(ux, uz, y + 2.1, y + 2.6, 1.4, 0.1, 8, pal[1]);
      } });
    }
  }
  // Liberty villas behind the promenade, a grand hotel in the middle, pines behind
  for (let u = -r.L + 120, i = 0; u < r.L - 120; u += 34, i++) {
    if (Math.abs(u - r.gap) < GAP + 50) continue;
    const w = halfWidth(r, u), grand = Math.abs(u - (r.gap > 0 ? -r.L * 0.3 : r.L * 0.3)) < 17;
    const [x, z] = f.grid(u, -w + (grand ? 48 : 38));
    const rng = rngFor(r, 100 + i);
    if (!grand && rng() < 0.3) continue;
    T.push({ x, z, build(out, quality, building) {
      const hw = grand ? 15 : 6 + rng() * 2, hd = grand ? 9 : 5;
      const C = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([a, b]) => f.grid(u + a, -w + (grand ? 48 : 38) + b));
      const nf = [-dxv, -dzv];
      // front faces the lagoon (-v): corners c0->c1 run along the front
      building(out, rng, [C[0], C[1], C[2], C[3]], nf, { base: 1.1, frontDetails: true, quality, floors: grand ? 5 : 3, style: 1, color: grand ? col('#f1ece0') : VILLAS[Math.floor(rng() * VILLAS.length)], roof: grand ? 'balustrade' : undefined, deepCornice: true });
      if (grand) for (const sg of [-1, 1]) { const [dx, dz] = f.grid(u + sg * 12, -w + 48); out.plain.dome(dx, dz, 1.1 + 3.6 + 4 * 3.3, 3.2, col('#6f8f86'), 10, 4, 1.1); }
      out.obstacles.push({ g: [x, z], r: hw * 0.4 });
    } });
  }
  for (let u = -r.L + 60, i = 0; u < r.L - 60; u += 15, i++) {
    if (Math.abs(u - r.gap) < GAP + 30) continue;
    const w = halfWidth(r, u);
    for (let v = -w + 78; v < w - 100; v += 14) {
      const rng = rngFor(r, 1000 + i * 40 + Math.round(v));
      if (rng() < 0.35) continue;
      const [x, z] = f.grid(u + (rng() - 0.5) * 10, v + (rng() - 0.5) * 8);
      T.push({ x, z, build(out) { umbrellaPine(out.plain, x, z, height(r, x, z) - 0.2, 0.5 + rng() * 0.6, [rng() - 0.5, rng() - 0.5]); } });
    }
  }
  // a vaporetto pier on the lagoon side
  const [px, pz] = f.grid(r.gap > 0 ? -r.L * 0.15 : r.L * 0.15, -halfWidth(r, 0) - 9);
  T.push({ x: px, z: pz, build(out) {
    out.plain.obox(px, pz, dxv, dzv, 9, 3.5, 0.2, 0.9, col('#7a5a3a'), { top: col('#9b7a52') });
    out.plain.obox(px - dxv * 2, pz - dzv * 2, dxv, dzv, 3, 3.2, 0.9, 3.6, col('#e8c547'));
    out.glow.box(px - 0.2, 3.7, pz - 0.2, px + 0.2, 3.9, pz + 0.2, GLOW);
    out.obstacles.push({ g: [px, pz], r: 4 });
  } });
  return T;
}

export { halfWidth as lidoHalfWidth, GAP as LIDO_GAP };
