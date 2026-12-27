// The aircraft carrier: 380 m (twice the cruise ship), a grey hull under a flight deck that overhangs it far out
// on both sides, the landing deck angled 9° off to port, two bow catapults, the island on the starboard edge
// (bridge, flight control, a lattice mast with a radar that turns: carrier.js), a deck-edge elevator (half way
// down with a jet on it), and the deck crowded the way a working one is: F-35C-style jets parked along the
// starboard side and on the bow (some with their wings folded), grey helicopters by the island, tow tractors,
// and crew in coloured jerseys. No markings, no number: an invented navy's ship.
import * as THREE from 'three';
import { hull } from './models.js';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { WINDOW_GLOW } from '../environment/nightLights.js';
import { modelLightning, JET } from './jet.js';
import { DeckGear } from './catapult.js';
import { BridgeWatch } from './carrierBridge.js';
import { modelMilitaryHeli, modelBlades, modelTailRotor, MILITARY, LIVERY } from './militaryHeli.js';

const DECK = 21; // m: the flight deck above the waterline
const ANG = (9 * Math.PI) / 180; // the landing deck, angled to port
const P0 = [6, -188]; // where the landing line leaves the stern (local x, z)
/** the carrier's numbers. touch: where a landing jet meets the wire (local), along the landing line at `ang`;
 *  cat: the bow catapult the player's jet is flung down, from z0 to z1 at x */
export const CARRIER = {
  L: 380, beam: 48, deckY: DECK, ang: ANG,
  touch: [P0[0] + Math.sin(ANG) * 72, P0[1] + Math.cos(ANG) * 72],
  cat: { x: -8, z0: 72, z1: 186 },
  island: { x0: -41, x1: -29, z0: 14, z1: 52, top: DECK + 34 },
  heli: [-25, -32, 0.2], // the helicopter whose rotor turns (x, z, yaw)
  radar: [-35, DECK + 31.5, 33], // the turning radar
};
// the flight deck's outline (port +x, starboard -x), round from the stern
export const DECK_OUTLINE = [
  [-30, -188], [28, -188], [40, -120], [46, -40], [46, 20], [40, 60], [30, 110], [26, 150], [18, 186], [-14, 190],
  [-28, 170], [-38, 120], [-41, 40], [-41, -60], [-38, -140],
];

/** is (x, z) inside the polygon `poly` ([[x, z], ...])? */
export function inPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** where a parked aircraft (hw m either side, hl m fore and aft, turned by yaw) can stand at (x, z) with all of it
 *  on the deck, a metre in from the edge: slid in toward the middle as far as it takes, since the deck narrows
 *  toward the bow and stern */
function onDeck(x, z, yaw, hw, hl) {
  const c = Math.cos(yaw), s = Math.sin(yaw), W = hw + 1, H = hl + 1;
  const fits = (px) => [[-W, -H], [W, -H], [W, H], [-W, H], [0, H], [0, -H], [W, 0], [-W, 0]]
    .every(([u, v]) => inPoly(px + u * c + v * s, z - u * s + v * c, DECK_OUTLINE));
  for (let k = 0; k < 60; k++, x -= Math.sign(x) * 0.5) if (fits(x)) break;
  return x;
}
let WINS = null, glowGeo = null;

// along the landing line: a point s m from the stern end, o m to its right (starboard)
const LAND = (s, o = 0) => [P0[0] + Math.sin(ANG) * s - Math.cos(ANG) * o, P0[1] + Math.cos(ANG) * s + Math.sin(ANG) * o];
const WIRES = [57, 67, 77, 87].map((s) => [LAND(s, -13), LAND(s, 13)]); // the arrestor wires' two ends

