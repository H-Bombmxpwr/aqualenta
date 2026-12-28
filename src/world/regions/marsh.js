// Salt marsh (barene): low flats of mud and salt grass barely out of the
// water, cut by winding creeks (ghebi), with a deeper channel right across
// marked by lines of posts with lamps. Reeds, purple sea lavender, the odd
// fisherman's thatched hut. At low tide the mud edges show; the flats fade
// into open lagoon at the edge of the region.
import { rngFrom, vnoise } from '../../core/rng.js';
import { CELL, fieldSdf, smooth, terrainCell, reeds, casone, pile, buildPlanned, rngFor,
  mix, shade, col, MUD, MUD_WET, GRASS, GRASS2, GLOW } from './kit.js';

const LAVENDER = col('#8a6aa0'), SAMPHIRE = col('#9a5a48'), SALTGRASS = col('#7f8a4a');
const CH_W = 16; // the main channel's half width

// the flats: noise, fading out toward the edge of the region, minus the creeks
function field(r, gx, gz) {
  const dx = gx - r.cx, dz = gz - r.cz, d = Math.hypot(dx, dz);
  const n = vnoise(gx / 170, gz / 170, r.salt) * 0.65 + vnoise(gx / 55, gz / 55, r.salt + 1) * 0.35;
  let f = n + 0.12 - smooth((d - r.ext * 0.5) / (r.ext * 0.38)) * 1.3;
  // creeks: where a third noise crosses zero, a narrow winding channel
  const c = Math.abs(vnoise(gx / 130, gz / 130, r.salt + 2));
  return Math.min(f, (c - 0.07) * 1.6);
}
function channelDist(r, gx, gz) {
  // a gently bending channel right across, through the middle
  const u = (gx - r.cx) * r.dx + (gz - r.cz) * r.dz, v = -(gx - r.cx) * r.dz + (gz - r.cz) * r.dx;
  return Math.abs(v - 60 * Math.sin(u / 260 + r.ph));
}
function sdf(r, gx, gz) {
  const d = Math.hypot(gx - r.cx, gz - r.cz);
  if (d > r.ext * 0.92) return 1e3;
  const s = fieldSdf((x, z) => field(r, x, z), gx, gz);
  return Math.max(s, CH_W - channelDist(r, gx, gz));
}
function height(r, gx, gz) {
  const s = sdf(r, gx, gz);
  if (s >= 0) return -0.15 - Math.min(1.6, s * 0.12); // mud shelving under the water
  const depth = -s;
  return Math.min(0.95 + vnoise(gx / 25, gz / 25, r.salt + 3) * 0.12, 0.05 + depth * 0.22);
}

