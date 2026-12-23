// The AI traffic fleet: every boat here is one the player can drive too, in its
// own colours. Size decides where it may go:
//  - up to 10 m long and 2.5 m of beam: every canal and the open water
//  - the 22 m vaporetto: wide canals and open water only (wideOnly)
//  - sailboats (the mast), the 104 m freighter, the garbage barge and the 190 m cruise ship (all three drivable: B on a lake): open water only (lakeOnly)
//  - the rowed gondola keeps to the canals (canalOnly)
import { modelDinghy, modelSmallSkiff, modelRunabout, modelGondola, modelSailboat, modelBarge, modelOutboard, modelSeatedDriver, DINGHY_PALETTES, bakedRig } from './models.js';
import { modelTaxi, modelTopo, modelSpeedboat, modelService, modelVaporetto, modelBragozzo } from './workboats.js';
import { modelMarketBoat, modelRubbishBoat } from './cityBoats.js';
import { PLAYER_BOATS } from './playerBoats.js';
import { modelCruiseShip, CRUISE, cruiseGlow } from './cruiseShip.js';
import { modelGarbageBarge } from './garbageBarge.js';
import { hullMass, yawInertia } from '../physics/mass.js';

// Uniform scale composed onto the builder's placement (normals are unchanged).
function scaled(b, k, fn) {
  const pxf = b.xf, f = (p) => [p[0] * k, p[1] * k, p[2] * k];
  const pnxf = b.nxf;
  b.xf = pxf ? (p) => pxf(f(p)) : f;
  b.nxf = pnxf || ((n) => n);
  fn();
  b.xf = pxf;
  b.nxf = pnxf;
}
// hull (+ outboards) at the player's scale; the people stay life-size
function crewed(hullFn, sc = 1) {
  return (b) => {
    let info;
    scaled(b, sc, () => {
      info = hullFn(b);
      if (!info.noOutboard)
        for (const x of info.twin ? [-info.twin, info.twin] : [0])
          b.withPlacement(x, info.gunwale - 0.12, info.sternZ, 0, () => scaled(b, info.motorScale || 1, () => modelOutboard(b)));
    });
    if (info.hideDriver) return;
    const d = info.driver;
    b.withPlacement(d[0] * sc, d[1] * sc + (info.standing ? 0.45 : 0), d[2] * sc, 0, () => modelSeatedDriver(b));
  };
}
const dinghyHull = (pal) => (b) => { const info = modelDinghy(b, pal); return { ...info, driver: [0, info.seatY, -1.55] }; };
const SKIFF_PALS = [
  { bottom: '#28424f', side: '#e7e2d3', stripe: '#2f7fa8' },
  { bottom: '#3d2a1f', side: '#9fc6a4', stripe: '#f1ead8' },
];
const RUNABOUT_PALS = [
  { bottom: '#1a1a1a', side: '#1f4f7a', stripe: '#e9e4d6' },
  { bottom: '#232323', side: '#f0ebdd', stripe: '#1f6b5a' },
];

