// Low-poly boat and figure models, written into a MeshBuilder in local space:
// +z is forward (bow), y is up, the waterline is y = 0.
import { col, shade } from '../world/meshbuilder.js';

// Generic hull from stations along the length. t=0 stern (transom), t=1 bow.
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

export function modelSeatedDriver(b) {
  const skin = SKIN[1];
  const shirt = col('#2f4f7a');
  const pants = col('#3c3a36');
  // hips & legs bent forward
  b.box(-0.18, 0, -0.15, 0.18, 0.16, 0.15, pants);
  b.box(-0.17, 0.02, 0.1, -0.03, 0.16, 0.55, pants);
  b.box(0.03, 0.02, 0.1, 0.17, 0.16, 0.55, pants);
  b.box(-0.17, -0.38, 0.45, -0.03, 0.06, 0.58, pants);
  b.box(0.03, -0.38, 0.45, 0.17, 0.06, 0.58, pants);
  // torso, leaning slightly
  b.box(-0.2, 0.16, -0.14, 0.2, 0.72, 0.12, shirt);
  // left arm resting, right arm back to tiller
  b.box(-0.27, 0.34, -0.06, -0.19, 0.68, 0.06, shirt);
  b.box(0.19, 0.4, -0.3, 0.27, 0.68, 0.02, shirt);
  b.box(-0.06, 0.72, -0.06, 0.06, 0.8, 0.06, skin);
  b.cyl(0, 0, 0.8, 1.02, 0.12, 0.11, 7, skin);
  // flat cap
  b.cyl(0, 0.01, 1.0, 1.07, 0.13, 0.12, 8, col('#4a4036'));
  b.box(-0.1, 1.0, 0.08, 0.1, 1.03, 0.22, col('#4a4036'));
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
    b.box(-0.5, 0.15, -1.2, 0.5, 0.5, -0.2, red);
    b.box(-0.52, 0.5, -1.25, 0.52, 0.95, -1.05, red);
    b.box(-0.55, 0.45, -1.3, -0.48, 0.98, -0.2, gold);
    b.box(0.48, 0.45, -1.3, 0.55, 0.98, -0.2, gold);
    b.box(-0.45, 0.1, 0.4, 0.45, 0.35, 1.0, red);
    // stern deck where the gondolier stands
    b.box(-0.4, 0.5, -4.6, 0.4, 0.56, -3.8, col('#3a2e24'));
    // forcola (oarlock) on the right
    b.box(-0.62, 0.4, -3.4, -0.5, 1.15, -3.25, col('#6b4a30'));
  }
}

export function modelTaxi(b) {
  const sec = hull(b, {
    L: 9, stations: 14,
    w: (t) => (t < 0.55 ? 1.1 + (0.1 * t) / 0.55 : 1.2 * Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2))),
    h: (t) => 0.75 + 0.3 * Math.max(0, (t - 0.5) / 0.5) ** 2,
    k: (t) => -0.35 + 0.6 * Math.max(0, (t - 0.7) / 0.3) ** 2,
    colors: {
      bottom: col('#5a2f1c'), side: col('#7b4a2b'), stripe: col('#e8e0cc'),
      rim: col('#a8703f'), inner: col('#6a4026'), floor: col('#8a5a34'), transom: col('#7b4a2b'),
    },
  });
  // cabin
  const wood = col('#8a5530'), cream = col('#efe6d0'), glass = col('#1d2328');
  b.box(-0.9, 0.5, -1.6, 0.9, 1.25, 2.0, wood);
  b.box(-0.91, 1.25, -1.5, 0.91, 1.62, 1.9, glass);
  b.box(-0.95, 1.62, -1.7, 0.95, 1.75, 2.1, cream);
  // windshield slope
  b.quad([-0.9, 1.25, 2.0], [0.9, 1.25, 2.0], [0.85, 1.62, 1.9], [-0.85, 1.62, 1.9], glass, [0, 0.3, 1]);
  // little flag at the stern
  b.box(-0.02, sec(0).h, -4.3, 0.02, sec(0).h + 1.1, -4.26, col('#3a3a3a'));
  b.box(-0.01, sec(0).h + 0.7, -4.75, 0.01, sec(0).h + 1.08, -4.28, col('#b8312f'));
  b.box(-0.012, sec(0).h + 0.82, -4.75, 0.012, sec(0).h + 0.96, -4.28, col('#d8b43c'));
}

