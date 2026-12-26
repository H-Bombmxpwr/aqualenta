// The walled shipyard (after the Arsenale): a great rectangle of brick walls
// and long gabled sheds (tese) round an inner basin, entered from the lagoon
// through a water gate between two crenellated towers. Inside: hulls on the
// slipways in their ribs, a dry dock, a tall crane, and a big ship fitting out
// at the quay. Down the middle of the basin, lengthwise, lies the giant: an
// old three-decker long left to rot, a breach in its side into the flooded hold.
import { frame, boxSdf, polySdf, buildPlanned, rngFor, quaySlab, col, shade, smooth, WOOD, WOOD_DARK, IRON, GLOW, STONE, BRICK } from './kit.js';
import { toWorld, toGrid } from '../layout.js';

const TESA = col('#a8553c'), TESA_ROOF = col('#8f4631'), HULL = col('#6b4a30'), RIB = col('#7a5a3a');
const T = 46; // the walls' depth (m of land)
const GATE = 24; // half width of the water gate

function shape(r, u, v) {
  const outer = boxSdf(u, v, r.A, r.B), inner = boxSdf(u, v, r.A - T, r.B - T);
  let d = Math.max(outer, -inner);
  d = Math.max(d, -boxSdf(u + r.A - T / 2, v, T / 2 + 6, GATE)); // the water gate, on the -u side
  d = Math.max(d, -boxSdf(u - (r.A - T + 22), v - r.dock, 24, 11)); // the dry dock, cut into the +u wall
  return d;
}
// the ships fitting out: [u, v, half length, half beam, masts], along the +v
// quay and one in the dry dock; each solid to boats
const HULLS = ['#923428', '#2e4776', '#376e46', '#b48a3a', '#2a2622', '#2b7672', '#84486e'].map(col); // oxblood, navy, bottle green, ochre, tar black, teal, plum
const BANDS = ['#c9a54a', '#e8e0cc', '#b8552e'].map(col); // gilt, cream, red ochre
function ships(r) {
  if (r._ships) return r._ships;
  const out = [], q = r.B - T - 12, span = (r.A - T) * 2 - 120;
  for (let k = 0; k < 3; k++) out.push([-(r.A - T) + 80 + (k + 0.5) * (span / 3), q, 34 + r.h(20 + k) * 6, 6.5, 3]);
  out.push([r.A - T + 18, r.dock, 19, 5, 2]);
  return (r._ships = out);
}
function ship(r, u, v) {
  let d = 1e3;
  for (const [su, sv, hl, hb] of ships(r)) d = Math.min(d, boxSdf(u - su, v - sv, hl, hb));
  return d;
}
function sdf(r, gx, gz) {
  const [u, v] = r.f.local(gx, gz);
  // (the giant's own outline only near it: it goes through the warp, and out here a box is near enough)
  const near = boxSdf(u, v - GV, GL + 12, GB + 12);
  return Math.min(shape(r, u, v), ship(r, u, v), near > 40 ? near : giant(r, gx, gz));
}

export default {
  kind: 'arsenale', type: 'lagoon', label: 'Walled shipyard', group: 'Shores',
  names: ['Cantiere Vecchio', 'Cantiere Novissimo', 'Darsena Grande', 'Squero di San Pietro', 'Cantiere delle Funi', 'Darsena del Leone'],
  size: (h) => { const A = 270 + h(3) * 60, B = 190 + h(4) * 40; return { ext: Math.hypot(A, B) + 320 }; },
  make(r) {
    r.A = 270 + r.h(3) * 60; r.B = 190 + r.h(4) * 40;
    r.f = frame(r.cx, r.cz, r.yaw);
    r.dock = (r.h(5) - 0.5) * (r.B - T) * 0.8;
  },
  sdf,
  blocksEdge(r, gx, gz) {
    const [u, v] = r.f.local(gx, gz);
    return boxSdf(u, v, r.A + 15, r.B + 15) < 0; // the basin is its own world
  },
  mapKind: () => 2,
  build(out, r, ci, cj, quality, building) {
    buildPlanned(out, r, () => plan(r), ci, cj, quality, building);
  },
  spots(r) {
    return [
      { g: r.f.grid(-r.A - 110, 0), look: r.f.grid(0, 0) }, // outside the water gate
      { g: r.f.grid(-r.A + T + 60, 0), look: r.f.grid(0, 0) }, // just inside
    ];
  },
  /** the lion (bronze, or a world's silver one): its boat moored in the giant's flooded hold, in sight of the
   *  breach as you nose in, clear of the barrels along the far wall */
  lionAfloat: true, // (its lion still rides a boat, only not off the shore)
  lionSpot(r) {
    const F = giantFrame(r), x = -F.side * 6, z = HOLD.z;
    return { g: toGrid(F.cx + x * F.c + z * F.s, F.cz - x * F.s + z * F.c), yaw: F.yaw };
  },
};