export const TRAFFIC_SPECS = {
  gondola: { canalOnly: true, L: 10.8, beam: 1.4, speed: 1.5, turn: 0.45, model: modelGondola, wake: false },
  taxi: { L: 9, beam: 2.4, speed: 5.0, turn: 0.8, model: crewed(modelTaxi), wake: true },
  topo: { L: 8, beam: 2.1, speed: 3.0, turn: 0.7, model: crewed(modelTopo), wake: true },
  // the timetabled working boats (life/schedule.js): out at their hours only
  market: { L: 8, beam: 2.1, speed: 2.4, turn: 0.7, model: crewed(modelMarketBoat), wake: true },
  rubbish: { L: 8.5, beam: 2.24, speed: 2.6, turn: 0.65, model: crewed(modelRubbishBoat), wake: true },
  speedboat: { L: 7, beam: 2.2, speed: 10.5, narrowSpeed: 5.5, turn: 1.1, wake: true, spray: true,
    model: (b) => { const i = modelSpeedboat(b); for (const d of [i.driver, i.passenger]) b.withPlacement(...d, 0, () => modelSeatedDriver(b)); } },
  police: { L: 9, beam: 2.4, speed: 8, narrowSpeed: 5, turn: 0.9, model: (b) => modelService(b, 'police'), wake: true, spray: true },
  ambulance: { L: 9, beam: 2.4, speed: 8.5, narrowSpeed: 5, turn: 0.9, model: (b) => modelService(b, 'ambulance'), wake: true, spray: true },
  vaporetto: { L: 22, beam: 4.1, speed: 4.2, turn: 0.32, model: modelVaporetto, wake: true, wideOnly: true },
  skiff1: { L: 2.3, beam: 0.9, speed: 6, narrowSpeed: 4, turn: 1.4, wake: true, spray: true, small: true, model: crewed((b) => modelSmallSkiff(b, SKIFF_PALS[0]), 0.695) },
  skiff2: { L: 2.3, beam: 0.9, speed: 5.5, narrowSpeed: 4, turn: 1.4, wake: true, spray: true, small: true, model: crewed((b) => modelSmallSkiff(b, SKIFF_PALS[1]), 0.695) },
  dinghy1: { L: 3.4, beam: 1.3, speed: 7, narrowSpeed: 4.5, turn: 1.2, wake: true, spray: true, small: true, model: crewed(dinghyHull(DINGHY_PALETTES[1]), 0.819) },
  dinghy2: { L: 3.4, beam: 1.3, speed: 6.5, narrowSpeed: 4.5, turn: 1.2, wake: true, spray: true, small: true, model: crewed(dinghyHull(DINGHY_PALETTES[2]), 0.819) },
  dinghy3: { L: 3.4, beam: 1.3, speed: 7.5, narrowSpeed: 4.5, turn: 1.2, wake: true, spray: true, small: true, model: crewed(dinghyHull(DINGHY_PALETTES[3]), 0.819) },
  runabout1: { L: 5.2, beam: 1.8, speed: 9.5, narrowSpeed: 5, turn: 1.0, wake: true, spray: true, model: crewed((b) => modelRunabout(b, RUNABOUT_PALS[0]), 0.889) },
  runabout2: { L: 5.2, beam: 1.8, speed: 9, narrowSpeed: 5, turn: 1.0, wake: true, spray: true, model: crewed((b) => modelRunabout(b, RUNABOUT_PALS[1]), 0.889) },
  // lake sailboats: the rig is baked with the boom out to +x (wind from the left);
  // traffic mirrors the boat so the sail always sits on the side away from the wind
  sailboat: { L: 7.2, beam: 2.5, speed: 4.2, turn: 0.5, wake: true, lakeOnly: true, sail: true,
    model: (b) => { const info = modelSailboat(b, { bottom: '#3a2a22', side: '#e9dfc9', stripe: '#7a2f2a' }); bakedRig(b, info, -0.75); b.withPlacement(-0.45, info.seatY, -2.4, 0, () => modelSeatedDriver(b)); } },
  // the fishing town's bragozzi under sail: only ever out round their own town (regions/fishingTown.js,
  // traffic.js _loopBoats), never in the general mix
  sailBragozzo1: { L: 11, beam: 3.1, speed: 3.4, turn: 0.35, wake: true, regionOnly: true, model: (b) => modelBragozzo(b, 0, true) },
  sailBragozzo2: { L: 11, beam: 3.1, speed: 3.0, turn: 0.35, wake: true, regionOnly: true, model: (b) => modelBragozzo(b, 1, true) },
  sailBragozzo3: { L: 11, beam: 3.1, speed: 3.6, turn: 0.35, wake: true, regionOnly: true, model: (b) => modelBragozzo(b, 2, true) },
  // the 104 m lake freighter (the player's barge model at 8x); rare, lakes only
  barge: { L: 104, beam: 37.2, speed: 9, turn: 0.07, model: modelBarge, scale: 8, wake: { life: 26, spread: 0.32, scale: 6, churn: 1 }, lakeOnly: true },
  // the 100 m garbage barge, crane and all, working the lakes like the freighter
  garbage: { L: 100, beam: 30, speed: 6, turn: 0.07, model: (b) => modelGarbageBarge(b, { crane: true }), wake: { life: 24, spread: 0.32, scale: 5.5, churn: 1 }, lakeOnly: true },
  // the 190 m cruise ship: rarer still, only on the roomiest lakes
  cruise: { ...CRUISE, speed: 6.5, turn: 0.04, model: modelCruiseShip, glow: cruiseGlow, wake: { life: 32, spread: 0.3, scale: 7.5, churn: 1 }, lakeOnly: true },
};

// Each traffic boat is a player boat underneath: it shares that boat's build
// (for its mass), helm response and grip.
const BASE = { sailBragozzo1: 'topo', sailBragozzo2: 'topo', sailBragozzo3: 'topo', market: 'topo', rubbish: 'topo', skiff1: 'skiff', skiff2: 'skiff', dinghy1: 'dinghy', dinghy2: 'dinghy', dinghy3: 'dinghy', runabout1: 'runabout', runabout2: 'runabout' };
for (const [k, s] of Object.entries(TRAFFIC_SPECS)) {
  s.base = PLAYER_BOATS[BASE[k] || k];
  s.mass = hullMass(s.L, s.beam, s.base.build ?? 1);
  s.inertia = yawInertia(s.mass, s.L, s.beam);
}

// spawn weights: [wide canals / open water, narrow canals] (the canal mix as before,
// plus the small boats and runabouts)
export const TRAFFIC_WEIGHTS = {
  gondola: [0.12, 0.38], taxi: [0.16, 0.08], topo: [0.1, 0.14], speedboat: [0.16, 0.04],
  market: [0.03, 0.04], rubbish: [0.03, 0.04], // scaled by the hour (life/schedule.js): 0 outside it
  police: [0.05, 0.03], ambulance: [0.03, 0.02], vaporetto: [0.13, 0],
  dinghy1: [0.06, 0.08], dinghy2: [0.06, 0.08], dinghy3: [0.06, 0.08],
  skiff1: [0.04, 0.06], skiff2: [0.04, 0.06],
  runabout1: [0.05, 0.02], runabout2: [0.05, 0.02],
};

// small enough to make the tight turn out of a boatshed into the canal
export const SHIPYARD_TYPES = Object.keys(TRAFFIC_SPECS).filter((k) => TRAFFIC_SPECS[k].small);
