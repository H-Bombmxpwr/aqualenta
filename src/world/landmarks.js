// Landmark buildings that rise above the roofline: bell towers, domed
// churches, brick Gothic churches, Arsenale-style crenellated towers and
// lagoon lighthouses. Each writes into a MeshBuilder in grid space.
import { col, shade } from './meshbuilder.js';
import { SLAB_TOP } from './layout.js';
import { merlons, flatRoof } from './roofs.js';

const STONE = col('#e9e3d6');
const DARK = col('#1c1c1c');

export function campanile(plain, rng, x, z) {
  const hw = 3 + rng() * 0.8;
  const H = 36 + rng() * 18;
  const brick = col(rng() < 0.5 ? '#a8553f' : '#b5654a');
  // shaft with pilasters
  plain.box(x - hw, SLAB_TOP, z - hw, x + hw, H, z + hw, brick, { sideBottom: shade(brick, 0.8) });
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    plain.box(x + a * hw - 0.35, SLAB_TOP, z + b * hw - 0.35, x + a * hw + 0.35, H, z + b * hw + 0.35, shade(brick, 1.08));
  }
  // belfry
  const by = H, bh = 6;
  plain.box(x - hw - 0.3, by, z - hw - 0.3, x + hw + 0.3, by + 0.5, z + hw + 0.3, STONE);
  plain.box(x - hw, by + 0.5, z - hw, x + hw, by + bh, z + hw, STONE);
  const dark = col('#1c1c1c');
  for (let k = -1; k <= 1; k++) {
    const o = k * hw * 0.6, w = hw * 0.22;
    const y0 = by + 1.4, y1 = by + bh - 1.2;
    plain.quad([x + o - w, y0, z - hw - 0.02], [x + o + w, y0, z - hw - 0.02], [x + o + w, y1, z - hw - 0.02], [x + o - w, y1, z - hw - 0.02], dark, [0, 0, -1]);
    plain.quad([x + o - w, y0, z + hw + 0.02], [x + o + w, y0, z + hw + 0.02], [x + o + w, y1, z + hw + 0.02], [x + o - w, y1, z + hw + 0.02], dark, [0, 0, 1]);
    plain.quad([x - hw - 0.02, y0, z + o - w], [x - hw - 0.02, y0, z + o + w], [x - hw - 0.02, y1, z + o + w], [x - hw - 0.02, y1, z + o - w], dark, [-1, 0, 0]);
    plain.quad([x + hw + 0.02, y0, z + o - w], [x + hw + 0.02, y0, z + o + w], [x + hw + 0.02, y1, z + o + w], [x + hw + 0.02, y1, z + o - w], dark, [1, 0, 0]);
  }
  plain.box(x - hw - 0.4, by + bh, z - hw - 0.4, x + hw + 0.4, by + bh + 0.6, z + hw + 0.4, STONE);
  // spire
  const sp = rng() < 0.5 ? col('#6f8f7d') : brick;
  const sy = by + bh + 0.6;
  if (rng() < 0.65) {
    plain.cyl(x, z, sy, sy + hw * 3.2, hw * 1.12, 0.05, 4, sp);
  } else {
    plain.box(x - hw * 0.7, sy, z - hw * 0.7, x + hw * 0.7, sy + 3, z + hw * 0.7, STONE);
    plain.cyl(x, z, sy + 3, sy + 3 + hw * 2.2, hw * 0.75, 0.05, 8, sp);
  }
  plain.cyl(x, z, sy + hw * 3.2 - 0.2, sy + hw * 3.2 + 1.2, 0.15, 0.02, 4, col('#d4a640'));
}

