// The boat shop: everything a boat and its skipper can wear. Some of it is free, some is earned (so many bronze lions),
// the rest is bought: once, with the money from fares and jobs, and then it's yours on every boat. Only looks, never
// speed. Here: the catalogue, what's yours, and the two things that are built on to a boat (an awning, a lantern).
// The colours, the flag and the name are put on by paint.js, the skipper by models.js. A boat's choices are saved in
// settings.paint[type] and the skipper's in settings.skipper, so other players see them (net.js sends both).
import * as THREE from 'three';
import { MeshBuilder, col } from '../world/meshbuilder.js';
import { settings, saveSettings } from '../core/settings.js';
import { N_LIONS, LANTERN_LIONS } from '../missions/lions/index.js';
import { lanternLight } from '../environment/nightLights.js';

/** how many bronze lions earn a thing tagged with one of these */
export const LION_LOCKS = { lions3: 3, lions6: 6, lions9: 9, lantern: LANTERN_LIONS, lions: N_LIONS };
export const lionsNeeded = (lock) => LION_LOCKS[lock] || 0;

/** part -> [value, name, how it's come by]: nothing (free), a LION_LOCKS tag (earned), or a price in euros (bought).
 *  The first of each is the boat's (or the skipper's) own */
export const SHOP = {
  // lacquers, pigments and metals
  hull: [
    ['', 'Original'], ['#141416', 'Gondola black'], ['#5a1420', 'Oxblood'], ['#1f4a3c', 'Lagoon green'],
    ['#1d3a6e', 'Ultramarine'], ['#c98a2e', 'Ochre'], ['#efe6d2', 'Limestone white'], ['#7a4526', 'Mahogany'],
    ['#2f7f86', 'Glass teal'], ['#c4553a', 'Terracotta'], ['#d8bfb0', 'Rose marble', 'lions3'], ['#d4af37', 'Gold leaf', 'lions'],
    ['#f2bd1d', 'Racing yellow', 400], ['#e77a5f', 'Coral', 400], ['#9ed0b4', 'Mint', 400], ['#43233f', 'Plum', 400], ['#dfe4ea', 'Pearl', 600], ['#b4683c', 'Copper', 800],
  ],
  trim: [
    ['', 'Original'], ['#c9a24a', 'Gold'], ['#f2efe6', 'White'], ['#b8312f', 'Red'], ['#141416', 'Black'], ['#2f6fb3', 'Blue'], ['#3f8a5a', 'Green'], ['#36a9bd', 'Blown glass', 'lions6'],
    ['#e77a5f', 'Coral', 300], ['#7a5aa0', 'Violet', 300], ['#b4683c', 'Copper', 500],
  ],
  uph: [
    ['', 'Original'], ['#8e1f24', 'Red velvet'], ['#e9e2d0', 'Cream leather'], ['#1f2f5c', 'Navy'], ['#2f5a3a', 'Bottle green'], ['#c9a24a', 'Gold damask'], ['#5a2f5a', 'Royal purple'],
    ['#d98a9a', 'Rose silk', 300], ['#2b2b30', 'Black leather', 500],
  ],
  // the colour of the name's lettering, and its hand
  letters: [
    ['', 'Gilt'], ['#f4efe4', 'White'], ['#141416', 'Black'], ['#b8312f', 'Red'], ['#1f2f5c', 'Navy'], ['#2f6a45', 'Green'], ['#c9ccd2', 'Silver'], ['#36a9bd', 'Teal'],
    ['#e0a08c', 'Rose gold', 300], ['#f2bd1d', 'Yellow', 300],
  ],
  font: [['', 'Italic'], ['block', 'Capitals', 300], ['script', 'Script', 500], ['sign', 'Shadowed', 900]],
  finish: [['', 'Satin'], ['gloss', 'High gloss', 2500], ['flake', 'Metal flake', 5000]],
  flag: [
    ['', 'No flag'], ['serenissima', 'Old Republic'], ['tricolore', 'Tricolore'], ['regatta', 'Regatta'], ['pennant', 'Pennant'], ['doge', 'Lion standard', 'lions9'], ['lion', 'Winged lion', 'lions'],
  ],
  awning: [['', 'None'], ['canvas', 'Canvas', 600], ['red', 'Red stripes', 900], ['blue', 'Blue stripes', 900], ['green', 'Green stripes', 900], ['brocade', 'Crimson and gold', 2000]],
  lamp: [['', 'None'], ['storm', 'Storm lantern', 500], ['paper', 'Paper lantern', 700], ['glass', 'Blown glass', 1500]],
  // the skipper's
  who: [['man', 'Man'], ['woman', 'Woman']],
  shirt: [['#2f4f7a', 'Blue'], ['#8e1f24', 'Wine'], ['#2f6b4a', 'Green'], ['#e9e2d0', 'Cream'], ['#1d1d20', 'Black'], ['#d8892a', 'Amber'], ['#5a3a7a', 'Purple'], ['#c9a24a', 'Gold']],
  hat: [['', 'No hat'], ['cap', 'Flat cap'], ['straw', 'Straw boater', 300], ['captain', 'Captain’s cap', 700], ['tricorn', 'Tricorn', 1200]],
  top: [['', 'Shirt'], ['stripes', 'Striped', 300], ['vest', 'Life vest', 400], ['jacket', 'Captain’s jacket', 1500]],
  face: [['', 'Nothing'], ['scarf', 'Red scarf', 300], ['shades', 'Sunglasses', 400]],
};
/** parts that are the skipper's, not a boat's */
export const SKIPPER = ['who', 'shirt', 'hat', 'top', 'face'];

