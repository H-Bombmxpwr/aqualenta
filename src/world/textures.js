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

function stucco(g, x, y, w, h, r) {
  g.fillStyle = '#f4efe6';
  g.fillRect(x, y, w, h);
  // mottled plaster
  for (let i = 0; i < 260; i++) {
    const a = 0.012 + r() * 0.025;
    g.fillStyle = r() < 0.5 ? `rgba(120,100,80,${a})` : `rgba(255,255,255,${a})`;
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
    g.fillStyle = '#d9a48c';
    g.fillRect(px, py, pw, ph);
    g.strokeStyle = 'rgba(240,225,210,0.8)';
    g.lineWidth = 1;
    for (let by = py; by < py + ph; by += 5) {
      g.beginPath(); g.moveTo(px, by); g.lineTo(px + pw, by); g.stroke();
      for (let bx = px + ((by / 5) % 2) * 6; bx < px + pw; bx += 12) {
        g.beginPath(); g.moveTo(bx, by); g.lineTo(bx, by + 5); g.stroke();
      }
    }
    g.restore();
  }
  // vertical rain streaks
  for (let i = 0; i < 10; i++) {
    g.fillStyle = `rgba(90,80,70,${0.015 + r() * 0.025})`;
    g.fillRect(x + r() * w, y, 2 + r() * 5, h * (0.3 + r() * 0.7));
  }
}

function shutter(g, x, y, w, h) {
  g.fillStyle = '#4f6a4e';
  g.fillRect(x, y, w, h);
  g.strokeStyle = 'rgba(25,40,25,0.6)';
  g.lineWidth = 1.5;
  for (let sy = y + 4; sy < y + h; sy += 6) {
    g.beginPath(); g.moveTo(x + 2, sy); g.lineTo(x + w - 2, sy); g.stroke();
  }
  g.strokeRect(x + 1, y + 1, w - 2, h - 2);
}

function glass(g, path) {
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#2b2f36');
  grd.addColorStop(1, '#14161a');
  g.fillStyle = grd;
  path();
  g.fill();
}

export function makeFacadeTexture(renderer) {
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
    g.fillStyle = '#e8e4dc';
    g.fillRect(0, y + R - 70, W, 70);
    g.fillStyle = 'rgba(70,90,60,0.55)';
    g.fillRect(0, y + R - 34, W, 34);
    g.fillStyle = 'rgba(40,55,40,0.6)';
    g.fillRect(0, y + R - 16, W, 16);
    // arched doorway
    const dx = 93, dw = 70, top = y + 95;
    g.fillStyle = '#ece6da';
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
    g.fillStyle = '#5a3b26';
    g.fillRect(dx + 8, top + 60, dw - 16, y + R - (top + 60) - 8);
    g.strokeStyle = '#3a2516';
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
    g.fillStyle = '#ebe5d8';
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
    g.strokeStyle = 'rgba(230,225,215,0.5)';
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(wx + ww / 2, wt); g.lineTo(wx + ww / 2, wb); g.stroke();
    g.fillStyle = '#e2dccf';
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
    g.fillStyle = '#efeae0';
    g.fillRect(36, y + 40, 184, 180);
    for (const cx of [86, 170]) {
      glass(g, () => drawOgee(cx, 62, y + 52, y + 205));
      g.strokeStyle = '#f7f3ea';
      g.lineWidth = 4;
      drawOgee(cx, 62, y + 52, y + 205);
      g.stroke();
    }
    // little balcony balustrade
    g.fillStyle = '#e9e4da';
    g.fillRect(30, y + 205, 196, 8);
    g.fillRect(30, y + 238, 196, 8);
    for (let bx = 36; bx < 224; bx += 12) g.fillRect(bx, y + 213, 6, 25);
  }

  // Row 3: plain rectangular window, closed shutters sometimes
  {
    const y = R * 3;
    stucco(g, 0, y, W, R, r);
    const wx = 92, ww = 72, wt = y + 70, wb = y + 190;
    g.fillStyle = '#ebe5d8';
    g.fillRect(wx - 8, wt - 8, ww + 16, wb - wt + 16);
    glass(g, () => { g.beginPath(); g.rect(wx, wt, ww, wb - wt); });
    shutter(g, wx, wt, ww / 2 - 1, wb - wt);
    g.fillStyle = '#e2dccf';
    g.fillRect(wx - 12, wb + 6, ww + 24, 8);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

// v range for a row (canvas row 0 is at the top, and textures flip Y)
export function rowV(row) {
  return [1 - (row + 1) / FACADE_ROWS + 0.002, 1 - row / FACADE_ROWS - 0.002];
}
