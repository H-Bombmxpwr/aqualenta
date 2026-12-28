// Where boats tie up along a quay: loading docks with a cargo boat, vaporetto stops, and marked parking berths.
import { SLAB_TOP } from '../layout.js';
import { col, shade } from '../meshbuilder.js';
import { WOOD } from './palette.js';

const PONTOON = col('#7a5a3a'), PLANK = col('#9b7a52'), CRATE = col('#a07a48'), SHELTER = col('#e8c547');

/** A loading dock against the quay: a wooden pontoon on posts with a gangway, crates stacked on the fondamenta and a
 *  cargo topo tied up alongside, with workers carrying crates aboard. On grand canals it can instead be a covered
 *  vaporetto stop (vap) with a vaporetto alongside and passengers walking on and off.
 *  The pontoon floats: it, its shelter and the gangway's foot are built into `afloat`, which rides up and down
 *  with the tide (world.js), sliding on its fixed posts; the gangway's head stays hinged on the quay */
export function loadingDock(out, rng, P, s, u, PL, dF, vap) {
  const { plain, afloat } = out;
  const W = vap ? 3.2 : 2.4;
  const boxS = (u0, u1, d0, d1, y0, y1, c, opts) => {
    const a = P(s, u0, d0), b = P(s, u1, d1);
    afloat.box(Math.min(a[0], b[0]), y0, Math.min(a[1], b[1]), Math.max(a[0], b[0]), y1, Math.max(a[1], b[1]), c, opts);
  };
  // pontoon + posts
  boxS(u, u + PL, -0.3, -0.3 - W, -0.3, 0.42, PONTOON, { top: PLANK });
  out.piers.push({ a: P(s, u, -0.3 - W / 2), b: P(s, u + PL, -0.3 - W / 2), w: W, kind: vap ? 'stop' : 'cargo' }); // (the map tells the two apart)
  for (let k = 0; k <= Math.round(PL / 4); k++) {
    const uu = u + (PL * k) / Math.round(PL / 4);
    const [x, z] = P(s, uu, -0.45 - W);
    plain.cyl(x, z, -1, 1.7, 0.14, 0.12, 5, WOOD);
    out.obstacles.push({ g: P(s, uu, -0.3 - W / 2), r: W / 2 + 0.2, a: 'pontoon' });
  }
  // gangway down from the quay
  const ug = u + 1.5;
  const g0 = P(s, ug - 0.6, 0.3), g1 = P(s, ug + 0.6, 0.3), g2 = P(s, ug + 0.6, -0.9), g3 = P(s, ug - 0.6, -0.9);
  // (uv.y 1: the head, held on the quay; 0: the foot, riding with the pontoon)
  afloat.quad([g0[0], SLAB_TOP + 0.02, g0[1]], [g1[0], SLAB_TOP + 0.02, g1[1]], [g2[0], 0.45, g2[1]], [g3[0], 0.45, g3[1]], PLANK, [0, 1, 0],
    [[0, 1], [0, 1], [0, 0], [0, 0]]);
  // the boat alongside
  const beam = vap ? 4.1 : 2.1;
  const dBoat = -0.3 - W - 0.25 - beam / 2;
  const uc = u + PL / 2 + (vap ? 0 : 1);
  const bA = P(s, uc - 1, dBoat), bB = P(s, uc + 1, dBoat);
  out.moored.push({ g: P(s, uc, dBoat), dir: [bB[0] - bA[0], bB[1] - bA[1]], type: vap ? 'vaporetto' : 'topo' });
  const deckY = vap ? 0.75 : 0.5;
  if (vap) {
    // covered waiting shelter on the pontoon
    boxS(u + 3, u + PL - 3, -0.6, -0.4 - W * 0.5, 0.42, 2.6, SHELTER, { top: col('#3a4a52') });
    boxS(u + 2.6, u + PL - 2.6, -0.4, -0.2 - W, 2.6, 2.8, col('#3a4a52'));
    for (let k = 0; k < 4; k++) {
      const uu = u + 3 + ((PL - 6) * k) / 3;
      const [x, z] = P(s, uu, -0.15 - W);
      afloat.cyl(x, z, 0.42, 2.6, 0.06, 0.06, 5, col('#3a4a52'));
    }
    for (let k = 0; k < 4; k++) {
      const ub = u + 4 + rng() * (PL - 8);
      const pts = [
        [P(s, ug + rng() * 6 - 3, dF * 0.6), SLAB_TOP],
        [P(s, ug, 0.3), SLAB_TOP],
        [P(s, ug, -1.2), 0.42],
        [P(s, ub, -0.2 - W), 0.42],
        [P(s, ub, dBoat + 1), deckY],
      ].map(([p, y]) => [p[0], y, p[1]]);
      out.loaders.push({ kind: 'pax', pts });
    }
  } else {
    // crate stacks on the quay and on the boat
    const uq = ug + 2.5;
    for (let k = 0; k < 5; k++) {
      const du = (k % 3) * 0.75, h = Math.floor(k / 3) * 0.6;
      boxS(uq + du, uq + du + 0.65, dF * 0.55, dF * 0.55 + 0.65, SLAB_TOP + h, SLAB_TOP + h + 0.6, shade(CRATE, 0.85 + rng() * 0.3));
    }
    const nW = 2 + Math.floor(rng() * 2);
    for (let k = 0; k < nW; k++) {
      const ub = uc - 2 + rng() * 4;
      const pts = [
        [P(s, uq + 0.8, dF * 0.55 - 0.3), SLAB_TOP],
        [P(s, ug, 0.4), SLAB_TOP],
        [P(s, ug, -1.0), 0.42],
        [P(s, ub, -0.3 - W * 0.8), 0.42],
        [P(s, ub, dBoat + 0.3), deckY],
      ].map(([p, y]) => [p[0], y, p[1]]);
      out.loaders.push({ kind: 'cargo', pts });
    }
  }
}

