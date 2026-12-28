// The paint shop: your own colours for each boat's hull, trim and seats, a flag
// at the stern and a name painted across the transom. Colours are swapped as the
// boat is built (MeshBuilder.remap: the model's own colour -> yours), so every
// model works without knowing about it; the flag and the name plate are their
// own small meshes on the boat. Saved in settings (settings.paint per boat, its flag
// and name too, and the lettering's colour), and seen in photos like the rest of the boat.
import * as THREE from 'three';
import { MeshBuilder, col } from '../world/meshbuilder.js';
import { settings, saveSettings } from '../core/settings.js';
import { N_LIONS, LANTERN_LIONS } from '../missions/lions/index.js';
import { lanternLight } from '../environment/nightLights.js';

// each boat's own colours that the paint shop may change
const KEYS = {
  skiff: { hull: ['#f0d27a'], trim: ['#e0662e'] },
  dinghy: { hull: ['#3f93cf'], trim: ['#f4f1ea'] },
  runabout: { hull: ['#a3221f'], trim: ['#d8b04a'], uph: ['#e9e2d0'] },
  speedboat: { hull: ['#121215'], trim: ['#b0141c'], uph: ['#3a2326'] },
  fanboat: { hull: ['#5a1420'], trim: ['#c9a24a'], uph: ['#8e1f24'] },
  taxi: { hull: ['#7b4a2b'], trim: ['#e8e0cc'] },
  topo: { hull: ['#e9e4d8'], trim: ['#b03a2e'] },
  market: { hull: ['#2f6b5a'], trim: ['#f2d23c'] },
  rubbish: { hull: ['#eeece6'], trim: ['#2f8a4a'] },
  police: { hull: ['#2f5fa8'], trim: ['#f1eee6'] },
  ambulance: { hull: ['#f1eee6'], trim: ['#e8742a'] },
  gondola: { hull: ['#17171a', '#121214'], trim: ['#b08a3a'], uph: ['#8e1f24'] },
  sailboat: { hull: ['#f3efe6'], trim: ['#1f3f66'] },
  vaporetto: { hull: ['#3a3d40'], trim: ['#111111'] },
  hydrofoil: { hull: ['#efe6d2'], trim: ['#7a1f2b'] },
  fireboat: { hull: ['#b3221c'], trim: ['#efece4'] },
  duck: { hull: ['#f2c230'], trim: ['#c8402e'] },
  seaplane: { hull: ['#efe6d0'], trim: ['#a8262b'] },
  heli: { hull: ['#d9541e'], trim: ['#1f2a3a'] },
  minisub: { hull: ['#f2c230'], trim: ['#1f2a3a'] },
  tourist: { hull: ['#efece4'], trim: ['#1d5fa8'] },
};

