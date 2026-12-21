// The paint shop: your own colours for each boat's hull, trim and seats, a flag
// at the stern and a name painted across the transom. Colours are swapped as the
// boat is built (MeshBuilder.remap: the model's own colour -> yours), so every
// model works without knowing about it; the flag and the name plate are their
// own small meshes on the boat. Saved in settings (settings.paint per boat,
// settings.boatName and settings.flag for all of them), and seen in photos like
// the rest of the boat.
import * as THREE from 'three';
import { col } from '../world/meshbuilder.js';
import { settings, saveSettings } from '../core/settings.js';

// each boat's own colours that the paint shop may change
const KEYS = {
  skiff: { hull: ['#f0d27a'], trim: ['#e0662e'] },
  dinghy: { hull: ['#3f93cf'], trim: ['#f4f1ea'] },
  runabout: { hull: ['#a3221f'], trim: ['#d8b04a'], uph: ['#e9e2d0'] },
  speedboat: { hull: ['#121215'], trim: ['#b0141c'], uph: ['#3a2326'] },
  fanboat: { hull: ['#5a1420'], trim: ['#c9a24a'], uph: ['#8e1f24'] },
  taxi: { hull: ['#7b4a2b'], trim: ['#e8e0cc'] },
  topo: { hull: ['#e9e4d8'], trim: ['#b03a2e'] },
  police: { hull: ['#2f5fa8'], trim: ['#f1eee6'] },
  ambulance: { hull: ['#f1eee6'], trim: ['#e8742a'] },
  gondola: { hull: ['#17171a', '#121214'], trim: ['#b08a3a'], uph: ['#8e1f24'] },
  sailboat: { hull: ['#f3efe6'], trim: ['#1f3f66'] },
  vaporetto: { hull: ['#3a3d40'], trim: ['#111111'] },
  hydrofoil: { hull: ['#efe6d2'], trim: ['#7a1f2b'] },
  fireboat: { hull: ['#b3221c'], trim: ['#efece4'] },
  duck: { hull: ['#f2c230'], trim: ['#c8402e'] },
  seaplane: { hull: ['#efe6d0'], trim: ['#a8262b'] },
};

// Venetian colours: lacquers, pigments and metals
export const PAINTS = {
  hull: [
    ['', 'Original'], ['#141416', 'Gondola black'], ['#5a1420', 'Oxblood'], ['#1f4a3c', 'Lagoon green'],
    ['#1d3a6e', 'Ultramarine'], ['#c98a2e', 'Ochre'], ['#efe6d2', 'Istrian white'], ['#7a4526', 'Mahogany'],
    ['#2f7f86', 'Murano teal'], ['#c4553a', 'Terracotta'], ['#d4af37', 'Gold leaf', 'lions'],
  ],
  trim: [
    ['', 'Original'], ['#c9a24a', 'Gold'], ['#f2efe6', 'White'], ['#b8312f', 'Red'], ['#141416', 'Black'], ['#2f6fb3', 'Blue'], ['#3f8a5a', 'Green'],
  ],
  uph: [
    ['', 'Original'], ['#8e1f24', 'Red velvet'], ['#e9e2d0', 'Cream leather'], ['#1f2f5c', 'Navy'], ['#2f5a3a', 'Bottle green'], ['#c9a24a', 'Gold damask'], ['#5a2f5a', 'Doge purple'],
  ],
};
export const FLAGS = [
  ['', 'No flag'], ['serenissima', 'Serenissima'], ['tricolore', 'Tricolore'], ['regatta', 'Regatta'], ['pennant', 'Pennant'], ['lion', 'Golden lion', 'lions'],
];

/** this boat's chosen colours: { hull, trim, uph } (empty = the boat's own) */
export function paintFor(type) {
  return (settings.paint && settings.paint[type]) || {};
}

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
function plateTexture(name) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const g = c.getContext('2d');
  g.font = 'italic 600 58px "Iowan Old Style", Palatino, Georgia, serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeStyle = 'rgba(20, 14, 8, 0.8)';
  g.strokeText(name, 256, 50);
  g.fillStyle = '#e6c35c';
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
  const name = (settings.boatName || '').trim();
  if (name && info.plates) {
    // name plates placed by the model itself: [x, y, z, width, yaw] (yaw 0 faces
    // aft; ±π/2 the sides, as a plane wears its registration)
    for (const [px, py, pz, pw, yaw = 0] of info.plates) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(pw, pw * 0.19), new THREE.MeshBasicMaterial({ map: plateTexture(name), transparent: true, depthWrite: false, toneMapped: false }));
      m.position.set(px, py, pz);
      m.rotation.y = Math.PI + yaw;
      m.renderOrder = 2;
      grp.add(m);
    }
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
      if (zMin < 0 && Math.abs(zMin - pz) < 0.15) pz = zMin - 0.025; // a pointed stern (gondola) keeps its own spot
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(pw, pw * 0.19), new THREE.MeshBasicMaterial({ map: plateTexture(name), transparent: true, depthWrite: false, toneMapped: false }));
    m.position.set(px, py, pz);
    m.rotation.y = Math.PI; // facing aft
    m.renderOrder = 2;
    grp.add(m);
  }
  const kind = settings.flag || '';
  let cloth = null;
  if (kind) {
    const at = info.flag || [halfBeam * 0.7, (info.gunwale ?? 0.6), (info.sternZ ?? -2) + 0.25];
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 5), new THREE.MeshLambertMaterial({ color: 0x8a6a2c }));
    staff.position.set(at[0], at[1] + 0.55, at[2]);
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
