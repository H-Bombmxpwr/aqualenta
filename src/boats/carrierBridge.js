// Inside the aircraft carrier's bridge, which you stand in (just behind the captain) in the first-person view: the
// console and its screens under the windows, the helm, the chart table, the table where the flight deck's aircraft are
// pushed about as models, the radar desks along the back, and the watch at work at all of it. Look all the way round.
// The room itself (its walls, windows and roof) is carrierModel.js's; this is what's in it, drawn only from close by.
// Everything's measured from the middle of its front window, at the floor: +x to port, -z into the room.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';

const W = 5.1, D = 8.03, H = 3.18; // half its width, its depth and its height, inside
const SEE = 140; // m: drawn from nearer than this

const WALL = col('#aab5ae'), CEIL = col('#c3c8c1'), FLOOR = col('#39464f'), MAT = col('#262b30'), DESK = col('#6f7b82'), DARK = col('#22272c');
const STEEL = col('#9aa2a8'), BRASS = col('#b8934a'), RED = col('#b5322a'), WHITE = col('#e9e8e0'), LEATHER = col('#5a3426'), GREEN = col('#4d8a5c');
const NAVY = col('#27304a'), KHAKI = col('#b49d70'), BLUE = col('#43587a'), BOOT = col('#17181a');
const SKIN = ['#c99a76', '#8a5a3c', '#e0b48f', '#6e4530'].map((c) => col(c)), HAIR = ['#2a1d14', '#17120f', '#7a5530', '#1a1512'].map((c) => col(c));