export function modelTopo(b) {
  const sec = hull(b, {
    L: 8, stations: 12,
    w: (t) => (t < 0.6 ? 1.05 : 1.05 * Math.sqrt(Math.max(0, 1 - ((t - 0.6) / 0.4) ** 2))),
    h: (t) => 0.7 + 0.25 * Math.max(0, (t - 0.6) / 0.4) ** 2,
    k: (t) => -0.3 + 0.5 * Math.max(0, (t - 0.7) / 0.3) ** 2,
    colors: {
      bottom: col('#2f5e3f'), side: col('#e9e4d8'), stripe: col('#b03a2e'),
      rim: col('#6b4a30'), inner: col('#8a7a62'), floor: col('#6e5d48'), transom: col('#e9e4d8'),
    },
  });
  // wheelhouse at the stern
  b.box(-0.55, 0.4, -3.4, 0.55, 1.7, -2.3, col('#e9e4d8'));
  b.box(-0.56, 1.2, -3.35, 0.56, 1.55, -2.35, col('#1d2328'));
  b.box(-0.65, 1.7, -3.5, 0.65, 1.8, -2.2, col('#2f5e3f'));
  // cargo: crates, barrels, sacks
  const cargo = ['#b88a52', '#9e7442', '#c9a46a', '#3f6e8c', '#d9d2c0', '#8c3b2f'].map(col);
  let z = -1.9;
  let k = 0;
  while (z < 2.0) {
    const w = 0.5 + ((k * 37) % 5) * 0.08;
    for (const x of [-0.45, 0.45]) {
      const h = 0.45 + ((k * 13 + (x > 0 ? 7 : 0)) % 4) * 0.12;
      b.box(x - 0.38, 0.4, z, x + 0.38, 0.4 + h, z + w, cargo[(k + (x > 0 ? 3 : 0)) % cargo.length]);
    }
    z += w + 0.08;
    k++;
  }
  void sec;
}

export function modelSkiff(b) {
  hull(b, {
    L: 5, stations: 10,
    w: (t) => (t < 0.6 ? 0.75 : 0.75 * Math.sqrt(Math.max(0, 1 - ((t - 0.6) / 0.4) ** 2))),
    h: (t) => 0.45 + 0.2 * Math.max(0, (t - 0.6) / 0.4) ** 2,
    k: (t) => -0.15 + 0.35 * Math.max(0, (t - 0.7) / 0.3) ** 2,
    colors: {
      bottom: col('#4b3a2a'), side: col('#8a6a48'), stripe: col('#d9cfb8'),
      rim: col('#5e4430'), inner: col('#7a5c3e'), floor: col('#6a4e34'), transom: col('#8a6a48'),
    },
  });
}

// ---------- player boat variants ----------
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

