// What stands about the sea fortress's yards (seaFortress.js calls planYard): the test station's vehicles of about 1960
// (jeeps and lorries in service blue, white fuel bowsers with a red band, crew vans banded orange, the staff's cars),
// guards, ground crew in overalls, engineers in white shirts and ties and technicians in protective suits, a small
// watch tower on each corner bastion, and the gantry, lamps and buoys that make the flight-line berth plain from the
// water gate. The station's buildings are fortressTest.js.
// What moves (the marching squad, the patrols, the watch towers' lights) is life/fortressGuard.js.
import { col, shade, GLOW, STONE, BRICK, IRON } from './kit.js';
import { buoy, BUOY } from '../below/buoys.js';

const BLUE = col('#4a6c8c'), BLUE2 = col('#3b566f'), CANVAS = col('#8d979b'), TYRE = col('#1d1c1a'), DARK = col('#22262a'), ORANGE = col('#e0662a');
const GLASS = col('#2a3840'), LAMP = col('#efe6c4'), WHITE = col('#e8e6de'), RED = col('#b8372a'), SILVER = col('#c9ced1');
const YELLOW = col('#d8b23a'), BLACK = col('#26221e'), NAVY = col('#1e3a5a'), COPPER = col('#5f8c75');
const UNIFORM = col('#46566a'), WEB = col('#e4e2d8'), SKIN = [col('#d9a77f'), col('#b07a56'), col('#e9c4a3'), col('#8a5a3c')], BOOT = col('#2a211a');
const OVERALL = [col('#e6e3d8'), col('#dd7436'), col('#8fb0c4')], SLACKS = [col('#33383f'), col('#5b5548'), col('#27304a')];

/** the watch towers: a tower on each corner bastion, `lamp` m above the bastion's top */
export const WATCH = { lamp: 9.6 };

// ---- the vehicles: nose +z, wheels on y = 0 ----
/** a round barrel lying from t0 to t1 along x or z, its axis through (at, y): wheels, tanks */
function barrel(b, axis, t0, t1, at, y, r, c, end = c, n = 12) {
  const P = axis === 'x' ? (t, a) => [t, y + Math.sin(a) * r, at + Math.cos(a) * r] : (t, a) => [at + Math.cos(a) * r, y + Math.sin(a) * r, t];
  const N = axis === 'x' ? (a) => [0, Math.sin(a), Math.cos(a)] : (a) => [Math.cos(a), Math.sin(a), 0];
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
    b.quad(P(t0, a0), P(t0, a1), P(t1, a1), P(t1, a0), c, N((a0 + a1) / 2));
    for (const [t, s] of [[t0, -1], [t1, 1]]) b.tri(axis === 'x' ? [t, y, at] : [at, y, t], P(t, a0), P(t, a1), end, axis === 'x' ? [s, 0, 0] : [0, 0, s]);
  }
}
const wheels = (b, x, zs, r = 0.42, w = 0.28) => { for (const z of zs) for (const sg of [-1, 1]) barrel(b, 'x', sg * x - w / 2, sg * x + w / 2, z, r, r, TYRE, BLUE2, 10); };

export function modelJeep(b, crew = 0) {
  wheels(b, 0.72, [-1.05, 1.05], 0.38, 0.22);
  b.box(-0.72, 0.42, -1.65, 0.72, 0.85, 0.55, BLUE, { bottom: true }); // the tub
  b.box(-0.62, 0.42, 0.55, 0.62, 1.0, 1.65, BLUE, { top: shade(BLUE, 1.06), bottom: true }); // the bonnet
  b.box(-0.5, 0.5, 1.65, 0.5, 0.92, 1.68, DARK); // the grille
  for (const sg of [-1, 1]) {
    b.box(sg * 0.38 - 0.1, 0.68, 1.68, sg * 0.38 + 0.1, 0.88, 1.72, LAMP);
    b.box(sg * 0.74 - 0.14, 0.72, 0.6, sg * 0.74 + 0.14, 0.8, 1.55, BLUE2); // the front wings
  }
  b.box(-0.66, 0.98, 0.5, 0.66, 1.05, 0.56, BLUE2);
  b.box(-0.64, 1.05, 0.5, 0.64, 1.5, 0.54, GLASS); // the windscreen
  for (const [x, z] of [[-0.35, -0.2], [0.35, -0.2]]) { b.box(x - 0.24, 0.7, z - 0.24, x + 0.24, 0.92, z + 0.24, CANVAS); b.box(x - 0.24, 0.92, z - 0.3, x + 0.24, 1.35, z - 0.2, CANVAS); }
  barrel(b, 'z', -1.86, -1.66, 0, 0.75, 0.36, TYRE, BLUE2, 10); // the spare
  if (crew) for (const x of [-0.35, 0.35].slice(0, crew)) b.withPlacement(x, 0.45, -0.18, 0, () => sitting(b));
}