export function domeChurch(plain, rng, x, z, size) {
  const L = Math.min(size - 2, 26), W = Math.min(size - 2, 15);
  const H = 15 + rng() * 5;
  const stone = col('#ece6d8');
  plain.box(x - W / 2, SLAB_TOP, z - L / 2, x + W / 2, H, z + L / 2, stone, { sideBottom: shade(stone, 0.85) });
  plain.box(x - W / 2 - 0.3, H, z - L / 2 - 0.3, x + W / 2 + 0.3, H + 0.6, z + L / 2 + 0.3, shade(stone, 1.03));
  // pitched roof along z
  const lead = col('#7f8a8e');
  plain.quad([x - W / 2 - 0.3, H + 0.6, z - L / 2], [x, H + 4.5, z - L / 2], [x, H + 4.5, z + L / 2], [x - W / 2 - 0.3, H + 0.6, z + L / 2], lead, [-1, 1, 0]);
  plain.quad([x + W / 2 + 0.3, H + 0.6, z - L / 2], [x, H + 4.5, z - L / 2], [x, H + 4.5, z + L / 2], [x + W / 2 + 0.3, H + 0.6, z + L / 2], lead, [1, 1, 0]);
  plain.tri([x - W / 2, H + 0.6, z - L / 2], [x + W / 2, H + 0.6, z - L / 2], [x, H + 4.5, z - L / 2], stone, [0, 0, -1]);
  plain.tri([x - W / 2, H + 0.6, z + L / 2], [x + W / 2, H + 0.6, z + L / 2], [x, H + 4.5, z + L / 2], stone, [0, 0, 1]);
  // drum + dome + lantern
  const r = W * 0.36;
  const dy = H + 3;
  plain.cyl(x, z, dy, dy + 4.5, r, r, 12, stone);
  plain.cyl(x, z, dy + 4.5, dy + 5, r + 0.3, r + 0.3, 12, shade(stone, 1.05));
  plain.dome(x, z, dy + 5, r + 0.2, lead, 12, 5, 1.15);
  const ly = dy + 5 + (r + 0.2) * 1.15;
  plain.cyl(x, z, ly - 0.3, ly + 1.8, 0.9, 0.9, 8, stone);
  plain.cyl(x, z, ly + 1.8, ly + 3.2, 1.0, 0.05, 8, lead);
  plain.box(x - 0.06, ly + 3.2, z - 0.06, x + 0.06, ly + 4.6, z + 0.06, col('#d4a640'));
  plain.box(x - 0.45, ly + 4.0, z - 0.06, x + 0.45, ly + 4.15, z + 0.06, col('#d4a640'));
}