function plan(r) {
  const S = [], f = r.f; // things, by cell
  const [ux, uz] = f.dir(1, 0), [vx, vz] = f.dir(0, 1);
  const yawU = Math.atan2(ux, uz), yawV = Math.atan2(vx, vz);
  // the land of the walls, in pieces (each on the cell of its centre), quay-walled
  const piece = (u0, u1, v0, v1) => {
    const L = u1 - u0, W = v1 - v0;
    const n = Math.max(1, Math.ceil(L / 60)), m = Math.max(1, Math.ceil(W / 60));
    for (let a = 0; a < n; a++) for (let b = 0; b < m; b++) {
      const cu = u0 + (a + 0.5) * (L / n), cv = v0 + (b + 0.5) * (W / m);
      const [x, z] = f.grid(cu, cv);
      S.push({ x, z, build(out) { quaySlab(out.plain, x, z, ux, uz, L / n / 2 + 0.05, W / m / 2 + 0.05, 1.0); } });
    }
  };
  const { A, B } = r;
  piece(-A, A, B - T, B); // +v wall
  piece(-A, A, -B, -B + T); // -v wall
  piece(-A, -A + T, -B + T, -GATE); piece(-A, -A + T, GATE, B - T); // -u wall, with the gate
  piece(A - T, A, -B + T, r.dock - 11); piece(A - T + 46, A, r.dock - 11, r.dock + 11); piece(A - T, A, r.dock + 11, B - T); // +u wall round the dry dock
  // the tese: long gabled brick sheds along the walls, open arches to the basin
  const tesa = (cu, cv, len, dirU) => {
    const [x, z] = f.grid(cu, cv);
    S.push({ x, z, build(out) {
      const b = out.plain, yaw = dirU ? yawU : yawV;
      b.withPlacement(x, 1.0, z, yaw, () => {
        const hw = 12, hl = len / 2;
        b.box(-hw, 0, -hl, hw, 9, hl, TESA);
        for (const sg of [-1, 1]) b.quad([sg * (hw + 0.6), 9, -hl - 0.6], [sg * (hw + 0.6), 9, hl + 0.6], [0, 15, hl + 0.6], [0, 15, -hl - 0.6], TESA_ROOF, [sg, 1, 0]);
        for (const sg of [-1, 1]) b.tri([-(hw + 0.6), 9, sg * (hl + 0.6)], [hw + 0.6, 9, sg * (hl + 0.6)], [0, 15, sg * (hl + 0.6)], shade(TESA, 0.92), [0, 0, sg]);
        // the arches along the basin side
        for (let a = -hl + 4; a < hl - 4; a += 8) for (const sx of [-1, 1]) b.box(sx * hw - 0.03, 0, a - 2.4, sx * hw + 0.03, 6.4, a + 2.4, col('#3a2a22'));
      });
      out.obstacles.push({ g: [x, z], r: 1 });
    } });
  };
  for (let u = -A + T + 30, k = 0; u < A - T - 30; u += 64, k++) {
    tesa(u + 28, B - T / 2, 56, true);
    tesa(u + 28, -B + T / 2, 56, true);
  }
  for (let v = -B + T + 26, k = 0; v < B - T - 26; v += 60, k++) {
    if (Math.abs(v + 28 - r.dock) < 40) continue;
    tesa(A - T / 2, v + 28, 52, false);
  }
  // the gate towers, on the -u wall either side of the water gate
  {
    const [x, z] = f.grid(-A + T / 2, 0);
    S.push({ x, z, build(out) {
      // two crenellated brick towers flanking the water, a walkway high across between them
      const b = out.plain, H = 27;
      for (const sg of [-1, 1]) {
        const [tx, tz] = f.grid(-A + T / 2, sg * (GATE + 5.5));
        b.withPlacement(tx, 0, tz, yawU, () => {
          b.box(-5, 0.8, -5, 5, H, 5, BRICK);
          b.box(-5.4, H - 0.6, -5.4, 5.4, H, 5.4, STONE);
          for (let k = -4; k <= 4; k += 2.6) for (const [mx, mz] of [[k, -5], [k, 5], [-5, k], [5, k]]) b.box(mx - 0.6, H, mz - 0.6, mx + 0.6, H + 1.6, mz + 0.6, BRICK);
          for (let y = 7; y < H - 4; y += 5) b.box(-5.03, y, -0.3, 5.03, y + 1.8, 0.3, col('#2a2420'), { noTop: true });
        });
        out.obstacles.push({ g: [tx, tz], r: 6, a: 'stone' });
      }
      const [w0x, w0z] = f.grid(-A + T / 2, 0);
      b.withPlacement(w0x, 0, w0z, yawV, () => {
        b.box(-2.2, 17, -GATE - 1, 2.2, 20.5, GATE + 1, BRICK, { bottom: true });
        b.box(-2.4, 20.5, -GATE - 1, 2.4, 21, GATE + 1, STONE);
        b.box(-1.2, 21.6, -1.2, 1.2, 23.6, 1.2, col('#d4a640')); // the gilded lion of St Mark
      });
      for (const sg of [-1, 1]) {
        const [lx, lz] = f.grid(-A - 2, sg * (GATE + 8));
        out.plain.box(lx - 1.2, 1, lz - 1.2, lx + 1.2, 2.6, lz + 1.2, STONE);
        out.plain.box(lx - 0.9, 2.6, lz - 0.5, lx + 0.9, 4, lz + 0.5, col('#d8cdb4')); // the stone lions, roughly
        out.glow.box(lx - 0.15, 4.2, lz - 0.15, lx + 0.15, 4.4, lz + 0.15, GLOW);
      }
    } });
  }
  // hulls on the slipways along the -v quay, bows to the water: keel, stem
  // and ribs, some half planked, in cradles of timber shores
  const nSlip = 6, slipSpan = (A - T) * 2 - 90;
  for (let k = 0; k < nSlip; k++) {
    const u = -A + T + 60 + (k + 0.5) * (slipSpan / nSlip);
    const rr = rngFor(r, 20 + k), Lh = 40 + rr() * 14, Bh = 5 + rr() * 1.5, done = rr();
    const [x, z] = f.grid(u, -B + T + Lh / 2 - 6);
    S.push({ x, z, build(out) {
      const b = out.plain;
      b.withPlacement(x, 0, z, yawV, () => {
        b.box(-3, -0.6, -Lh / 2 - 2, 3, 0.7, Lh / 2 + 4, shade(STONE, 0.85)); // the slip
        b.box(-0.35, 0.7, -Lh / 2, 0.35, 1.6, Lh / 2, WOOD_DARK); // keel
        for (let a = -Lh / 2 + 2; a < Lh / 2 - 1; a += 1.6) {
          const t = a / (Lh / 2), w = Bh * Math.sqrt(Math.max(0.06, 1 - t * t)), hh = 6.5 + Math.abs(t) * 1.6;
          for (const sg of [-1, 1]) {
            b.rod([0, 1.4, a], [sg * w, 3.2, a], 0.14, RIB);
            b.rod([sg * w, 3.2, a], [sg * w * 1.05, hh, a], 0.13, RIB);
          }
          // planking from the stern forward as far as it's got
          if (t < done * 2 - 1) for (const sg of [-1, 1]) {
            b.quad([sg * w * 0.45, 1.6, a], [sg * w * 0.45, 1.6, a + 1.6], [sg * w, 3.3, a + 1.6], [sg * w, 3.3, a], HULL, [sg, -0.4, 0]);
            b.quad([sg * w, 3.3, a], [sg * w, 3.3, a + 1.6], [sg * w * 1.05, hh, a + 1.6], [sg * w * 1.05, hh, a], shade(HULL, 0.9), [sg, 0, 0]);
          }
          if (Math.round(a) % 6 === 0) for (const sg of [-1, 1]) b.rod([sg * (w + 3), 0.7, a], [sg * w, 3.6, a], 0.16, WOOD); // shores
        }
        b.rod([0, 1.4, Lh / 2 - 1], [0, 9.5, Lh / 2 + 3], 0.3, WOOD_DARK); // stem
        b.rod([0, 1.4, -Lh / 2 + 1], [0, 9, -Lh / 2 - 0.5], 0.3, WOOD_DARK); // sternpost
        // scaffolding along one side
        for (let a = -Lh / 2 + 4; a < Lh / 2 - 4; a += 6) b.cyl(Bh + 2.4, a, 0.7, 9, 0.1, 0.1, 4, WOOD);
        b.box(Bh + 1.6, 5.2, -Lh / 2 + 4, Bh + 3, 5.4, Lh / 2 - 4, WOOD);
      });
      out.obstacles.push({ g: [x, z], r: Bh + 1 });
      for (const sg of [-1, 1]) { const [ox, oz] = f.grid(u, -B + T + Lh / 2 - 6 + sg * Lh * 0.3); out.obstacles.push({ g: [ox, oz], r: Bh + 1 }); }
    } });
  }
  // the crane by the dry dock: a brick tower, a timber jib
  {
    const [x, z] = f.grid(A - T - 6, r.dock + 20);
    S.push({ x, z, build(out) {
      const b = out.plain;
      b.cyl(x, z, 1, 22, 3.2, 2.8, 8, shade(BRICK, 1.05));
      b.cyl(x, z, 22, 23, 3.4, 3.4, 8, STONE);
      const [jx, jz] = f.grid(A - T - 30, r.dock);
      b.rod([x, 23, z], [jx, 26, jz], 0.45, WOOD);
      b.rod([jx, 26, jz], [jx, 9, jz], 0.05, IRON);
      b.box(jx - 0.6, 8, jz - 0.6, jx + 0.6, 9, jz + 0.6, IRON);
      out.glow.box(x - 0.3, 23.1, z - 0.3, x + 0.3, 23.5, z + 0.3, col('#ff5a3a'));
      out.obstacles.push({ g: [x, z], r: 3.4, a: 'stone' });
    } });
  }
  // the ships fitting out: big three-masters at the quay, a smaller one in
  // the dry dock. A tapered black hull with a gilt band and gun ports, a high
  // stern castle, masts with their yards crossed and sails furled, shrouds.
  ships(r).forEach(([su, sv, hl, hb, masts], k) => {
    const [x, z] = f.grid(su, sv);
    S.push({ x, z, build(out) {
      const b = out.plain;
      // each its own paint: a hull colour of the old yards, and gilt, cream or red-ochre bands (no two alike in a yard)
      const pk = Math.floor(r.h(40) * HULLS.length);
      const hi = (pk + k * 3) % HULLS.length;
      const body = HULLS[hi], band = BANDS[Math.floor(r.h(41 + k) * BANDS.length) % BANDS.length], deck = col('#9a7a52');
      b.afloat(() => b.withPlacement(x, 0, z, yawU, () => { // (afloat in the basin)
        const n = 14, top = 6.5;
        for (let i = 0; i < n; i++) {
          const t0 = -1 + (2 * i) / n, t1 = -1 + (2 * (i + 1)) / n;
          // the beam along the hull: full amidships, a fine bow (+), a broad stern (-)
          const wid = (t) => hb * (t > 0 ? Math.sqrt(Math.max(0, 1 - t ** 2.2)) : Math.sqrt(Math.max(0.35, 1 - Math.abs(t) ** 4)));
          const z0 = t0 * hl, z1 = t1 * hl, w0 = wid(t0), w1 = wid(t1);
          for (const sg of [-1, 1]) {
            b.quad([sg * w0 * 0.55, -2, z0], [sg * w1 * 0.55, -2, z1], [sg * w1, 2.2, z1], [sg * w0, 2.2, z0], body, [sg, -0.3, 0]);
            b.quad([sg * w0, 2.2, z0], [sg * w1, 2.2, z1], [sg * w1, top, z1], [sg * w0, top, z0], body, [sg, 0, 0]);
            // a gilt band, and the row of gun ports under it
            const yb = top * 0.54, yp = top * 0.71;
            b.quad([sg * (w0 + 0.03), yb, z0], [sg * (w1 + 0.03), yb, z1], [sg * (w1 + 0.03), yb + 0.5, z1], [sg * (w0 + 0.03), yb + 0.5, z0], band, [sg, 0, 0]);
            if (i > 1 && i < n - 2) for (let g = 0; g < 2; g++) { const gz = z0 + (g + 0.5) * (z1 - z0) / 2; b.box(sg * (w0 + 0.02) - 0.02, yp - 0.45, gz - 0.27, sg * (w0 + 0.02) + 0.02, yp + 0.35, gz + 0.27, col('#141110'), { noTop: true }); }
          }
          b.quad([-w0, top, z0], [w0, top, z0], [w1, top, z1], [-w1, top, z1], deck, [0, 1, 0]);
        }
        // the transom: the flat stern closing the hull (it was open, a hole into an empty hull), a gilt band
        // and a row of stern windows across it
        {
          const ws = hb * Math.sqrt(0.35), z = -hl - 0.02, N = [0, 0, -1];
          b.quad([ws * 0.55, -2, z], [-ws * 0.55, -2, z], [-ws, 2.2, z], [ws, 2.2, z], body, N);
          b.quad([ws, 2.2, z], [-ws, 2.2, z], [-ws, top, z], [ws, top, z], body, N);
          {
            const yb = top * 0.8;
            b.quad([ws + 0.05, yb - 0.9, z - 0.03], [-ws - 0.05, yb - 0.9, z - 0.03], [-ws - 0.05, yb - 0.4, z - 0.03], [ws + 0.05, yb - 0.4, z - 0.03], band, N);
            const nw = 4;
            for (let w = 0; w < nw; w++) {
              const wx = -ws * 0.8 + (w + 0.5) * (ws * 1.6) / nw;
              b.box(wx - 0.35, yb - 0.25, z - 0.06, wx + 0.35, yb + 0.35, z - 0.02, col('#e8c46a'), { noTop: true });
            }
          }
        }
        // the stern castle and its lantern
        b.box(-hb * 0.62, top, -hl, hb * 0.62, top + 4.2, -hl + hl * 0.22, body, { top: deck });
        b.box(-hb * 0.65, top + 2.6, -hl - 0.05, hb * 0.65, top + 3.1, -hl + hl * 0.22, band, { noTop: true });
        b.rod([0, top + 4.2, -hl + 1], [0, top + 7, -hl - 0.5], 0.12, IRON);
        // the bowsprit
        b.rod([0, top, hl - 1], [0, top + 6, hl + 14], 0.32, WOOD_DARK);
        // masts, yards, furled sails, shrouds
        const mz = masts === 3 ? [-0.42, 0.05, 0.5] : [-0.25, 0.35];
        mz.forEach((m, j) => {
          const H = (masts === 3 ? [36, 44, 34] : [26, 30])[j] * (hl / 36), zz = m * hl;
          b.cyl(0, zz, top, H, 0.55, 0.28, 6, WOOD_DARK);
          b.box(-1.4, H * 0.62, zz - 1.4, 1.4, H * 0.62 + 0.4, zz + 1.4, WOOD_DARK); // the top
          for (const [hgt, yw] of [[0.45, 0.6], [0.7, 0.45], [0.9, 0.3]]) {
            const yy = top + (H - top) * hgt, half = hb * 2.2 * yw * 1.5;
            b.rod([-half, yy, zz], [half, yy, zz], 0.16, WOOD_DARK);
            b.cyl(0, zz, yy - 0.55, yy - 0.05, 0.4, 0.4, 4, col('#e2d6bc'), { noTop: true });
            b.obox(0, zz, 1, 0, half * 0.92, 0.4, yy - 0.6, yy - 0.05, col('#e2d6bc')); // furled sail
          }
          for (const sg of [-1, 1]) for (let q = -1; q <= 1; q++) b.rod([sg * hb, top, zz + q * 1.6], [0, H * 0.62, zz], 0.04, col('#2a2520'));
        });
        // gangway to the quay
        b.obox(hb + 3, 0, 1, 0, 3.2, 0.9, top - 0.3, top - 0.1, WOOD);
      }));
      const [lx, lz] = f.grid(su, sv);
      out.glow.box(lx - 0.25, 10.8, lz - 0.25, lx + 0.25, 11.2, lz + 0.25, GLOW);
    } });
  });
  // the giant, mid-basin
  {
    const [x, z] = f.grid(0, GV);
    S.push({ x, z, build: (out, quality) => buildGiant(out, r, quality) });
  }
  return S;
}

