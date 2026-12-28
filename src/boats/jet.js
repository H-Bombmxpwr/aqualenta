// The two planes you fly. The fighter (type 'jet'), in the F-35C's mould (modelLightning), plain grey, no markings:
// every carrier's E flings one off the bow catapult (carrier.js), and the parked ones on the decks are the same. The
// fortresses' own fighters, which you only watch, are in the F-16's mould (modelJet: a long slim fuselage over a chin
// intake, a bubble canopy, cropped delta wings blended in with strakes, one tall fin). The rocket
// plane (type 'rocket'), in the X-15's mould and dark green (modelRocketPlane), belongs to the sea fortresses: stop in
// a fortress's flight-line berth and E rolls it down the runway (life/fortressLife.js). Both fly like the other fliers,
// holding their height by themselves, only much faster: the fighter about 400 kn (Shift about 600) and turning tighter,
// the rocket plane about 540 kn (Shift for full burn about 1111). E lands: on your own carrier or a sea fortress's
// runway within 6 km, flown in to where it lies, or (with no carrier of yours that near) on one called up ahead of you
// over open water, guided (it comes up dead ahead on your heading; you hold it, it holds the glide slope and the wire
// catches you) or automatic. With more than one to choose from, it asks. An automatic landing is planned whole, within
// what the plane can do, and then steered with its own helm and throttle (landingPath.js): about 15 s to a carrier called
// up for it, longer back to your own or to a runway, which may lie behind you. Fly into anything (a tower, a mountain, the water, a ship, a carrier) and you're put back
// where you came from.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { sdfWorld } from '../world/layout.js';
import { whereAmI } from '../world/whereAmI.js';
import { TIDE } from '../environment/tide.js';
import { hitAhead, terrainAt } from './seaplane.js';
import { CAT } from './catapult.js';
import { planLanding, steerAlong, heightAt, HeightHold, BRAKE, GATHER, BURN, TOUCH_V } from './landingPath.js';

export const JET = { L: 15, wing: 6.25, folded: 4.4 }; // the carrier's fighter: length, and half its width, wings spread and folded
const CRUISE = 160; // m: cruising height
// m/s: slowest, full throttle, full burn with Shift
const SPEEDS = {
  jet: { min: 80, cruise: 206, ab: 309 }, // the fighter: 155, 400 and 600 kn
  rocket: { min: 90, cruise: 278, ab: 571.9 }, // the rocket plane: 175, 540 and 1111 kn (its drag takes the odd quarter of a m/s off again)
};
/** the planes you fly (both this file's Jet) */
export const PLANES = ['jet', 'rocket'];
/** every aircraft that's lent, not your own boat (the planes, and the military helicopter: seaHeli.js): each has a `home`
 *  that a crash or a teleport puts you back in your boat by */
export const LENT = [...PLANES, 'milheli'];
const APPROACH_V = TOUCH_V; // m/s over the wire
const SLOW_K = 0.07; // 1/s: on the way in, m/s of speed kept per m still to go (flat out from about 3.3 km off)
const GLIDE = Math.tan((3.5 * Math.PI) / 180); // the glide slope's gradient
const PUSH = 20; // m/s²: how fast one rate of climb turns into another on the way in
const QUICK = 16.5; // s: a carrier called up for an automatic landing comes up where it's no further off than this, if there's water
export const HOME = 6000; // m: your own carrier (or a fortress) this near, E lands you on it where it is
const COUNT = ['', 'one', 'two', 'three', 'four', 'five', 'six']; // the countdown before the rocket plane's take-off run
const ROLL_A = 12, ROLL_V = 92; // the rocket plane's take-off run: m/s² down the runway, and m/s it lifts off at
const STOP_A = 8.5, STAND = 3; // m/s²: braking down a runway after touching down (most of what's left of it); s stood there at the end
const CAT_A = 26; // m/s² down the catapult's stroke (what comes before it, and when: catapult.js)
const WIRE_A = 30, FREED = 1.8; // m/s²: the arrestor wire's pull; s stood there at the end of it while it winds back in
const HOOK = [0, 1.55, -4.7]; // the tail hook's pivot, let down to land on a deck
const NOZZLE_Z = -7.5;

// a slab: a flat convex outline `pts` (3D points, in order) given thickness along `off`
export function slab(b, pts, off, c) {
  const lo = pts.map((p) => [p[0] - off[0], p[1] - off[1], p[2] - off[2]]);
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length, cz = pts.reduce((s, p) => s + p[2], 0) / pts.length;
  for (let i = 1; i < pts.length - 1; i++) {
    b.tri(pts[0], pts[i], pts[i + 1], c, off);
    b.tri(lo[0], lo[i], lo[i + 1], shade(c, 0.8), [-off[0], -off[1], -off[2]]);
  }
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], d = pts[(i + 1) % pts.length], al = lo[i], dl = lo[(i + 1) % pts.length];
    b.quad(a, d, dl, al, shade(c, 0.9), [(a[0] + d[0]) / 2 - cx, (a[1] + d[1]) / 2 - cy, (a[2] + d[2]) / 2 - cz]);
  }
}

// a section's outline, [x, y] going round: six-sided; or with a flat belly, a sharp edge down each side at yc, and a
// rounded back over them; or round
const SIX = (s) => { const ym = (s.yb + s.yt) / 2; return [[0.6 * s.w, s.yb], [s.w, ym], [0.6 * s.w, s.yt], [-0.6 * s.w, s.yt], [-s.w, ym], [-0.6 * s.w, s.yb]]; };
const EDGED = (s) => {
  const half = [[0.62 * s.w, s.yb], [s.w, s.yc], [0.84 * s.w, s.yc + 0.55 * (s.yt - s.yc)], [0.5 * s.w, s.yc + 0.9 * (s.yt - s.yc)], [0.17 * s.w, s.yt]];
  return [...half, ...half.toReversed().map(([x, y]) => [-x, y])];
};
const ROUND = (s) => Array.from({ length: 14 }, (_, i) => { const a = ((i + 0.5) / 14) * Math.PI * 2; return [Math.sin(a) * s.w, (s.yb + s.yt) / 2 - (Math.cos(a) * (s.yt - s.yb)) / 2]; });

// a body lofted through sections { z, w: half width, yb, yt } (nose last or first, either way), each the outline `shape`
export function loft(b, secs, c, cap = null, shape = SIX) {
  const ring = (s) => shape(s).map(([x, y]) => [x, y, s.z]);
  for (let i = 0; i < secs.length - 1; i++) {
    const A = ring(secs[i]), B = ring(secs[i + 1]), cc = Array.isArray(c[0]) ? c[i] : c; // (one colour, or one per segment)
    for (let k = 0; k < A.length; k++) {
      const k1 = (k + 1) % A.length, mx = (A[k][0] + A[k1][0]) / 2, my = (A[k][1] + A[k1][1]) / 2 - (secs[i].yb + secs[i].yt) / 2;
      b.quad(A[k], A[k1], B[k1], B[k], cc, [mx, my, 0]);
    }
  }
  if (cap) {
    const s = secs[secs.length - 1], R = ring(s), dir = Math.sign(s.z - secs[secs.length - 2].z);
    for (let k = 1; k < R.length - 1; k++) b.tri(R[0], R[k], R[k + 1], cap, [0, 0, dir]);
  }
}

