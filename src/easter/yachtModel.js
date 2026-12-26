// The party superyacht: ~73 m (70% of the 104 m barge), built at life size so
// the people aboard are normal-sized. Dark navy hull, tiered white decks, an
// open aft deck with a DJ booth and string lights, and a hot tub up top.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { hull } from '../boats/models.js';

export const YACHT = { L: 73, beam: 13.6, deckY: 4.2, partyZ: [-33, -23], sunDeckY: 10.4 };

const WHITE = col('#f2f0ea'), GLASS = col('#1d2a36'), NAVY = col('#16202e'), TEAK = col('#b78653');
const CHROME = col('#c9ccd0'), BLACK = col('#1a1a1e');

/** builds the yacht into MeshBuilder b; returns the PlayerBoat info */
export function buildYacht(b) {
  const L = YACHT.L, H = YACHT.deckY;
  const sec = hull(b, {
    L, stations: 22, inner: false, stripeH: 0.35,
    w: (t) => (t < 0.62 ? 6.4 + (0.4 * t) / 0.62 : 6.8 * Math.sqrt(Math.max(0, 1 - ((t - 0.62) / 0.38) ** 2))),
    h: (t) => H + 1.2 * Math.max(0, (t - 0.6) / 0.4) ** 2,
    k: (t) => -2.6 + 3.2 * Math.max(0, (t - 0.8) / 0.2) ** 2,
    colors: { bottom: col('#3a1f22'), side: NAVY, stripe: col('#d8c07a'), rim: WHITE, transom: NAVY },
  });
  // main deck, teak, covering the whole hull
  const N = 26;
  for (let i = 0; i < N; i++) {
    const A = sec(i / N), B = sec((i + 1) / N);
    b.quad([-A.w, A.h + 0.02, A.z], [A.w, A.h + 0.02, A.z], [B.w, B.h + 0.02, B.z], [-B.w, B.h + 0.02, B.z], shade(TEAK, i % 2 ? 1 : 0.95), [0, 1, 0]);
  }
  // rails along the deck edge
  for (let i = 0; i < N; i++) {
    const A = sec(i / N), B = sec((i + 1) / N);
    for (const sg of [-1, 1]) b.rod([sg * (A.w - 0.15), A.h + 1.05, A.z], [sg * (B.w - 0.15), B.h + 1.05, B.z], 0.04, CHROME);
  }
  // swim platform
  b.box(-5.6, 0.3, -L / 2 - 1.8, 5.6, 0.75, -L / 2 + 0.1, TEAK);
  // tiered superstructure: main saloon, upper deck, bridge, each with a glass band
  const deck = (x, z0, z1, y0, y1, glass = true) => {
    b.box(-x, y0, z0, x, y1, z1, WHITE);
    if (glass) {
      b.box(-x - 0.04, y0 + 0.9, z0 + 1, x + 0.04, y1 - 0.5, z1 - 1.5, GLASS);
      b.box(-x + 0.8, y0 + 0.9, z1 - 0.04, x - 0.8, y1 - 0.5, z1 + 0.04, GLASS);
    }
    b.box(-x - 0.35, y1, z0 - 0.4, x + 0.35, y1 + 0.25, z1 + 0.6, WHITE); // overhang
  };
  deck(5.4, -22, 18, H, H + 3.2);
  deck(4.8, -15, 13, H + 3.45, H + 6.2);
  deck(3.8, -3, 10.5, H + 6.45, H + 8.7);
  // raked bridge windscreen
  b.quad([-3.8, H + 6.9, 10.9], [3.8, H + 6.9, 10.9], [3.6, H + 8.6, 9.6], [-3.6, H + 8.6, 9.6], GLASS, [0, 0.6, 1]);
  // radar arch + mast
  for (const sg of [-1, 1]) b.rod([sg * 3.2, H + 8.95, 1], [sg * 1.4, H + 12.5, -0.5], 0.22, WHITE);
  b.box(-1.6, H + 12.3, -1.2, 1.6, H + 12.9, 0.2, WHITE);
  b.cyl(0, -0.5, H + 12.9, H + 13.4, 0.5, 0.5, 10, CHROME);
  // sun deck on the upper deck roof: hot tub and loungers
  const S = H + 6.45;
  b.box(-2.4, S, -14, 2.4, S + 0.7, -9.5, WHITE);
  b.box(-2.1, S + 0.55, -13.7, 2.1, S + 0.72, -9.8, col('#3fb4d8'));
  for (const x of [-3.6, 3.6]) for (const z of [-7.5, -5]) b.box(x - 0.6, S, z - 1, x + 0.6, S + 0.45, z + 1, col('#f4e7c8'));
  // aft party deck: DJ booth, speakers, bar, string lights
  const P0 = YACHT.partyZ[0], P1 = YACHT.partyZ[1];
  b.box(-2.2, H, P1 - 1.6, 2.2, H + 1.15, P1 - 0.6, BLACK);
  b.box(-1.6, H + 1.15, P1 - 1.4, 1.6, H + 1.25, P1 - 0.8, col('#2a2a33'));
  for (const sg of [-1, 1]) {
    b.box(sg * 3.4 - 0.55, H, P1 - 1.4, sg * 3.4 + 0.55, H + 1.9, P1 - 0.5, BLACK);
    b.cyl(sg * 3.4, P1 - 0.48, H + 0.9, H + 0.92, 0.36, 0.36, 10, col('#444')); // woofer
  }
  b.box(-5.6, H, P0 + 1, -4.6, H + 1.1, P0 + 6, col('#d9c39a')); // bar
  const LIGHTS = ['#ff5a6a', '#ffd25a', '#5ad1ff', '#9dff6a', '#ff8ad8'].map(col);
  for (const sg of [-1, 1]) {
    for (let k = 0; k <= 12; k++) {
      const z = P0 + (k / 12) * (P1 - P0 + 1), sag = Math.sin((k / 12) * Math.PI) * 0.5;
      b.box(sg * 5.2 - 0.09, H + 3 - sag - 0.09, z - 0.09, sg * 5.2 + 0.09, H + 3 - sag + 0.09, z + 0.09, LIGHTS[k % 5]);
    }
    b.rod([sg * 5.2, H, P0], [sg * 5.2, H + 3, P0], 0.05, CHROME);
  }
  return {
    sternZ: -L / 2, gunwale: H, noOutboard: true, partyCrew: true,
    driver: [0, H + 6.47, 7.5], // at the helm on the bridge deck
    partyFocus: [0, H + 1.4, (YACHT.partyZ[0] + YACHT.partyZ[1]) / 2], // cinematic camera target
    roofFocus: [0, H + 7.6, -10], // (and the pair dancing up on the roof, for some of its shots)
    // first person just in front of the bridge windscreen, looking out over the bow
    // (inside the bridge the walls would block the view; on the roof, the roof would)
    eye: [0, H + 8.0, 11.6],
  };
}

