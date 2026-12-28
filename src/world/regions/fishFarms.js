// The fish farms (valli da pesca): a great square of the lagoon walled into
// ponds by low grassy dikes, laid out in blocks of four, with open channels
// between the blocks that a boat can thread. Plank walkways on the dikes,
// wooden sluice frames, thatched huts at the corners, and square lift nets
// (bilance) hung out over the channels on their poles.
import { hash } from '../../core/rng.js';
import { frame, boxSdf, buildPlanned, rngFor, casone, pile, col, WOOD, WOOD_DARK, GLOW } from './kit.js';

const PU = 105, PV = 85; // a pond (m)
const CH = 38; // channels between the blocks of four
const DW = 4; // half width of a dike
const SU = 2 * PU + CH, SV = 2 * PV + CH;
const DIKE_TOP = col('#7f9447'), DIKE_SIDE = col('#6d6646');

// in block coordinates: (iu, iv) which block, (uu, vv) inside it from the pond corner
function local(r, u, v) {
  const iu = Math.floor((u + r.nU * SU) / SU) - r.nU, iv = Math.floor((v + r.nV * SV) / SV) - r.nV;
  const uu = u - iu * SU - CH / 2, vv = v - iv * SV - CH / 2;
  return { iu, iv, uu, vv };
}
function inFarm(r, iu, iv) {
  return iu >= -r.nU && iu < r.nU && iv >= -r.nV && iv < r.nV && !r.gone.has(`${iu},${iv}`);
}
function dikeSdf(r, u, v) {
  const { iu, iv, uu, vv } = local(r, u, v);
  if (!inFarm(r, iu, iv)) return Math.max(40, boxSdf(u, v, r.nU * SU, r.nV * SV));
  // the three dikes each way of this block of four
  const du = Math.min(Math.abs(uu), Math.abs(uu - PU), Math.abs(uu - 2 * PU));
  const dvOut = Math.max(0, -vv, vv - 2 * PV);
  const dv = Math.min(Math.abs(vv), Math.abs(vv - PV), Math.abs(vv - 2 * PV));
  const duOut = Math.max(0, -uu, uu - 2 * PU);
  return Math.min(Math.hypot(du, dvOut), Math.hypot(dv, duOut)) - DW;
}
function sdf(r, gx, gz) {
  const [u, v] = r.f.local(gx, gz);
  return dikeSdf(r, u, v);
}

export default {
  kind: 'fishFarms', type: 'lagoon', label: 'Fish farms', group: 'Lagoon',
  names: ['Valle Argentata', 'Valle delle Reti', 'Valle Orata', 'Valle del Casone', 'Valle Anguilla', 'Valle Specchio'],
  size: (h) => ({ ext: 900 + h(3) * 150 }),
  make(r) {
    r.f = frame(r.cx, r.cz, r.yaw);
    const half = (r.ext - 260) / Math.SQRT2;
    r.nU = Math.max(1, Math.floor(half / SU)); r.nV = Math.max(1, Math.floor(half / SV));
    // a few blocks left out at the corners, so it isn't a perfect square
    r.gone = new Set();
    for (let iu = -r.nU; iu < r.nU; iu++) for (let iv = -r.nV; iv < r.nV; iv++) {
      const edge = iu === -r.nU || iu === r.nU - 1 || iv === -r.nV || iv === r.nV - 1;
      if (edge && hash(iu, iv, r.I * 7 + 9890) < 0.35) r.gone.add(`${iu},${iv}`);
    }
  },
  sdf,
  blocksEdge(r, gx, gz) {
    const [u, v] = r.f.local(gx, gz);
    return boxSdf(u, v, r.nU * SU + 10, r.nV * SV + 10) < 0;
  },
  mapKind: () => 2,
  build(out, r, ci, cj, quality) {
    buildPlanned(out, r, () => plan(r), ci, cj, quality);
  },
  spots(r) {
    // in a channel crossing near the middle, looking down the channel
    const out = [];
    for (const [a, b] of [[0, 0], [-1, 0], [0, -1], [1, 1]]) {
      const u = a * SU, v = b * SV; // channel crossings: the blocks' corners
      out.push({ g: r.f.grid(u, v - SV * 0.3), look: r.f.grid(u, v + SV) });
    }
    return out;
  },
};

