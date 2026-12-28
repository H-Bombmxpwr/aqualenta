// The small things that dress a canal: striped mooring poles, wall lamps, washing lines, taxi signs and fruit stalls.
import { hash } from '../../core/rng.js';
import { SLAB_TOP } from '../layout.js';
import { col } from '../meshbuilder.js';
import { IRON, GLOW, CLOTH } from './palette.js';

export function pole(b, x, z, r, y0, y1, pal) {
  const band = 0.55;
  let k = 0;
  for (let y = y0; y < y1; y += band, k++) {
    b.box(x - r, y, z - r, x + r, Math.min(y1, y + band), z + r, pal[k % 2], { noTop: y + band < y1 });
  }
  b.cyl(x, z, y1, y1 + 0.3, r * 1.1, 0.02, 4, pal[1]);
}

// Striped mooring poles go in last, once every boat tied up in the block is known: a pole that would stand
// through a moored boat's hull is left out (they used to spear the boats parked along the quay).
const MOORED_SIZE = { gondola: [10.8, 1.44], skiff: [5, 1.5], topo: [8, 2.1], vaporetto: [22, 4.1] }; // L, beam (boats/moored.js)
export function laterPole(out, x, z, r, y0, y1, pal, obsR) {
  (out._poles ||= []).push({ x, z, r, y0, y1, pal, obsR });
}
export function placePoles(out) {
  for (const p of out._poles || []) {
    let hit = false;
    for (const m of out.moored) {
      const [L, beam] = MOORED_SIZE[m.type] || [11, 3.1];
      const dl = Math.hypot(m.dir[0], m.dir[1]) || 1, ux = m.dir[0] / dl, uz = m.dir[1] / dl, h = Math.max(0, L / 2 - beam / 2);
      const t = Math.max(-h, Math.min(h, (p.x - m.g[0]) * ux + (p.z - m.g[1]) * uz));
      if (Math.hypot(p.x - (m.g[0] + ux * t), p.z - (m.g[1] + uz * t)) < beam / 2 + p.r + 0.25) { hit = true; break; }
    }
    if (hit) continue;
    pole(out.plain, p.x, p.z, p.r, p.y0, p.y1, p.pal);
    out.obstacles.push({ g: [p.x, p.z], r: p.obsR ?? 0.35 });
  }
  delete out._poles;
}

export function lamp(plain, glow, p, n, y) {
  const [x, z] = p;
  const bx = x + n[0] * 0.5, bz = z + n[1] * 0.5;
  // bracket
  plain.obox((x + bx) / 2, (z + bz) / 2, n[0], n[1], 0.28, 0.04, y + 0.55, y + 0.62, IRON);
  // lantern
  glow.box(bx - 0.14, y, bz - 0.14, bx + 0.14, y + 0.45, bz + 0.14, GLOW, { noTop: true });
  plain.cyl(bx, bz, y + 0.45, y + 0.62, 0.24, 0.04, 4, IRON);
}

/** a line of washing from grid point a to b, y m up: the line in plain, the pieces in cloth (which sways) */
export function laundry(plain, rng, a, b, y, cloth = plain) {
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
    // uv: x a phase for this piece, y how far below the line (the hem swings most)
    const ph = rng() * 6.28;
    cloth.quad([p[0], p[1], p[2]], [q[0], q[1], q[2]], [q[0], q[1] - h, q[2]], [p[0], p[1] - h, p[2]], c, [-uz, 0, ux], [[ph, 0], [ph, 0], [ph, h], [ph, h]]);
    t += w + 0.04 + rng() * 0.12;
  }
}

/** a water-taxi stand's sign: a black "TAXI" board on a yellow post (st: missions/places.js) */
export function taxiSign(plain, st) {
  const [x, z] = st.gSign;
  plain.cyl(x, z, SLAB_TOP, SLAB_TOP + 2.6, 0.06, 0.06, 6, col('#2b2b2b'));
  const ax = Math.abs(st.nrm[0]) > 0 ? 0.08 : 0.45, az = Math.abs(st.nrm[0]) > 0 ? 0.45 : 0.08;
  plain.box(x - ax, SLAB_TOP + 1.95, z - az, x + ax, SLAB_TOP + 2.55, z + az, col('#f2c230'));
  plain.box(x - ax * 1.05, SLAB_TOP + 2.13, z - az * 0.85, x + ax * 1.05, SLAB_TOP + 2.35, z + az * 0.85, col('#1c1c1c'));
}

/** a fruit stand: a trestle of produce crates under a striped awning, facing the water (st: missions/places.js) */
export function fruitStand(plain, st, ci, cj) {
  const [x, z] = st.gQuay, along = Math.abs(st.nrm[0]) > 0 ? [0, 1] : [1, 0];
  const half = 1.4, deep = Math.min(0.7, st.dF * 0.25), Y = SLAB_TOP;
  const at = (a, d) => [x + along[0] * a - st.nrm[0] * d, z + along[1] * a - st.nrm[1] * d];
  const bx = (a0, a1, d0, d1, y0, y1, c) => { const p = at(a0, d0), q = at(a1, d1); plain.box(Math.min(p[0], q[0]), y0, Math.min(p[1], q[1]), Math.max(p[0], q[0]), y1, Math.max(p[1], q[1]), c); };
  const wood = col('#8a5a32');
  bx(-half, half, -deep, deep, Y + 0.75, Y + 0.85, wood); // the trestle top
  for (const a of [-half + 0.1, half - 0.2]) for (const d of [-deep + 0.05, deep - 0.15]) bx(a, a + 0.1, d, d + 0.1, Y, Y + 0.75, wood);
  const PRODUCE = ['#e8742a', '#c8282e', '#4f8a2e', '#f2d23c', '#5a2f5a', '#8fbf4a'];
  for (let i = 0; i < 4; i++) {
    const a = -half + 0.1 + i * 0.68, c = col(PRODUCE[(i + Math.floor(hash(ci, cj, 9142 + i) * 6)) % 6]);
    bx(a, a + 0.6, -deep + 0.1, deep - 0.1, Y + 0.85, Y + 1.0, col('#b88a52'));
    bx(a + 0.05, a + 0.55, -deep + 0.15, deep - 0.15, Y + 1.0, Y + 1.12, c);
  }
  // the awning on four poles, red and white
  for (const a of [-half, half]) for (const d of [-deep - 0.2, deep + 0.2]) bx(a - 0.03, a + 0.03, d - 0.03, d + 0.03, Y, Y + 2.3, col('#4a3828'));
  for (let i = 0; i < 6; i++) {
    const a0 = -half - 0.1 + i * ((2 * half + 0.2) / 6);
    bx(a0, a0 + (2 * half + 0.2) / 6, -deep - 0.35, deep + 0.35, Y + 2.3, Y + 2.36, col(i % 2 ? '#f4f1ea' : '#c8282e'));
  }
}