// ---- the giant: an old three-decker, long left to rot mid-basin ----
// Built rigid in world space: through the grid's warp (which everything else follows, so canals curve) a
// 170 m hull bent into an S. Solid to boats by its waterline outline, all but a breach in one side into its
// flooded hold, which a small boat can nose into. Its own frame: x across, y up from the water, z along it,
// the bow (+z) toward the water gate.
const GL = 85, GB = 22.5; // half length, half beam
const GV = 15; // across the basin: half way between the slipways' heads and the quay ships
const GN = 56; // hull stations, bow (t = 1) to stern (t = -1), about 3 m apart
const GLV = [-7, -4, -1, 0.8, 2, 7, 12, 17, 22]; // the hull's rings by height (each closed by the bulwark's top)
const GPV = [0.18, 0.62, 0.86, 0.93, 0.96, 1, 0.97, 0.92, 0.87]; // the beam's share at each: a round bilge, the sides leaning in above
const ROWS = [9.5, 14.5, 19.5]; // the three gun decks' ports
const BREACH = [30, 35], BREACH_TOP = 12; // the breach: between these stations (t = -0.07 to -0.25), from just under the water up to here
const HOLD = { z: -14, hl: 22, hw: 17.5 }; // the flooded hold behind it, its ceiling at BREACH_TOP
const MASTS = [[0.55, 100], [0.08, 110], [-0.45, 80]]; // fore, main, mizzen: where, and how high the truck stands
const G_TAR = col('#30291f'), G_TAR2 = col('#43382b'), G_OCHRE = col('#a2844c'), G_OCHRE2 = col('#86703f');
const G_VERD = col('#5d8a74'), G_VERD2 = col('#7b6a47'), G_SLIME = col('#3c4630'), G_RUST = col('#5a3d26');
const G_DECK = col('#8a8070'), G_DECK2 = col('#635a4c'), G_GILT = col('#b08f48'), G_GILT2 = col('#8a6f37');
const G_CANVAS = col('#cfc5a6'), G_CANVAS2 = col('#aa9f80'), G_ROPE = col('#2a2520'), G_MAST = col('#55402c');
const G_PORT = col('#0e0c0b'), G_LID = col('#7a3a2a'), G_GUN = col('#26282a'), G_GLASS = col('#1d242b'), G_BROKEN = col('#070707');
const G_HOLD = col('#86694f'), G_FRAME = col('#5e4934'), G_RAW = col('#7a6040'), G_SLIT = col('#fff6dc'), G_BOAT = col('#5f7465');

const tAt = (k) => 1 - (2 * k) / GN;
/** the half beam at station t, at the widest: a fine bow, full amidships, a broad stern out to the transom */
function gW(t) {
  if (t > 0.15) return GB * Math.max(0, 1 - ((t - 0.15) / 0.85) ** 2.3) ** 0.6;
  if (t < -0.55) return GB * (1 - 0.28 * ((-0.55 - t) / 0.45) ** 1.6);
  return GB;
}
/** the share of that beam at height y */
function gP(y) {
  if (y <= GLV[0]) return GPV[0];
  for (let k = 1; k < GLV.length; k++) if (y <= GLV[k]) return GPV[k - 1] + ((GPV[k] - GPV[k - 1]) * (y - GLV[k - 1])) / (GLV[k] - GLV[k - 1]);
  return GPV[GPV.length - 1] - (y - GLV[GLV.length - 1]) * 0.008;
}
const gSheer = (t) => 22.6 + 3.2 * t * t; // the main deck's sweep, up toward bow and stern
const gStep = (t) => (t < -0.72 ? 5.2 : t < -0.3 ? 2.6 : t > 0.62 ? 2.8 : 0); // raised: the poop, the quarterdeck, the forecastle
const gDeck = (t) => gSheer(t) + gStep(t);
/** z at station t, height y: the stem rakes forward, the stern a little aft */
const gZ = (t, y) => t * GL + (y + 7) * (0.12 * smooth((t - 0.6) / 0.4) - 0.05 * smooth((-t - 0.85) / 0.15));
/** a point on the hull's skin, `out` m proud of it (sg: the side) */
const gPt = (t, y, sg, out = 0) => [sg * (gW(t) * gP(y) + out), y, gZ(t, y)];
/** the skin's tangent along the hull and its outward normal there, in plan ([x, z] each) */
function gTN(t, y, sg) {
  const e = 0.004, a = gPt(t - e, y, sg), c = gPt(t + e, y, sg), dx = c[0] - a[0], dz = c[2] - a[2], l = Math.hypot(dx, dz);
  return [[dx / l, dz / l], [(sg * dz) / l, (-sg * dx) / l]];
}
const ZB0 = gZ(tAt(BREACH[1]), 0), ZB1 = gZ(tAt(BREACH[0]), 0); // the breach's ends along the hull
// the bowsprit and the jib-boom beyond it
const BOW = (() => { const z = gZ(1, 25); return { B0: [0, 25, z - 8], B1: [0, 39, z + 32], J0: [0, 37, z + 26], J1: [0, 46.5, z + 60] }; })();
// the waterline outline, starboard bow to stern and back up to port
const OUTLINE = (() => {
  const P = [], w = (t) => gW(t) * gP(0.5);
  for (let k = 0; k <= GN; k++) P.push([w(tAt(k)), gZ(tAt(k), 0.5)]);
  for (let k = GN; k >= 1; k--) P.push([-w(tAt(k)), gZ(tAt(k), 0.5)]);
  return P;
})();
/** the giant's frame in world space, and which side its breach is on */
function giantFrame(r) {
  if (r._giant) return r._giant;
  const g = (u) => toWorld(...r.f.grid(u, GV)), [cx, cz] = g(0), a = g(-30), c = g(30);
  const yaw = Math.atan2(a[0] - c[0], a[1] - c[1]); // (the bow toward the water gate, on the -u side)
  return (r._giant = { cx, cz, yaw, c: Math.cos(yaw), s: Math.sin(yaw), side: r.h(61) < 0.5 ? -1 : 1 });
}
/** what boats meet: the hull and its rudder, less the breach and the hold behind it */
function giant(r, gx, gz) {
  const F = giantFrame(r), [wx, wz] = toWorld(gx, gz), dx = wx - F.cx, dz = wz - F.cz;
  const x = dx * F.c - dz * F.s, z = dx * F.s + dz * F.c;
  const box = boxSdf(x, z, GB + 1, GL + 10);
  if (box > 6) return box;
  const hull = Math.min(polySdf(OUTLINE, x, z), boxSdf(x, z - gZ(-1, 0) + 1.9, 0.8, 1.9));
  const room = Math.min(boxSdf(x, z - HOLD.z, HOLD.hw, HOLD.hl), boxSdf(x - F.side * (HOLD.hw + 5), z - (ZB0 + ZB1) / 2, 6, (ZB1 - ZB0) / 2 - 0.6));
  return Math.max(hull, -room);
}
/** the lantern still hanging in the hold */
const holdLamp = (side) => [-side * (HOLD.hw - 4), BREACH_TOP - 4.5, HOLD.z + 8];

