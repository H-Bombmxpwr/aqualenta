// Canvas-generated textures. The facade texture is one window bay wide and has
// 4 rows (styles). Each floor of a building is a quad strip mapped to one row,
// repeated horizontally. Colors are near-white so vertex colors can tint them.
import * as THREE from 'three';

export const FACADE_ROWS = 4; // 0 ground/water doors, 1 arched+shutters, 2 gothic, 3 small square

function rnd(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// Colour palette for the albedo map, and a height palette for the bump map:
// glass and doors are recessed (dark), frames and sills stand proud (light).
const COLOR = {
  wall: '#f4efe6', dark: (a) => `rgba(120,100,80,${a})`, light: (a) => `rgba(255,255,255,${a})`,
  brick: '#d9a48c', mortar: 'rgba(240,225,210,0.8)', streak: (a) => `rgba(90,80,70,${a})`,
  shutter: '#4f6a4e', slat: 'rgba(25,40,25,0.6)', glass0: '#2b2f36', glass1: '#14161a',
  plinth: '#e8e4dc', algae1: 'rgba(70,90,60,0.55)', algae2: 'rgba(40,55,40,0.6)',
  frame: '#ece6da', frameHi: '#f7f3ea', sill: '#e2dccf', door: '#5a3b26', doorLine: '#3a2516',
  mullion: 'rgba(230,225,215,0.5)', grain: false,
};
const BUMP = {
  wall: '#808080', dark: (a) => `rgba(0,0,0,${a * 3})`, light: (a) => `rgba(255,255,255,${a * 3})`,
  brick: '#909090', mortar: 'rgba(40,40,40,0.9)', streak: () => 'rgba(0,0,0,0)',
  shutter: '#6a6a6a', slat: 'rgba(20,20,20,0.8)', glass0: '#000000', glass1: '#000000',
  plinth: '#a8a8a8', algae1: 'rgba(0,0,0,0)', algae2: 'rgba(0,0,0,0)',
  frame: '#d8d8d8', frameHi: '#ffffff', sill: '#ffffff', door: '#303030', doorLine: '#101010',
  mullion: 'rgba(200,200,200,0.9)', grain: true,
};
// where the glass is: white panes on black, for windows lit at night
const none = () => 'rgba(0,0,0,0)';
const GLASS = {
  wall: '#000000', dark: none, light: none, brick: '#000000', mortar: none(), streak: none,
  shutter: '#000000', slat: 'rgba(0,0,0,1)', glass0: '#ffffff', glass1: '#d0d0d0',
  plinth: '#000000', algae1: none(), algae2: none(),
  frame: '#000000', frameHi: '#000000', sill: '#000000', door: '#000000', doorLine: '#000000',
  mullion: 'rgba(0,0,0,0.9)', grain: false,
};
let PAL = COLOR;

function stucco(g, x, y, w, h, r) {
  g.fillStyle = PAL.wall;
  g.fillRect(x, y, w, h);
  // mottled plaster
  for (let i = 0; i < 260; i++) {
    const a = 0.012 + r() * 0.025;
    g.fillStyle = r() < 0.5 ? PAL.dark(a) : PAL.light(a);
    const s = 4 + r() * 22;
    g.beginPath();
    g.ellipse(x + r() * w, y + r() * h, s, s * (0.5 + r()), r() * 3, 0, Math.PI * 2);
    g.fill();
  }
  // a patch of exposed brick
  if (r() < 0.6) {
    const px = x + r() * w * 0.7, py = y + r() * h * 0.7, pw = 20 + r() * 40, ph = 14 + r() * 24;
    g.save();
    g.beginPath();
    g.ellipse(px + pw / 2, py + ph / 2, pw / 2, ph / 2, 0, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = PAL.brick;
    g.fillRect(px, py, pw, ph);
    g.strokeStyle = PAL.mortar;
    g.lineWidth = 1;
    for (let by = py; by < py + ph; by += 5) {
      g.beginPath(); g.moveTo(px, by); g.lineTo(px + pw, by); g.stroke();
      for (let bx = px + ((by / 5) % 2) * 6; bx < px + pw; bx += 12) {
        g.beginPath(); g.moveTo(bx, by); g.lineTo(bx, by + 5); g.stroke();
      }
    }
    g.restore();
  }
  // fine plaster grain (bump map only)
  if (PAL.grain) {
    for (let i = 0; i < 2600; i++) {
      // separate random source so the shared stream (and shapes) stay in sync with the albedo
      const q = Math.random;
      const v = 100 + Math.floor(q() * 56);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x + q() * w, y + q() * h, 1 + q() * 2, 1 + q() * 2);
    }
  }
  // vertical rain streaks
  for (let i = 0; i < 10; i++) {
    g.fillStyle = PAL.streak(0.015 + r() * 0.025);
    g.fillRect(x + r() * w, y, 2 + r() * 5, h * (0.3 + r() * 0.7));
  }
}

function shutter(g, x, y, w, h) {
  g.fillStyle = PAL.shutter;
  g.fillRect(x, y, w, h);
  g.strokeStyle = PAL.slat;
  g.lineWidth = 1.5;
  for (let sy = y + 4; sy < y + h; sy += 6) {
    g.beginPath(); g.moveTo(x + 2, sy); g.lineTo(x + w - 2, sy); g.stroke();
  }
  g.strokeRect(x + 1, y + 1, w - 2, h - 2);
}

function glass(g, path) {
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, PAL.glass0);
  grd.addColorStop(1, PAL.glass1);
  g.fillStyle = grd;
  path();
  g.fill();
}

