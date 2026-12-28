// Low-poly boat and figure models, written into a MeshBuilder in local space:
// +z is forward (bow), y is up, the waterline is y = 0.
import * as THREE from 'three';
import { col, shade } from '../world/meshbuilder.js';

// Invisible depth-only material for the water masks: drawn after the boats and
// before the water (renderOrder 1 < water's 2), it keeps the water surface from
// showing through the inside of an open hull.
export const MASK_MAT = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });

/** a water-mask geometry from a builder's collected mask triangles (null if none) */
export function maskGeometry(b, scale = 1) {
  if (!b.maskTris || !b.maskTris.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.maskTris.map((v) => v * scale), 3));
  return g;
}

// Generic hull from stations along the length. t=0 stern (transom), t=1 bow.
/** a flat deck (a sole) across the hull's open interior at height y, from station t0 to t1: what the cabin, the
 *  crew and the cargo stand on, instead of the bare curve of the hull. Skipped where the floor is above y */
export function sole(b, sec, y, t0, t1, color, n = 16) {
  const hw = (s) => {
    const p = [[0, s.k + 0.16], [Math.max(0.01, s.w * 0.7 - 0.06), s.k + 0.2], [Math.max(0.01, s.w - 0.06), s.h]];
    if (y < p[0][1] || y > p[2][1]) return null;
    const [a, c] = y <= p[1][1] ? [p[0], p[1]] : [p[1], p[2]];
    return a[0] + (c[0] - a[0]) * ((y - a[1]) / Math.max(1e-6, c[1] - a[1]));
  };
  for (let i = 0; i < n; i++) {
    const A = sec(t0 + ((t1 - t0) * i) / n), B = sec(t0 + ((t1 - t0) * (i + 1)) / n), wa = hw(A), wb = hw(B);
    if (wa == null || wb == null) continue;
    b.quad([-wa, y, A.z], [wa, y, A.z], [wb, y, B.z], [-wb, y, B.z], color, [0, 1, 0]);
  }
}

/** a foredeck flush with the gunwale from station t0 to t1 */
export function foredeck(b, sec, t0, t1, color, n = 10, dy = 0.02) {
  for (let i = 0; i < n; i++) {
    const A = sec(t0 + ((t1 - t0) * i) / n), B = sec(t0 + ((t1 - t0) * (i + 1)) / n);
    b.quad([-A.w, A.h + dy, A.z], [A.w, A.h + dy, A.z], [B.w, B.h + dy, B.z], [-B.w, B.h + dy, B.z], color, [0, 1, 0]);
  }
}

/** the station t whose z is nearest z */
export function stationAt(sec, z) {
  let best = 0, bd = Infinity;
  for (let t = 0; t <= 1.0001; t += 0.005) { const d = Math.abs(sec(t).z - z); if (d < bd) { bd = d; best = t; } }
  return best;
}

export function hull(b, o) {
  const N = o.stations || 12;
  const L = o.L;
  const sec = (t) => {
    const w = t >= 0.9999 ? Math.max(0, o.w(1)) : Math.max(0.015, o.w(t)), h = o.h(t), k = o.k(t);
    const z = -L / 2 + t * L;
    return {
      z, w, h, k,
      out: [[0, k], [w * 0.82, k + (h - k) * 0.22], [w * 0.97, k + (h - k) * 0.58], [w * 0.995, h - (o.stripeH || 0.08)], [w, h]],
      inn: [[0, k + 0.16], [Math.max(0.01, w * 0.7 - 0.06), k + 0.2], [Math.max(0.01, w - 0.06), h]],
    };
  };
  const C = o.colors;
  const segCol = [C.bottom, C.bottom, C.side, C.stripe || C.side];
  const segN = [[0.3, -1], [1, -0.4], [1, 0], [1, 0.1]];
  // stations bunch up toward the bow, where the plan curves fastest, so the
  // bow comes to a smooth, closed point instead of a blunt last step
  const st = (i) => 1 - (1 - i / N) ** 1.7;
  for (let i = 0; i < N; i++) {
    const A = sec(st(i)), B = sec(st(i + 1));
    for (const sg of [-1, 1]) {
      for (let s = 0; s < 4; s++) {
        const a0 = A.out[s], a1 = A.out[s + 1], b0 = B.out[s], b1 = B.out[s + 1];
        b.quad([sg * a0[0], a0[1], A.z], [sg * b0[0], b0[1], B.z], [sg * b1[0], b1[1], B.z], [sg * a1[0], a1[1], A.z], segCol[s], [sg * segN[s][0], segN[s][1], 0]);
      }
      if (o.inner !== false) {
        for (let s = 0; s < 2; s++) {
          const a0 = A.inn[s], a1 = A.inn[s + 1], b0 = B.inn[s], b1 = B.inn[s + 1];
          b.quad([sg * a0[0], a0[1], A.z], [sg * b0[0], b0[1], B.z], [sg * b1[0], b1[1], B.z], [sg * a1[0], a1[1], A.z], s === 0 ? C.floor : C.inner, s === 0 ? [0, 1, 0] : [-sg, 0.3, 0]);
        }
        // gunwale cap
        const ao = A.out[4], ai = A.inn[2], bo = B.out[4], bi = B.inn[2];
        b.quad([sg * ao[0], ao[1] + 0.02, A.z], [sg * bo[0], bo[1] + 0.02, B.z], [sg * bi[0], bi[1] + 0.02, B.z], [sg * ai[0], ai[1] + 0.02, A.z], C.rim, [0, 1, 0]);
      }
    }
  }
  // interior outline (half-widths per station) at a height just under the gunwale,
  // used to keep the water surface from showing through the boat
  {
    const pts = [];
    let yMask = Infinity;
    for (let i = 0; i <= N; i++) yMask = Math.min(yMask, sec(st(i)).h - 0.12);
    for (let i = 0; i <= N; i++) {
      const S2 = sec(st(i));
      const [a, c] = [S2.inn[1], S2.inn[2]];
      let x;
      if (yMask <= a[1]) x = a[0];
      else x = a[0] + ((c[0] - a[0]) * (yMask - a[1])) / Math.max(1e-3, c[1] - a[1]);
      pts.push([Math.max(0, x - 0.02), S2.z]);
    }
    b.waterMask = { y: yMask, pts };
    // the same cap as triangles, through the builder's current placement, so
    // traffic and moored boats (built in one mesh, maybe scaled) get one too
    const T = b.xf || ((p) => p);
    const tris = (b.maskTris ||= []);
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
      for (const p of [[-x0, yMask, z0], [x0, yMask, z0], [x1, yMask, z1], [-x0, yMask, z0], [x1, yMask, z1], [-x1, yMask, z1]]) tris.push(...T(p));
    }
  }
  // bow: close off any width left at the stem (blunt bows like the barge's)
  const F = sec(1);
  if (F.w > 0.005) {
    const fp = [...F.out.map(([x, y]) => [x, y]), ...F.out.slice().reverse().map(([x, y]) => [-x, y])];
    const fy = (F.k + F.h) / 2;
    for (let i = 0; i < fp.length - 1; i++) b.tri([0, fy, F.z], [fp[i + 1][0], fp[i + 1][1], F.z], [fp[i][0], fp[i][1], F.z], C.side, [0, 0, 1]);
    if (o.inner !== false) b.quad([-F.w, F.h + 0.02, F.z], [F.w, F.h + 0.02, F.z], [F.inn[2][0], F.inn[2][1] + 0.02, F.z - 0.06], [-F.inn[2][0], F.inn[2][1] + 0.02, F.z - 0.06], C.rim, [0, 1, 0]);
  }
  // transom
  const T = sec(0);
  const pts = [...T.out.map(([x, y]) => [x, y]), ...T.out.slice().reverse().map(([x, y]) => [-x, y])];
  const cy = (T.k + T.h) / 2;
  for (let i = 0; i < pts.length - 1; i++) {
    b.tri([0, cy, T.z], [pts[i][0], pts[i][1], T.z], [pts[i + 1][0], pts[i + 1][1], T.z], C.transom || C.side, [0, 0, -1]);
  }
  return sec;
}

