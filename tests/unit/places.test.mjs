// Every place and point of interest, held to a list: a change to how the city looks or how it's built must never lose
// one or move one (saved lions, ghosts, shared links and other players all count on them being where they were).
// Each part of a world is boiled down to a fingerprint. If one changes, the test says which part of which world.
// Only when a place is meant to move or be added: UPDATE_PLACES=1 npm test prints the new list to paste in below.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { setSeed, seedToHex } from '../../src/core/rng.js';
import { resetLayoutCache, findStart, slab, edgeOn, edgeHW, lighthouseCell } from '../../src/world/layout.js';
import { cellParts } from '../../src/world/cell.js';
import { nearestGrandCanal, nearestLake, nearestLighthouse, nearestBigIsland, nearestLandmark, nearestRegion } from '../../src/world/finder.js';
import { regionAt, KINDS } from '../../src/world/regions/index.js';
import { hugeIslandAt, islandAt } from '../../src/world/islandLayout.js';
import { taxiStands, fruitStands, bottles, viewpoints } from '../../src/missions/places.js';
import { Lions, CORE } from '../../src/missions/lions/index.js';
import { TROPHIES } from '../../src/missions/achievements.js';
import { PLAYER_BOATS } from '../../src/boats/playerBoats.js';

const SEEDS = [0x715b8c74, 0xe6d5c492, 0x12345678, 0xdeadbeef];
const HTML = readFileSync(join(import.meta.dirname, '../../index.html'), 'utf8');

// what there is to go to, to do and to drive. Adding to these is fine; losing one isn't.
const REGIONS = ['fishingTown', 'paintedVillage', 'glassworks', 'marsh', 'lido', 'arsenale', 'ruins', 'fishFarms', 'port',
  'riverLocks', 'grandBridge', 'deepTrench', 'seaFortress', 'oreDock'];
const TELEPORTS = ['grand', 'campo', 'cathedral', 'bridge', 'shipyard', 'lake', 'lighthouse', 'island', ...REGIONS];
const GAMES = ['bridgeKeeper', 'bungee', 'divingBell', 'gantryCrane', 'ghostLights', 'giantGuns', 'glassblowing', 'hangGlider',
  'housePaint', 'jetSki', 'liftNet', 'lockKeeper', 'marshPunt', 'trawler'];
const LIONS = ['marsh', 'glassworks', 'fishingTown', 'paintedVillage', 'lido', 'arsenale', 'ruins', 'fishFarms', 'port', 'riverLocks',
  'island', 'column', 'rio', 'grandBridge', 'deepTrench', 'seaFortress', 'oreDock'];
const N_TROPHIES = 56, N_BOATS = 40;

const FINGERPRINTS = {
  '715b8c74': { start: '967787545b1d', canals: '89b63193e43d', blocks: 'd62bce28c86f', regions: '39779a3f8080', islands: 'f09f86480217', lighthouses: 'f546924784bc', stands: '1f8b5cd1ee05', afloat: 'fe73e56fcfdd', solid: '0af009d308dc', quays: '5f29b7474f17', teleports: 'a3aa065acf83', lions: 'f79a9cdb070f' },
  e6d5c492: { start: 'd05cb36c255f', canals: 'ed7effbfc4f7', blocks: '5ef9755cf41e', regions: 'e7724aa58715', islands: '426522fbac3c', lighthouses: '12ca6bad4373', stands: '986a5f2bd411', afloat: '578ba777f8f6', solid: '7757e9f33442', quays: '23f8bb816c51', teleports: '7c017dc21e86', lions: '445ecaa68098' },
  12345678: { start: '176a21337999', canals: 'bdc4838f6903', blocks: 'd9038597e02a', regions: 'd7dba9dc4bd3', islands: '3b550f59093d', lighthouses: '50cd5c23bcc6', stands: '89ea103f1642', afloat: 'aa57cb3ba28e', solid: '57fe0805a332', quays: '55789607bfa7', teleports: '48c798653aa0', lions: '88908f3a0738' },
  deadbeef: { start: '2f631afcd9aa', canals: '3e2cd087e981', blocks: 'ba1ff23745a2', regions: '53dea202521f', islands: 'fe7870dde64d', lighthouses: '0f8a419071f0', stands: '2bc246132c42', afloat: 'f6433028e778', solid: '9612c10999fa', quays: 'c70a64fc3689', teleports: 'b46203fc1f73', lions: '04a0958332e3' },
};

const round = (k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 + 0 : v);
const print = (v) => createHash('sha1').update(JSON.stringify(v, round)).digest('hex').slice(0, 12);

/** the lions as the game places them, without a scene to stand in */
function lionsOf(start) {
  const L = Object.create(Lions.prototype), mat = new THREE.SpriteMaterial();
  Object.assign(L, { list: [], geos: {}, group: new THREE.Group(), data: { core: [], gold: {}, charts: {}, bought: {} }, glintMat: mat, haloMat: mat, silverHaloMat: mat, warned: new Set() });
  L.quay = { setup() {} }; // (the Lion Quay is a scene's; its place: nextLine.test.mjs)
  L.setup(start.x, start.z);
  return L.list.map((l) => [l.id, l.x, l.z, l.y ?? 0]);
}

