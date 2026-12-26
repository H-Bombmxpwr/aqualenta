// The Iron Runner: a hidden boat (L, then 5, on a big lake), a 222 m Great Lakes ore carrier after the 1975 wreck
// (its storm scene: easter/ironStorm.js). Built life-size and deep laden with iron ore: a long rust-red hull with
// little freeboard, a white forecastle with the pilothouse right forward (two white tiers, a band of windows, a
// mast with the radar on top), 21 hatches down the long red deck, all open on heaps of ore (their covers set
// beside them, the hatch crane on its rails over one), and the engine house at the stern: two white tiers, a
// black funnel with a yellow band, lifeboats under davits. The invented name goes on the bow, nothing real.
import * as THREE from 'three';
import { hull } from './models.js';
import { col, shade, MeshBuilder } from '../world/meshbuilder.js';
import { WINDOW_GLOW } from '../environment/nightLights.js';

export const IRON = { L: 222, beam: 23 };
const DECK = 5; // the spar deck over the water, laden (she floated deep: ~4 m of freeboard)
// the hatch run along the deck: 21 hatches, 7 to a hold
const HATCH0 = -IRON.L / 2 + 0.16 * IRON.L, HATCH1 = -IRON.L / 2 + 0.86 * IRON.L - 6, HATCHES = 21, HATCH_Z = 1.7, HATCH_W = 7.3;
let WINS = null, glowGeo = null;

