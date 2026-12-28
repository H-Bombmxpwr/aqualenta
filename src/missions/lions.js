// The lions: the game's long quest. Seventeen core lions stand in every world
// (the same seventeen, each with its name); find one and it goes into your
// collection for good, whichever world you found it in. Fourteen keep watch over the
// fourteen kinds of region (the salt marsh, the glassworks, the port…), each on a
// little gilded boat of its own, moored off the nearest region of its kind,
// so you have to go exploring; the deep trench's stands on its floor, for a
// submarine. The ones ashore stand on stepped pedestals.
// Three are in or near the city and need the right boat: one up on an island
// (the duck boat, ashore), one atop a tall column over the rooftops (the
// seaplane, flying low past it) and one up the narrowest canal near the start
// (only a gondolier gets close enough). Each world also hides a silver lion
// of its own on an obsidian plinth, anywhere in that world (saved as `gold`, its
// old name). Pass close (16 m) and it's yours: €25 (€100 for silver), a chime,
// and a tick in the cabinet. Collecting them unlocks paint, helpers and, at
// the end, a finale (MILESTONES; boats/paint.js keeps the paint locks).
//
// Help: the cartographer sells charts (a rough area or an exact pin, on both
// maps), message bottles sometimes hold a torn chart, passengers and the radio
// pass on rumours, and at night every lion glows, to be seen from the air.
//
// Placement is a pure function of the seed and the start, so the same world
// always hides them in the same places.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { S, slab, toWorld, toGrid, SLAB_TOP, edgeHW } from '../world/layout.js';
import { fondamenta, bridgeOnEdge, campoSide, grandPiazzaAt, squeroSide } from '../world/cell/plan.js';
import { hash, getSeed } from '../core/rng.js';
import { islandAt, islandHeight, G as IG } from '../world/islandLayout.js';
import { regionSpots, KINDS as REGIONS } from '../world/regions/index.js';
import { sdfWorld } from '../world/layout.js';
import { glowTexture } from '../environment/nightLights.js';
import { TIDE } from '../environment/tide.js';
import { seabedDepth } from '../world/below/seabed.js';
import { SUBS } from '../boats/submarine.js';


const STORE = 'acqua-lenta-lions-v3', OLD_STORES = ['acqua-lenta-lions-v2', 'acqua-lenta-lions-v1'];
const NRM = [[-1, 0], [1, 0], [0, -1], [0, 1]];

/** fondamenta spots for lions, best first: [{ id, x, z, yaw, hw }] in world space (hw: the canal's half width) */
// gold lions: the rarest, found only by luck. Now and then one washes up adrift on a bit of wreckage, somewhere
// near a shore a few hundred metres from you; it glints by day and glows by night, and if nobody comes for it
// it drifts off again. Counted for good (`luck` in the save)
const LUCK_EVERY = [360, 840]; // s between them (6-14 min of play)
const LUCK_FIRST = [240, 480];
const LUCK_LIFE = 420; // s it stays (7 min)
export const GOLD_FIGURE = 10; // gold lions for the gold figurehead

/** where a world's silver lion stands, and how it's reached */
export const SILVER_HOW = {
  raft: 'on a raft against a quay',
  column: 'atop a tall column over the rooftops: fly low past it in the seaplane',
  island: 'up the slope of an island: drive ashore in the duck boat',
  rio: 'up a narrow canal of a far-off city: it shows itself only to a gondolier',
  deepTrench: 'at the bottom of a far-off deep trench, 70 m down by its diving station’s anchor: dive to it in a submarine',
  arsenale: 'aboard a little gilded boat in the flooded hold of the giant old ship in a far-off walled shipyard: steer in through the breach in its side',
};
/** where a world's silver lion is, by its kind: any of the bronze lions' kinds (a region's: on a gilded boat off one) */
export const silverHow = (kind) => SILVER_HOW[kind] || (REGIONS[kind] ? `aboard a little gilded boat moored off a far-off ${REGIONS[kind].label.toLowerCase()}` : SILVER_HOW.raft);

/** silver lions (from as many worlds) for the silver lion figurehead */
export const SILVER_FIGURE = 5;

export function placeLions(startX, startZ, want = 12) {
  const [gx, gz] = toGrid(startX, startZ);
  const c0 = Math.floor(gx / S), c1 = Math.floor(gz / S);
  const cand = [];
  for (let a = -11; a <= 11; a++)
    for (let b = -11; b <= 11; b++) {
      if (a * a + b * b > 121 || a * a + b * b < 4) continue;
      const ci = c0 + a, cj = c1 + b;
      const sl = slab(ci, cj);
      if (!sl || grandPiazzaAt(ci, cj)) continue;
      const cs = campoSide(ci, cj);
      for (let s = 0; s < 4; s++) {
        const side = sl.sides[s];
        if (!side.canal || s === cs || squeroSide(ci, cj, s)) continue;
        const dF = fondamenta(ci, cj, s);
        if (dF < 2) continue;
        cand.push({ ci, cj, s, dF, sl, score: hash(ci * 7 + s, cj, 9100) });
      }
    }
  cand.sort((p, q) => p.score - q.score);
  const out = [];
  for (const c of cand) {
    if (out.length >= want) break;
    if (out.some((o) => Math.hypot(o.ci - c.ci, o.cj - c.cj) < 3.2)) continue;
    const { sl, s, ci, cj, dF } = c;
    const f = [0, 1, 2, 3].map((k) => fondamenta(ci, cj, k));
    const lo = s < 2 ? sl.z0 + f[2] + 4 : sl.x0 + f[0] + 4, hi = s < 2 ? sl.z1 - f[3] - 4 : sl.x1 - f[1] - 4;
    if (hi - lo < 6) continue;
    let u = lo + (hi - lo) * (0.25 + 0.5 * hash(ci, cj * 7 + s, 9101));
    const br = bridgeOnEdge(sl.sides[s].axis, sl.sides[s].i, sl.sides[s].j);
    if (br && Math.abs(u - br.along) < br.bw / 2 + 6) u = br.along + (u < br.along ? -1 : 1) * (br.bw / 2 + 6);
    if (u < lo || u > hi) continue;
    // against the house fronts, looking out over the canal
    const d = dF - 0.85;
    const g = s === 0 ? [sl.x0 + d, u] : s === 1 ? [sl.x1 - d, u] : s === 2 ? [u, sl.z0 + d] : [u, sl.z1 - d];
    const n = NRM[s];
    const [x, z] = toWorld(g[0], g[1]);
    const [x2, z2] = toWorld(g[0] + n[0], g[1] + n[1]);
    const sd = sl.sides[s];
    out.push({ id: `${ci},${cj},${s}`, ci, cj, x, z, yaw: Math.atan2(x2 - x, z2 - z), hw: edgeHW(sd.axis, sd.i, sd.j), r: Math.hypot(ci - c0, cj - c1) });
  }
  return out;
}

/** a winged lion on a plinth, facing +z, base at y = 0 */
/** kind: false (bronze, on grey stone: the fifteen), true (gold, on pale marble: found by luck) or 'silver'
 *  (polished silver, on a black obsidian plinth: each world's own) */