export function modelTruck(b, { bowser = false } = {}) {
  wheels(b, 0.98, [-2.35, -1.35, 1.9], 0.5);
  b.box(-0.45, 0.6, -3.1, 0.45, 0.85, 2.9, DARK, { bottom: true }); // the frame
  b.box(-0.62, 0.85, 1.35, 0.62, 1.65, 2.95, BLUE, { top: shade(BLUE, 1.06) }); // the bonnet
  b.box(-0.5, 0.95, 2.95, 0.5, 1.55, 2.99, DARK);
  b.box(-1.05, 0.62, 3.05, 1.05, 0.85, 3.2, BLUE2); // the bumper
  for (const sg of [-1, 1]) { b.box(sg * 0.9 - 0.2, 1.05, 1.3, sg * 0.9 + 0.2, 1.14, 2.6, BLUE2); b.box(sg * 0.78 - 0.13, 1.18, 2.75, sg * 0.78 + 0.13, 1.42, 2.95, LAMP); }
  b.box(-1.0, 0.85, 0.05, 1.0, 1.65, 1.35, BLUE); // the cab
  b.box(-0.96, 1.65, 0.1, 0.96, 2.25, 1.3, GLASS);
  b.box(-1.02, 2.25, 0.02, 1.02, 2.36, 1.4, CANVAS);
  if (bowser) {
    // a fuel tank: a round barrel on the frame, its filler caps along the top, a red band
    for (const [z0, z1, c] of [[-3.0, -1.7, WHITE], [-1.7, -1.4, RED], [-1.4, -0.1, WHITE]]) barrel(b, 'z', z0, z1, 0, 1.9, 0.92, c);
    for (const z of [-2.4, -0.7]) b.cyl(0, z, 2.75, 2.95, 0.22, 0.22, 8, BLUE2);
    b.box(-1.0, 0.85, -3.1, 1.0, 1.05, -0.1, BLUE2);
    return;
  }
  b.box(-1.08, 0.95, -3.15, 1.08, 1.6, -0.05, BLUE, { bottom: true }); // the bed
  // the canvas tilt over its hoops
  const arc = [[-1.08, 1.6], [-1.08, 2.45], [-0.7, 2.85], [0.7, 2.85], [1.08, 2.45], [1.08, 1.6]];
  for (let i = 0; i < arc.length - 1; i++) {
    const [x0, y0] = arc[i], [x1, y1] = arc[i + 1];
    b.quad([x0, y0, -3.15], [x1, y1, -3.15], [x1, y1, -0.05], [x0, y0, -0.05], i % 2 ? CANVAS : shade(CANVAS, 0.92), [x0 + x1, y0 + y1 - 3.9, 0]);
  }
  b.quad([-1.08, 1.6, -0.05], [1.08, 1.6, -0.05], [1.08, 2.5, -0.05], [-1.08, 2.5, -0.05], shade(CANVAS, 0.85), [0, 0, 1]);
  b.quad([-1.0, 1.6, -3.1], [1.0, 1.6, -3.1], [1.0, 2.6, -3.1], [-1.0, 2.6, -3.1], DARK, [0, 0, -1]);
}

/** a long low car of the time, with tail fins, in paint c under a white roof */
function modelCar(b, c) {
  wheels(b, 0.78, [-1.5, 1.5], 0.36, 0.2);
  b.box(-0.88, 0.36, -2.6, 0.88, 0.86, 2.4, c, { top: shade(c, 1.06), bottom: true });
  b.box(-0.9, 0.56, -2.62, 0.9, 0.62, 2.42, SILVER); // the chrome line
  b.box(-0.74, 0.86, -1.3, 0.74, 1.32, 0.7, GLASS);
  b.box(-0.78, 1.32, -1.4, 0.78, 1.42, 0.6, WHITE);
  for (const sg of [-1, 1]) {
    b.quad([sg * 0.84, 0.86, -1.2], [sg * 0.84, 1.16, -2.6], [sg * 0.84, 0.86, -2.6], [sg * 0.84, 0.86, -1.3], c, [sg, 0, 0]); b.quad([sg * 0.8, 0.86, -1.2], [sg * 0.8, 1.16, -2.6], [sg * 0.8, 0.86, -2.6], [sg * 0.8, 0.86, -1.3], c, [-sg, 0, 0]);
    b.box(sg * 0.64 - 0.13, 0.6, 2.4, sg * 0.64 + 0.13, 0.8, 2.46, LAMP); b.box(sg * 0.7 - 0.1, 0.62, -2.66, sg * 0.7 + 0.1, 0.8, -2.6, RED);
  }
}