export function modelIronRunner(b) {
  const L = IRON.L, HB = IRON.beam / 2;
  const red = col('#8b2c21'), below = col('#4e1a15'), deckRed = col('#6f281f'), white = col('#ece8dc'), hatchC = col('#d6d0c2');
  const glass = col('#26313a'), black = col('#161718'), yellow = col('#e0b02a'), steel = col('#7d8286');
  const orange = col('#d9622b');
  const wins = [];
  const win = (x0, y0, z0, x1, y1, z1) => { b.box(x0, y0, z0, x1, y1, z1, glass); wins.push([x0, y0, z0, x1, y1, z1]); };
  // a long parallel body, a rounded stern and a full, blunt bow
  const W = (t) => (t < 0.1 ? HB * (0.72 + 0.28 * Math.sqrt(t / 0.1)) : t < 0.9 ? HB : HB * Math.sqrt(Math.max(0, 1 - ((t - 0.9) / 0.1) ** 2)));
  hull(b, {
    L, stations: 28, w: W,
    h: (t) => DECK + 0.6 * Math.max(0, (t - 0.85) / 0.15) ** 2,
    k: () => -7.2,
    stripeH: 0.3, inner: false,
    colors: { bottom: below, side: red, stripe: red, rim: white, inner: deckRed, floor: deckRed, transom: red },
  });
  const zAt = (t) => -L / 2 + t * L, wAt = (z) => W((z + L / 2) / L);
  // the spar deck, in slices that follow the hull's outline
  for (let z = -L / 2 + 1; z < L / 2 - 1; z += 4) {
    const w = Math.min(wAt(z), wAt(Math.min(L / 2 - 0.5, z + 4))) - 0.3;
    if (w > 0.5) b.box(-w, DECK - 0.3, z, w, DECK + 0.05, z + 4, deckRed);
  }

  // the forecastle: a raised white deck over the bow, and the pilothouse on it, right forward
  const F0 = zAt(0.86), FY = DECK + 2.6;
  // (a smooth top and sides that follow the bow's curve in to the stem, not boxes in steps)
  for (let z = F0; z < L / 2 - 0.01; z += 1.5) {
    const z1 = Math.min(L / 2, z + 1.5), w0 = Math.max(0.05, wAt(z) + 0.02), w1 = Math.max(0.05, wAt(z1) + 0.02);
    b.quad([-w0, FY, z], [w0, FY, z], [w1, FY, z1], [-w1, FY, z1], white, [0, 1, 0]);
    for (const sg of [-1, 1]) b.quad([sg * w0, DECK - 0.2, z], [sg * w1, DECK - 0.2, z1], [sg * w1, FY, z1], [sg * w0, FY, z], white, [sg, 0, 0.2]);
  }
  b.quad([-HB, DECK, F0], [HB, DECK, F0], [HB, FY, F0], [-HB, FY, F0], white, [0, 0, -1]); // its after end
  const P0 = F0 + 3, P1 = F0 + 14;
  b.box(-8.4, FY, P0, 8.4, FY + 3, P1, white); // the texas deck house
  for (let z = P0 + 1.5; z < P1 - 1; z += 2.4) for (const sg of [-1, 1]) b.box(sg * 8.4 - 0.05, FY + 1.3, z, sg * 8.4 + 0.05, FY + 2, z + 0.7, glass); // portholes
  const Q0 = P0 + 2.5, Q1 = P1 - 0.5, QY = FY + 3;
  b.box(-6.2, QY, Q0, 6.2, QY + 2.8, Q1, white); // the pilothouse
  for (let x = -5.6; x < 5.4; x += 1.4) win(x, QY + 1, Q1, x + 1.1, QY + 2.3, Q1 + 0.06); // its windows all round the front
  for (let z = Q0 + 0.6; z < Q1 - 0.8; z += 1.4) for (const sg of [-1, 1]) win(sg * 6.2 - (sg > 0 ? 0 : 0.06), QY + 1, z, sg * 6.2 + (sg > 0 ? 0.06 : 0), QY + 2.3, z + 1.1);
  b.box(-6.8, QY + 2.8, Q0 - 0.4, 6.8, QY + 3.2, Q1 + 0.6, white); // the roof's overhang
  // the mast on the roof, the radar bar on top, and a light
  b.rod([0, QY + 3.2, Q0 + 3], [0, QY + 11, Q0 + 3], 0.18, red);
  b.box(-0.6, QY + 7.5, Q0 + 2.6, 0.6, QY + 7.7, Q0 + 3.4, red);
  b.box(-2.4, QY + 11, Q0 + 2.8, 2.4, QY + 11.4, Q0 + 3.2, steel);
  for (const sg of [-1, 1]) b.rod([0, QY + 3.2, Q0 + 0.5], [sg * 1.6, QY + 8, Q0 + 3], 0.06, red); // its stays

  // the hatches: 21 down the deck, every one open on the ore (oreHeaps: heaped up as she's laden, gone as a hold
  // goes over the side), a coaming round each with the hold's dark floor down in it, its cover set beside it
  const H0 = HATCH0, H1 = HATCH1, N = HATCHES, pitch = (H1 - H0) / N;
  for (let i = 0; i < N; i++) {
    const z = H0 + (i + 0.5) * pitch, hz = HATCH_Z, hw = HATCH_W;
    for (const sg of [-1, 1]) {
      b.box(-hw, DECK, z + sg * hz - 0.2, hw, DECK + 0.75, z + sg * hz + 0.2, deckRed);
      b.box(sg * hw - 0.2, DECK, z - hz, sg * hw + 0.2, DECK + 0.75, z + hz, deckRed);
    }
    b.box(-hw + 0.2, DECK - 0.6, z - hz + 0.2, hw - 0.2, DECK - 0.5, z + hz - 0.2, below); // (the hold, emptied)
    const nz = z + pitch * 0.5;
    b.box(-hw - 0.15, DECK + 0.05, nz - 1.0, hw + 0.15, DECK + 0.25, nz + 1.0, hatchC);
  }
  // the hatch crane: a gantry on rails down either edge of the deck, astride hatch 10
  for (const sg of [-1, 1]) b.box(sg * (HB - 1.3), DECK + 0.05, H0, sg * (HB - 1.0), DECK + 0.2, H1, steel);
  const gz = H0 + 10.5 * pitch;
  for (const sg of [-1, 1]) for (const dz of [-1.4, 1.4]) b.box(sg * (HB - 1.5) - 0.3, DECK, gz + dz - 0.3, sg * (HB - 1.5) + 0.3, DECK + 4.6, gz + dz + 0.3, white);
  b.box(-HB + 1.2, DECK + 4.6, gz - 1.8, HB - 1.2, DECK + 5.4, gz + 1.8, white);
  // the deck rails, low along both edges
  for (const sg of [-1, 1]) b.box(sg * (HB - 0.35), DECK + 0.9, H0 - 8, sg * (HB - 0.25), DECK + 1.0, F0, white);

  // the engine house at the stern: two white tiers, the funnel, lifeboats and a mast
  const S0 = -L / 2 + 3, S1 = zAt(0.13);
  for (let z = S0; z < S1; z += 2) {
    const w = Math.min(wAt(z), wAt(z + 2)) - 0.6;
    if (w > 1) b.box(-w, DECK, z, w, DECK + 3.2, z + 2, white);
  }
  for (let z = S0 + 5; z < S1 - 1; z += 2.6) for (const sg of [-1, 1]) win(sg * (HB - 0.6) - (sg > 0 ? 0 : 0.06), DECK + 1.4, z, sg * (HB - 0.6) + (sg > 0 ? 0.06 : 0), DECK + 2.2, z + 0.8);
  const T0 = S0 + 6, T1 = S1 - 4;
  b.box(-HB + 2.2, DECK + 3.2, T0, HB - 2.2, DECK + 5.8, T1, white);
  for (let x = -HB + 3; x < HB - 3.5; x += 1.6) win(x, DECK + 4.2, T1, x + 1.0, DECK + 5.1, T1 + 0.06);
  const fz = T0 + 4.5;
  b.cyl(0, fz, DECK + 5.8, DECK + 11.5, 2.5, 2.4, 14, black);
  b.cyl(0, fz, DECK + 11.5, DECK + 13.6, 2.42, 2.4, 14, yellow);
  b.cyl(0, fz, DECK + 13.6, DECK + 16.2, 2.42, 2.35, 14, black, { top: true });
  b.rod([0, DECK + 5.8, T1 - 2], [0, DECK + 19, T1 - 2.3], 0.16, black); // the aft mast
  for (const sg of [-1, 1]) {
    // a lifeboat under its davits, on each side of the boat deck
    const lx = sg * (HB - 2.9), lz = T0 + 9;
    b.box(lx - 1.1, DECK + 6.2, lz - 3.6, lx + 1.1, DECK + 7.3, lz + 3.6, orange);
    b.box(lx - 1.0, DECK + 7.3, lz - 3.2, lx + 1.0, DECK + 7.6, lz + 3.2, white);
    for (const dz of [-3.2, 3.2]) b.rod([lx - sg * 0.9, DECK + 5.8, lz + dz], [lx + sg * 0.4, DECK + 8.4, lz + dz], 0.09, white);
  }
  WINS = wins;
  return {
    sternZ: -L / 2, gunwale: DECK, noOutboard: true, hideDriver: true, standing: true,
    driver: [0, QY, Q1 - 2], passenger: [3, QY, Q1 - 3],
    eye: [3, QY + 1.8, Q1 + 0.3], // at the pilothouse windows (just outside the glass), right forward, looking out over the bow
    deckY: DECK,
    funnels: [[0, DECK + 16.2, fz]], // its smoke (boats/funnelSmoke.js)
    plates: [[HB + 0.05, FY - 1.2, F0 + 9, 14, -Math.PI / 2], [-HB - 0.05, FY - 1.2, F0 + 9, 14, Math.PI / 2]], // (its name, on the bow)
  };
}