export function modelLion(b, gold = false, plinth = true) {
  const silver = gold === 'silver';
  const stone = col(silver ? '#17141c' : gold ? '#efe8da' : '#9b9893'), bronze = col(silver ? '#d4d9df' : gold ? '#f0c540' : '#c8702e'), dark = shade(bronze, silver ? 0.72 : gold ? 0.85 : 0.68), page = col('#f2ecd8');
  // the plinth: a moulded base, the die, a cornice (obsidian: glassy black, with a sheen picked out on the mouldings)
  if (plinth) {
    b.box(-0.75, 0, -0.75, 0.75, 0.25, 0.75, silver ? col('#0d0b10') : shade(stone, 0.9));
    b.box(-0.6, 0.25, -0.6, 0.6, 1.35, 0.6, stone);
    b.box(-0.72, 1.35, -0.72, 0.72, 1.5, 0.72, silver ? col('#3a3446') : shade(stone, 1.05));
    if (silver) for (const sg of [-1, 1]) b.box(sg * 0.6 - 0.005, 0.3, -0.45, sg * 0.6 + 0.005, 1.3, -0.38, col('#4a4258')); // a glint down the die
  }
  const y = plinth ? 1.5 : 0;
  // body, striding: one forepaw raised onto the open book
  b.box(-0.24, y + 0.38, -0.55, 0.24, y + 0.78, 0.35, bronze);
  for (const [x, z, up] of [[-0.16, 0.25, 0.12], [0.16, 0.25, 0], [-0.16, -0.45, 0], [0.16, -0.45, 0]]) b.box(x - 0.07, y + up, z - 0.07, x + 0.07, y + 0.42, z + 0.07, dark);
  b.box(-0.27, y + 0.55, 0.25, 0.27, y + 1.05, 0.62, dark); // the mane
  b.box(-0.17, y + 0.62, 0.55, 0.17, y + 0.95, 0.82, bronze); // the face
  b.box(-0.08, y + 0.64, 0.8, 0.08, y + 0.78, 0.88, dark); // muzzle
  // the book (PAX TIBI MARCE): open, propped under the raised paw
  b.quad([-0.3, y + 0.05, 0.42], [0, y + 0.14, 0.42], [0, y + 0.14, 0.72], [-0.3, y + 0.05, 0.72], page, [0, 1, 0]);
  b.quad([0, y + 0.14, 0.42], [0.3, y + 0.05, 0.42], [0.3, y + 0.05, 0.72], [0, y + 0.14, 0.72], page, [0, 1, 0]);
  // the wings: swept up and back from the shoulders, feathered in steps
  for (const sg of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const z0 = 0.2 - k * 0.22, z1 = z0 - 0.3;
      const top = y + 1.55 - k * 0.12;
      b.quad([sg * 0.22, y + 0.75, z0], [sg * 0.3, top, z0 - 0.2], [sg * 0.33, top - 0.35, z1 - 0.15], [sg * 0.24, y + 0.72, z1], k % 2 ? bronze : dark, [sg, 0.2, 0]);
    }
  }
  // the tail, curling up
  b.rod([0, y + 0.6, -0.55], [0, y + 0.45, -0.85], 0.035, dark);
  b.rod([0, y + 0.45, -0.85], [0, y + 0.85, -1.0], 0.035, dark);
  b.box(-0.06, y + 0.82, -1.05, 0.06, y + 0.95, -0.95, dark);
}

/** the column a lion stands on over the rooftops: granite shaft, a capital, a stepped base; top at y = h */
export function modelColumn(b, h) {
  const granite = col('#8f8a86'), stone = col('#e6dcc7');
  b.box(-2.2, 0, -2.2, 2.2, 0.6, 2.2, shade(stone, 0.85));
  b.box(-1.7, 0.6, -1.7, 1.7, 1.4, 1.7, stone);
  b.cyl(0, 0, 1.4, h - 2.2, 0.95, 0.8, 12, granite);
  b.cyl(0, 0, h - 2.2, h - 1.0, 0.85, 1.2, 12, stone); // the capital
  b.box(-1.3, h - 1.0, -1.3, 1.3, h, 1.3, shade(stone, 1.05)); // its abacus
}

/** a region lion's boat: a little crimson barge with gilt rails, moored with a
 * lantern at the stern and a pennant at the bow; its deck at y = BOAT_DECK, waterline 0 */
export function modelLionBoat(b) {
  const red = col('#8e1c22'), gold = col('#d8ac3e'), deck = col('#b48a5a'), dark = col('#2a1c14'), white = col('#efe6d2');
  const HL = 3.4, HW = 1.35, D = BOAT_DECK;
  // the hull: a flat-bottomed box with raked ends
  b.box(-HW, -0.5, -HL + 0.6, HW, D, HL - 0.6, red, { top: deck, sideBottom: dark });
  for (const sg of [-1, 1]) {
    const z0 = sg * (HL - 0.6), z1 = sg * HL;
    b.quad([-HW, D, z0], [HW, D, z0], [HW * 0.6, D + 0.15, z1], [-HW * 0.6, D + 0.15, z1], deck, [0, 1, 0]);
    b.quad([-HW, -0.5, z0], [HW, -0.5, z0], [HW * 0.6, D + 0.15, z1], [-HW * 0.6, D + 0.15, z1], red, [0, -0.3, sg]);
    b.quad([sg * HW, -0.5, -HL + 0.6], [sg * HW, -0.5, HL - 0.6], [sg * HW, D, HL - 0.6], [sg * HW, D, -HL + 0.6], red, [sg, 0, 0]);
  }
  // gilt rails along the sides and a gold band at the waterline
  for (const sg of [-1, 1]) {
    b.box(sg * HW - 0.07, D, -HL + 0.7, sg * HW + 0.07, D + 0.45, HL - 0.7, gold);
    b.box(sg * HW - 0.03, 0.05, -HL + 0.6, sg * HW + 0.03, 0.2, HL - 0.6, gold);
  }
  // a lantern on a pole at the stern
  b.rod([0, D, -HL + 0.9], [0, D + 2.6, -HL + 0.9], 0.06, dark);
  b.box(-0.22, D + 2.3, -HL + 0.68, 0.22, D + 2.85, -HL + 1.12, col('#ffd98a'));
  b.box(-0.27, D + 2.85, -HL + 0.63, 0.27, D + 2.95, -HL + 1.17, dark);
  // a pennant at the bow
  b.rod([0, D + 0.1, HL - 0.5], [0, D + 2.2, HL - 0.5], 0.04, dark);
  b.quad([0, D + 2.2, HL - 0.5], [0, D + 1.7, HL - 0.5], [0, D + 1.95, HL + 0.6], [0, D + 1.95, HL + 0.6], gold, [1, 0, 0]);
  b.box(-0.6, D, -0.6, 0.6, D + 0.1, 0.6, white); // where the plinth stands
}

/** a canal lion's raft: small enough to leave the canal passable, planked, with a gilt
 * edge, a lantern on a post and a little plinth; its deck at y = RAFT_DECK, waterline 0 */
export function modelLionRaft(b) {
  const plank = col('#a07a4e'), gold = col('#d8ac3e'), dark = col('#2a1c14'), red = col('#8e1c22'), white = col('#efe6d2');
  const HL = 1.3, HW = 0.95, D = RAFT_DECK;
  b.box(-HW, -0.25, -HL, HW, D, HL, shade(plank, 0.8), { top: plank, sideBottom: dark });
  for (let z = -HL + 0.32; z < HL; z += 0.32) b.box(-HW, D, z, HW, D + 0.01, z + 0.03, shade(plank, 0.7));
  for (const sg of [-1, 1]) {
    b.box(sg * HW - 0.06, D, -HL, sg * HW + 0.06, D + 0.12, HL, gold);
    b.box(-HW, D, sg * HL - 0.06, HW, D + 0.12, sg * HL + 0.06, gold);
    b.box(sg * HW - 0.04, -0.15, -HL, sg * HW + 0.04, 0.05, HL, red); // a red band at the waterline
  }
  b.rod([HW - 0.2, D, -HL + 0.2], [HW - 0.2, D + 1.7, -HL + 0.2], 0.04, dark);
  b.box(HW - 0.36, D + 1.45, -HL + 0.04, HW - 0.04, D + 1.8, -HL + 0.36, col('#ffd98a'));
  b.box(-0.55, D, -0.55, 0.55, D + 0.1, 0.55, white); // where the plinth stands
}