// ---- the screens: one picture of 4 x 4 little ones, drawn once ----
const CELL = { radar: 0, chart: 1, text: 2, gauges: 3, deck: 4, compass: 5, wave: 6, table: 7, light: 8, board: 9, clock: 10, dial: 11 };
function drawScreens() {
  const S = 256, cv = document.createElement('canvas');
  cv.width = cv.height = S * 4;
  const c = cv.getContext('2d');
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cell = (name, bg, draw) => {
    const k = CELL[name];
    c.save(); c.translate((k % 4) * S, Math.floor(k / 4) * S);
    c.beginPath(); c.rect(0, 0, S, S); c.clip();
    c.fillStyle = bg; c.fillRect(0, 0, S, S);
    draw(); c.restore();
  };
  const line = (colour, w, ...p) => { c.strokeStyle = colour; c.lineWidth = w; c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); };
  const ring = (colour, w, x, y, r) => { c.strokeStyle = colour; c.lineWidth = w; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke(); };
  const spot = (colour, x, y, r) => { c.fillStyle = colour; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); };
  // lines of "writing", as short strokes
  const lines = (colour, x0, y0, x1, step, n, h = 7) => { c.fillStyle = colour; for (let i = 0; i < n; i++) for (let x = x0; x < x1 - 20;) { const w = 10 + rnd() * 34; if (rnd() > 0.15) c.fillRect(x, y0 + i * step, Math.min(w, x1 - x), h); x += w + 9; } };
  cell('radar', '#04140c', () => {
    for (const r of [38, 76, 114]) ring('#1f8a4c', 2, 128, 128, r);
    line('#176b3b', 1.5, [128, 10], [128, 246]); line('#176b3b', 1.5, [10, 128], [246, 128]);
    for (let i = 0; i < 16; i++) { const a = rnd() * 6.28, r = 25 + rnd() * 85; spot(i % 4 ? '#5dffa0' : '#ffd35d', 128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 3.5); }
  });
  cell('chart', '#dfe6d6', () => {
    c.fillStyle = '#e4cf9c'; c.beginPath(); c.moveTo(0, 0); c.lineTo(110, 0); c.bezierCurveTo(130, 60, 40, 90, 70, 150); c.bezierCurveTo(80, 200, 20, 210, 0, 256); c.fill();
    c.beginPath(); c.ellipse(185, 80, 26, 15, 0.5, 0, 7); c.fill();
    for (let i = 1; i < 8; i++) { line('#a9bdb8', 1, [i * 32, 0], [i * 32, 256]); line('#a9bdb8', 1, [0, i * 32], [256, i * 32]); }
    for (let i = 0; i < 40; i++) { c.fillStyle = '#6a7d80'; c.fillRect(100 + rnd() * 150, 20 + rnd() * 225, 6, 3); }
    ring('#8a4a8a', 2, 200, 195, 32); line('#b0302a', 3, [110, 240], [140, 160], [215, 115], [240, 20]);
  });
  cell('text', '#061019', () => { lines('#67c7ff', 16, 20, 236, 19, 12); c.fillStyle = '#ffb84d'; c.fillRect(16, 134, 120, 9); });
  cell('gauges', '#0b1218', () => {
    for (let i = 0; i < 6; i++) { const h = 50 + rnd() * 130; c.fillStyle = '#16303f'; c.fillRect(20 + i * 38, 30, 24, 190); c.fillStyle = i === 4 ? '#ffb13a' : '#49d18a'; c.fillRect(20 + i * 38, 220 - h, 24, h); }
    lines('#8fb6c8', 20, 234, 236, 10, 1);
  });
  cell('deck', '#0a1722', () => {
    c.fillStyle = '#33424f'; c.beginPath(); [[58, 236], [186, 236], [206, 150], [186, 60], [160, 18], [110, 18], [58, 90]].forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.fill();
    line('#e8e8e0', 3, [150, 230], [82, 70]); line('#e2bf2e', 3, [140, 120], [140, 24]); line('#e2bf2e', 3, [166, 120], [166, 40]);
    for (const [x, y] of [[180, 200], [186, 180], [190, 160], [190, 140], [78, 200], [140, 110]]) { c.fillStyle = '#7fd0ff'; c.beginPath(); c.moveTo(x, y - 9); c.lineTo(x + 7, y + 6); c.lineTo(x - 7, y + 6); c.fill(); }
  });
  cell('compass', '#0b1014', () => {
    ring('#d9d4c4', 4, 128, 128, 104);
    for (let i = 0; i < 36; i++) { const a = (i / 36) * 6.283, r = i % 9 ? 92 : 78; line('#d9d4c4', i % 9 ? 2 : 5, [128 + Math.cos(a) * 102, 128 + Math.sin(a) * 102], [128 + Math.cos(a) * r, 128 + Math.sin(a) * r]); }
    line('#ff6a4d', 7, [128, 128], [172, 62]);
  });
  cell('wave', '#04120f', () => { for (const [y, a, w] of [[70, 26, 14], [150, 40, 25], [215, 12, 6]]) { const p = []; for (let x = 0; x <= 256; x += 4) p.push([x, y + Math.sin(x / w) * a * (0.4 + 0.6 * Math.sin(x / 61) ** 2)]); line('#58ffb0', 3, ...p); } });
  cell('table', '#0a1420', () => { for (let i = 0; i < 9; i++) { c.fillStyle = i % 2 ? '#122436' : '#0d1b2a'; c.fillRect(8, 14 + i * 26, 240, 24); c.fillStyle = ['#49d18a', '#49d18a', '#ffb13a', '#ff6a4d'][Math.floor(rnd() * 4)]; c.fillRect(14, 20 + i * 26, 12, 12); lines('#a9c8dc', 38, 22 + i * 26, 240, 1, 1, 8); } });
  cell('light', '#fff6df', () => {});
  cell('board', '#16211f', () => { for (let i = 0; i < 7; i++) line('#5f7a72', 1.5, [8, 30 + i * 32], [248, 30 + i * 32]); for (const x of [66, 130, 196]) line('#5f7a72', 1.5, [x, 8], [x, 248]); for (let i = 0; i < 7; i++) lines(i === 2 ? '#ff9a8a' : i % 3 ? '#e8f3c0' : '#9fe0ff', 14, 40 + i * 32, 244, 1, 1, 5); });
  cell('clock', '#eceadf', () => { ring('#2a2d31', 12, 128, 128, 116); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; line('#2a2d31', 7, [128 + Math.cos(a) * 98, 128 + Math.sin(a) * 98], [128 + Math.cos(a) * 82, 128 + Math.sin(a) * 82]); } line('#2a2d31', 10, [128, 128], [84, 100]); line('#2a2d31', 7, [128, 128], [178, 66]); });
  cell('dial', '#101418', () => { ring('#d9d4c4', 5, 128, 128, 108); for (let i = 0; i <= 10; i++) { const a = 2.3 + (i / 10) * 4.8; line('#d9d4c4', 5, [128 + Math.cos(a) * 100, 128 + Math.sin(a) * 100], [128 + Math.cos(a) * 80, 128 + Math.sin(a) * 80]); } line('#ffb13a', 8, [128, 128], [70, 88]); spot('#d9d4c4', 128, 128, 10); });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** a flat picture w by h facing +z, its cell of the sheet laid over it */