/** its windows, lit after dark (WINDOW_GLOW fades them in with the nav lights). Build the model first. */
export function ironGlow() {
  if (!glowGeo && WINS) {
    const b = new MeshBuilder(false), lit = col('#ffffff');
    WINS.forEach(([x0, y0, z0, x1, y1, z1], i) => {
      if (Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1 > 0.75) return;
      const ex = x1 - x0 < 0.3 ? 0.03 : 0, ez = z1 - z0 < 0.3 ? 0.03 : 0;
      b.box(x0 - ex, y0, z0 - ez, x1 + ex, y1, z1 + ez, lit);
    });
    glowGeo = b.build();
  }
  const m = new THREE.Mesh(glowGeo || new THREE.BufferGeometry(), WINDOW_GLOW);
  m.renderOrder = 2;
  m.userData.shared = true;
  return m;
}

// ---- the cargo: the ore heaped up in her three holds ----
// One mesh a hold (7 hatches each, from the stern end forward, the order E tips them in), each a row of red-brown
// mounds standing well up out of the hatches; scaled down into the hold as it pours (base just under the coaming,
// so an empty one is the hold's dark floor). Her own (the quirk), other players' (net/fx.js) and the storm's ship.
const HEAP_Y = DECK + 0.55, HEAP_H = 2.6; // the heaps' base, and how high they stand above it laden
let heapGeos = null;
function heapGeo(hold) {
  const b = new MeshBuilder(false), ore = col('#5a3a2e'), pitch = (HATCH1 - HATCH0) / HATCHES;
  for (let i = hold * 7; i < hold * 7 + 7; i++) {
    const z = HATCH0 + (i + 0.5) * pitch, hw = HATCH_W - 0.3, hz = HATCH_Z - 0.25;
    // a long ridge across the hatch, a cone of pellets poured on top of it at each of three spouts
    const top = HEAP_H * 0.55, rx = hw - 2.6;
    b.quad([-hw, 0, z - hz], [hw, 0, z - hz], [rx, top, z], [-rx, top, z], shade(ore, 1.08), [0, 1, -1]);
    b.quad([hw, 0, z + hz], [-hw, 0, z + hz], [-rx, top, z], [rx, top, z], shade(ore, 0.92), [0, 1, 1]);
    b.tri([-hw, 0, z + hz], [-hw, 0, z - hz], [-rx, top, z], shade(ore, 0.85), [-1, 1, 0]);
    b.tri([hw, 0, z - hz], [hw, 0, z + hz], [rx, top, z], shade(ore, 1.0), [1, 1, 0]);
    for (let k = 0; k < 3; k++) {
      const cx = -4.4 + k * 4.4 + ((i * 7 + k * 3) % 5 - 2) * 0.25, h = HEAP_H * (0.82 + ((i + k) % 3) * 0.09);
      b.cyl(cx, z, 0, h, 2.5, 0.15, 9, shade(ore, 0.9 + ((i + k) % 4) * 0.06));
    }
  }
  return b.build();
}