/** a stepped pedestal for the lions ashore: top at y = PED_H */
export function modelPedestal(b) {
  const stone = col('#e6dcc7'), dark = shade(stone, 0.82);
  b.box(-1.25, 0, -1.25, 1.25, 0.3, 1.25, dark);
  b.box(-1.05, 0.3, -1.05, 1.05, 0.6, 1.05, shade(stone, 0.92));
  b.box(-0.9, 0.6, -0.9, 0.9, PED_H, 0.9, stone);
}

// The core lions, the same in every world: one for each kind of region (on a
// moored off the nearest one), then three that need a particular boat
export const CORE = [
  { id: 'marsh', name: 'Salt-marsh lion', region: 'marsh' },
  { id: 'glassworks', name: 'Glassworks lion', region: 'glassworks' },
  { id: 'fishingTown', name: 'Fishing-town lion', region: 'fishingTown' },
  { id: 'paintedVillage', name: 'Painted-village lion', region: 'paintedVillage' },
  { id: 'lido', name: 'Beach lion', region: 'lido' },
  { id: 'arsenale', name: 'Shipyard lion', region: 'arsenale', how: 'aboard a little gilded boat in the flooded hold of the giant old ship in the nearest walled shipyard: steer in through the breach in its side' },
  { id: 'ruins', name: 'Ruins lion', region: 'ruins' },
  { id: 'fishFarms', name: 'Fish-farm lion', region: 'fishFarms' },
  { id: 'port', name: 'Harbour lion', region: 'port' },
  { id: 'riverLocks', name: 'River-lock lion', region: 'riverLocks' },
  { id: 'island', name: 'Hillside lion', need: 'duck', how: 'up on an island’s slope near the city: only a boat that can drive ashore reaches it' },
  { id: 'column', name: 'Column lion', need: 'seaplane', how: 'atop a tall column over the city’s rooftops: fly low past it in the seaplane' },
  { id: 'rio', name: 'Canal lion', need: 'gondola', how: 'up the narrowest canal near the start: it shows itself only to a gondolier' },
  // (newer places go on the end, so older saves that kept only a count still mean the same lions)
  { id: 'grandBridge', name: 'Bridge lion', region: 'grandBridge' },
  { id: 'deepTrench', name: 'Trench lion', region: 'deepTrench', need: 'minisub', how: 'at the bottom of the nearest deep trench, 70 m down by its diving station’s anchor: dive to it in a submarine' },
  { id: 'seaFortress', name: 'Fortress lion', region: 'seaFortress', how: 'aboard a little gilded boat in the inner harbour of the nearest sea fortress: in through the water gate between its towers' },
  { id: 'oreDock', name: 'Ore-dock lion', region: 'oreDock' },
];
for (const c of CORE) if (c.region && !c.how) c.how = `aboard a little gilded boat moored off the nearest ${REGIONS[c.region].label.toLowerCase()}`;
export const N_LIONS = CORE.length;
const BOAT_DECK = 0.6; // a region lion's boat: its deck over the water
const BOAT_R = 3; // what you bump into round it
const PED_H = 0.9; // the pedestal under a lion ashore
const RAFT_DECK = 0.35; // a canal lion's raft: its deck over the water
const RAFT_R = 1.6; // what you bump into round it
const LION_S = 1.4; // lions are a little larger than life, to be seen
const COLUMN_H = 44; // m: over the rooftops (canal fronts reach ~32 m)
const LEAD_R = 1040; // a rumour's circle, m (wide: a rumour's only a rough steer)
const CLUE_QUIET_MS = 120000; // no new clue for this long after a lion's found or a trail's dropped
const CHART = { rough: 160 }; // a rough chart's circle, m (and the light shows within 350 m)

/** what charts cost: see docs/play/activities.md (the time they save against the time to earn them) */
export function chartPrice(kind, bought) {
  const r5 = (v) => Math.round(v / 5) * 5;
  return kind === 'rough' ? r5(40 + 10 * bought) : r5(120 + 25 * bought);
}

