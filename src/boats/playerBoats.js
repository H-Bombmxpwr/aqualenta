// The boats the player can drive: model + handling.
// thrust m/s^2, quadDrag/linDrag set top speed (bigger boats are faster),
// latDrag = grip (lower drifts more), turn = yaw authority, hull = collision
// sample points (local x, z). Attitude: pitchHz/rollHz = natural frequency of
// the hull rocking, damp = damping ratio (lower = bouncier), trim/bank = how
// much the bow lifts and the hull leans into turns.
import { modelDinghy, modelSmallSkiff, modelRunabout, modelBarge, modelGondola, modelSailboat } from './models.js';
import { modelTaxi, modelTopo, modelSpeedboat, modelService, modelVaporetto } from './workboats.js';
import { buildYacht } from '../easter/yachtModel.js';
import { modelFanboat } from './fanboat.js';
import { modelHydrofoil } from './hydrofoil.js';
import { modelMarketBoat, modelRubbishBoat } from './cityBoats.js';
import { modelFireboat } from './fireboat.js';
import { modelDuckboat } from './duckboat.js';
import { modelSeaplane, SEAPLANE_HULL } from './seaplane.js';
import { modelSeaHeli, SEAHELI_HULL } from './seaHeli.js';
import { modelMilitaryHeli } from './militaryHeli.js';
import { modelMiniSub, modelTouristSub, modelMilitarySub, modelYellowSub } from './submarine.js';
import { modelGarbageBarge } from './garbageBarge.js';
import { modelCruiseShip, CRUISE, cruiseGlow } from './cruiseShip.js';
import { modelLiner, LINER, linerGlow } from './liner.js';
import { modelIronRunner, IRON, ironGlow } from './ironRunner.js';
import { modelFishingBoat, FISHING } from './fishingBoat.js';
import { modelTourBoat, TOUR } from './tourBoat.js';
import { modelGalleon, GALLEON, galleonGlow } from '../easter/galleon.js';
import { modelLifeboat, LIFEBOAT } from '../easter/lifeboat.js';
import { modelSteamboat, STEAMBOAT } from '../easter/steamboat.js';
import { modelCarrier, CARRIER, carrierGlow } from './carrierModel.js';
import { modelRocketPlane, modelLightning, JET } from './jet.js';
import { hullMass, yawInertia } from '../physics/mass.js';
import { VEHICLES } from '../attractions/vehicles.js';

const hullPts = (hl, hw) => [
  [0, hl], [hw * 0.58, hl * 0.72], [-hw * 0.58, hl * 0.72], [hw, hl * 0.2], [-hw, hl * 0.2],
  [hw * 0.95, -hl * 0.45], [-hw * 0.95, -hl * 0.45], [hw * 0.9, -hl], [-hw * 0.9, -hl],
];
const boxPts = (hl, hw) => [
  [0, hl], [hw * 0.8, hl * 0.9], [-hw * 0.8, hl * 0.9], [hw, hl * 0.6], [-hw, hl * 0.6], [hw, 0], [-hw, 0],
  [hw, -hl * 0.6], [-hw, -hl * 0.6], [hw, -hl], [-hw, -hl],
];

// quadratic drag for a top speed of v m/s (thrust T, linear drag l)
const dragFor = (v, T, l) => (T - l * v) / (v * v);

