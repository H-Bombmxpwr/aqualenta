// The fishing town (after Chioggia): an island of the city in its own lagoon,
// laid out like a fishbone. One wide straight canal (the spine) runs right
// through it, long parallel canals every third block either side, and a cross
// canal every fourth: long narrow blocks cut by calli. Pastel houses, low and
// close; bragozzi with painted sails moored nose to tail along the spine; a
// fish market and a clock tower at the heart; nets drying on poles. The quays
// are a working waterfront: stacked fish crates, heaps of net, orange buoys,
// lobster pots and bollards.
import { hash } from '../../core/rng.js';
import { CELL, col, shade, mix, shades, WOOD, WOOD_DARK, IRON, GLOW, canalFronts } from './kit.js';

const PASTEL = shades(['#e9c98f', '#e3a6a0', '#efdcb5', '#d9a55b', '#f0c9a0', '#c8d6c3', '#e6b8a2', '#f2e2c4', '#d98c5f', '#b9cbd9']);
const BRAGOZZI = ['bragozzo', 'bragozzo2', 'bragozzo3'];
const mod = (a, n) => ((a % n) + n) % n;

export default {
  kind: 'fishingTown', type: 'town', label: 'Fishing town', group: 'Towns',
  names: ['Porto Nova', 'Sottoriva', 'Pescarina', 'Porto Vena', 'San Domenico', 'Borgo Peschiera'],
  size: (h) => { const town = 330 + h(3) * 110; return { town, ext: town + 250 }; },
  make(r) {
    r.axis = r.h(4) < 0.5 ? 0 : 1; // the spine runs along lines of this axis
    r.l0 = Math.round((r.axis === 0 ? r.cx : r.cz) / CELL);
    r.p0 = Math.round((r.axis === 0 ? r.cz : r.cx) / CELL);
  },
  edge(r, axis, i, j) {
    const line = axis === 0 ? i : j;
    return axis === r.axis ? mod(line - r.l0, 3) === 0 : mod(line - r.p0, 4) === 0;
  },
  major(r, axis, i, j) {
    return axis === r.axis && (axis === 0 ? i : j) === r.l0 ? 11.5 : 0;
  },
  style(r, ci, cj) {
    return {
      reg: r,
      color: (rng) => PASTEL[Math.floor(rng() * PASTEL.length)],
      floors: (rng, grand) => (grand ? 3 : 2) + Math.floor(rng() * 2),
      noSpecial: true,
      moored: (rng, major) => (major || rng() < 0.35 ? BRAGOZZI[Math.floor(rng() * 3)] : 'skiff'),
      mooredStep: 20,
      heart: centreCell(r, ci, cj),
    };
  },
  /** extras on a town block: the market and clock tower at the heart, nets on the spine */
  buildBlock(out, r, ci, cj, sl, rng, quality, _building, fond) {
    const st = this.style(r, ci, cj);
    if (quality > 0) workingQuay(out.plain, sl, fond, ci, cj);
    const { plain, glow } = out;
    const cx = (sl.x0 + sl.x1) / 2, cz = (sl.z0 + sl.z1) / 2;
    if (st.heart) {
      // the fish market: an open hall of columns under a tiled roof, stalls inside
      const hx = Math.min(16, (sl.x1 - sl.x0) / 2 - 12), hz = Math.min(10, (sl.z1 - sl.z0) / 2 - 12);
      if (hx > 6 && hz > 5) {
        for (let x = -hx; x <= hx + 0.01; x += hx / 3) for (const z of [-hz, hz]) plain.cyl(cx + x, cz + z, 0.8, 5.2, 0.32, 0.28, 8, col('#e9e3d6'));
        plain.box(cx - hx - 0.8, 5.2, cz - hz - 0.8, cx + hx + 0.8, 5.7, cz + hz + 0.8, col('#e9e3d6'));
        for (const sg of [-1, 1]) plain.quad([cx - hx - 1.2, 5.7, cz + sg * (hz + 1.2)], [cx + hx + 1.2, 5.7, cz + sg * (hz + 1.2)], [cx + hx + 1.2, 8, cz], [cx - hx - 1.2, 8, cz], col('#a9543a'), [0, 1, sg]);
        for (let x = -hx + 3; x < hx - 2; x += 5) {
          plain.box(cx + x - 1.6, 0.8, cz - 1.1, cx + x + 1.6, 1.7, cz + 1.1, WOOD_DARK, { top: col('#c8d4dc') }); // ice and fish
        }
        glow.box(cx - 0.3, 5.0, cz - 0.3, cx + 0.3, 5.15, cz + 0.3, GLOW);
      }
      // the clock tower on the corner
      const tx = sl.x0 + 9, tz = sl.z0 + 9;
      plain.box(tx - 3, 0.8, tz - 3, tx + 3, 26, tz + 3, col('#c97b63'));
      plain.box(tx - 3.4, 26, tz - 3.4, tx + 3.4, 27, tz + 3.4, col('#e9e3d6'));
      for (const [nx, nz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const fx = tx + nx * 3.05, fz = tz + nz * 3.05;
        glow.box(fx - (nz ? 1.2 : 0.05), 21, fz - (nx ? 1.2 : 0.05), fx + (nz ? 1.2 : 0.05), 23.4, fz + (nx ? 1.2 : 0.05), col('#f3ead2'));
      }
      plain.cyl(tx, tz, 27, 32, 3.2, 0.2, 4, col('#7a4636'));
      out.landmark = 'fish market';
    }
    // nets hung to dry on poles along the spine
    for (let s = 0; s < 4; s++) {
      const side = sl.sides[s];
      if (!side.major || hash(ci * 4 + s, cj, 9900) > 0.5) continue;
      const vertical = s < 2;
      const d = s === 0 ? sl.x0 + 1.5 : s === 1 ? sl.x1 - 1.5 : s === 2 ? sl.z0 + 1.5 : sl.z1 - 1.5;
      const lo = (vertical ? sl.z0 : sl.x0) + 8, hi = (vertical ? sl.z1 : sl.x1) - 8;
      const u0 = lo + (hi - lo - 12) * rng();
      const P = (u, y) => (vertical ? [d, y, u] : [u, y, d]);
      for (const u of [u0, u0 + 6, u0 + 12]) { const p = P(u, 0.8); plain.cyl(p[0], p[2], 0.8, 3.6, 0.06, 0.05, 5, WOOD_DARK); }
      const net = shade(col('#5b6b4a'), 0.9 + rng() * 0.2);
      plain.quad(P(u0, 3.5), P(u0 + 12, 3.5), P(u0 + 12, 1.3), P(u0, 1.3), net, vertical ? [s === 0 ? -1 : 1, 0, 0] : [0, 0, s === 2 ? -1 : 1]);
    }
  },
  build(out, r, ci, cj) {
    // a few bragozzi riding at anchor off both mouths of the spine
    for (const end of [-1, 1]) {
      const along = (r.axis === 0 ? r.cz : r.cx) + end * (r.town + 70);
      const line = r.l0 * CELL;
      for (let k = 0; k < 3; k++) {
        const off = (k - 1) * 26 + 40;
        const g = r.axis === 0 ? [line + off, along + k * 9 * end] : [along + k * 9 * end, line + off];
        if (Math.floor(g[0] / CELL) !== ci || Math.floor(g[1] / CELL) !== cj) continue;
        const dir = r.axis === 0 ? [0.2 * end, 1] : [1, 0.2 * end];
        out.moored.push({ g, dir, type: BRAGOZZI[(k + (end > 0 ? 1 : 0)) % 3] });
      }
    }
  },
  /** a few bragozzi out under sail, round and round the town (traffic.js eases the loop out into clear water) */
  trafficLoop(r) {
    if (r._loop) return r._loop;
    const pts = [], R = r.town + 120, n = 24;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      // a rounded square, to follow the town's blocks
      const c = Math.cos(a), sn = Math.sin(a), m = Math.pow(Math.pow(Math.abs(c), 4) + Math.pow(Math.abs(sn), 4), -0.25);
      pts.push([r.cx + c * R * m, r.cz + sn * R * m]);
    }
    return (r._loop = pts);
  },
  loopBoats: ['sailBragozzo1', 'sailBragozzo2', 'sailBragozzo3'],
  loopCount: 3,
  loopClear: 14,
  loopFar: 650, // (spawned and kept further off than most traffic, so they're seen from anywhere in the town)
  /** teleport: in the spine canal, at the town's edge, looking in */
  spots(r) {
    const line = r.l0 * CELL, c = r.axis === 0 ? r.cz : r.cx, out = [];
    for (const end of [-1, 1]) for (const k of [0.75, 0.6, 0.9]) {
      const a = c + end * r.town * k, b = c;
      out.push(r.axis === 0 ? { g: [line, a], look: [line, b] } : { g: [a, line], look: [b, line] });
    }
    return out;
  },
};