// ---------- people ----------
const SKIN = ['#e9c4a3', '#d9a77f', '#b07a56', '#f0d2b8', '#8a5a3c'].map(col);

function stripedTorso(b, x, y0, y1, z, hw, hd, c1, c2, bands = 6) {
  const h = (y1 - y0) / bands;
  for (let i = 0; i < bands; i++) b.box(x - hw, y0 + i * h, z - hd, x + hw, y0 + (i + 1) * h, z + hd, i % 2 ? c2 : c1, { noTop: i < bands - 1 });
}

export function modelGondolier(b) {
  const skin = SKIN[0];
  const black = col('#1c1c22');
  // legs
  b.box(-0.2, 0, -0.1, -0.04, 0.85, 0.1, black);
  b.box(0.04, 0, -0.1, 0.2, 0.85, 0.1, black);
  stripedTorso(b, 0, 0.85, 1.45, 0, 0.22, 0.13, col('#f4f2ee'), col('#1f2f5c'), 7);
  // arms forward toward the oar
  b.box(0.12, 1.25, 0.05, 0.22, 1.38, 0.5, col('#f4f2ee'));
  b.box(-0.22, 1.25, 0.05, -0.12, 1.38, 0.5, col('#f4f2ee'));
  b.box(-0.06, 1.45, -0.06, 0.06, 1.52, 0.06, skin);
  b.cyl(0, 0, 1.52, 1.74, 0.12, 0.11, 7, skin);
  // straw boater with red ribbon
  b.cyl(0, 0, 1.72, 1.74, 0.28, 0.28, 10, col('#e6cf8a'));
  b.cyl(0, 0, 1.74, 1.8, 0.14, 0.14, 10, col('#b8312f'));
  b.cyl(0, 0, 1.8, 1.86, 0.14, 0.13, 10, col('#e6cf8a'));
}

export function modelOar(b) {
  // pivot at the hands; the oar runs through the forcola on the right
  // (-x side) and back down into the water behind the gondola
  const wood = col('#c89b5f');
  const end = [-1.05, -1.75, -2.9];
  b.rod([0.25, 0.05, 0.45], end, 0.04, wood);
  b.rod([end[0] * 0.92, end[1] * 0.92, end[2] * 0.92], [end[0] * 1.12, end[1] * 1.12, end[2] * 1.12], 0.1, wood);
}

/** your skipper: look is { shirt (a colour), woman, hat, top, face } (what there is: cosmetics.js) */
export function modelSeatedDriver(b, look = null) {
  modelDriver(b, look, false);
}

/** The same skipper, standing on the quay with feet at y = 0. */
export function modelStandingDriver(b, look = null) {
  b.withPlacement(0, 0.8, 0, 0, () => modelDriver(b, look, true));
}