function buildGiant(out, r, quality) {
  const F = giantFrame(r), rr = rngFor(r, 77), b = out.plain;
  const tone = (c, k = 0.12) => shade(c, 1 - k + rr() * 2 * k); // weathered: no two planks alike
  // a line from a to c, sagging by `sag` in the middle, in n pieces
  const rope = (a, c, sag = 0, n = 1, w = 0.12) => {
    let p = a;
    for (let i = 1; i <= n; i++) {
      const f = i / n, q = [a[0] + (c[0] - a[0]) * f, a[1] + (c[1] - a[1]) * f - sag * 4 * f * (1 - f), a[2] + (c[2] - a[2]) * f];
      b.rod(p, q, w, G_ROPE);
      p = q;
    }
  };
  const G = { b, rr, tone, rope, side: F.side, quality };
  let flot = [];
  b.warped = out.glow.warped = false; // (world space: see above)
  try {
    b.afloat(() => b.withPlacement(F.cx, 0, F.cz, F.yaw, () => {
      giantHull(G);
      giantStern(G);
      giantBow(G);
      giantDeck(G);
      giantRig(G);
      flot = giantHold(G);
    }));
    out.glow.withPlacement(F.cx, 0, F.cz, F.yaw, () => {
      const top = gDeck(-1) + 1.5, z = gZ(-1, top) + 0.9;
      out.glow.cyl(0, z, top + 5.2, top + 7.8, 0.95, 1.1, 6, GLOW); // the stern lantern, still burning
      const [x, y, hz] = holdLamp(F.side);
      out.glow.box(x - 0.35, y, hz - 0.35, x + 0.35, y + 0.8, hz + 0.35, GLOW);
    });
  } finally {
    b.warped = out.glow.warped = true;
  }
  // the barrels adrift in the hold: to bump, not drive through
  for (const [x, z] of flot) out.obstacles.push({ g: toGrid(F.cx + x * F.c + z * F.s, F.cz - x * F.s + z * F.c), r: 0.9 });
}

function giantHull({ b, rr, tone, side }) {
  for (let i = 0; i < GN; i++) {
    const t0 = tAt(i), t1 = tAt(i + 1), up = gStep((t0 + t1) / 2), gap = i >= BREACH[0] && i < BREACH[1];
    const L0 = [...GLV, gSheer(t0) + up + 1.5], L1 = [...GLV, gSheer(t1) + up + 1.5], top = GLV.length;
    for (const sg of [-1, 1]) {
      const hole = gap && sg === side;
      for (let k = 0; k < top; k++) {
        if (hole && L0[k] >= -1 && L0[k + 1] <= BREACH_TOP) continue;
        // copper gone green below the waterline, a band of slime at it, tar above
        const c = k < 3 ? tone(rr() < 0.3 ? G_VERD2 : G_VERD, 0.15) : k === 3 ? tone(G_SLIME) : tone(rr() < 0.25 ? G_TAR2 : G_TAR, 0.1);
        b.quad(gPt(t0, L0[k], sg), gPt(t1, L1[k], sg), gPt(t1, L1[k + 1], sg), gPt(t0, L0[k + 1], sg), c, [sg, k < 2 ? -0.6 : 0, 0]);
      }
      // the faded ochre strakes along the gun decks
      ROWS.forEach((y, ri) => {
        if (hole && ri === 0) return;
        b.quad(gPt(t0, y - 1.6, sg, 0.06), gPt(t1, y - 1.6, sg, 0.06), gPt(t1, y + 1.4, sg, 0.06), gPt(t0, y + 1.4, sg, 0.06), tone(rr() < 0.3 ? G_OCHRE2 : G_OCHRE, 0.1), [sg, 0, 0]);
      });
      // the cap rail (broken off here and there)
      if (rr() > 0.08) b.rod(gPt(t0, L0[top], sg, -0.2), gPt(t1, L1[top], sg, -0.2), 0.32, WOOD_DARK);
    }
    // the deck, in strips of grey weathered planking
    const d0 = gSheer(t0) + up, d1 = gSheer(t1) + up, w0 = gW(t0) * gP(d0), w1 = gW(t1) * gP(d1), z0 = gZ(t0, d0), z1 = gZ(t1, d1);
    for (let s = 0; s < 4; s++) {
      const a = -1 + s / 2, e = a + 0.5;
      b.quad([w0 * a, d0, z0], [w0 * e, d0, z0], [w1 * e, d1, z1], [w1 * a, d1, z1], tone(rr() < 0.15 ? G_DECK2 : G_DECK, 0.08), [0, 1, 0]);
    }
    // where the deck steps up (the forecastle's break, the quarterdeck's, the poop's): a bulkhead across, with doors
    const up2 = i < GN - 1 ? gStep((t1 + tAt(i + 2)) / 2) : up;
    if (up2 !== up) {
      const lo = gSheer(t1) + Math.min(up, up2), hi = gSheer(t1) + Math.max(up, up2), face = up2 > up ? 1 : -1, zb = gZ(t1, lo);
      const wl = gW(t1) * gP(lo), wh = gW(t1) * gP(hi);
      b.quad([-wl, lo, zb], [wl, lo, zb], [wh, hi, gZ(t1, hi)], [-wh, hi, gZ(t1, hi)], tone(G_TAR2), [0, 0, face]);
      for (const x of [-wl * 0.45, wl * 0.45]) b.box(x - 1, lo, zb + Math.min(0, face * 0.15), x + 1, lo + Math.min(2.4, hi - lo - 0.2), zb + Math.max(0, face * 0.15), G_PORT);
    }
  }
  // the gun ports, every other station along the three decks, each in its own state of ruin
  for (let k = 3; k < GN - 2; k += 2) {
    const t = tAt(k);
    if (t > 0.72 || t < -0.74) continue;
    for (const sg of [-1, 1]) ROWS.forEach((y, ri) => {
      if (ri === 0 && sg === side && k >= BREACH[0] - 1 && k <= BREACH[1] + 1) return;
      const P = gPt(t, y, sg), [T, N] = gTN(t, y, sg), NN = [N[0], 0, N[1]], yT = y + 1, yB = y - 1;
      const Q = (tn, nn, yy) => [P[0] + T[0] * tn + N[0] * nn, yy, P[2] + T[1] * tn + N[1] * nn];
      b.obox(P[0] - N[0] * 0.12, P[2] - N[1] * 0.12, T[0], T[1], 1.1, 0.25, yB, yT, G_PORT);
      const v = rr();
      if (v < 0.55) { // open: the gun run out, the lid hauled up
        b.rod(Q(0, -0.3, y - 0.15), Q(0, 1.6, y - 0.05), 0.34, G_GUN);
        b.rod(Q(0, 1.3, y - 0.05), Q(0, 1.75, y - 0.05), 0.46, G_GUN);
        b.quad(Q(-1.15, 0.12, yT), Q(1.15, 0.12, yT), Q(1.15, 1.25, yT + 1.7), Q(-1.15, 1.25, yT + 1.7), G_LID, NN);
      } else if (v < 0.8) b.obox(P[0] + N[0] * 0.05, P[2] + N[1] * 0.05, T[0], T[1], 1.2, 0.12, yB - 0.1, yT + 0.1, G_TAR); // shut
      else if (v < 0.93) b.quad(Q(-1.15, 0.12, yB), Q(1.0, 0.12, yB), Q(1.45, 0.7, yB - 2.2), Q(-0.75, 0.7, yB - 2.35), G_LID, NN); // hanging off one hinge
      // (and the rest: the lid long gone)
      if (rr() < 0.6) { // a streak of rust run down from it
        const o = (rr() - 0.5) * 1.2, w = 0.25 + rr() * 0.3, len = 1.2 + rr() * 2.5, at = (q) => t + (o + q) / GL;
        b.quad(gPt(at(-w), yB, sg, 0.09), gPt(at(w), yB, sg, 0.09), gPt(at(w * 0.6), yB - len, sg, 0.09), gPt(at(-w * 0.6), yB - len, sg, 0.09), G_RUST, NN);
      }
    });
  }
  // the quarter galleries: two tiers of windows bulging from each quarter, a gilt roof over
  for (const sg of [-1, 1]) {
    const t = -0.855, P = gPt(t, 21, sg), [T, N] = gTN(t, 21, sg), hl = 7.2, NN = [N[0], 0, N[1]];
    const Q = (tn, nn, y) => [P[0] + T[0] * tn + N[0] * nn, y, P[2] + T[1] * tn + N[1] * nn];
    const ob = (tn, nn, hlen, hw, y0, y1, c) => { const q = Q(tn, nn, 0); b.obox(q[0], q[2], T[0], T[1], hlen, hw, y0, y1, c); };
    b.quad(Q(-6, -0.2, 12.5), Q(6, -0.2, 12.5), Q(hl, 2.1, 16), Q(-hl, 2.1, 16), tone(G_GILT2), NN); // the carved bracket under it
    ob(0, 0.6, hl, 1.5, 16, 27, tone(G_TAR2));
    for (const y of [16, 20.6, 26.4]) ob(0, 2.12, hl + 0.1, 0.1, y, y + 0.7, tone(G_GILT, 0.15));
    for (const y0 of [17, 21.6]) for (let w = 0; w < 5; w++) {
      const tn = -5.6 + w * 2.8;
      ob(tn, 2.13, 0.95, 0.06, y0 + 0.4, y0 + 3.6, rr() < 0.3 ? G_BROKEN : G_GLASS);
      if (w < 4) ob(tn + 1.4, 2.16, 0.2, 0.1, y0, y0 + 4, G_GILT);
    }
    b.quad(Q(-hl, 2.1, 27), Q(hl, 2.1, 27), Q(5.5, 0.1, 29.8), Q(-5.5, 0.1, 29.8), tone(G_GILT2), [N[0], 1, N[1]]);
    for (const e of [-1, 1]) b.tri(Q(e * hl, 2.1, 27), Q(e * hl, -0.6, 27), Q(e * 5.5, 0.1, 29.8), tone(G_GILT2), [T[0] * e, 0, T[1] * e]);
  }
}