/** the crews' van: a tall white box banded in orange, a step at the back, a beacon on top */
export function modelVan(b) {
  wheels(b, 0.86, [-1.5, 1.6], 0.42);
  b.box(-1.0, 0.5, -2.7, 1.0, 2.5, 1.3, WHITE, { bottom: true });
  b.box(-1.02, 1.15, -2.72, 1.02, 1.5, 1.32, ORANGE, { noTop: true });
  b.box(-1.0, 0.5, 1.3, 1.0, 1.3, 2.5, WHITE, { bottom: true });
  b.quad([-0.95, 1.3, 2.4], [0.95, 1.3, 2.4], [0.95, 2.3, 1.3], [-0.95, 2.3, 1.3], GLASS, [0, 0.6, 1]);
  for (const sg of [-1, 1]) { b.tri([sg * 0.96, 1.3, 2.4], [sg * 0.96, 2.3, 1.3], [sg * 0.96, 1.3, 1.3], GLASS, [sg, 0, 0]); b.box(sg * 0.7 - 0.13, 0.8, 2.5, sg * 0.7 + 0.13, 1.05, 2.56, LAMP); b.box(sg * 1.01 - 0.02, 1.6, -2.2, sg * 1.01 + 0.02, 2.15, -0.2, GLASS); }
  b.box(-0.9, 0.35, -3.0, 0.9, 0.45, -2.7, DARK, { bottom: true });
  b.cyl(0, 0.6, 2.5, 2.75, 0.14, 0.12, 8, ORANGE);
}

/** a tanker of liquid oxygen for the rocket plane: a long white barrel, its valves and a wheel of hose at the back */
function modelOxygen(b) {
  wheels(b, 0.98, [-3.6, -2.6, 2.4], 0.5);
  b.box(-0.45, 0.6, -4.4, 0.45, 0.85, 3.4, DARK, { bottom: true });
  b.box(-1.0, 0.7, 1.9, 1.0, 2.3, 3.5, ORANGE, { top: WHITE }); b.box(-0.9, 1.45, 3.46, 0.9, 2.1, 3.54, GLASS); b.box(-1.03, 1.45, 2.3, 1.03, 2.1, 3.2, GLASS, { noTop: true });
  barrel(b, 'z', -4.2, 1.6, 0, 1.95, 1.08, WHITE, SILVER, 14);
  for (const z of [-3.2, -1.3, 0.6]) barrel(b, 'z', z - 0.08, z + 0.08, 0, 1.95, 1.12, ORANGE, ORANGE, 14);
  b.cyl(0, -1.3, 2.95, 3.5, 0.1, 0.1, 6, SILVER); // (its vent: life/testStation.js has it steaming)
  barrel(b, 'x', -0.4, 0.4, -4.5, 1.3, 0.4, DARK, SILVER, 10);
}