// top speeds: skiff ~35 kn, dinghy ~45 kn, runabout ~62 kn, barge (ship) 59 kn
export const PLAYER_BOATS = {
  // Sizes step up by 1.5x: skiff 2.3 m -> dinghy 3.4 m -> runabout 5.2 m.
  // Top speeds follow (27.5 -> 41 -> 62 kn) and handling gets a little heavier at each step.
  skiff: {
    name: 'Skiff',
    blurb: 'tiny and the sharpest: made for the narrow canals',
    model: (b) => modelSmallSkiff(b),
    // shown at 0.695x of the 3.3 m model: a 2.3 m skiff, ~27.5 kn, quick off the line
    scale: 0.695,
    thrust: 10, quadDrag: 0.04413, linDrag: 0.08, latDrag: 4.2, turn: 1.95, response: 10, speedDamp: 0.05, carve: 0.03,
    hull: hullPts(1.62 * 0.695, 0.66 * 0.695), halfBeam: 0.43, length: 2.29, camDist: 5.2, camHeight: 1.9,
    pitchHz: 1.5, rollHz: 1.7, damp: 0.32, trim: 1.1, bank: 1.15,
  },
  dinghy: {
    name: 'Dinghy',
    blurb: 'the in-between: quick, handy, at home anywhere',
    model: (b) => {
      const info = modelDinghy(b);
      // driver sits centred on the stern thwart
      return { ...info, driver: [0, info.seatY, -1.55], motorScale: 1 };
    },
    // shown at 0.819x of the 4.2 m model: a 3.4 m dinghy, ~40 kn
    scale: 0.819,
    // handles between the skiff and the runabout
    thrust: 10.38, quadDrag: 0.02198, linDrag: 0.05, latDrag: 3.0, turn: 1.45, response: 6.5, speedDamp: 0.18, carve: 0.07,
    hull: hullPts(2.05 * 0.819, 0.78 * 0.819), halfBeam: 0.64, length: 3.44, camDist: 6.2, camHeight: 2.1,
    pitchHz: 1.25, rollHz: 1.45, damp: 0.34, trim: 1, bank: 1,
    bounce: 0.6, bumpKeep: 1, // rubber fenders (its quirk)
  },
  runabout: {
    name: 'Runabout',
    blurb: 'bigger and fastest, but heavier in the turns',
    model: (b) => modelRunabout(b),
    // shown at 0.889x of the 5.8 m model: a 5.2 m runabout (the heaviest handling of the three)
    scale: 0.889,
    thrust: 14.26, quadDrag: 0.01272, linDrag: 0.04, latDrag: 1.7, turn: 0.95, response: 3.4,
    twinWake: 0.40, // a wake behind each of the two outboards
    hull: hullPts(2.9 * 0.889, 1.0 * 0.889), halfBeam: 0.87, length: 5.16, camDist: 8, camHeight: 2.8,
    pitchHz: 1.0, rollHz: 1.15, damp: 0.38, trim: 1.25, bank: 1.2,
    bumpKeep: 0.82, // knocks cost it more speed
  },
  gondola: {
    name: 'Gondola',
    blurb: 'rowed by a gondolier: slow, graceful, all vibes',
    model: (b) => {
      modelGondola(b);
      return {
        sternZ: -5.2, gunwale: 0.4, noOutboard: true, gondolier: true,
        sidePlate: [-1.4, 0.25, 2.0], // (the name on its sides, under the gunwale: the stern sweeps up to a point)
        driver: [0, 0.56, -4.2], passenger: [0, 0.15, -0.75], eye: [0, 2.25, -3.9],
      };
    },
    // ~4.5 kn top speed, unhurried response
    thrust: 0.6, quadDrag: 0.05, linDrag: 0.15, latDrag: 2.4, turn: 0.62, response: 1.6,
    hull: hullPts(5.3, 0.72), halfBeam: 0.72, length: 10.8, camDist: 12, camHeight: 3.6,
    pitchHz: 0.6, rollHz: 0.75, damp: 0.5, trim: 0.1, bank: 0.25,
    noEngine: true, spool: 0.5, build: 0.5, // light, flat-bottomed wood
    fareMult: 2, // the serenade: fares pay double
  },
  sailboat: {
    name: 'Sailboat',
    blurb: 'no engine: sail across the wind, not into it',
    model: (b) => {
      const info = modelSailboat(b);
      return {
        ...info, sternZ: -3.5, noOutboard: true, sail: true,
        driver: [-0.45, info.seatY, -2.6], passenger: [0.45, info.seatY, -1.6],
      };
    },
    // ~14 kn on a beam reach, crawling head to wind (see environment/wind.js)
    sail: true,
    thrust: 3.2, quadDrag: 0.05, linDrag: 0.08, latDrag: 2.6, turn: 0.95, response: 2.6, spool: 0.6, reverse: 0.12,
    hull: hullPts(3.6, 1.2), halfBeam: 1.2, length: 7.2, camDist: 15, camHeight: 5.5,
    pitchHz: 0.7, rollHz: 0.5, damp: 0.45, trim: 0.25, bank: 0.15,
    noEngine: true, build: 0.75,
  },
  barge: {
    lampMode: 'roof', // (the searchlight goes on the wheelhouse roof)
    name: 'Barge',
    blurb: 'a heavy motor barge for open water: surprisingly quick, slow to turn',
    model: (b) => modelBarge(b),
    // the 13 m model is shown at 8x: a 104 m lake freighter. Slow to get going
    // (low thrust, low drag) but it still reaches 59 kn given room.
    scale: 8,
    // heavy steering: slow to start a turn, slow to stop one, and it slides wide
    thrust: 0.91, quadDrag: 0.00087, linDrag: 0.0036, latDrag: 0.35, turn: 0.15, response: 0.32,
    spool: 0.22, coastDrag: 0.045, reverse: 1.6,
    hull: boxPts(52, 18.6), halfBeam: 18.6, length: 104, camDist: 120, camHeight: 40,
    heavy: true, // no spring pitch / roll: see PlayerBoat._attitude
    // a big slow diesel: about an octave and a half lower, darker, much louder, with sub-bass
    engineSound: { pitch: 0.35, tone: 0.3, gain: 2.4, rumble: 1 },
    pitchHz: 0.22, rollHz: 0.28, damp: 0.6, trim: 0.15, bank: 0.2,
    openWaterOnly: true,
  },  // ---- The working boats ----
  taxi: {
    name: 'Water taxi',
    blurb: 'varnished mahogany limousine: smooth, quick and steady',
    model: (b) => modelTaxi(b),
    // ~38 kn; a long keel: steady at speed, wide in the turns
    thrust: 7, linDrag: 0.04, quadDrag: dragFor(19.5, 7, 0.04), latDrag: 2.2, turn: 0.85, response: 2.6, speedDamp: 0.25,
    hull: hullPts(4.5, 1.2), halfBeam: 1.2, length: 9, camDist: 13, camHeight: 4.2,
    pitchHz: 0.85, rollHz: 0.9, damp: 0.42, trim: 0.8, bank: 0.7,
    fareMult: 1.5,
  },
  topo: {
    name: 'Topo',
    blurb: 'the cargo boat that keeps the city fed: sturdy, slow and unflappable',
    model: (b) => modelTopo(b, { cargo: false }),
    // ~22 kn with a full hold (see the cargo quirk)
    thrust: 4, linDrag: 0.05, quadDrag: dragFor(11.3, 4, 0.05), latDrag: 2.8, turn: 0.8, response: 2.2,
    hull: hullPts(4, 1.05), halfBeam: 1.05, length: 8, camDist: 12, camHeight: 4.4,
    pitchHz: 0.75, rollHz: 0.8, damp: 0.5, trim: 0.4, bank: 0.35,
    cargo: true, build: 1.25, // a stout working hull (and heavier again when loaded)
  },
  market: {
    name: 'Fruit boat',
    blurb: 'the market boat, heaped with fruit and vegetables under a striped awning: tie up by a quay and sell',
    model: (b) => modelMarketBoat(b),
    // ~16 kn: laden and in no hurry
    thrust: 3.2, linDrag: 0.05, quadDrag: dragFor(8.2, 3.2, 0.05), latDrag: 2.8, turn: 0.75, response: 2.0,
    hull: hullPts(4, 1.05), halfBeam: 1.05, length: 8, camDist: 12, camHeight: 4.4, build: 1.25,
    pitchHz: 0.75, rollHz: 0.8, damp: 0.5, trim: 0.35, bank: 0.3,
  },
  rubbish: {
    name: 'Rubbish boat',
    blurb: 'the city’s dawn round, white and green, with a skip amidships and a little grab crane on the foredeck',
    model: (b) => modelRubbishBoat(b, { crane: false }),
    // ~15 kn: a steady working hull
    thrust: 3.0, linDrag: 0.05, quadDrag: dragFor(7.7, 3.0, 0.05), latDrag: 2.9, turn: 0.72, response: 2.0,
    hull: hullPts(4.25, 1.12), halfBeam: 1.12, length: 8.5, camDist: 12.5, camHeight: 4.6, build: 1.3,
    pitchHz: 0.7, rollHz: 0.75, damp: 0.5, trim: 0.3, bank: 0.3,
  },
  speedboat: {
    name: 'Speedboat',
    blurb: 'a black-and-red offshore racer with no questions asked: 89 kn flat out',
    model: (b) => modelSpeedboat(b, 'runner'),
    // ~89 kn: strong acceleration; a deep-vee that grips and answers quickly
    thrust: 16.5, linDrag: 0.04, quadDrag: dragFor(45.7, 16.5, 0.04), latDrag: 2.3, turn: 1.15, response: 4.6, speedDamp: 0.3, carve: 0.09,
    hull: hullPts(3.5, 1.1), halfBeam: 1.1, length: 7, camDist: 11, camHeight: 3.4,
    pitchHz: 1.0, rollHz: 1.1, damp: 0.36, trim: 1.4, bank: 1.3,
  },
  police: {
    lampMode: 'roof', // (the searchlight goes on the wheelhouse roof)
    name: 'Polizia',
    blurb: 'the police launch: punchy, planted, and everyone makes way',
    model: (b) => modelService(b, 'police'),
    // ~50 kn
    thrust: 11, linDrag: 0.04, quadDrag: dragFor(25.7, 11, 0.04), latDrag: 2.6, turn: 1.0, response: 3.4,
    hull: hullPts(4.5, 1.23), halfBeam: 1.23, length: 9, camDist: 13, camHeight: 4.4, build: 1.1,
    pitchHz: 0.9, rollHz: 1.0, damp: 0.4, trim: 0.9, bank: 0.9,
  },
  ambulance: {
    lampMode: 'roof', // (the searchlight goes on the wheelhouse roof)
    name: 'Ambulanza',
    blurb: 'the water ambulance: answer emergency calls against the clock',
    model: (b) => modelService(b, 'ambulance'),
    // ~46 kn, a touch softer than the police boat
    thrust: 10.5, linDrag: 0.04, quadDrag: dragFor(23.7, 10.5, 0.04), latDrag: 2.4, turn: 0.95, response: 3.0,
    hull: hullPts(4.5, 1.23), halfBeam: 1.23, length: 9, camDist: 13, camHeight: 4.4, build: 1.1,
    pitchHz: 0.9, rollHz: 1.0, damp: 0.42, trim: 0.9, bank: 0.85,
  },
  fanboat: {
    name: 'Fan boat',
    blurb: 'a swamp airboat in canal-city lacquer: nothing under the water, so it slides and glides',
    model: (b) => modelFanboat(b),
    // ~38 kn. A flat bottom with no keel or rudder: the hull swings and the boat
    // keeps going where it was going (slide), the sideways speed bleeding off
    // slowly and bending round into the new heading (glide). It steers with air
    // rudders in the propeller's blast, so the throttle steers as much as speed does.
    thrust: 9.4, linDrag: 0.04, quadDrag: dragFor(19.5, 9.4, 0.04), latDrag: 0.38, turn: 1.6, response: 2.4, speedDamp: 0.12,
    slide: { glide: 0.42, keep: 0.8, grip: 1.1 }, airRudder: true, reverse: 0.18, spool: 0.8,
    hull: boxPts(2.8, 1.18), halfBeam: 1.18, length: 5.6, camDist: 9.5, camHeight: 3.6,
    pitchHz: 1.1, rollHz: 1.0, damp: 0.42, trim: 0.55, bank: -0.35, // flat: it leans out of a slide, not into it
    build: 0.8, shallowOK: true, // aluminium; skims over the shallows
    // an aircraft engine and an open propeller: loud, buzzing, high
    engineSound: { pitch: 1.25, tone: 1.6, gain: 1.35, prop: 1 },
  },
  vaporetto: {
    lampMode: 'roof', // (the searchlight goes on the wheelhouse roof)
    name: 'Vaporetto',
    blurb: 'the 22 m water bus: run its line, stop to stop on the timetable',
    model: (b) => modelVaporetto(b),
    // ~27 kn; long, but it answers the helm well enough for the wide canals and the lagoon
    thrust: 3.0, linDrag: 0.03, quadDrag: dragFor(13.9, 3.0, 0.03), latDrag: 1.4, turn: 0.6, response: 1.4, spool: 0.9,
    hull: boxPts(11, 2.05), halfBeam: 2.05, length: 22, camDist: 30, camHeight: 10,
    pitchHz: 0.45, rollHz: 0.5, damp: 0.55, trim: 0.2, bank: 0.2,
    engineSound: { pitch: 0.55, tone: 0.45, gain: 1.4, rumble: 0.5 },
    build: 1.6, // steel
  },
  hydrofoil: {
    name: 'Hydrofoil',
    blurb: 'boost it past 40 kn on open water and it lifts onto its foils and flies',
    model: (b) => modelHydrofoil(b),
    // ~37 kn in the water (~52 kn boosting); up on the foils (hydrofoil.js) the drag falls away: ~115 kn
    // nimble off the foils (quick helm, good grip); hydrofoil.js takes that away once it's flying
    thrust: 8, linDrag: 0.05, quadDrag: dragFor(19, 8, 0.05), latDrag: 2.8, turn: 1.2, response: 4.2, speedDamp: 0.3,
    hull: hullPts(4.2, 1.13), halfBeam: 1.13, length: 8.4, camDist: 12.5, camHeight: 4,
    pitchHz: 0.85, rollHz: 0.95, damp: 0.42, trim: 0.9, bank: 0.8,
    engineSound: { pitch: 1.15, tone: 1.1, gain: 1.1 },
    statTop: 59.2, // on the foils (the picker's speed bar)
  },
  fireboat: {
    lampMode: 'roof', // (the searchlight goes on the wheelhouse roof)
    name: 'Fireboat',
    blurb: 'the city’s fire launch: answer the fire calls and put them out with the water cannons',
    model: (b) => modelFireboat(b),
    // ~31 kn; heavy with pumps and water, steady
    thrust: 6, linDrag: 0.04, quadDrag: dragFor(16, 6, 0.04), latDrag: 2.6, turn: 0.8, response: 2.4,
    hull: hullPts(5.5, 1.43), halfBeam: 1.43, length: 11, camDist: 15, camHeight: 5.2, build: 1.4,
    pitchHz: 0.8, rollHz: 0.85, damp: 0.45, trim: 0.6, bank: 0.6,
    engineSound: { pitch: 0.75, tone: 0.7, gain: 1.3, rumble: 0.3 },
  },
  duck: {
    name: 'Duck boat',
    blurb: 'an amphibious tour bus: drive straight up an island’s beach and across the fields',
    model: (b) => modelDuckboat(b),
    // ~16 kn afloat, rolling about (low damping); about the same on land (duckboat.js)
    thrust: 3, linDrag: 0.06, quadDrag: dragFor(8.06, 3, 0.06), latDrag: 1.6, turn: 0.75, response: 1.8,
    hull: boxPts(4.6, 1.4), halfBeam: 1.4, length: 9.4, camDist: 13.5, camHeight: 5.2, build: 1.5,
    pitchHz: 0.6, rollHz: 0.6, damp: 0.55, trim: 0.25, bank: -0.12, calm: 0.4, // a heavy, beamy bus: it sits steady
    engineSound: { pitch: 0.6, tone: 0.55, gain: 1.3, rumble: 0.4 },
  },
  seaplane: {
    noFigurehead: true, // (the propeller is at the nose)
    name: 'Seaplane',
    blurb: 'taxi it about the lagoon, then take off (E) and fly anywhere: lands on open water only',
    model: (b) => modelSeaplane(b),
    // up to ~100 kn on the water, built gradually (take-off at 58 kn); up to 211 kn in the air (seaplane.js)
    thrust: 5.4, linDrag: 0.04, quadDrag: dragFor(51.4, 5.4, 0.04), spool: 0.55, latDrag: 1.6, turn: 0.9, response: 2.2,
    hull: SEAPLANE_HULL, halfBeam: 1.6, length: 9.6, camDist: 17, camHeight: 5.5, build: 0.7,
    pitchHz: 0.9, rollHz: 0.8, damp: 0.4, trim: 0.5, bank: 0.5,
    engineSound: { pitch: 1.3, tone: 1.5, gain: 1.3, prop: 1 },
  },
  heli: {
    figurehead: { at: [0, 2.1, 1.84], s: 0.4 }, // (no stem to stand on: the lion sits on top of the chin bubble)
    name: 'Sea helicopter',
    blurb: 'a light helicopter on two floats: lifts off anywhere (E), lands on water, quays, squares or roofs',
    model: (b) => modelSeaHeli(b),
    // only ~7 kn on the water (the rotor's downwash is all it has to push with), but it turns on the spot;
    // up to 189 kn in the air (seaHeli.js)
    thrust: 1.125, linDrag: 0.12, quadDrag: dragFor(3.6, 1.125, 0.12), spool: 0.75, // (a quarter quicker off the mark; same top speed)
    latDrag: 2.2, turn: 1.0, response: 2.0,
    hull: SEAHELI_HULL, halfBeam: 1.7, length: 8.6, camDist: 17, camHeight: 6, build: 0.6,
    pitchHz: 0.8, rollHz: 0.7, damp: 0.45, trim: 0.15, bank: 0.1,
    engineSound: { pitch: 0.75, tone: 0.9, gain: 1.35, prop: 1 },
  },
  // the submarines (submarine.js): E steps down surface -> periscope -> deep, as far as the seabed allows
  minisub: {
    figurehead: { at: [0, 1.7, -0.3], s: 0.3 }, // (on top of the tower, behind the hatch: the curved bow gave it nothing to stand on)
    name: 'Mini-sub',
    blurb: 'a two-seat submarine: periscope depth in the canals, dives deep out in the lagoon (E)',
    model: (b) => modelMiniSub(b),
    // ~30 kn on the surface, ~21 kn under (an electric motor: quick off the mark)
    thrust: 4, linDrag: 0.05, quadDrag: dragFor(15.45, 4, 0.05), spool: 0.8, latDrag: 2.2, turn: 1.1, response: 2.4,
    hull: hullPts(4, 1.0), halfBeam: 1.0, length: 8, camDist: 14, camHeight: 4, build: 1.3,
    pitchHz: 0.9, rollHz: 0.8, damp: 0.5, trim: 0.15, bank: 0.3,
    engineSound: { pitch: 0.55, tone: 0.35, gain: 0.8 },
  },
  tourist: {
    figurehead: { at: [0, 3.57, 4.0], s: 0.45 }, // (on the sail's cap, aft of the mast: still out at periscope depth)
    name: 'Tourist sub',
    blurb: 'twenty metres of portholes: dives in the wide canals and the lagoon, slow and steady (E)',
    model: (b) => modelTouristSub(b),
    // ~18 kn, on the surface, a little less under: built for the view, not the race
    thrust: 1.4, linDrag: 0.04, quadDrag: dragFor(9.3, 1.4, 0.04), spool: 0.5, latDrag: 1.8, turn: 0.55, response: 1.2,
    hull: hullPts(10, 1.8), halfBeam: 1.8, length: 20, camDist: 26, camHeight: 7, build: 1.3,
    pitchHz: 0.5, rollHz: 0.45, damp: 0.6, trim: 0.05, bank: 0.12,
    engineSound: { pitch: 0.4, tone: 0.3, gain: 1.0, rumble: 0.5 },
  },
};