// Motor barge for open water: long, flat, steel, with cargo and an aft wheelhouse.
export function modelBarge(b) {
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
  b.box(-1.95, d0.k + 0.3, d0.z, 1.95, dy, d1.z, col('#4a5258'), { top: col('#6d675c') });
  const cargo = [col('#b8463a'), col('#3f6f8f'), col('#c9a14a'), col('#5f7a4a')];
  for (let i = 0; i < 4; i++) {
    const z0 = d0.z + 0.4 + i * 1.75, h = 0.9 + ((i * 37) % 5) * 0.12;
    b.box(-1.6, dy, z0, -0.1, dy + h, z0 + 1.5, cargo[i % 4]);
    b.box(0.1, dy, z0, 1.6, dy + h * 0.8, z0 + 1.5, cargo[(i + 2) % 4]);
  }
  // wheelhouse aft
  const w = sec(0.1);
  b.box(-1.3, w.h - 0.2, w.z - 1.1, 1.3, w.h + 1.9, w.z + 1.1, col('#e8e2d2'), { top: col('#3a3a3a') });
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

// ---------- extra traffic ----------
export function modelSpeedboat(b) {
  const sec = hull(b, {
    L: 7, stations: 16,
    w: (t) => (t < 0.5 ? 1.05 + (0.05 * t) / 0.5 : 1.1 * Math.sqrt(Math.max(0, 1 - ((t - 0.5) / 0.5) ** 2))),
    h: (t) => 0.8 + 0.3 * Math.max(0, (t - 0.5) / 0.5) ** 2,
    k: (t) => -0.4 + 0.65 * Math.max(0, (t - 0.65) / 0.35) ** 2,
    colors: {
      bottom: col('#1a2236'), side: col('#f3f1ea'), stripe: col('#1f3f6e'),
      rim: col('#9a6a3e'), inner: col('#e9e2d0'), floor: col('#a87d50'), transom: col('#f3f1ea'),
    },
  });
  const deck = col('#7e4526');
  for (let i = 0; i < 9; i++) {
    const A = sec(0.55 + i * 0.05), B = sec(0.55 + (i + 1) * 0.05);
    b.quad([-A.w, A.h + 0.02, A.z], [A.w, A.h + 0.02, A.z], [B.w, B.h + 0.02, B.z], [-B.w, B.h + 0.02, B.z], deck, [0, 1, 0]);
  }
  const ws = sec(0.55);
  b.quad([-ws.w * 0.9, ws.h, ws.z], [ws.w * 0.9, ws.h, ws.z], [ws.w * 0.8, ws.h + 0.5, ws.z - 0.35], [-ws.w * 0.8, ws.h + 0.5, ws.z - 0.35], col('#2a343c'), [0, 0.5, 1]);
  const aft = sec(0.1);
  b.box(-aft.w + 0.1, aft.h - 0.05, aft.z - 0.6, aft.w - 0.1, aft.h + 0.08, aft.z + 0.5, deck);
  b.withPlacement(0.45, 0.25, -0.2, 0, () => modelSeatedDriver(b));
  b.withPlacement(-0.45, 0.25, -0.2, 0, () => modelSeatedDriver(b));
}

export function modelService(b, kind = 'police') {
  const pal = kind === 'police'
    ? { bottom: '#16223e', side: '#2f5fa8', stripe: '#f1eee6', cabin: '#f1eee6', roof: '#2f5fa8', light: '#5ab0ff' }
    : { bottom: '#2a2a2a', side: '#f1eee6', stripe: '#e8742a', cabin: '#f1eee6', roof: '#e8742a', light: '#ff5a4a' };
  hull(b, {
    L: 9, stations: 14,
    w: (t) => (t < 0.55 ? 1.15 + (0.08 * t) / 0.55 : 1.23 * Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2))),
    h: (t) => 0.85 + 0.3 * Math.max(0, (t - 0.5) / 0.5) ** 2,
    k: (t) => -0.4 + 0.6 * Math.max(0, (t - 0.7) / 0.3) ** 2,
    stripeH: 0.18,
    colors: {
      bottom: col(pal.bottom), side: col(pal.side), stripe: col(pal.stripe),
      rim: col('#2a2a2a'), inner: col('#d8d4ca'), floor: col('#6a6a66'), transom: col(pal.side),
    },
  });
  b.box(-0.95, 0.6, -1.8, 0.95, 1.35, 1.6, col(pal.cabin));
  b.box(-0.96, 1.35, -1.7, 0.96, 1.7, 1.5, col('#1d2328'));
  b.box(-1.0, 1.7, -1.9, 1.0, 1.82, 1.7, col(pal.roof));
  b.box(-0.5, 1.82, 0.4, 0.5, 2.0, 0.7, col(pal.light));
  b.box(-0.08, 1.82, -1.6, 0.08, 2.9, -1.45, col('#2a2a2a'));
}