// Venetian colours: lacquers, pigments and metals
export const PAINTS = {
  hull: [
    ['', 'Original'], ['#141416', 'Gondola black'], ['#5a1420', 'Oxblood'], ['#1f4a3c', 'Lagoon green'],
    ['#1d3a6e', 'Ultramarine'], ['#c98a2e', 'Ochre'], ['#efe6d2', 'Limestone white'], ['#7a4526', 'Mahogany'],
    ['#2f7f86', 'Glass teal'], ['#c4553a', 'Terracotta'], ['#d8bfb0', 'Rose marble', 'lions3'], ['#d4af37', 'Gold leaf', 'lions'],
  ],
  trim: [
    ['', 'Original'], ['#c9a24a', 'Gold'], ['#f2efe6', 'White'], ['#b8312f', 'Red'], ['#141416', 'Black'], ['#2f6fb3', 'Blue'], ['#3f8a5a', 'Green'], ['#36a9bd', 'Blown glass', 'lions6'],
  ],
  uph: [
    ['', 'Original'], ['#8e1f24', 'Red velvet'], ['#e9e2d0', 'Cream leather'], ['#1f2f5c', 'Navy'], ['#2f5a3a', 'Bottle green'], ['#c9a24a', 'Gold damask'], ['#5a2f5a', 'Royal purple'],
  ],
  // the colour of the name's lettering
  letters: [
    ['', 'Gilt'], ['#f4efe4', 'White'], ['#141416', 'Black'], ['#b8312f', 'Red'], ['#1f2f5c', 'Navy'], ['#2f6a45', 'Green'], ['#c9ccd2', 'Silver'], ['#36a9bd', 'Teal'],
  ],
};
const GILT = '#e6c35c';
// ---- the figurehead: a winged lion on the stem, bronze (all seventeen bronze lions), silver (25 worlds' silver
// lions) or gold (5 gold lions); Boats panel ----
const figGeos = {};
/** a lion at the bow, sized to the boat; hullGeo finds the stem (model units); kind 'bronze' | 'silver' | 'gold' */
/** the lion itself, one geometry for every boat */
function figureGeo(kind, modelLion) {
  if (!figGeos[kind]) {
    const b = new MeshBuilder(false);
    modelLion(b, kind === 'silver' ? 'silver' : kind === 'gold', false);
    figGeos[kind] = b.build();
    figGeos[kind].computeBoundingBox();
  }
  return figGeos[kind];
}
export function buildFigurehead(hullGeo, halfBeam, material, modelLion, kind = 'bronze') {
  const figGeo = figureGeo(kind, modelLion);
  // the stem: the farthest-forward point of the hull, and the highest point near it
  const a = hullGeo.attributes.position;
  let zMax = -Infinity;
  for (let i = 0; i < a.count; i++) if (Math.abs(a.getX(i)) < halfBeam * 0.5) zMax = Math.max(zMax, a.getZ(i));
  let yTop = -Infinity;
  for (let i = 0; i < a.count; i++) if (a.getZ(i) > zMax - halfBeam * 0.25 && Math.abs(a.getX(i)) < halfBeam * 0.5) yTop = Math.max(yTop, a.getY(i));
  const s = Math.max(0.22, Math.min(4, halfBeam * 0.2));
  const m = new THREE.Mesh(figGeo, material);
  m.castShadow = true;
  m.userData.shared = true; // (one geometry for every boat)
  m.scale.setScalar(s);
  m.position.set(0, yTop - 0.1 * s, zMax - 0.55 * s);
  m.userData.figurehead = true;
  m.userData.zBack = m.position.z + figGeo.boundingBox.min.z * s; // (the searchlight mounts behind this)
  m.userData.yTop = m.position.y + figGeo.boundingBox.max.y * s;
  return m;
}

/** the lion lantern: a bronze lion over a lit glass, on a post at the stern where the white stern light was (at: the
 *  light's place, in the boat's own space; deck: how far under it the post goes down; k: a metre in that space) */
export function buildLantern(at, deck, k, material, modelLion) {
  const g = new THREE.Group(), b = new MeshBuilder(false), bronze = col('#8a6a34'), dark = col('#5e4722');
  if (deck > 0.05) b.cyl(0, 0, -deck, 0.02 * k, 0.035 * k, 0.03 * k, 6, dark);
  b.cyl(0, 0, 0, 0.05 * k, 0.18 * k, 0.18 * k, 6, bronze);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, x = Math.cos(a) * 0.15 * k, z = Math.sin(a) * 0.15 * k; b.rod([x, 0.05 * k, z], [x, 0.4 * k, z], 0.013 * k, dark); }
  b.cyl(0, 0, 0.4 * k, 0.52 * k, 0.2 * k, 0.11 * k, 6, bronze);
  const cage = new THREE.Mesh(b.build(), material);
  cage.castShadow = true;
  const lion = new THREE.Mesh(figureGeo('bronze', modelLion), material);
  lion.userData.shared = true;
  const s = 0.27 * k;
  lion.scale.setScalar(s);
  lion.position.set(0, 0.52 * k - lion.geometry.boundingBox.min.y * s, 0);
  const flame = lanternLight(0.115 * k);
  flame.position.y = 0.22 * k;
  g.add(cage, lion, flame);
  g.position.set(...at);
  g.userData.lantern = true;
  return g;
}

