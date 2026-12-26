// The submarines: a two-seat mini-sub and a twenty-metre tourist sub with a row of portholes. Both drive
// like boats on the surface; E steps them down a level at a time (surface -> periscope depth -> deep) and
// back up again, and they hold that depth by themselves. How deep they may go comes from the seabed
// (world/below/seabed.js): canals are periscope depth at most, only the open lagoon is deep, and when the
// bottom rises ahead (an island's slope, a canal mouth, the tide going out) they come up on their own.
// The river-and-locks region is surface only.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { sdfWorld, toGrid } from '../world/layout.js';
import { TIDE } from '../environment/tide.js';
import { seabedDepth, limitFor, MAX as LAKE_MAX } from '../world/below/seabed.js';
import { regionAtPoint } from '../world/regions/index.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Bubbles } from './bubbles.js';
import { whereAmI } from '../world/whereAmI.js';
import { IS_TOUCH } from '../core/settings.js';

const SURFACE = 0, PERISCOPE = 1, DEEP = 2;
const LEVEL_NAMES = ['Surfaced', 'Periscope depth', 'Deep'];
const CLEAR = 0.8; // m kept between the keel and the bottom at periscope depth
const DEEP_CLEAR = 2; // m kept under the keel down deep (cfg.clear for a sub that wants more)

// per sub: peri = depth (m) of the waterline at periscope depth (just the tower's top and the periscope
// stay out); keel = how far the hull reaches below its surfaced waterline; maxDeep = the deepest it dives;
// under = thrust kept submerged (the mini-sub is quicker on the surface, the tourist sub barely notices)
// sail = height of the tower's top above the surfaced waterline; rate = how fast it sinks (m/s)
export const SUBS = {
  minisub: { peri: 1.7, keel: 0.85, maxDeep: 22, under: 0.5, sail: 1.7, rate: 3.9 },
  // (at periscope depth only the sail's cap, the mast and the periscope stay out)
  tourist: { peri: 3.35, keel: 1.45, maxDeep: 30, under: 0.85, sail: 3.45, rate: 3.9 },
  // the big one (a big ship: B cycles it on a lake): only the lakes are deep enough even for periscope depth
  // (clear: it keeps 6 m under its keel down deep; with only 2 it looked to be dragging along the bottom)
  military: { peri: 11.2, keel: 6.5, maxDeep: 45, under: 0.95, sail: 11.7, periScale: 3, rate: 10.5, clear: 6 },
  // the hidden yellow one (L): the top of its tower and its curling periscopes stay out at periscope depth
  yellowsub: { peri: 3.5, keel: 1.1, maxDeep: 26, under: 0.7, sail: 3.7, rate: 3.9 },
};

/** how deep the floor must be (m of water) for a sub of this type walled into a deep trench to go there: deeper than
 * the lakes ever get, or deeper still for a hull whose own limit needs more (see Submarine.walled) */
export const trenchWall = (type) => { const c = SUBS[type]; return Math.max(LAKE_MAX + 2, c.maxDeep + 2 + c.keel + (c.clear || DEEP_CLEAR)); };

// how deep the big ships' hulls reach (m): a sub whose tower top is shallower than this hits them
export const DRAFT = { barge: 5, garbage: 5, cruise: 8, liner: 9, galleon: 4, iron: 8 };

/** a submerged sub slips under boat b: anything small, and a big ship once it's deeper than its keel */
export function passesUnder(p, b) {
  if (!p.submerged) return false;
  const d = DRAFT[b.type];
  return !d || p.subTop > d + 0.5;
}

/** a hull of revolution along z: profile [[z, r], ...] from stern to bow, centred at height yc */
function lathe(b, profile, yc, color, seg = 10) {
  for (let i = 0; i < profile.length - 1; i++) {
    const [z0, r0] = profile[i], [z1, r1] = profile[i + 1];
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2, am = (a0 + a1) / 2;
      const p = (z, r, a) => [Math.cos(a) * r, yc + Math.sin(a) * r, z];
      b.quad(p(z0, r0, a0), p(z0, r0, a1), p(z1, r1, a1), p(z1, r1, a0), color, [Math.cos(am), Math.sin(am), (r0 - r1) / Math.max(0.01, z1 - z0)]);
    }
  }
  // cap both ends
  for (const [[z, r], nz] of [[profile[0], -1], [profile[profile.length - 1], 1]])
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
      b.tri([0, yc, z], [Math.cos(a0) * r, yc + Math.sin(a0) * r, z], [Math.cos(a1) * r, yc + Math.sin(a1) * r, z], color, [0, 0, nz]);
    }
}

/** the stern: a cross of fins and the propeller's shaft (the propeller itself spins: Submarine.prop).
 * up: how far the upper rudder rises, in r (the big sub's stays low, under its after casing) */
function stern(b, z, r, yc, color, dark, up = 1.5) {
  b.box(-0.05, yc - r * 1.5, z - 0.1, 0.05, yc + r * up, z + r * 0.9, color); // rudder fin, up and down
  b.box(-r * 1.5, yc - 0.05, z - 0.1, r * 1.5, yc + 0.05, z + r * 0.9, color); // dive planes
  b.rod([0, yc, z - 0.5], [0, yc, z + 0.2], r * 0.18, dark); // the shaft and hub
}