export function modelVaporetto(b) {
  const L = 22;
  hull(b, {
    L, stations: 18,
    w: (t) => (t < 0.7 ? 2.05 : 2.05 * Math.sqrt(Math.max(0, 1 - ((t - 0.7) / 0.3) ** 2))) * (t < 0.08 ? 0.9 + t * 1.2 : 1),
    h: (t) => 1.0 + 0.25 * Math.max(0, (t - 0.7) / 0.3) ** 2,
    k: (t) => -0.7 + 0.6 * Math.max(0, (t - 0.8) / 0.2) ** 2,
    stripeH: 0.25,
    colors: {
      bottom: col('#252525'), side: col('#3a3d40'), stripe: col('#111111'),
      rim: col('#2a2a2a'), inner: col('#5a5a5a'), floor: col('#6e6a62'), transom: col('#3a3d40'),
    },
  });
  const white = col('#eeece6'), glass = col('#1b2126'), roof = col('#c9c6bd');
  // long passenger cabin
  b.box(-1.8, 0.9, -8.5, 1.8, 1.7, 5.5, white);
  b.box(-1.81, 1.7, -8.3, 1.81, 2.55, 5.3, glass);
  b.box(-1.85, 2.55, -8.7, 1.85, 2.7, 5.7, roof);
  // wheelhouse on the roof
  b.box(-0.9, 2.7, 3.2, 0.9, 3.6, 5.0, white);
  b.box(-0.91, 3.1, 3.3, 0.91, 3.5, 4.9, glass);
  b.box(-1.0, 3.6, 3.1, 1.0, 3.7, 5.1, roof);
  // line board and open stern deck railing
  b.box(-0.6, 3.0, 5.0, 0.6, 3.45, 5.06, col('#e8a33a'));
  b.box(-1.9, 1.0, -10.8, -1.82, 1.9, -8.6, col('#9a9a96'));
  b.box(1.82, 1.0, -10.8, 1.9, 1.9, -8.6, col('#9a9a96'));
  b.box(-1.9, 1.82, -10.8, 1.9, 1.9, -10.72, col('#9a9a96'));
  // passengers on the stern deck
  for (const [x, z, c] of [[-1.0, -9.6, '#b8312f'], [0.2, -10.1, '#2f4f7a'], [1.1, -9.3, '#e9d9a8']]) {
    b.box(x - 0.2, 1.0, z - 0.12, x + 0.2, 2.3, z + 0.12, col(c));
    b.cyl(x, z, 2.3, 2.55, 0.12, 0.11, 6, col('#d9a77f'));
  }
}

// ---------- sailboat ----------
// A Venetian lagoon daysailer: white hull, varnished deck forward, ochre sails.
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
  for (const sg of [-1, 1]) b.box(sg * (c.w - 0.35) - 0.2, c.h - 0.35, -2.9, sg * (c.w - 0.35) + 0.2, c.h - 0.28, -0.6, teak);
  b.rod([0, sec(0).h + 0.05, -3.55], [0, sec(0).h + 0.25, -2.5], 0.04, col('#7a5232'));
  // mast and forestay
  const mz = 1.0, deck = sec(0.64).h;
  b.cyl(0, mz, deck - 0.2, deck + 9.2, 0.08, 0.05, 8, col('#cfc8b8'));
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
function bakedRig(b, info, boom) {
  b.withPlacement(0, info.deckY, info.mastZ, boom, () => modelMainsail(b));
  b.withPlacement(0, info.bowY, info.bowZ, 0, () => modelJib(b, info.bowZ - info.mastZ, info.deckY + 7.25 - info.bowY, boom * 0.8));
}