function modelDriver(b, look, standing) {
  const skin = SKIN[1];
  const { top = '' } = look || {};
  const shirt = col(top === 'jacket' ? '#1b2238' : look && look.shirt ? look.shirt : '#2f4f7a');
  const pants = col('#3c3a36');
  const woman = !!(look && look.woman), hat = typeof look?.hat === 'string' ? look.hat : look?.hat === false ? '' : 'cap'; // (on or off, once)
  const hair = col(woman ? '#4a2c1c' : '#2a201a');
  // hips & legs bent forward
  b.box(-0.18, 0, -0.15, 0.18, 0.16, 0.15, pants);
  if (standing) {
    for (const x of [-0.1, 0.1]) {
      b.box(x - 0.07, -0.72, -0.12, x + 0.07, 0.08, 0.12, pants);
      b.box(x - 0.075, -0.8, -0.14, x + 0.075, -0.7, 0.24, col('#252321'));
    }
  } else {
    b.box(-0.17, 0.02, 0.1, -0.03, 0.16, 0.55, pants);
    b.box(0.03, 0.02, 0.1, 0.17, 0.16, 0.55, pants);
    b.box(-0.17, -0.38, 0.45, -0.03, 0.06, 0.58, pants);
    b.box(0.03, -0.38, 0.45, 0.17, 0.06, 0.58, pants);
  }
  // torso, leaning slightly (a little narrower at the shoulders for a woman)
  const sh = woman ? 0.18 : 0.2;
  b.box(-sh, 0.16, -0.14, sh, 0.72, 0.12, shirt);
  if (top === 'stripes') for (let y = 0.22; y < 0.7; y += 0.12) b.box(-sh - 0.004, y, -0.144, sh + 0.004, y + 0.055, 0.124, col('#f4f1ea'));
  else if (top === 'vest') {
    for (const [z0, z1] of [[-0.19, -0.13], [0.11, 0.18]]) b.box(-sh - 0.01, 0.24, z0, sh + 0.01, 0.7, z1, col('#e8742a'));
    b.box(-sh - 0.015, 0.36, -0.195, sh + 0.015, 0.41, 0.185, col('#f4e04a'));
  } else if (top === 'jacket') {
    for (const x of [-0.08, 0.08]) for (const y of [0.28, 0.4, 0.52]) b.box(x - 0.015, y, 0.12, x + 0.015, y + 0.03, 0.135, col('#d8ac3e'));
    for (const sg of [-1, 1]) b.box(sg * (sh - 0.05) - 0.07, 0.72, -0.08, sg * (sh - 0.05) + 0.07, 0.75, 0.08, col('#d8ac3e')); // epaulettes
  }
  // both arms forward: upper arms down from the shoulders, forearms out to the hands on the helm
  for (const sg of [-1, 1]) {
    const x0 = sg > 0 ? sh - 0.01 : -sh - 0.07, x1 = x0 + 0.08;
    b.box(x0, 0.42, -0.06, x1, 0.7, 0.06, shirt);
    if (standing) {
      b.box(x0, 0.18, -0.06, x1, 0.45, 0.06, shirt);
      b.box(x0 + 0.005, 0.08, -0.055, x1 - 0.005, 0.2, 0.055, skin);
    } else {
      b.box(x0, 0.38, -0.02, x1, 0.48, 0.32, shirt);
      b.box(x0 + 0.005, 0.39, 0.32, x1 - 0.005, 0.47, 0.4, skin);
    }
  }
  b.box(-0.06, 0.72, -0.06, 0.06, 0.8, 0.06, skin);
  b.cyl(0, 0, 0.8, 1.02, 0.12, 0.11, 7, skin);
  // hair: cropped for a man, long and down the back for a woman
  if (woman) {
    b.cyl(0, -0.01, 0.94, 1.05, 0.13, 0.12, 8, hair);
    // (it hangs just behind the shirt's back, at z -0.14: sharing that face made the two flicker through each other)
    b.box(-0.13, 0.62, -0.19, 0.13, 1.0, -0.06, hair);
    b.box(-0.135, 0.78, -0.08, -0.11, 0.98, 0.06, hair);
    b.box(0.11, 0.78, -0.08, 0.135, 0.98, 0.06, hair);
  } else if (!hat) b.cyl(0, -0.01, 0.97, 1.04, 0.125, 0.115, 8, hair);
  if (hat === 'cap') {
    b.cyl(0, 0.01, 1.0, 1.07, 0.13, 0.12, 8, col('#4a4036'));
    b.box(-0.1, 1.0, 0.08, 0.1, 1.03, 0.22, col('#4a4036'));
  } else if (hat === 'straw') {
    b.cyl(0, 0, 1.0, 1.02, 0.24, 0.24, 12, col('#e3c98a'));
    b.cyl(0, 0, 1.02, 1.06, 0.137, 0.137, 10, col('#8e1f24'));
    b.cyl(0, 0, 1.06, 1.12, 0.135, 0.13, 10, col('#e3c98a'));
  } else if (hat === 'captain') {
    b.cyl(0, 0.01, 0.99, 1.04, 0.13, 0.13, 10, col('#1b2238'));
    b.cyl(0, 0.01, 1.04, 1.11, 0.16, 0.17, 10, col('#f4f1ea'));
    b.box(-0.1, 0.99, 0.1, 0.1, 1.01, 0.22, col('#141416'));
    b.box(-0.035, 1.02, 0.13, 0.035, 1.08, 0.165, col('#d8ac3e')); // its badge
  } else if (hat === 'tricorn') {
    const felt = col('#1d1a18'), braid = col('#d8ac3e');
    b.cyl(0, 0, 1.0, 1.12, 0.13, 0.1, 8, felt);
    // three turned-up brims, a point to the front
    const P = [0, 1, 2].map((k) => { const a = (k * Math.PI * 2) / 3; return [Math.sin(a) * 0.29, Math.cos(a) * 0.29]; });
    for (let k = 0; k < 3; k++) {
      const [p, q] = [P[k], P[(k + 1) % 3]], n = [p[0] + q[0], 0.3, p[1] + q[1]];
      b.quad([p[0], 1.0, p[1]], [q[0], 1.0, q[1]], [q[0] * 0.9, 1.13, q[1] * 0.9], [p[0] * 0.9, 1.13, p[1] * 0.9], felt, n);
      b.quad([p[0] * 0.9, 1.13, p[1] * 0.9], [q[0] * 0.9, 1.13, q[1] * 0.9], [q[0] * 0.89, 1.15, q[1] * 0.89], [p[0] * 0.89, 1.15, p[1] * 0.89], braid, n);
      b.quad([p[0], 1.0, p[1]], [q[0], 1.0, q[1]], [0, 1.02, 0], [0, 1.02, 0], felt, [0, 1, 0]);
    }
  }
  if (look?.face === 'shades') {
    b.box(-0.105, 0.92, 0.09, -0.015, 0.965, 0.125, col('#141416'));
    b.box(0.015, 0.92, 0.09, 0.105, 0.965, 0.125, col('#141416'));
    b.box(-0.11, 0.945, 0.08, 0.11, 0.96, 0.115, col('#141416'));
  } else if (look?.face === 'scarf') {
    b.cyl(0, 0, 0.7, 0.79, 0.13, 0.1, 8, col('#c8282e'));
    b.box(-0.03, 0.56, 0.12, 0.05, 0.74, 0.15, col('#c8282e'));
  }
}