function pane(name, w, h) {
  const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv, k = CELL[name];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, ((k % 4) + 0.01 + uv.getX(i) * 0.98) / 4, 1 - (Math.floor(k / 4) + 0.99 - uv.getY(i) * 0.98) / 4);
  return g;
}

// ---- the watch ----
// someone's body (standing, or sat with their hips at 0.5 m), head and arms apart so they move
const HIP = 0.5;
function body(b, { shirt, trousers = NAVY, sit }) {
  const y = sit ? HIP : 0.86;
  for (const s of [-1, 1]) {
    const x = s * 0.11;
    if (sit) { b.box(x - 0.085, HIP - 0.08, -0.05, x + 0.085, HIP + 0.1, 0.46, trousers, { bottom: true }); b.box(x - 0.075, 0.08, 0.32, x + 0.075, HIP, 0.46, trousers); b.box(x - 0.08, 0, 0.3, x + 0.08, 0.1, 0.56, BOOT); } else { b.box(x - 0.085, 0.08, -0.09, x + 0.085, y, 0.09, trousers); b.box(x - 0.085, 0, -0.1, x + 0.085, 0.1, 0.17, BOOT); }
  }
  b.box(-0.21, y, -0.12, 0.21, y + 0.58, 0.12, shirt);
  b.box(-0.215, y, -0.125, 0.215, y + 0.06, 0.125, BOOT); // (the belt)
  b.box(-0.05, y + 0.56, -0.05, 0.05, y + 0.66, 0.05, SKIN[0]);
}
function head(b, { k = 0, cap, headset }) {
  b.box(-0.1, 0, -0.11, 0.1, 0.25, 0.11, SKIN[k]);
  b.box(-0.025, 0.08, 0.1, 0.025, 0.14, 0.14, SKIN[k]);
  b.box(-0.108, 0.1, -0.125, 0.108, 0.27, 0.03, HAIR[k]);
  if (cap) { b.box(-0.13, 0.22, -0.13, 0.13, 0.31, 0.13, cap); b.box(-0.1, 0.21, 0.12, 0.1, 0.235, 0.22, BOOT); }
  if (headset) { b.box(-0.13, 0.06, -0.05, 0.13, 0.17, 0.05, BOOT); b.box(-0.115, 0.27, -0.03, 0.115, 0.3, 0.03, BOOT); b.rod([0.12, 0.08, 0.03], [0.04, 0.03, 0.17], 0.01, BOOT); }
}
function arm(b, { shirt, k = 0 }) { b.box(-0.055, -0.3, -0.06, 0.055, 0.03, 0.06, shirt); b.box(-0.045, -0.58, -0.045, 0.045, -0.28, 0.045, shade(shirt, 0.96)); b.box(-0.045, -0.68, -0.05, 0.045, -0.57, 0.05, SKIN[k]); }

// who's on watch: where, which way they face (0 ahead, toward the window), and what they're about
const CREW = [
  { do: 'helm', x: 1.9, z: -2.05, yaw: 0, shirt: BLUE, k: 1, cap: BLUE },
  { do: 'lookout', x: -3.3, z: -1.75, yaw: -0.35, shirt: KHAKI, trousers: KHAKI, k: 0, cap: KHAKI },
  { do: 'chart', x: 2.55, z: -4.75, yaw: Math.PI / 2, shirt: KHAKI, trousers: KHAKI, k: 2, lean: 0.22 },
  { do: 'planes', x: -2.35, z: -4.9, yaw: -Math.PI / 2, shirt: col('#d9b52e'), k: 3, lean: 0.24 },
  { do: 'type', x: -4.1, z: -6.55, yaw: Math.PI, shirt: BLUE, k: 0, sit: true, headset: true },
  { do: 'type', x: -2.5, z: -6.55, yaw: Math.PI, shirt: BLUE, k: 3, sit: true, headset: true },
  { do: 'type', x: -0.9, z: -6.55, yaw: Math.PI, shirt: BLUE, k: 2, sit: true, headset: true },
  { do: 'write', x: 3.2, z: -7.42, yaw: Math.PI, shirt: BLUE, k: 1 },
  { do: 'watch', x: 0.75, z: -5.7, yaw: -2.5, shirt: WHITE, k: 0, cap: WHITE },
];