const item = (part, v) => SHOP[part]?.find((q) => q[0] === v);
/** what a thing costs: 0 when it's free, earned, or already bought */
export function price(part, v) {
  const how = item(part, v)?.[2];
  return typeof how === 'number' && !settings.bought?.[`${part}:${v}`] ? how : 0;
}
export const nameOf = (part, v) => item(part, v)?.[1] || '';
/** the bronze lions a thing takes (0: none) */
export const lionsFor = (part, v) => lionsNeeded(item(part, v)?.[2]);
/** it's paid for: yours from now on, on every boat */
export function own(part, v) {
  settings.bought = { ...settings.bought, [`${part}:${v}`]: 1 };
  saveSettings();
}

/** what boat `type` (or the skipper) has on of a part */
export function wearing(type, part) {
  if (!SKIPPER.includes(part)) return settings.paint?.[type]?.[part] || '';
  if (part === 'who') return settings.skipper?.woman ? 'woman' : 'man';
  const v = settings.skipper?.[part];
  if (part === 'shirt') return v || SHOP.shirt[0][0];
  return part === 'hat' && typeof v !== 'string' ? (v === false ? '' : 'cap') : v || ''; // (hats were on or off once)
}
/** put it on (paid for or not: see price) */
export function wear(type, part, v) {
  if (part === 'who') settings.skipper = { ...settings.skipper, woman: v === 'woman' };
  else if (SKIPPER.includes(part)) settings.skipper = { ...settings.skipper, [part]: v };
  else settings.paint = { ...settings.paint, [type]: { ...settings.paint?.[type], [part]: v } };
}
/** Preview a list of { type, part, v } together without saving or changing the boat being driven. */
export function tryingOn(items, fn) {
  if (!items?.length) return fn();
  const { paint, skipper } = settings;
  try {
    for (const it of items) wear(it.type, it.part, it.v);
    return fn();
  } finally { Object.assign(settings, { paint, skipper }); }
}

// ---- the hull's finish ----
const finishes = {};
/** the hull's material: the boats' own, or one that shines */
export function finishMat(kind, material) {
  if (kind !== 'gloss' && kind !== 'flake') return material;
  return (finishes[kind] ||= new THREE.MeshPhongMaterial({
    vertexColors: true, side: THREE.DoubleSide, flatShading: kind === 'flake',
    specular: kind === 'gloss' ? 0x8a8a8a : 0xd8c8a0, shininess: kind === 'gloss' ? 70 : 18,
  }));
}

// ---- things built on to the boat, in the boat's own space ----
/** what stands at `at` ([x, y, z]) stands on something: the hull under it, or, where the hull narrows away, the nearest
 *  spot forward and inboard that has some. Returns { x, z, base } (base: at[1] if nothing's found) */
export function footing(hullGeo, at) {
  const probe = new THREE.Mesh(hullGeo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), rc = new THREE.Raycaster();
  let out = { x: at[0], z: at[2], base: at[1] };
  for (let k = 0; k <= 30; k++) {
    const x = at[0] * Math.max(0.3, 1 - k * 0.04), z = at[2] + k * 0.08;
    rc.set(new THREE.Vector3(x, at[1] + 0.35, z), new THREE.Vector3(0, -1, 0)); rc.far = 3;
    const h = rc.intersectObject(probe, false).find((q) => !q.face || Math.abs(q.face.normal.y) > 0.4);
    if (h) { out = { x, z, base: h.point.y }; break; }
  }
  probe.material.dispose();
  return out;
}

// the open boats an awning fits: over whom, and how far aft and forward of them (m)
const AWNINGS = { skiff: ['driver', 0.7, 1.5], dinghy: ['driver', 0.8, 1.7], gondola: ['passenger', 1, 1], runabout: ['driver', 1.1, 0.7], speedboat: ['driver', 1.1, 0.7] };
export const takesAwning = (type) => type in AWNINGS;
/** a lantern at the stern: any boat, but not the fliers or the subs */
export const takesLamp = (type) => !['seaplane', 'heli', 'minisub', 'tourist'].includes(type);
const CLOTH = { canvas: ['#e4dcc6', '#d9cfb6'], red: ['#b8312f', '#f4efe4'], blue: ['#2f5f9a', '#f4efe4'], green: ['#2f6a45', '#f4efe4'], brocade: ['#7d0f1c', '#d8ac3e'] };