// ---------- player dinghy ----------
export const DINGHY_PALETTES = [
  { bottom: '#1f3f66', side: '#3f93cf', stripe: '#f4f1ea' }, // player: sky blue + white
  { bottom: '#2f3b4f', side: '#c8463a', stripe: '#efece4' },
  { bottom: '#3a3a3a', side: '#2f6b52', stripe: '#e8c547' },
  { bottom: '#7a2f2a', side: '#e9d9a8', stripe: '#3c6e8c' },
];

export function modelDinghy(b, pal = DINGHY_PALETTES[0]) {
  const sec = hull(b, {
    L: 4.2, stations: 14,
    w: (t) => (t < 0.6 ? 0.7 + (0.08 * t) / 0.6 : 0.78 * Math.sqrt(Math.max(0, 1 - ((t - 0.6) / 0.4) ** 2))),
    h: (t) => 0.55 + 0.24 * Math.max(0, (t - 0.55) / 0.45) ** 2,
    k: (t) => -0.2 + 0.5 * Math.max(0, (t - 0.68) / 0.32) ** 2,
    colors: {
      bottom: col(pal.bottom), side: col(pal.side), stripe: col(pal.stripe),
      rim: col('#8b5a34'), inner: col('#d9d4c8'), floor: col('#a7835a'), transom: col(pal.side),
    },
  });
  const wood = col('#9a6a3e');
  for (const t of [0.1, 0.42, 0.7]) {
    const s = sec(t);
    b.box(-s.w + 0.07, s.h - 0.22, s.z - 0.14, s.w - 0.07, s.h - 0.17, s.z + 0.14, wood);
  }
  // bow fender rope
  const bow = sec(0.98);
  b.box(-0.04, bow.h - 0.1, bow.z - 0.1, 0.04, bow.h + 0.02, bow.z + 0.12, col('#d8cfb4'));
  // its character, the rubber-fender boat: fat blue fenders hung along both sides on short lines (they're what
  // it bounces off walls with), an anchor at the bow, a red fuel can aft and a lifebuoy on the middle thwart
  const fend = col('#2f6fb3'), line = col('#e9e2d0');
  for (const t of [0.2, 0.45, 0.68]) {
    const q = sec(t);
    for (const sg of [-1, 1]) {
      const x = sg * (q.w + 0.09);
      b.rod([sg * (q.w - 0.02), q.h + 0.01, q.z], [x, q.h - 0.12, q.z], 0.008, line);
      b.cyl(x, q.z, q.h - 0.45, q.h - 0.12, 0.085, 0.085, 8, fend, { top: shade(fend, 1.25) });
    }
  }
  const an = sec(0.78), steel = col('#6d7276'), ay = an.k + 0.16;
  b.box(-0.02, ay, an.z - 0.22, 0.02, ay + 0.035, an.z + 0.12, steel); // the anchor, lying on the floor: its shank
  b.box(-0.13, ay, an.z + 0.1, 0.13, ay + 0.035, an.z + 0.14, steel); // and its arms
  const st = sec(0.04);
  b.box(0.2, st.k + 0.22, st.z + 0.1, 0.42, st.k + 0.5, st.z + 0.28, col('#c8352a')); // fuel can
  b.box(0.27, st.k + 0.5, st.z + 0.16, 0.35, st.k + 0.55, st.z + 0.22, col('#2a2a2a'));
  const lb = sec(0.42), ly = lb.h - 0.16;
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2, a1 = ((i + 1) / 8) * Math.PI * 2, r = 0.2;
    b.rod([0.25 + Math.cos(a0) * r, ly, lb.z + Math.sin(a0) * r], [0.25 + Math.cos(a1) * r, ly, lb.z + Math.sin(a1) * r], 0.045, i % 2 ? col('#f4f1ea') : col('#d8382c'));
  }
  return { seatY: sec(0.1).h - 0.17, sternZ: -2.1, gunwale: sec(0).h };
}

export function modelOutboard(b) {
  // pivot at origin = mounting bracket on the transom
  const body = col('#2b2f33'), white = col('#e8e6e0'), red = col('#b03a2e');
  b.box(-0.17, 0.1, -0.45, 0.17, 0.5, -0.05, body);
  b.box(-0.175, 0.42, -0.46, 0.175, 0.52, -0.04, white);
  b.box(-0.175, 0.25, -0.46, 0.175, 0.28, -0.04, red);
  b.box(-0.05, -0.75, -0.3, 0.05, 0.12, -0.18, body); // shaft
  b.box(-0.07, -0.85, -0.42, 0.07, -0.7, -0.08, body); // lower unit
  b.box(-0.01, -0.98, -0.35, 0.01, -0.85, -0.15, body); // skeg
  b.cyl(0, -0.37, -0.79, -0.77, 0.16, 0.16, 3, col('#9a9a96')); // prop
  // tiller arm forward
  b.box(-0.03, 0.32, -0.05, 0.03, 0.38, 0.62, body);
  b.box(-0.045, 0.31, 0.5, 0.045, 0.4, 0.7, col('#111111'));
}