/** how many core lions unlock a paint or flag tagged `lock` (untagged: none) */
export const LION_LOCKS = { lions3: 3, lions6: 6, lions9: 9, lantern: LANTERN_LIONS, lions: N_LIONS }; // (every core lion, missions/lions/index.js)
export const lionsNeeded = (lock) => LION_LOCKS[lock] || 0;

export const FLAGS = [
  ['', 'No flag'], ['serenissima', 'Old Republic'], ['tricolore', 'Tricolore'], ['regatta', 'Regatta'], ['pennant', 'Pennant'], ['doge', 'Lion standard', 'lions9'], ['lion', 'Winged lion', 'lions'],
];

/** this boat's own look: { hull, trim, uph, letters } colours, its flag and its name (empty = the boat's own) */
export function paintFor(type) {
  return (settings.paint && settings.paint[type]) || {};
}

/** older saves kept one flag and one name for every boat (settings.flag, settings.boatName): give each boat them as
 *  its own, once */
export function migratePaint() {
  const was = { flag: settings.flag, name: (settings.boatName || '').trim() };
  if (!was.flag && !was.name) return;
  settings.paint = settings.paint || {};
  for (const type of Object.keys(KEYS))
    for (const part of ['flag', 'name']) if (was[part] && !(part in paintFor(type))) settings.paint[type] = { ...paintFor(type), [part]: was[part] };
  delete settings.flag;
  delete settings.boatName;
  saveSettings();
}

/** the same name on every boat (the paint shop's "Apply to all") */
export function nameAll(name) {
  settings.paint = settings.paint || {};
  for (const type of Object.keys(KEYS)) settings.paint[type] = { ...paintFor(type), name };
  saveSettings();
}

/** part: 'hull', 'trim', 'uph', 'letters' (a colour), 'flag' (a FLAGS kind) or 'name'; '' for the boat's own */
export function setPaint(type, part, value) {
  settings.paint = settings.paint || {};
  settings.paint[type] = { ...paintFor(type), [part]: value };
  saveSettings();
}

/** before building the boat: swap its own colours for the chosen ones */
export function applyPaint(builder, type) {
  const keys = KEYS[type], p = paintFor(type);
  if (!keys) return;
  const map = new Map();
  for (const part of ['hull', 'trim', 'uph']) {
    if (!p[part] || !keys[part]) continue;
    for (const hex of keys[part]) map.set(col(hex), col(p[part]));
  }
  builder.remap = map.size ? map : null;
}

/** whether this boat has anything to repaint (the hidden yacht and the barge don't) */
export const paintable = (type) => !!KEYS[type];