// the town's heart: the block whose cell is nearest the centre beside the spine
function centreCell(r, ci, cj) {
  const c = r.axis === 0 ? [r.l0, Math.floor(r.cz / CELL)] : [Math.floor(r.cx / CELL), r.l0];
  return ci === c[0] && cj === c[1];
}

const CRATES = ['#2f6fb5', '#e0762a', '#f2f2ee', '#3f9a5a'].map(col);
const BUOY = col('#f0602a'), NET = col('#5b6b4a'), NET2 = col('#8a6a3a');

// The working waterfront: crates of the catch stacked by the water, nets
// piled up for mending, orange buoys, lobster pots, iron bollards.
function workingQuay(b, sl, fond, ci, cj) {
  canalFronts(sl, fond, ({ s, side, fond: w, n, P, lo, hi }) => {
    if (w < 2) return;
    const along = (p, q) => { const dx = q[0] - p[0], dz = q[2] - p[2], m = Math.hypot(dx, dz) || 1; return [dx / m, dz / m]; };
    const [ux, uz] = along(P(lo, 0, 0), P(hi, 0, 0));
    const rate = side.major ? 0.75 : 0.4;
    for (let u = lo + 4, k = 0; u < hi - 4; u += 4.5, k++) {
      const h = hash(ci * 4 + s, cj * 31 + k, 9940);
      const p = P(u + 1.5, 0, 1.1); // the water's side of the quay
      if (h < 0.5 * rate) {
        // crates of fish: a stack or two, three high at most
        for (let c = 0; c < 2; c++) {
          const hh = 1 + Math.floor(hash(k, c, 9941 + s) * 3);
          for (let y = 0; y < hh; y++) {
            const cc = CRATES[Math.floor(hash(k + y, c, 9942) * 4)];
            b.obox(p[0] + ux * c * 1.0, p[2] + uz * c * 1.0, ux, uz, 0.45, 0.32, 0.8 + y * 0.36, 1.13 + y * 0.36, cc, { top: y === hh - 1 ? col('#c8d4dc') : cc });
          }
        }
      } else if (h < 0.75 * rate) {
        // a heap of net, a couple of buoys on it
        b.cyl(p[0], p[2], 0.8, 1.45, 1.3, 0.35, 7, h * 100 % 2 < 1 ? NET : NET2);
        for (let q = 0; q < 2; q++) b.cyl(p[0] + ux * (q - 0.5) * 1.1, p[2] + uz * (q - 0.5) * 1.1, 1.15, 1.55, 0.22, 0.22, 6, BUOY);
      } else if (h < 0.9 * rate) {
        // lobster pots: little cages of wood and net
        for (let q = 0; q < 3; q++) {
          const x = p[0] + ux * q * 0.85, z = p[2] + uz * q * 0.85;
          b.cyl(x, z, 0.8, 1.25, 0.38, 0.38, 6, mix(WOOD, NET, 0.4), { noTop: false });
        }
      } else if (h < rate) {
        // an iron bollard with a coil of rope
        const q = P(u + 1, 0, 0.45);
        b.cyl(q[0], q[2], 0.8, 1.35, 0.2, 0.24, 8, IRON);
        b.cyl(q[0], q[2], 0.8, 0.95, 0.5, 0.45, 8, col('#c9b88a'));
      }
    }
  });
}