// ---------- traffic ----------
export function modelGondola(b, opts = {}) {
  const L = 10.8;
  const sec = hull(b, {
    L, stations: 16,
    w: (t) => 0.72 * Math.pow(Math.sin(Math.PI * t), 0.55),
    h: (t) => 0.38 + 1.05 * Math.pow(Math.abs(2 * t - 1), 5),
    k: (t) => -0.22 + 0.55 * Math.pow(Math.abs(2 * t - 1), 4),
    stripeH: 0.05,
    colors: {
      bottom: col('#121214'), side: col('#17171a'), stripe: col('#b08a3a'),
      rim: col('#1d1d20'), inner: col('#2a2522'), floor: col('#4a3a2c'), transom: col('#17171a'),
    },
  });
  // ferro (bow iron)
  const silver = col('#c9c9c4');
  const bz = L / 2 - 0.15, by = sec(0.985).h;
  b.box(-0.02, by - 0.2, bz - 0.1, 0.02, by + 0.9, bz + 0.08, silver);
  for (let i = 0; i < 6; i++) {
    const y = by - 0.1 + i * 0.12;
    b.box(-0.02, y, bz - 0.05, 0.02, y + 0.05, bz + 0.35, silver);
  }
  b.box(-0.02, by + 0.8, bz - 0.3, 0.02, by + 0.95, bz + 0.45, silver);
  // stern curl
  const sy = sec(0.02).h;
  b.box(-0.03, sy - 0.1, -L / 2 + 0.05, 0.03, sy + 0.25, -L / 2 + 0.3, col('#1d1d20'));
  if (opts.covered) {
    const blue = col('#2d4f86');
    b.box(-0.62, 0.38, -3.4, 0.62, 0.62, 3.2, blue);
    b.box(-0.45, 0.62, -3.2, 0.45, 0.72, 3.0, shade(blue, 1.08));
  } else {
    // passenger seat: red cushions, gold trim
    const red = col('#8e1f24'), gold = col('#c59a3c');
    b.box(-0.5, -0.05, -1.2, 0.5, 0.5, -0.2, red); // (down to the floor)
    b.box(-0.52, 0.5, -1.25, 0.52, 0.95, -1.05, red);
    b.box(-0.55, 0.45, -1.3, -0.48, 0.98, -0.2, gold);
    b.box(0.48, 0.45, -1.3, 0.55, 0.98, -0.2, gold);
    b.box(-0.45, -0.05, 0.4, 0.45, 0.35, 1.0, red);
    // stern deck where the gondolier stands
    b.box(-0.4, 0.5, -4.6, 0.4, 0.56, -3.8, col('#3a2e24'));
    b.box(-0.3, 0.15, -4.5, 0.3, 0.5, -3.9, col('#2a2119')); // its frame, down to the hull
    // forcola (oarlock) on the right
    b.box(-0.62, 0.4, -3.4, -0.5, 1.15, -3.25, col('#6b4a30'));
  }
}

// ---------- player boat variants ----------

/** a round decal on the hull's side (both sides): centred at station t, y; r m across; just proud of the planking */
function sideDisc(b, sec, t, y, r, color, segs = 10, lift = 0.012) {
  const s = sec(t);
  for (const sg of [-1, 1]) {
    const x = sg * (s.w + lift);
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      b.tri([x, y, s.z], [x, y + Math.sin(a0) * r, s.z + Math.cos(a0) * r], [x, y + Math.sin(a1) * r, s.z + Math.cos(a1) * r], color, [sg, 0, 0]);
    }
  }
}

export function modelSmallSkiff(b, pal = { bottom: '#2f5a3a', side: '#f0d27a', stripe: '#e0662e' }) { // sunny yellow + orange
  const sec = hull(b, {
    L: 3.3, stations: 12,
    w: (t) => (t < 0.6 ? 0.6 + (0.06 * t) / 0.6 : 0.66 * Math.sqrt(Math.max(0, 1 - ((t - 0.6) / 0.4) ** 2))),
    h: (t) => 0.48 + 0.2 * Math.max(0, (t - 0.55) / 0.45) ** 2,
    k: (t) => -0.16 + 0.42 * Math.max(0, (t - 0.68) / 0.32) ** 2,
    colors: {
      bottom: col(pal.bottom), side: col(pal.side), stripe: col(pal.stripe),
      rim: col('#7a5030'), inner: col('#cfc7b6'), floor: col('#9a7a52'), transom: col(pal.side),
    },
  });
  const wood = col('#9a6a3e');
  for (const t of [0.12, 0.55]) {
    const s = sec(t);
    b.box(-s.w + 0.06, s.h - 0.2, s.z - 0.12, s.w - 0.06, s.h - 0.15, s.z + 0.12, wood);
  }
  // its character: painted eyes on the bow (the old oculus, to see its way through the narrow canals),
  // a pair of oars stowed along the thwarts, a bailer and a coil of bow line
  const e = sec(0.8);
  sideDisc(b, sec, 0.8, e.h - 0.16, 0.075, col('#f4efe2'), 10, 0.014);
  sideDisc(b, sec, 0.8, e.h - 0.16, 0.035, col('#141414'), 8, 0.02);
  const oar = col('#b98a55'), blade = col('#e0662e');
  for (const x of [-0.32, 0.3]) {
    const a = sec(0.08), c = sec(0.66);
    b.rod([x, a.h - 0.12, a.z], [x * 0.85, c.h - 0.1, c.z], 0.022, oar);
    b.box(x * 0.85 - 0.06, c.h - 0.115, c.z - 0.02, x * 0.85 + 0.06, c.h - 0.095, c.z + 0.3, blade);
  }
  const m = sec(0.35);
  b.cyl(-0.25, m.z, m.k + 0.17, m.k + 0.35, 0.11, 0.09, 8, col('#3b6fb0')); // the bailer, on the floor
  const f = sec(0.72);
  b.cyl(0, f.z, f.k + 0.15, f.k + 0.21, 0.13, 0.13, 10, col('#d8cfb4'), { top: col('#bfb595') }); // coiled bow line, on the floor
  return { sternZ: -1.65, gunwale: sec(0).h, driver: [0.2, sec(0.12).h - 0.15, -1.2], motorScale: 0.85 };
}

