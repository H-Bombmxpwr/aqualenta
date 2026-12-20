// Rigid-body collisions between boats, and between boats and the fixed things
// in the water (poles, piles, pontoons, stone steps, lighthouses).
//
// Every boat is a capsule: a segment along its centreline, `segHalf` either
// side of the middle, swept by a circle of `radius` (its half beam), so the
// capsule is the hull's full length and beam. A body is any object with:
//   x, z, heading, vx, vz, yawRate   (state; yawRate + = heading increasing)
//   mass, inertia, radius, segHalf   (kg, kg·m², m, m)
//   e                                 restitution (bounciness) 0..1
//   onImpact?(nx, nz, dv, along, other, closing)  optional, for effects
// Collisions exchange momentum (m·v) through an impulse at the contact point,
// so a light boat hit by a heavy one is thrown aside while the heavy one
// barely slows; off-centre hits also set both spinning.
//
// Heading convention: forward = (sin h, cos h). A point at offset r from the
// centre moves at v + yawRate * (r.z, -r.x); torque of a force F is
// r.z * F.x - r.x * F.z.
import { sdfWorld, sdfNormal } from '../world/layout.js';

const FRICTION = 0.2; // hull rubbing along hull
const SLOP = 0.02; // m of overlap left alone (stops jitter)
const PUSH = 0.85; // fraction of an overlap corrected per step

/** the capsule's two end points: [ax, az, bx, bz] (stern, bow) */
export function capsuleEnds(b) {
  const fx = Math.sin(b.heading) * b.segHalf, fz = Math.cos(b.heading) * b.segHalf;
  return [b.x - fx, b.z - fz, b.x + fx, b.z + fz];
}

// closest point on segment a-b to p: parameter t in [0,1]
function segT(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz;
  return l2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / l2));
}

/** closest points between segments p1-q1 and p2-q2: [x1, z1, x2, z2] */
export function closestSegSeg(p1x, p1z, q1x, q1z, p2x, p2z, q2x, q2z) {
  const d1x = q1x - p1x, d1z = q1z - p1z, d2x = q2x - p2x, d2z = q2z - p2z;
  const rx = p1x - p2x, rz = p1z - p2z;
  const a = d1x * d1x + d1z * d1z, e = d2x * d2x + d2z * d2z, f = d2x * rx + d2z * rz;
  let s, t;
  if (a < 1e-9 && e < 1e-9) { s = t = 0; }
  else if (a < 1e-9) { s = 0; t = Math.max(0, Math.min(1, f / e)); }
  else {
    const c = d1x * rx + d1z * rz;
    if (e < 1e-9) { t = 0; s = Math.max(0, Math.min(1, -c / a)); }
    else {
      const b = d1x * d2x + d1z * d2z, den = a * e - b * b;
      s = den > 1e-9 ? Math.max(0, Math.min(1, (b * f - c * e) / den)) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -c / a)); }
      else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (b - c) / a)); }
    }
  }
  return [p1x + d1x * s, p1z + d1z * s, p2x + d2x * t, p2z + d2z * t];
}

/** gap between two capsules (negative = overlapping) */
export function capsuleGap(A, B) {
  const a = capsuleEnds(A), b = capsuleEnds(B);
  const [x1, z1, x2, z2] = closestSegSeg(a[0], a[1], a[2], a[3], b[0], b[1], b[2], b[3]);
  return Math.hypot(x1 - x2, z1 - z2) - A.radius - B.radius;
}

const cross = (rx, rz, fx, fz) => rz * fx - rx * fz;

// Apply impulse (px, pz) at offset (rx, rz) from body b's centre.
function kick(b, px, pz, rx, rz, sign) {
  if (!(b.mass < Infinity)) return;
  b.vx += (sign * px) / b.mass;
  b.vz += (sign * pz) / b.mass;
  b.yawRate += (sign * cross(rx, rz, px, pz)) / b.inertia;
}

// Shared impulse solve at one contact. n points from B into A. B may be an
// anchored thing (mass Infinity or finite but immovable: `fixed`).
function solve(A, B, cx, cz, nx, nz, fixedB) {
  const iA = 1 / A.mass, iB = fixedB ? 1 / B.mass : 1 / B.mass; // anchored: finite "give", never moves
  const IA = 1 / A.inertia, IB = fixedB || !(B.mass < Infinity) ? 0 : 1 / B.inertia;
  const rAx = cx - A.x, rAz = cz - A.z;
  const rBx = cx - B.x, rBz = cz - B.z;
  const vAx = A.vx + A.yawRate * rAz, vAz = A.vz - A.yawRate * rAx;
  const wB = fixedB ? 0 : B.yawRate || 0;
  const vBx = (fixedB ? 0 : B.vx) + wB * rBz, vBz = (fixedB ? 0 : B.vz) - wB * rBx;
  const rvx = vAx - vBx, rvz = vAz - vBz;
  const vn = rvx * nx + rvz * nz;
  if (vn >= 0) return 0;
  const cA = cross(rAx, rAz, nx, nz), cB = cross(rBx, rBz, nx, nz);
  const k = iA + iB + cA * cA * IA + cB * cB * IB;
  // slow pushes just stop; real knocks bounce
  const e = -vn < 0.4 ? 0 : Math.max(A.e ?? 0.25, B.e ?? 0.25);
  const j = (-(1 + e) * vn) / k;
  kick(A, j * nx, j * nz, rAx, rAz, 1);
  if (!fixedB) kick(B, j * nx, j * nz, rBx, rBz, -1);
  // friction along the contact
  let tx = rvx - vn * nx, tz = rvz - vn * nz;
  const tl = Math.hypot(tx, tz);
  if (tl > 1e-4) {
    tx /= tl; tz /= tl;
    const tA = cross(rAx, rAz, tx, tz), tB = cross(rBx, rBz, tx, tz);
    const kt = iA + iB + tA * tA * IA + tB * tB * IB;
    const jt = Math.max(-FRICTION * j, Math.min(FRICTION * j, -tl / kt));
    kick(A, jt * tx, jt * tz, rAx, rAz, 1);
    if (!fixedB) kick(B, jt * tx, jt * tz, rBx, rBz, -1);
  }
  const fA = Math.sin(A.heading) * rAx + Math.cos(A.heading) * rAz;
  if (A.onImpact) A.onImpact(nx, nz, j * iA, fA, B, -vn);
  if (!fixedB && B.onImpact) {
    const fB = Math.sin(B.heading) * rBx + Math.cos(B.heading) * rBz;
    B.onImpact(-nx, -nz, j * iB, fB, A, -vn);
  }
  return j;
}