// ---- the room ----
function furnish(b) {
  // linings over the ship's grey steel
  b.box(-W, 0, -D, W, 0.02, -0.15, FLOOR);
  for (let z = -1.5; z > -D; z -= 1.3) b.box(-W, 0.02, z - 0.02, W, 0.024, z, shade(FLOOR, 0.82));
  b.box(-4.4, 0.02, -2.7, 4.4, 0.035, -1.05, MAT); b.box(-4.8, 0.02, -7, -0.2, 0.035, -6.1, MAT);
  b.quad([-W, H, 0], [W, H, 0], [W, H, -D], [-W, H, -D], CEIL, [0, -1, 0]);
  b.box(-W, 0, -D - 0.02, W, H, -D, WALL, { noTop: true });
  for (const s of [-1, 1]) { const x0 = s > 0 ? W - 0.01 : -W, x1 = x0 + 0.01; b.box(x0, 0, -D, x1, 1.05, -0.15, WALL); b.box(x0, 2.9, -D, x1, H, -0.15, WALL); b.box(Math.min(s * W, s * (W - 0.16)), 1.0, -D, Math.max(s * W, s * (W - 0.16)), 1.06, -0.15, STEEL); }
  b.box(-W, 0.9, -D + 0.001, W, 0.98, -D + 0.02, GREEN);
  // overhead: the beams, pipes and a cable tray, and the lamps' frames
  for (let z = -1.6; z > -D; z -= 1.6) b.box(-W, H - 0.14, z - 0.05, W, H, z + 0.05, shade(CEIL, 0.86), { bottom: true });
  for (const [x, r, c] of [[-1.55, 0.05, RED], [-1.4, 0.035, STEEL], [-1.28, 0.035, BRASS], [1.75, 0.06, STEEL]]) b.rod([x, H - 0.2, -0.3], [x, H - 0.2, -D], r, c);
  b.box(2.1, H - 0.24, -D, 2.55, H - 0.2, -0.4, DARK, { bottom: true });
  for (let x = 2.14; x < 2.5; x += 0.09) b.rod([x, H - 0.18, -0.4], [x, H - 0.18, -D], 0.025, [DARK, RED, WHITE][Math.round(x * 11) % 3]);
  for (const [x, z] of LAMPS) b.box(x - 0.68, H - 0.2, z - 0.17, x + 0.68, H - 0.1, z + 0.17, STEEL, { bottom: true });
  b.box(-0.95, H - 0.42, -3.75, -0.65, H - 0.12, -3.5, DARK, { bottom: true }); // a loudspeaker
  b.rod([-4.9, H - 0.42, -1.1], [4.9, H - 0.42, -1.1], 0.02, BRASS); // the grab rail
  for (const x of DIALS) b.box(x - 0.2, H - 0.5, -0.55, x + 0.2, H - 0.1, -0.32, DARK, { bottom: true });

  // the console under the front windows: a sloped desk with its keys and lamps, and the screens standing along it
  b.box(-4.7, 0, -0.85, 4.7, 0.82, -0.17, DESK);
  b.quad([-4.7, 0.82, -1.1], [4.7, 0.82, -1.1], [4.7, 1.0, -0.55], [-4.7, 1.0, -0.55], shade(DESK, 0.8), [0, 1, -0.3]);
  b.quad([-4.7, 0.72, -1.1], [4.7, 0.72, -1.1], [4.7, 0.82, -1.1], [-4.7, 0.82, -1.1], DARK, [0, 0, -1]);
  b.quad([-4.7, 0.72, -1.1], [4.7, 0.72, -1.1], [4.7, 0.6, -0.85], [-4.7, 0.6, -0.85], DARK, [0, -1, 0]);
  b.box(-4.7, 0.82, -0.55, 4.7, 1.0, -0.17, DESK);
  for (let x = -4.5; x < 4.5; x += 0.13) for (let r = 0; r < 3; r++) {
    const n = Math.sin(x * 57.3 + r * 13.1) * 0.5 + 0.5;
    if (n < 0.38 || (x > -0.35 && x < 0.85 && r < 2)) continue;
    const z = -1.0 + r * 0.14, y = 0.82 + (z + 1.1) * 0.327;
    b.box(x, y, z, x + 0.07, y + 0.022, z + 0.07, n > 0.93 ? RED : n > 0.86 ? GREEN : n > 0.8 ? BRASS : n > 0.6 ? WHITE : DARK);
  }
  for (const x of [0.12, 0.42]) { b.box(x - 0.03, 0.84, -1.0, x + 0.03, 0.9, -0.7, DARK); b.rod([x, 0.88, -0.86], [x, 1.08, -0.8], 0.018, STEEL); b.box(x - 0.05, 1.05, -0.84, x + 0.05, 1.12, -0.76, RED); } // the throttles
  for (const [x, , w, h] of FRONT) b.box(x - w / 2 - 0.04, 1.0, -0.4, x + w / 2 + 0.04, 1.03 + h, -0.3, DARK);
  // a telephone and a mug
  for (const [x, z, y] of [[-2.0, -0.8, 0.93], [4.3, -0.8, 0.93], [-0.2, -7.4, 0.76]]) { b.box(x - 0.09, y, z - 0.1, x + 0.09, y + 0.07, z + 0.1, DARK); b.box(x - 0.13, y + 0.07, z - 0.03, x + 0.13, y + 0.12, z + 0.03, BOOT); }
  for (const [x, y, z] of [[1.15, 0.93, -0.78], [-3.25, 0.76, -7.3], [4.7, 0.95, -5.7], [-4.75, 0.95, -5.6]]) b.cyl(x, z, y, y + 0.1, 0.04, 0.04, 8, WHITE);

  // the helm's stand (the wheel turns: BridgeWatch)
  b.box(1.7, 0, -1.55, 2.1, 1.05, -1.25, DESK); b.box(1.76, 1.05, -1.5, 2.04, 1.22, -1.3, BRASS);

  // the captain's chair in the port corner, up on its post
  b.cyl(4.1, -2.2, 0, 0.75, 0.07, 0.07, 8, STEEL); b.cyl(4.1, -2.2, 0, 0.05, 0.3, 0.3, 10, STEEL);
  b.box(3.82, 0.75, -2.45, 4.38, 0.88, -1.92, LEATHER, { bottom: true }); b.box(3.82, 0.88, -2.52, 4.38, 1.6, -2.4, LEATHER);
  for (const s of [-1, 1]) b.box(4.1 + s * 0.3 - 0.04, 1.05, -2.45, 4.1 + s * 0.3 + 0.04, 1.1, -1.98, LEATHER, { bottom: true });

  // the chart table to port: drawers under it, a lamp over it on an arm (the chart's in the pictures)
  b.box(3.15, 0, -5.95, 5.0, 0.86, -3.55, col('#7a5636')); b.box(3.05, 0.86, -6.05, 5.05, 0.93, -3.45, col('#94693f'));
  for (let y = 0.12; y < 0.8; y += 0.18) for (const z of [-5.9, -4.7]) { b.box(3.13, y, z, 3.15, y + 0.15, z + 1.1, col('#8b6240')); b.box(3.1, y + 0.06, z + 0.45, 3.13, y + 0.09, z + 0.65, BRASS); }
  b.rod([4.9, 0.93, -4.75], [4.75, 1.65, -4.75], 0.02, BRASS); b.rod([4.75, 1.65, -4.75], [4.25, 1.72, -4.75], 0.02, BRASS); b.box(4.0, 1.63, -4.95, 4.3, 1.72, -4.55, GREEN, { bottom: true });
  b.rod([3.5, 0.95, -3.9], [4.1, 0.95, -4.15], 0.015, BRASS); b.box(4.55, 0.94, -4.1, 4.85, 1.0, -3.7, NAVY); b.box(4.57, 1.0, -4.05, 4.82, 1.05, -3.72, RED); // parallel rule, books

  // the flight deck's table to starboard: the deck in miniature, and a model for every aircraft on it
  b.box(-4.6, 0, -5.9, -3.3, 0.8, -3.9, DESK); b.box(-4.95, 0.8, -6.05, -2.95, 0.86, -3.45, STEEL);
  const T = [[-4.35, -5.95], [-3.55, -5.95], [-3.3, -4.9], [-3.4, -4.2], [-3.65, -3.6], [-4.1, -3.6], [-4.55, -4.4]];
  for (let i = 0; i < T.length; i++) { const a = T[i], q = T[(i + 1) % T.length]; b.tri([-3.95, 0.875, -4.8], [a[0], 0.875, a[1]], [q[0], 0.875, q[1]], col('#3d4349'), [0, 1, 0]); }
  b.obox(-4.05, -4.9, 0.16, 0.987, 0.95, 0.008, 0.876, 0.88, WHITE);
  for (const x of [-3.75, -3.95]) b.box(x - 0.007, 0.876, -4.4, x + 0.007, 0.88, -3.65, col('#e2bf2e'));
  for (const [x, z, a, c] of [[-3.5, -5.7, 1.2, 0], [-3.47, -5.45, 1.2, 0], [-3.44, -5.2, 1.2, 1], [-3.42, -4.95, 1.2, 0], [-4.4, -5.6, -0.9, 0], [-3.62, -4.35, 0, 2], [-3.95, -4.45, 0, 0], [-4.32, -4.45, -0.6, 1]]) b.withPlacement(x, 0.88, z, a, () => {
    const k = [col('#8fb4d9'), col('#d98f5a'), GREEN][c];
    b.box(-0.014, 0, -0.08, 0.014, 0.03, 0.09, k); b.box(-0.07, 0.01, -0.04, 0.07, 0.02, 0.015, k); b.box(-0.03, 0.01, -0.085, 0.03, 0.035, -0.06, k);
  });

  // the radar desks along the back, their chairs, and a rack of boxes over them
  b.box(-4.9, 0.7, -D, -0.1, 0.76, -7.05, STEEL, { bottom: true });
  for (const x of [-4.9, -3.35, -1.75, -0.14]) b.box(x, 0, -D, x + 0.05, 0.7, -7.1, DESK);
  for (const x of [-4.1, -2.5, -0.9]) {
    b.box(x - 0.68, 0.76, -D, x + 0.68, 1.42, -7.62, DARK); // the hood its screens are set in
    b.box(x - 0.3, 0.76, -7.42, x + 0.3, 0.785, -7.2, WHITE); // the keys
    for (let r = 0; r < 3; r++) b.box(x - 0.28, 0.785, -7.4 + r * 0.065, x + 0.28, 0.79, -7.355 + r * 0.065, DARK);
    b.cyl(x, -6.6, 0, 0.4, 0.04, 0.04, 6, STEEL); for (const a of [0, 1.57]) b.obox(x, -6.6, Math.cos(a), Math.sin(a), 0.28, 0.03, 0.02, 0.06, STEEL);
    b.box(x - 0.24, 0.36, -6.82, x + 0.24, 0.42, -6.36, NAVY, { bottom: true }); b.box(x - 0.22, 0.6, -6.36, x + 0.22, 1.0, -6.3, NAVY);
  }
  b.box(-4.9, 1.5, -D, -0.1, 2.72, -7.86, shade(DESK, 0.75), { bottom: true });

  // the door aft, with its handwheel; by it the fuse boxes, a clock, an extinguisher and a lifebuoy
  b.box(0.35, 0.02, -D, 1.45, 2.2, -D + 0.05, STEEL); b.box(0.45, 0.15, -D + 0.05, 1.35, 2.08, -D + 0.09, shade(WALL, 0.8));
  for (let k = 0; k < 10; k++) { const a = (k / 10) * 6.283, q = ((k + 1) / 10) * 6.283; b.rod([0.9 + Math.cos(a) * 0.17, 1.1 + Math.sin(a) * 0.17, -D + 0.16], [0.9 + Math.cos(q) * 0.17, 1.1 + Math.sin(q) * 0.17, -D + 0.16], 0.018, BRASS); if (k % 3 === 0) b.rod([0.9, 1.1, -D + 0.14], [0.9 + Math.cos(a) * 0.17, 1.1 + Math.sin(a) * 0.17, -D + 0.16], 0.014, BRASS); }
  b.box(1.65, 0.9, -D, 2.05, 1.9, -D + 0.16, DESK); for (let y = 1.0; y < 1.85; y += 0.14) for (const x of [1.72, 1.88]) b.box(x, y, -D + 0.16, x + 0.09, y + 0.07, -D + 0.18, y > 1.6 ? GREEN : DARK);
  b.withPlacement(1.85, 0.1, -D + 0.14, 0, () => { b.cyl(0, 0, 0, 0.5, 0.09, 0.09, 10, RED); b.cyl(0, 0, 0.5, 0.58, 0.05, 0.03, 8, DARK); });
  b.box(2.35, 0.98, -D, 4.75, 2.55, -D + 0.05, STEEL); // the status board's frame
  // the lockers under it
  for (const x of [2.4, 3.2, 4.0]) { b.box(x, 0, -D, x + 0.74, 0.86, -D + 0.34, DESK); b.box(x + 0.6, 0.4, -D + 0.34, x + 0.65, 0.52, -D + 0.36, STEEL); }
}
const LAMPS = [[-3.4, -2.4], [3.4, -2.4], [0, -2.4], [-3.4, -5.6], [0, -5.6], [3.6, -5.6]], DIALS = [-1.0, -0.4, 0.2, 0.8, 1.4];
// the front console's screens: x, what's on it, width, height
const FRONT = [[-4.1, 'text', 0.7, 0.24], [-3.1, 'gauges', 0.7, 0.24], [-1.7, 'radar', 0.42, 0.3], [-0.85, 'chart', 0.62, 0.26], [1.15, 'deck', 0.42, 0.3], [2.9, 'table', 0.7, 0.24], [3.75, 'wave', 0.6, 0.24]];
const SWEEP = [-2.5, 1.1, -7.6, 0.2]; // the turning line on the middle desk's radar: where, and how long