export function modelRunabout(b, pal = { bottom: '#141414', side: '#a3221f', stripe: '#d8b04a' }) { // racing red + gold
  const sec = hull(b, {
    L: 5.8, stations: 16,
    w: (t) => (t < 0.55 ? 0.95 + (0.07 * t) / 0.55 : 1.02 * Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2))),
    h: (t) => 0.7 + 0.28 * Math.max(0, (t - 0.5) / 0.5) ** 2,
    k: (t) => -0.3 + 0.55 * Math.max(0, (t - 0.68) / 0.32) ** 2,
    colors: {
      bottom: col(pal.bottom), side: col(pal.side), stripe: col(pal.stripe),
      rim: col('#a8703f'), inner: col('#e4ddcc'), floor: col('#b08a5a'), transom: col(pal.side),
    },
  });
  // mahogany foredeck
  const deck = col('#8a4f2a');
  for (let i = 0; i < 8; i++) {
    const A = sec(0.6 + i * 0.05), B = sec(0.6 + (i + 1) * 0.05);
    b.quad([-A.w, A.h + 0.02, A.z], [A.w, A.h + 0.02, A.z], [B.w, B.h + 0.02, B.z], [-B.w, B.h + 0.02, B.z], deck, [0, 1, 0]);
  }
  // its character, a little racer: a cream king plank and pinstripes down the foredeck, white racing roundels on
  // both bows, a chrome rail round the stern and a flagstaff with a pennant
  const cream = col('#efe3c4'), chrome = col('#d6d8da');
  for (let i = 0; i < 8; i++) {
    const A = sec(0.6 + i * 0.05), B = sec(0.6 + (i + 1) * 0.05);
    for (const [x0, x1] of [[-0.05, 0.05], [-A.w * 0.55 - 0.02, -A.w * 0.55 + 0.02], [A.w * 0.55 - 0.02, A.w * 0.55 + 0.02]]) {
      const k = B.w / Math.max(0.01, A.w);
      b.quad([x0, A.h + 0.025, A.z], [x1, A.h + 0.025, A.z], [x1 * (x0 === -0.05 ? 1 : k), B.h + 0.025, B.z], [x0 * (x0 === -0.05 ? 1 : k), B.h + 0.025, B.z], cream, [0, 1, 0]);
    }
  }
  const rd = sec(0.72);
  sideDisc(b, sec, 0.72, rd.h - 0.3, 0.2, col('#f4f1ea'), 14, 0.014);
  sideDisc(b, sec, 0.72, rd.h - 0.3, 0.13, col('#a3221f'), 12, 0.02);
  sideDisc(b, sec, 0.72, rd.h - 0.3, 0.07, col('#f4f1ea'), 10, 0.026);
  const s0 = sec(0.0), s1 = sec(0.1);
  for (const sg of [-1, 1]) {
    b.rod([sg * (s0.w - 0.06), s0.h, s0.z + 0.05], [sg * (s0.w - 0.06), s0.h + 0.22, s0.z + 0.05], 0.015, chrome);
    b.rod([sg * (s1.w - 0.06), s1.h, s1.z], [sg * (s1.w - 0.06), s1.h + 0.22, s1.z], 0.015, chrome);
    b.rod([sg * (s0.w - 0.06), s0.h + 0.22, s0.z + 0.05], [sg * (s1.w - 0.06), s1.h + 0.22, s1.z], 0.015, chrome);
  }
  b.rod([-(s0.w - 0.06), s0.h + 0.22, s0.z + 0.05], [s0.w - 0.06, s0.h + 0.22, s0.z + 0.05], 0.015, chrome);
  b.rod([0.35, s0.h, s0.z + 0.08], [0.35, s0.h + 1.0, s0.z + 0.08], 0.012, chrome); // the flagstaff, to port of the motor
  b.tri([0.35, s0.h + 1.0, s0.z + 0.08], [0.35, s0.h + 0.8, s0.z + 0.08], [0.35, s0.h + 0.9, s0.z - 0.4], col('#d8b04a'), [1, 0, 0]);
  // centre console with windscreen and wheel
  const c = sec(0.42);
  const cx = -0.42; // starboard side console
  b.box(cx - 0.3, c.k + 0.2, c.z - 0.25, cx + 0.3, c.h + 0.25, c.z + 0.35, col('#f1eee6'));
  b.quad([cx - 0.33, c.h + 0.25, c.z + 0.35], [cx + 0.33, c.h + 0.25, c.z + 0.35], [cx + 0.28, c.h + 0.52, c.z + 0.24], [cx - 0.28, c.h + 0.52, c.z + 0.24], col('#2a343c'), [0, 0.4, 1]);
  b.cyl(cx, c.z - 0.05, c.h + 0.3, c.h + 0.34, 0.2, 0.2, 10, col('#1c1c1c'));
  // passenger seat on the port side
  b.box(0.2, c.k + 0.2, c.z - 0.9, 0.75, c.h - 0.1, c.z - 0.4, col('#e9e2d0'));
  // bench seat aft
  const st = sec(0.12);
  b.box(-st.w + 0.1, st.k + 0.2, st.z - 0.25, st.w - 0.1, st.h - 0.15, st.z + 0.25, col('#e9e2d0'));
  b.box(-st.w + 0.1, st.h - 0.15, st.z - 0.3, st.w - 0.1, st.h + 0.25, st.z - 0.2, col('#e9e2d0'));
  return { sternZ: -2.85, gunwale: sec(0).h, driver: [cx, sec(0.3).h - 0.25, c.z - 0.75], passenger: [0.47, sec(0.3).h - 0.25, c.z - 0.62], motorScale: 1.25, twin: 0.45,
    eye: [cx, sec(0.3).h + 1.0, c.z - 0.7] }; // eye clears the windscreen
}