// what each step of the collection brings (boats/paint.js keeps the paint locks)
/** bronze lions for the lion lantern on the stern (boats/paint.js) */
export const LANTERN_LIONS = 13;
export const MILESTONES = {
  3: 'Rose marble hull paint, and lions now glint from twice as far',
  6: 'Blown-glass trim, and the cartographer’s charts are a quarter off',
  9: 'The lion standard flag, and the minimap’s rim points to the nearest lion',
  [LANTERN_LIONS]: 'A lion lantern on your stern, lit after dark (Boats panel to take it off)',
};
const DIRS = ['north', 'north-west', 'west', 'south-west', 'south', 'south-east', 'east', 'north-east'];
const dirTo = (dx, dz) => DIRS[Math.round(((Math.atan2(dx, dz) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8];

export class Lions {
  /** hooks: { ui, audio, jobs, onFound(n), onAll() } */
  constructor(scene, material, hooks) {
    this.scene = scene;
    this.h = hooks;
    const b = new MeshBuilder(false);
    modelLion(b); // the fifteen: bronze lions, on grey stone
    this.geo = b.build();
    const lb = new MeshBuilder(false);
    modelLion(lb, true); // gold lions: found by luck, adrift anywhere
    this.luckGeo = lb.build();
    const gb = new MeshBuilder(false);
    modelLion(gb, 'silver');
    this.goldGeo = gb.build(); // (the silver lion's: `gold` is its old name, kept so saved progress carries on)
    const cb = new MeshBuilder(false);
    modelColumn(cb, COLUMN_H);
    this.columnGeo = cb.build();
    const pb = new MeshBuilder(false);
    modelLionBoat(pb);
    this.boatGeo = pb.build();
    const rb = new MeshBuilder(false);
    modelLionRaft(rb);
    this.raftGeo = rb.build();
    const sb = new MeshBuilder(false);
    modelPedestal(sb);
    this.pedGeo = sb.build();
    // a column of light over a charted lion, once you're near: the chart's promise kept
    this.beamGeo = new THREE.CylinderGeometry(1.4, 2.2, 90, 12, 1, true);
    this.beamGeo.translate(0, 45, 0);
    this.beamMat = new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    this.mat = material;
    this.group = new THREE.Group();
    scene.add(this.group);
    // a glint off the gilt now and then, to catch the eye of anyone passing
    this.glintMat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffe2a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    // and after dark a warm glow round every lion, seen from far off (and from the air)
    this.haloMat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffc860, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 });
    this.goldHaloMat = this.haloMat.clone();
    this.goldHaloMat.color.set(0xe4ecff); // (a cool silver shine)
    this.luckHaloMat = this.haloMat.clone();
    this.luckHaloMat.color.set(0xffd84a);
    this.luckList = []; // gold lions adrift right now (one at most)
    this.luckT = LUCK_FIRST[0] + Math.random() * (LUCK_FIRST[1] - LUCK_FIRST[0]);
    this.list = [];
    this.t = 0;
    this.night = 0;
    this.warned = new Set();
    this.lead = null; // what you're following: { id, x, z, r?, kind: 'exact' | 'area', label }
    this.quietUntil = 0; // (performance.now) no new clues before this: 2 min after a lion's found or a trail's dropped
    this.leads = new Map(); // rumours you've followed: lion id -> its area (circled on the maps)
    this.data = this._load();
  }

  // ---- saved: the core collection by id (for good), silver lions (`gold`) and charts bought (per world seed) ----
  _load() {
    let d;
    try { d = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch { d = null; }
    if (!d) {
      d = { core: [], gold: {}, charts: {}, bought: {} };
      // from an older save: as many core lions as you had (v2: a list; v1: twelve per seed, your best seed)
      try {
        let n = 0;
        const v2 = JSON.parse(localStorage.getItem(OLD_STORES[0]) || 'null');
        if (v2) { n = v2.core.length; d.gold = v2.gold || {}; }
        else {
          const old = JSON.parse(localStorage.getItem(OLD_STORES[1]) || '{}');
          n = old.__all ? 10 : Math.max(0, ...Object.entries(old).filter(([k]) => k !== '__all').map(([, v]) => v.length));
        }
        d.core = CORE.slice(0, Math.min(N_LIONS, n)).map((c) => c.id);
      } catch { /* none */ }
    }
    // (the gold figurehead took five gold lions once: noted, the first time this is loaded, for whoever had it)
    d.goldKept ??= (d.luck || 0) >= 5;
    return d;
  }

  // ---- cheats (Settings › Cheats) ----
  /** every core lion, and this world's silver one; true if that completes the collection just now */
  cheatAll() {
    const was = this.everFoundAll;
    this.data.core = CORE.map((c) => c.id);
    this.data.gold[this.seedKey] = true;
    this.lead = null; this.leads.clear();
    this._save();
    return !was;
  }

  /** a core lion you haven't got, one standing in this world if there is (null: none left) */
  cheatOne() {
    const left = CORE.filter((q) => !this.data.core.includes(q.id));
    const c = left.find((q) => this.list.some((l) => !l.gold && CORE[l.core] && CORE[l.core].id === q.id)) || left[0];
    if (!c) return null;
    this.data.core.push(c.id);
    if (this.lead && this.lead.id === c.id) this.lead = null;
    this.leads.delete(c.id);
    this._save();
    return c;
  }

  cheatGold() { this.data.gold[this.seedKey] = true; this._save(); }

  /** exact charts for every lion still to find in this world, free */
  cheatCharts() {
    let n = 0;
    for (const l of this.list) if (!this._got(l)) { this.charts[l.id] = 'exact'; n++; }
    this._save();
    return n;
  }

  /** forget the whole collection, silver lions and charts (Settings › Progress); then setup() again */
  reset() {
    try { for (const k of [STORE, ...OLD_STORES]) localStorage.removeItem(k); } catch { /* private mode */ }
    this.data = { core: [], gold: {}, charts: {}, bought: {} };
    this._save();
  }

  _save() {
    try { localStorage.setItem(STORE, JSON.stringify(this.data)); } catch { /* private mode */ }
  }

  /** a quay spot's lion put afloat: on a raft in the water just off it, hugging the wall so the canal stays passable */
  _afloat(sp) {
    const fx = Math.sin(sp.yaw), fz = Math.cos(sp.yaw);
    // which way the water is: along the lion's gaze, or (failing that) the other way
    let best = null;
    for (const sg of [1, -1]) {
      let peak = -Infinity, at = null;
      for (let t = 0.5; t <= 30; t += 0.25) {
        const x = sp.x + fx * t * sg, z = sp.z + fz * t * sg, d = sdfWorld(x, z);
        if (d > peak) { peak = d; at = [x, z, t]; }
        if (d >= RAFT_R + 0.4) { at = [x, z, t]; peak = d; break; }
      }
      if (peak > 0.6 && (!best || at[2] < best[2])) best = at;
    }
    if (!best) return { raft: true, afloat: true };
    return { x: best[0], z: best[1], raft: true, afloat: true };
  }

  /** spots moored boats must keep off: each lion's boat or raft, with room round it */
  get clearZones() {
    return this.list.filter((l) => l.afloat).map((l) => ({ x: l.x, z: l.z, r: (l.raft ? RAFT_R : BOAT_R) + 2.5 }));
  }

  /** hide this world's lions (call after the world is set up, with the start position) */
  setup(startX, startZ) {
    for (const l of this.list) this.group.remove(l.root);
    for (const l of this.luckList) this.group.remove(l.root);
    this.luckList = [];
    this.seedKey = getSeed().toString(16);
    const spots = placeLions(startX, startZ, 14);
    const used = new Set();
    const take = (pick) => { const s = pick(spots.filter((p) => !used.has(p.id))); if (s) used.add(s.id); return s; };
    const lions = [];
    const idx = (id) => CORE.findIndex((c) => c.id === id);
    // the region lions: aboard little boats moored off the nearest region of each kind (the trench's on its floor)
    for (const c of CORE) {
      if (!c.region) continue;
      const at = this._regionSpot(c.region, startX, startZ);
      if (at) lions.push({ ...at, id: c.id, core: idx(c.id), afloat: !at.deep });
    }
    // the gondola's lion: the narrowest canal among the fondamenta spots
    const rio = take((c) => c.slice().sort((a, b) => a.hw - b.hw)[0]);
    // the column: the farthest spot out (it's seen from far off anyway)
    const colSpot = take((c) => c.slice().sort((a, b) => b.r - a.r)[0]);
    // the island lion: up the slope of the nearest island big enough
    const isl = this._island(startX, startZ);
    if (isl) lions.push({ id: 'island', core: idx('island'), x: isl.x, z: isl.z, y: isl.y, yaw: isl.yaw, island: true });
    else { const sp = take((c) => c[0]); if (sp) lions.push({ ...sp, ...this._afloat(sp), core: idx('island') }); } // (no island near: on a raft in a canal instead)
    if (colSpot) lions.push({ ...colSpot, core: idx('column'), column: true, y: SLAB_TOP + COLUMN_H });
    if (rio) lions.push({ ...rio, ...this._afloat(rio), core: idx('rio'), rio: true });
    // this world's silver lion: anywhere in the world, not just round the start: a quay 1.2-5 km off in a
    // direction the seed picks (the same spot every visit); failing a city there, another bearing; at worst near the start
    // and of any bronze lion's kind, as the seed says: on a gilded boat off one of the fourteen regions, up an island's
    // slope (the duck boat's), atop a column (the seaplane's) or up a narrow canal (the gondola's); a kind that
    // can't be placed out there falls back to a raft by a quay
    const kind = this._forceSilver || CORE[Math.floor(hash(1, 2, 9144) * CORE.length) % CORE.length].id; // (_forceSilver: for testing)
    this._silverWant = kind;
    let silver = null;
    if (REGIONS[kind]) {
      // another region of that kind 1-10 km off (regions of a kind are few and far between), the seed picking
      // which; failing that, the far side of the one the bronze lion's moored by
      const [gx, gz] = toGrid(startX, startZ), mine = lions.find((l) => l.id === kind);
      const all = regionSpots(kind, gx, gz, 14);
      const near = (r) => { const [x, z] = toWorld(r.cx, r.cz); return mine && Math.hypot(x - mine.x, z - mine.z) < 2500 && r === all[0]; };
      const regs = all.filter((r) => { const [x, z] = toWorld(r.cx, r.cz), d = Math.hypot(x - startX, z - startZ); return d > 1000 && d < 10000 && !near(r); });
      const pick = (k) => regs[(Math.floor(hash(regs.length, 4, 9145) * regs.length) + k) % regs.length];
      for (let k = 0; k < regs.length && !silver; k++) {
        const at = this._regionSpot(kind, startX, startZ, [pick(k)]);
        if (at) silver = { ...at, id: `gold:${kind}:${Math.round(at.x)},${Math.round(at.z)}`, afloat: !at.deep, gold: true, kind };
      }
      if (!silver && all[0] && mine) {
        const at = this._regionSpot(kind, startX, startZ, [all[0]], { x: mine.x, z: mine.z, r: 250 });
        if (at) silver = { ...at, id: `gold:${kind}:${Math.round(at.x)},${Math.round(at.z)}`, afloat: !at.deep, gold: true, kind };
      }
    }
    for (let k = 0; k < 12 && !silver && !REGIONS[kind]; k++) {
      const a = hash(k, 3, 9141) * Math.PI * 2, d = 1200 + hash(k, 5, 9142) * 3800;
      const fx = startX + Math.sin(a) * d, fz = startZ + Math.cos(a) * d;
      if (kind === 'rio') {
        const far = placeLions(fx, fz, 6);
        if (!far.length) continue;
        const sp = far.slice().sort((p, q) => p.hw - q.hw)[0];
        silver = { ...sp, ...this._afloat(sp), id: `gold:${sp.id}`, rio: true, gold: true, kind };
        continue;
      }
      if (kind === 'island') {
        const at = this._island(fx, fz);
        if (at && (!isl || Math.hypot(at.x - isl.x, at.z - isl.z) > 120)) silver = { id: `gold:isle:${Math.round(at.x)},${Math.round(at.z)}`, x: at.x, z: at.z, y: at.y, yaw: at.yaw, island: true, gold: true, kind };
        continue;
      }
      const far = placeLions(fx, fz, 3);
      if (!far.length) continue;
      const sp = far[Math.floor(hash(k, 7, 9143) * far.length) % far.length];
      silver = kind === 'column'
        ? { ...sp, id: `gold:${sp.id}`, column: true, y: SLAB_TOP + COLUMN_H, gold: true, kind }
        : { ...sp, ...this._afloat(sp), id: `gold:${sp.id}`, gold: true, kind: 'raft' };
    }
    if (!silver) {
      for (let k = 0; k < 12 && !silver; k++) { // (the raft, if the chosen kind found no place)
        const a = hash(k, 3, 9141) * Math.PI * 2, d = 1200 + hash(k, 5, 9142) * 3800;
        const far = placeLions(startX + Math.sin(a) * d, startZ + Math.cos(a) * d, 3);
        if (far.length) { const sp = far[Math.floor(hash(k, 7, 9143) * far.length) % far.length]; silver = { ...sp, ...this._afloat(sp), id: `gold:${sp.id}`, gold: true, kind: 'raft' }; }
      }
    }
    if (!silver) {
      const rest = spots.filter((p) => !used.has(p.id));
      const sp = rest.length ? rest[Math.floor(hash(rest.length, 7, 9140) * rest.length) % rest.length] : null;
      if (sp) silver = { ...sp, ...this._afloat(sp), id: `gold:${sp.id}`, gold: true, kind: 'raft' };
    }
    if (silver) lions.push(silver);
    this.list = lions.filter((l) => l && l.x != null).map((p) => {
      const root = new THREE.Group();
      const y = p.y ?? SLAB_TOP;
      root.position.set(p.x, p.column ? SLAB_TOP : p.afloat ? TIDE.h : y, p.z);
      root.rotation.y = p.yaw;
      // what it stands on: its boat, its raft, or (the island's) a pedestal
      const under = p.column ? this.columnGeo : p.raft ? this.raftGeo : p.afloat ? this.boatGeo : this.pedGeo;
      const c = new THREE.Mesh(under, this.mat);
      c.castShadow = true;
      root.add(c);
      const base = p.column ? COLUMN_H : p.raft ? RAFT_DECK : p.afloat ? BOAT_DECK : PED_H;
      const mesh = new THREE.Mesh(p.gold ? this.goldGeo : this.geo, this.mat);
      mesh.castShadow = true;
      mesh.position.y = base;
      mesh.scale.setScalar(p.raft ? 0.85 : p.afloat ? 1.15 : LION_S); // (afloat it's smaller: the boat's only so big)
      root.add(mesh);
      const glint = new THREE.Sprite(this.glintMat.clone());
      glint.position.set(0, 3.2, 0.3);
      glint.scale.setScalar(0.01);
      mesh.add(glint);
      const halo = new THREE.Sprite(p.gold ? this.goldHaloMat : this.haloMat);
      halo.position.set(0, 2.4, 0);
      halo.scale.setScalar(p.column ? 16 : 11);
      mesh.add(halo);
      const beam = p.column ? null : new THREE.Mesh(this.beamGeo, this.beamMat);
      if (beam) { beam.visible = false; root.add(beam); }
      this.group.add(root);
      const wy = (p.column ? SLAB_TOP : p.afloat ? 0 : y) + base + 2.6;
      return { ...p, root, mesh, glint, halo, beam, wy, phase: hash(p.x | 0, p.z | 0, 9102) * 6 };
    });
    this.warned.clear();
    this.lead = null;
    this.leads.clear();
    this.charts = this.data.charts[this.seedKey] || (this.data.charts[this.seedKey] = {});
  }

  /** a mooring for a region's lion boat: in the water just off the nearest region of this kind, broadside to it */
  _regionSpot(kind, sx, sz, regs = null, avoid = null) {
    const [gx, gz] = toGrid(sx, sz);
    for (const reg of regs || regionSpots(kind, gx, gz).slice(0, 3)) {
      if (reg.K.lionSpot) {
        // a place's own spot: afloat (the shipyard giant's flooded hold, in through the breach), the boat moored
        // there; or, in a place with no shore (the deep trench), on the floor far down on a pedestal, which only
        // a submarine reaches, the arrow and the charts leading to the spot over it, by the diving station
        const m = reg.K.lionSpot(reg), [x, z] = toWorld(m.g[0], m.g[1]);
        if (avoid && Math.hypot(x - avoid.x, z - avoid.z) < avoid.r) continue;
        if (reg.K.lionAfloat) return { x, z, yaw: m.yaw, where: reg.name };
        return { x, z, y: -seabedDepth(x, z) - 0.2, yaw: hash(x | 0, z | 0, 9147) * 6.28, deep: true, where: reg.name };
      }
      const cands = reg.K.spots(reg).slice();
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2, d = (reg.town || reg.ext * 0.5) + 120;
        cands.push({ g: [reg.cx + Math.cos(a) * d, reg.cz + Math.sin(a) * d], look: [reg.cx, reg.cz] });
      }
      // from each viewing spot, in toward what it looks at, until the shore is near
      for (const c of cands) {
        let [x, z] = toWorld(c.g[0], c.g[1]);
        const [lx, lz] = toWorld(c.look[0], c.look[1]);
        if (sdfWorld(x, z) < 8) continue;
        const L = Math.hypot(lx - x, lz - z) || 1, ux = (lx - x) / L, uz = (lz - z) / L;
        for (let t = 0; t < L; t += 2) {
          const d = sdfWorld(x + ux * t, z + uz * t);
          if (d < 7) {
            if (d < 4) break; // straight onto land: no room to moor
            if (avoid && Math.hypot(x + ux * t - avoid.x, z + uz * t - avoid.z) < avoid.r) break; // (too near that one)
            return { x: x + ux * t, z: z + uz * t, yaw: Math.atan2(-ux, -uz), where: reg.name };
          }
        }
      }
    }
    return null;
  }

  /** a spot up the slope of the nearest big island, facing the start (null: none near enough) */
  _island(sx, sz) {
    const [gx, gz] = toGrid(sx, sz);
    const I0 = Math.floor(gx / IG), J0 = Math.floor(gz / IG);
    let best = null;
    for (let a = -11; a <= 11; a++) for (let b = -11; b <= 11; b++) {
      const isl = islandAt(I0 + a, J0 + b);
      if (!isl || (isl.kind !== 'medium' && isl.kind !== 'large')) continue;
      const d = Math.hypot(isl.cx - gx, isl.cz - gz);
      if (d < 250 || (best && d >= best.d)) continue;
      best = { d, isl };
    }
    if (!best) return null;
    // up the slope on the side facing the start, a few metres above the beach (where wheels can reach)
    const { isl } = best, a = Math.atan2(gx - isl.cx, gz - isl.cz);
    for (let r = isl.R * 1.1; r > 2; r -= 1.5) {
      const qx = isl.cx + Math.sin(a) * r, qz = isl.cz + Math.cos(a) * r, h = islandHeight(isl, qx, qz);
      if (h < 3.5) continue;
      const [x, z] = toWorld(qx, qz);
      return { x, z, y: h, yaw: a };
    }
    return null;
  }

  _got(l) {
    if (this.practiceGot && this.practiceGot.has(l.id)) return true; // (found on the guided voyage: for this visit only)
    return l.gold ? !!this.data.gold[this.seedKey] : this.data.core.includes(CORE[l.core].id);
  }

  /** core lions in your collection (of N_LIONS) */
  get count() { return this.data.core.length; }
  get total() { return N_LIONS; }
  /** this world's silver lion found? and how many worlds' silver lions in all */
  get goldHere() { return !!this.data.gold[this.seedKey]; }
  /** gold lions found (by luck, in any world) */
  get luckCount() { return this.data.luck || 0; }
  /** is the gold figurehead yours? (it used to take five gold lions: whoever had it then keeps it) */
  get goldFigure() { return this.luckCount >= GOLD_FIGURE || !!this.data.goldKept; }
  /** cheats: n gold lions, n more worlds' silver lions */
  cheatLuck(n) { if (n < 0) this.data.goldKept = false; this.data.luck = Math.max(0, (this.data.luck || 0) + n); this._save(); return this.data.luck; }
  /** cheat: lose one silver lion (this world's if you have it, else the last one found) */
  dropSilver() {
    const keys = Object.keys(this.data.gold);
    const k = this.data.gold[this.seedKey] ? this.seedKey : keys[keys.length - 1];
    if (!k) return null;
    delete this.data.gold[k]; this._save(); return k;
  }
  /** cheat: lose one bronze lion, at random: one that stands in this world, so you can go and find it again */
  dropBronze() {
    const c = this.data.core;
    if (!c.length) return null;
    const here = c.filter((id) => this.list.some((l) => !l.gold && CORE[l.core] && CORE[l.core].id === id));
    const pool = here.length ? here : c;
    const id = pool[Math.floor(Math.random() * pool.length)];
    c.splice(c.indexOf(id), 1);
    this._save();
    return CORE.find((q) => q.id === id) || { name: id };
  }
  cheatSilver(n) { let k = Object.keys(this.data.gold).length; for (let i = 0; i < n; i++) this.data.gold[`cheat-${k++}`] = true; this._save(); return this.goldCount; }
  /** where this world's silver lion is, in words */
  get silverHow() { return silverHow(this.silverKind); }
  /** how this world's silver lion is reached: 'raft', or a bronze lion's kind ('column', 'island', 'rio', a region) */
  get silverKind() { const l = this.list.find((q) => q.gold); return l ? l.kind || 'raft' : 'raft'; }
  get goldCount() { return Object.keys(this.data.gold).length; }
  /** every core lion collected (the paint shop's rewards) */
  get everFoundAll() { return this.data.core.length >= N_LIONS; }

  /** the cabinet's list: each core lion (name, got, the boat it needs) */
  /** the seeds (worlds) whose silver lion you've found, as hex codes */
  get goldSeeds() { return Object.keys(this.data.gold).filter((k) => /^[0-9a-f]+$/.test(k)); }

  get collection() {
    return CORE.map((c) => ({ ...c, got: this.data.core.includes(c.id), here: this.list.some((l) => l.core != null && CORE[l.core].id === c.id) }));
  }

  /** the nearest lion still to find here (optionally: one with no chart of the given kind yet) */
  // the one charts, hints, rumours and the rim arrow lead to: the nearest bronze lion still to find, and only when
  // the bronze are all found (charted isn't found), this world's silver one. Gold lions aren't led to: they're luck
  _nearest(px, pz, skip = null) {
    const left = this.list.filter((l) => !this._got(l)), bronze = left.filter((l) => !l.gold);
    let best = null;
    for (const l of bronze.length ? bronze : left) {
      if (skip && skip(l)) continue;
      const d = Math.hypot(l.x - px, l.z - pz);
      if (!best || d < best.d) best = { d, l };
    }
    return best;
  }

  /** the charted lion to go back to: the nearest of those whose turn it is (bronze first, as _nearest), with no new
   *  chart to buy, when you aren't on its trail already (a trail ends with a reload or its ✕, the chart stays) */
  chartedLead(px, pz) {
    const b = this._nearest(px, pz, (l) => !(this.charts && this.charts[l.id]));
    return b && !(this.lead && this.lead.id === b.l.id) ? this.chartLead(b.l, this.charts[b.l.id]) : null;
  }

  /** a hint: how far and which way to the nearest one not yet found */
  hint(px, pz) {
    const b = this._nearest(px, pz);
    return b ? { d: b.d, dir: dirTo(b.l.x - px, b.l.z - pz) } : null;
  }

  /** may a new clue (a rumour, a bottle's chart) come now? Not while you're following one, and not for two
   *  minutes after you find a lion or stop following (quietly: nothing says so) */
  get clueOk() {
    return !this.lead && performance.now() >= this.quietUntil;
  }

  _quiet() { this.quietUntil = performance.now() + CLUE_QUIET_MS; }

  /** a rumour about one (for passengers and the radio); null when they're all found, or while clues are quiet */
  rumour(px, pz) {
    if (!this.clueOk) return null;
    const b = this._nearest(px, pz);
    if (!b) return null;
    const l = b.l, d = Math.max(100, Math.round(b.d / 100) * 100), dir = dirTo(l.x - px, l.z - pz);
    const what = l.gold ? 'a silver lion' : 'a winged lion';
    const need = l.core != null ? ` They say it’s ${CORE[l.core].how}.` : l.gold ? ` They say it’s ${silverHow(l.kind)}.` : '';
    const lines = [
      `I swear I saw ${what} glinting, maybe ${d} m to the ${dir} of here.${need}`,
      `My grandmother always said ${what} watches the water, ${d} m or so ${dir}.${need}`,
      `Somewhere ${dir} of here, ${d} m perhaps: ${what}. Go and look!${need}`,
    ];
    // the lead: a wide circle somewhere round it (a rumour's vaguer than a chart)
    const a = Math.random() * Math.PI * 2, o = Math.random() * LEAD_R * 0.5;
    const lead = { id: l.id, x: l.x + Math.cos(a) * o, z: l.z + Math.sin(a) * o, r: LEAD_R, kind: 'area', label: l.gold ? 'A silver lion (rumour)' : 'A lion (rumour)' };
    return { text: lines[Math.floor(Math.random() * lines.length)], lead };
  }

  /** follow a lead: the arrow up top points to it (and an exact one gets the route line); area leads are circled on the maps */
  follow(lead, force = false) {
    if (!lead) return false;
    const l = this.list.find((q) => q.id === lead.id);
    if (!l || this._got(l)) { this.h.ui.toast('That lion’s already in your collection'); return false; }
    // one trail at a time: an old clue's Follow doesn't pull you off the one you're on (a chart you buy does)
    if (this.lead && this.lead.id !== lead.id && !force) {
      this.h.ui.toast(`🧭 You’re already following ${this.lead.label.replace(/^A /, 'a ')}. Drop it (✕ by the arrow) to follow another`, 3500);
      return false;
    }
    this.lead = lead;
    if (lead.kind === 'area' && !(this.charts && this.charts[lead.id])) this.leads.set(lead.id, lead);
    return true;
  }

  stopFollowing() {
    if (this.lead) this._quiet();
    this.lead = null;
  }

  /** a chart's circle round lion l (the same each time) */
  _chartArea(l) {
    const a = hash(l.x | 0, l.z | 0, 9120) * Math.PI * 2, o = hash(l.z | 0, l.x | 0, 9121) * CHART.rough * 0.55;
    return { x: l.x + Math.cos(a) * o, z: l.z + Math.sin(a) * o, r: CHART.rough };
  }

  /** for the arrow up top: distance and bearing (relative to the heading) to what you're following */
  nav(px, pz, heading) {
    const L = this.lead;
    if (!L) return null;
    const dx = L.x - px, dz = L.z - pz, d = Math.hypot(dx, dz);
    return { ...L, dist: d, bearing: Math.atan2(dx, dz) - heading, inside: L.kind === 'area' && d < L.r };
  }

  // ---- the cartographer ----
  get bought() { return this.data.bought[this.seedKey] || 0; }
  price(kind) {
    const p = chartPrice(kind, this.bought);
    return this.count >= 6 ? Math.round((p * 0.75) / 5) * 5 : p; // six lions: a quarter off
  }

  /** the lion a chart of this kind would show (nearest without one as good) */
  chartTarget(kind, px, pz) {
    const b = this._nearest(px, pz, (l) => this.charts[l.id] === 'exact' || (kind === 'rough' && this.charts[l.id] === 'rough'));
    return b && b.l;
  }

  /** mark a chart; free (a bottle's torn chart) or bought. Returns the lion or null */
  chart(kind, px, pz, bought = true, go = bought) {
    const l = this.chartTarget(kind, px, pz);
    if (!l) return null;
    this.charts[l.id] = kind;
    if (bought) this.data.bought[this.seedKey] = this.bought + 1;
    this._save();
    this.leads.delete(l.id); // (the chart's circle replaces a rumour's)
    // and off you go: an exact chart gets the arrow and the route, a rough one the arrow to its circle
    if (go) this.follow(this.chartLead(l, kind), true);
    return l;
  }

  /** the lead a chart gives for lion l: an exact chart the lion itself, a rough one its circle */
  chartLead(l, kind) {
    const label = l.gold ? 'The silver lion' : CORE[l.core].name;
    return kind === 'exact' ? { id: l.id, x: l.x, z: l.z, kind: 'exact', label } : { id: l.id, ...this._chartArea(l), kind: 'area', label: `${label} (rough chart)` };
  }

  /** map markers: charted lions, rough (an area) or exact (a pin), and the rumours you've followed (an area) */
  get markers() {
    const out = [];
    for (const [id, a] of this.leads) {
      const l = this.list.find((q) => q.id === id);
      if (l && !this._got(l) && !(this.charts && this.charts[id])) out.push({ x: a.x, z: a.z, r: a.r, kind: 'lionArea', gold: !!l.gold });
    }
    // nine lions: the minimap's rim points to the nearest one still to find
    if (this.count >= 9 && this._pp) {
      const b = this._nearest(this._pp.x, this._pp.z);
      if (b) out.push({ x: b.l.x, z: b.l.z, kind: 'lionArrow', gold: !!b.l.gold });
    }
    for (const l of this.list) {
      const c = this.charts && this.charts[l.id];
      if (!c || this._got(l)) continue;
      if (c === 'exact') out.push({ x: l.x, z: l.z, kind: 'lion', gold: !!l.gold });
      else out.push({ ...this._chartArea(l), kind: 'lionArea', gold: !!l.gold }); // (centred up to half its radius off the lion)
    }
    return out;
  }

  /** night 0..1: the halos */
  setNight(n) {
    const o = Math.max(0, Math.min(1, (n - 0.15) / 0.5));
    this.haloMat.opacity = o * 0.75;
    this.goldHaloMat.opacity = o * 0.9;
    this.luckHaloMat.opacity = o * 0.4; // (gold lions glow softer than the others: they're found by luck, not seen from miles off)
  }

  update(dt, player) {
    this.t += dt;
    this._pp = player;
    const py = player.lift || 0;
    this._luck(dt, player, py);
    const glintR = this.count >= 3 ? 180 : 90; // three lions: they glint from twice as far
    for (const l of this.list) {
      const d = Math.hypot(l.x - player.x, l.z - player.z);
      const got = this._got(l);
      // the lion's boat rides the tide, and it's solid: you're pushed off it (the seaplane flies over)
      if (l.afloat) {
        l.root.position.y = TIDE.h + Math.sin(this.t * 1.1 + l.phase) * 0.06;
        l.root.rotation.z = Math.sin(this.t * 0.9 + l.phase) * 0.03;
      }
      // the chart's light: a column over a charted lion still to find, once you're within 350 m
      if (l.beam) {
        const on = !got && !!((this.charts && this.charts[l.id]) || this.leads.has(l.id) || (this.lead && this.lead.id === l.id)) && d < 350;
        l.beam.visible = on;
        if (on) this.beamMat.opacity = 0.14 + 0.06 * Math.sin(this.t * 2.4);
      }
      if (l.afloat && py < 3) {
        const R = (l.raft ? RAFT_R : BOAT_R) + (player.beam || 2) * 0.5;
        if (d < R && d > 0.01) {
          const nx = (player.x - l.x) / d, nz = (player.z - l.z) / d, vn = player.vx * nx + player.vz * nz;
          player.x = l.x + nx * R; player.z = l.z + nz * R;
          if (vn < 0) { player.vx -= vn * nx * 1.3; player.vz -= vn * nz * 1.3; player.bump = Math.max(player.bump || 0, -vn); }
        }
      }
      // the glint: lions still to find within 90 m catch the light every few seconds
      const ph = (this.t + l.phase) % 4.5;
      const s = !got && d < glintR && ph < 0.5 ? Math.sin((ph / 0.5) * Math.PI) * Math.max(1.6, d * 0.03) : 0.01;
      l.glint.scale.setScalar(s);
      l.halo.visible = !got || l.gold; // collected ones go quiet (gold keeps its shine)
      // the halo keeps a size on screen far off, so a lion is seen from the air
      if (l.halo.visible && this.haloMat.opacity > 0) {
        const dc = Math.hypot(d, (player.lift || 0) + 2 - l.wy);
        // ...out to about a mile and a bit: fading from 1.2 km, gone by 1.8 km
        const fade = dc < 1200 ? 1 : Math.max(0, 1 - (dc - 1200) / 600);
        l.halo.scale.setScalar(Math.max(l.column ? 16 : 11, Math.min(dc, 1200) * 0.09) * fade);
        if (fade <= 0.02) l.halo.visible = false;
      }
      // driving by the foot of the column: say how it's reached (once each visit)
      if (l.column && !got && py < 20) {
        if (d < 45 && !this.warned.has(l.id)) {
          this.warned.add(l.id);
          this.h.ui.toast(`🦁 There’s a lion up on top of this column, ${COLUMN_H} m up! Only the seaplane gets to it: take off and fly low past the top`, 5500);
        } else if (d > 120) this.warned.delete(l.id);
        continue;
      }
      // over a trench's lion: say it's down at the bottom and wants a sub (once each visit)
      if (l.deep && !got && py > l.y + 18) { // (a sub's middle rides 2-12 m over the floor, the big one's highest)
        if (d < 45 && !this.warned.has(l.id)) {
          this.warned.add(l.id);
          const sub = player.type in SUBS;
          this.h.ui.toast(sub ? `🦁 There’s a lion at the bottom here, ${Math.round(-l.y)} m down! Dive deep (E) to reach it` : `🦁 There’s a lion down at the bottom of the trench, ${Math.round(-l.y)} m under you! Only a submarine gets to it: take one (Boats panel) and dive`, 5500);
        } else if (d > 120) this.warned.delete(l.id);
        continue;
      }
      if (got || d > (l.column ? 26 : l.raft ? 12 : l.afloat ? 20 : 16)) continue;
      if (l.column && Math.abs(py - (l.wy - 2)) > 22) continue; // fly past it, near the top
      if (l.afloat && py > 12) continue; // (fly down to it)
      if (l.island && !(player.type === 'duck' && py > 0.4)) { // ashore, beside it
        if (d < 60 && !this.warned.has(l.id)) { this.warned.add(l.id); this.h.ui.toast('🦁 A lion up on the island! You’ll need wheels to reach it: the duck boat drives ashore', 4200); }
        continue;
      }
      if (l.rio && player.type !== 'gondola') {
        if (!this.warned.has(l.id)) { this.warned.add(l.id); this.h.ui.toast('🦁 A lion… but it hides from motorboats. Only a gondolier gets close enough (V to the gondola)', 4200); }
        continue;
      }
      this._found(l);
    }
  }

  /** gold lions: wash one up now and then, bob it, glint it, let it go if it's left too long, and pick it up */
  _luck(dt, player, py) {
    if (!this.luckList.length && (this.luckT -= dt) <= 0) {
      this.luckT = LUCK_EVERY[0] + Math.random() * (LUCK_EVERY[1] - LUCK_EVERY[0]);
      for (let k = 0; k < 60; k++) {
        const a = Math.random() * Math.PI * 2, d = 220 + Math.random() * 430;
        const x = player.x + Math.sin(a) * d, z = player.z + Math.cos(a) * d, s = sdfWorld(x, z);
        if (s < 3.5 || s > 40) continue; // in the water, near a shore: washed up
        this._spawnLuck(x, z);
        break;
      }
    }
    for (const l of this.luckList.slice()) {
      l.life += dt;
      const d = Math.hypot(l.x - player.x, l.z - player.z);
      l.root.position.y = TIDE.h + Math.sin(this.t * 1.3 + l.phase) * 0.08;
      l.root.rotation.z = Math.sin(this.t * 0.9 + l.phase) * 0.05;
      l.root.rotation.y += dt * 0.05; // (turning slowly as it drifts)
      // a glint every couple of seconds, seen from far off; it's there to be spotted
      const g = Math.max(0, Math.sin(this.t * 2.6 + l.phase)) ** 8;
      l.glint.scale.setScalar(d < 420 ? 0.4 + g * 3.2 : 0.01);
      l.glint.material.opacity = Math.min(0.75, g * 1.1);
      if (d < 260 && !l.told) { l.told = true; this.h.ui.toast('✨ Something gold is glinting out on the water, not far off…', 4500); }
      if (l.life > LUCK_LIFE && d > 150) { this.group.remove(l.root); this.luckList.splice(this.luckList.indexOf(l), 1); continue; } // drifted off
      if (d < 12 && py < 12) {
        this.group.remove(l.root);
        this.luckList.splice(this.luckList.indexOf(l), 1);
        this.data.luck = (this.data.luck || 0) + 1;
        this._save();
        this.h.jobs.earn(250);
        this.h.audio.chime(3);
        this.h.audio.fanfare(true);
        const n = this.data.luck;
        this.h.ui.toast(`🌟 A gold lion! The rarest of all: ${n} gold lion${n > 1 ? 's' : ''} found · +€250${n === GOLD_FIGURE && !this.data.goldKept ? ' · the gold lion figurehead is yours (Boats panel)' : n < GOLD_FIGURE ? ` · ${GOLD_FIGURE - n} more for the gold figurehead` : ''}`, 7000);
        if (this.h.onChange) this.h.onChange();
      }
    }
  }

  /** now and then (one wash-up in five) the radio mentions it: only a rough direction, a wide stretch of
   *  water to search, no marker. The direction is fuzzed by up to 40 degrees */
  _luckRumour(x, z) {
    const radio = this.h.radio;
    if (!radio || Math.random() > 0.2) return;
    const P = this.h.player && this.h.player();
    if (!P) return;
    const a = Math.atan2(x - P.x, z - P.z) + (Math.random() - 0.5) * 1.4;
    const dirs = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
    // (as the big map draws it: +z is north, +x is west)
    const deg = ((Math.atan2(-Math.sin(a), Math.cos(a)) * 180) / Math.PI + 360) % 360;
    const dir = dirs[Math.round(deg / 45) % 8];
    const lines = [
      `A fisherman swears he saw something gold bobbing along a shore, somewhere off to the ${dir}. He wouldn’t say where.`,
      `Rumour on the quays: a glint of gold washed up somewhere ${dir} of here. Could be anything. Could be a lion.`,
      `Gulls making a fuss over something shiny along the shore, out to the ${dir}, they say. Worth a look, if you’ve the time.`,
    ];
    radio.say(lines[Math.floor(Math.random() * lines.length)]);
  }

  _spawnLuck(x, z) {
    const root = new THREE.Group();
    root.position.set(x, TIDE.h, z);
    root.rotation.y = Math.random() * Math.PI * 2;
    const c = new THREE.Mesh(this.raftGeo, this.mat);
    root.add(c);
    const mesh = new THREE.Mesh(this.luckGeo, this.mat);
    mesh.position.y = RAFT_DECK;
    mesh.scale.setScalar(0.8);
    mesh.castShadow = true;
    root.add(mesh);
    const glint = new THREE.Sprite(this.glintMat.clone());
    glint.position.set(0, 3.0, 0.3);
    glint.scale.setScalar(0.01);
    mesh.add(glint);
    const halo = new THREE.Sprite(this.luckHaloMat);
    halo.position.set(0, 2.4, 0);
    halo.scale.setScalar(8);
    mesh.add(halo);
    this.group.add(root);
    this.luckList.push({ x, z, root, mesh, glint, halo, life: 0, phase: Math.random() * 6, told: false });
    this._luckRumour(x, z);
  }

  /** cheat/test: wash a gold lion up right here, d m ahead */
  spawnLuckNear(player, d = 40) { this._spawnLuck(player.x + Math.sin(player.heading) * d, player.z + Math.cos(player.heading) * d); }

  _found(l) {
    if (this.lead && this.lead.id === l.id) this.lead = null;
    this._quiet(); // (a breather before the next clue)
    this.leads.delete(l.id);
    if (this.h.practice && this.h.practice()) {
      // the guided voyage's world: a lion found here doesn't go in the collection (yours starts in your own world)
      this.practiceFinds = (this.practiceFinds || 0) + 1;
      (this.practiceGot ||= new Set()).add(l.id);
      this.h.audio.chime(3);
      this.h.ui.toast('🦁 Found one! In the practice world lions don’t count: your collection starts in your own world', 4200);
      return;
    }
    if (l.gold) this.data.gold[this.seedKey] = true;
    else if (!this.data.core.includes(CORE[l.core].id)) this.data.core.push(CORE[l.core].id);
    this._save();
    this.h.jobs.earn(l.gold ? 100 : 25);
    this.h.audio.chime(3);
    const n = this.count, N = N_LIONS;
    if (l.gold) {
      this.h.audio.fanfare(true);
      const sc = this.goldCount;
      this.h.ui.toast(`✨ This world’s silver lion! ${sc} silver lion${sc > 1 ? 's' : ''} in your collection · +€100${sc === SILVER_FIGURE ? ' · the silver lion figurehead is yours (Boats panel)' : sc < SILVER_FIGURE ? ` · ${SILVER_FIGURE - sc} more for the silver figurehead` : ''}`, 6000);
    } else if (n >= N) {
      this.h.audio.fanfare(true);
      this.h.ui.toast(`🦁 ${CORE[l.core].name}: all ${N} lions collected! Fireworks for you, a bronze lion on your bow (Boats panel to take it off), gold leaf and the winged lion flag`, 8000);
      if (this.h.onAll) this.h.onAll();
    } else if (MILESTONES[n]) {
      this.h.audio.fanfare(true);
      this.h.ui.toast(`🦁 ${CORE[l.core].name}! ${n} of ${N} · +€25. Unlocked: ${MILESTONES[n]}`, 6000);
    } else this.h.ui.toast(`🦁 ${CORE[l.core].name}! ${n} of ${N} in your collection · +€25`, 3600);
    if (this.h.onChange) this.h.onChange(); // (the Boats panel and the figurehead catch up at once)
    if (this.h.onFound) this.h.onFound(n);
  }
}