function pictures() {
  const P = [], put = (g, x, y, z, yaw = 0, tip = 0) => P.push(g.rotateX(tip).rotateY(yaw).translate(x, y, z));
  for (const [x, c, w, h] of FRONT) put(pane(c, w, h), x, 1.03 + h / 2, -0.405, Math.PI);
  DIALS.forEach((x, i) => put(pane(i === 2 ? 'compass' : 'dial', 0.34, 0.34), x, H - 0.3, -0.555, Math.PI));
  for (const [x, z] of LAMPS) put(pane('light', 1.24, 0.24), x, H - 0.205, z, 0, Math.PI / 2);
  for (const [x, a, c] of [[-4.1, 'wave', 'text'], [-2.5, 'radar', 'table'], [-0.9, 'deck', 'gauges']]) { put(pane(a, 0.56, 0.52), x - 0.02, 1.1, -7.615); put(pane(c, 0.13, 0.4), x + 0.48, 1.1, -7.615); }
  for (const [x, c, w] of [[-4.15, 'chart', 1.3], [-2.5, 'deck', 1.3], [-0.87, 'table', 1.3]]) put(pane(c, w, 1.0), x, 2.12, -7.85);
  put(pane('board', 2.24, 1.42), 3.55, 1.77, -D + 0.055);
  put(pane('clock', 0.42, 0.42), 0.9, 2.55, -D + 0.03);
  put(pane('chart', 1.7, 2.2), 4.05, 0.937, -4.75, 0, -Math.PI / 2);
  return mergeGeometries(P);
}