/** the carrier's fighter, in the F-35C's mould, nose +z and its wheels on y = 0 (gear: drawn down; folded: the outer
 *  wings folded up): a deep, sharp-edged body with an intake each side, big wings, twin canted fins, one round nozzle */
export function modelLightning(b, { gear = true, folded = false, canopy = true } = {}) {
  const grey = col('#7b8188'), pale = col('#949a9f'), belly = col('#8b9196'), dark = col('#5a6067'), glass = col('#3a3526'), black = col('#141517'), steel = col('#5d5f62');
  // the body: a faceted nose growing out into the shoulders the wings leave from (the radome's join a shade paler)
  loft(b, [
    { z: 7.5, w: 0.03, yb: 2.02, yt: 2.08, yc: 2.05 }, { z: 6.7, w: 0.36, yb: 1.8, yt: 2.28, yc: 2.03 }, { z: 5.75, w: 0.64, yb: 1.6, yt: 2.48, yc: 2.03 },
    { z: 5.6, w: 0.67, yb: 1.57, yt: 2.51, yc: 2.03 }, { z: 4.3, w: 0.92, yb: 1.42, yt: 2.66, yc: 2.05 }, { z: 3.0, w: 1.08, yb: 1.33, yt: 2.74, yc: 2.08 },
    { z: 1.2, w: 1.5, yb: 1.27, yt: 2.9, yc: 2.12 }, { z: -1.2, w: 1.72, yb: 1.27, yt: 2.98, yc: 2.14 }, { z: -3.6, w: 1.6, yb: 1.33, yt: 2.9, yc: 2.14 },
    { z: -5.2, w: 1.15, yb: 1.48, yt: 2.74, yc: 2.12 }, { z: -6.15, w: 0.74, yb: 1.56, yt: 2.62, yc: 2.1 },
  ], [grey, grey, pale, grey, grey, grey, grey, grey, grey, dark], null, EDGED);
  loft(b, [{ z: -6.1, w: 0.62, yb: 1.47, yt: 2.71 }, { z: -6.5, w: 0.62, yb: 1.47, yt: 2.71 }, { z: LIGHTNING_NOZZLE, w: 0.5, yb: 1.59, yt: 2.59 }], [dark, steel], black, ROUND);
  // the targeting window under the nose
  loft(b, [{ z: 4.7, w: 0.1, yb: 1.44, yt: 1.5 }, { z: 5.15, w: 0.24, yb: 1.32, yt: 1.6 }, { z: 5.75, w: 0.1, yb: 1.52, yt: 1.64 }], glass);
  for (const sg of [-1, 1]) {
    // the intake: a raked black mouth, the fuselage bulging out in front of it to turn the slow air away
    b.withPlacement(sg * 1.2, 0, 0, 0, () => loft(b, [{ z: -0.6, w: 0.42, yb: 1.32, yt: 2.5 }, { z: 1.4, w: 0.52, yb: 1.36, yt: 2.6 }, { z: 3.0, w: 0.46, yb: 1.46, yt: 2.52 }], grey, black));
    b.withPlacement(sg * 0.98, 0, 0, 0, () => loft(b, [{ z: 2.7, w: 0.3, yb: 1.62, yt: 2.42 }, { z: 3.4, w: 0.2, yb: 1.75, yt: 2.34 }, { z: 4.3, w: 0.03, yb: 2.0, yt: 2.1 }], grey));
    // the wings, paler along their leading edges; folded, the outer part stands up
    const Y = 2.12, T = [0, 0.13, 0], P = (x, z, dy = 0) => [sg * x, Y + dy, z], FOLD = 4.25;
    const le = (x) => 1.7 - (x - 1.3) * 0.68, te = (x) => -4.05 + (x - 1.3) * 0.2; // (the leading edge swept back, the trailing one forward)
    const end = folded ? FOLD : JET.wing;
    slab(b, [P(1.1, 2.7), P(1.6, le(1.6)), P(end, le(end)), P(end, te(end)), P(1.1, -4.05)], T, grey);
    slab(b, [P(1.5, le(1.5) + 0.1), P(end, le(end) + 0.03), P(end, le(end) - 0.3), P(1.5, le(1.5) - 0.25)], [0, 0.15, 0], pale);
    if (folded) {
      const U = (x, z) => [sg * (FOLD + 0.04), Y + 0.1 + (x - FOLD), z];
      slab(b, [U(FOLD, le(FOLD)), U(JET.wing, le(JET.wing)), U(JET.wing, te(JET.wing)), U(FOLD, te(FOLD))], [sg * 0.1, 0, 0], grey);
    }
    // the tailplanes, reaching back past the nozzle
    slab(b, [[sg * 0.95, 2.02, -4.5], [sg * 1.25, 2.02, -4.6], [sg * 3.35, 2.0, -6.2], [sg * 3.35, 2.0, -7.1], [sg * 1.35, 2.02, -7.5], [sg * 0.95, 2.02, -6.9]], [0, 0.1, 0], grey);
    // the fins, leaning outward, their tips a shade darker
    const F = (h, z) => [sg * (1.22 + h * 0.46), 2.55 + h, z];
    slab(b, [F(0, -2.7), F(1.85, -4.75), F(1.85, -5.85), F(0, -5.75)], [sg * 0.1, 0, 0], grey);
    slab(b, [F(1.6, -4.45), F(1.87, -4.76), F(1.87, -5.87), F(1.6, -5.84)], [sg * 0.115, 0, 0], dark);
    // the shut weapon-bay doors' sawtooth edges along the belly
    for (let k = 0; k < 4; k++) b.box(sg * 0.18, 1.24, 1.6 - k * 1.1, sg * 0.86, 1.27, 1.66 - k * 1.1, belly);
  }
  // the canopy, and the spine it runs back into
  if (canopy) modelLightningCanopy(b, glass);
  loft(b, [{ z: -3.4, w: 0.4, yb: 2.7, yt: 2.93 }, { z: 0.2, w: 0.5, yb: 2.75, yt: 3.16 }, { z: 1.5, w: 0.5, yb: 2.7, yt: 3.22 }], grey, null, ROUND);
  if (gear) modelLightningGear(b);
}
const LIGHTNING_NOZZLE = -7.05;

/** its canopy, one piece hinged at the front */
function modelLightningCanopy(b, c) {
  loft(b, [{ z: 1.45, w: 0.48, yb: 2.6, yt: 3.21 }, { z: 2.3, w: 0.54, yb: 2.5, yt: 3.36 }, { z: 3.3, w: 0.54, yb: 2.42, yt: 3.32 }, { z: 4.3, w: 0.42, yb: 2.38, yt: 3.02 }, { z: 5.35, w: 0.06, yb: 2.44, yt: 2.56 }], c, null, ROUND);
}