// ---- the people ----
const torso = (b, y, uniform, skin, helmet) => {
  b.box(-0.21, y, -0.12, 0.21, y + 0.6, 0.12, uniform);
  b.box(-0.22, y + 0.02, -0.13, 0.22, y + 0.12, 0.13, WEB); // the belt
  b.box(-0.1, y + 0.6, -0.1, 0.1, y + 0.84, 0.1, skin);
  if (helmet) { b.cyl(0, 0, y + 0.76, y + 0.84, 0.19, 0.17, 8, WHITE); b.dome(0, 0, y + 0.84, 0.17, WHITE, 8, 3, 0.8); }
  else b.box(-0.13, y + 0.82, -0.13, 0.13, y + 0.92, 0.18, shade(uniform, 0.85)); // a soft cap
};
function sitting(b) {
  torso(b, 0.45, UNIFORM, SKIN[0], true);
  for (const sg of [-1, 1]) b.box(sg * 0.12 - 0.08, 0.4, 0, sg * 0.12 + 0.08, 0.56, 0.45, UNIFORM);
}
/** a soldier's upper half, his hips at y = 0 (life/fortressGuard.js swings the legs) */
export function modelMarcher(b) {
  torso(b, 0, UNIFORM, SKIN[1], true);
  for (const sg of [-1, 1]) b.box(sg * 0.27 - 0.05, 0.05, -0.06, sg * 0.27 + 0.05, 0.56, 0.06, UNIFORM);
  b.rod([0.2, 0.1, 0.1], [0.24, 1.15, -0.2], 0.03, col('#4a3020')); // the rifle at the shoulder
}
/** one leg, hanging from its hip at y = 0 */
export function modelLeg(b) {
  b.box(-0.075, -0.7, -0.08, 0.075, 0, 0.08, UNIFORM);
  b.box(-0.08, -0.84, -0.09, 0.08, -0.62, 0.13, BOOT);
}
/** someone standing: pose 'guard' (rifle at the side), 'attention', 'crew' (overalls, arms out to the job), 'engineer'
 *  (white shirt, dark tie, a clipboard), 'suit' (a hooded silver suit for handling the rocket plane's fuel) or 'pilot'
 *  (a silver pressure suit, the helmet on) */
export function modelStanding(b, pose = 'attention', k = 0) {
  if (pose === 'engineer' || pose === 'suit' || pose === 'pilot') {
    const eng = pose === 'engineer', top = eng ? WHITE : pose === 'suit' ? SILVER : shade(SILVER, 0.88), legs = eng ? SLACKS[k % 3] : top, skin = SKIN[k % SKIN.length];
    for (const sg of [-1, 1]) { b.box(sg * 0.1 - 0.08, 0.1, -0.09, sg * 0.1 + 0.08, 0.84, 0.09, legs); b.box(sg * 0.1 - 0.085, 0, -0.1, sg * 0.1 + 0.085, 0.14, 0.15, eng ? BOOT : DARK); }
    b.box(-0.22, 0.84, -0.13, 0.22, 1.44, 0.13, top);
    for (const sg of [-1, 1]) { b.box(sg * 0.28 - 0.055, 1.1, -0.06, sg * 0.28 + 0.055, 1.42, 0.06, top); b.box(sg * 0.24 - 0.05, 1.08, -0.02, sg * 0.24 + 0.05, 1.18, 0.34, eng ? skin : top); }
    if (eng) {
      b.box(-0.03, 0.95, 0.13, 0.03, 1.4, 0.145, col('#20242c')); b.box(-0.16, 1.12, 0.32, 0.14, 1.16, 0.6, col('#8a6a42'), { top: WHITE, bottom: true });
      b.box(-0.1, 1.44, -0.1, 0.1, 1.7, 0.1, skin); b.box(-0.11, 1.64, -0.12, 0.11, 1.74, 0.09, col(['#2a1d14', '#8a8a86', '#5a3a1e'][k % 3]));
      if (k % 2) b.box(-0.1, 1.57, 0.1, 0.1, 1.62, 0.115, BLACK); // (heavy glasses)
    } else {
      b.box(-0.15, 1.42, -0.15, 0.15, 1.78, 0.14, pose === 'suit' ? top : WHITE); b.box(-0.11, 1.52, 0.13, 0.11, 1.7, 0.16, pose === 'suit' ? DARK : col('#c98a2a'));
      b.box(-0.16, 0.95, -0.28, 0.16, 1.4, -0.13, pose === 'suit' ? ORANGE : DARK); // (its air pack)
    }
    return;
  }
  const crew = pose === 'crew', c = crew ? OVERALL[k % OVERALL.length] : UNIFORM;
  for (const sg of [-1, 1]) { b.box(sg * 0.1 - 0.075, 0.12, -0.08, sg * 0.1 + 0.075, 0.84, 0.08, c); b.box(sg * 0.1 - 0.08, 0, -0.09, sg * 0.1 + 0.08, 0.2, 0.14, BOOT); }
  torso(b, 0.84, c, SKIN[k % SKIN.length], !crew);
  if (crew) for (const sg of [-1, 1]) b.box(sg * 0.27 - 0.05, 1.2, -0.05, sg * 0.27 + 0.05, 1.32, 0.45, c);
  else for (const sg of [-1, 1]) b.box(sg * 0.27 - 0.05, 0.86, -0.06, sg * 0.27 + 0.05, 1.4, 0.06, c);
  if (pose === 'guard') b.rod([0.34, 0.02, 0.12], [0.34, 1.2, 0.08], 0.03, col('#4a3020'));
}