let KIT = null;
function kit() {
  if (KIT) return KIT;
  const part = (fn) => { const b = new MeshBuilder(false); fn(b); return b.build(); };
  // the room has lamps of its own: its colours show in the shade of its roof, and at night
  const lit = new THREE.MeshLambertMaterial({ vertexColors: true });
  lit.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * 0.42;'); };
  KIT = {
    lit, screens: new THREE.MeshBasicMaterial({ map: drawScreens() }), sweepMat: new THREE.MeshBasicMaterial({ color: 0x7dffb4, transparent: true, opacity: 0.75, side: THREE.DoubleSide }),
    room: part(furnish), pictures: pictures(),
    sweep: new THREE.PlaneGeometry(0.012, SWEEP[3]).translate(0, SWEEP[3] / 2, 0),
    wheel: part((b) => { for (let k = 0; k < 14; k++) { const a = (k / 14) * 6.283, q = ((k + 1) / 14) * 6.283; b.rod([Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0], [Math.cos(q) * 0.24, Math.sin(q) * 0.24, 0], 0.022, BOOT); } for (let k = 0; k < 3; k++) { const a = (k / 3) * 6.283 + 0.5; b.rod([0, 0, 0.03], [Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0], 0.016, BRASS); } }),
    glasses: part((b) => { for (const s of [-1, 1]) b.box(s * 0.055 - 0.04, -0.04, 0.1, s * 0.055 + 0.04, 0.04, 0.3, BOOT); }),
    crew: CREW.map((c) => ({ body: part((b) => body(b, c)), head: part((b) => head(b, c)), arm: part((b) => arm(b, c)) })),
  };
  return KIT;
}