// from the barge (B again): the garbage barge and its crane. Not in BOAT_ORDER.
PLAYER_BOATS.garbage = {
  lampMode: 'roof', // (the searchlight goes up on the bridge)
  name: 'Garbage barge',
  blurb: 'a lagoon scow with a crane: haul floating junk into the hold for pay',
  model: (b) => modelGarbageBarge(b),
  // 100 m, as big as the lake barge; ~18 kn, heavy and slow in the turns
  thrust: 0.9, linDrag: 0.01, quadDrag: dragFor(9.5, 0.9, 0.01), latDrag: 0.4, turn: 0.16, response: 0.36,
  spool: 0.25, coastDrag: 0.04, reverse: 0.8,
  hull: boxPts(50, 15), halfBeam: 15, length: 100, camDist: 115, camHeight: 38, build: 1.6,
  heavy: true, openWaterOnly: true,
  pitchHz: 0.3, rollHz: 0.35, damp: 0.6, trim: 0.15, bank: 0.2,
  engineSound: { pitch: 0.42, tone: 0.35, gain: 2, rumble: 0.9 },
};


// from the barge (B, after the garbage barge): the 190 m cruise ship, the same
// one that steams across the lakes as traffic. Not in BOAT_ORDER.
PLAYER_BOATS.cruise = {
  lampMode: 'roof', // (the searchlight goes up on the bridge)
  name: 'Cruise ship',
  blurb: 'a floating hotel: eight decks of cabins, two pools and a water slide',
  model: (b) => modelCruiseShip(b),
  glow: cruiseGlow, // lit windows after dark
  // ~22 kn flat out, slow to get there; turns like a city block
  thrust: 0.85, linDrag: 0.01, quadDrag: dragFor(11.5, 0.85, 0.01), latDrag: 0.3, turn: 0.1, response: 0.24,
  spool: 0.15, coastDrag: 0.03, reverse: 0.5,
  hull: boxPts(CRUISE.L / 2, CRUISE.beam / 2), halfBeam: CRUISE.beam / 2, length: CRUISE.L, camDist: 210, camHeight: 75, build: 1.4,
  heavy: true, openWaterOnly: true,
  pitchHz: 0.18, rollHz: 0.22, damp: 0.65, trim: 0.08, bank: 0.15,
  engineSound: { pitch: 0.32, tone: 0.28, gain: 2.3, rumble: 1 },
};