// ---- partygoers ----
const SKINS = ['#e9c4a3', '#d9a77f', '#b07a56', '#f0d2b8', '#8a5a3c', '#c98f6a'].map(col);

function legs(b, c) {
  b.box(-0.17, 0, -0.08, -0.03, 0.82, 0.08, c);
  b.box(0.03, 0, -0.08, 0.17, 0.82, 0.08, c);
}
function head(b, skin, hair) {
  b.box(-0.06, 1.42, -0.06, 0.06, 1.5, 0.06, skin);
  b.cyl(0, 0, 1.48, 1.74, 0.12, 0.115, 8, skin);
  if (hair) b.cyl(0, -0.02, 1.66, 1.78, 0.13, 0.1, 8, hair);
}

/** a performer in a turquoise turtleneck and a gold chain, arms up */
function turtleneckGeo(sweater, skin, hair) {
  const b = new MeshBuilder(false);
  const gold = col('#e8c24a'), c = col(sweater);
  legs(b, col('#2a2a30'));
  b.box(-0.21, 0.82, -0.12, 0.21, 1.4, 0.12, c);
  b.box(-0.08, 1.38, -0.08, 0.08, 1.5, 0.08, c); // the roll neck
  for (let k = 0; k < 7; k++) {
    const a = (k / 6) * Math.PI;
    b.box(Math.cos(a) * 0.13 - 0.02, 1.36 - Math.sin(a) * 0.2 - 0.02, 0.12, Math.cos(a) * 0.13 + 0.02, 1.36 - Math.sin(a) * 0.2 + 0.02, 0.15, gold);
  }
  b.box(-0.04, 1.1, 0.12, 0.04, 1.18, 0.16, gold);
  b.box(-0.3, 1.2, -0.05, -0.21, 1.9, 0.05, c);
  b.box(0.21, 1.2, -0.05, 0.3, 1.9, 0.05, c);
  head(b, SKINS[skin], col(hair));
  return b.build();
}