function paintFacade(pal) {
  PAL = pal;
  const W = 256, R = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = R * FACADE_ROWS;
  const g = c.getContext('2d');
  const r = rnd(1234);

  // Row 0: ground floor, Istrian stone base + arched water door
  {
    const y = 0;
    stucco(g, 0, y, W, R, r);
    // stone plinth and algae line at the waterline
    g.fillStyle = PAL.plinth;
    g.fillRect(0, y + R - 70, W, 70);
    g.fillStyle = PAL.algae1;
    g.fillRect(0, y + R - 34, W, 34);
    g.fillStyle = PAL.algae2;
    g.fillRect(0, y + R - 16, W, 16);
    // arched doorway
    const dx = 93, dw = 70, top = y + 95;
    g.fillStyle = PAL.frame;
    g.beginPath();
    g.moveTo(dx - 10, y + R);
    g.lineTo(dx - 10, top + 50);
    g.arc(dx + dw / 2, top + 50, dw / 2 + 10, Math.PI, 0);
    g.lineTo(dx + dw + 10, y + R);
    g.fill();
    glass(g, () => {
      g.beginPath();
      g.moveTo(dx, y + R);
      g.lineTo(dx, top + 50);
      g.arc(dx + dw / 2, top + 50, dw / 2, Math.PI, 0);
      g.lineTo(dx + dw, y + R);
      g.closePath();
    });
    // wooden door
    g.fillStyle = PAL.door;
    g.fillRect(dx + 8, top + 60, dw - 16, y + R - (top + 60) - 8);
    g.strokeStyle = PAL.doorLine;
    g.lineWidth = 2;
    for (let i = 1; i < 5; i++) {
      g.beginPath(); g.moveTo(dx + 8 + i * ((dw - 16) / 5), top + 60); g.lineTo(dx + 8 + i * ((dw - 16) / 5), y + R - 10); g.stroke();
    }
  }

  // Row 1: arched window with green shutters
  {
    const y = R;
    stucco(g, 0, y, W, R, r);
    const wx = 88, ww = 80, wt = y + 50, wb = y + 200;
    shutter(g, wx - 40, wt + 30, 38, wb - wt - 30);
    shutter(g, wx + ww + 2, wt + 30, 38, wb - wt - 30);
    g.fillStyle = PAL.frame;
    g.beginPath();
    g.moveTo(wx - 8, wb + 8);
    g.lineTo(wx - 8, wt + 40);
    g.arc(wx + ww / 2, wt + 40, ww / 2 + 8, Math.PI, 0);
    g.lineTo(wx + ww + 8, wb + 8);
    g.fill();
    glass(g, () => {
      g.beginPath();
      g.moveTo(wx, wb);
      g.lineTo(wx, wt + 40);
      g.arc(wx + ww / 2, wt + 40, ww / 2, Math.PI, 0);
      g.lineTo(wx + ww, wb);
      g.closePath();
    });
    g.strokeStyle = PAL.mullion;
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(wx + ww / 2, wt); g.lineTo(wx + ww / 2, wb); g.stroke();
    g.fillStyle = PAL.sill;
    g.fillRect(wx - 14, wb + 4, ww + 28, 10); // sill
  }

  // Row 2: Venetian gothic ogee window pair
  {
    const y = R * 2;
    stucco(g, 0, y, W, R, r);
    const drawOgee = (cx, w, top, bot) => {
      g.beginPath();
      g.moveTo(cx - w / 2, bot);
      g.lineTo(cx - w / 2, top + 50);
      g.quadraticCurveTo(cx - w / 2, top + 20, cx, top);
      g.quadraticCurveTo(cx + w / 2, top + 20, cx + w / 2, top + 50);
      g.lineTo(cx + w / 2, bot);
      g.closePath();
    };
    g.fillStyle = PAL.frame;
    g.fillRect(36, y + 40, 184, 180);
    for (const cx of [86, 170]) {
      glass(g, () => drawOgee(cx, 62, y + 52, y + 205));
      g.strokeStyle = PAL.frameHi;
      g.lineWidth = 4;
      drawOgee(cx, 62, y + 52, y + 205);
      g.stroke();
    }
    // little balcony balustrade
    g.fillStyle = PAL.sill;
    g.fillRect(30, y + 205, 196, 8);
    g.fillRect(30, y + 238, 196, 8);
    for (let bx = 36; bx < 224; bx += 12) g.fillRect(bx, y + 213, 6, 25);
  }

  // Row 3: plain rectangular window, closed shutters sometimes
  {
    const y = R * 3;
    stucco(g, 0, y, W, R, r);
    const wx = 92, ww = 72, wt = y + 70, wb = y + 190;
    g.fillStyle = PAL.frame;
    g.fillRect(wx - 8, wt - 8, ww + 16, wb - wt + 16);
    glass(g, () => { g.beginPath(); g.rect(wx, wt, ww, wb - wt); });
    shutter(g, wx, wt, ww / 2 - 1, wb - wt);
    g.fillStyle = PAL.sill;
    g.fillRect(wx - 12, wb + 6, ww + 24, 8);
  }

  PAL = COLOR;
  return c;
}