export function modelCarrier(b) {
  const L = CARRIER.L, HB = CARRIER.beam / 2;
  const grey = col('#7b828a'), dgrey = col('#5f666d'), deckC = col('#474b50'), white = col('#e9e9e4'), yellow = col('#e2bf2e'), red = col('#b0302a');
  const glass = col('#22303c'), dark = col('#1c1e21'), steel = col('#8e959b'), black = col('#141517');
  const wins = [];
  // the hull: long and straight, a flared bow, a broad transom
  const W = (t) => (t < 0.06 ? HB * (0.86 + t * 2.3) : t < 0.66 ? HB : HB * Math.sqrt(Math.max(0, 1 - ((t - 0.66) / 0.34) ** 2.1)));
  hull(b, {
    L, stations: 26, w: W, h: () => DECK - 1.7,
    k: (t) => -11 + 9 * Math.max(0, (t - 0.86) / 0.14) ** 2,
    stripeH: 0.6, inner: false,
    colors: { bottom: col('#6e2a25'), side: grey, stripe: dgrey, rim: grey, inner: grey, floor: grey, transom: grey },
  });
  // the boot-top: a black band at the waterline
  for (const sg of [-1, 1]) b.box(Math.min(sg * HB, sg * (HB + 0.05)), -0.6, -L / 2 + 14, Math.max(sg * HB, sg * (HB + 0.05)), 0.8, L * 0.12, black);
  // the flight deck: its top, its edge and the overhang's underside
  const O = DECK_OUTLINE, N = O.length;
  for (let i = 0; i < N; i++) {
    const [ax, az] = O[i], [cx, cz] = O[(i + 1) % N];
    b.tri([0, DECK, 0], [ax, DECK, az], [cx, DECK, cz], deckC, [0, 1, 0]);
    b.tri([0, DECK - 1.7, 0], [ax, DECK - 1.7, az], [cx, DECK - 1.7, cz], dgrey, [0, -1, 0]);
    b.quad([ax, DECK - 1.7, az], [cx, DECK - 1.7, cz], [cx, DECK, cz], [ax, DECK, az], grey, [(ax + cx) / 2, 0, (az + cz) / 2]);
  }
  // the sponsons holding the overhang up: a block under each side's widest part, hangar-bay doors in their faces
  for (const [x0, x1, z0, z1] of [[24, 45, -70, 30], [-40, -24, -60, -10]]) {
    b.box(x0, 9, z0, x1, DECK - 1.7, z1, grey, { bottom: true });
  }
  b.box(-40.1, 11.5, -44, -40, DECK - 2.2, -16, dark); // the open hangar door behind the elevator
  for (let z = -60; z < 150; z += 22) for (const sg of [-1, 1]) b.rod([sg * HB, 12, z], [sg * (HB + 9), DECK - 1.8, z], 0.5, dgrey); // braces
  // portholes and the hangar deck's long row of small windows
  for (let z = -L / 2 + 20; z < L * 0.3; z += 6) for (const sg of [-1, 1]) b.box(sg * HB - 0.05, 8.5, z, sg * HB + 0.05, 9.1, z + 0.9, glass);

  const at = (y) => DECK + y; // heights over the deck
  const mark = (cx, cz, dx, dz, hl, hw, c, h = 0.04) => b.obox(cx, cz, dx, dz, hl, hw, DECK, DECK + h, c);
  // a painted line kept on the deck: cut into metre lengths, only the runs lying wholly on the deck (half a metre
  // in from its edge) drawn, since the angled landing lines cross the narrowing stern and bow
  const onDeckAt = (x, z) => inPoly(x, z, DECK_OUTLINE);
  const markOn = (cx, cz, dx, dz, hl, hw, c) => {
    const n = Math.max(1, Math.ceil(hl * 2)), step = (2 * hl) / n, px = -dz, pz = dx, w = hw + 0.5;
    const ok = (t) => [-w, w].every((u) => onDeckAt(cx + dx * t + px * u, cz + dz * t + pz * u));
    let run = null;
    for (let i = 0; i <= n; i++) {
      const t0 = -hl + i * step, good = i < n && ok(t0) && ok(t0 + step);
      if (good && run === null) run = t0;
      if (!good && run !== null) { const m = (run + t0) / 2; mark(cx + dx * m, cz + dz * m, dx, dz, (t0 - run) / 2, hw, c); run = null; }
    }
  };
  const ld = [Math.sin(ANG), Math.cos(ANG)];
  // the landing deck: white edges, a dashed centreline, a red-and-white foul line to starboard, the wires
  for (const o of [-12, 12]) { const [x, z] = LAND(118, o); markOn(x, z, ld[0], ld[1], 112, 0.3, white); }
  for (let s = 10; s < 225; s += 9) { const [x, z] = LAND(s); markOn(x, z, ld[0], ld[1], 2.2, 0.25, white); }
  for (let s = 30, k = 0; s < 215; s += 5, k++) { const [x, z] = LAND(s, -15); markOn(x, z, ld[0], ld[1], 2.5, 0.25, k % 2 ? white : red); }
  for (const ends of WIRES) for (const [wx, wz] of ends) b.box(wx - 0.4, DECK, wz - 0.4, wx + 0.4, DECK + 0.45, wz + 0.4, dark); // (the wires themselves move: catapult.js)
  { const [x, z] = LAND(78); b.obox(x, z, ld[0], ld[1], 14, 5, DECK, DECK + 0.03, shade(deckC, 0.85)); } // tyre-blackened touchdown zone
  // the landing light on the port edge: a lens box with an amber ball and green datum bars
  {
    const [x, z] = LAND(85, 17);
    b.box(x - 0.8, DECK, z - 0.6, x + 0.8, DECK + 2.6, z + 0.6, dgrey);
    b.box(x - 0.5, DECK + 1.6, z - 0.62, x + 0.5, DECK + 2.2, z - 0.6, col('#ffb13a'));
    for (const sg of [-1, 1]) b.box(x + sg * 0.9, DECK + 1.75, z - 0.62, x + sg * 2.6, DECK + 1.95, z - 0.6, col('#3ad16a'));
  }
  // the bow catapults: dark tracks with dashed edges
  for (const cx of [CARRIER.cat.x, 10]) {
    b.box(cx - 0.35, DECK, CARRIER.cat.z0, cx + 0.35, DECK + 0.05, CARRIER.cat.z1, black);
    for (let z = CARRIER.cat.z0; z < CARRIER.cat.z1; z += 6) for (const sg of [-1, 1]) b.box(cx + sg * 3 - 0.15, DECK, z, cx + sg * 3 + 0.15, DECK + 0.04, z + 3, yellow);
  }
  // the blast shield raised behind catapult two, where a jet waits (your catapult's own goes up and down: catapult.js)
  {
    const cx = 10, z0 = CARRIER.cat.z0 - 6, y1 = 3.2, z1 = z0 - 2.6;
    b.quad([cx - 5, DECK + 0.02, z0], [cx + 5, DECK + 0.02, z0], [cx + 5, DECK + y1, z1], [cx - 5, DECK + y1, z1], steel, [0, 0.6, -1]);
    b.quad([cx - 5, DECK + 0.02, z0], [cx + 5, DECK + 0.02, z0], [cx + 5, DECK + y1, z1], [cx - 5, DECK + y1, z1], dgrey, [0, -0.6, 1]);
  }
  // the deck's edge lines and the safety nets' rails
  for (let i = 0; i < N; i++) {
    const [ax, az] = O[i], [cx, cz] = O[(i + 1) % N], l = Math.hypot(cx - ax, cz - az);
    mark((ax + cx) / 2, (az + cz) / 2, (cx - ax) / l, (cz - az) / l, l / 2, 0.25, yellow);
  }
  // the deck-edge elevator aft of the island, half way down with a jet on it
  b.box(-56, at(-4.6), -42, -40.3, at(-4.0), -18, deckC, { bottom: true });
  b.box(-56.2, at(-4.6), -42.2, -55.8, at(-3.3), -17.8, yellow);
  b.withPlacement(-48, at(-4.0), -30, 0, () => modelLightning(b, { folded: true }));

  // the island: four levels, the bridge at the front of the top one, flight control aft, the mast on top
  const I = CARRIER.island;
  b.box(I.x0, DECK, I.z0, I.x1, at(12), I.z1, grey, { top: shade(grey, 0.9) });
  // the upper block, and at its front the bridge: a room with open windows ahead and to both sides, as the cruise
  // ship's is (the first-person view stands in it, behind the captain at the console)
  const BX0 = I.x0 + 1, BX1 = I.x1 - 0.5, BZ0 = I.z1 - 8.2, BZ1 = I.z1, BY = at(14.2), BT = at(17.4), sill = BY + 1.05, head = BT - 0.3;
  b.box(BX0, at(12), I.z0 + 3, BX1, at(18), BZ0, grey, { top: shade(grey, 0.9) });
  b.box(BX0, at(12), BZ0, BX1, BY, BZ1, grey, { top: col('#4e555c') }); // under the bridge; its floor
  b.box(BX0 - 0.3, BT, BZ0, BX1 + 0.3, at(18), BZ1 + 0.4, grey, { top: shade(grey, 0.9), bottom: true }); // its roof, a visor over the front
  for (const [x0, x1, z0, z1] of [[BX0, BX1, BZ1 - 0.15, BZ1], [BX0, BX0 + 0.15, BZ0, BZ1], [BX1 - 0.15, BX1, BZ0, BZ1]]) {
    b.box(x0, BY, z0, x1, sill, z1, grey); // the sill walls
    b.box(x0, head, z0, x1, BT, z1, grey); // and over the windows
  }
  for (let k = 0; k <= 5; k++) { const x = BX0 + ((BX1 - BX0) * k) / 5; b.box(x - 0.07, sill, BZ1 - 0.12, x + 0.07, head, BZ1, dark); }
  for (const x of [BX0, BX1 - 0.12]) for (let k = 0; k <= 3; k++) { const z = BZ0 + ((BZ1 - BZ0) * k) / 3; b.box(x, sill, z - 0.07, x + 0.12, head, z + 0.07, dark); }
  b.box(BX0, BY, BZ0, BX1, BT, BZ0 + 0.15, grey); // the aft wall (what's in the room, and who: carrierBridge.js)
  b.box(I.x0 - 0.05, at(9), I.z0, I.x1 + 0.05, at(10.4), I.z1, glass); // the flag bridge
  b.box(I.x0 + 0.95, at(14.4), I.z0 + 2.95, I.x1 - 0.45, at(16.6), I.z0 + 8, glass); // flight control, looking aft
  wins.push([I.x0 - 0.1, at(9), I.z0, I.x1 + 0.1, at(10.4), I.z1], [I.x0 + 0.9, at(14.4), I.z0 + 2.9, I.x1 - 0.4, at(16.6), I.z0 + 8]);
  for (let y = 2.5; y < 8; y += 2.6) for (let z = I.z0 + 3; z < I.z1 - 3; z += 4) { b.box(I.x1 - 0.02, at(y), z, I.x1 + 0.06, at(y + 0.9), z + 1.6, glass); wins.push([I.x1 - 0.05, at(y), z, I.x1 + 0.1, at(y + 0.9), z + 1.6]); }
  // the flat radar panels on its faces, the mast, its yards and aerials
  b.box(I.x1 + 0.05, at(12.6), 22, I.x1 + 0.3, at(17), 28, dgrey);
  b.box(I.x0 + 4, at(12.6), I.z1 + 0.02, I.x1 - 3, at(14), I.z1 + 0.25, dgrey);
  const mx = (I.x0 + I.x1) / 2, mz = CARRIER.radar[2];
  for (const [dx, dz] of [[-1.6, -1.6], [1.6, -1.6], [1.6, 1.6], [-1.6, 1.6]]) b.rod([mx + dx * 1.6, at(18), mz + dz * 1.6], [mx + dx * 0.5, at(30.5), mz + dz * 0.5], 0.14, steel);
  for (let y = 20; y < 30; y += 2.5) b.box(mx - 1.6 * (1 - (y - 18) / 18), at(y), mz - 1.6 * (1 - (y - 18) / 18), mx + 1.6 * (1 - (y - 18) / 18), at(y + 0.15), mz + 1.6 * (1 - (y - 18) / 18), steel);
  b.box(mx - 0.9, at(30.5), mz - 0.9, mx + 0.9, at(31.2), mz + 0.9, dgrey);
  b.rod([mx - 5, at(26), mz], [mx + 5, at(26), mz], 0.1, steel); // the yard
  b.rod([mx, at(31), mz], [mx, at(37), mz], 0.07, steel); // the aerial
  b.cyl(mx, mz - 9, at(18), at(19.4), 1.3, 1.3, 10, white); // a radome on the roof
  b.dome(mx, mz - 9, at(19.4), 1.3, white, 10, 4);

  // aircraft on deck: a row of jets along the starboard side aft, more on the bow, one waiting on catapult two
  const jets = [];
  for (let k = 0; k < 7; k++) jets.push([-31, -170 + k * 14.5, 0.9, k % 2 === 1]);
  for (let k = 0; k < 5; k++) jets.push([27, 102 + k * 15, -0.85, true]);
  jets.push([10, CARRIER.cat.z0 + 6, 0, false]);
  jets.push([-30, 111, 0.6, true], [-31, 129, 0.6, true]);
  for (const [x, z, yaw, folded] of jets) b.withPlacement(onDeck(x, z, yaw, folded ? JET.folded : JET.wing, JET.L / 2), DECK, z, yaw, () => modelLightning(b, { folded }));
  // the helicopters by the island (the middle one's rotor turns: carrierMovers), the others folded up small
  for (const [x, z, yaw, folded] of [[-26, -8, 0.25, true], [...CARRIER.heli, false], [-27, -56, 0.3, true]])
    b.withPlacement(onDeck(x, z, yaw, ...(folded ? MILITARY.folded : MILITARY.spread)), DECK, z, yaw, () => modelMilitaryHeli(b, { livery: LIVERY.navy, folded, rotor: folded, open: !folded }));
  // tow tractors and the deck crew in their jerseys (yellow directors, green catapult crews, red ordnance, blue
  // handlers, purple fuel, white safety, brown plane captains)
  const tractors = [[-22, -150, 0.3], [-20, -100, 1.6], [16, 120, -0.4], [-18, 96, 0.1], [-20, 0, 2.2], [20, 70, 0.8]];
  for (const [x, z, yaw] of tractors) b.withPlacement(x, DECK, z, yaw, () => {
    b.box(-0.9, 0.3, -1.6, 0.9, 1.1, 1.6, yellow, { top: shade(yellow, 0.9) });
    b.box(-0.8, 1.1, -1.4, 0.8, 1.5, -0.2, dark);
    for (const [wx, wz] of [[-0.95, -1.1], [0.95, -1.1], [-0.95, 1.1], [0.95, 1.1]]) b.box(wx - 0.18, 0, wz - 0.35, wx + 0.18, 0.7, wz + 0.35, black);
  });
  const jersey = ['#e8c330', '#3a9a46', '#c0322b', '#2f5fb0', '#7a3aa0', '#ecebe6', '#7a5232'].map(col), skin = col('#c99a76'), trousers = col('#3a3d3f');
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // (none on the angled landing deck: the line from (6, -188) at 9 degrees to port, 12 m either side, where the jet comes down)
  const crewAt = [[-12, -160], [-14, -120], [-22, -92], [-16, -60], [2, 58], [-20, 84], [-19, 66], [4, 94],[14, 96], [18, 140], [-20, 30], [-22, 8], [-10, -20], [6, -34], [10, 4], [-26, 60], [-24, 140], [0, 170]];
  for (const [cx, cz] of crewAt) {
    const n = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) {
      const x = cx + (rnd() - 0.5) * 5, z = cz + (rnd() - 0.5) * 5, j = jersey[Math.floor(rnd() * jersey.length)];
      b.box(x - 0.22, DECK, z - 0.14, x + 0.22, DECK + 0.85, z + 0.14, trousers);
      b.box(x - 0.27, DECK + 0.85, z - 0.17, x + 0.27, DECK + 1.5, z + 0.17, j);
      b.box(x - 0.13, DECK + 1.5, z - 0.13, x + 0.13, DECK + 1.78, z + 0.13, skin);
      b.box(x - 0.15, DECK + 1.7, z - 0.15, x + 0.15, DECK + 1.84, z + 0.15, j); // the cranial helmet
    }
  }
  // the stern: a round-down lip and the lights over the transom
  b.box(-28, DECK - 0.4, -190, 26, DECK, -188, grey);
  for (let x = -24; x <= 22; x += 6) b.box(x - 0.3, DECK - 0.8, -190.1, x + 0.3, DECK - 0.4, -190, white);
  WINS = wins;
  // the captain on the bridge's front window, and you just behind them (first person: like the cruise ship's bridge)
  const cx = (I.x0 + I.x1) / 2 + 0.25;
  return {
    sternZ: -L / 2, gunwale: DECK, deckY: DECK, noOutboard: true, standing: true,
    driver: [cx, at(14.2) + 0.15, I.z1 - 2.0], eye: [cx - 0.55, at(14.2) + 1.95, I.z1 - 3.1], eyeBehind: true,
  };
}

