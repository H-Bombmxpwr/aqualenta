// The deep trench: a round hole in the lagoon floor, about 70 m down where the rest of the lakes stop at 55.
// From a boat it is a disc of deep blue water with a paler ring over the rim (environment/water.js) and an old
// diving station riding over it; from a submarine it is a cliff edge, and at the bottom old wooden wrecks
// lit by glowing algae (world/below/wrecks.js). It has no land: its floor is handed to the seabed through
// `bed` (world/below/seabed.js), so a sub dives deep inside the rim and is lifted back to the ordinary lake
// depth as it crosses out, the way the bottom rising toward an island lifts it.
//
// The station floats: a tarred timber raft on one anchor chain straight down to the floor, with a little
// tiled deck house, a timber derrick swinging a bronze diving bell, a hand-cranked air pump and oil lamps.
// Nothing of it reaches below the raft's own hull but the chain, so a sub passes under it (its collision
// circles are marked `float`).
import { hash, vnoise } from '../../core/rng.js';
import { frame, buildPlanned, smooth, col, shade, WOOD, WOOD_DARK, IRON, GLOW } from './kit.js';

const RIM = 55; // m: the rim's width, from where the floor starts down to where it is all the way down
const DECK = 0.55; // the station's deck over the water
const SU = 7, SV = 4.5; // the raft: half long, half wide
const TAR = col('#2b241d'), PLANK = col('#8a6a48'), PLANK2 = col('#7a5c3e'), OCHRE = col('#c98a4b');
const OXIDE = col('#8e4a32'), TILES = col('#9a4f36'), BRONZE = col('#8a6a3a'), BRASS = col('#b8913f');
const ROPE = col('#b59a6a'), CHAIN = col('#3a3632'), CANVAS = col('#d8ccb0'), FLAG = col('#a8322a');

/** the trench's own floor at grid point (gx, gz): m against the datum (0 outside, where the seabed is its own) */
function bed(r, gx, gz) {
  const q = Math.hypot(gx - r.cx, gz - r.cz);
  const e = r.R - q; // m in from the rim's outer edge
  if (e <= 0) return 0;
  const s = smooth(e / RIM);
  return -s * (r.D + 2.5 * vnoise(gx / 40, gz / 40, 9991));
}

export default {
  kind: 'deepTrench', type: 'lagoon', label: 'Deep trench', group: 'Lagoon',
  water: 300,
  names: ['Fossa Profonda', 'Abisso Turchino', 'Pozzo del Nocchiero', 'Buca dei Relitti', 'Gola Scura', 'Fondo delle Lanterne', 'Pozzo Grande'],
  size: (h) => ({ ext: 640 + h(3) * 60 }),
  make(r) {
    const g = (n) => hash(r.I, r.J, 9990 + n);
    r.R = r.ext - 450; // m to the rim's outer edge (its water reaches ~300 m past that)
    r.D = 68 + g(0) * 5; // m down at the bottom
    r.f = frame(r.cx, r.cz, r.yaw);
    // the station rides a little off the middle, the wrecks lie about the floor away from its chain
    const sa = g(1) * 6.28, sd = r.R * 0.15;
    r.station = { u: Math.cos(sa) * sd, v: Math.sin(sa) * sd };
    r.station.g = r.f.grid(r.station.u, r.station.v);
    r.chain = r.f.grid(r.station.u - SU + 0.6, r.station.v + SV + 0.35); // where the chain hangs from (the bow's hawse)
    r.wrecks = [];
    const kinds = ['galley', 'cog', 'barge', 'galley', 'cog'];
    for (let k = 0; k < 16 && r.wrecks.length < 4; k++) {
      const a = hash(r.I + k, r.J, 9993) * 6.28, d = 25 + hash(r.I + k, r.J, 9994) * (r.R - RIM - 45);
      const gx = r.cx + Math.cos(a) * d, gz = r.cz + Math.sin(a) * d;
      if (Math.hypot(gx - r.chain[0], gz - r.chain[1]) < 34) continue;
      if (r.wrecks.some((w) => Math.hypot(w.g[0] - gx, w.g[1] - gz) < 46)) continue;
      r.wrecks.push({ g: [gx, gz], yaw: hash(r.I + k, r.J, 9995) * 6.28, kind: kinds[r.wrecks.length], tilt: (hash(r.I + k, r.J, 9996) - 0.5) * 0.7, seed: r.I * 31 + r.J * 7 + k });
    }
  },
  // no land of its own (its water hugs the rim instead: see reach)
  sdf: () => 1e3,
  /** how far grid point (gx, gz) is from the trench's rim: its lagoon reaches `water` m past it */
  reach: (r, gx, gz) => Math.hypot(gx - r.cx, gz - r.cz) - r.R,
  bed,
  /** the deep water, for the surface's colour and the map: centre and radius (grid) of the dark disc */
  deep: (r) => ({ g: [r.cx, r.cz], R: r.R - RIM * 0.45 }),
  build(out, r, ci, cj, quality) {
    buildPlanned(out, r, () => plan(r), ci, cj, quality);
  },
  spots(r) {
    const s = r.station.g;
    return [0.4, 2.5, 4.3].map((a) => ({ g: [s[0] + Math.cos(r.yaw + a) * 95, s[1] + Math.sin(r.yaw + a) * 95], look: s }));
  },
  /** the lion (bronze, or a world's silver one): on the floor a few metres from the foot of the station's chain,
   *  so whatever leads you to it leads you to the station */
  lionSpot(r) {
    return { g: r.f.grid(r.station.u - SU + 0.6 + 8, r.station.v + SV + 0.35 + 3) };
  },
  mapShapes(r) {
    const { g, R } = this.deep(r), out = [];
    const ring = (rad) => Array.from({ length: 40 }, (_, k) => [g[0] + Math.cos((k / 40) * 6.283) * rad, g[1] + Math.sin((k / 40) * 6.283) * rad]);
    out.push({ poly: ring(r.R - RIM * 0.1), fill: 'rgba(40,110,160,0.55)' }); // (the paler water over the rim)
    out.push({ poly: ring(R), fill: '#0f2f6e' });
    const P = (u, v) => r.f.grid(r.station.u + u, r.station.v + v);
    out.push({ poly: [P(-SU, -SV), P(SU, -SV), P(SU, SV), P(-SU, SV)], fill: '#a5794a', stroke: '#4a3322' });
    return out;
  },
};