// hidden (L, then 2, on a big lake): the 228 m four-funnelled ocean liner, with a movie
// scene of its own (easter/maidenVoyage.js). Not in BOAT_ORDER or the menu.
PLAYER_BOATS.liner = {
  lampMode: 'roof', // (the searchlight goes up on the bridge)
  name: 'Ocean liner',
  blurb: '',
  model: (b) => modelLiner(b),
  glow: linerGlow, // lit windows after dark
  // ~25 kn flat out, a long time getting there
  thrust: 0.85, linDrag: 0.01, quadDrag: dragFor(13, 0.85, 0.01), latDrag: 0.3, turn: 0.09, response: 0.22,
  spool: 0.15, coastDrag: 0.03, reverse: 0.5,
  hull: boxPts(LINER.L / 2, LINER.beam / 2), halfBeam: LINER.beam / 2, length: LINER.L, camDist: 240, camHeight: 80, build: 1.4,
  heavy: true, openWaterOnly: true, hidden: true, noFish: true, // (too big to fish from, like the big ships)
  pitchHz: 0.18, rollHz: 0.22, damp: 0.65, trim: 0.08, bank: 0.15,
  engineSound: { pitch: 0.3, tone: 0.25, gain: 2.4, rumble: 1 },
};
// hidden (L, then 5, on a big lake): the Iron Runner, a 222 m lake ore carrier laden with iron ore, with a storm
// scene of its own (easter/ironStorm.js). Not in BOAT_ORDER or the menu.
PLAYER_BOATS.iron = {
  lampMode: 'roof', // (the searchlight goes up on the pilothouse)
  name: 'Iron Runner',
  blurb: '',
  model: (b) => modelIronRunner(b),
  glow: ironGlow, // lit windows after dark
  // ~14 kn flat out, deep laden: slow to get going and slower to stop
  thrust: 0.6, linDrag: 0.01, quadDrag: dragFor(7.5, 0.6, 0.01), latDrag: 0.3, turn: 0.08, response: 0.2,
  maxSpeed: 30 / 1.944,
  spool: 0.12, coastDrag: 0.025, reverse: 0.45,
  hull: boxPts(IRON.L / 2, IRON.beam / 2), halfBeam: IRON.beam / 2, length: IRON.L, camDist: 230, camHeight: 70, build: 1.4,
  heavy: true, openWaterOnly: true, hidden: true, noFish: true, // (too big to fish from, like the big ships)
  pitchHz: 0.16, rollHz: 0.2, damp: 0.7, trim: 0.04, bank: 0.12,
  engineSound: { pitch: 0.28, tone: 0.3, gain: 2.4, rumble: 1 },
};
// hidden (L, then 6, anywhere it fits): the fishing boat, an old wooden shark-fishing boat, with a shark scene of
// its own (easter/sharkAttack.js). Not in BOAT_ORDER or the menu.
PLAYER_BOATS.sharkboat = {
  lampMode: 'roof', // (the searchlight goes on the wheelhouse roof)
  name: 'Fishing boat',
  blurb: '',
  model: (b) => modelFishingBoat(b),
  // ~12 kn, an old diesel: steady, slow to turn
  thrust: 1.6, linDrag: 0.03, quadDrag: dragFor(6.2, 1.6, 0.03), latDrag: 1.4, turn: 0.45, response: 1.2,
  hull: boxPts(FISHING.L / 2, FISHING.beam / 2), halfBeam: FISHING.beam / 2, length: FISHING.L, camDist: 20, camHeight: 7, build: 1.2,
  hidden: true,
  pitchHz: 0.6, rollHz: 0.7, damp: 0.45, trim: 0.5, bank: 0.5,
  engineSound: { pitch: 0.55, tone: 0.5, gain: 1.4, rumble: 0.7 },
};
// a hidden boat (L, then 7): the little white tour boat; its cinematic camera offers the castaway island
PLAYER_BOATS.tourboat = {
  lampMode: 'roof', // (the searchlight on the bridge's hood)
  name: 'Tour boat',
  blurb: '',
  model: (b) => modelTourBoat(b),
  // ~10 kn, a small charter boat's diesel
  thrust: 1.5, linDrag: 0.03, quadDrag: dragFor(5.2, 1.5, 0.03), latDrag: 1.4, turn: 0.55, response: 1.3,
  hull: boxPts(TOUR.L / 2, TOUR.beam / 2), halfBeam: TOUR.beam / 2, length: TOUR.L, camDist: 17, camHeight: 6, build: 1.1,
  hidden: true,
  pitchHz: 0.7, rollHz: 0.8, damp: 0.42, trim: 0.5, bank: 0.5,
  engineSound: { pitch: 0.65, tone: 0.5, gain: 1.2, rumble: 0.6 },
};
// a hidden boat (L, then 8): the lifeboat, with a tiger in it (easter/lifeboat.js); its cinematic camera offers what
// became of the two of them (easter/lifeboatScene.js)
PLAYER_BOATS.lifeboat = {
  name: 'Lifeboat',
  blurb: '',
  model: (b) => modelLifeboat(b),
  // ~8 kn: rowed, by a man with every reason to
  thrust: 1.5, linDrag: 0.05, quadDrag: dragFor(4.2, 1.5, 0.05), latDrag: 1.6, turn: 0.75, response: 1.6,
  hull: hullPts(LIFEBOAT.L / 2, LIFEBOAT.beam / 2), halfBeam: LIFEBOAT.beam / 2, length: LIFEBOAT.L, camDist: 11, camHeight: 4.6, build: 0.9,
  hidden: true, noEngine: true,
  pitchHz: 0.75, rollHz: 0.8, damp: 0.35, trim: 0.3, bank: 0.4,
};
// a hidden boat (L, then 9): the cartoon steamboat, with her song (easter/steamboat.js)
PLAYER_BOATS.steamboat = {
  lampMode: 'roof', // (the searchlight on the wheelhouse roof, among the whistles)
  name: 'Steamboat',
  blurb: '',
  model: (b) => modelSteamboat(b),
  // ~12 kn, paddles thrashing
  thrust: 1.6, linDrag: 0.03, quadDrag: dragFor(6.2, 1.6, 0.03), latDrag: 1.4, turn: 0.5, response: 1.2,
  hull: boxPts(STEAMBOAT.L / 2, 3.3), halfBeam: 3.3, length: STEAMBOAT.L, camDist: 21, camHeight: 8, build: 1.2, // (3.3 m: out to her paddle boxes)
  hidden: true,
  pitchHz: 0.6, rollHz: 0.7, damp: 0.42, trim: 0.5, bank: 0.5,
  engineSound: { pitch: 0.4, tone: 0.35, gain: 0.7, rumble: 0.7 }, // (low: her song's the thing)
};
/** the big ships B cycles through on a lake */
export const BIG_SHIPS = ['barge', 'garbage', 'cruise', 'military', 'carrier'];