/** the bridge's insides and its watch, into `root` (the ship's tilt), at the middle of its front window's foot */
export class BridgeWatch {
  constructor(root, [x, y, z]) {
    const K = kit(), near = (this.near = new THREE.Group());
    const add = (geo, m = K.lit, to = near) => { const o = new THREE.Mesh(geo, m); o.userData.shared = true; o.receiveShadow = m === K.lit; to.add(o); return o; };
    this.lod = new THREE.LOD();
    this.lod.position.set(x, y, z);
    this.lod.addLevel(near, 0).addLevel(new THREE.Object3D(), SEE);
    root.add(this.lod);
    add(K.room); add(K.pictures, K.screens);
    this.sweep = add(K.sweep, K.sweepMat); this.sweep.position.set(SWEEP[0] - 0.02, SWEEP[1], SWEEP[2]);
    this.wheel = add(K.wheel); this.wheel.position.set(1.9, 1.16, -1.62);
    this.crew = CREW.map((c, i) => {
      const at = new THREE.Group(), up = new THREE.Group(), G = K.crew[i], sh = (c.sit ? HIP : 0.86) + 0.54;
      at.position.set(c.x, 0.03, c.z); at.rotation.y = c.yaw;
      at.rotation.order = 'YXZ'; at.rotation.x = c.lean || 0;
      add(G.body, K.lit, up);
      const h = add(G.head, K.lit, up); h.position.y = sh + 0.1;
      const arms = [-1, 1].map((s) => { const a = add(G.arm, K.lit, up); a.position.set(s * 0.265, sh, 0); return a; });
      if (c.do === 'lookout') { const g = add(K.glasses, K.lit, h); g.position.y = 0.14; }
      at.add(up); near.add(at);
      return { c, at, up, h, arms, ph: i * 2.4 };
    });
    this.t = 0;
    this.steer = 0;
    this.update(0);
  }