/** its landing gear: a carrier plane's, twin nose wheels with the bar the catapult pulls, and stout main legs */
function modelLightningGear(b) {
  const white = col('#c4c8cb'), tyre = col('#1c1c1e');
  b.rod([0, 1.5, 4.3], [0, 0.3, 4.5], 0.08, white);
  b.rod([0, 0.45, 4.5], [0, 0.2, 5.3], 0.04, white); // the launch bar
  for (const sg of [-1, 1]) {
    b.box(sg * 0.2 - 0.08, 0, 4.22, sg * 0.2 + 0.08, 0.58, 4.78, tyre);
    b.rod([sg * 1.15, 1.4, -1.5], [sg * 1.6, 0.42, -1.6], 0.1, white);
    b.box(sg * 1.68 - 0.15, 0, -2.05, sg * 1.68 + 0.15, 0.88, -1.17, tyre);
    b.box(sg * 1.02 - 0.02, 0.75, -2.2, sg * 1.02 + 0.02, 1.35, -0.9, white); // the bay's door, hanging open
  }
}

/** the fortress's parked fighter, in the F-16's mould, nose +z, its wheels on y = 0 (gear: drawn down) */
export function modelJet(b, { gear = true } = {}) {
  const grey = col('#8f969d'), belly = col('#a7adb3'), dark = col('#5c6268'), glass = col('#3b3a2c'), black = col('#18191b'), steel = col('#6d7177');
  const white = col('#e8e8e2');
  // the fuselage, the radome darker
  const F = [
    { z: 7.5, w: 0.05, yb: 2.05, yt: 2.15 }, { z: 6.3, w: 0.36, yb: 1.75, yt: 2.45 }, { z: 5.0, w: 0.56, yb: 1.55, yt: 2.7 },
    { z: 3.8, w: 0.63, yb: 1.5, yt: 2.85 }, { z: 2.0, w: 0.72, yb: 1.45, yt: 2.9 }, { z: 0, w: 0.86, yb: 1.4, yt: 2.85 },
    { z: -3, w: 0.9, yb: 1.45, yt: 2.75 }, { z: -5.6, w: 0.76, yb: 1.6, yt: 2.6 }, { z: -6.6, w: 0.6, yb: 1.7, yt: 2.5 },
  ];
  loft(b, F, [dark, dark, grey, grey, grey, grey, grey, grey]);
  loft(b, [{ z: -6.6, w: 0.58, yb: 1.72, yt: 2.48 }, { z: NOZZLE_Z, w: 0.5, yb: 1.78, yt: 2.42 }], steel, black); // the nozzle
  // the chin intake, its mouth black
  loft(b, [{ z: -1.5, w: 0.3, yb: 1.3, yt: 1.5 }, { z: 0, w: 0.6, yb: 1.0, yt: 1.5 }, { z: 4.3, w: 0.56, yb: 0.92, yt: 1.56 }], belly, black);
  // the canopy, and the spine behind it
  loft(b, [{ z: 0.6, w: 0.2, yb: 2.82, yt: 2.95 }, { z: 1.6, w: 0.38, yb: 2.82, yt: 3.25 }, { z: 3.0, w: 0.45, yb: 2.8, yt: 3.4 }, { z: 4.3, w: 0.42, yb: 2.74, yt: 3.25 }, { z: 5.0, w: 0.05, yb: 2.66, yt: 2.7 }], glass);
  loft(b, [{ z: -4.2, w: 0.3, yb: 2.6, yt: 2.85 }, { z: 0.6, w: 0.36, yb: 2.78, yt: 3.0 }], grey);
  // the wings with their strakes, missiles on the tips
  const Y = 2.05, T = [0, 0.12, 0];
  for (const sg of [-1, 1]) {
    const P = (x, z) => [sg * x, Y, z];
    slab(b, [P(0.7, 3.8), P(1.4, 1.2), P(4.7, -2.6), P(4.7, -3.6), P(0.85, -3.9)], T, grey);
    b.rod(P(4.78, -3.8), P(4.78, -0.6), 0.09, white); // the wingtip missile
    b.rod(P(4.78, -0.6), P(4.78, 0.1), 0.05, dark);
    // the all-moving tailplanes
    slab(b, [[sg * 0.6, 1.98, -5.0], [sg * 2.85, 1.9, -6.7], [sg * 2.85, 1.9, -7.4], [sg * 0.6, 1.98, -7.3]], [0, 0.09, 0], grey);
    // a ventral fin under each side of the tail
    slab(b, [[sg * 0.55, 1.5, -4.6], [sg * 0.62, 1.05, -5.3], [sg * 0.6, 1.05, -5.8], [sg * 0.55, 1.5, -5.6]], [sg * 0.05, 0, 0], dark);
  }
  // the fin, with a darker tip and the brake housing at its root
  slab(b, [[0.05, 2.8, -3.6], [0.05, 5.4, -6.4], [0.05, 5.4, -7.2], [0.05, 2.6, -7.1]], [0.1, 0, 0], grey);
  slab(b, [[0.06, 5.0, -5.95], [0.06, 5.42, -6.42], [0.06, 5.42, -7.2], [0.06, 5.0, -7.17]], [0.12, 0, 0], dark);
  b.box(-0.35, 2.35, -7.4, 0.35, 2.7, -6.4, dark);
  if (gear) modelJetGear(b);
}

/** its landing gear */
function modelJetGear(b) {
  const steel = col('#b8bcc0'), tyre = col('#1c1c1e');
  b.rod([0, 0.95, 4.0], [0, 0.35, 4.0], 0.06, steel);
  b.box(-0.09, 0, 3.7, 0.09, 0.6, 4.3, tyre);
  for (const sg of [-1, 1]) {
    b.rod([sg * 0.7, 1.45, -1.2], [sg * 1.15, 0.35, -1.2], 0.07, steel);
    b.box(sg * 1.15 - 0.14, 0, -1.6, sg * 1.15 + 0.14, 0.8, -0.8, tyre);
  }
}

// a thick wedge fin standing on the plane x = 0: its leading edge sharp, its trailing edge tw m either side.
// Corners [y, z]: the root and tip of the leading edge, then the tip and root of the trailing edge
function wedge(b, [r0, t0, t1, r1], tw, c) {
  const L = ([y, z]) => [0, y, z], T = ([y, z], s) => [s * tw, y, z], up = Math.sign(t0[0] - r0[0]);
  for (const s of [-1, 1]) b.quad(L(r0), L(t0), T(t1, s), T(r1, s), shade(c, s > 0 ? 1 : 0.9), [s, 0, 0]);
  b.quad(T(t1, 1), T(t1, -1), T(r1, -1), T(r1, 1), shade(c, 0.7), [0, 0, -1]);
  b.tri(L(t0), T(t1, 1), T(t1, -1), c, [0, up, 0]);
}

/** the rocket plane you fly off the carrier, in the X-15's mould, nose +z and its wheels on y = 0: a long round
 *  fuselage with flat-sided tunnels along it, a small canopy faired into a spine, short stubby wings, drooping
 *  all-moving tailplanes, thick wedge fins above and below, and one big rocket nozzle; dark green, no markings */