// from the cruise ship (B again): the military submarine. Not in BOAT_ORDER: a big ship for the lakes, and it dives
PLAYER_BOATS.military = {
  lampMode: 'roof', // (the searchlight goes on the front of the sail)
  figurehead: { at: [0, 11.7, 19.5], s: 1.3 }, // (on top of the sail, behind the masts)
  name: 'Military submarine',
  blurb: 'a 100 m submarine for the lakes: E dives it, and out in deep water it goes right down',
  model: (b) => modelMilitarySub(b),
  // ~38 kn surfaced, hardly less dived; as slow to turn as the barge
  thrust: 0.9, linDrag: 0.004, quadDrag: dragFor(19.35, 0.9, 0.004), latDrag: 0.35, turn: 0.14, response: 0.3,
  spool: 0.25, coastDrag: 0.04, reverse: 1.0,
  hull: hullPts(50, 5.2), halfBeam: 5.2, length: 100, camDist: 95, camHeight: 26, build: 1.6,
  heavy: true, openWaterOnly: true,
  pitchHz: 0.2, rollHz: 0.25, damp: 0.65, trim: 0.05, bank: 0.1,
  engineSound: { pitch: 0.3, tone: 0.25, gain: 1.8, rumble: 1 },
};

// hidden (L, then 1, on open water): the 73 m party yacht. Not in BOAT_ORDER or the menu.
PLAYER_BOATS.yacht = {
  lampMode: 'roof', // (the searchlight goes up on the bridge)
  name: 'Yacht',
  blurb: '',
  model: (b) => buildYacht(b),
  // built life-size; ~32 kn flat out, slow to get going and to turn
  thrust: 1.6, quadDrag: 0.0055, linDrag: 0.01, latDrag: 0.5, turn: 0.2, response: 0.45,
  spool: 0.3, coastDrag: 0.03, reverse: 0.6,
  hull: boxPts(35.5, 6.6), halfBeam: 6.8, length: 73, camDist: 92, camHeight: 30,
  pitchHz: 0.25, rollHz: 0.3, damp: 0.6, trim: 0.1, bank: 0.1,
  heavy: true, openWaterOnly: true, hidden: true,
  engineSound: { pitch: 0.5, tone: 0.45, gain: 1.6, rumble: 0.7 },
};