/** a guy in a tall top hat and shades, a little off to one side */
function topHatGeo() {
  const b = new MeshBuilder(false);
  const skin = SKINS[4], dark = col('#1c1c22'), jacket = col('#6a2f8a');
  legs(b, col('#2f2f3a'));
  b.box(-0.21, 0.82, -0.12, 0.21, 1.4, 0.12, col('#f4f2ee'));
  b.box(-0.22, 0.85, -0.13, -0.05, 1.38, 0.13, jacket);
  b.box(0.05, 0.85, -0.13, 0.22, 1.38, 0.13, jacket);
  b.box(-0.3, 0.95, -0.05, -0.21, 1.4, 0.05, jacket);
  b.box(0.21, 1.25, -0.05, 0.3, 1.85, 0.05, jacket);
  head(b, skin, null);
  b.box(-0.1, 1.6, 0.1, 0.1, 1.66, 0.13, dark); // shades
  b.cyl(0, 0, 1.72, 1.75, 0.22, 0.22, 10, dark); // brim
  b.cyl(0, 0, 1.75, 2.12, 0.13, 0.14, 10, dark); // crown
  b.cyl(0, 0, 1.75, 1.8, 0.145, 0.145, 10, col('#b03a3a')); // band
  return b.build();
}

/** a guest in a bikini */
function bikiniGeo(i) {
  const b = new MeshBuilder(false);
  const SUIT = ['#e84a6a', '#f2c94c', '#3fb4d8', '#ffffff', '#9b59d0', '#ff8a3d', '#2ecc8f', '#111111', '#ff5ab4'];
  const HAIR = ['#2a1a12', '#c9a04a', '#5a2a18', '#111', '#8a4a2a', '#e8d08a', '#6a3a22'];
  const skin = SKINS[i % SKINS.length], suit = col(SUIT[i % SUIT.length]), hair = col(HAIR[i % HAIR.length]);
  b.box(-0.14, 0, -0.07, -0.03, 0.8, 0.07, skin); // legs
  b.box(0.03, 0, -0.07, 0.14, 0.8, 0.07, skin);
  b.box(-0.16, 0.74, -0.09, 0.16, 0.86, 0.09, suit); // bottoms
  b.box(-0.155, 0.86, -0.085, 0.155, 1.16, 0.085, skin); // waist
  b.box(-0.17, 1.16, -0.1, 0.17, 1.28, 0.11, suit); // top
  b.box(-0.17, 1.28, -0.09, 0.17, 1.38, 0.09, skin); // shoulders
  const up = i % 3 === 0;
  b.box(-0.26, up ? 1.2 : 0.88, -0.04, -0.18, up ? 1.85 : 1.34, 0.04, skin);
  b.box(0.18, 1.2, -0.04, 0.26, 1.82, 0.04, skin);
  head(b, skin, hair);
  b.box(-0.13, 1.38, -0.14, 0.13, 1.7, -0.06, hair); // long hair
  return b.build();
}

/** a mermaid, up on her tail: scales of sea green to a fin, a shell top, long hair, arms up */
function mermaidGeo() {
  const b = new MeshBuilder(false);
  const skin = SKINS[1], tail = col('#2fa58f'), dark = col('#1f7a6a'), shell = col('#b07ad0'), hair = col('#b8432a');
  // the tail: narrowing down from the hips in bands of scales, a fin spread at the bottom
  for (let k = 0; k < 6; k++) {
    const y0 = 0.15 + k * 0.13, w = 0.07 + k * 0.018;
    b.box(-w, y0, -0.07, w, y0 + 0.14, 0.07, k % 2 ? tail : dark);
  }
  b.quad([-0.28, 0, 0.02], [0.28, 0, 0.02], [0.06, 0.2, 0], [-0.06, 0.2, 0], tail, [0, 0, 1]);
  b.quad([0.28, 0, -0.02], [-0.28, 0, -0.02], [-0.06, 0.2, 0], [0.06, 0.2, 0], tail, [0, 0, -1]);
  b.box(-0.155, 0.92, -0.085, 0.155, 1.16, 0.085, skin); // waist
  for (const sg of [-1, 1]) b.box(sg * 0.085 - 0.075, 1.15, 0.06, sg * 0.085 + 0.075, 1.27, 0.11, shell); // the shells
  b.box(-0.17, 1.16, -0.09, 0.17, 1.38, 0.09, skin); // shoulders
  b.box(-0.26, 1.2, -0.04, -0.18, 1.85, 0.04, skin);
  b.box(0.18, 1.2, -0.04, 0.26, 1.82, 0.04, skin);
  head(b, skin, hair);
  b.box(-0.14, 1.05, -0.15, 0.14, 1.72, -0.06, hair); // hair down to her waist
  return b.build();
}