function plan(r) {
  const T = [], f = r.f;
  const [ux, uz] = f.dir(1, 0), [vx, vz] = f.dir(0, 1);
  const seg = (u0, v0, u1, v1) => {
    // one dike between two junctions: an earth bank with a grassy top and a plank walk
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2, along = u0 === u1 ? [vx, vz] : [ux, uz];
    const hl = Math.max(Math.abs(u1 - u0), Math.abs(v1 - v0)) / 2 + DW;
    const [x, z] = f.grid(um, vm);
    T.push({ x, z, build(out) {
      const b = out.plain;
      b.obox(x, z, along[0], along[1], hl, DW, -1.2, 0.5, DIKE_SIDE, { top: DIKE_SIDE });
      b.obox(x, z, along[0], along[1], hl, DW - 1.2, 0.5, 1.15, DIKE_TOP);
      b.obox(x, z, along[0], along[1], hl - 1, 0.55, 1.15, 1.22, WOOD);
      // a sluice frame in the middle
      const [px, pz] = [-along[1], along[0]];
      for (const sg of [-1, 1]) b.cyl(x + px * sg * (DW - 0.4), z + pz * sg * (DW - 0.4), 0.5, 2.8, 0.15, 0.15, 5, WOOD_DARK);
      b.obox(x, z, px, pz, DW - 0.2, 0.2, 2.6, 2.9, WOOD_DARK);
    } });
  };
  for (let iu = -r.nU; iu < r.nU; iu++)
    for (let iv = -r.nV; iv < r.nV; iv++) {
      if (!inFarm(r, iu, iv)) continue;
      const u0 = iu * SU + CH / 2, v0 = iv * SV + CH / 2;
      for (let a = 0; a <= 2; a++) for (let b = 0; b < 2; b++) seg(u0 + a * PU, v0 + b * PV, u0 + a * PU, v0 + (b + 1) * PV);
      for (let b = 0; b <= 2; b++) for (let a = 0; a < 2; a++) seg(u0 + a * PU, v0 + b * PV, u0 + (a + 1) * PU, v0 + b * PV);
      const rng = rngFor(r, (iu + 50) * 100 + iv + 50);
      // a casone on one corner of most blocks
      if (rng() < 0.7) {
        const cu = u0 + (rng() < 0.5 ? 0 : 2 * PU), cv = v0 + (rng() < 0.5 ? 0 : 2 * PV);
        const [x, z] = f.grid(cu, cv);
        T.push({ x, z, build(out) { out.plain.obox(x, z, ux, uz, 5, 5, -1.2, 1.15, DIKE_SIDE, { top: DIKE_TOP }); casone(out.plain, x, z, 1.15, rng() * 6.28, 0.65); } });
      }
      // a lift net out over the channel on one side
      if (rng() < 0.6) {
        const side = rng() < 0.5 ? -1 : 1;
        const cu = u0 + PU * (0.5 + rng()), cv = side < 0 ? v0 - 4 - 9 : v0 + 2 * PV + 4 + 9;
        const [x, z] = f.grid(cu, cv);
        const [hx, hz] = f.grid(cu, side < 0 ? v0 - 2 : v0 + 2 * PV + 2);
        const G = greatNet(r); // (room left for the one you work yourself)
        if (Math.hypot(cu - G.u, cv - G.v + 9) > 38) T.push({ x, z, build(out) {
          const b = out.plain, net = col('#4a5a48');
          // the net: a square frame hung from a long boom, poles at the corners
          for (const [a, c] of [[-4, -4], [4, -4], [4, 4], [-4, 4]]) {
            const p = [x + ux * a + vx * c, z + uz * a + vz * c];
            b.rod([p[0], 0.4, p[1]], [x, 4.5, z], 0.04, WOOD_DARK);
          }
          b.quad([x - ux * 4 - vx * 4, 0.4, z - uz * 4 - vz * 4], [x + ux * 4 - vx * 4, 0.4, z + uz * 4 - vz * 4], [x + ux * 4 + vx * 4, 0.4, z + uz * 4 + vz * 4], [x - ux * 4 + vx * 4, 0.4, z - uz * 4 + vz * 4], net, [0, 1, 0]);
          b.rod([hx, 1.2, hz], [x, 5, z], 0.12, WOOD);
          b.cyl(hx, hz, 0.5, 3, 0.18, 0.18, 5, WOOD_DARK);
          // no obstacle: the net hangs over the water and boats pass under/through it
        } });
      }
    }
  // posts and lamps marking the entrance channels on the outer edge
  for (const sgU of [-1, 1]) for (let iv = -r.nV; iv <= r.nV; iv++) {
    const v = iv * SV, u = sgU * (r.nU * SU + 20);
    for (const off of [-12, 12]) {
      const [x, z] = f.grid(u, v + off);
      T.push({ x, z, build(out) {
        const top = pile(out, x, z, 3.3, 0.17, true);
        out.glow.box(x - 0.12, top, z - 0.12, x + 0.12, top + 0.25, z + 0.12, GLOW);
        out.navLights.push({ g: [x, z], y: top + 0.4, kind: 'amber' });
      } });
    }
  }
  return T;
}

/** the one great lift net you can work yourself (attractions/liftNet.js): by the sluice in the middle of a dike, over the
 *  channel. In the farm's frame: u, v at the water's edge there, the channel toward -v */
export function greatNet(r) {
  for (const [iu, iv] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) if (inFarm(r, iu, iv)) return { u: iu * SU + CH / 2 + PU / 2, v: iv * SV + CH / 2 - DW };
  return { u: CH / 2 + PU / 2, v: CH / 2 - DW };
}

export { PU as FARM_PU, PV as FARM_PV, CH as FARM_CH };