function giantStern({ b, rr, tone }) {
  const Wt = gW(-1), top = gDeck(-1) + 1.5, L = [...GLV, top], zs = (y) => gZ(-1, y), NB = [0, 0, -1];
  for (let k = 0; k < L.length - 1; k++) {
    const y0 = L[k], y1 = L[k + 1], c = k < 3 ? G_VERD : k === 3 ? G_SLIME : tone(G_TAR, 0.08);
    b.quad([-Wt * gP(y0), y0, zs(y0)], [Wt * gP(y0), y0, zs(y0)], [Wt * gP(y1), y1, zs(y1)], [-Wt * gP(y1), y1, zs(y1)], c, NB);
  }
  // three tiers of stern galleries: windows between gilt pilasters, a balcony each, a cornice over
  [15.5, 21, 26.3].forEach((y0, ti) => {
    const hw = Wt * gP(y0) * 0.9, z = zs(y0 + 2), nw = 8, cell = (2 * hw) / nw;
    for (let w = 0; w < nw; w++) {
      const cx = -hw + (w + 0.5) * cell;
      b.box(cx - cell * 0.32, y0 + 0.5, z - 0.15, cx + cell * 0.32, y0 + 3.4, z + 0.02, rr() < 0.3 ? G_BROKEN : G_GLASS, { noTop: true });
    }
    for (let w = 0; w <= nw; w++) { const px = -hw + w * cell; b.box(px - 0.25, y0, z - 0.35, px + 0.25, y0 + 3.7, z + 0.02, tone(G_GILT, 0.15)); }
    b.box(-hw * 1.03, y0 + 3.7, z - 0.7, hw * 1.03, y0 + 4.2, z + 0.02, tone(G_GILT2)); // the cornice
    b.box(-hw, y0 - 0.4, z - 2.4, hw, y0, z + 0.02, tone(G_TAR2), { bottom: true }); // the balcony
    // its balustrade, gappy, and on the middle tier the rail broken, a length of it hanging loose
    for (let x = -hw + 0.6; x < hw; x += 1.2) if (rr() > 0.2) b.rod([x, y0, z - 2.25], [x, y0 + 1.15, z - 2.25], 0.07, G_GILT2);
    if (ti === 1) {
      b.rod([-hw, y0 + 1.2, z - 2.3], [-hw * 0.2, y0 + 1.2, z - 2.3], 0.12, G_GILT2);
      b.rod([hw * 0.05, y0 + 1.2, z - 2.3], [hw * 0.45, y0 - 2.6, z - 2.6], 0.12, G_GILT2);
    } else b.rod([-hw, y0 + 1.2, z - 2.3], [hw, y0 + 1.2, z - 2.3], 0.12, G_GILT2);
  });
  // the taffrail, carved and gilt, a crest at its middle, and three great lanterns: one still lit, one gone
  const zt = zs(top) - 0.1;
  b.box(-Wt * 0.74, top - 0.2, zt - 0.6, Wt * 0.74, top + 1.8, zt + 0.4, tone(G_GILT2));
  b.box(-3.2, top - 0.5, zt - 0.9, 3.2, top + 4, zt - 0.4, tone(G_GILT));
  b.box(-1.6, top + 0.8, zt - 1.1, 1.6, top + 3.2, zt - 0.85, G_GILT2); // (a winged lion in relief, worn smooth)
  const lantern = (x, lit) => {
    const y = top + 5.2, z = zt + 1;
    b.rod([x, top + 1.8, z], [x, y, z], 0.18, IRON);
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; b.rod([x + Math.cos(a) * 1.1, y, z + Math.sin(a) * 1.1], [x + Math.cos(a) * 1.25, y + 2.6, z + Math.sin(a) * 1.25], 0.07, IRON); }
    b.cyl(x, z, y - 0.3, y, 1.3, 1.1, 6, IRON);
    b.cyl(x, z, y + 2.6, y + 3.6, 1.4, 0.15, 6, IRON);
    if (!lit) b.cyl(x, z, y, y + 2.6, 1.05, 1.2, 6, G_GLASS, { noTop: true });
  };
  lantern(0, true);
  lantern(Wt * 0.62, false);
  b.rod([-Wt * 0.62, top + 1.8, zt + 1], [-Wt * 0.62 - 1.4, top + 3.6, zt + 1.8], 0.18, IRON);
  // the rudder, copper below, and its rusted pintles
  const zr = zs(0) - 0.2;
  b.box(-0.7, -7, zr - 3.6, 0.7, 0.8, zr, G_VERD);
  b.box(-0.7, 0.8, zr - 3.6, 0.7, 19, zr, tone(G_TAR2));
  for (let y = 2; y < 18; y += 4) b.box(-0.85, y, zr - 0.8, 0.85, y + 0.35, zr + 0.3, G_RUST);
}