// Returns { map, bump, glass, wear }: albedo, a matching bump map (used on High), where the panes are, and the plaster's wear.
export function makeFacadeTextures(renderer) {
  const mk = (canvas, srgb) => {
    const tex = new THREE.CanvasTexture(canvas);
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    return tex;
  };
  return { map: mk(paintFacade(COLOR), true), bump: mk(paintFacade(BUMP), false), glass: mk(paintFacade(GLASS), false), wear: makeWear() };
}

// v range for a row (canvas row 0 is at the top, and textures flip Y)
export function rowV(row) {
  return [1 - (row + 1) / FACADE_ROWS + 0.002, 1 - row / FACADE_ROWS - 0.002];
}

/** soft cloudy patches that repeat without a seam: where the plaster's worn, and how much (cityMaterials.js) */
export function makeWear(N = 256) {
  const r = rnd(771), out = new Uint8Array(N * N), v = new Float32Array(N * N);
  for (const [cells, amp] of [[4, 0.42], [8, 0.28], [16, 0.17], [32, 0.13]]) {
    const G = Float32Array.from({ length: cells * cells }, r), at = (x, y) => G[(y % cells) * cells + (x % cells)];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const gx = (x / N) * cells, gy = (y / N) * cells, i = Math.floor(gx), j = Math.floor(gy), s = (t) => t * t * (3 - 2 * t), fx = s(gx - i), fy = s(gy - j);
      v[y * N + x] += amp * ((at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy);
    }
  }
  // (stretched to the full range: patches added up crowd round the middle)
  v.forEach((q, k) => { out[k] = Math.max(0, Math.min(255, (0.5 + (q - 0.5) * 1.9) * 255)); });
  const t = new THREE.DataTexture(out, N, N, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