/**
 * The yard's things, into seaFortress.js's plan. push(u, v, build(out)) puts one on the cell it stands in; F: its
 * figures { f (its frame), A, B, VQ, QY, WY, PAVE (the apron's height), BERTH, HANGARS, yawU, yawV }.
 */
export function planYard(push, F) {
  const { f, A, B, VQ, QY, WY, PAVE, BERTH, HANGARS, yawU, yawV } = F;
  // a model at (u, v), turned from facing +v by `turn`
  const put = (u, v, y, turn, model) => push(u, v, (out) => { const [x, z] = f.grid(u, v); out.plain.withPlacement(x, y, z, yawV + turn, () => model(out.plain)); });

  // the motor pool, along the backs of the hangars, noses to the quay
  for (let k = 0; k < 6; k++) put(-236 + k * 5.2, 17, QY, Math.PI, (b) => modelTruck(b));
  for (let k = 0; k < 5; k++) put(-196 + k * 3.6, 16, QY, Math.PI, (b) => modelJeep(b));
  for (let k = 0; k < 4; k++) put(-150 + k * 5, 17, QY, Math.PI, modelVan);
  for (let k = 0; k < 5; k++) put(116 + k * 5.2, 17, QY, Math.PI, (b) => modelTruck(b, { bowser: k > 2 }));
  for (let k = 0; k < 4; k++) put(160 + k * 3.6, 16, QY, Math.PI, (b) => modelJeep(b));
  for (let k = 0; k < 4; k++) put(200 + k * 5.2, 17, QY, Math.PI, (b) => modelTruck(b));
  // the staff's cars, by the tower and mission control and out by the laboratories
  const PAINT = ['#7fb0b5', '#c9524a', '#e3c98f', '#5d7f6a', '#e6e2d6', '#3f4c63'].map((c) => col(c));
  for (let k = 0; k < 7; k++) put(-20 + k * 3.4, 12, QY, Math.PI, (b) => modelCar(b, PAINT[k % 6]));
  for (let k = 0; k < 8; k++) put(-12 + k * 3.4, 203, QY, 0, (b) => modelCar(b, PAINT[(k * 5 + 2) % 6]));
  put(-16, 26, QY, -Math.PI / 2, (b) => modelJeep(b, 1));
  // the rocket plane's: two tankers of liquid oxygen drawn up by it, and the crew's van
  put(-304, 7.3, QY, 0, modelOxygen); put(-266, 7.3, QY, 0, modelOxygen); put(-257, 12, QY, 0.3, modelVan);
  // and out on the apron, between the stands (the fighters taxi straight out from theirs)
  put(130, 88, PAVE, 0.5, (b) => modelTruck(b, { bowser: true })); put(-130, 86, PAVE, -0.4, (b) => modelTruck(b, { bowser: true }));
  put(190, 84, PAVE, 1.4, (b) => modelJeep(b, 2)); put(-190, 84, PAVE, 0.3, (b) => modelJeep(b, 1));
  // oil drums and crates by the hangars' piers
  for (const hu of HANGARS) push(hu + 26, 66, (out) => {
    const b = out.plain, [x, z] = f.grid(hu + 26, 66);
    b.withPlacement(x, QY, z, yawV, () => {
      for (let k = 0; k < 7; k++) b.cyl((k % 4) * 0.75 - 1.2, Math.floor(k / 4) * 0.75 - 4, 0, 0.95, 0.32, 0.32, 8, k % 3 ? BLUE2 : col('#8a3a2c'));
      b.box(-1.6, 0, -2.4, 0, 1.1, -0.9, col('#8a7448')); b.box(0.2, 0, -2.2, 1.3, 0.8, -1.1, col('#7a6640')); b.box(-1.3, 1.1, -2.2, -0.2, 1.9, -1.2, col('#8a7448'));
    });
  });

  // the people at their posts: at the gate, the berth, the tower's door, the hangars, and the crews by the fighters
  const post = (u, v, y, turn, pose, k = 0) => put(u, v, y, turn, (b) => modelStanding(b, pose, k));
  for (const [u, v] of [[-A + 40, VQ + 3], [-A + 40, VQ + 12], [BERTH[0] + 16, VQ + 4], [BERTH[0] - 15, VQ + 4], [80, VQ + 6], [84, VQ + 6]]) post(u, v, QY, Math.PI, 'guard');
  for (const u of [-3, 3]) post(u, 50, QY, 0, 'guard', 1);
  for (const [k, hu] of HANGARS.entries()) {
    post(hu - 19, 65, QY, 0, 'attention', k);
    post(hu + 3, 66, QY, 2.4, 'engineer', k); post(hu + 4.2, 65.4, QY, -1.2, k % 2 ? 'engineer' : 'crew', k + 1);
    for (const [du, dv, t] of [[7, -6, -1.6], [-7, 2, 1.6], [6, 6, -2.2]]) post(hu + du, 92 + dv, PAVE, t, 'crew', k + Math.round(du + dv + 20));
  }
  for (const [k, u] of [-222, -205, -190, -172, 128, 150, 172, 208].entries()) post(u, 9 + (k % 3), QY, k * 1.7, ['engineer', 'crew'][k % 2], k);
  // round the rocket plane: suited technicians at its flanks and the tankers, engineers looking on, and its pilot
  for (const [k, [u, v, t, pose]] of [[-282.6, 8, -1.57, 'suit'], [-287.6, 6, 1.57, 'suit'], [-283, 2.6, -2.2, 'suit'], [-300.6, 4, -1.4, 'suit'], [-269.4, 5, 1.4, 'suit'], [-280, 14.5, -2.5, 'engineer'], [-279, 13.4, -2.2, 'engineer'], [-290.6, 14, 2.4, 'pilot'], [-291.8, 13.2, 1.9, 'engineer']].entries()) post(u, v, QY, t, pose, k);
  // in its hangar, at the second one; by the blockhouse, the prototypes, mission control's door and the wind tunnel
  for (const [k, [u, v, t, pose]] of [[-280.8, 33, -1.57, 'crew'], [-289, 36, 1.57, 'crew'], [-279, 40, -2, 'engineer'], [-296, 28, 0.6, 'crew'], [-272, 45, 0, 'crew'], [-292, 45.4, 0, 'engineer'],
    [276, 94, 0.2, 'engineer'], [279, 94, -0.2, 'engineer'], [281, 95, 0.4, 'crew'], [-52, 202, 0.8, 'engineer'], [-53.4, 203, 1.2, 'engineer'], [-77, 206, -0.6, 'crew'], [52, 202, -0.7, 'engineer'], [112, 206, 1, 'crew'],
    [40, 30, 0.2, 'engineer'], [41.4, 30.6, -1.6, 'engineer'], [46, 29, 1.2, 'attention'], [262, 27, 1.4, 'engineer'], [263, 25, 0.4, 'engineer'], [-31, 61.2, 0, 'crew'], [31, 65.2, 0, 'crew']].entries()) post(u, v, QY, t, pose, k);

  // the corner bastions' watch towers: a brick shaft, an open railed platform, a copper cap, the big lamp on top
  // (its glass always lit after dark; the light itself is life/fortressGuard.js), and a man up there
  for (const su of [-1, 1]) for (const sv of [-1, 1]) push(su * A, sv * B, (out) => {
    const b = out.plain, [x, z] = f.grid(su * A, sv * B), H = WATCH.lamp - 2.6;
    b.cyl(x, z, WY - 0.2, WY + H, 2.5, 2.1, 12, BRICK);
    b.cyl(x, z, WY + H - 0.5, WY + H, 2.4, 3.0, 12, STONE, { noTop: true });
    b.cyl(x, z, WY + H, WY + H + 0.15, 3.0, 3.0, 12, STONE);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2, a1 = ((k + 1) / 8) * Math.PI * 2, px = x + Math.cos(a) * 2.8, pz = z + Math.sin(a) * 2.8;
      b.rod([px, WY + H, pz], [px, WY + H + 1.1, pz], 0.04, IRON);
      b.rod([px, WY + H + 1.1, pz], [x + Math.cos(a1) * 2.8, WY + H + 1.1, z + Math.sin(a1) * 2.8], 0.04, IRON);
    }
    b.cyl(x, z, WY + H, WY + WATCH.lamp - 0.8, 0.5, 0.4, 8, IRON); // the lamp's pedestal
    b.box(x - 0.35, WY + 1, z - 2.6, x + 0.35, WY + 2.9, z + 2.6, DARK);
    b.withPlacement(x, WY + H + 0.15, z, yawV + (sv > 0 ? Math.PI : 0), () => b.withPlacement(1.7, 0, 0.6, 0, () => modelStanding(b, 'guard', su + sv + 2)));
    out.obstacles.push({ g: [x, z], r: 2.6, a: 'stone' });
  });

  // ---- the flight-line berth, plain to see from the water gate: a tall gantry striped yellow and black over the
  // quay with a sign of the plane and chevrons down to the berth, lamps along it, and yellow buoys leading in
  push(BERTH[0], VQ + 3, (out) => {
    const b = out.plain, [x, z] = f.grid(BERTH[0], VQ + 3), W = 11, H = 13;
    b.withPlacement(x, QY, z, yawV, () => {
      for (const sg of [-1, 1]) for (let y = 0; y < H; y += 1.3) b.box(sg * W - 0.4, y, -0.4, sg * W + 0.4, Math.min(H, y + 1.3), 0.4, Math.round(y / 1.3) % 2 ? YELLOW : BLACK);
      b.box(-W - 0.4, H - 5.6, -0.25, W + 0.4, H, 0.25, NAVY);
      for (const y of [H - 5.6, H - 0.35]) b.box(-W - 0.5, y, -0.32, W + 0.5, y + 0.35, 0.32, YELLOW);
      for (const zf of [-0.3, 0.3]) {
        // the rocket plane from above, nose up, and either side of it chevrons pointing down
        const n = [0, 0, Math.sign(zf)], yb = H - 5, tri = (p, q, r, c) => b.tri([p[0], p[1] + yb, zf], [q[0], q[1] + yb, zf], [r[0], r[1] + yb, zf], c, n);
        tri([0, 4.3], [-0.6, 0.6], [0.6, 0.6], WHITE); tri([0, 2.9], [-2.4, 1.0], [2.4, 1.0], WHITE); tri([0, 1.4], [-1.3, 0.3], [1.3, 0.3], WHITE);
        for (const sg of [-1, 1]) for (const cx of [4.6, 7.8]) for (const cy of [1.3, 2.7]) {
          tri([sg * cx - 1.1, cy + 1], [sg * cx, cy], [sg * cx, cy - 0.7], YELLOW); tri([sg * cx - 1.1, cy + 1], [sg * cx - 1.1, cy + 0.3], [sg * cx, cy - 0.7], YELLOW);
          tri([sg * cx + 1.1, cy + 1], [sg * cx, cy], [sg * cx, cy - 0.7], YELLOW); tri([sg * cx + 1.1, cy + 1], [sg * cx + 1.1, cy + 0.3], [sg * cx, cy - 0.7], YELLOW);
        }
      }
    });
    for (let k = 0; k <= 8; k++) {
      const [lx, lz] = f.grid(BERTH[0] - W + (k * W) / 4, VQ + 3);
      out.glow.box(lx - 0.3, QY + H + 0.1, lz - 0.3, lx + 0.3, QY + H + 0.7, lz + 0.3, GLOW);
    }
  });
  // the buoys: the berth's two outer corners, and a line of them on the way over from the gate
  for (const [u, v] of [[BERTH[0] - 15, VQ - 20], [BERTH[0] + 15, VQ - 20], [BERTH[0] + 15, VQ - 38], [BERTH[0] + 15, VQ - 56], [BERTH[0] + 15, VQ - 74]]) push(u, v, (out) => {
    const [x, z] = f.grid(u, v), top = buoy(out, x, z, { lit: true, big: true, tint: BUOY.yellow });
    out.glow.afloat(() => out.glow.box(x - 0.18, top, z - 0.18, x + 0.18, top + 0.36, z + 0.18, GLOW));
  });
  // the harbour side of the airfield: a painted line and copper-capped bollards where the quay meets the berth
  push(BERTH[0], VQ + 0.8, (out) => {
    const b = out.plain, [x, z] = f.grid(BERTH[0], VQ + 0.6);
    b.withPlacement(x, QY, z, yawU, () => { for (let k = -3; k <= 3; k++) { b.cyl(0, k * 3.2, 0, 0.9, 0.3, 0.26, 8, YELLOW); b.dome(0, k * 3.2, 0.9, 0.26, COPPER, 8, 3); } });
  });
}