function giantBow({ b, rr, tone }) {
  const zb = (y) => gZ(1, y);
  // the cutwater up the stem, and the knee of the head out to the figurehead
  for (let y = -7; y < 24; y += 3.1) b.rod([0, y, zb(y) + 0.3], [0, y + 3.1, zb(y + 3.1) + 0.3], 0.55, y < 0 ? G_VERD : G_TAR);
  const K = [[0, 2, zb(2) + 0.3], [0, 8, zb(8) + 2.4], [0, 13.5, zb(13.5) + 4.2], [0, 18, zb(18) + 4.6]];
  for (let k = 1; k < K.length; k++) b.rod(K[k - 1], K[k], 0.75, tone(G_TAR2));
  // the figurehead: a winged lion lunging out over the water, its gilt worn dull
  const Fb = K[3], f = [0.42, 0.91], u = [0.91, -0.42], s = 2.6; // (its forward and up, as [y, z])
  const L = (x, y, z) => [Fb[0] + x * s, Fb[1] + (y * u[0] + z * f[0]) * s, Fb[2] + (y * u[1] + z * f[1]) * s];
  const gold = tone(G_GILT, 0.06);
  b.rod(L(0, -0.1, -1.1), L(0, 0, 0.6), 0.45 * s, gold); // the body, out along the knee
  b.rod(L(0, 0.1, 0.45), L(0, 0.3, 1.15), 0.62 * s, G_GILT2); // the mane, ruffed up
  b.rod(L(0, 0.32, 1.05), L(0, 0.28, 1.75), 0.36 * s, gold); // the head
  b.rod(L(0, 0.16, 1.7), L(0, 0.12, 2.05), 0.2 * s, G_GILT2); // the muzzle
  for (const sg of [-1, 1]) {
    b.rod(L(sg * 0.22, 0.62, 1.2), L(sg * 0.26, 0.82, 1.15), 0.08 * s, G_GILT2); // an ear
    b.rod(L(sg * 0.28, -0.15, 0.85), L(sg * 0.32, -0.8, 1.6), 0.15 * s, gold); // forelegs, reaching
    b.rod(L(sg * 0.32, -0.8, 1.6), L(sg * 0.34, -0.85, 1.95), 0.17 * s, G_GILT2);
    for (let q = 0; q < 3; q++) { // the wings: three long feathers a side, folded back and up along the bows
      b.quad(L(sg * 0.42, 0.45 - q * 0.2, 0.5), L(sg * 0.7, 1.7 - q * 0.45, -0.9 - q * 0.25),
        L(sg * 0.72, 1.25 - q * 0.45, -1.5 - q * 0.25), L(sg * 0.45, 0.15 - q * 0.2, 0.1), q % 2 ? G_GILT2 : gold, [sg, 0, 0]);
    }
    // the head rails, from the bows to the lion's back
    for (const [y, t] of [[23.5, 0.9], [20.5, 0.93]]) b.rod(gPt(t, y, sg, 0.1), L(sg * 0.5, -0.3 + (y - 20.5) * 0.1, -1.1), 0.22, tone(G_GILT2));
    // the catheads; to starboard the anchor still hangs from one, to port the cable of the other runs down into the water
    const tc = 0.84, yc = gDeck(tc) + 0.4, P = gPt(tc, yc, sg), [T, N] = gTN(tc, yc, sg), E = [P[0] + N[0] * 4, yc + 0.6, P[2] + N[1] * 4];
    b.rod([P[0] - N[0], yc, P[2] - N[1]], E, 0.6, tone(G_TAR2));
    b.box(E[0] - 0.5, E[1] - 0.6, E[2] - 0.5, E[0] + 0.5, E[1] + 0.6, E[2] + 0.5, G_GILT2);
    if (sg === 1) {
      const y0 = E[1] - 3.5, y1 = y0 - 10;
      b.rod([E[0], E[1] - 0.6, E[2]], [E[0], y0, E[2]], 0.12, IRON);
      b.rod([E[0], y0, E[2]], [E[0], y1, E[2]], 0.4, IRON);
      b.rod([E[0] - N[0] * 2.8, y0 - 0.7, E[2] - N[1] * 2.8], [E[0] + N[0] * 2.8, y0 - 0.7, E[2] + N[1] * 2.8], 0.35, WOOD_DARK); // the stock
      for (const e of [-1, 1]) { // arms and flukes
        const tip = [E[0] + T[0] * 3.2 * e, y1 + 2.6, E[2] + T[1] * 3.2 * e];
        b.rod([E[0], y1, E[2]], tip, 0.32, IRON);
        b.box(tip[0] - 0.8, tip[1] - 0.3, tip[2] - 0.8, tip[0] + 0.8, tip[1] + 0.9, tip[2] + 0.8, IRON);
      }
    } else {
      const H = gPt(0.9, 16, sg, 0.2);
      b.box(H[0] - 0.7, 15.3, H[2] - 0.7, H[0] + 0.7, 16.7, H[2] + 0.7, G_PORT); // the hawse
      b.rod(H, [H[0] - 6, -0.5, H[2] + 20], 0.45, G_ROPE);
    }
  }
  // the bowsprit and jib-boom, the cap between them, the dolphin striker under
  b.rod(BOW.B0, BOW.B1, 1.05, G_MAST);
  b.rod(BOW.J0, BOW.J1, 0.5, G_MAST);
  b.box(-1.5, BOW.B1[1] - 1.2, BOW.B1[2] - 1, 1.5, BOW.B1[1] + 1.2, BOW.B1[2] + 0.4, WOOD_DARK);
  b.rod([0, BOW.B1[1] - 1, BOW.B1[2] - 1], [0, BOW.B1[1] - 8, BOW.B1[2] - 2], 0.18, WOOD_DARK);
}

function giantDeck({ b, rr, tone }) {
  const at = (t) => [gZ(t, gDeck(t)), gDeck(t)];
  // the gratings over the hatches; one has fallen through, a black hole ringed with broken planks
  for (const t of [0.46, 0.28, -0.03]) {
    const [z, d] = at(t);
    if (t < 0) {
      b.quad([-4, d + 0.03, z - 3.4], [4, d + 0.03, z - 3.4], [4, d + 0.03, z + 3.4], [-4, d + 0.03, z + 3.4], G_PORT, [0, 1, 0]);
      for (let k = 0; k < 7; k++) {
        const x = -3.6 + rr() * 7.2, e = rr() < 0.5 ? -1 : 1;
        b.rod([x, d, z + e * 3.4], [x + (rr() - 0.5), d - 0.4 - rr() * 1.4, z + e * (2.4 - rr() * 1.8)], 0.14, G_RAW);
      }
    } else b.box(-3.4, d, z - 2.8, 3.4, d + 0.7, z + 2.8, WOOD_DARK, { top: col('#2b241d') });
  }
  // the capstans, half their bars gone
  for (const t of [0.37, -0.26]) {
    const [z, d] = at(t);
    b.cyl(0, z, d, d + 2.4, 1.5, 1.2, 8, WOOD_DARK);
    b.cyl(0, z, d + 2.4, d + 2.9, 2.1, 2.1, 8, tone(WOOD));
    for (let k = 0; k < 6; k++) if (rr() > 0.35) { const a = (k / 6) * Math.PI * 2; b.rod([Math.cos(a) * 2, d + 2.65, z + Math.sin(a) * 2], [Math.cos(a) * 5, d + 2.65, z + Math.sin(a) * 5], 0.12, WOOD); }
  }
  // the ship's boats: a launch still on its chocks, another blown over on its back
  const launch = (z0, y0, flip, roll) => {
    const n = 8, cr = Math.cos(roll), sr = Math.sin(roll), w = (q) => 1.8 * Math.sqrt(Math.max(0.05, 1 - q * q));
    const P = (x, y, z) => { const yy = flip ? -y : y; return [x * cr - yy * sr, y0 + x * sr + yy * cr, z0 + z]; };
    for (let i = 0; i < n; i++) {
      const a = -1 + (2 * i) / n, c = a + 2 / n, za = a * 6, zc = c * 6;
      for (const sg of [-1, 1]) b.quad(P(sg * w(a), 1.5, za), P(sg * w(c), 1.5, zc), P(sg * w(c) * 0.45, 0, zc), P(sg * w(a) * 0.45, 0, za), tone(G_BOAT), [sg, 0, 0]);
      b.quad(P(-w(a) * 0.45, 0, za), P(w(a) * 0.45, 0, za), P(w(c) * 0.45, 0, zc), P(-w(c) * 0.45, 0, zc), tone(G_BOAT, 0.2), [0, -1, 0]);
    }
  };
  {
    const [z, d] = at(0.165);
    for (const e of [-1, 1]) b.box(-1.2, d, z + e * 3.6 - 0.4, 1.2, d + 0.7, z + e * 3.6 + 0.4, WOOD_DARK);
    launch(z, d + 0.6, false, 0);
  }
  { const [z, d] = at(-0.14); launch(z, d + 1.9, true, 0.22); }
  // the double wheel on the quarterdeck
  {
    const [z, d] = at(-0.56), R = 1.9;
    for (const e of [-1, 1]) b.box(-0.3, d, z + e * 1.2 - 0.2, 0.3, d + 2.4, z + e * 1.2 + 0.2, WOOD_DARK);
    b.rod([0, d + 2.2, z - 1.6], [0, d + 2.2, z + 1.6], 0.2, WOOD_DARK);
    for (const zw of [z - 1.6, z + 1.6]) for (let k = 0; k < 10; k++) {
      const a0 = (k / 10) * Math.PI * 2, a1 = ((k + 1) / 10) * Math.PI * 2;
      b.rod([0, d + 2.2, zw], [Math.cos(a0) * (R + 0.4), d + 2.2 + Math.sin(a0) * (R + 0.4), zw], 0.06, WOOD);
      b.rod([Math.cos(a0) * R, d + 2.2 + Math.sin(a0) * R, zw], [Math.cos(a1) * R, d + 2.2 + Math.sin(a1) * R, zw], 0.09, WOOD);
    }
  }
  // the belfry on the forecastle, its bell green
  {
    const [z, d] = at(0.66);
    for (const x of [-1.2, 1.2]) b.rod([x, d, z], [x, d + 3.4, z], 0.15, tone(G_GILT2));
    b.box(-1.6, d + 3.4, z - 0.6, 1.6, d + 3.8, z + 0.6, G_GILT2);
    b.cyl(0, z, d + 2.2, d + 3.4, 0.6, 0.35, 8, col('#6d7a52'));
  }
  // the skylight over the great cabin
  { const [z, d] = at(-0.82); b.box(-2.6, d, z - 2, 2.6, d + 1.1, z + 2, tone(G_TAR2), { top: rr() < 0.5 ? G_BROKEN : G_GLASS }); }
}