// canalOnly: small craft that keep to the canals (on open water only sailboats
// represent the small boats)
export const TRAFFIC_SPECS = {
  gondola: { canalOnly: true, L: 10.8, beam: 1.4, speed: 1.5, turn: 0.45, model: modelGondola, wake: false },
  taxi: { L: 9, beam: 2.3, speed: 5.0, turn: 0.8, model: modelTaxi, wake: true },
  topo: { L: 8, beam: 2.1, speed: 3.0, turn: 0.7, model: modelTopo, wake: true },
  speedboat: { canalOnly: true, L: 7, beam: 2.2, speed: 10.5, narrowSpeed: 5.5, turn: 1.1, model: modelSpeedboat, wake: true, spray: true },
  police: { L: 9, beam: 2.4, speed: 8, narrowSpeed: 5, turn: 0.9, model: (b) => modelService(b, 'police'), wake: true, spray: true },
  ambulance: { L: 9, beam: 2.4, speed: 8.5, narrowSpeed: 5, turn: 0.9, model: (b) => modelService(b, 'ambulance'), wake: true, spray: true },
  vaporetto: { L: 22, beam: 4.1, speed: 4.2, turn: 0.32, model: modelVaporetto, wake: true, wideOnly: true },
  // lake sailboats: the rig is baked with the boom out to +x (wind from the left);
  // traffic mirrors the boat so the sail always sits on the side away from the wind
  sailboat: { L: 7.2, beam: 2.5, speed: 4.2, turn: 0.5, wake: true, lakeOnly: true, sail: true,
    model: (b) => { const info = modelSailboat(b, { bottom: '#3a2a22', side: '#e9dfc9', stripe: '#7a2f2a' }); bakedRig(b, info, -0.75); b.withPlacement(-0.45, info.seatY, -2.4, 0, () => modelSeatedDriver(b)); } },
  // the 104 m lake freighter (the player's barge model at 8x); rare, lakes only
  barge: { L: 104, beam: 34, speed: 9, turn: 0.07, model: modelBarge, scale: 8, wake: { life: 26, spread: 0.32, scale: 6, churn: 1 }, lakeOnly: true },
  dinghy1: { canalOnly: true, L: 4.2, beam: 1.6, speed: 7, narrowSpeed: 4.5, turn: 1.2, wake: true, spray: true,
    model: (b) => { modelDinghy(b, DINGHY_PALETTES[1]); b.withPlacement(0.22, 0.38, -1.62, 0, () => modelSeatedDriver(b)); b.withPlacement(0, 0.43, -2.1, 0, () => modelOutboard(b)); } },
  dinghy2: { canalOnly: true, L: 4.2, beam: 1.6, speed: 6.5, narrowSpeed: 4.5, turn: 1.2, wake: true, spray: true,
    model: (b) => { modelDinghy(b, DINGHY_PALETTES[2]); b.withPlacement(0.22, 0.38, -1.62, 0, () => modelSeatedDriver(b)); b.withPlacement(0, 0.43, -2.1, 0, () => modelOutboard(b)); } },
  dinghy3: { canalOnly: true, L: 4.2, beam: 1.6, speed: 7.5, narrowSpeed: 4.5, turn: 1.2, wake: true, spray: true,
    model: (b) => { modelDinghy(b, DINGHY_PALETTES[3]); b.withPlacement(0.22, 0.38, -1.62, 0, () => modelSeatedDriver(b)); b.withPlacement(0, 0.43, -2.1, 0, () => modelOutboard(b)); } },
};

// spawn weights: [wide canals / open water, narrow canals]
export const TRAFFIC_WEIGHTS = {
  gondola: [0.12, 0.38], taxi: [0.16, 0.08], topo: [0.1, 0.14], speedboat: [0.16, 0.04],
  police: [0.05, 0.03], ambulance: [0.03, 0.02], vaporetto: [0.13, 0],
  dinghy1: [0.08, 0.1], dinghy2: [0.08, 0.1], dinghy3: [0.09, 0.11],
};