// Brick Gothic church (Frari-like): tall nave with aisles, gabled front,
// rose window, pinnacles, buttresses and an apse.
export function brickChurch(b, rng, cx, cz, sx, sz) {
  const alongZ = sz >= sx;
  const len = alongZ ? sz : sx, wid = alongZ ? sx : sz;
  const L = Math.min(len - 2, 34), W = Math.min(wid - 2, 18);
  const Wn = W * 0.5, H = 19 + rng() * 6, Ha = H * 0.55;
  const brick = col(rng() < 0.5 ? '#b5603f' : '#a85a3c');
  const roof = col('#9c4a34');
  // local (u along, v across) -> grid
  const G = (u, y, v) => (alongZ ? [cx + v, y, cz + u] : [cx + u, y, cz + v]);
  const N = (nu, ny, nv) => (alongZ ? [nv, ny, nu] : [nu, ny, nv]);
  const boxL = (u0, u1, v0, v1, y0, y1, color, opts) => {
    const a = G(u0, y0, v0), c = G(u1, y1, v1);
    b.box(Math.min(a[0], c[0]), y0, Math.min(a[2], c[2]), Math.max(a[0], c[0]), y1, Math.max(a[2], c[2]), color, opts);
  };
  boxL(-L / 2, L / 2, -Wn / 2, Wn / 2, SLAB_TOP, H, brick, { sideBottom: shade(brick, 0.8) });
  for (const s of [-1, 1]) {
    boxL(-L / 2 + 0.5, L / 2 - 2, s > 0 ? Wn / 2 : -W / 2, s > 0 ? W / 2 : -Wn / 2, SLAB_TOP, Ha, brick);
    // lean-to aisle roof
    const v0 = s * Wn / 2, v1 = s * W / 2;
    b.quad(G(-L / 2 + 0.5, Ha + 1.6, v0), G(L / 2 - 2, Ha + 1.6, v0), G(L / 2 - 2, Ha, v1), G(-L / 2 + 0.5, Ha, v1), roof, N(0, 1, s));
    // buttresses
    for (let u = -L / 2 + 3; u < L / 2 - 3; u += 5) {
      boxL(u - 0.4, u + 0.4, s > 0 ? W / 2 : -W / 2 - 0.9, s > 0 ? W / 2 + 0.9 : -W / 2, SLAB_TOP, Ha + 0.8, shade(brick, 1.05));
    }
  }
  // nave roof
  const rh = 5;
  for (const s of [-1, 1]) {
    b.quad(G(-L / 2, H, s * (Wn / 2 + 0.3)), G(L / 2, H, s * (Wn / 2 + 0.3)), G(L / 2, H + rh, 0), G(-L / 2, H + rh, 0), s > 0 ? roof : shade(roof, 0.85), N(0, 1, s));
  }
  // front: gables, rose window, portal, pinnacles (front is at u = -L/2)
  const uf = -L / 2 - 0.02;
  b.tri(G(uf, H, -Wn / 2), G(uf, H, Wn / 2), G(uf, H + rh + 0.8, 0), brick, N(-1, 0, 0));
  b.tri(G(L / 2, H, -Wn / 2), G(L / 2, H, Wn / 2), G(L / 2, H + rh, 0), brick, N(1, 0, 0));
  for (const s of [-1, 1]) b.tri(G(uf, Ha, s * Wn / 2), G(uf, Ha, s * W / 2), G(uf, Ha + 1.6, s * Wn / 2), brick, N(-1, 0, 0));
  const ry = H * 0.62, rr = Wn * 0.22;
  const disc = (r, off, color) => {
    for (let k = 0; k < 14; k++) {
      const a0 = (k / 14) * Math.PI * 2, a1 = ((k + 1) / 14) * Math.PI * 2;
      b.tri(G(uf - off, ry, 0), G(uf - off, ry + Math.sin(a0) * r, Math.cos(a0) * r), G(uf - off, ry + Math.sin(a1) * r, Math.cos(a1) * r), color, N(-1, 0, 0));
    }
  };
  disc(rr * 1.25, 0.03, STONE);
  disc(rr, 0.06, DARK);
  b.quad(G(uf - 0.03, SLAB_TOP, -1.8), G(uf - 0.03, SLAB_TOP, 1.8), G(uf - 0.03, SLAB_TOP + 5.2, 1.8), G(uf - 0.03, SLAB_TOP + 5.2, -1.8), STONE, N(-1, 0, 0));
  b.quad(G(uf - 0.06, SLAB_TOP, -1.3), G(uf - 0.06, SLAB_TOP, 1.3), G(uf - 0.06, SLAB_TOP + 4.6, 1.3), G(uf - 0.06, SLAB_TOP + 4.6, -1.3), DARK, N(-1, 0, 0));
  for (const [v, y] of [[0, H + rh + 0.8], [-Wn / 2, H], [Wn / 2, H], [-W / 2, Ha], [W / 2, Ha]]) {
    const p = G(uf + 0.3, 0, v);
    b.cyl(p[0], p[2], y, y + 3.2, 0.38, 0.02, 4, STONE);
  }
  // apse
  const ap = G(L / 2, 0, 0);
  b.cyl(ap[0], ap[2], SLAB_TOP, H * 0.8, Wn * 0.48, Wn * 0.48, 10, brick);
  b.cyl(ap[0], ap[2], H * 0.8, H * 0.8 + 3, Wn * 0.5, 0.1, 10, roof);
}