// hidden (L, then 3): the submarine that is yellow, with its own song while you're aboard. Dives as the other subs do.
// Not in BOAT_ORDER or the menu.
PLAYER_BOATS.yellowsub = {
  name: 'A submarine that is yellow',
  blurb: '',
  model: (b) => modelYellowSub(b),
  // ~22 kn on the surface, a little less under
  thrust: 2.2, linDrag: 0.045, quadDrag: dragFor(11.3, 2.2, 0.045), spool: 0.6, latDrag: 2, turn: 0.8, response: 1.8,
  hull: hullPts(7, 1.55), halfBeam: 1.55, length: 14, camDist: 19, camHeight: 6, build: 1.3, hidden: true,
  pitchHz: 0.6, rollHz: 0.55, damp: 0.55, trim: 0.1, bank: 0.2,
  engineSound: { pitch: 0.5, tone: 0.4, gain: 0.9 },
};

// hidden (L, then 4, on open water): the black galleon, after the films' pirate ship, life-size (51 m with its
// bowsprit); E rolls it right over (easter/galleon.js). Not in BOAT_ORDER or the menu.
PLAYER_BOATS.galleon = {
  lampMode: 'roof', // (the searchlight goes up on the quarterdeck)
  name: 'Black galleon',
  blurb: '',
  model: (b) => modelGalleon(b),
  glow: galleonGlow, // the stern windows and lanterns after dark
  // upright it sails like the sailboat (player.js: sailing), three masts catching far more wind: ~30 kn on a reach in a
  // breeze, more in a blow. Rolled over there's no wind to use, and it makes ~20 kn whichever way it's pointed. Slow to
  // turn either way; no engine to hear. (windage: a deep heavy hull, the wind shoves it about less than a dinghy)
  sail: true, sailCatch: 2.25, windage: 0.15, heel: 0.45,
  thrust: 1.1, linDrag: 0.01, quadDrag: dragFor(10.3, 1.1, 0.01), latDrag: 0.35, turn: 0.17, response: 0.35,
  spool: 0.3, coastDrag: 0.03, reverse: 0.4, noEngine: true,
  hull: boxPts(GALLEON.L / 2, GALLEON.beam / 2), halfBeam: GALLEON.beam / 2, length: GALLEON.L, camDist: 72, camHeight: 24, build: 1.4,
  heavy: true, openWaterOnly: true, hidden: true,
  pitchHz: 0.25, rollHz: 0.3, damp: 0.6, trim: 0.1, bank: 0.15,
};