/** an awning on four posts: striped cloth over a low arch, its edge cut in points */
export function buildAwning(kind, type, info, halfBeam, hullGeo, material) {
  const [who, aft, fore] = AWNINGS[type], seat = info[who] || info.driver, b = new MeshBuilder(false);
  const z0 = Math.max(seat[2] - aft, (info.sternZ ?? -99) + 0.2), z1 = seat[2] + fore, eaves = seat[1] + 1.5, rise = 0.22, w = halfBeam * 0.82, pole = col('#c9a24a');
  const N = 10, M = 8, [c0, c1] = CLOTH[kind].map(col);
  const at = (i, z) => { const t = (i / M) * 2 - 1; return [t * w, eaves + rise * (1 - t * t), z]; };
  for (let k = 0; k < N; k++) {
    const za = z0 + ((z1 - z0) * k) / N, zb = z0 + ((z1 - z0) * (k + 1)) / N, c = k % 2 ? c1 : c0;
    for (let i = 0; i < M; i++) b.quad(at(i, za), at(i, zb), at(i + 1, zb), at(i + 1, za), c, [0, 1, 0]);
    for (const s of [0, M]) { // the points along each side
      const p = at(s, za), q = at(s, zb), out = [s ? 1 : -1, 0, 0];
      b.quad(p, q, [q[0], q[1] - 0.08, q[2]], [p[0], p[1] - 0.08, p[2]], c, out);
      const m = [(p[0] + q[0]) / 2, p[1] - 0.17, (p[2] + q[2]) / 2];
      b.quad([p[0], p[1] - 0.08, p[2]], [q[0], q[1] - 0.08, q[2]], m, m, c, out);
    }
  }
  for (const sx of [-1, 1]) for (const z of [z0 + 0.05, z1 - 0.05]) {
    const f = footing(hullGeo, [sx * w * 0.96, seat[1] + 0.45, z]);
    b.rod([f.x, f.base, f.z], [sx * w * 0.97, eaves + 0.02, z], 0.022, pole);
  }
  const m = new THREE.Mesh(b.build(), material);
  m.castShadow = true;
  return m;
}

/** a lantern hung from an iron crook at the stern, over the quarter the flag isn't on; lit after dark */
export function buildLamp(kind, info, halfBeam, hullGeo, material, k = 1) {
  const g = new THREE.Group(), b = new MeshBuilder(false), iron = col('#2b2622'), brass = col('#c9a24a');
  const flag = info.flag || [halfBeam * 0.7, info.gunwale ?? 0.6, (info.sternZ ?? -2) + 0.25], f = footing(hullGeo, [-flag[0], flag[1], flag[2]]);
  const top = Math.max(f.base, flag[1]) + 1.5 * k, hang = [f.x, top - 0.2 * k, f.z - 0.26 * k];
  b.rod([f.x, f.base, f.z], [f.x, top, f.z], 0.022 * k, iron);
  b.rod([f.x, top, f.z], [f.x, top + 0.05 * k, f.z - 0.15 * k], 0.018 * k, iron);
  b.rod([f.x, top + 0.05 * k, f.z - 0.15 * k], [hang[0], top, hang[2]], 0.018 * k, iron);
  const ring = (y0, y1, r0, r1, c, n = 8) => b.cyl(hang[0], hang[2], hang[1] + y0 * k, hang[1] + y1 * k, r0 * k, r1 * k, n, c);
  if (kind === 'paper') {
    const c = [col('#d8402e'), col('#e8663a')], R = [0.07, 0.15, 0.19, 0.19, 0.15, 0.07];
    for (let i = 0; i < 5; i++) ring(-0.4 + i * 0.075, -0.4 + (i + 1) * 0.075, R[i], R[i + 1], c[i % 2], 10);
    ring(-0.03, 0.02, 0.07, 0.07, brass); ring(-0.5, -0.4, 0.015, 0.06, brass);
  } else if (kind === 'glass') {
    const c = [col('#36a9bd'), col('#7fd0d8'), col('#d8ac3e'), col('#36a9bd')], R = [0.03, 0.12, 0.17, 0.13, 0.05];
    for (let i = 0; i < 4; i++) ring(-0.45 + i * 0.1, -0.45 + (i + 1) * 0.1, R[i], R[i + 1], c[i], 10);
    ring(-0.05, 0.02, 0.06, 0.03, brass);
  } else {
    ring(-0.4, -0.32, 0.13, 0.13, brass); ring(-0.1, 0, 0.14, 0.04, brass);
    for (let i = 0; i < 4; i++) { const a = (i + 0.5) * Math.PI / 2, x = hang[0] + Math.cos(a) * 0.11 * k, z = hang[2] + Math.sin(a) * 0.11 * k; b.rod([x, hang[1] - 0.33 * k, z], [x, hang[1] - 0.09 * k, z], 0.01 * k, brass); }
  }
  const m = new THREE.Mesh(b.build(), material);
  m.castShadow = true;
  const flame = lanternLight((kind === 'storm' ? 0.08 : 0.05) * k);
  flame.position.set(hang[0], hang[1] - (kind === 'storm' ? 0.21 : 0.46) * k, hang[2]);
  g.add(m, flame);
  return g;
}