/** the sea god himself: tall, white-bearded, a gold crown, a sea-blue robe over one shoulder, the trident held high */
function poseidonGeo() {
  const b = new MeshBuilder(false);
  const skin = SKINS[2], robe = col('#2c6f9e'), white = col('#efeee8'), gold = col('#e1b437');
  b.box(-0.15, 0, -0.08, -0.03, 0.85, 0.08, skin); // legs, bare under the robe
  b.box(0.03, 0, -0.08, 0.15, 0.85, 0.08, skin);
  b.box(-0.25, 0.55, -0.14, 0.25, 1.15, 0.14, robe); // the robe's skirt
  b.box(-0.24, 1.1, -0.13, 0.24, 1.48, 0.13, skin); // a broad chest
  b.box(-0.25, 1.05, -0.14, 0.05, 1.5, 0.14, robe); // over the left shoulder
  b.box(-0.34, 1.05, -0.06, -0.24, 1.45, 0.06, skin); // the left arm, down
  b.box(0.24, 1.3, -0.06, 0.34, 2.0, 0.06, skin); // the right, up with the trident
  b.cyl(0, 0, 1.48, 1.78, 0.13, 0.12, 8, skin);
  b.cyl(0, -0.02, 1.68, 1.84, 0.135, 0.11, 8, white); // white hair
  b.box(-0.12, 1.42, 0.06, 0.12, 1.62, 0.16, white); // and the beard
  for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; b.box(Math.sin(a) * 0.12 - 0.025, 1.8, Math.cos(a) * 0.12 - 0.025, Math.sin(a) * 0.12 + 0.025, 1.95, Math.cos(a) * 0.12 + 0.025, gold); } // the crown's points
  b.cyl(0, 0, 1.78, 1.83, 0.14, 0.14, 10, gold);
  // the trident: a gold shaft up from his raised hand, three prongs on top
  b.box(0.27, 0.4, -0.02, 0.31, 2.6, 0.02, gold);
  b.box(0.15, 2.55, -0.02, 0.43, 2.6, 0.02, gold);
  for (const x of [0.15, 0.29, 0.43]) b.box(x - 0.02, 2.6, -0.02, x + 0.02, 2.9, 0.02, gold);
  return b.build();
}

/**
 * The people aboard, as a Group in yacht space: three performers centre stage
 * by the DJ booth, the top-hat guy a little off to the side, and guests in
 * bikinis dancing on the aft deck; up on the roof by the hot tub, a mermaid and the sea god. Each mesh's
 * userData drives the dancing (see danceCrew).
 */
export function partyCrew(material) {
  const g = new THREE.Group();
  const add = (geo, x, y, z, yaw = Math.PI) => {
    const m = new THREE.Mesh(geo, material);
    m.castShadow = true;
    m.position.set(x, y, z);
    m.rotation.y = yaw;
    m.userData = { x, y, z, yaw, ph: Math.random() * 6.28, sp: 0.9 + Math.random() * 0.4 };
    g.add(m);
  };
  const H = YACHT.deckY + 0.02, [P0, P1] = YACHT.partyZ;
  const stage = P1 - 2.6; // just aft of the DJ booth, facing the crowd at the stern
  add(turtleneckGeo('#2bb5b0', 0, '#3a2a1a'), -1.0, H, stage);
  add(turtleneckGeo('#2bb5b0', 3, '#6a4a2a'), 0, H, stage - 0.3);
  add(turtleneckGeo('#2bb5b0', 1, '#1a1a1a'), 1.0, H, stage);
  add(topHatGeo(), 3.0, H, stage + 0.4, Math.PI - 0.35);
  for (let i = 0; i < 14; i++) {
    const row = i < 7 ? 0 : 1, k = i % 7;
    add(bikiniGeo(i), -3.6 + k * 1.2 + row * 0.6, H, P0 + 3.2 + row * 1.6, (Math.random() - 0.5) * 0.8);
  }
  // up on the roof, from the song: a mermaid and the sea god
  add(mermaidGeo(), -2.8, YACHT.deckY + 6.47, -9, Math.PI * 0.6);
  add(poseidonGeo(), 2.8, YACHT.deckY + 6.47, -11, -Math.PI * 0.6);
  return g;
}

/** bounce everyone to a 128 bpm beat */
export function danceCrew(g, t) {
  const beat = t * (128 / 60) * Math.PI;
  for (const m of g.children) {
    const u = m.userData;
    m.position.y = u.y + Math.abs(Math.sin(beat + u.ph)) * 0.12 * u.sp;
    m.rotation.y = u.yaw + Math.sin(beat * 0.5 + u.ph) * 0.4;
    m.rotation.z = Math.sin(beat + u.ph) * 0.08;
  }
}
