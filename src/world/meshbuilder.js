// Accumulates triangles (in grid space) into one merged BufferGeometry, mapping
// every vertex through the grid->world warp. Faces are auto-oriented toward a
// given outward normal, so callers don't have to worry about winding order.
import * as THREE from 'three';
import { toWorld } from './layout.js';

const _c = new THREE.Color();
const colCache = new Map();
export function col(hex) {
  let v = colCache.get(hex);
  if (!v) {
    _c.set(hex); // sRGB -> linear working space
    v = [_c.r, _c.g, _c.b];
    colCache.set(hex, v);
  }
  return v;
}
/**
 * A palette widened into close shades: each colour becomes `n` neighbours (a touch of hue, saturation and
 * lightness either way), so a street isn't the same dozen paints over and over, while a place keeps its
 * own family of colours. Picks from the result as from the original list (same share per base colour).
 */
export function shades(hexes, n = 15) {
  const out = [], hsl = {};
  for (const hex of hexes) {
    _c.set(hex).getHSL(hsl, THREE.SRGBColorSpace);
    for (let k = 0; k < n; k++) {
      const f = (m) => (((k * m) % n) / (n - 1)) - 0.5; // -0.5..0.5, a different order for each axis
      const h = hsl.h + f(7) * 0.04, s = Math.min(1, Math.max(0, hsl.s * (1 + f(4) * 0.3))), l = Math.min(0.97, Math.max(0.05, hsl.l + f(11) * 0.11));
      _c.setHSL((h + 1) % 1, s, l, THREE.SRGBColorSpace);
      out.push([_c.r, _c.g, _c.b]);
    }
  }
  return out;
}
export function shade(c, k) {
  return [c[0] * k, c[1] * k, c[2] * k];
}
export function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export class MeshBuilder {
  constructor(warped = true) {
    this.pos = [];
    this.colr = [];
    this.uv = [];
    this.warped = warped;
  }
  get empty() {
    return this.pos.length === 0;
  }
  _v(p, c, uv) {
    if (this.warped) {
      const w = toWorld(p[0], p[2]);
      this.pos.push(w[0], p[1], w[1]);
    } else this.pos.push(p[0], p[1], p[2]);
    // the paint shop: a model's own colour swapped for the player's (boats/paint.js)
    if (this.remap) c = this.remap.get(c) || c;
    this.colr.push(c[0], c[1], c[2]);
    this.uv.push(uv ? uv[0] : 0, uv ? uv[1] : 0);
  }
  // Optional local placement: position (px,py,pz) + yaw, applied before the warp.
  setPlacement(px, py, pz, yaw) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    this.xf = (p) => [px + p[0] * c + p[2] * s, py + p[1], pz - p[0] * s + p[2] * c];
    this.nxf = (n) => [n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c];
  }
  // Run fn with an extra local placement composed onto the current one.
  withPlacement(px, py, pz, yaw, fn) {
    const pxf = this.xf, pnxf = this.nxf;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const local = (p) => [px + p[0] * c + p[2] * s, py + p[1], pz - p[0] * s + p[2] * c];
    const nl = (n) => [n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c];
    this.xf = pxf ? (p) => pxf(local(p)) : local;
    this.nxf = pnxf ? (n) => pnxf(nl(n)) : nl;
    try {
      fn();
    } finally {
      this.xf = pxf;
      this.nxf = pnxf;
    }
  }
  // Run fn, marking what it builds as floating (a moored ship's hull): world/below/footings.js draws every
  // other thing standing in the water down to the seabed, but leaves these where they are.
  afloat(fn) {
    const a = this.pos.length / 3;
    try {
      fn();
    } finally {
      (this.floats ||= []).push([a, this.pos.length / 3]);
    }
  }
  clearPlacement() {
    this.xf = null;
    this.nxf = null;
  }
  // Triangle; n = rough outward normal (grid space) used to fix winding.
  tri(a, b, c, color, n, uvs) {
    if (this.xf) {
      a = this.xf(a); b = this.xf(b); c = this.xf(c);
      if (n) n = this.nxf(n);
    }
    const cs = Array.isArray(color[0]) ? color : [color, color, color];
    if (n) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
      if (cx * n[0] + cy * n[1] + cz * n[2] < 0) {
        this._v(a, cs[0], uvs && uvs[0]);
        this._v(c, cs[2], uvs && uvs[2]);
        this._v(b, cs[1], uvs && uvs[1]);
        return;
      }
    }
    this._v(a, cs[0], uvs && uvs[0]);
    this._v(b, cs[1], uvs && uvs[1]);
    this._v(c, cs[2], uvs && uvs[2]);
  }
  // Quad a-b-c-d in order around the perimeter.
  quad(a, b, c, d, color, n, uvs) {
    const cs = Array.isArray(color[0]) ? color : [color, color, color, color];
    this.tri(a, b, c, [cs[0], cs[1], cs[2]], n, uvs && [uvs[0], uvs[1], uvs[2]]);
    this.tri(a, c, d, [cs[0], cs[2], cs[3]], n, uvs && [uvs[0], uvs[2], uvs[3]]);
  }
  // Vertical wall from (x0,z0) to (x1,z1) between y0..y1, outward normal n2=[nx,nz].
  // Subdivided horizontally so it follows the warp.
  wall(x0, z0, x1, z1, y0, y1, color, n2, segLen = 6, colorBottom) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const segs = Math.max(1, Math.ceil(len / segLen));
    const n = [n2[0], 0, n2[1]];
    const cb = colorBottom || color;
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs, t1 = (s + 1) / segs;
      const ax = x0 + (x1 - x0) * t0, az = z0 + (z1 - z0) * t0;
      const bx = x0 + (x1 - x0) * t1, bz = z0 + (z1 - z0) * t1;
      this.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], [cb, cb, color, color], n);
    }
  }
  // Axis-aligned box in grid space.
  box(x0, y0, z0, x1, y1, z1, color, opts = {}) {
    const top = opts.top || color, side = color;
    const sb = opts.sideBottom || side;
    if (!opts.noTop) this.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], top, [0, 1, 0]);
    if (opts.bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], side, [0, -1, 0]);
    const cs = [sb, sb, side, side];
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], cs, [0, 0, -1]);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], cs, [0, 0, 1]);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], cs, [-1, 0, 0]);
    this.quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], cs, [1, 0, 0]);
  }
  // Oriented box: center (cx,cz), half extents along unit dir (dx,dz) and its perpendicular.
  obox(cx, cz, dx, dz, hl, hw, y0, y1, color, opts = {}) {
    const px = -dz, pz = dx;
    const P = (a, b, y) => [cx + dx * a + px * b, y, cz + dz * a + pz * b];
    const c = [P(-hl, -hw, 0), P(hl, -hw, 0), P(hl, hw, 0), P(-hl, hw, 0)];
    const top = opts.top || color;
    const at = (q, y) => [q[0], y, q[2]];
    if (!opts.noTop) this.quad(at(c[0], y1), at(c[1], y1), at(c[2], y1), at(c[3], y1), top, [0, 1, 0]);
    for (let k = 0; k < 4; k++) {
      const a = c[k], b = c[(k + 1) % 4];
      const mx = (a[0] + b[0]) / 2 - cx, mz = (a[2] + b[2]) / 2 - cz;
      this.quad(at(a, y0), at(b, y0), at(b, y1), at(a, y1), color, [mx, 0, mz]);
    }
  }
  // Square rod between two 3D points (half thickness r).
  rod(p0, p1, r, color) {
    const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    const u = d.map((v) => v / l);
    const ref = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const norm = (v) => { const n = Math.hypot(v[0], v[1], v[2]) || 1; return v.map((x) => x / n); };
    const a = norm(cross(u, ref)), b = cross(u, a);
    const corner = (p, sa, sb) => [p[0] + (a[0] * sa + b[0] * sb) * r, p[1] + (a[1] * sa + b[1] * sb) * r, p[2] + (a[2] * sa + b[2] * sb) * r];
    const sq = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < 4; k++) {
      const [s0a, s0b] = sq[k], [s1a, s1b] = sq[(k + 1) % 4];
      const n = [a[0] * (s0a + s1a) + b[0] * (s0b + s1b), a[1] * (s0a + s1a) + b[1] * (s0b + s1b), a[2] * (s0a + s1a) + b[2] * (s0b + s1b)];
      this.quad(corner(p0, s0a, s0b), corner(p0, s1a, s1b), corner(p1, s1a, s1b), corner(p1, s0a, s0b), color, n);
    }
  }
  // Cylinder / frustum along y.
  cyl(cx, cz, y0, y1, r0, r1, seg, color, opts = {}) {
    const top = opts.top || color;
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const am = (a0 + a1) / 2;
      this.quad(
        [cx + c0 * r0, y0, cz + s0 * r0], [cx + c1 * r0, y0, cz + s1 * r0],
        [cx + c1 * r1, y1, cz + s1 * r1], [cx + c0 * r1, y1, cz + s0 * r1],
        color, [Math.cos(am), (r0 - r1) / Math.max(0.01, y1 - y0), Math.sin(am)],
      );
      if (!opts.noTop && r1 > 0.001)
        this.tri([cx, y1, cz], [cx + c0 * r1, y1, cz + s0 * r1], [cx + c1 * r1, y1, cz + s1 * r1], top, [0, 1, 0]);
    }
  }
  // Hemisphere dome.
  dome(cx, cz, y0, r, color, segs = 10, rings = 4, squash = 1) {
    for (let ri = 0; ri < rings; ri++) {
      const p0 = (ri / rings) * Math.PI / 2, p1 = ((ri + 1) / rings) * Math.PI / 2;
      const ra = Math.cos(p0) * r, rb = Math.cos(p1) * r;
      const ya = y0 + Math.sin(p0) * r * squash, yb = y0 + Math.sin(p1) * r * squash;
      for (let k = 0; k < segs; k++) {
        const a0 = (k / segs) * Math.PI * 2, a1 = ((k + 1) / segs) * Math.PI * 2;
        const am = (a0 + a1) / 2, pm = (p0 + p1) / 2;
        const n = [Math.cos(am) * Math.cos(pm), Math.sin(pm), Math.sin(am) * Math.cos(pm)];
        const A = [cx + Math.cos(a0) * ra, ya, cz + Math.sin(a0) * ra];
        const B = [cx + Math.cos(a1) * ra, ya, cz + Math.sin(a1) * ra];
        const C = [cx + Math.cos(a1) * rb, yb, cz + Math.sin(a1) * rb];
        const D = [cx + Math.cos(a0) * rb, yb, cz + Math.sin(a0) * rb];
        if (ri === rings - 1) this.tri(A, B, C, color, n);
        else this.quad(A, B, C, D, color, n);
      }
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colr, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    if (this.floats) g.userData.afloat = this.floats;
    return g;
  }
}