/** the island's lit windows, after dark */
export function carrierGlow() {
  if (!glowGeo && WINS) {
    const b = new MeshBuilder(false), white = col('#ffffff');
    for (const [x0, y0, z0, x1, y1, z1] of WINS) b.box(x0, y0, z0, x1, y1, z1, white);
    glowGeo = b.build();
  }
  const m = new THREE.Mesh(glowGeo || new THREE.BufferGeometry(), WINDOW_GLOW);
  m.renderOrder = 2;
  m.userData.shared = true;
  return m;
}

/** the parts that move on deck (into `root`, the ship's tilt): the radar on the mast, one helicopter's rotor turning
 *  slowly, `gear` (the catapult and the arrestor wires), and the watch on the bridge. update(dt, steer) moves them all */
export function carrierMovers(root, mat) {
  const rb = new MeshBuilder(false), steel = col('#9aa1a7');
  rb.box(-3.2, 0, -0.25, 3.2, 1.6, 0.25, steel);
  rb.box(-0.2, -0.6, -0.2, 0.2, 0, 0.2, steel);
  const radar = new THREE.Mesh(rb.build(), mat);
  radar.position.set(...CARRIER.radar);
  const part = (fn) => { const b = new MeshBuilder(false); fn(b); return new THREE.Mesh(b.build(), mat); };
  const heli = new THREE.Group(), rotor = part((b) => modelBlades(b)), tail = part((b) => modelTailRotor(b));
  const [hx, hz, hy] = CARRIER.heli;
  heli.position.set(onDeck(hx, hz, hy, ...MILITARY.spread), DECK, hz);
  heli.rotation.y = hy;
  rotor.position.set(...MILITARY.hub);
  tail.position.set(...MILITARY.tail);
  tail.rotation.set(0, 0, MILITARY.cant, 'ZYX');
  heli.add(rotor, tail);
  root.add(radar, heli);
  const gear = new DeckGear(root, mat, { deckY: DECK, cat: CARRIER.cat, wires: WIRES });
  const I = CARRIER.island, bridge = new BridgeWatch(root, [(I.x0 + I.x1 + 0.5) / 2, DECK + 14.2, I.z1]);
  return {
    gear,
    update(dt, steer) { radar.rotation.y += dt * 1.6; rotor.rotation.y += dt * 2.2; tail.rotation.x += dt * 5; gear.update(dt); bridge.update(dt, steer); },
    dispose() { gear.dispose(); bridge.dispose(); root.remove(radar, heli); for (const m of [radar, rotor, tail]) m.geometry.dispose(); },
  };
}