/** the two-seat mini-sub, 8 m, nose +z: yellow, with a clear acrylic bow and a squat tower */
export function modelMiniSub(b, pal = null) {
  const body = col(pal ? pal.body : '#f2c230'), trim = col(pal ? pal.trim : '#1f2a3a');
  const glass = col('#7fb3c8'), dark = col('#222428'), steel = col('#8a8f96');
  const yc = 0.15, R = 1.0;
  lathe(b, [[-4, 0.25], [-3.4, 0.6], [-2.2, 0.92], [0, R], [2.4, R], [3.2, 0.85]], yc, body);
  lathe(b, [[3.2, 0.85], [3.7, 0.6], [4, 0.15]], yc, glass); // the acrylic bow bubble the two seats look out of
  b.box(-R - 0.01, yc - 0.12, -2.6, R + 0.01, yc + 0.02, 2.6, trim); // a dark band along each side
  // the tower (the sail): hatch on top, a little window forward
  b.box(-0.45, yc + 0.85, -0.6, 0.45, yc + 1.55, 1.2, body, { top: shade(body, 1.1) });
  b.box(-0.46, yc + 1.15, 0.85, 0.46, yc + 1.4, 1.21, glass);
  b.cyl(0, 0.2, yc + 1.55, yc + 1.62, 0.32, 0.32, 10, steel); // the hatch
  stern(b, -3.7, 0.55, yc, body, dark);
  b.box(-0.7, yc + 0.5, 2.6, 0.7, yc + 0.6, 3.0, trim); // bow planes
  return {
    sternZ: -4, gunwale: yc + R, noOutboard: true, noNavLights: true, hideDriver: true, // (the crew ride inside)
    sidePlate: [-1.7, yc + 0.42, 1.8], // (the name on its flanks: the tail is a rounded cone)
    driver: [0, yc + 1.55, 0.2], passenger: [0, yc + 0.2, 3.1], eye: [0, yc + 2.7, 0.6], deckY: yc + 1.55, // (eye: the crow's nest, a metre over the tower)
    periscope: [0, yc + 1.55, 0.7], searchlight: [0, yc + 1.6, 1.0], // (the Q lamp: on the tower's front edge)
    prop: [0, yc, -4.2], propR: 0.42,
  };
}

/** the tourist sub, 20 m, nose +z: white with a blue stripe, a row of portholes down each side, a big
 * acrylic viewing dome at the bow, a railed walkway on top and a sail forward for the skipper */
export function modelTouristSub(b, pal = null) {
  const body = col(pal ? pal.body : '#efece4'), trim = col(pal ? pal.trim : '#1d5fa8');
  const glass = col('#21384a'), dome = col('#7fb3c8'), dark = col('#222428'), steel = col('#8a8f96'), deck = col('#b9b3a6');
  const yc = 0.35, R = 1.8;
  lathe(b, [[-10, 0.35], [-8.5, 1.1], [-6, 1.65], [-3, R], [5, R], [7.5, 1.6], [8.6, 1.25]], yc, body, 12);
  lathe(b, [[8.6, 1.25], [9.3, 1.0], [9.8, 0.55], [10, 0.15]], yc, dome, 12); // the viewing dome
  b.box(-0.9, yc - 0.15, 8.45, 0.9, yc - 0.05, 9.1, trim); // (its frame)
  // the blue stripe and the portholes below it, standing just proud of the hull
  b.box(-R - 0.04, yc + 0.2, -7, R + 0.04, yc + 0.45, 7.6, trim);
  for (const sg of [-1, 1])
    for (let z = -5.5; z <= 6.5; z += 1.5) {
      b.box(sg * (R + 0.02) - 0.05, yc - 0.47, z - 0.42, sg * (R + 0.02) + 0.05, yc + 0.12, z + 0.42, steel); // the rim
      b.box(sg * (R + 0.08) - 0.03, yc - 0.4, z - 0.34, sg * (R + 0.08) + 0.03, yc + 0.05, z + 0.34, glass);
    }
  // the walkway on top, with stanchions and a rail each side, and the boarding hatch aft
  const top = yc + R;
  // (only as far aft as the hull stays full: past that it tapers away and the deck hung out over nothing)
  b.box(-0.9, top - 0.1, -3.8, 0.9, top + 0.08, 6.6, deck, { top: shade(deck, 1.08) });
  for (const sg of [-1, 1]) {
    for (let z = -3.6; z <= 3.5; z += 1.775) b.rod([sg * 0.85, top + 0.08, z], [sg * 0.85, top + 0.85, z], 0.025, steel);
    b.rod([sg * 0.85, top + 0.85, -3.6], [sg * 0.85, top + 0.85, 3.5], 0.03, steel);
  }
  b.cyl(0, -2.6, top + 0.08, top + 0.3, 0.45, 0.45, 10, steel); // the hatch the riders climb down
  b.box(-0.08, top + 0.3, -3.1, 0.08, top + 0.4, -2.1, dark); // its handle
  // the sail: the skipper's windows wrap round its front, a trim cap on top, a mast with the nav light
  b.box(-0.7, top, 3.6, 0.7, top + 1.3, 6.2, body, { top: shade(body, 1.1) });
  b.box(-0.74, top + 0.7, 5.3, 0.74, top + 1.08, 6.0, glass); // side windows (proud of the sides)
  b.box(-0.6, top + 0.7, 6.2, 0.6, top + 1.08, 6.26, glass); // the windscreen (proud of the front)
  b.box(-0.76, top + 1.3, 3.55, 0.76, top + 1.42, 6.28, trim);
  b.rod([0, top + 1.42, 5.4], [0, top + 2.3, 5.4], 0.04, steel); // (forward of the lion on the cap)
  b.box(-0.08, top + 2.3, 5.32, 0.08, top + 2.42, 5.48, col('#f2f0ea'));
  // a lamp on each bow plane and the planes themselves
  b.box(-R - 0.9, yc - 0.05, 6.4, R + 0.9, yc + 0.05, 7.2, trim);
  stern(b, -9.6, 0.9, yc, body, dark);
  return {
    sternZ: -10, gunwale: top, noOutboard: true, noNavLights: true, hideDriver: true, // (the crew ride inside)
    sidePlate: [-1.75, yc + 0.34, 2.8], // (the name on the blue stripe, between the portholes and the rail)
    driver: [0, top + 1.3, 4.6], passenger: [0.5, top + 0.08, 0], eye: [0, top + 1.65, 7.15], deckY: top + 0.08, // (eye: a metre out in front of the sail's cap, the viewing dome in sight below, as the mini-sub's bow is)
    periscope: [0, top + 1.42, 4.9], searchlight: [0, top + 1.45, 5.9], // (the Q lamp: on the sail's cap, forward)
    prop: [0, yc, -10.2], propR: 0.75,
  };
}