/** the three holds' heaps, a group for the boat's tilt; userData.holds: the three meshes */
export function oreHeaps(material) {
  heapGeos ||= [0, 1, 2].map(heapGeo); // (shared, never disposed)
  const g = new THREE.Group();
  g.userData.holds = heapGeos.map((geo) => {
    const m = new THREE.Mesh(geo, material);
    m.position.y = HEAP_Y;
    m.castShadow = true;
    g.add(m);
    return m;
  });
  return g;
}

/** how full each hold is (0..1) */
export function setHeaps(g, levels) {
  g.userData.holds.forEach((m, i) => {
    const k = Math.max(0, Math.min(1, levels[i]));
    m.visible = k > 0.01;
    m.scale.y = Math.max(0.01, k);
  });
}

// ---- its quirk (E): over the side with the ore ----
// Three holds, laden to the hatches (about 26,000 tonnes of iron ore pellets, as the real ship carried on her
// last run). E tips one hold's ore over the side in a red-brown torrent: lighter, she rides higher and runs
// faster (~14 kn laden, ~18 kn empty). With all three empty, E loads her again and she settles back down.
const HOLDS = 3, RISE = 0.45, POUR_T = 3.2, DOCK_T = 6; // m higher a hold, s a hold takes to go over the side, and at a dock
const H0 = HATCH0, H1 = HATCH1;

/** the ore going over the side: chunks off one hold's length, both sides, splashing in. Its own and other players' */
export class OrePour {
  constructor(g) {
    this.g = g;
    const geo = new THREE.BoxGeometry(0.7, 0.55, 0.7), mat = new THREE.MeshLambertMaterial({ color: 0x5a3326 });
    this.mesh = new THREE.InstancedMesh(geo, mat, 160);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    g.scene.add(this.mesh);
    this.bits = [];
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(1, 1, 1);
  }

  /** pouring: hold (0..2) of boat b, or -1 for none (what's in the air still falls) */
  update(dt, b, hold, deckY) {
    const fx = Math.sin(b.heading), fz = Math.cos(b.heading), rx = fz, rz = -fx;
    if (hold >= 0) {
      const z0 = H0 + (H1 - H0) * hold / HOLDS, z1 = H0 + (H1 - H0) * (hold + 1) / HOLDS;
      for (let n = Math.round(dt * 70 + Math.random() * 0.5); n > 0 && this.bits.length < 160; n--) {
        const lz = z0 + Math.random() * (z1 - z0), sg = Math.random() < 0.5 ? -1 : 1, out = 2.5 + Math.random() * 3;
        this.bits.push({ x: b.x + fx * lz + rx * sg * IRON.beam / 2, y: deckY + 0.6, z: b.z + fz * lz + rz * sg * IRON.beam / 2,
          vx: rx * sg * out + b.vx, vy: 1 + Math.random() * 2, vz: rz * sg * out + b.vz, r: Math.random() * 6 });
      }
    }
    let k = 0;
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const p = this.bits[i];
      p.vy -= 9.8 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.r += dt * 4;
      if (p.y < 0) {
        if (Math.random() < 0.25) this.g.spray.burst(p.x, p.z, 0, 0, 0.8);
        this.bits.splice(i, 1);
      }
    }
    for (const p of this.bits) {
      this.q.setFromEuler(this.e.set(p.r, p.r * 0.7, 0));
      this.mesh.setMatrixAt(k++, this.m.compose(this.v.set(p.x, p.y, p.z), this.q, this.s));
    }
    this.mesh.count = k;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  get busy() { return this.bits.length > 0; }