/** one world's places, part by part */
function world(seed) {
  setSeed(seed);
  resetLayoutCache();
  const start = findStart(), out = { start, canals: [], blocks: [], regions: [], islands: [], lighthouses: [], stands: [], afloat: [], solid: [], quays: [] };
  for (let I = -4; I <= 4; I++) for (let J = -4; J <= 4; J++) {
    for (const r of regionAt(I, J)) out.regions.push([r.kind, r.cx, r.cz, r.ext, r.town, r.yaw]);
    const h = hugeIslandAt(I, J);
    if (h) out.islands.push([h.cx, h.cz, h.R]);
  }
  for (let i = -30; i <= 30; i++) for (let j = -30; j <= 30; j++) {
    const s = slab(i, j), isl = islandAt(i, j);
    out.canals.push(edgeOn(0, i, j) ? edgeHW(0, i, j) : 0, edgeOn(1, i, j) ? edgeHW(1, i, j) : 0);
    if (s) out.blocks.push([s.x0, s.x1, s.z0, s.z1]);
    if (isl) out.islands.push([isl.kind, isl.cx, isl.cz, isl.R]);
    if (lighthouseCell(i, j)) out.lighthouses.push([i, j]);
    out.stands.push(taxiStands(i, j).map((t) => t.water), fruitStands(i, j).map((t) => t.water), bottles(i, j), viewpoints(i, j).map((v) => [v.x, v.z]));
  }
  // round the start, and round each kind of region: what's tied up, what you'd hit, and what's on the quays
  const spots = [[0, 0, 7]];
  for (const k of REGIONS) {
    const at = nearestRegion(k, start.x, start.z);
    if (at) spots.push([Math.floor(at.region.cx / 72), Math.floor(at.region.cz / 72), 3]);
  }
  for (const [ci, cj, r] of spots) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
    const d = cellParts(ci + a, cj + b, 0).data;
    out.afloat.push(d.moored.map((m) => [m.type, m.g, m.dir]), d.navLights.map((l) => [l.g, l.kind]));
    out.solid.push(d.obstacles.map((o) => [o.g, o.r]));
    out.quays.push(d.bridges.map((q) => [q.axis, q.along, q.hs, q.clear]), d.parking.map((p) => [p.a, p.b]), d.piers, d.loaders, d.lights, d.landmark || 0, d.fronts.map((f) => f.id));
  }
  // where the Teleport menu sets you down
  out.teleports = [nearestGrandCanal(start.x, start.z), nearestLake(start.x, start.z), nearestLighthouse(start.x, start.z), nearestBigIsland(start.x, start.z),
    ...['campo', 'cathedral', 'bridge', 'shipyard'].map((k) => nearestLandmark(k, start.x, start.z)),
    ...REGIONS.map((k) => nearestRegion(k, start.x, start.z))].map((s) => s && [s.x, s.z, s.heading]);
  out.lions = lionsOf(start);
  return out;
}

test('nothing to visit, do, find or drive has gone', () => {
  const lost = (want, have, what) => assert.deepEqual(want.filter((k) => !have.includes(k)), [], `${what} missing`);
  lost(REGIONS, Object.keys(KINDS), 'regions');
  lost(TELEPORTS, [...HTML.matchAll(/data-tp="(\w+)"/g)].map((m) => m[1]), 'teleports');
  lost(GAMES, TROPHIES.map((t) => t.id), 'the games’ trophies');
  lost(LIONS, CORE.map((c) => c.id), 'lions');
  assert.ok(TROPHIES.length >= N_TROPHIES, `${TROPHIES.length} trophies`);
  assert.ok(Object.keys(PLAYER_BOATS).length >= N_BOATS, `${Object.keys(PLAYER_BOATS).length} boats`);
});

test('a block is the same to hit, walk on and moor at whatever the graphics setting: players in one world may each have their own', () => {
  setSeed(SEEDS[0]);
  resetLayoutCache();
  const spots = [[0, 0, 4], ...REGIONS.map((k) => nearestRegion(k, 0, 0)).filter(Boolean).map((s) => [Math.floor(s.region.cx / 72), Math.floor(s.region.cz / 72), 2])];
  // (all but where a house's walls lie in the mesh, which only the painter of this screen's copy looks at)
  const data = (a, b, detail) => { const d = cellParts(a, b, detail).data; for (const f of d.fronts) delete f.skin, delete f.skinEnd; return d; };
  for (const [ci, cj, r] of spots) for (let a = ci - r; a <= ci + r; a++) for (let b = cj - r; b <= cj + r; b++) {
    const low = data(a, b, 0);
    for (const detail of [1, 2]) assert.deepEqual(data(a, b, detail), low, `cell ${a},${b} differs at detail ${detail}`);
  }
});

test('every place in a world is where it always was', () => {
  const now = {};
  for (const s of SEEDS) {
    const w = world(s);
    assert.ok(w.lions.length >= LIONS.length, `${w.lions.length} lions in ${seedToHex(s)}`);
    assert.ok(w.teleports.every(Boolean), `a place the Teleport menu can't find in ${seedToHex(s)}`);
    now[seedToHex(s)] = Object.fromEntries(Object.entries(w).map(([k, v]) => [k, print(v)]));
  }
  if (process.env.UPDATE_PLACES) { console.log(JSON.stringify(now)); return; }
  assert.deepEqual(now, FINGERPRINTS);
});