/** the military submarine, 100 m, nose +z: a long dark hull riding low, a tall sail with its planes, a
 * hump of hatches aft of it and a big cross of fins at the stern */
export function modelMilitarySub(b) {
  const hull = col('#2b2f35'), deck = col('#24272c'), dark = col('#16181b'), steel = col('#5c6168'), white = col('#d9d6cc');
  const yc = -1.5, R = 5.2, top = yc + R;
  lathe(b, [[-50, 0.6], [-44, 2.6], [-34, 4.6], [-20, R], [30, R], [40, 4.6], [46, 3.2], [49, 1.6], [50, 0.6]], yc, hull, 14);
  // the flat casing along the top, only where the hull is near full height (it used to run on out over the taper)
  b.box(-1.6, top - 0.45, -26, 1.6, top + 0.15, 33, deck, { top: shade(deck, 1.08) });
  b.box(-2.4, top - 0.3, -24, 2.4, top + 1.2, -6, deck, { top: shade(deck, 1.1) }); // the hump of hatches
  for (let z = -22; z <= -8; z += 2.8) for (const sg of [-1, 1]) b.cyl(sg * 1.2, z, top + 1.2, top + 1.3, 0.75, 0.75, 8, steel);
  // the sail: tall and narrow, rounded at the front, planes across it, masts on top
  b.box(-1.3, top, 18, 1.3, top + 8, 27, hull, { top: shade(hull, 1.12) });
  b.box(-1.0, top, 27, 1.0, top + 8, 28.4, hull, { top: shade(hull, 1.12) });
  b.box(-5.2, top + 5.6, 22, 5.2, top + 5.9, 25, hull); // the sail planes
  b.box(-1.32, top + 6.4, 24, 1.32, top + 7.4, 26.5, white); // its number board
  b.box(-1.34, top + 6.6, 24.3, 1.34, top + 7.2, 26.2, dark);
  for (const [z, h] of [[21, 2.6], [23, 3.2], [25.5, 2.2]]) b.rod([0, top + 8, z], [0, top + 8 + h, z], 0.12, steel);
  b.box(-0.5, top + 7.4, 27.6, 0.5, top + 7.9, 28.5, glassy()); // the bridge windows at the front of the sail
  stern(b, -47, 3.2, yc, hull, dark, 0.5);
  b.box(-4.5, yc - 0.1, 34, 4.5, yc + 0.1, 37, hull); // bow planes
  return {
    sternZ: -50, gunwale: top, noOutboard: true, noNavLights: true, hideDriver: true,
    driver: [0, top + 8, 24], passenger: [0, top, 0], eye: [0, top + 9.6, 28], deckY: top + 0.15, // (eye: just over the front of the sail, ahead of the masts, as the mini-sub's)
    periscope: [0, top + 8, 26.5], searchlight: [0, top + 8.05, 27.8], // (the Q lamp: atop the sail, forward)
    prop: [0, yc, -50.3], propR: 2.4,
  };
}
const glassy = () => col('#1e2c3a');

const norm3 = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross3 = (a, c) => [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]];
/** two unit vectors square to n (and to each other), for building round things that face any way */
const basis = (n) => { const u = norm3(cross3(n, Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])); return [u, cross3(n, u)]; };

/** the hidden submarine that is yellow, 14 m, nose +z, after the cartoon film's: a bulbous orange belly with an
 * up-turned nose, a yellow tail sweeping up into a cream fishtail, a cream stepped conning tower with a sunburst
 * rainbow on each side, a red seam where the two meet, two rows of red-rimmed portholes, lemon doors, a red rail
 * on the tower round four curling periscopes with red-and-white eyes, and a little red propeller under the tail */