export default {
  kind: 'marsh', type: 'lagoon', label: 'Salt marsh', group: 'Lagoon',
  names: ['Barene degli Aironi', 'Canneto Basso', 'Barena Grande', 'Palude dei Riflessi', 'Barene del Falasco', 'Lago delle Garzette'],
  size: (h) => ({ ext: 900 + h(3) * 280 }),
  make(r) {
    r.salt = 9850 + (Math.abs(r.I * 7 + r.J * 13) % 40);
    const a = r.yaw;
    r.dx = Math.cos(a); r.dz = Math.sin(a); r.ph = r.h(5) * 6.28;
  },
  sdf,
  height, // (its ground, above and below the water: the seabed under its shores, world/below/shore.js)
  blocksEdge: () => false,
  build(out, r, ci, cj, quality) {
    terrainCell(out, ci, cj, quality, (x, z) => height(r, x, z), (x, y, z, slope) => {
      if (y < 0.12) return MUD_WET;
      if (y < 0.4 || slope > 0.6) return mix(MUD, SALTGRASS, 0.25);
      const n = vnoise(x / 40, z / 40, r.salt + 4);
      const base = n > 0.45 ? LAVENDER : n < -0.5 ? SAMPHIRE : mix(GRASS, SALTGRASS, (vnoise(x / 9, z / 9, r.salt + 5) + 1) / 2);
      return shade(mix(base, GRASS2, 0.2), 0.92 + 0.14 * ((vnoise(x / 3, z / 3, r.salt + 6) + 1) / 2));
    }, 14);
    // reeds on the flats, on a lattice so neighbouring cells agree
    const step = quality >= 2 ? 9 : 13;
    for (let ix = Math.ceil((ci * CELL) / step); ix * step < (ci + 1) * CELL; ix++)
      for (let iz = Math.ceil((cj * CELL) / step); iz * step < (cj + 1) * CELL; iz++) {
        const rng = rngFrom(ix, iz, 9851);
        if (rng() > 0.45) continue;
        const x = ix * step + (rng() - 0.5) * step, z = iz * step + (rng() - 0.5) * step;
        const s = sdf(r, x, z);
        if (s > -1.5 || s < -14) continue; // reeds fringe the creeks
        reeds(out.plain, rng, x, z, height(r, x, z) - 0.05, 0.8 + rng() * 0.5);
      }
    buildPlanned(out, r, () => plan(r), ci, cj, quality);
  },
  spots(r) {
    const out = [];
    for (const u of [-0.3, 0.3, 0, -0.55, 0.55]) {
      const t = u * r.ext, v = 60 * Math.sin(t / 260 + r.ph);
      const g = [r.cx + r.dx * t - r.dz * v, r.cz + r.dz * t + r.dx * v];
      const t2 = t + 20, v2 = 60 * Math.sin(t2 / 260 + r.ph);
      out.push({ g, look: [r.cx + r.dx * t2 - r.dz * v2, r.cz + r.dz * t2 + r.dx * v2] });
    }
    return out;
  },
};

function plan(r) {
  const things = [];
  // posts lining the channel, in pairs, with a lamp on every other pair
  let k = 0;
  for (let t = -r.ext * 0.9; t <= r.ext * 0.9; t += 38, k++) {
    const v = 60 * Math.sin(t / 260 + r.ph);
    const dv = (60 / 260) * Math.cos(t / 260 + r.ph); // the channel's slope
    const n = Math.hypot(1, dv);
    for (const sg of [-1, 1]) {
      const off = sg * (CH_W - 3);
      const x = r.cx + r.dx * t - r.dz * (v + off / n), z = r.cz + r.dz * t + r.dx * (v + off / n);
      const lit = k % 2 === 0;
      things.push({ x, z, build(out) {
        const top = pile(out, x, z, 3.4, 0.17, lit);
        if (lit) {
          out.glow.box(x - 0.12, top, z - 0.12, x + 0.12, top + 0.25, z + 0.12, GLOW);
          out.navLights.push({ g: [x, z], y: top + 0.4, kind: sg < 0 ? 'red' : 'green' });
        }
      } });
    }
  }
  // fishermen's huts on solid ground near the channel
  for (const { x, z, yaw } of huts(r)) {
    things.push({ x, z, build(out) { casone(out.plain, x, z, height(r, x, z) - 0.1, yaw); out.obstacles.push({ g: [x, z], r: 3, a: 'stone' }); } });
  }
  return things;
}
/** the fishermen's huts: [{ x, z, yaw, t, side }] in grid space (t: along the channel) */
export function huts(r) {
  const out = [];
  for (let i = 0; i < 7; i++) {
    const rng = rngFor(r, i);
    const t = (rng() - 0.5) * r.ext * 1.2, side = rng() < 0.5 ? -1 : 1;
    const v = 60 * Math.sin(t / 260 + r.ph) + side * (CH_W + 14 + rng() * 30);
    const x = r.cx + r.dx * t - r.dz * v, z = r.cz + r.dz * t + r.dx * v;
    if (sdf(r, x, z) > -6) continue;
    const yaw = Math.atan2(-side * r.dz, side * r.dx) + Math.PI; // facing the channel
    out.push({ x, z, yaw, t, side });
  }
  return out;
}
/** the main channel's centre at t along it (grid space) */
export function channelAt(r, t) {
  const v = 60 * Math.sin(t / 260 + r.ph);
  return [r.cx + r.dx * t - r.dz * v, r.cz + r.dz * t + r.dx * v];
}
export { height as marshHeight };