function plan(r) {
  const T = [];
  const [x, z] = r.station.g;
  T.push({ x, z, build: (out, quality) => station(out, r, quality) });
  return T;
}

/** the diving station, in its own frame (u along the raft, v across; the bell side at +v) */
function station(out, r, quality) {
  const b = out.plain, gl = out.glow, f = r.f, su = r.station.u, sv = r.station.v;
  const P = (u, y, v) => { const [gx, gz] = f.grid(su + u, sv + v); return [gx, y, gz]; };
  const box = (bb, u0, y0, v0, u1, y1, v1, c, opts) => {
    // (a box in the station's frame: obox wants a centre, the frame's u direction and half sizes)
    const [cx, cz] = f.grid(su + (u0 + u1) / 2, sv + (v0 + v1) / 2), [dx, dz] = f.dir(1, 0);
    bb.obox(cx, cz, dx, dz, (u1 - u0) / 2, (v1 - v0) / 2, y0, y1, c, opts);
  };
  const rod = (bb, a, c, rr, colr) => bb.rod(P(...a), P(...c), rr, colr);
  b.afloat(() => {
    // the raft: a tarred hull of heavy timbers riding low, the planked deck on top
    box(b, -SU, -0.7, -SV, SU, DECK - 0.12, SV, TAR);
    for (let k = 0; k < 9; k++) {
      const v0 = -SV + (k * 2 * SV) / 9;
      box(b, -SU + 0.05, DECK - 0.14, v0 + 0.03, SU - 0.05, DECK, v0 + (2 * SV) / 9 - 0.03, shade(k % 2 ? PLANK : PLANK2, 0.92 + 0.16 * hash(k, r.I, 9997)));
    }
    // rubbing strakes round the sides, and old tyres of rope hung over as fenders
    for (const s of [-1, 1]) box(b, -SU - 0.08, DECK - 0.45, s * SV - 0.1, SU + 0.08, DECK - 0.25, s * SV + 0.1, WOOD_DARK);
    for (const u of [-4.5, -1.5, 1.5, 4.5]) box(b, u - 0.3, -0.1, -SV - 0.22, u + 0.3, 0.4, -SV - 0.08, ROPE);
    // the deck house at the -u end: ochre planks, a tiled roof, a door and two small windows
    const H0 = -SU + 0.4, H1 = -SU + 4.4, V0 = -SV + 0.4, V1 = SV - 1.6;
    box(b, H0, DECK, V0, H1, DECK + 2.3, V1, OCHRE);
    for (let k = 0; k <= 6; k++) { const u = H0 + ((H1 - H0) * k) / 6; box(b, u - 0.04, DECK, V0 - 0.04, u + 0.04, DECK + 2.3, V0, shade(OCHRE, 0.8)); }
    box(b, H1, DECK + 0.02, -0.5, H1 + 0.04, DECK + 1.95, 0.5, OXIDE); // the door, facing down the deck
    for (const v of [V0 + 0.9, V1 - 0.9]) box(gl, H1 + 0.01, DECK + 1.2, v - 0.35, H1 + 0.03, DECK + 1.75, v + 0.35, GLOW);
    // the roof: two tiled slopes over the house's length, a ridge along the middle
    const rv = (V0 + V1) / 2, rw = (V1 - V0) / 2 + 0.35, eave = DECK + 2.3, ridge = eave + 1.2;
    for (const s of [-1, 1]) {
      const A = P(H0 - 0.35, eave - 0.1, rv + s * rw), B = P(H1 + 0.35, eave - 0.1, rv + s * rw), C = P(H1 + 0.35, ridge, rv), D = P(H0 - 0.35, ridge, rv);
      b.quad(A, B, C, D, TILES, [0, 1, 0]);
    }
    for (const u of [H0 - 0.35, H1 + 0.35]) b.tri(P(u, eave - 0.1, rv - rw), P(u, eave - 0.1, rv + rw), P(u, ridge, rv), shade(OCHRE, 0.9), [1, 0, 0]);
    box(b, H0 + 0.8, ridge - 0.3, rv - 0.25, H0 + 1.3, ridge + 0.7, rv + 0.25, col('#8a5a44')); // a stovepipe chimney (brick)
    // a rail round the open deck: posts and a rope, with a gap where the bell goes over the side
    const posts = [];
    for (let u = H1 + 0.8; u <= SU - 0.2; u += 1.6) posts.push([u, -SV + 0.15], [u, SV - 0.15]);
    for (let v = -SV + 1.5; v <= SV - 1.5; v += 1.5) posts.push([SU - 0.15, v]);
    for (const [u, v] of posts) {
      if (v > 0 && Math.abs(u - 1.6) < 1.9) continue; // (the bell's gap)
      box(b, u - 0.06, DECK, v - 0.06, u + 0.06, DECK + 1.0, v + 0.06, WOOD);
    }
    for (const s of [-1, 1]) {
      const v = s * (SV - 0.15);
      if (s < 0) rod(b, [H1 + 0.8, DECK + 0.9, v], [SU - 0.2, DECK + 0.9, v], 0.025, ROPE);
      else { rod(b, [H1 + 0.8, DECK + 0.9, v], [-0.3, DECK + 0.9, v], 0.025, ROPE); rod(b, [3.5, DECK + 0.9, v], [SU - 0.2, DECK + 0.9, v], 0.025, ROPE); }
    }
    // the derrick: two timber sheerlegs leaning out over the side, a block at their head, the bell hung below
    const hu = 1.6, hv = SV + 2.1, hy = DECK + 6.2;
    for (const du of [-1.6, 1.6]) rod(b, [hu + du, DECK, SV - 0.6], [hu, hy, hv], 0.11, WOOD);
    rod(b, [hu, hy, hv], [hu, DECK, -0.6], 0.06, ROPE); // the backstay to a deck ring
    box(b, hu - 0.18, hy - 0.5, hv - 0.15, hu + 0.18, hy, hv + 0.15, IRON); // the block
    const bellTop = DECK + 2.3;
    rod(b, [hu, hy - 0.5, hv], [hu, bellTop + 1.45, hv], 0.03, ROPE);
    const [bx, bz] = f.grid(su + hu, sv + hv);
    b.cyl(bx, bz, bellTop, bellTop + 1.1, 0.95, 0.72, 12, BRONZE, { noTop: true });
    b.dome(bx, bz, bellTop + 1.1, 0.72, BRONZE, 12, 3, 0.45);
    b.cyl(bx, bz, bellTop - 0.08, bellTop + 0.06, 1.0, 1.0, 12, BRASS, { noTop: true }); // its rim
    for (let k = 0; k < 4; k++) { // round ports of thick glass
      const a = (k / 4) * 6.283 + 0.4, px = bx + Math.cos(a) * 0.86, pz = bz + Math.sin(a) * 0.86;
      gl.cyl(px, pz, bellTop + 0.45, bellTop + 0.7, 0.12, 0.12, 6, col('#9fd6c8'));
    }
    // the hand-cranked air pump: a chest with a big flywheel each side, and the hose down to the bell
    const pu = 4.2, pv = 1.6;
    box(b, pu - 0.6, DECK, pv - 0.4, pu + 0.6, DECK + 1.0, pv + 0.4, OXIDE, { top: BRASS });
    for (const s of [-1, 1]) {
      const cv = pv + s * 0.55, cy = DECK + 0.95, R = 0.55;
      for (let k = 0; k < 8; k++) {
        const a0 = (k / 8) * 6.283, a1 = ((k + 1) / 8) * 6.283;
        rod(b, [pu + Math.cos(a0) * R, cy + Math.sin(a0) * R, cv], [pu + Math.cos(a1) * R, cy + Math.sin(a1) * R, cv], 0.035, IRON);
        if (k % 2 === 0) rod(b, [pu, cy, cv], [pu + Math.cos(a0) * R, cy + Math.sin(a0) * R, cv], 0.02, IRON);
      }
      rod(b, [pu + R, cy, cv], [pu + R, cy, cv + s * 0.25], 0.03, WOOD); // the crank's handle
    }
    rod(b, [pu - 0.6, DECK + 0.5, pv], [hu + 0.4, DECK + 0.2, SV - 0.4], 0.05, col('#3d3a30'));
    rod(b, [hu + 0.4, DECK + 0.2, SV - 0.4], [hu + 0.3, bellTop + 1.3, hv - 0.5], 0.05, col('#3d3a30'));
    // coils of rope, a sea chest, a diver's copper helmet on it, a canvas-covered heap
    for (const [u, v, rr] of [[2.2, -2.6, 0.6], [5.6, -2.9, 0.45]]) { const [cx, cz] = f.grid(su + u, sv + v); b.cyl(cx, cz, DECK, DECK + 0.32, rr, rr, 10, ROPE); }
    box(b, -1.2, DECK, -3.6, 0.2, DECK + 0.6, -2.7, WOOD_DARK, { top: shade(WOOD_DARK, 1.2) });
    { const [cx, cz] = f.grid(su - 0.5, sv - 3.15); b.dome(cx, cz, DECK + 0.6, 0.27, col('#b06a3a'), 8, 3); }
    box(b, 5.3, DECK, 0.0, 6.6, DECK + 0.7, 1.2, CANVAS);
    // the flag mast on the house's ridge end: a pennant (red over the water: a diver down)
    rod(b, [H0 + 0.4, ridge, rv], [H0 + 0.4, ridge + 4.2, rv], 0.05, WOOD);
    b.tri(P(H0 + 0.4, ridge + 4.15, rv), P(H0 + 0.4, ridge + 3.45, rv), P(H0 + 2.2, ridge + 3.8, rv + 0.15), FLAG, [0, 0, 1]);
    // oil lamps on two posts and under the derrick's head (they light at night)
    for (const [u, v, y] of [[SU - 0.3, -SV + 0.3, DECK + 1.6], [SU - 0.3, SV - 0.3, DECK + 1.6], [hu, hv, hy - 0.9]]) {
      if (y < hy - 1) box(b, u - 0.05, DECK, v - 0.05, u + 0.05, y - 0.15, v + 0.05, WOOD);
      box(b, u - 0.15, y - 0.15, v - 0.15, u + 0.15, y + 0.2, v + 0.15, IRON);
      box(gl, u - 0.11, y - 0.12, v - 0.11, u + 0.11, y + 0.15, v + 0.11, GLOW);
    }
    // the anchor chain: out of the bow's hawse and straight down to the floor
    const cu = -SU + 0.6, cv = SV + 0.35, foot = bed(r, r.chain[0], r.chain[1]) - 0.3;
    if (quality >= 1) {
      // links of alternate turn, every 0.36 m
      const step = 0.36;
      for (let y = DECK - 0.3, k = 0; y > foot; y -= step, k++) {
        const y1 = Math.max(foot, y - step - 0.08), o = 0.08;
        if (k % 2) { rod(b, [cu - o, y, cv], [cu - o, y1, cv], 0.025, CHAIN); rod(b, [cu + o, y, cv], [cu + o, y1, cv], 0.025, CHAIN); }
        else { rod(b, [cu, y, cv - o], [cu, y1, cv - o], 0.025, CHAIN); rod(b, [cu, y, cv + o], [cu, y1, cv + o], 0.025, CHAIN); }
      }
    } else rod(b, [cu, DECK - 0.3, cv], [cu, foot, cv], 0.07, CHAIN);
  });
  // a sub slips under it (float); a boat bumps it like any moored pontoon
  for (const u of [-SU + SV, SU - SV]) out.obstacles.push({ g: f.grid(su + u, sv), r: SV + 0.3, a: 'pontoon', float: true });
}