export function modelYellowSub(b) {
  const yel = col('#ffe414'), org = col('#f2a012'), cream = col('#fff3dc'), red = col('#e0301e'), lemon = col('#fff47a');
  const port = col('#4a2a20'), white = col('#fbf7ee'), pink = col('#e58cc6'), blue = col('#2a64c4'), purple = col('#7b3d9a');
  const TOP = 3.7; // the tower's top, above the surfaced waterline

  // the hull, belly and tail in one: its half-width w and its bottom and top yb, yt at z
  const shape = (z) => {
    if (z > 3.5) { // the nose: a blunt round bulb, turned up a little
      const f = Math.min(1, (z - 3.5) / 3.55);
      const q = Math.sqrt(Math.max(0, 1 - f ** 2.5)), ym = 0.4 + 0.5 * f * f;
      return { w: 1.55 * q, yb: ym - 1.5 * q, yt: ym + 1.5 * q };
    }
    if (z > -1.2) return { w: 1.55, yb: -1.1, yt: 1.9 };
    if (z > -2.6) { const g = (-1.2 - z) / 1.4; return { w: 1.55 - 0.35 * g ** 1.5, yb: -1.1 + 0.2 * g * g, yt: 1.9 }; }
    const h = Math.min(1, (-2.6 - z) / 3.15); // the tail: narrower and rising toward the fishtail
    return { w: 1.2 - 0.78 * h, yb: -0.9 + 1.15 * h ** 1.1, yt: 1.9 + 0.8 * h };
  };
  // a point on a section (n: 2 an ellipse, higher squarer) at angle a round it (0 out to +x, PI/2 the top)
  const sec = (s, n, a, out = 0) => {
    const c = Math.cos(a), sn = Math.sin(a), e = 2 / n;
    const ym = (s.yb + s.yt) / 2, hh = (s.yt - s.yb) / 2;
    return [Math.sign(c) * Math.abs(c) ** e * (s.w + out), ym + Math.sign(sn) * Math.abs(sn) ** e * (hh + out), s.z];
  };
  // a body lofted through stations [{ z, w, yb, yt }], each facet painted paint(z, a)
  const loft = (st, n, seg, paint) => {
    for (let i = 0; i < st.length - 1; i++) {
      const A = st[i], B = st[i + 1], zm = (A.z + B.z) / 2;
      for (let k = 0; k < seg; k++) {
        const a0 = (k / seg) * Math.PI * 2 - Math.PI / 2, a1 = ((k + 1) / seg) * Math.PI * 2 - Math.PI / 2, am = (a0 + a1) / 2;
        b.quad(sec(A, n, a0), sec(A, n, a1), sec(B, n, a1), sec(B, n, a0), paint(zm, am), [Math.cos(am), Math.sin(am), 0]);
      }
    }
    for (const [s, nz] of [[st[0], -1], [st[st.length - 1], 1]]) {
      const c = [0, (s.yb + s.yt) / 2, s.z];
      for (let k = 0; k < seg; k++) {
        const a0 = (k / seg) * Math.PI * 2 - Math.PI / 2, a1 = ((k + 1) / seg) * Math.PI * 2 - Math.PI / 2;
        b.tri(c, sec(s, n, a0), sec(s, n, a1), paint(s.z, a0), [0, 0, nz]);
      }
    }
  };
  // a flat round (or oval: ru across, rv up) thing centred at c, facing n
  const disc = (c, n, ru, rv, color, k = 14) => {
    const [u, v] = basis(norm3(n));
    const p = (a) => [0, 1, 2].map((i) => c[i] + u[i] * Math.cos(a) * ru + v[i] * Math.sin(a) * rv);
    for (let i = 0; i < k; i++) b.tri(c, p((i / k) * Math.PI * 2), p(((i + 1) / k) * Math.PI * 2), color, n);
  };
  // a round tube through points pts, radius rs[i] at each
  const tube = (pts, rs, color, k = 8) => {
    const ring = (i) => {
      const t = norm3(pts[Math.min(pts.length - 1, i + 1)].map((q, j) => q - pts[Math.max(0, i - 1)][j]));
      const [u, v] = basis(t);
      return Array.from({ length: k }, (_, m) => { const a = (m / k) * Math.PI * 2; return [0, 1, 2].map((j) => pts[i][j] + (u[j] * Math.cos(a) + v[j] * Math.sin(a)) * rs[i]); });
    };
    let R0 = ring(0);
    for (let i = 1; i < pts.length; i++) {
      const R1 = ring(i);
      for (let m = 0; m < k; m++) b.quad(R0[m], R0[(m + 1) % k], R1[(m + 1) % k], R1[m], color, norm3(R0[m].map((q, j) => q - pts[i - 1][j])));
      R0 = R1;
    }
  };

  // the hull: orange belly forward of a red line down its side, yellow tail aft; across its top under the
  // tower, cream, edged in red, the red edge curving down over the nose
  const zs = [];
  for (let z = -5.75; z < 6.6; z += 0.2) zs.push(+z.toFixed(2));
  zs.push(-1.95, -1.75, 5.3, 5.45, 6.7, 6.8, 6.88, 6.95, 7.0, 7.05);
  const hull = [...new Set(zs)].sort((p, q) => p - q).map((z) => ({ z, ...shape(z) }));
  loft(hull, 2, 28, (z, a) => {
    const off = Math.abs(a - Math.PI / 2);
    if (z < -1.95) return yel;
    if (z < -1.75) return red;
    if (z < 5.3 && off < 0.62) return cream;
    if ((z < 5.3 && off < 0.72) || (z < 5.45 && off < 0.72)) return red;
    return org;
  });
  // on its skin at z, height y, side sg: the point (a hair proud) and the way it faces
  const skin = (z, y, sg, out = 0.03) => {
    const s = { z, ...shape(z) }, ym = (s.yb + s.yt) / 2, hh = (s.yt - s.yb) / 2;
    const a0 = Math.asin(Math.max(-1, Math.min(1, (y - ym) / hh))), a = sg > 0 ? a0 : Math.PI - a0;
    return { p: sec(s, 2, a, out), n: [Math.cos(a), Math.sin(a), 0] };
  };
  for (const sg of [-1, 1]) {
    // two rows of four portholes, the upper forward, the lower aft
    for (const [z, y] of [[2.0, 1.38], [2.65, 1.38], [3.3, 1.38], [3.95, 1.38], [-0.95, 0.46], [-0.3, 0.46], [0.4, 0.46], [1.05, 0.46]]) {
      const s = skin(z, y, sg), s2 = skin(z, y, sg, 0.06);
      disc(s.p, s.n, 0.3, 0.3, red);
      disc(s2.p, s2.n, 0.21, 0.21, port);
    }
    // the doors (lemon panels): a tall one forward, a low hatch amidships
    for (const [z0, z1, y0, y1] of [[3.2, 4.9, -0.9, 0.72], [0.0, 2.0, -1.0, -0.55]])
      for (let i = 0; i < 4; i++) {
        const za = z0 + ((z1 - z0) * i) / 4, zb = z0 + ((z1 - z0) * (i + 1)) / 4;
        for (let j = 0; j < 4; j++) {
          const ya = y0 + ((y1 - y0) * j) / 4, yb = y0 + ((y1 - y0) * (j + 1)) / 4;
          const p = [skin(za, ya, sg), skin(zb, ya, sg), skin(zb, yb, sg), skin(za, yb, sg)];
          b.quad(p[0].p, p[1].p, p[2].p, p[3].p, lemon, p[0].n);
        }
      }
    // the orange oval on the nose, and an orange patch on the tail
    const nose = skin(5.95, 1.55, sg, 0.03);
    disc(nose.p, norm3([nose.n[0], nose.n[1], 0.7]), 0.36, 0.15, org);
    for (let i = 0; i < 4; i++) {
      const za = -3.95 + i * 0.33, zb = za + 0.33, p = [skin(za, 1.15, sg), skin(zb, 1.15, sg), skin(zb, 1.65, sg), skin(za, 1.65, sg)];
      b.quad(p[0].p, p[1].p, p[2].p, p[3].p, org, p[0].n);
    }
  }
  // the fishtail: a flat cream fin standing at the end of the tail, scalloped down its back edge
  const fin = [[-5.65, 0.62], [-6.6, 0.5], [-6.98, 0.66], [-6.86, 1.05], [-7.02, 1.45], [-6.86, 1.85], [-7.02, 2.25], [-6.86, 2.6], [-6.95, 2.85], [-6.6, 2.95], [-5.65, 2.85]];
  const FT = 0.09;
  for (const sg of [-1, 1]) for (let i = 0; i < fin.length; i++) {
    const [z0, y0] = fin[i], [z1, y1] = fin[(i + 1) % fin.length];
    b.tri([sg * FT, 1.7, -6.3], [sg * FT, y0, z0], [sg * FT, y1, z1], cream, [sg, 0, 0]);
    if (sg > 0) b.quad([-FT, y0, z0], [FT, y0, z0], [FT, y1, z1], [-FT, y1, z1], cream, norm3([0, z1 - z0, -(y1 - y0)]));
  }

  // the conning tower, cream: rounded aft, stepping down in front, then sloping on down to the nose
  const tower = [[-1.8, 0.35, 3.25], [-1.7, 0.7, 3.5], [-1.5, 0.88, 3.65], [-1.25, 0.95, TOP], [1.45, 0.95, TOP], [1.5, 0.93, 3.2], [3.3, 0.9, 3.15], [4.2, 0.86, 2.6], [5.0, 0.7, 2.0], [5.15, 0.4, 1.85]]
    .map(([z, w, yt]) => ({ z, w, yb: 1.3, yt }));
  loft(tower, 5, 24, () => cream);
  // the sunburst rainbow on each side of it: red rays round red, pink, purple and blue arches
  for (const sg of [-1, 1]) {
    const x = sg * 0.962, cz = 0.35, cy = 2.2;
    const P = (r, a) => [x, cy + Math.sin(a) * r, cz + Math.cos(a) * r];
    for (const [r0, r1, c] of [[0.5, 0.62, red], [0.4, 0.5, pink], [0.3, 0.4, purple], [0.18, 0.3, blue]])
      for (let k = 0; k < 12; k++) {
        const a0 = (k / 12) * Math.PI, a1 = ((k + 1) / 12) * Math.PI;
        b.quad(P(r0, a0), P(r1, a0), P(r1, a1), P(r0, a1), c, [sg, 0, 0]);
      }
    for (let k = 0; k < 9; k++) {
      const a = ((k + 0.5) / 9) * Math.PI;
      b.tri(P(0.6, a - 0.12), P(0.74, a), P(0.6, a + 0.12), red, [sg, 0, 0]);
    }
  }
  // a red rail round the front of the tower's top
  const RX = 0.72, RZ0 = -0.4, RZ1 = 1.35, RH = 0.4;
  for (let z = RZ0; z <= RZ1 + 0.01; z += 0.35) for (const sg of [-1, 1]) b.rod([sg * RX, TOP, z], [sg * RX, TOP + RH, z], 0.025, red);
  for (let x = -RX; x <= RX + 0.01; x += 0.36) b.rod([x, TOP, RZ1], [x, TOP + RH, RZ1], 0.025, red);
  for (const sg of [-1, 1]) b.rod([sg * RX, TOP + RH, RZ0], [sg * RX, TOP + RH, RZ1], 0.03, red);
  b.rod([-RX, TOP + RH, RZ1], [RX, TOP + RH, RZ1], 0.03, red);
  // the four periscopes: yellow tubes up out of the tower, each curling over at the top into a trumpet that
  // ends in an eye (white, with a red middle)
  for (const [x, z, h, s] of [[-0.15, 0.4, 1.55, -1], [0.1, 0.75, 2.3, 1], [0.3, 1.05, 1.2, 1], [-0.3, 0.15, 0.95, -1]]) {
    const R = 0.42, pts = [[x, TOP - 0.1, z], [x, TOP + h * 0.5, z], [x, TOP + h, z]];
    for (let k = 1; k <= 5; k++) { const a = (k / 5) * (Math.PI / 2); pts.push([x, TOP + h + R * Math.sin(a), z + s * R * (1 - Math.cos(a))]); }
    const end = pts[pts.length - 1];
    tube(pts, pts.map((_, i) => (i < pts.length - 3 ? 0.11 : 0.11 + (i - pts.length + 4) * 0.05)), yel);
    disc([end[0], end[1], end[2] + s * 0.01], [0, 0, s], 0.27, 0.27, white);
    disc([end[0], end[1], end[2] + s * 0.03], [0, 0, s], 0.16, 0.16, red);
  }
  // the propeller's shaft, out from under the tail (the propeller itself spins: Submarine.prop)
  b.rod([0, 0.15, -4.9], [0, 0.15, -5.55], 0.07, red);
  return {
    sternZ: -7, gunwale: 1.9, noOutboard: true, noNavLights: true, hideDriver: true, // (the crew ride inside)
    sidePlate: [-1.57, -0.15, -0.2],
    driver: [0, TOP, 0.2], passenger: [0, 3.17, 2.6], eye: [0, TOP + 0.9, 3.2], deckY: 3.17, // (eye: out in front of the tower, over its lower step)
    periscope: [-0.5, TOP, 1.2], searchlight: [0, 3.18, 3.2], // (the Q lamp: on the tower's lower step, forward)
    prop: [0, 0.15, -5.6], propR: 0.38, propColor: '#e0301e',
  };
}