// Motor barge for open water: long, flat, steel, with cargo and an aft wheelhouse. bulk: laid out for a bulk cargo
// instead, its deck clear and coamed, stained red with ore (what it carries is heaped on by life/oreDockLife.js).
export const BARGE_HOLD = { z0: -2.6, z1: 3.9, w: 1.72, y: 0.9 }; // (its hold: from, to, half width, deck height)
export function modelBarge(b, bulk = false) {
  const sec = hull(b, {
    L: 13, stations: 14,
    w: (t) => (t < 0.86 ? 2.15 : 2.15 * Math.sqrt(Math.max(0, 1 - ((t - 0.86) / 0.14) ** 2))),
    h: (t) => 0.95 + 0.25 * Math.max(0, (t - 0.85) / 0.15) ** 2,
    k: (t) => -0.55 + 0.6 * Math.max(0, (t - 0.88) / 0.12) ** 2,
    stripeH: 0.14,
    colors: {
      bottom: col('#5a2e26'), side: col('#2f3d47'), stripe: col('#d8b04a'),
      rim: col('#3a3a3a'), inner: col('#56606a'), floor: col('#6b6256'), transom: col('#2f3d47'),
    },
  });
  // flat deck over the hold with cargo
  const d0 = sec(0.28), d1 = sec(0.82), dy = d0.h - 0.05;
  b.box(-1.95, d0.k + 0.3, d0.z, 1.95, dy, d1.z, col('#4a5258'), { top: bulk ? col('#6e4032') : col('#6d675c') });
  const cargo = [col('#b8463a'), col('#3f6f8f'), col('#c9a14a'), col('#5f7a4a')];
  if (bulk) {
    const H = BARGE_HOLD, c = col('#5d4a42');
    for (const sg of [-1, 1]) b.box(sg * (H.w + 0.05) - 0.05, dy, H.z0, sg * (H.w + 0.05) + 0.05, dy + 0.4, H.z1, c);
    for (const z of [H.z0, H.z1]) b.box(-H.w - 0.1, dy, z - 0.05, H.w + 0.1, dy + 0.4, z + 0.05, c);
  } else for (let i = 0; i < 4; i++) {
    const z0 = d0.z + 0.4 + i * 1.75, h = 0.9 + ((i * 37) % 5) * 0.12;
    b.box(-1.6, dy, z0, -0.1, dy + h, z0 + 1.5, cargo[i % 4]);
    b.box(0.1, dy, z0, 1.6, dy + h * 0.8, z0 + 1.5, cargo[(i + 2) % 4]);
  }
  // a steel foredeck from the hold to the stem, flush with the gunwale (the figurehead stands on it)
  foredeck(b, sec, 0.82, 1, col('#6d675c'), 10, 0.0);
  b.box(-1.95, d1.k + 0.3, d1.z - 0.05, 1.95, d1.h, d1.z + 0.05, col('#4a5258')); // the hold's forward bulkhead, up to it
  // wheelhouse aft, on its own deck (closed down to the hull floor: nothing to see under it)
  const w = sec(0.1), a0 = sec(0.012);
  b.box(-1.98, d0.k + 0.3, a0.z, 1.98, dy, d0.z, col('#4a5258'), { top: col('#6d675c') });
  b.box(-1.3, w.k + 0.25, w.z - 1.1, 1.3, w.h + 1.9, w.z + 1.1, col('#e8e2d2'), { top: col('#3a3a3a') });
  for (const z of [w.z + 1.11]) b.quad([-1.1, w.h + 1.0, z], [1.1, w.h + 1.0, z], [1.1, w.h + 1.7, z], [-1.1, w.h + 1.7, z], col('#2a343c'), [0, 0, 1]);
  for (const x of [-1.31, 1.31]) b.quad([x, w.h + 1.0, w.z - 0.8], [x, w.h + 1.0, w.z + 0.8], [x, w.h + 1.7, w.z + 0.8], [x, w.h + 1.7, w.z - 0.8], col('#2a343c'), [Math.sign(x), 0, 0]);
  b.cyl(0.7, w.z - 0.6, w.h + 1.9, w.h + 2.9, 0.14, 0.14, 6, col('#2b2b2b'));
  b.box(-0.5, w.h + 1.9, w.z - 0.2, 0.5, w.h + 2.05, w.z + 0.2, col('#d8b04a'));
  // bollards and tyre fenders
  for (const t of [0.3, 0.55, 0.8]) {
    const q = sec(t);
    for (const sg of [-1, 1]) b.cyl(sg * (q.w + 0.02), q.z, q.h - 0.55, q.h - 0.1, 0.22, 0.22, 8, col('#1c1c1c'));
  }
  // driver stands at the helm inside the wheelhouse
  return { sternZ: -6.5, gunwale: sec(0).h, driver: [0, w.h - 0.2, w.z + 0.2], noOutboard: true, standing: true, eye: [0, w.h + 1.5, w.z + 1.35] };
}