/** two boats: separate them (in proportion to 1/mass) and exchange momentum. Returns the impulse (N·s) or 0. */
export function collidePair(A, B) {
  const R = A.radius + B.radius;
  const dx0 = A.x - B.x, dz0 = A.z - B.z;
  const reach = R + A.segHalf + B.segHalf;
  if (dx0 * dx0 + dz0 * dz0 > reach * reach) return 0;
  const a = capsuleEnds(A), b = capsuleEnds(B);
  const [x1, z1, x2, z2] = closestSegSeg(a[0], a[1], a[2], a[3], b[0], b[1], b[2], b[3]);
  let nx = x1 - x2, nz = z1 - z2;
  const d = Math.hypot(nx, nz);
  if (d >= R) return 0;
  if (d > 1e-5) { nx /= d; nz /= d; } else { const l = Math.hypot(dx0, dz0) || 1; nx = dx0 / l || 1; nz = dz0 / l; }
  const pen = R - d;
  const iA = 1 / A.mass, iB = 1 / B.mass, share = iA / (iA + iB);
  const corr = Math.max(0, pen - SLOP) * PUSH;
  A.x += nx * corr * share; A.z += nz * corr * share;
  B.x -= nx * corr * (1 - share); B.z -= nz * corr * (1 - share);
  // contact point: middle of the overlap
  const cx = x2 + nx * (B.radius - pen / 2), cz = z2 + nz * (B.radius - pen / 2);
  return solve(A, B, cx, cz, nx, nz, false);
}

/**
 * A boat against an anchored obstacle {x, z, r, m}. The obstacle never moves,
 * but its mass decides how much it slows the boat: a dinghy bounces off a pole,
 * a vaporetto shoulders past it, and something hundreds of times heavier (the
 * freighter) snaps it and carries on (no contact at all).
 */
export function collideAnchored(A, o) {
  const m = o.m ?? Infinity;
  if (m < Infinity && A.mass > m * 200) return 0;
  const R = A.radius + o.r;
  const dx0 = A.x - o.x, dz0 = A.z - o.z;
  const reach = R + A.segHalf;
  if (dx0 * dx0 + dz0 * dz0 > reach * reach) return 0;
  const [ax, az, bx, bz] = capsuleEnds(A);
  const t = segT(o.x, o.z, ax, az, bx, bz);
  const px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
  let nx = px - o.x, nz = pz - o.z;
  const d = Math.hypot(nx, nz);
  if (d >= R) return 0;
  if (d > 1e-5) { nx /= d; nz /= d; } else { nx = Math.cos(A.heading); nz = -Math.sin(A.heading); }
  const pen = R - d;
  A.x += nx * Math.max(0, pen - SLOP);
  A.z += nz * Math.max(0, pen - SLOP);
  return solve(A, { x: o.x, z: o.z, mass: m, e: m < Infinity ? 0.3 : 0.2 }, o.x + nx * o.r, o.z + nz * o.r, nx, nz, true);
}

/**
 * A capsule against the quay walls and island shores (the layout distance
 * field), sampled along the centreline. `floor` (optional) gives, per sample,
 * how far into the wall the hull may sit (moored boats that are drawn touching
 * the quay at rest). Returns the deepest overlap found (m).
 */
export function collideWalls(A, floor = null) {
  const n = Math.max(2, Math.ceil((A.segHalf * 2) / Math.max(0.8, A.radius * 1.2)) + 1);
  const fx = Math.sin(A.heading), fz = Math.cos(A.heading);
  let worst = 0;
  for (let k = 0; k < n; k++) {
    const u = (k / (n - 1) - 0.5) * 2 * A.segHalf;
    const px = A.x + fx * u, pz = A.z + fz * u;
    const allow = floor ? floor[k] : 0;
    const d = sdfWorld(px, pz) - A.radius;
    if (d >= allow) continue;
    const [nx, nz] = sdfNormal(px, pz);
    const pen = allow - d;
    worst = Math.max(worst, pen);
    A.x += nx * pen;
    A.z += nz * pen;
    solve(A, { x: px - nx * A.radius, z: pz - nz * A.radius, mass: Infinity, e: 0.15 }, px - nx * A.radius, pz - nz * A.radius, nx, nz, true);
  }
  return worst;
}

/** sample count collideWalls uses for a body (for precomputing `floor`) */
export function wallSamples(A) {
  return Math.max(2, Math.ceil((A.segHalf * 2) / Math.max(0.8, A.radius * 1.2)) + 1);
}
