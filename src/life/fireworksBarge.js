// The fireworks barge: a flat steel pontoon moored out on the water for a festa,
// its deck lined with racks of mortar tubes, a little hut for the pyro crew, a
// string of lights along the rail and the winged lion's banner at the stern. Every
// shell of the show goes up from one of its tubes (see festival.js).
import { col, shade } from '../world/meshbuilder.js';

export const BARGE = { L: 22, W: 7, deck: 1.1 };

/** the mortar tubes' mouths, model space (x, y, z) */
export function bargeTubes() {
  const out = [];
  for (let r = 0; r < 4; r++)
    for (let k = 0; k < 7; k++) out.push([-2.2 + (r % 2) * 0.5 + (r < 2 ? 0 : 2.6), BARGE.deck + 1.05, -6.5 + k * 1.6 + (r < 2 ? 0 : 0.8)]);
  return out;
}

export function modelFireworksBarge(b) {
  const { L, W, deck } = BARGE;
  const hullC = col('#2c3034'), rust = col('#6a3a26'), deckC = col('#5d5a52'), white = col('#e9e4d8');
  // the pontoon: a steel box with raked ends
  b.box(-W / 2, -0.6, -L / 2 + 1.2, W / 2, deck, L / 2 - 1.2, hullC);
  for (const sg of [-1, 1]) {
    const z0 = sg * (L / 2 - 1.2), z1 = sg * (L / 2);
    b.quad([-W / 2, deck, z0], [W / 2, deck, z0], [W / 2, deck, z1], [-W / 2, deck, z1], deckC, [0, 1, 0]);
    b.quad([-W / 2, -0.2, z0], [W / 2, -0.2, z0], [W / 2, deck, z1], [-W / 2, deck, z1], hullC, [0, 0.4, sg]);
    for (const x of [-W / 2, W / 2]) b.tri([x, -0.2, z0], [x, deck, z1], [x, deck, z0], hullC, [Math.sign(x), 0, 0]);
  }
  b.box(-W / 2 - 0.02, 0.15, -L / 2 + 1.2, W / 2 + 0.02, 0.35, L / 2 - 1.2, rust); // a band of rust at the waterline
  b.box(-W / 2 + 0.05, deck, -L / 2 + 1.2, W / 2 - 0.05, deck + 0.02, L / 2 - 1.2, deckC);
  // racks of mortar tubes, slightly splayed outward so the shells fan across the sky
  const rack = col('#7a6a4a'), tube = col('#1f1f22');
  for (const xr of [-1.95, 0.65]) b.box(xr - 0.45, deck, -7.1, xr + 0.95, deck + 0.35, 4.9, rack);
  for (const [x, y, z] of bargeTubes()) b.cyl(x, z, deck + 0.3, y, 0.16, 0.16, 7, tube, { top: col('#0a0a0a') });
  // the crew hut at the stern, white with a red roof, and a firing desk
  b.box(-1.6, deck, -10.2, 1.6, deck + 2.2, -8.2, white);
  b.box(-1.75, deck + 2.2, -10.35, 1.75, deck + 2.35, -8.05, col('#a83a2e'));
  b.box(-1.0, deck + 1.0, -8.19, 1.0, deck + 1.7, -8.17, col('#1d2328'));
  b.box(1.9, deck, -9.0, 2.9, deck + 0.95, -8.2, shade(white, 0.8));
  // rail stanchions and the bow and stern posts for the light string (lamps: festival.js)
  for (let z = -10; z <= 10; z += 2.5) for (const x of [-W / 2 + 0.15, W / 2 - 0.15]) b.cyl(x, z, deck, deck + 0.9, 0.03, 0.03, 4, col('#9a9a96'));
  for (const z of [-L / 2 + 0.6, L / 2 - 0.6]) b.cyl(0, z, deck, deck + 4.2, 0.07, 0.07, 6, col('#3a3a3a'));
  // the winged lion's banner on the stern post
  b.quad([0, deck + 3.2, -L / 2 + 0.6], [0, deck + 4.1, -L / 2 + 0.6], [0, deck + 4.0, -L / 2 - 0.9], [0, deck + 3.3, -L / 2 - 0.9], col('#a3161f'), [1, 0, 0]);
  b.box(-0.01, deck + 3.5, -L / 2 - 0.4, 0.01, deck + 3.8, -L / 2 + 0.1, col('#e7c35a'));
  // bollards and a mooring line to a buoy
  for (const z of [-9.5, 9.5]) for (const x of [-W / 2 + 0.5, W / 2 - 0.5]) b.cyl(x, z, deck, deck + 0.35, 0.14, 0.12, 6, col('#2a2a2a'));
  // the band's loudspeakers (audio/festaBand.js): a stack facing each way, on truss poles, so the whole
  // circle of boats hears the tarantella: forward, aft over the hut, and out to either side
  const cab = col('#151618'), grille = col('#2b2d30'), cone = col('#0a0a0b'), truss = col('#8d8f92');
  const stack = (x, y0, z, face) => {
    // face: 0 forward (+z), 1 aft, 2 starboard (+x), 3 port; a pole, then two cabinets, each with two drivers
    const fx = face === 2 ? 1 : face === 3 ? -1 : 0, fz = face === 0 ? 1 : face === 1 ? -1 : 0;
    const top = y0 + 2.4;
    b.rod([x, y0, z], [x, top, z], 0.06, truss);
    b.rod([x - 0.25, y0, z - 0.25], [x, top - 0.6, z], 0.025, truss);
    b.rod([x + 0.25, y0, z + 0.25], [x, top - 0.6, z], 0.025, truss);
    for (let k = 0; k < 2; k++) {
      const yb = top + k * 0.78, w = 0.42, d = 0.32;
      // the cabinet, its long side across the way it faces
      const hx = fx ? d : w, hz = fz ? d : w;
      b.box(x - hx, yb, z - hz, x + hx, yb + 0.74, z + hz, cab);
      // the grille and its two cones, just proud of the front
      const ox = x + fx * (d + 0.01), oz = z + fz * (d + 0.01);
      if (fx) {
        b.box(ox - 0.012, yb + 0.05, z - w + 0.05, ox + 0.012, yb + 0.69, z + w - 0.05, grille);
        for (const cy of [0.22, 0.52]) b.box(ox + fx * 0.012 - 0.01, yb + cy - 0.12, z - 0.14, ox + fx * 0.012 + 0.01, yb + cy + 0.12, z + 0.14, cone);
      } else {
        b.box(x - w + 0.05, yb + 0.05, oz - 0.012, x + w - 0.05, yb + 0.69, oz + 0.012, grille);
        for (const cy of [0.22, 0.52]) b.box(x - 0.14, yb + cy - 0.12, oz + fz * 0.012 - 0.01, x + 0.14, yb + cy + 0.12, oz + fz * 0.012 + 0.01, cone);
      }
    }
  };
  stack(0, deck, L / 2 - 2.2, 0); // bow
  stack(0, deck + 2.35, -9.2, 1); // aft, on the hut roof
  stack(W / 2 - 0.55, deck, 6.2, 2); // starboard
  stack(-W / 2 + 0.55, deck, 6.2, 3); // port
  stack(W / 2 - 0.55, deck, -5.5, 2);
  stack(-W / 2 + 0.55, deck, -5.5, 3);
  return { L, W, speakers: true };
}