let PERI_GEO = null;
function periscopeGeo() {
  if (PERI_GEO) return PERI_GEO;
  const b = new MeshBuilder(false), steel = col('#5c6168');
  b.box(-0.06, 0, -0.06, 0.06, 1.3, 0.06, steel);
  b.box(-0.09, 1.2, -0.09, 0.09, 1.38, 0.2, steel); // the head, looking forward
  PERI_GEO = b.build();
  return PERI_GEO;
}

const SONAR_R = 320, SONAR_V = 140, SONAR_SHOW = 7; // m it reaches; m/s the ping spreads; s the contacts stay

const PROP_GEO = new Map();
/** a five-bladed bronze propeller of radius R, spinning about z */
function propGeo(R) {
  if (PROP_GEO.has(R)) return PROP_GEO.get(R);
  const parts = [new THREE.CylinderGeometry(R * 0.16, R * 0.1, R * 0.45, 8).rotateX(Math.PI / 2)];
  for (let k = 0; k < 5; k++) parts.push(new THREE.BoxGeometry(R * 0.34, R * 0.9, R * 0.05).translate(0, R * 0.55, 0).rotateY(0.5).rotateZ((k / 5) * Math.PI * 2));
  const g = mergeGeometries(parts);
  PROP_GEO.set(R, g);
  return g;
}
const PROP_MATS = new Map();
/** the propeller's material: bronze, or the model's own colour (the yellow one's is red) */
const propMat = (c = '#b08a4a') => PROP_MATS.get(c) || PROP_MATS.set(c, new THREE.MeshLambertMaterial({ color: c })).get(c);