// ---- the flag ----
function flagTexture(kind) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 80;
  const g = c.getContext('2d');
  if (kind === 'tricolore') {
    ['#1f8a4c', '#f4f1ea', '#c8282e'].forEach((f, i) => { g.fillStyle = f; g.fillRect((i * 128) / 3, 0, 128 / 3 + 1, 80); });
  } else if (kind === 'regatta') {
    for (let x = 0; x < 8; x++) for (let y = 0; y < 5; y++) { g.fillStyle = (x + y) % 2 ? '#141414' : '#f4f1ea'; g.fillRect(x * 16, y * 16, 16, 16); }
  } else if (kind === 'pennant') {
    g.fillStyle = paintFor(settings.boat).trim || '#c9a24a';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(128, 40); g.lineTo(0, 80); g.fill();
  } else if (kind === 'doge') {
    // the lion standard: crimson and gold, a crown over a golden lion
    g.fillStyle = '#7d0f1c'; g.fillRect(0, 0, 128, 80);
    g.strokeStyle = '#e7c35a'; g.lineWidth = 5; g.strokeRect(4, 4, 120, 72);
    g.fillStyle = '#e7c35a';
    g.beginPath(); g.moveTo(48, 30); g.quadraticCurveTo(52, 8, 72, 10); g.quadraticCurveTo(84, 14, 80, 30); g.closePath(); g.fill(); // the corno
    g.fillRect(44, 29, 40, 4);
    lionGlyph(g, 64, 52, 0.7);
  } else {
    // the banner of St Mark: crimson with a golden winged lion, and tails
    const gold = kind === 'lion';
    g.fillStyle = gold ? '#d4af37' : '#a3161f';
    g.fillRect(0, 0, 96, 80);
    for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(96, k * 20); g.lineTo(128, k * 20 + 10); g.lineTo(96, k * 20 + 20); g.fill(); }
    g.fillStyle = gold ? '#7a1a1a' : '#e7c35a';
    lionGlyph(g, 46, 42, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** a little winged lion, drawn with canvas paths: centre (x, y), scale s */
export function lionGlyph(g, x, y, s) {
  g.save();
  g.translate(x, y); g.scale(s, s);
  g.beginPath(); // body, crouched, facing left
  g.ellipse(4, 8, 22, 9, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(-18, -2, 10, 0, Math.PI * 2); g.fill(); // maned head
  g.beginPath(); g.moveTo(-6, 2); g.quadraticCurveTo(2, -30, 26, -26); g.quadraticCurveTo(14, -14, 18, -6); g.quadraticCurveTo(8, -10, -2, 2); g.fill(); // wing
  g.fillRect(-16, 12, 5, 12); g.fillRect(16, 12, 5, 12); // legs
  g.beginPath(); g.moveTo(25, 6); g.quadraticCurveTo(38, 2, 34, -10); g.lineWidth = 3; g.strokeStyle = g.fillStyle; g.stroke(); // tail
  g.fillRect(-34, 4, 12, 9); // the open book
  g.restore();
}

// ---- the name across the transom ----
function plateTexture(name, colour = GILT) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const g = c.getContext('2d');
  g.font = 'italic 600 58px "Iowan Old Style", Palatino, Georgia, serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // outlined in whatever reads against it: dark lettering gets a pale edge, pale lettering a dark one
  const v = parseInt(colour.slice(1), 16), lum = 0.3 * (v >> 16) + 0.59 * ((v >> 8) & 255) + 0.11 * (v & 255);
  g.lineWidth = 6; g.strokeStyle = lum < 90 ? 'rgba(245, 238, 224, 0.75)' : 'rgba(20, 14, 8, 0.8)';
  g.strokeText(name, 256, 50);
  g.fillStyle = colour;
  g.fillText(name, 256, 50);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * The flag and the name for the boat just built. info: what its model returned
 * (sternZ, gunwale, optional flag / plate positions); halfBeam in model space.
 * Returns a Group to add to the boat's tilt (or null), with .update(dt, speed).
 */
export function buildDecor(type, info, halfBeam, hullGeo) {
  if (!paintable(type)) return null;
  const grp = new THREE.Group();
  const name = (paintFor(type).name || '').trim();
  const lettering = paintFor(type).letters || GILT;
  // a name plate facing yaw (0 aft; ±π/2 the sides, as a plane wears its registration)
  const plate = (px, py, pz, pw, yaw) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(pw, pw * 0.19), new THREE.MeshBasicMaterial({ map: plateTexture(name, lettering), transparent: true, depthWrite: false, toneMapped: false }));
    m.position.set(px, py, pz);
    m.rotation.y = Math.PI + yaw;
    m.renderOrder = 2;
    grp.add(m);
  };
  if (name && info.plates) {
    // name plates placed by the model itself: [x, y, z, width, yaw]
    for (const [px, py, pz, pw, yaw = 0] of info.plates) plate(px, py, pz, pw, yaw);
  } else if (name && info.sidePlate && hullGeo) {
    // on both sides, where the stern has nowhere flat to wear it (a sub's rounded tail, the gondola's
    // upswept one): sidePlate [z, y, width], set just off the hull's side as built. Found by rays at the hull from
    // either side, across the plate's corners and middle, the outermost hit (the faces of a round low-poly hull
    // stand proud of its corners' heights; and the gondola leans, so each side is its own)
    const [pz, py, pw] = info.sidePlate, ph = pw * 0.19;
    const probe = new THREE.Mesh(hullGeo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), ray = new THREE.Raycaster();
    for (const side of [1, -1]) {
      let x = 0;
      for (const dz of [-0.45, 0, 0.45]) for (const dy of [-0.5, 0, 0.5]) {
        ray.set(new THREE.Vector3(side * 50, py + dy * ph, pz + dz * pw), new THREE.Vector3(-side, 0, 0));
        const hit = ray.intersectObject(probe)[0];
        if (hit) x = side > 0 ? Math.max(x, hit.point.x) : Math.min(x, hit.point.x);
      }
      plate(x + side * 0.02, py, pz, pw, side > 0 ? -Math.PI / 2 : Math.PI / 2);
    }
    probe.material.dispose();
  } else if (name) {
    let [px, py, pz, pw] = info.plate || [0, Math.max(0.15, (info.gunwale ?? 0.6) - 0.28), (info.sternZ ?? -2) - 0.03, Math.min(1.6, halfBeam * 1.5)];
    // just aft of the transom as built, at the plate's height (a model's sternZ is approximate)
    const a = hullGeo?.attributes.position;
    if (a) {
      let zMin = Infinity;
      for (let i = 0; i < a.count; i++) {
        const y = a.getY(i);
        if (Math.abs(a.getX(i) - px) < pw * 0.6 && y > py - 1 && y < py + 0.3) zMin = Math.min(zMin, a.getZ(i));
      }
      if (zMin < 0 && Math.abs(zMin - pz) < 0.15) pz = zMin - 0.025; // (only a small correction: far off, keep the model's)
    }
    plate(px, py, pz, pw, 0);
  }
  const kind = paintFor(type).flag || '';
  let cloth = null;
  if (kind) {
    const at = (info.flag || [halfBeam * 0.7, (info.gunwale ?? 0.6), (info.sternZ ?? -2) + 0.25]).slice();
    // the staff stands on something: find what's under it (deck, gunwale, transom) and run the staff down to
    // it; with nothing there (the hull narrows away aft) step forward and inboard until there is
    const top = at[1] + 1.1;
    let base = at[1];
    if (hullGeo) {
      const probe = new THREE.Mesh(hullGeo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      const rc = new THREE.Raycaster();
      const ground = (x, z) => {
        rc.set(new THREE.Vector3(x, at[1] + 0.35, z), new THREE.Vector3(0, -1, 0)); rc.far = 3;
        const h = rc.intersectObject(probe, false).find((q) => !q.face || Math.abs(q.face.normal.y) > 0.4);
        return h ? h.point.y : null;
      };
      let found = null;
      for (let k = 0; k <= 30 && found == null; k++) {
        const x = at[0] * Math.max(0.3, 1 - k * 0.04), z = at[2] + k * 0.08, y = ground(x, z);
        if (y != null) found = [x, y, z];
      }
      if (found) { at[0] = found[0]; at[2] = found[2]; base = found[1]; }
    }
    const len = Math.max(0.5, top - base);
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, len, 5), new THREE.MeshLambertMaterial({ color: 0x8a6a2c }));
    staff.position.set(at[0], base + len / 2, at[2]);
    grp.add(staff);
    // the cloth: a strip of segments that ripple in the wind of your speed
    const geo = new THREE.PlaneGeometry(0.62, 0.38, 8, 1);
    geo.translate(-0.31, 0, 0); // hoisted at its left edge
    cloth = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: flagTexture(kind), side: THREE.DoubleSide }));
    cloth.position.set(at[0], at[1] + 0.9, at[2]);
    cloth.rotation.y = -Math.PI / 2; // streams aft
    cloth.userData.base = Float32Array.from(geo.attributes.position.array);
    grp.add(cloth);
  }
  let t = Math.random() * 10;
  grp.userData.update = (dt, speed) => {
    if (!cloth) return;
    speed = Number.isFinite(speed) ? speed : 0;
    if (!(dt > 0)) dt = 0;
    t += dt * (3 + Math.min(12, speed) * 0.6);
    const a = cloth.geometry.attributes.position, base = cloth.userData.base;
    const amp = 0.03 + Math.min(0.06, speed * 0.004);
    for (let i = 0; i < a.count; i++) {
      const x = base[i * 3]; // 0 at the staff .. -0.62 at the fly
      a.setZ(i, Math.sin(t + x * 9) * amp * (-x / 0.62));
    }
    a.needsUpdate = true;
  };
  return grp;
}