// Arsenale-style gate: two crenellated brick towers joined by a wall with an arched gate.
export function arsenaleTowers(b, rng, cx, cz, size) {
  const alongX = rng() < 0.5;
  const T = 6.5, gap = Math.min(10, size - 2 * T - 2), H = 24 + rng() * 6, WH = 11;
  if (gap < 4) return;
  const brick = col('#b2593b');
  const G = (u, v) => (alongX ? [cx + u, cz + v] : [cx + v, cz + u]);
  const rect = (u0, u1, v0, v1) => [G(u0, v0), G(u1, v0), G(u1, v1), G(u0, v1)];
  const boxUV = (u0, u1, v0, v1, y0, y1, color) => {
    const a = G(u0, v0), c = G(u1, v1);
    b.box(Math.min(a[0], c[0]), y0, Math.min(a[1], c[1]), Math.max(a[0], c[0]), y1, Math.max(a[1], c[1]), color);
  };
  for (const s of [-1, 1]) {
    const u0 = s > 0 ? gap / 2 : -gap / 2 - T, u1 = u0 + T;
    boxUV(u0, u1, -T / 2, T / 2, SLAB_TOP, H - 2.2, brick);
    boxUV(u0 - 0.3, u1 + 0.3, -T / 2 - 0.3, T / 2 + 0.3, H - 2.2, H - 1.6, STONE);
    boxUV(u0 - 0.3, u1 + 0.3, -T / 2 - 0.3, T / 2 + 0.3, H - 1.6, H, brick);
    flatRoof(b, rect(u0 - 0.3, u1 + 0.3, -T / 2 - 0.3, T / 2 + 0.3), H, shade(brick, 0.6));
    merlons(b, rect(u0 - 0.3, u1 + 0.3, -T / 2 - 0.3, T / 2 + 0.3), H, brick, 1.3);
    // slit windows
    for (let y = SLAB_TOP + 5; y < H - 5; y += 4.5) {
      for (const v of [-T / 2 - 0.02, T / 2 + 0.02]) {
        const a = G((u0 + u1) / 2 - 0.25, v), c = G((u0 + u1) / 2 + 0.25, v);
        b.quad([a[0], y, a[1]], [c[0], y, c[1]], [c[0], y + 1.6, c[1]], [a[0], y + 1.6, a[1]], DARK, alongX ? [0, 0, Math.sign(v)] : [Math.sign(v), 0, 0]);
      }
    }
  }
  // connecting wall + gate
  boxUV(-gap / 2, gap / 2, -1.25, 1.25, SLAB_TOP, WH, brick);
  flatRoof(b, rect(-gap / 2, gap / 2, -1.25, 1.25), WH, shade(brick, 0.6));
  merlons(b, rect(-gap / 2, gap / 2, -1.25, 1.25), WH, brick, 1.2);
  for (const v of [-1.27, 1.27]) {
    const a = G(-gap * 0.3, v), c = G(gap * 0.3, v);
    const nrm = alongX ? [0, 0, Math.sign(v)] : [Math.sign(v), 0, 0];
    b.quad([a[0], SLAB_TOP, a[1]], [c[0], SLAB_TOP, c[1]], [c[0], SLAB_TOP + 6.5, c[1]], [a[0], SLAB_TOP + 6.5, a[1]], STONE, nrm);
    const a2 = G(-gap * 0.22, v * 1.01), c2 = G(gap * 0.22, v * 1.01);
    b.quad([a2[0], SLAB_TOP, a2[1]], [c2[0], SLAB_TOP, c2[1]], [c2[0], SLAB_TOP + 5.6, c2[1]], [a2[0], SLAB_TOP + 5.6, a2[1]], DARK, nrm);
    // gilded lion plaque above the gate
    const l0 = G(-0.8, v * 1.01), l1 = G(0.8, v * 1.01);
    b.quad([l0[0], SLAB_TOP + 7.2, l0[1]], [l1[0], SLAB_TOP + 7.2, l1[1]], [l1[0], SLAB_TOP + 8.6, l1[1]], [l0[0], SLAB_TOP + 8.6, l0[1]], col('#d4a640'), nrm);
  }
}

// Lighthouse on a little stone islet in open water.
export function lighthouse(b, glow, rng, x, z) {
  const red = col('#b8312f'), white = col('#f1eee6');
  b.cyl(x, z, -1.2, 0.9, 4.2, 3.8, 12, col('#c9c1b0'));
  b.cyl(x, z, 0.9, 2.2, 2.4, 2.2, 10, STONE);
  const H = 18 + rng() * 6;
  const bands = 7;
  for (let k = 0; k < bands; k++) {
    const y0 = 2.2 + ((H - 2.2) * k) / bands, y1 = 2.2 + ((H - 2.2) * (k + 1)) / bands;
    const r0 = 1.9 - (0.5 * k) / bands, r1 = 1.9 - (0.5 * (k + 1)) / bands;
    b.cyl(x, z, y0, y1, r0, r1, 10, k % 2 ? red : white, { noTop: true });
  }
  b.cyl(x, z, H, H + 0.35, 2.1, 2.1, 12, col('#2b2b2b'));
  glow.cyl(x, z, H + 0.35, H + 2.0, 1.05, 1.05, 10, col('#ffe3a0'));
  b.cyl(x, z, H + 2.0, H + 3.4, 1.35, 0.1, 10, red);
  b.box(x - 0.05, H + 3.4, z - 0.05, x + 0.05, H + 4.4, z + 0.05, col('#2b2b2b'));
  return H + 1.2; // lamp height, for the rotating beam
}