// from the big ships (B): the 380 m aircraft carrier, twice the cruise ship; E launches its fighter (boats/carrier.js)
PLAYER_BOATS.carrier = {
  lampMode: 'roof', // (the searchlight goes up on the island)
  noFigurehead: true,
  name: 'Aircraft carrier',
  blurb: 'a 380 m carrier, its deck full of fighters and helicopters: E flings a fighter off the catapult and you fly it',
  model: (b) => modelCarrier(b),
  glow: carrierGlow, // the island's windows after dark
  // ~30 kn flat out, a very long time getting there; turns like an island would
  thrust: 0.8, linDrag: 0.008, quadDrag: dragFor(30 / 1.944, 0.8, 0.008), latDrag: 0.3, turn: 0.075, response: 0.2,
  maxSpeed: 30 / 1.944,
  spool: 0.12, coastDrag: 0.025, reverse: 0.45,
  hull: boxPts(CARRIER.L / 2, CARRIER.beam / 2), halfBeam: 30, length: CARRIER.L, camDist: 400, camHeight: 140, build: 1.4,
  heavy: true, openWaterOnly: true,
  pitchHz: 0.14, rollHz: 0.18, damp: 0.7, trim: 0.05, bank: 0.1,
  engineSound: { pitch: 0.28, tone: 0.25, gain: 2.4, rumble: 1 },
};