  dispose() {
    this.g.scene.remove(this.mesh);
    this.mesh.geometry.dispose(); this.mesh.material.dispose();
  }
}

export class OreDump {
  constructor(g, p) {
    this.g = g;
    this.empty = g.oreDock?.wait > 0 ? HOLDS : 0; // holds emptied (ore sold not long ago: none to come aboard with yet)
    this.pour = -1; this.pourT = 0; // the hold going over, and for how long yet
    this.dir = 0; this.part = 0; // at an ore dock (life/oreDockLife.js): 1 loading, -1 unloading, and how far into a hold
    this.rise = RISE * this.empty;
    this.fx = new OrePour(g);
    this.heaps = oreHeaps(p.material); // (the cargo itself, going down as it pours)
    p.tilt.add(this.heaps);
  }

  // ---- what an ore dock asks of a hold ----
  worth = 6000; // €, full
  tons = 26000;
  span = [H0, H1]; // where along the ship it is
  get full() { return this.levels.reduce((a, v) => a + v, 0) / HOLDS; }
  get busy() { return this.dir !== 0 || this.pour >= 0; }
  work(dir) { this.dir = dir; this.part = 0; }
  /** the stretch of it being worked now */
  get at() { const k = this.dir > 0 ? this.empty - 1 : this.empty, L = (H1 - H0) / HOLDS; return [H0 + k * L, H0 + (k + 1) * L]; }
  tip() { this.trigger(); }

  get msg() {
    return this.busy ? '' : this.empty >= HOLDS ? 'E: load the ore again' : `E: ore over the side (hold ${this.empty + 1} of ${HOLDS})`;
  }

  trigger() {
    const g = this.g;
    if (this.busy) return;
    if (this.empty >= HOLDS) {
      const s = g.oreDock.wait;
      if (s > 0) return g.ui.toast(`The ore’s sold: more in ${g.oreDock.clock(s)}`, 2600);
      this.empty = 0;
      g.audio.bump(1.5);
      g.ui.toast('Laden again: 26,000 tonnes of iron ore pellets, and down she settles', 2600);
      return;
    }
    this.pour = this.empty; this.pourT = POUR_T;
    g.audio.splash(20);
    g.ui.toast(`Hold ${this.empty + 1} over the side: lighter, higher, faster`, 2200);
  }

  pre(dt, p, m) {
    m.thrust *= 1 + 0.25 * HOLDS * (1 - this.full); // (v ~ sqrt(thrust): ~14 kn laden, ~18 empty)
  }

  update(dt, p) {
    if (this.pour >= 0) {
      this.pourT -= dt;
      if (Math.random() < dt * 3) this.g.audio.splash(8);
      if (this.pourT <= 0) { this.empty++; this.pour = -1; }
    }
    if (this.dir) {
      // at the dock, a hold at a time, so what's empty is always the first of them
      if (this.dir > 0 ? this.empty <= 0 : this.empty >= HOLDS) this.dir = 0;
      else if ((this.part += dt / DOCK_T) >= 1) { this.part = 0; this.empty -= this.dir; if (this.empty <= 0 || this.empty >= HOLDS) this.dir = 0; }
    }
    const want = RISE * HOLDS * (1 - this.full);
    this.rise += (want - this.rise) * Math.min(1, dt * 0.8);
    p.tilt.position.y += this.rise; // (after updateVisual set it this frame)
    this.fx.update(dt, p, this.pour, DECK + this.rise);
    setHeaps(this.heaps, this.levels);
  }

  /** how full each hold is now (0..1): the heaps, here and for other players */
  get levels() {
    return [0, 1, 2].map((i) => (i < this.empty ? (this.dir > 0 && i === this.empty - 1 ? this.part : 0)
      : i === this.pour ? this.pourT / POUR_T : this.dir < 0 && i === this.empty ? 1 - this.part : 1));
  }

  dispose() { this.fx.dispose(); this.heaps.removeFromParent(); }
}
