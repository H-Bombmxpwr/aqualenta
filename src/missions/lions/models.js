// What the lions look like, and what they stand on: a column, a little gilded boat, a raft or a stepped pedestal.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../../world/meshbuilder.js';

export const BOAT_DECK = 0.6; // a region lion's boat: its deck over the water
export const BOAT_R = 3; // what you bump into round it
export const RAFT_DECK = 0.35; // a canal lion's raft: its deck over the water
export const RAFT_R = 1.6; // what you bump into round it
export const PED_H = 0.9; // the pedestal under a lion ashore
export const COLUMN_H = 44; // m: over the rooftops (canal fronts reach ~32 m)

/** a winged lion on a plinth, facing +z, base at y = 0. gold: false (bronze, on grey stone), true (gold, on pale
 *  marble: found by luck) or 'silver' (polished silver on black obsidian: each world's own) */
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
  // the book: open, propped under the raised paw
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
function modelColumn(b, h) {
  const granite = col('#8f8a86'), stone = col('#e6dcc7');
  b.box(-2.2, 0, -2.2, 2.2, 0.6, 2.2, shade(stone, 0.85));
  b.box(-1.7, 0.6, -1.7, 1.7, 1.4, 1.7, stone);
  b.cyl(0, 0, 1.4, h - 2.2, 0.95, 0.8, 12, granite);
  b.cyl(0, 0, h - 2.2, h - 1.0, 0.85, 1.2, 12, stone); // the capital
  b.box(-1.3, h - 1.0, -1.3, 1.3, h, 1.3, shade(stone, 1.05)); // its abacus
}

/** a region lion's boat: a little crimson barge with gilt rails, moored with a
 * lantern at the stern and a pennant at the bow; its deck at y = BOAT_DECK, waterline 0 */
function modelLionBoat(b) {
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
function modelLionRaft(b) {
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
function modelPedestal(b) {
  const stone = col('#e6dcc7'), dark = shade(stone, 0.82);
  b.box(-1.25, 0, -1.25, 1.25, 0.3, 1.25, dark);
  b.box(-1.05, 0.3, -1.05, 1.05, 0.6, 1.05, shade(stone, 0.92));
  b.box(-0.9, 0.6, -0.9, 0.9, PED_H, 0.9, stone);
}

const BEAM = 260; // m
/** every shape the lions need, built once: { bronze, silver, gold, column, boat, raft, pedestal, beam } */
export function lionGeos() {
  const made = (model, ...args) => { const b = new MeshBuilder(false); model(b, ...args); return b.build(); };
  // a column of light over a lion you have a clue to, once you're near: the clue's promise kept. Tall enough to look up to
  // over the roofs from a canal, and fading out at the top
  const beam = new THREE.CylinderGeometry(3.2, 2.2, BEAM, 14, 1, true), up = beam.attributes.position;
  beam.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: up.count }, (_, i) => [1, 1, 1, up.getY(i) > 0 ? 0 : 1]).flat(), 4));
  beam.translate(0, BEAM / 2, 0);
  return {
    bronze: made(modelLion), silver: made(modelLion, 'silver'), gold: made(modelLion, true), statue: made(modelLion, false, false), // (home, on its plinth: quay.js)
    column: made(modelColumn, COLUMN_H), boat: made(modelLionBoat), raft: made(modelLionRaft), pedestal: made(modelPedestal), beam,
  };
}

/** the two lights on a lion: a glint off the metal by day (its own material: each flashes in its turn), a halo after dark */
export function lionLights(mesh, glintMat, haloMat, size) {
  const glint = new THREE.Sprite(glintMat.clone());
  glint.position.set(0, 3.2, 0.3);
  glint.scale.setScalar(0.01);
  const halo = new THREE.Sprite(haloMat);
  halo.position.set(0, 2.4, 0);
  halo.scale.setScalar(size);
  mesh.add(glint, halo);
  return { glint, halo };
}
