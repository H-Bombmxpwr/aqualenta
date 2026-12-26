// Marked channels across the open lagoon: the bricole. Instead of posts
// dotted about at random, they line real routes: waypoints on a jittered
// lattice well out in open water, joined by straight channels where the
// whole run stays clear of land. Each channel is marked on both sides by
// bricole (three piles lashed together), a pair every 40 m, with a lamp on
// every third pair, and a lit three-pile dolphin where channels meet. Over
// deep water they are buoys, a pair every 60 m.
// Pure functions of the seed: every cell agrees on where the lines run.
import { hash, rngFrom } from '../core/rng.js';
import { S, cellOpen } from './layout.js';
import { islandSdf } from './islandLayout.js';
import { inRegionLagoon } from './regions/index.js';
import { col, shade } from './meshbuilder.js';
import { postFits, buoy } from './below/buoys.js';

const WG = 560; // waypoint lattice (m)
const STEP = 40, DEEP_STEP = 60, HALF = 11; // posts: spacing along a channel (wider where it's marked by buoys: any more and open water looks littered), offset either side
const WOOD = col('#6b4a30'), IRON = col('#2b2b2b'), LAMP = col('#ffcf7a');

const memo = new Map();
const cached = (k, fn) => {
  let v = memo.get(k);
  if (v === undefined) {
    if (memo.size > 30000) memo.clear();
    v = fn();
    memo.set(k, v);
  }
  return v;
};
export function resetChannels() { memo.clear(); }

const clear = (gx, gz, margin) => {
  const ci = Math.floor(gx / S), cj = Math.floor(gz / S);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (!cellOpen(ci + a, cj + b)) return false;
  return islandSdf(gx, gz) > margin && !inRegionLagoon(gx, gz, 60);
};

/** the waypoint of lattice node (I, J) in grid space, or null when it isn't out in open water */
function waypoint(I, J) {
  return cached(`w${I},${J}`, () => {
    const x = (I + 0.5 + (hash(I, J, 9960) - 0.5) * 0.6) * WG, z = (J + 0.5 + (hash(I, J, 9961) - 0.5) * 0.6) * WG;
    return clear(x, z, 45) ? [x, z] : null;
  });
}
// links: east, north, and one of the diagonals now and then
const LINKS = [[1, 0, 0.62], [0, 1, 0.62], [1, 1, 0.22], [1, -1, 0.22]];

/** a channel from node (I, J) by link l: [ax, az, bx, bz] or null */
function channel(I, J, l) {
  return cached(`c${I},${J},${l}`, () => {
    const [di, dj, p] = LINKS[l];
    if (hash(I, J, 9962 + l) > p) return null;
    const a = waypoint(I, J), b = waypoint(I + di, J + dj);
    if (!a || !b) return null;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let t = 0; t <= len; t += 30) {
      const x = a[0] + ((b[0] - a[0]) * t) / len, z = a[1] + ((b[1] - a[1]) * t) / len;
      if (!clear(x, z, 30)) return null;
    }
    return [a[0], a[1], b[0], b[1]];
  });
}

function bricola(out, x, z, lit, seed, big = false) {
  // (out over deep water a buoy marks the channel instead: below/buoys.js)
  if (!postFits(x, z)) {
    const top = buoy(out, x, z, { lit, big });
    if (lit) {
      out.glow.box(x - 0.13, top, z - 0.13, x + 0.13, top + 0.25, z + 0.13, LAMP);
      out.navLights.push({ g: [x, z], y: top + 0.4, kind: 'amber' });
    }
    return;
  }
  const { plain } = out;
  const rng = rngFrom(seed, 0, 9963);
  const parts = big ? 5 : 3, lean = big ? 0.6 : 0.35;
  for (let p = 0; p < parts; p++) {
    const a = (p / parts) * Math.PI * 2;
    plain.cyl(x + Math.cos(a) * lean, z + Math.sin(a) * lean, -1, 3.2 + rng() * 0.6, 0.16, 0.13, 5, shade(WOOD, 0.8 + rng() * 0.3));
  }
  plain.cyl(x, z, 2.2, 2.45, lean + 0.25, lean + 0.25, 6, IRON, { noTop: true });
  if (lit) {
    out.glow.box(x - 0.13, 3.55, z - 0.13, x + 0.13, 3.8, z + 0.13, LAMP);
    out.navLights.push({ g: [x, z], y: 3.95, kind: 'amber' });
  }
  out.obstacles.push({ g: [x, z], r: big ? 1.1 : 0.8, a: 'pile' });
}

/** the channel markers that stand in cell (ci, cj) */
export function buildChannelMarkers(out, ci, cj) {
  const x0 = ci * S, z0 = cj * S, x1 = x0 + S, z1 = z0 + S;
  const inCell = (x, z) => x >= x0 && x < x1 && z >= z0 && z < z1;
  const I0 = Math.floor(x0 / WG), J0 = Math.floor(z0 / WG);
  for (let I = I0 - 2; I <= I0 + 1; I++)
    for (let J = J0 - 2; J <= J0 + 2; J++) {
      // junction dolphins: where two or more channels meet
      const w = waypoint(I, J);
      if (w && inCell(w[0], w[1])) {
        let deg = 0;
        for (let l = 0; l < 4; l++) if (channel(I, J, l)) deg++;
        for (let l = 0; l < 4; l++) { const [di, dj] = LINKS[l]; if (channel(I - di, J - dj, l)) deg++; }
        if (deg >= 2) bricola(out, w[0], w[1], true, I * 7919 + J, true);
      }
      for (let l = 0; l < 4; l++) {
        const c = channel(I, J, l);
        if (!c) continue;
        const [ax, az, bx, bz] = c;
        if (Math.max(ax, bx) < x0 - HALF || Math.min(ax, bx) > x1 + HALF || Math.max(az, bz) < z0 - HALF || Math.min(az, bz) > z1 + HALF) continue;
        const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
        const step = postFits((ax + bx) / 2, (az + bz) / 2) ? STEP : DEEP_STEP;
        const n = Math.floor((len - 60) / step);
        const start = (len - n * step) / 2;
        for (let k = 0; k <= n; k++) {
          const t = start + k * step;
          for (const sg of [-1, 1]) {
            const x = ax + ux * t - uz * sg * HALF, z = az + uz * t + ux * sg * HALF;
            if (inCell(x, z)) bricola(out, x, z, k % 3 === 0, (I * 31 + J) * 977 + l * 131 + k * 2 + (sg > 0 ? 1 : 0));
          }
        }
      }
    }
}