export function modelRocketPlane(b, { gear = true, canopy = true, wings = true, engine = true } = {}) {
  const green = col('#3a5236'), dgreen = col('#2a3b28'), steel = col('#6d7177'), black = col('#131414'), glass = col('#2b2f24');
  loft(b, [
    { z: 7.5, w: 0.04, yb: 2.08, yt: 2.14 }, { z: 6.6, w: 0.3, yb: 1.85, yt: 2.4 }, { z: 5.6, w: 0.5, yb: 1.65, yt: 2.62 },
    { z: 4.4, w: 0.62, yb: 1.52, yt: 2.78 }, { z: 2.5, w: 0.68, yb: 1.45, yt: 2.85 }, { z: -5.5, w: 0.68, yb: 1.45, yt: 2.85 },
    { z: -6.9, w: 0.62, yb: 1.5, yt: 2.8 },
  ], [dgreen, green, green, green, green, green]);
  if (engine) loft(b, [{ z: -6.9, w: 0.5, yb: 1.65, yt: 2.65 }, { z: NOZZLE_Z, w: 0.55, yb: 1.6, yt: 2.7 }], steel, black); // the rocket nozzle
  // the side tunnels (the X-15's flat flanks, carrying its pipes and wiring)
  for (const sg of [-1, 1]) {
    b.withPlacement(sg * 0.72, 0, 0, 0, () => loft(b, [{ z: 3.6, w: 0.05, yb: 2.1, yt: 2.2 }, { z: 2.6, w: 0.28, yb: 1.9, yt: 2.42 }, { z: -6.2, w: 0.28, yb: 1.9, yt: 2.42 }, { z: -6.8, w: 0.12, yb: 2.0, yt: 2.3 }], green));
  }
  if (canopy) modelRocketCanopy(b, glass);
  loft(b, [{ z: -5.6, w: 0.2, yb: 2.7, yt: 2.92 }, { z: 2.9, w: 0.3, yb: 2.75, yt: 3.08 }], dgreen); // the spine behind it
  // short wings, mid-fuselage, and the all-moving tailplanes drooping away
  if (wings) for (const sg of [-1, 1]) {
    const P = (x, z) => [sg * x, 2.05, z];
    slab(b, [P(0.9, 0.8), P(3.4, -1.6), P(3.4, -2.6), P(0.9, -3.2)], [0, 0.12, 0], green);
    // (their roots buried in the fuselage's flank below the tunnel, so they're joined on)
    slab(b, [[sg * 0.5, 1.95, -4.6], [sg * 2.9, 1.35, -6.3], [sg * 2.9, 1.35, -7.3], [sg * 0.5, 1.95, -7.2]], [0, 0.09, 0], green);
  }
  // the wedge fins, their tips dark: the big one above, the short one below (clear of the deck)
  wedge(b, [[2.85, -3.8], [4.75, -6.0], [4.75, -7.3], [2.85, -7.3]], 0.32, green);
  wedge(b, [[4.45, -5.6], [4.8, -6.05], [4.8, -7.32], [4.45, -7.32]], 0.33, dgreen);
  wedge(b, [[1.5, -4.8], [0.75, -6.3], [0.75, -7.3], [1.5, -7.3]], 0.25, green);
  if (gear) modelRocketGear(b);
}

/** the rocket plane's small canopy (the flying one's is a see-through one of its own: Jet) */
function modelRocketCanopy(b, c) {
  loft(b, [{ z: 2.9, w: 0.16, yb: 2.8, yt: 2.95 }, { z: 3.6, w: 0.4, yb: 2.78, yt: 3.3 }, { z: 4.5, w: 0.42, yb: 2.75, yt: 3.32 }, { z: 5.3, w: 0.06, yb: 2.6, yt: 2.66 }], c);
}

/** its landing gear: twin nose wheels, and the X-15's two skids aft instead of main wheels */
function modelRocketGear(b) {
  const steel = col('#b8bcc0'), tyre = col('#1c1c1e');
  b.rod([0, 1.55, 5.0], [0, 0.35, 5.0], 0.06, steel);
  for (const sg of [-1, 1]) b.box(sg * 0.2 - 0.08, 0, 4.72, sg * 0.2 + 0.08, 0.56, 5.28, tyre);
  for (const sg of [-1, 1]) {
    b.rod([sg * 0.75, 1.55, -5.3], [sg * 1.0, 0.12, -5.6], 0.06, steel);
    b.box(sg * 1.0 - 0.08, 0, -6.6, sg * 1.0 + 0.08, 0.12, -4.6, steel);
  }
}

// the parts a flying plane adds to its model, built once and shared: each plane's gear and see-through canopy, and
// the flame (the rocket's, or the fighter's afterburner)
let GEO = null;
function geos() {
  if (GEO) return GEO;
  const part = (fn) => { const b = new MeshBuilder(false); fn(b); return b.build(); };
  const white = col('#ffffff');
  GEO = {
    rocket: { gear: part(modelRocketGear), canopy: part((b) => modelRocketCanopy(b, white)) },
    jet: { gear: part(modelLightningGear), canopy: part((b) => modelLightningCanopy(b, white)) },
    hook: part((b) => { b.rod([0, 0, 0], [0, 0, -2.3], 0.05, white); b.box(-0.12, -0.1, -2.45, 0.12, 0.08, -2.2, col('#3a3c40')); }),
    flame: new THREE.ConeGeometry(0.42, 1, 10, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.5),
  };
  return GEO;
}
const FLAME_MAT = new THREE.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
// (one-sided: from inside, in the cockpit view, it isn't there and you see out)
const CANOPY_MAT = new THREE.MeshLambertMaterial({ color: 0x6a6648, transparent: true, opacity: 0.45, depthWrite: false });
const CORE_MAT = new THREE.MeshBasicMaterial({ color: 0xfff1c8, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });

// the rocket plane's markings, painted on canvases once: white lettering as on the real X-15's flanks and fin, and
// the star-and-bar insignia
let MARKS = null;
function marks() {
  if (MARKS) return MARKS;
  const paint = (wm, hm, draw) => { // a wm x hm m decal
    const cv = document.createElement('canvas');
    cv.width = Math.round(wm * 128); cv.height = Math.round(hm * 128);
    const c = cv.getContext('2d');
    c.scale(128, 128);
    draw(c);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    return { geo: new THREE.PlaneGeometry(wm, hm), mat };
  };
  const words = (wm, hm, text, size, weight = 700) => paint(wm, hm, (c) => {
    c.fillStyle = '#f2f2ee'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `${weight} ${size}px Arial, Helvetica, sans-serif`;
    c.fillText(text, wm / 2, hm / 2 + size * 0.04, wm * 0.98);
  });
  MARKS = {
    force: words(3.4, 0.3, 'U.S. AIR FORCE', 0.24),
    x15: words(1.3, 0.34, 'X-15', 0.3, 800),
    nasa: words(1.5, 0.42, 'NASA', 0.38, 800),
    serial: words(1.4, 0.26, '56-6672', 0.2),
    star: paint(2.0, 0.66, (c) => { // a white star in a blue disc, a white bar either side with a red stripe
      const cy = 0.33, R = 0.32;
      c.fillStyle = '#f2f2ee'; c.fillRect(0.12, cy - 0.15, 1.76, 0.3);
      c.fillStyle = '#b3202a'; c.fillRect(0.12, cy - 0.05, 1.76, 0.1);
      c.fillStyle = '#1e3a7a'; c.beginPath(); c.arc(1, cy, R, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#f2f2ee'; c.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? R * 0.38 : R * 0.95;
        c.lineTo(1 + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      c.fill();
    }),
  };
  return MARKS;
}

/** the parts the flying rocket plane adds to its model: the see-through canopy and the painted markings (another
 *  player's wears them too: net/fx.js) */
export function rocketTrim() {
  const grp = new THREE.Group(), M = marks();
  const canopy = new THREE.Mesh(geos().rocket.canopy, CANOPY_MAT);
  canopy.renderOrder = 2;
  grp.add(canopy);
  // one decal: centre (x, y, z), turned to face +x (s = 1, port) or -x (s = -1), and by yaw to lie along a surface
  // that opens out toward the tail (yaw s * -slope)
  const put = (m, x, y, z, s, yaw = 0) => {
    const d = new THREE.Mesh(m.geo, m.mat);
    d.position.set(x, y, z);
    d.rotation.y = s * Math.PI / 2 + yaw;
    d.renderOrder = 1;
    grp.add(d);
  };
  for (const s of [-1, 1]) {
    put(M.x15, s * 0.6, 2.15, 6.0, s, s * -0.2); // on the nose, its sides already narrowing
    put(M.force, s * 1.01, 2.17, 0.6, s); // along the side tunnels
    put(M.star, s * 1.01, 2.17, -3.6, s);
    // on the fin's wedge sides, just off the face they lie on (from the leading edge's root to the trailing edge:
    // x = 0.32 (-3.8 - z) / 3.5, opening out toward the tail)
    put(M.nasa, s * 0.275, 3.95, -6.55, s, s * -0.0914);
    put(M.serial, s * 0.285, 3.45, -6.65, s, s * -0.0914);
  }
  grp.traverse((o) => { o.userData.shared = true; });
  return grp;
}

/** the part the flying fighter adds to its model: its see-through canopy (no markings; another player's too: net/fx.js) */
export function fighterTrim() {
  const grp = new THREE.Group(), canopy = new THREE.Mesh(geos().jet.canopy, CANOPY_MAT);
  canopy.renderOrder = 2;
  canopy.userData.shared = true;
  grp.add(canopy);
  return grp;
}

const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** the planes' own behaviour (see abilities.js): phase cat (on a carrier's catapult) or roll (the rocket plane down a
 *  fortress's runway) -> fly -> land -> wire (caught by it, or braking down the runway) -> back where it came from */
export class Jet {
  static flier = true;

  constructor(g, p) {
    this.g = g;
    this.rocket = p.type === 'rocket';
    this.V = SPEEDS[this.rocket ? 'rocket' : 'jet'];
    this.dest = null; // what it's landing on: a carrier (CarrierBase), or a fortress's runway (RunwayBase)
    this.way = null; this.flown = 0; // an automatic landing's planned way in, and how far along it (m)
    const G = geos(), parts = this.rocket ? G.rocket : G.jet;
    this.gear = new THREE.Mesh(parts.gear, g.boatMat);
    this.hook = new THREE.Mesh(G.hook, g.boatMat);
    this.hook.position.set(...HOOK);
    this.gear.userData.shared = this.hook.userData.shared = true;
    this.flame = new THREE.Group();
    const outer = new THREE.Mesh(G.flame, FLAME_MAT), core = new THREE.Mesh(G.flame, CORE_MAT);
    core.scale.set(0.55, 0.55, 0.6);
    for (const m of [outer, core]) { m.userData.shared = true; m.renderOrder = 3; this.flame.add(m); }
    this.flame.position.set(0, 2.1, this.rocket ? NOZZLE_Z : LIGHTNING_NOZZLE);
    this.flame.visible = false;
    this.canopy = this.rocket ? rocketTrim() : fighterTrim();
    p.tilt.add(this.gear, this.hook, this.flame, this.canopy);
    this.ab = 0;
    this.flying = true;
    this.climb = 0;
    this.hold = new HeightHold();
    this.nose = this.bank = 0;
    const L = g._jetLaunch;
    g._jetLaunch = null;
    this.count = L?.count || 0; // s still to go of the countdown before the take-off run
    if (L) { this.phase = L.runway ? 'roll' : 'cat'; this.t = 0; this.v = 0; this.ran = 0; this.alt = L.deckY; this.heading = L.heading; }
    else { this.phase = 'fly'; this.alt = Math.max(CRUISE, p.lift || 0); }
    p.lift = this.alt;
    p.noWalls = true;
    p.fixedAttitude = true;
  }

  /** where a crash puts you: the carrier (always, for the fighter; for the rocket plane once it has called one up),
   *  else the rocket plane's fortress (life/fortressLife.js: the same base / home / crash as carrier.js) */
  get home() {
    return !this.rocket || this.g.carrierDeck.base ? this.g.carrierDeck : this.g.fortress.flightLine;
  }

  get msg() {
    if (this.phase === 'cat') return this.t < CAT.shot ? 'E: launch now' : null;
    if (this.count > 0) return 'E: go now';
    if (this.phase === 'land') return 'E: call off the landing';
    return this.phase === 'fly' ? 'E: land' : null;
  }

  trigger(p) {
    const g = this.g;
    if (g.ui.shipPickOpen) return g.ui.closeShipPick();
    if (this.phase === 'land') { this.phase = 'fly'; this.way = this.in = null; return g.ui.toast('Landing called off', 1800); }
    if (this.phase === 'cat' && this.t < CAT.shot) { this.t = CAT.shot; return; } // (enough of the show: go)
    if (this.count > 0) { this.count = 1e-6; return; }
    if (this.phase !== 'fly') return;
    // your own carrier still near (the one you were flung off, or called up) is landed on where it is: calling one up
    // ahead would put a second deck a few km off the first. A fortress that near has its runway too
    const km = (b) => Math.hypot(b.x - p.x, b.z - p.z) / 1000;
    const own = g.carrierDeck.base && km(g.carrierDeck.base) * 1000 < HOME ? g.carrierDeck.base : null;
    const fort = g.fortress.runwayNear(p.x, p.z, HOME);
    if (own && !fort) return this.landHome(own);
    const wet = sdfWorld(p.x, p.z) >= 40, why = wet ? '' : 'over open water only';
    if (!fort && !wet) return g.ui.toast('Over open water to call the carrier', 2200);
    const to = [];
    if (fort) to.push({ type: 'fort', name: `${fort.label} · ${km(fort).toFixed(1)} km`, ok: true });
    if (own) to.push({ type: 'own', name: `Your carrier · ${km(own).toFixed(1)} km`, ok: true });
    else to.push({ type: 'guided', name: 'Call a carrier: guided landing', ok: wet, why }, { type: 'auto', name: 'Call a carrier: automatic landing', ok: wet, why });
    g.ui.openShipPick(to, (t) => (this.phase !== 'fly' ? 0 : t === 'fort' ? this.landHome(fort) : t === 'own' ? this.landHome(own) : this.land(t)),
      { title: 'Where to land', key: 'E' });
  }

  /** in to a carrier or a fortress's runway where it lies (B: its base): the automatic approach, from wherever you are */
  landHome(B) {
    const g = this.g, p = g.player;
    this._start('auto', B);
    g.ui.toast(`${B.label || 'Your carrier'}, ${(Math.hypot(B.x - p.x, B.z - p.z) / 1000).toFixed(1)} km off. Automatic landing: sit back, it flies you in`, 4200);
  }

  _start(mode, B) {
    this.phase = 'land';
    this.mode = mode;
    this.dest = B;
    if (B.runway) this.g.fortress.flightLine.base = B;
    this.toGo = 1e4;
    this.way = null;
    if (mode === 'auto') this._plan(this.g.player);
    this.g.audio.whoosh();
  }

  /** the whole way in, from where it is now to the touchdown (landingPath.js) */
  _plan(p) {
    this.in = this._wayTo(p, ...(this.dest.ends?.() || [this.dest.touch()]));
    this.way = this.in.way;
    this.flown = 0;
    this.toGo = this.way.L;
    this.top = this.alt; // (it stays as high as it was until it's time to come down)
  }
  // (its helm with the throttle closed: open, it turns a little harder yet)
  _wayTo(p, ...ends) {
    return planLanding({ x: p.x, z: p.z, h: p.heading }, ends, Math.max(APPROACH_V, p.forwardSpeed), Math.max(0, this.alt - ((this.phase === 'land' && this.dest?.deckY) || 0)),
      { cruise: this.V.cruise, top: this.V.ab, turn: p.spec.turn * 1.2 });
  }

  /** guided: the speed it wants `d` m from the touchdown: flat out until a few km off, then slowing in step with the distance
   *  left, so it's at its landing speed only for the last few hundred metres */
  _speedAt(d) { return Math.min(this.V.cruise, APPROACH_V + Math.max(0, d - 400) * SLOW_K); }

  /** call the carrier ahead, lined up with the landing deck, and come in: 'guided' or 'auto' */
  land(mode) {
    const g = this.g, p = g.player;
    if (this.phase !== 'fly') return false;
    // (guided: only dead ahead on the heading you hold, so you fly straight on to the deck)
    const at = g.carrierDeck.callAhead(p, mode === 'auto' && ((touch) => this._wayTo(p, touch).t), QUICK);
    if (!at) {
      g.ui.toast(mode === 'auto' ? 'No open water near enough for the carrier: fly out over the sea'
        : 'No open water dead ahead for the carrier: fly out over the sea, or turn, and try again', 3200);
      return false;
    }
    this._start(mode, g.carrierDeck.base);
    // where it came up: how far, and which way (the automatic one may be off to a side, or turned)
    const km = (at.D / 1000).toFixed(1), off = Math.abs(at.left) > 150 ? (at.left > 0 ? ', off to your left' : ', off to your right') : ' dead ahead';
    const turned = Math.abs(angle(at.turn)) > 0.2 ? ', its deck turned across your way' : ', lined up with you';
    g.ui.toast(mode === 'auto' ? `The carrier has come up ${km} km ahead${off}${turned}. Automatic landing: sit back, it flies you in`
      : `The carrier has come up ${km} km dead ahead, lined up with you. Guided landing: hold your heading, it holds the glide slope. Follow the panel`, 4200);
    return true;
  }

  pre(dt, p, m, ctrl) {
    m.drag = 0;
    m.latDrag *= 3;
    let v = Math.max(0, p.forwardSpeed);
    const V = this.V;
    if (this.phase === 'cat' || this.phase === 'roll') {
      // held, then flung down the stroke (or run up and away down the runway): straight on, no steering
      m.turn = 0; p.yawRate = 0; p.heading = this.heading;
      if (this.phase === 'roll') v = this.count > 0 ? 0 : Math.min(ROLL_V + 4, v + ROLL_A * dt);
      else if (this.t >= CAT.shot) v = Math.min(APPROACH_V + 8, v + CAT_A * dt);
      else v = this.t < CAT.up ? (CAT.BACK * (1 - Math.cos((2 * Math.PI * this.t) / CAT.up))) / CAT.up : 0; // (rolled up to the shuttle, and held)
    } else if (this.phase === 'wire') {
      m.turn = 0; p.yawRate = 0;
      v = Math.max(0, v - (this.dest.runway ? STOP_A : WIRE_A) * dt);
    } else {
      // the throttle sets the speed between the slowest and full; Shift's full burn goes past it
      let want = V.min + (V.cruise - V.min) * Math.max(0, p.throttle);
      if (p.boosting) want = V.ab;
      const landing = this.phase === 'land';
      if (landing) want = this.way ? this.in.speed(this.toGo) : this._speedAt(this.toGo);
      const burning = landing ? !!this.way && want > V.cruise + 5 : p.boosting;
      v = want > v ? Math.min(want, v + (burning ? BURN : GATHER) * dt) : Math.max(want, v - (landing ? BRAKE : 14) * dt);
      if (landing && this.way) {
        // flown for you, with the helm and the throttle you have: steered along the planned way in, never moved on to it
        const S = steerAlong(this.way, this.flown, { x: p.x, z: p.z, h: p.heading }, v, 1 / p.spec.response + 1 / 6, p.yawRate);
        this.flown = S.s;
        this.toGo = this.way.L - S.s;
        ctrl = { throttle: want > v - 1 ? 1 : 0, steer: Math.max(-1, Math.min(1, -S.rate / p.helm(v))), boost: false };
      }
    }
    p.vx = Math.sin(p.heading) * v;
    p.vz = Math.cos(p.heading) * v;
    return ctrl;
  }

  update(dt, p) {
    const g = this.g;
    p.noWalls = true;
    p.fixedAttitude = true;
    p.heave = 0;
    p.pitchVel = p.rollVel = 0;
    // the flame: the rocket's burning whenever it's under way (not held on the catapult nor stopping), long with
    // Shift; the fighter's only its afterburner, with Shift. The gear down only on the deck or the runway
    // (and, on the catapult, full power before the shot)
    const full = this.phase === 'cat' && this.t > CAT.power;
    const burn = this.phase === 'land' && !!this.way && p.forwardSpeed > this.V.cruise + 5 && this.in.speed(this.toGo) >= p.forwardSpeed; // (making up time)
    this.ab += (((p.boosting && this.phase === 'fly') || full || burn ? 1 : 0) - this.ab) * Math.min(1, dt * 5);
    const going = this.phase === 'fly' || this.phase === 'land' || (this.phase === 'roll' && this.count < 1) || full; // (lit on "one")
    // the hook: down for a deck's wires, up once one's let it go
    const down = !this.dest?.runway && ((this.phase === 'land' && this.toGo < 3000) || (this.phase === 'wire' && !this.stood));
    this.hook.rotation.x += ((down ? -0.62 : 0) - this.hook.rotation.x) * Math.min(1, dt * 4);
    this.hook.visible = this.hook.rotation.x < -0.03;
    this.flame.visible = this.rocket ? going : this.ab > 0.05;
    this.flame.scale.set(0.8 + this.ab * 0.3, 0.8 + this.ab * 0.3, (this.rocket ? 1.2 + (p.throttle > 0 ? p.throttle : 0) * 1.5 + this.ab * 4.5 : this.ab * 3.2) * (0.9 + Math.random() * 0.2));
    this.gear.visible = this.phase === 'cat' || this.phase === 'roll' || this.phase === 'wire' || (this.phase === 'land' && this.toGo < 3000);
    const C = this.home;
    if (this.phase === 'cat') return this._cat(dt, p, C);
    if (this.phase === 'roll') return this._roll(dt, p);
    if (this.phase === 'wire') return this._wire(dt, p);
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading), v = Math.max(1, p.forwardSpeed);
    // the height it holds: cruising, well clear of the ground ahead (looking further the faster it goes)
    // (coming in to land it's only what's under the way there that counts, so nothing's held on to)
    const under = (d) => terrainAt(p.x + fx * d, p.z + fz * d), la = Math.max(1, v / 25), landing = this.phase === 'land';
    const ground = landing ? Math.max(...[0, 30, 60, 100, 140, 200, 260].map((d) => under(d * la))) : this.hold.look(dt, under, v);
    let target = Math.max(CRUISE, ground + 60);
    this.msg2 = null;
    if (this.phase === 'land') target = (this.way ? this._flyIn(p, dt) : this._guide(p, ground)) ?? target;
    if (this.phase === 'wire') return; // (down)
    // into a tower, a palazzo, a mountainside, a ship or a carrier? (not while it climbs away off a runway, its
    // wheels still in the ray's way)
    const len = v * dt * 1.5 + 8;
    if (!(this.liftoff > 0) && hitAhead(g.world, p.x, TIDE.h + this.alt + 1.5, p.z, fx * v, this.climb, fz * v, len, g.traffic)) return C.crash(p, 'Crash! You flew straight into it');
    this.liftoff = Math.max(0, (this.liftoff || 0) - dt);
    if (g.carrierDeck.base?.hits(p.x, this.alt, p.z)) return C.crash(p, 'Crash! Straight into the carrier');
    // (alt is over the water, which can be nearly up to a runway: coming down onto one isn't coming down in it)
    const clear = this.way ? Math.min(0.5, this.dest.deckY - 0.3) : 0.5;
    if (this.alt < terrainAt(p.x, p.z) + clear) return C.crash(p, 'Crash! Into the water');
    const was = this.alt;
    if (this.phase === 'land' && this.way) {
      // down the planned way: at the rate it falls away, and back on to it if off it; eased from one rate to the next
      // The horizontal pose advances at 60 Hz, not once per display frame. Differencing its target height
      // made a 120 Hz screen alternate between zero and double descent, sinking below the deck.
      const falls = this.glideRate;
      const want = Math.max(-25, Math.min(30, falls + (target - this.alt) * 1.2));
      this.climb += Math.max(-PUSH * dt, Math.min(PUSH * dt, want - this.climb));
      this.alt += this.climb * dt;
    } else if (this.phase === 'land') {
      const rate = target > this.alt ? 30 : 25;
      this.alt += Math.max(-rate * dt, Math.min(rate * dt, target - this.alt));
      this.climb = (this.alt - was) / Math.max(1e-4, dt);
    } else {
      this.climb = this.hold.climb(dt, target - this.alt, this.climb, v);
      this.alt += this.climb * dt;
    }
    p.lift = this.alt;
    p.camExtra = Math.min(16, this.alt * 0.1);
    // banked hard into the turns, nose up in the climb
    const k = Math.min(1, dt * 3);
    this.bank += (Math.max(-1.2, Math.min(1.2, -p.yawRate * 2.4)) - this.bank) * k;
    this.nose += (-this.climb * 0.012 - this.nose) * k;
    p.pitch = this.nose; p.roll = this.bank;
    this.ground = ground;
  }

  // on the catapult: tension, then down the stroke and off the bow
  _cat(dt, p, C) {
    const g = this.g, was = this.t, gear = C.base.movers.gear, fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    this.t += dt;
    p.lift = this.alt;
    p.roll = 0;
    p.throttle = Math.max(p.throttle, 1);
    gear.launch(this.t, C.base.local(p.x, p.z)[1]);
    // steam from the track, more of it as the pressure builds, and a long line of it left behind the shuttle
    const at = (d, side, up, size) => g.spray.spawn(p.x + fx * d + fz * side, this.alt + 0.15, p.z + fz * d - fx * side, (Math.random() - 0.5) * 1.6, up, (Math.random() - 0.5) * 1.6, 0.9 + Math.random() * 0.8, size);
    const puff = (n) => { for (let k = Math.floor(n + Math.random()); k > 0; k--) at(4 + Math.random() * 9, (Math.random() - 0.5) * 0.7, 2.6 + Math.random() * 2.4, 0.9 + Math.random() * 1.1); };
    if (this.t < CAT.shot) {
      if (was < CAT.coupled && this.t >= CAT.coupled) { g.audio.bump(0.7); g.rig.addShake(0.1); }
      puff(dt * (this.t < CAT.coupled ? 8 : this.t < CAT.power ? 26 : 55));
      // (the bar takes up the strain: down on its nose wheel)
      p.pitch += ((this.t > CAT.power - 0.5 ? 0.022 : 0) - p.pitch) * Math.min(1, dt * 5);
      return;
    }
    p.pitch += (-0.03 - p.pitch) * Math.min(1, dt * 6);
    for (let k = 0; k < 3; k++) at(5 - Math.random() * Math.max(2, p.forwardSpeed * dt * 2), (Math.random() - 0.5) * 0.9, 2 + Math.random() * 2.5, 0.7 + Math.random() * 0.9);
    if (!this.fired) { this.fired = true; g.audio.whoosh(); g.rig.addShake(0.5); }
    this.ran += Math.max(0, p.forwardSpeed) * dt;
    if (this.ran >= C.stroke || p.forwardSpeed >= APPROACH_V + 7) {
      this.phase = 'fly';
      this.climb = 12;
      g.ui.toast('Off the bow! W/S for speed, Shift for the afterburner, E over water to land', 3200);
    }
  }

  // down the runway (the rocket plane): run up to speed, then off and climbing
  _roll(dt, p) {
    const g = this.g;
    this.t += dt;
    p.lift = this.alt;
    p.pitch = p.roll = 0;
    p.throttle = Math.max(p.throttle, 1);
    if (this.count > 0) {
      // (mission control counts it down over the radio, a word a second)
      const n = Math.ceil(this.count);
      if (n !== this.said) { this.said = n; g.audio.radioBlip(); g.ui.toast(`Mission control: ${COUNT[n] || n}`, 1000); }
      this.count = Math.max(0, this.count - dt);
      if (this.count > 0) return;
      g.audio.whoosh();
      g.ui.toast('Mission control: ignition. The runway is yours', 2400);
    }
    if (!this.fired) { this.fired = true; g.rig.addShake(0.3); }
    if (p.forwardSpeed >= ROLL_V) {
      this.phase = 'fly';
      this.climb = 12;
      this.liftoff = 3;
      g.ui.toast('Airborne! W/S for speed, Shift for full burn, E to land', 3200);
    }
  }

  // caught by the wire and pulled up short, or rolling all the way out down a runway and standing there a moment; then
  // back where it came from
  _wire(dt, p) {
    const g = this.g, runway = this.dest.runway, k = Math.min(1, dt * 4);
    this.alt += (this.dest.deckY - this.alt) * k;
    this.nose -= this.nose * k * 0.5; this.bank -= this.bank * k;
    p.lift = this.alt;
    p.pitch = this.nose; p.roll = this.bank;
    p.camExtra += (0 - p.camExtra) * k * 0.3;
    const gear = this.dest.movers?.gear, back = HOOK[2] - 1.9; // (the hook's end, let down behind)
    if (gear && !this.stood) { const at = this.dest.local(p.x + Math.sin(p.heading) * back, p.z + Math.cos(p.heading) * back); if (this.held) gear.pull(...at); else { this.held = true; gear.take(...at); } }
    if (p.forwardSpeed >= 0.5) return;
    if (!this.stood) { if (runway) g.ui.toast('Down and stopped', 2200); else gear?.release(); }
    this.stood = (this.stood || 0) + dt;
    if (this.stood < (runway ? STAND : FREED)) return;
    (runway ? g.fortress.flightLine : g.carrierDeck).home(p, 'landed');
  }

  // a guided landing (always on a carrier): you steer for the landing deck's centreline, the panel saying which way;
  // it holds the glide slope; caught by the wire, or waved off. Returns the height to hold
  _guide(p, ground) {
    const g = this.g, B = this.dest;
    const T = B.touch(), dx = Math.sin(T.h), dz = Math.cos(T.h);
    const rx = p.x - T.x, rz = p.z - T.z;
    const s = rx * dx + rz * dz, lat = rx * dz - rz * dx; // along the landing line (negative before the wire), and to its left
    this.toGo = -s;
    // the guide on the panel
    const side = Math.abs(lat) < 6 ? 'on the centreline' : `come ${lat > 0 ? 'right' : 'left'} ${Math.round(Math.abs(lat))} m`;
    this.msg2 = s > 0 ? 'Over the deck' : `${(-s / 1000).toFixed(1)} km · ${side}`;
    // the wire: crossing it low and lined up, between the landing deck's edge lines
    if (s > -3 && s < 40 && this.alt < B.deckY + 4 && Math.abs(lat) < 12 && Math.abs(angle(p.heading - T.h)) < 0.25) return this._down(p, T.h);
    if (s > 40 || (s > -3 && Math.abs(lat) > 30)) {
      this.phase = 'fly';
      g.ui.toast(`${Math.abs(lat) < 25 ? 'Bolter! Missed the wires' : 'Waved off: not lined up'}. E to try again`, 3000);
      return null;
    }
    // the glide slope down to the deck (land under it keeps it 40 m clear)
    return Math.max(B.deckY, Math.min(CRUISE * 1.5, B.deckY + Math.max(0, -s) * GLIDE), ground > 0.5 ? ground + 40 : 0);
  }

  /** an automatic landing, along its planned way in (pre moves it): the countdown on the panel, and the height to hold */
  _flyIn(p, dt) {
    const B = this.dest, W = this.way, left = this.toGo;
    this.glideRate = 0;
    if (left <= 0) {
      if (this.alt < B.deckY + 6) return this._down(p, this.in.end.h);
      this.g.ui.toast('Too high: going round', 2600); // (something under the way in held it up)
      this._plan(p);
      return CRUISE;
    }
    const t = this.in.time(left);
    this.downIn = Math.ceil(t);
    this.msg2 = `${(left / 1000).toFixed(1)} km`;
    // the ground under the way ahead, no further than the touchdown (what lies past it is nothing to climb over)
    let ground = 0;
    for (let d = 0; d <= Math.min(left, p.forwardSpeed * 8); d += 80) { const q = W.at(this.flown + d); ground = Math.max(ground, terrainAt(q.x, q.z)); }
    // down from cruising height once there's just the time for it, and gently on to the deck
    const glide = Math.min(Math.max(CRUISE, this.top), B.deckY + heightAt(t));
    const target = Math.max(glide, ground > 0.5 ? ground + 40 : 0, this._overRoofs(left));
    const next = Math.min(Math.max(CRUISE, this.top), B.deckY + heightAt(Math.max(0, t - dt)));
    this.glideRate = target > glide ? 0 : Math.max(-25, Math.min(10, (next - glide) / Math.max(1e-4, dt)));
    return target;
  }

  /** the height that clears the city's roofs where it's low enough to meet one (not on a runway's own straight): a carrier can be left close off a quay with a
   *  bell tower right under the way in. Up over it, then steeply down to the deck */
  _overRoofs(left) {
    const W = this.way;
    if (this.roofs?.way !== W) this.roofs = { way: W, next: W.L - Math.max(W.final, 1300), k: 0, at: [] };
    const R = this.roofs, to = Math.min(W.L - (this.dest.runway ? W.final : 90), this.flown + 450); // (90 m from the wire it's over the ship's own stern)
    R.next = Math.max(R.next, this.flown);
    // looked down on every 3 m, a few to a step: along the middle, and by turns under one wing and the other
    for (let n = 0; n < 5 && R.next < to; n++, R.next += 3) {
      const q = W.at(R.next), side = [0, 6, 0, -6][R.k++ % 4];
      const hit = hitAhead(this.g.world, q.x + Math.cos(q.h) * side, CRUISE, q.z - Math.sin(q.h) * side, 0, -1, 0, CRUISE, this.g.traffic);
      if (hit && hit.point.y > 8) R.at.push([W.L - R.next, hit.point.y + 8]);
    }
    while (R.at.length && R.at[0][0] > left + 15) R.at.shift(); // (behind it)
    return R.at.reduce((y, [s, h]) => Math.max(y, h - 0.28 * Math.max(0, left - s - 30)), 0);
  }

  // on the wire, or the runway
  _down(p, h) {
    const g = this.g, runway = this.dest.runway;
    this.phase = 'wire';
    this.way = null;
    p.heading = h;
    g.audio.bump(runway ? 1.5 : 2.5);
    g.rig.addShake(runway ? 0.35 : 0.6);
    g.ui.toast(runway ? 'Touchdown! Braking' : 'Trapped! Caught the wire', 2200);
    return null;
  }

  /** for the flight panel (game._flightPanel) */
  instruments(p) {
    const kn = Math.max(0, p.forwardSpeed) * 1.944;
    let status;
    if (this.phase === 'cat') status = this.t < CAT.coupled ? 'Coupling to the catapult' : this.t < CAT.power ? 'Shield up' : this.t < CAT.shot ? 'Full power' : 'Launch!';
    else if (this.phase === 'roll') status = this.count > 0 ? `T minus ${Math.ceil(this.count)}` : 'Take-off run';
    else if (this.phase === 'wire') status = !this.dest.runway ? 'Trapped: on the wire' : this.stood ? 'Down and stopped' : 'Down: braking';
    else if (this.phase === 'land') status = `${this.mode === 'auto' ? 'Auto landing' : 'Guided landing'}${this.msg2 ? ' · ' + this.msg2 : ''}`;
    else status = this.ab > 0.5 ? (this.rocket ? 'Full burn' : 'Afterburner') : this.climb > 1 ? 'Climbing' : this.climb < -1 ? 'Descending' : 'Cruising';
    return {
      kn, alt: this.alt, agl: Math.max(0, this.alt - (this.ground || 0)),
      climb: this.climb, heading: ((p.heading * 180) / Math.PI + 360) % 360, flying: true, status,
      downIn: this.phase === 'land' && this.way ? this.downIn : null,
      below: whereAmI(p.x, p.z).label, warn: this.phase === 'land' && this.mode === 'guided' && /come/.test(this.msg2 || '') && this.toGo < 1500,
    };
  }

  dispose(p) {
    p.tilt.remove(this.gear, this.hook, this.flame, this.canopy);
    p.fixedAttitude = false;
    p.noWalls = false;
    p.camExtra = 0;
    p.lift = 0;
    p.pitch = p.roll = 0;
  }
}