// the carrier's fighter (E on any carrier; 'jet' in the code): never chosen, only launched; it lands back on a
// carrier (boats/jet.js)
PLAYER_BOATS.jet = {
  noFigurehead: true,
  name: 'Fighter',
  blurb: '',
  model: (b) => {
    modelLightning(b, { gear: false, canopy: false }); // (the gear and a see-through canopy are the flight's own parts: Jet)
    return {
      sternZ: -7.5, gunwale: 2.4, deckY: 2.4, noOutboard: true, searchlight: [0, 1.5, 6.2],
      driver: [0, 1.75, 2.4], eye: [0, 3.4, 3.4], // (you: in the canopy, just ahead of the pilot's head)
      sideLights: [6.2, 2.24, -2.3], sternLight: [0, 2.75, -6.1], // (on the wingtips, and over the nozzle)
    };
  },
  thrust: 5, linDrag: 0.04, quadDrag: dragFor(60, 5, 0.04), spool: 1.2, latDrag: 1.6, turn: 0.6, response: 2.8, speedDamp: 0, // (it turns tighter than the rocket plane)
  hull: [[0, 7.5], [1, 4], [-1, 4], [4.8, -2.6], [-4.8, -2.6], [2.9, -7.4], [-2.9, -7.4]], halfBeam: 4.8, length: JET.L, camDist: 24, camHeight: 6.5, build: 0.8,
  hidden: true,
  pitchHz: 0.9, rollHz: 0.8, damp: 0.4, trim: 0.5, bank: 0.5,
  engineSound: { rocket: true }, // (a roar, rumble and crackle: audio/engineVoice.js)
};

// the sea fortresses' rocket plane (E in a fortress's flight-line berth: life/fortressLife.js): never chosen; it takes
// off down the fortress's runway and lands back on one, or on a carrier it calls up (boats/jet.js)
PLAYER_BOATS.rocket = {
  ...PLAYER_BOATS.jet,
  name: 'Rocket plane',
  model: (b) => {
    modelRocketPlane(b, { gear: false, canopy: false }); // (the gear and a see-through canopy are the flight's own parts: Jet)
    return {
      sternZ: -7.5, gunwale: 2.4, deckY: 2.4, noOutboard: true, searchlight: [0, 1.3, 5.2],
      driver: [0, 1.9, 3.7], eye: [0, 3.3, 4.7], // (you: in the canopy, just ahead of the pilot's head, over the nose)
      sideLights: [3.4, 2.05, -2.1], sternLight: [0, 4.8, -7.2], // (on the wingtips, and the top of the fin)
    };
  },
  turn: 0.42, response: 2.4,
  hull: [[0, 7.5], [1, 4], [-1, 4], [3.4, -2.6], [-3.4, -2.6], [2.9, -7.4], [-2.9, -7.4]], halfBeam: 3.4,
  engineSound: { rocket: true }, // (a rocket's roar, rumble and crackle: audio/engineVoice.js)
};

// the sea fortresses' military helicopter (E in the berth by its pad: life/fortressLife.js): never chosen; it flies as
// the sea helicopter does, faster and tighter, and lands only on land (seaHeli.js: MilitaryHeli)
PLAYER_BOATS.milheli = {
  noFigurehead: true,
  name: 'Military helicopter',
  blurb: '',
  model: (b) => {
    modelMilitaryHeli(b, { open: false });
    return {
      sternZ: -9.6, gunwale: 1.4, deckY: 1.4, noOutboard: true, noNavLights: true, searchlight: [0.4, 0.36, 4.9], // (its camera ball)
      driver: [0.5, 1.2, 3.6], hideDriver: true, eye: [0, 2.72, 4.1], // (you: just over the windscreen's top)
    };
  },
  // up to 230 kn; it hardly loses its turn with speed (the sea helicopter: 189 kn, and a third off its turn)
  thrust: 1.125, linDrag: 0.12, quadDrag: dragFor(3.6, 1.125, 0.12), spool: 1, latDrag: 2.2, turn: 1.1, response: 3.2, speedDamp: 0.1,
  hull: boxPts(8, 1.4), halfBeam: 1.4, length: 16, camDist: 23, camHeight: 7.5, build: 0.9,
  hidden: true,
  pitchHz: 0.8, rollHz: 0.8, damp: 0.45, trim: 0.15, bank: 0.1,
  engineSound: { pitch: 0.55, tone: 0.8, gain: 1.6, prop: 1, rumble: 0.4 },
};

// the attractions' own boats (the jet ski, the trawler, the punt): never chosen, only lent while you play
Object.assign(PLAYER_BOATS, VEHICLES);

// collision mass (kg) and yaw inertia from each hull's size (see physics/mass.js)
for (const s of Object.values(PLAYER_BOATS)) {
  s.mass = hullMass(s.length, s.halfBeam * 2, s.build ?? 1);
  s.inertia = yawInertia(s.mass, s.length, s.halfBeam * 2);
}

/** the Boats panel's groups, in order (every boat in BOAT_ORDER is in one) */
export const BOAT_GROUPS = [
  ['Small & fast', ['skiff', 'dinghy', 'runabout', 'speedboat', 'hydrofoil', 'fanboat']],
  ['Classic', ['gondola', 'sailboat', 'duck']],
  ['Working boats', ['taxi', 'vaporetto', 'topo', 'market', 'rubbish', 'police', 'ambulance', 'fireboat']],
  ['Flying', ['seaplane', 'heli']],
  ['Submarines', ['minisub', 'tourist']],
];
export const BOAT_ORDER = BOAT_GROUPS.flatMap(([, ks]) => ks); // (V goes round them in the panel's order)