function giantRig({ b, rr, tone, rope, quality }) {
  const tops = [];
  MASTS.forEach(([tm, H], mi) => {
    const D0 = gDeck(tm), zz = gZ(tm, D0), span = H - D0, k = H / 110, broken = mi === 0;
    const yTop = D0 + 0.36 * span, yX = D0 + 0.68 * span, zT = zz + 1.6 * k, zG = zz + 2.4 * k;
    b.box(-1.9, D0, zz - 1.9, 1.9, D0 + 0.5, zz + 1.9, WOOD_DARK); // the partners
    b.cyl(0, zz, D0, yTop + 3, 1.45 * k, 1.15 * k, 8, G_MAST); // the lower mast
    b.box(-4.6 * k, yTop, zz - 3.6 * k, 4.6 * k, yTop + 0.6, zz + 3.6 * k, WOOD_DARK, { bottom: true }); // its top
    b.cyl(0, zT, yTop - 3, broken ? yX + 5 : yX + 2, 0.9 * k, 0.65 * k, 8, G_MAST); // the topmast
    b.rod([-3.2 * k, yX, zT], [3.2 * k, yX, zT], 0.2, WOOD_DARK); // the crosstrees
    b.rod([0, yX, zT - 1.8], [0, yX, zT + 1.8], 0.2, WOOD_DARK);
    if (!broken) b.cyl(0, zG, yX - 2, H, 0.52 * k, 0.22 * k, 6, G_MAST); // the topgallant and royal
    else {
      // the fore topgallant snapped off in some old gale: splinters on the stump, the mast and its yard hanging in the rigging
      for (let q = 0; q < 4; q++) b.rod([((q % 2) - 0.5) * 0.7, yX + 5, zT + (q < 2 ? -0.3 : 0.3)], [((q % 2) - 0.5) * 0.8, yX + 5.8 + rr() * 1.6, zT + (q < 2 ? -0.35 : 0.35)], 0.14, G_RAW);
      b.rod([1.4, yX + 3, zG], [7.5, yX - 22, zG - 6], 0.45, G_MAST);
      b.rod([-8, yX + 0.5, zG + 1], [5, yX - 12, zG + 2.2], 0.3, G_MAST);
    }
    // the yards (some hanging askew), and under each what's left of its sail: torn into strips, or furled
    const yards = [yTop - 2.2, (yTop + yX) / 2 + 1.5, yX + (H - yX) * 0.45, yX + (H - yX) * 0.8];
    const halfs = [1.55, 1.2, 0.85, 0.58].map((h) => h * GB * k);
    for (let j = 0; j < (broken ? 2 : 4); j++) {
      const y = yards[j], h = halfs[j], tilt = rr() < 0.35 ? (rr() - 0.5) * 0.28 : 0, zy = [zz, zT, zG, zG][j] + 1.6 * k;
      const on = (e, dy = 0, dz = 0) => [e * h, y + e * h * tilt + dy, zy + dz];
      b.rod(on(-1), on(1), (0.55 - j * 0.1) * k, G_MAST);
      if (j === 0 && rr() < 0.6) { const e = rr() < 0.5 ? -0.8 : 0.8, a = on(e); b.rod(a, [a[0] + (rr() - 0.5) * 3, a[1] - 9 - rr() * 6, a[2] + 1], 0.06, G_ROPE); } // a line hanging loose
      if (j === 3 || rr() < 0.12) { b.rod(on(-0.9, -0.7, 0.4), on(0.9, -0.7, 0.4), 0.55 * k, G_CANVAS2); continue; }
      const drop = (y - (j === 0 ? D0 + 3 : yards[j - 1])) * (j === 0 ? 0.8 : 0.92), n = 9;
      for (let s = 0; s < n; s++) {
        if (rr() < 0.22) continue; // (torn clean away)
        const e0 = -0.92 + (1.84 * s) / n, e1 = e0 + 1.84 / n, rag = j === 0 ? 0.1 + rr() * 0.55 : 0.3 + rr() * 0.7;
        const l0 = drop * rag * (0.8 + rr() * 0.4), l1 = drop * rag * (0.8 + rr() * 0.4), bil = Math.min(l0, l1) > 5 ? 1.4 * k : 0.3;
        const c = tone(rr() < 0.35 ? G_CANVAS2 : G_CANVAS, 0.08), a = on(e0, -0.5, 0.5), d = on(e1, -0.5, 0.5);
        const m0 = [a[0] * 1.03, a[1] - l0 / 2, a[2] + bil], m1 = [d[0] * 1.03, d[1] - l1 / 2, d[2] + bil];
        b.quad(a, d, m1, m0, c, [0, 0, 1]);
        b.quad(m0, m1, [d[0] * 1.06, d[1] - l1, d[2] + bil * 0.6], [a[0] * 1.06, a[1] - l0, a[2] + bil * 0.6], c, [0, 0, 1]);
      }
    }
    // the shrouds down to the channels, rope ladders across them, some parted; the topmast shrouds; backstays
    const yc = D0 - 1.5, chx = gW(tm) * gP(yc) + 1.6;
    for (const sg of [-1, 1]) {
      b.obox(sg * (chx - 0.9), zz, 0, 1, 8.5 * k, 0.9, yc - 0.3, yc + 0.2, WOOD_DARK); // the channel
      const foot = (q) => [sg * chx, yc, zz + (-7 + q * 2) * k], head = (q) => [sg * 3.6 * k, yTop, zz + (-0.6 + q * 0.2) * k];
      for (let q = 0; q < 7; q++) {
        const a = head(q);
        if (rr() < 0.08) b.rod(a, [a[0] + sg * 2, a[1] - (yTop - yc) * 0.55, a[2] + 3], 0.12, G_ROPE); // (parted, swinging loose)
        else b.rod(foot(q), a, 0.12, G_ROPE);
      }
      for (let y = yc + 1.5; y < yTop - 1; y += 1.5) {
        const f = (y - yc) / (yTop - yc), lerp = (p, q) => [p[0] + (q[0] - p[0]) * f, y, p[2] + (q[2] - p[2]) * f];
        b.rod(lerp(foot(0), head(0)), lerp(foot(6), head(6)), 0.05, G_ROPE);
      }
      const tf = (q) => [sg * 4.3 * k, yTop + 0.6, zz + (-2 + q * 1.3) * k], th = [sg * 0.9 * k, yX, zT];
      for (let q = 0; q < 4; q++) b.rod(tf(q), th, 0.08, G_ROPE);
      if (quality >= 1) for (let y = yTop + 2; y < yX - 1; y += 1.6) {
        const f = (y - yTop - 0.6) / (yX - yTop - 0.6), lerp = (p) => [p[0] + (th[0] - p[0]) * f, y, p[2] + (th[2] - p[2]) * f];
        b.rod(lerp(tf(0)), lerp(tf(3)), 0.04, G_ROPE);
      }
      for (const q of [0.12, 0.17]) rope([sg * 0.8 * k, yX + 1, zT], [sg * (gW(tm - q) * gP(yc) + 0.6), yc + 1, gZ(tm - q, yc)], 0, 1, 0.1);
    }
    tops.push({ zz, zT, zG, yTop, yX, H, D0 });
  });
  // the stays, fore and aft between the masts and out to the bowsprit; the jib stay slack since the topgallant went
  const [Fo, M, Z] = tops, bs = (f) => BOW.B0.map((v, i) => v + (BOW.B1[i] - v) * f);
  rope([0, Fo.yTop + 0.3, Fo.zz + 1], bs(0.75), 1.5, 4, 0.22);
  rope([0, Fo.yX + 0.5, Fo.zT + 0.6], BOW.B1, 2, 4, 0.16);
  rope([0, Fo.yX + 5, Fo.zG], BOW.J1, 16, 10, 0.1);
  rope([0, M.yTop + 0.3, M.zz + 1], [0, Fo.D0 + 2, Fo.zz - 2], 1, 4, 0.22);
  rope([0, M.yX + 0.5, M.zT + 0.6], [0, Fo.yTop + 0.8, Fo.zz - 1], 1.5, 4, 0.16);
  rope([0, M.H - 8, M.zG + 0.4], [0, Fo.yX, Fo.zT - 0.5], 3, 4, 0.1);
  rope([0, Z.yTop + 0.3, Z.zz + 1], [0, M.D0 + 3, M.zz - 2], 1, 4, 0.16);
  rope([0, Z.yX + 0.5, Z.zT + 0.6], [0, M.yTop + 0.8, M.zz - 1], 1.5, 4, 0.12);
  // the spanker's gaff and boom on the mizzen, a few rags of its sail between
  const gy = Z.yTop - 4, gp = (f) => [0, gy + 9 * f, Z.zz - 1.4 - 26.6 * f];
  b.rod(gp(0), gp(1), 0.4, G_MAST);
  b.rod([0, Z.D0 + 7, Z.zz - 1.4], [0, Z.D0 + 7.8, Z.zz - 40], 0.45, G_MAST);
  for (let s = 0; s < 6; s++) {
    if (rr() < 0.25) continue;
    const a = gp(0.08 + s * 0.14), c = gp(0.22 + s * 0.14), l0 = (a[1] - Z.D0 - 8) * (0.3 + rr() * 0.6), l1 = (c[1] - Z.D0 - 8) * (0.3 + rr() * 0.6);
    b.quad(a, c, [0.6, c[1] - l1, c[2]], [0.6, a[1] - l0, a[2]], tone(G_CANVAS2, 0.08), [1, 0, 0]);
  }
}

