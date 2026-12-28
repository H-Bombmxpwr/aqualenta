// Builds one grid cell: a city block with its quays, houses and bridges, or a stretch of open water with what stands
// in it (islands, regions, lighthouses). Also returns gameplay data: walk paths for pedestrians, pigeon spots, moored
// boats and static obstacles for collisions. The work is split by job in cell/: plan.js says what goes where, the
// others build it.
import { rngFrom } from '../core/rng.js';
import { slab } from './layout.js';
import { MeshBuilder } from './meshbuilder.js';
import { taxiStands, fruitStands } from '../missions/places.js';
import { buildIslands } from './islands.js';
import { buildGiants } from './giantIslands.js';
import { buildRegions, regionStyle } from './regions/index.js';
import { districtAt, isLandmark } from './districts/index.js';
import { fondamenta, bridgeOnEdge, grandPiazzaAt, campoSide } from './cell/plan.js';
import { building } from './cell/building.js';
import { pack } from './cell/pack.js';
import { buildBridge } from './cell/bridge.js';
import { buildGround } from './cell/ground.js';
import { buildFrontage } from './cell/frontage.js';
import { buildQuayside, hangLaundry } from './cell/quayside.js';
import { buildInterior } from './cell/interior.js';
import { buildOpenWater, canalMouth } from './cell/openWater.js';
import { taxiSign, fruitStand, placePoles } from './cell/props.js';

/**
 * One cell worked out in full, its geometry as plain arrays ready for the GPU:
 * { data: its gameplay data, parts: [{ key, attrs: { name: [array, itemSize, normalized] }, index, main, sphere, box }] } (cell/pack.js).
 * It touches nothing on the page, so the same code runs there and in the worker (cellWorker.js).
 */
export function cellParts(ci, cj, detail, paint = null) {
  const data = buildCell(ci, cj, detail, paint), parts = [];
  delete data.paint;
  for (const key of ['facade', 'plain', 'glow', 'terrain', 'cloth', 'afloat']) {
    const b = data[key];
    delete data[key]; // (the builder's own lists are done with: only the finished arrays go on)
    if (!b || b.empty) continue;
    // (the footings: what stands in the water reaches the seabed)
    const walls = key === 'facade', moves = key === 'cloth' || key === 'afloat';
    const { attrs, index, main, sphere, box, moved } = pack(b, { uv: walls || moves, footings: walls || key === 'plain' });
    if (walls) for (const f of data.fronts) { f.skin = moved(f.skin); f.skinEnd = moved(f.skinEnd); }
    if (moves) {
      // the washing's phase and hang, and what holds a pontoon fast, were put in the uvs (see emptyCell)
      const uv = attrs.uv[0], of = (k) => Float32Array.from({ length: uv.length / 2 }, (_, i) => uv[i * 2 + k]);
      delete attrs.uv;
      if (key === 'cloth') { attrs.aPh = [of(0), 1]; attrs.aHang = [of(1), 1]; } else attrs.aHeld = [of(1), 1];
    }
    parts.push({ key, attrs, index, main, sphere, box });
  }
  return { data, parts };
}

const emptyCell = (paint) => ({
  facade: new MeshBuilder(), plain: new MeshBuilder(), glow: new MeshBuilder(),
  terrain: new MeshBuilder(), // single-sided ground (island hills)
  cloth: new MeshBuilder(), // washing hung out to dry: sways in the wind (uv.y = how far below the line)
  afloat: new MeshBuilder(), // what floats on the tide: the docks' pontoons (uv.y = 1 where held fast instead)
  paint, fronts: [], // the coats of paint you've given its houses, and the houses you could (attractions/housePaint.js)
  walls: [], // its houses' outer walls, for what they hide (skyline.js)
  walkPaths: [], pigeonSpots: [], moored: [], obstacles: [], bridges: [], lights: [], lamps: [], cafes: [], parking: [], loaders: [], piers: [],
  navLights: [], // channel markers that light up after dark and in fog: { g, y, kind: 'red'|'green'|'amber' }
});

function buildCell(ci, cj, quality, paint) {
  const out = emptyCell(paint), rng = rngFrom(ci, cj, 9001);
  canalMouth(out, ci, cj);
  // the bridges on our left (axis 0, line ci) and bottom (axis 1, line cj) edges
  for (const axis of [0, 1]) {
    const bridge = bridgeOnEdge(axis, ci, cj);
    if (!bridge) continue;
    buildBridge(out, bridge, regionStyle(ci, cj) ? null : districtAt(ci, cj).K, quality);
    out.bridges.push(bridge);
    out.walkPaths.push({ type: 'bridge', bridge });
  }
  const sl = slab(ci, cj);
  if (sl) buildBlock(out, ci, cj, sl, rng, quality);
  else {
    buildOpenWater(out, ci, cj, rng);
    buildIslands(out, ci, cj, quality, building);
    buildGiants(out, ci, cj, quality, building);
    buildRegions(out, ci, cj, quality, building);
  }
  return out;
}

const NRM = [[-1, 0], [1, 0], [0, -1], [0, 1]]; // each side's outward normal

function buildBlock(out, ci, cj, sl, rng, quality) {
  const { x0, x1, z0, z1, sides } = sl;
  const piazza = grandPiazzaAt(ci, cj), town = regionStyle(ci, cj), district = town ? null : districtAt(ci, cj);
  // the block, as the builders in cell/ take it
  const B = {
    out, ci, cj, sl, rng, quality, x0, x1, z0, z1, sides, NRM,
    grng: rngFrom(ci, cj, 9777), // greenery: its own stream, so adding a tree never moves anything else
    town, // a block of one of the towns (regions/): its own colours, heights and set pieces
    look: district?.K || null, // or of one of the city's districts (districts/): how its houses, quays and canals are dressed
    landmark: !!district && isLandmark(district, ci, cj), // the district's landmark stands in it
    // is there a district of walled gardens on either bank of side s? (then nothing is strung across from house to house)
    gardenBy: [[ci - 1, cj], [ci + 1, cj], [ci, cj - 1], [ci, cj + 1]].map(([a, b]) => !!district && (district.K.walled || (!regionStyle(a, b) && districtAt(a, b).K.walled))),
    gardens: [[], [], [], []], // along each side, the stretches [from, to] with a walled garden and no house
    f: [0, 1, 2, 3].map((s) => fondamenta(ci, cj, s)), // the width of the quay on each side
    D: 10 + rng() * 4, // how deep its houses are
    piazza, pAlong: x1 - x0 >= z1 - z0 ? 0 : 1, // a grand piazza, and its long axis
    cSide: piazza ? -1 : campoSide(ci, cj), // the side a campo opens onto, or -1
    // the grid point on side s at u along it, d in from the slab's edge
    P: (s, u, d) => (s === 0 ? [x0 + d, u] : s === 1 ? [x1 - d, u] : s === 2 ? [u, z0 + d] : [u, z1 - d]),
  };
  buildGround(out.plain, sl);
  for (let s = 0; s < 4; s++) if (buildFrontage(B, s)) buildQuayside(B, s);
  for (const st of taxiStands(ci, cj)) taxiSign(out.plain, st);
  for (const st of fruitStands(ci, cj)) fruitStand(out.plain, st, ci, cj);
  hangLaundry(B);
  if (B.look && quality > 0) B.look.over(B, rngFrom(ci, cj, 9983));
  buildInterior(B);
  if (B.town) B.town.reg.K.buildBlock(out, B.town.reg, ci, cj, sl, rng, quality, building, B.f);
  if (sides.some((s) => s.major)) out.grand = true;
  placePoles(out);
}