  /** steer: how the ship's being steered, -1..1 (the helmsman's wheel goes with it) */
  update(dt, steer = 0) {
    if (!this.near.visible) return;
    const t = (this.t += dt);
    this.steer += (steer - this.steer) * Math.min(1, dt * 3);
    this.sweep.rotation.z = -t * 1.9;
    this.wheel.rotation.z = this.steer * 1.6 + Math.sin(t * 0.6) * 0.05;
    for (const { c, at, up, h, arms, ph } of this.crew) {
      const [L, R] = arms, s = Math.sin(t * 0.5 + ph), slow = Math.sin(t * 0.23 + ph * 1.7);
      up.position.y = Math.sin(t * 1.5 + ph) * 0.004; // (breathing)
      h.rotation.y = slow * 0.35;
      if (c.do === 'type') {
        // one hand or the other going at the keys, a glance now and then at the next desk
        L.rotation.x = -1.05 + Math.max(0, s) * Math.sin(t * 13 + ph) * 0.07; R.rotation.x = -1.05 + Math.max(0, -s) * Math.sin(t * 12) * 0.07;
        h.rotation.y = (slow > 0.8 ? 0.7 : slow < -0.8 ? -0.6 : 0) * Math.min(1, (Math.abs(slow) - 0.8) * 12);
      } else if (c.do === 'helm') {
        const w = this.steer * 0.35; L.rotation.x = -1.2 + w; R.rotation.x = -1.2 - w; L.rotation.z = 0.25; R.rotation.z = -0.25; h.rotation.y = slow * 0.12;
      } else if (c.do === 'lookout') {
        L.rotation.x = R.rotation.x = -2.15; L.rotation.z = 0.42; R.rotation.z = -0.42; h.rotation.y = 0; at.rotation.y = c.yaw + slow * 0.6;
      } else if (c.do === 'chart') {
        L.rotation.x = -1.0; R.rotation.x = -1.15 + s * 0.12; R.rotation.z = s * 0.3; h.rotation.x = 0.35;
      } else if (c.do === 'planes') {
        L.rotation.x = -1.15 + Math.max(0, slow) * 0.12; L.rotation.z = Math.sin(t * 0.9) * 0.3; R.rotation.x = -0.95; h.rotation.x = 0.35;
      } else if (c.do === 'write') {
        R.rotation.x = -2.0 + s * 0.35; R.rotation.z = Math.sin(t * 5) * 0.05 + slow * 0.35; L.rotation.x = -0.9; L.rotation.z = 0.3; h.rotation.x = -0.1 - s * 0.1;
      } else {
        // the officer of the watch: hands behind the back, along the desks and back, turning at each end
        const u = Math.sin(t * 0.22); at.position.x = -1.2 + u * 1.9; at.rotation.y = -Math.PI + u * 0.7;
        up.position.y += Math.abs(Math.sin(t * 3)) * 0.02 * Math.abs(Math.cos(t * 0.22)); L.rotation.x = R.rotation.x = 0.45; L.rotation.z = 0.35; R.rotation.z = -0.35;
      }
    }
  }

  dispose() { this.lod.parent?.remove(this.lod); } // (its shapes and pictures are shared by every carrier)
}