const P_BLUE = col('#2f6fb3'), P_WHITE = col('#f4f1ea');

/** A parking berth: striped poles at the corners, a painted edge on the quay
 *  and a blue "P" sign. The spot itself goes to out.parking for gameplay. */
export function parkingSpot(out, P, s, u, SL, SW, nrm) {
  const { plain } = out;
  const din = -0.25, dout = -(0.25 + SW);
  for (const [uu, d] of [[u, din], [u + SL, din], [u, dout], [u + SL, dout]]) {
    const [x, z] = P(s, uu, d);
    for (let k = 0; k < 5; k++) plain.cyl(x, z, -0.6 + k * 0.62, -0.6 + (k + 1) * 0.62, 0.14, 0.14, 6, k % 2 ? P_WHITE : P_BLUE, { noTop: k < 4 });
    if (d === dout) out.obstacles.push({ g: [x, z], r: 0.2 });
  }
  // painted kerb along the quay edge
  const a = P(s, u, 0.05), b = P(s, u + SL, 0.05), a2 = P(s, u, 0.35), b2 = P(s, u + SL, 0.35);
  plain.quad([a[0], SLAB_TOP + 0.012, a[1]], [b[0], SLAB_TOP + 0.012, b[1]], [b2[0], SLAB_TOP + 0.012, b2[1]], [a2[0], SLAB_TOP + 0.012, a2[1]], P_BLUE, [0, 1, 0]);
  // sign
  const [sx, sz] = P(s, u + SL / 2, 0.7);
  plain.cyl(sx, sz, SLAB_TOP, SLAB_TOP + 2.4, 0.05, 0.05, 5, col('#8a8f94'));
  const ax = -nrm[1], az = nrm[0]; // along the quay
  const corner = (al, y, off) => [sx + ax * al + nrm[0] * off, y, sz + az * al + nrm[1] * off];
  for (const sg of [1, -1]) {
    const off = 0.06 * sg, off2 = 0.075 * sg, n = [nrm[0] * sg, 0, nrm[1] * sg];
    const panel = (a0, a1, y0, y1, o, c) => plain.quad(corner(a0, SLAB_TOP + y0, o), corner(a1, SLAB_TOP + y0, o), corner(a1, SLAB_TOP + y1, o), corner(a0, SLAB_TOP + y1, o), c, n);
    panel(-0.35, 0.35, 1.8, 2.5, off, P_BLUE);
    // the letter P
    panel(-0.16, -0.07, 1.9, 2.4, off2, P_WHITE);
    panel(-0.07, 0.16, 2.31, 2.4, off2, P_WHITE);
    panel(-0.07, 0.16, 2.12, 2.2, off2, P_WHITE);
    panel(0.08, 0.16, 2.12, 2.4, off2, P_WHITE);
  }
  out.parking.push({ a: P(s, u, -0.25 - SW / 2), b: P(s, u + SL, -0.25 - SW / 2), len: SL, wid: SW });
}