export class Submarine {
  constructor(g, p, prev = null) {
    this.g = g;
    this.cfg = SUBS[p.type];
    // (V between the two subs keeps the depth level; it's clamped to what this hull may do next frame)
    this.level = prev ? prev.level : SURFACE;
    this.depth = prev ? prev.depth : 0;
    this.dir = prev ? prev.dir : 1;
    this.allowed = SURFACE;
    this.why = '';
    this.scan = 0;
    this.inLocks = false;
    // walled in a deep trench: deeper than it could ever be outside it, the trench's sides are a wall to bump (not a
    // slope to be lifted over). It may go where the floor is deeper than `wallAt` (the lakes' deepest, or deeper for
    // a big hull that holds its usual limit a little further in); E to rise lets it out
    this.walled = false; // (worked out again each frame in update)
    this.wallAt = trenchWall(p.type);
    // (as a distance field: m of floor to spare, over the cliff's steepest slope, so a hull stops about at it)
    this.wall = (x, z) => Math.min(sdfWorld(x, z), (seabedDepth(x, z) + TIDE.h - this.wallAt) / 1.3);
    this.peri = new THREE.Mesh(periscopeGeo(), g.boatMat);
    this.peri.userData.shared = true;
    const at = p.info && p.info.periscope;
    if (at) this.peri.position.set(...at);
    this.periScale = this.cfg.periScale || 1;
    this.peri.scale.setScalar(this.periScale);
    this.peri.scale.y = 0.01 * this.periScale;
    p.tilt.add(this.peri);
    // the model's own eye, on top of the sail: from the model, not from p.headLocal, which after a swap under water
    // could still hold the last sub's (the tourist sub's view sat behind its sail, the military sub's inside its hull)
    this.nest = p.info && p.info.eye ? new THREE.Vector3(...p.info.eye) : p.headLocal.clone();
    // the propeller, turning with the throttle, and the bubbles it leaves under water
    const info = p.info || {};
    this.prop = new THREE.Mesh(propGeo(info.propR || 0.5), propMat(info.propColor));
    this.prop.userData.shared = true;
    this.prop.position.set(...(info.prop || [0, 0, -(p.spec.length || 8) / 2]));
    p.tilt.add(this.prop);
    this.spin = 0;
    this.bubbles = new Bubbles(g.scene);
    this.propR = info.propR || 0.5;
    this._pw = new THREE.Vector3();
    // the sonar (G): its ring spreading through the water, and what it found
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 72).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x9ff7e0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    this.ring.visible = false;
    this.ring.frustumCulled = false;
    g.scene.add(this.ring);
    this.pingT = 0;
    this.contacts = null;
    this.periEye = new THREE.Vector3(0, 1.29 * this.periScale, 0.32 * this.periScale); // (just in front of the periscope's lens: inside its head the big sub's view was black)
  }

  /** how deep it may go here: the least room under the hull here and just ahead along its heading */
  _room(p) {
    const c = this.cfg, fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    const L = (p.spec.length || 8) / 2;
    let allowed = DEEP, water = Infinity, why = '';
    // (the stern too: a 100 m hull reaches a long way back up a slope it has just come down)
    // (walled in a trench, only the water under its own hull: the wall keeps it off the rim, so the floor ahead
    // rising is no reason to come up)
    const at = this.walled ? [-L, 0, L] : [-L, 0, L + 4, L + 4 + Math.max(0, p.forwardSpeed) * 3];
    for (const d of at) {
      const x = p.x + fx * d, z = p.z + fz * d, sdf = sdfWorld(x, z), bed = seabedDepth(x, z);
      const lim = limitFor(sdf, TIDE.h, bed);
      const w = bed + TIDE.h;
      water = Math.min(water, w);
      let a = lim === 'deep' && w - c.keel - (c.clear || DEEP_CLEAR) >= c.peri + 3 ? DEEP : lim !== 'surface' && w >= c.peri + c.keel + CLEAR ? PERISCOPE : SURFACE;
      if (a < allowed) { allowed = a; why = sdf < 20 && TIDE.h < -0.2 ? 'low tide' : a === SURFACE ? 'too shallow' : 'not deep enough'; }
    }
    if (this.inLocks) { allowed = SURFACE; why = 'the locks'; }
    this.allowed = allowed;
    this.why = why;
    this.water = water;
    return allowed;
  }

  /** the depth it holds at its level, given the water under it */
  _target() {
    const c = this.cfg;
    if (this.level === SURFACE) return 0;
    if (this.level === PERISCOPE) return c.peri;
    const room = this.water - c.keel - (c.clear || DEEP_CLEAR);
    // in a deep trench (water deeper than any lake) the sub's own limit gives way to the trench's floor, easing
    // back over the rim's slope so crossing out lifts it to its usual depth the way a shelving bottom would
    const t = Math.min(1, Math.max(0, (this.water - LAKE_MAX) / 12));
    return Math.max(c.peri, Math.min(c.maxDeep + Math.max(0, room - c.maxDeep) * t, room));
  }
  /** dived deep (not just at periscope depth): a trial started like this is an underwater one */
  get deep() { return this.level === DEEP && this.depth > 3; }

  /** straight down to the deep level here, where there's room (a shared underwater race's joiner, put in this sub
   * on the start line): true if it's down */
  diveNow(p) {
    if (this._room(p) !== DEEP) return false;
    this.level = DEEP;
    this.dir = -1;
    this.depth = this._target();
    p.lift = -this.depth;
    p.submerged = true;
    return true;
  }

  /** in a deep trench: down past the sub's usual limit, or over water deeper than any lake */
  get trench() { return this.water > LAKE_MAX || this.depth > this.cfg.maxDeep + 0.5; }

  trigger(p) {
    const g = this.g, max = this._room(p);
    if (max === SURFACE && this.level === SURFACE) {
      g.ui.toast(this.why === 'the locks' ? 'Not in the locks: surface only on the river' : this.why === 'low tide' ? 'Low tide: the canals are too shallow to dive' : 'Too shallow to dive here: find deeper water', 2600);
      return;
    }
    if (this.dir > 0 && this.level < max) this.level++;
    else { this.dir = -1; if (this.level > SURFACE) this.level--; }
    if (this.level === SURFACE) this.dir = 1;
    else if (this.level >= max) this.dir = -1;
    g.audio.whoosh();
    const next = this.level === SURFACE ? 'Surfacing' : this.level === PERISCOPE ? 'Periscope depth' : 'Diving deep';
    const more = this.level === PERISCOPE && max === PERISCOPE ? ': as deep as it goes here' : '';
    g.ui.toast(`${this.level === SURFACE ? '⬆' : '⬇'} ${next}${more}`, 2000);
  }

  /** the dive panel over the speedometer (as the fliers' flight panel): speed, depth, water under the keel,
   * heading, where you are, the sonar, and a light for how deep it may go here: green deep, amber periscope
   * depth at most, red surface only. Read a few times a second (game.js) */
  instruments(p) {
    const c = this.cfg, max = this.allowed;
    const water = Number.isFinite(this.water) ? this.water : 0;
    const under = Math.max(0, water - c.keel - this.depth);
    const why = this.why === 'the locks' ? 'surface only in the locks' : this.why === 'low tide' ? 'low tide' : 'too shallow';
    const light = max === DEEP ? { on: 'go', text: this.trench ? 'Deep trench: dives past its usual limit' : 'Deep water: can dive' }
      : max === PERISCOPE ? { on: 'mid', text: this.level === PERISCOPE ? 'Periscope depth: no deeper here' : 'Periscope depth at most' }
        : { on: 'stop', text: `Can’t dive: ${why}` };
    const key = (k, touch) => (IS_TOUCH ? touch : k);
    const down = this.level < max, up = this.level > SURFACE;
    const next = this.dir > 0 && down ? `${key('E', 'Tap ✦')}: ${this.level === SURFACE ? 'dive to periscope depth' : 'dive deep'}`
      : up ? `${key('E', 'Tap ✦')}: ${this.level === DEEP ? 'up to periscope depth' : 'surface'}` : 'Find deeper water to dive';
    return {
      kn: Math.max(0, p.forwardSpeed) * 1.944, depth: this.depth, under, water, // (water: surface to bottom, m)
      keel: c.keel, heading: ((p.heading * 180) / Math.PI + 360) % 360,
      level: LEVEL_NAMES[this.level], light, next,
      sonar: this.pingT > SONAR_SHOW - 1.5 ? 'pinging…' : `ready (${key('G', 'the sonar button')})`,
      where: whereAmI(p.x, p.z).label, warn: under < 1.2 && this.depth > 0.5,
    };
  }

  /** G: a sonar ping. A ring spreads out through the water, and as it reaches them the minimap shows the boats,
   * the shoals of fish and anything worth salvaging round about, where they were, for a few seconds */
  ping(p) {
    const g = this.g;
    if (this.pingT > SONAR_SHOW - 1.5) return; // (let the last one spread first)
    const found = [], add = (x, z, what, label) => {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < SONAR_R) found.push({ x, z, kind: 'sonar', what, label, at: d / SONAR_V, fade: 0 });
    };
    for (const b of g.traffic.boats) add(b.x, b.z, 'boat', 'Sonar: a boat');
    for (const o of g.deepSubs.list) add(o.B.x, o.B.z, 'boat', 'Sonar: another submarine, down deep');
    for (const s of g.underwater.shoals) if (s) add(s.x, s.z, 'fish', 'Sonar: a shoal of fish');
    for (const it of g.salvage.items) add(it.x, it.z, 'salvage', `Sonar: ${it.name || 'something to salvage'}`);
    this.contacts = found;
    this.pingT = SONAR_SHOW;
    this.ringAt = [p.x, -this.depth, p.z];
    this.ring.visible = true;
    g.audio.sonar();
    const n = (w) => found.filter((c) => c.what === w).length;
    g.ui.toast(`🔊 Sonar ping · ${n('boat')} boats, ${n('fish')} shoals, ${n('salvage')} to salvage`, 2600, null, false);
  }

  _sonar(dt) {
    if (!this.contacts) return;
    this.pingT -= dt;
    const t = SONAR_SHOW - this.pingT;
    for (const c of this.contacts) c.fade = t < c.at ? 0 : Math.min(1, this.pingT / 2);
    const r = t * SONAR_V;
    this.ring.visible = r < SONAR_R;
    if (this.ring.visible) {
      this.ring.position.set(this.ringAt[0], this.ringAt[1], this.ringAt[2]);
      this.ring.scale.setScalar(Math.max(0.1, r));
      this.ring.material.opacity = 0.6 * (1 - r / SONAR_R);
    }
    if (this.pingT <= 0) this.contacts = null;
  }

  pre(dt, p, m, ctrl) {
    if (this.depth > 0.8) {
      // under water: no waves to fight, a steadier hull, and the mini-sub's thrust drops off
      m.thrust *= this.cfg.under;
      m.latDrag *= 1.4;
      m.turn *= 0.9;
    }
    return ctrl;
  }

  update(dt, p) {
    const g = this.g;
    if ((this.scan -= dt) <= 0) {
      this.scan = 0.5;
      const [gx, gz] = toGrid(p.x, p.z), r = regionAtPoint(gx, gz);
      this.inLocks = !!(r && r.K.kind === 'riverLocks');
    }
    // walled in: once down past its usual limit well inside the trench; out again once it has risen back up to it
    const deepest = this.cfg.maxDeep;
    if (!this.walled && this.depth > deepest + 1 && seabedDepth(p.x, p.z) + TIDE.h > this.wallAt + 2) this.walled = true;
    else if (this.walled && this.level !== DEEP && this.depth < deepest + 0.5) this.walled = false;
    p.wallSdf = this.walled ? this.wall : null;
    if (this.walled && p.wallPen > 0 && !(this.wallHint > 0)) {
      this.wallHint = 10;
      g.ui.toast('The trench wall: rise (E) to climb out', 2600);
    }
    this.wallHint = (this.wallHint || 0) - dt;
    const max = this._room(p);
    if (this.level > max) {
      this.level = max;
      this.dir = -1;
      g.ui.toast(max === SURFACE ? `⬆ Surfacing: ${this.why === 'the locks' ? 'the locks are surface only' : this.why === 'low tide' ? 'low tide in the canals' : 'the bottom comes up ahead'}` : '⬆ Up to periscope depth: the bottom rises ahead', 2400);
    }
    // ease towards the level's depth: slow down, quicker up, quickest when the bottom is rising
    const target = this._target(), was = this.depth;
    // (the same rates everywhere, quick enough that a trench's long way down, and back up over its rim, doesn't drag)
    const rate = target > this.depth ? this.cfg.rate : this.water - this.cfg.keel - this.depth < 1.5 ? 12 : 6;
    this.depth += Math.max(-rate * dt, Math.min(rate * dt, target - this.depth));
    const climb = (this.depth - was) / Math.max(1e-4, dt);
    p.lift = -this.depth;
    p.submerged = this.depth > 1.2;
    p.subTop = this.depth - this.cfg.sail; // (the tower's top, m under the surface)
    if (p.passenger) p.passenger.visible = false; // (passengers ride inside, at the portholes)
    // under water the hull stops rocking: level, nose a little down while diving, up while rising
    const under = this.depth > 0.6;
    p.fixedAttitude = under;
    if (under) {
      const k = Math.min(1, dt * 2);
      this.nose = (this.nose || 0) + (Math.max(-0.15, Math.min(0.15, climb * 0.08)) - (this.nose || 0)) * k;
      p.pitch = this.nose;
      p.roll = 0;
      p.pitchVel = p.rollVel = 0;
      p.heave = 0;
    }
    // the periscope slides up at periscope depth only (down again when surfaced or deep), and the C view
    // looks out of its head while it's up; otherwise from the top of the sail
    const raised = this.level === PERISCOPE;
    const up = (raised ? 1 : 0.01) * this.periScale;
    this.peri.scale.y += (up - this.peri.scale.y) * Math.min(1, dt * 3);
    if (raised && this.peri.scale.y > 0.8 * this.periScale) p.headLocal.copy(this.peri.position).add(this.periEye);
    else p.headLocal.copy(this.nest);
    p.camUnder = this.level === DEEP && p.submerged; // (the chase view follows it down)
    this._sonar(dt);
    // the propeller: spun up by the throttle, and turning a little with the way the sub carries
    const want = (p.throttle || 0) * 14 + (p.forwardSpeed || 0) * 0.6;
    this.spin += (want - this.spin) * Math.min(1, dt * 1.5);
    this.prop.rotation.z += this.spin * dt;
    // bubbles from it while it's under water: more the harder it turns
    p.tilt.updateMatrixWorld();
    const w = this._pw.copy(this.prop.position).applyMatrix4(p.tilt.matrixWorld);
    const fizz = w.y < TIDE.h - 0.4 ? Math.min(60, Math.abs(this.spin) * 3 + (this.depth - was) / Math.max(1e-4, dt) * 4) : 0;
    this.bubbles.update(dt, w.x, w.y, w.z, fizz, 0.02 + this.propR * 0.015);
    const deeper = this.level < this.allowed ? 'E: dive' : this.level > SURFACE ? 'E: rise' : '';
    this.msg = `${LEVEL_NAMES[this.level]}${this.depth > 0.5 ? ` · ${this.depth.toFixed(0)} m` : ''}${deeper ? ` · ${deeper}` : this.level === SURFACE ? ' · too shallow to dive' : ''}`;
  }

  dispose(p) {
    p.tilt.remove(this.peri);
    p.tilt.remove(this.prop);
    this.bubbles.dispose();
    this.g.scene.remove(this.ring);
    this.ring.geometry.dispose();
    this.ring.material.dispose();
    if (p.info && p.info.eye) p.headLocal.set(...p.info.eye); // (whatever hull is in place now: on a swap, the new one's)
    p.camUnder = false;
    p.lift = 0;
    p.submerged = false;
    p.subTop = 0;
    p.wallSdf = null;
    if (p.passenger) p.passenger.visible = !!p.hasPassenger;
    p.fixedAttitude = false;
    p.pitch = p.roll = 0;
  }
}