/** the flooded hold behind the breach: dark planked walls with daylight between the planks, beams overhead,
 *  the broken ends of planks round the gap, barrels adrift (returned, to bump), a lantern still hanging */
function giantHold({ b, rr, tone, side }) {
  const { z: hz, hl, hw } = HOLD, z0 = hz - hl, z1 = hz + hl, yc = BREACH_TOP;
  const xb = (sg, a, c) => [Math.min(sg * a, sg * c), Math.max(sg * a, sg * c)];
  for (const sg of [-1, 1]) {
    const spans = sg === side ? [[z0, ZB0], [ZB1, z1]] : [[z0, z1]];
    for (const [za, zb] of spans) {
      for (let y = -2; y < yc - 0.01; y += 1.75) {
        b.quad([sg * hw, y, za], [sg * hw, y, zb], [sg * hw, y + 1.75, zb], [sg * hw, y + 1.75, za], tone(G_HOLD, 0.2), [-sg, 0, 0]);
        if (y > 1 && rr() < 0.8) { // daylight through a gap between the planks
          const a = za + rr() * (zb - za) * 0.6, c = Math.min(zb, a + 2 + rr() * 8), x = sg * (hw - 0.02);
          b.quad([x, y - 0.05, a], [x, y - 0.05, c], [x, y + 0.05, c], [x, y + 0.05, a], G_SLIT, [-sg, 0, 0]);
        }
      }
      for (let z = za + 1.6; z < zb - 0.5; z += 3.3) { const [x0, x1] = xb(sg, hw - 0.45, hw); b.box(x0, -2, z - 0.3, x1, yc - 0.9, z + 0.3, G_FRAME); }
    }
  }
  for (const z of [z0, z1]) b.quad([-hw, -2, z], [hw, -2, z], [hw, yc, z], [-hw, yc, z], tone(G_HOLD), [0, 0, z < hz ? 1 : -1]);
  b.quad([-hw, -2, z0], [hw, -2, z0], [hw, -2, z1], [-hw, -2, z1], G_FRAME, [0, 1, 0]); // (a floor, out of sight under the water)
  b.quad([-hw, yc, z0], [hw, yc, z0], [hw, yc, z1], [-hw, yc, z1], col('#6e5843'), [0, -1, 0]);
  for (let z = z0 + 2; z < z1; z += 3.3) {
    b.box(-hw, yc - 0.9, z - 0.35, hw, yc, z + 0.35, G_FRAME); // the beams
    if (rr() < 0.4) { const x = (rr() - 0.5) * hw * 1.6; b.quad([x - 3, yc - 0.03, z + 1.2], [x + 3, yc - 0.03, z + 1.2], [x + 3, yc - 0.03, z + 1.3], [x - 3, yc - 0.03, z + 1.3], G_SLIT, [0, -1, 0]); }
  }
  // the gap's raw sides and top, through the thickness of the hull, and broken planks jutting into it
  const xo = (y) => side * GB * gP(y), jamb = [-1, 0.8, 2, 7, yc];
  for (const z of [ZB0, ZB1]) for (let k = 0; k < jamb.length - 1; k++) {
    const ya = jamb[k], yb = jamb[k + 1];
    b.quad([side * hw, ya, z], [xo(ya), ya, z], [xo(yb), yb, z], [side * hw, yb, z], tone(G_RAW, 0.2), [0, 0, z === ZB0 ? 1 : -1]);
  }
  b.quad([side * hw, yc, ZB0], [xo(yc), yc, ZB0], [xo(yc), yc, ZB1], [side * hw, yc, ZB1], tone(G_RAW, 0.2), [0, -1, 0]);
  for (const [z, e] of [[ZB0, 1], [ZB1, -1]]) for (let q = 0; q < 6; q++) {
    const y = 0.5 + rr() * 10.5, x = xo(y) - side * (0.3 + rr() * 1.5);
    b.rod([x, y, z], [x + side * (rr() - 0.3), y + (rr() - 0.5) * 1.5, z + e * (0.8 + rr() * 2.2)], 0.12 + rr() * 0.1, G_RAW);
  }
  for (let q = 0; q < 6; q++) {
    const z = ZB0 + 1 + rr() * (ZB1 - ZB0 - 2), x = xo(yc) - side * (0.3 + rr() * 2);
    b.rod([x, yc, z], [x + side * 0.3, yc - 1 - rr() * 2.5, z + (rr() - 0.5)], 0.13, G_RAW);
  }
  // the lantern, on its line from a beam
  const [lx, ly, lz] = holdLamp(side);
  b.rod([lx, yc - 0.9, lz], [lx, ly + 1.1, lz], 0.04, G_ROPE);
  b.box(lx - 0.45, ly + 0.8, lz - 0.45, lx + 0.45, ly + 1.1, lz + 0.45, IRON);
  b.box(lx - 0.45, ly - 0.15, lz - 0.45, lx + 0.45, ly, lz + 0.45, IRON);
  // barrels adrift along the far wall
  const flot = [];
  for (let q = 0; q < 5; q++) {
    const x = -side * (hw - 2 - rr() * 5), z = z0 + 3 + rr() * (z1 - z0 - 6);
    b.cyl(x, z, -0.7, 0.9, 0.75, 0.75, 8, tone(WOOD));
    b.cyl(x, z, 0.2, 0.35, 0.8, 0.8, 8, IRON, { noTop: true });
    flot.push([x, z]);
  }
  return flot;
}

/** the one gun still served aboard the giant (attractions/giantGuns.js): on the main deck between the main and mizzen shrouds,
 *  firing over the rail on the side away from the breach. In world space: { x, z, y (the deck there, over the water), yaw (square
 *  off the side), berth: where your boat waits, in the flooded hold just past the lion's, bow to the breach { x, z, h } } */
export function giantGun(r) {
  const F = giantFrame(r), t = -0.24, sg = -F.side, x = sg * (gW(t) * gP(gSheer(t)) - 3), z = gZ(t, gSheer(t));
  const at = (x, z) => ({ x: F.cx + x * F.c + z * F.s, z: F.cz - x * F.s + z * F.c }), bx = sg * 4, bz = HOLD.z + 11;
  const berth = { ...at(bx, bz), h: F.yaw + Math.atan2(F.side * HOLD.hw - bx, (ZB0 + ZB1) / 2 - bz) };
  return { ...at(x, z), y: gDeck(t), yaw: F.yaw + sg * Math.PI / 2, berth };
}

export { T as ARSENALE_WALL, GATE as ARSENALE_GATE };