// ---------- sailboat ----------
// A lagoon daysailer: white hull, varnished deck forward, ochre sails.
export function modelSailboat(b, pal = { bottom: '#2b3a4f', side: '#f3efe6', stripe: '#1f3f66' }) {
  const sec = hull(b, {
    L: 7.2, stations: 16,
    w: (t) => (t < 0.5 ? 1.18 + (0.07 * t) / 0.5 : 1.25 * Math.sqrt(Math.max(0, 1 - ((t - 0.5) / 0.5) ** 2))),
    h: (t) => 0.85 + 0.3 * Math.max(0, (t - 0.5) / 0.5) ** 2,
    k: (t) => -0.35 + 0.65 * Math.max(0, (t - 0.7) / 0.3) ** 2,
    colors: {
      bottom: col(pal.bottom), side: col(pal.side), stripe: col(pal.stripe),
      rim: col('#8b5a34'), inner: col('#e8e2d4'), floor: col('#a7835a'), transom: col(pal.side),
    },
  });
  const teak = col('#b07a45');
  // foredeck from the mast to the bow
  for (let i = 0; i < 10; i++) {
    const A = sec(0.62 + i * 0.038), B = sec(0.62 + (i + 1) * 0.038);
    b.quad([-A.w, A.h + 0.03, A.z], [A.w, A.h + 0.03, A.z], [B.w, B.h + 0.03, B.z], [-B.w, B.h + 0.03, B.z], shade(teak, i % 2 ? 1 : 0.94), [0, 1, 0]);
  }
  // cockpit benches and the tiller
  const c = sec(0.18);
  for (const sg of [-1, 1]) {
    b.box(sg * (c.w - 0.35) - 0.18, -0.15, -2.85, sg * (c.w - 0.35) + 0.18, c.h - 0.35, -0.65, shade(teak, 0.78)); // the locker under it
    b.box(sg * (c.w - 0.35) - 0.2, c.h - 0.35, -2.9, sg * (c.w - 0.35) + 0.2, c.h - 0.28, -0.6, teak);
  }
  b.rod([0, sec(0).h + 0.05, -3.55], [0, sec(0).h + 0.25, -2.5], 0.04, col('#7a5232'));
  // mast and forestay
  const mz = 1.0, deck = sec(0.64).h;
  b.cyl(0, mz, sec(stationAt(sec, mz)).k + 0.15, deck + 9.2, 0.08, 0.05, 8, col('#cfc8b8')); // (stepped on the floor, through the deck)
  b.rod([0, sec(0.97).h + 0.1, 3.35], [0, deck + 7.3, mz + 0.05], 0.012, col('#5d5d5d'));
  return { mastZ: mz, deckY: deck, bowZ: 3.35, bowY: sec(0.97).h + 0.1, seatY: c.h - 0.28, gunwale: sec(0).h };
}

const SAIL = col('#c8692e'), SAIL2 = col('#b55a24'), SAIL_SUN = col('#e8b64a');
// mainsail + boom, built around the mast foot at the origin (deck level 0),
// swinging to +x; the sail bellies toward +x
export function modelMainsail(b) {
  b.rod([0, 1.0, 0.05], [0, 1.0, -3.6], 0.05, col('#8b6a44'));
  const T = [0, 1.08, -0.06], H = [0, 8.9, -0.06], C = [0, 1.08, -3.5];
  const P = [0.42, 3.8, -1.25];
  b.tri(T, H, P, SAIL, [1, 0, 0]);
  b.tri(H, C, P, SAIL2, [1, 0.1, 0]);
  b.tri(C, T, P, SAIL, [1, -0.1, 0]);
  // a sun emblem, the way lagoon sails are painted
  b.tri([0.4, 4.6, -1.0], [0.36, 3.9, -1.6], [0.38, 3.6, -0.75], SAIL_SUN, [1, 0, 0]);
  b.tri([0.4, 4.6, -1.0], [0.36, 3.9, -1.6], [0.33, 4.75, -1.7], SAIL_SUN, [1, 0, 0]);
}
// jib, built around the forestay foot at the origin with its luff along the
// stay up to the mast. `angle` swings the clew out by turning the sail about
// the stay itself, so the luff always stays on the wire.
export function jibStayAxis(stayLen, stayH) {
  const l = Math.hypot(stayH, stayLen);
  return [0, stayH / l, -stayLen / l];
}
function aboutAxis(p, k, a) {
  // Rodrigues rotation of point p about unit axis k through the origin
  const c = Math.cos(a), s = Math.sin(a), d = p[0] * k[0] + p[1] * k[1] + p[2] * k[2];
  const x = [k[1] * p[2] - k[2] * p[1], k[2] * p[0] - k[0] * p[2], k[0] * p[1] - k[1] * p[0]];
  return [0, 1, 2].map((i) => p[i] * c + x[i] * s + k[i] * d * (1 - c));
}
export function modelJib(b, stayLen = 2.35, stayH = 6.2, angle = 0) {
  const k = jibStayAxis(stayLen, stayH);
  const T = [0, 0.05, 0], H = [0, stayH, -stayLen];
  const C = aboutAxis([0, 0.5, -2.7], k, angle), P = aboutAxis([0.32, 2.2, -1.5], k, angle);
  b.tri(T, H, P, SAIL, [1, 0, 0]);
  b.tri(H, C, P, SAIL2, [1, 0.1, 0]);
  b.tri(C, T, P, SAIL, [1, -0.1, 0]);
}
// masthead wind pennant, pointing along +z
export function modelWindex(b) {
  b.tri([0, 0, 0], [0, 0.12, 0.6], [0, -0.12, 0.6], col('#d83a2f'), [1, 0, 0]);
}
// whole rig with the boom fixed at `boom` rad toward +x (traffic boats)
export function bakedRig(b, info, boom) {
  b.withPlacement(0, info.deckY, info.mastZ, boom, () => modelMainsail(b));
  b.withPlacement(0, info.bowY, info.bowZ, 0, () => modelJib(b, info.bowZ - info.mastZ, info.deckY + 7.25 - info.bowY, boom * 0.8));
}

