// The walled shipyard (after the Arsenale): a great rectangle of brick walls
// and long gabled sheds (tese) round an inner basin, entered from the lagoon
// through a water gate between two crenellated towers. Inside: hulls on the
// slipways in their ribs, a dry dock, a tall crane, and a big ship fitting out
// at the quay. Down the middle of the basin, lengthwise, lies one giant old
// ship of the line: three gun decks, masts taller than the gate towers.
import { hash, rngFrom } from '../../core/rng.js';
import { frame, boxSdf, buildPlanned, rngFor, quaySlab, col, shade, WOOD, WOOD_DARK, IRON, GLOW, STONE, BRICK } from './kit.js';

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
  // the giant, in the middle of the open water between the quay ships and the slipways, along the basin
  const free0 = -(r.B - T) + 56, free1 = r.B - T - 26;
  out.push([0, (free0 + free1) / 2, (r.A - T) * 0.6, 21, 3, 3.1]);
  return (r._ships = out);
}
function ship(r, u, v) {
  let d = 1e3;
  for (const [su, sv, hl, hb] of ships(r)) d = Math.min(d, boxSdf(u - su, v - sv, hl, hb));
  return d;
}
function sdf(r, gx, gz) {
  const [u, v] = r.f.local(gx, gz);
  return Math.min(shape(r, u, v), ship(r, u, v));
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
  ships(r).forEach(([su, sv, hl, hb, masts, vs = 1], k) => {
    const giant = vs > 1.5;
    const [x, z] = f.grid(su, sv);
    S.push({ x, z, build(out) {
      const b = out.plain;
      // each its own paint: a hull colour of the old yards, and gilt, cream or red-ochre bands (no two alike in a yard)
      const pk = Math.floor(r.h(40) * HULLS.length);
      let hi = (pk + k * 3) % HULLS.length;
      if (giant && hi === 4) hi = 0; // (the giant's in colour: black would hide it)
      const body = HULLS[hi], band = BANDS[Math.floor(r.h(41 + k) * BANDS.length) % BANDS.length], deck = col('#9a7a52');
      b.afloat(() => b.withPlacement(x, 0, z, yawU, () => { // (afloat in the basin)
        // (vs scales its heights: the giant's hull stands three times as tall)
        const n = giant ? 48 : 14, top = 6.5 * vs, Y = (y) => y * vs;
        for (let i = 0; i < n; i++) {
          const t0 = -1 + (2 * i) / n, t1 = -1 + (2 * (i + 1)) / n;
          // the beam along the hull: full amidships, a fine bow (+), a broad stern (-)
          const wid = (t) => hb * (t > 0 ? Math.sqrt(Math.max(0, 1 - t ** 2.2)) : Math.sqrt(Math.max(0.35, 1 - Math.abs(t) ** 4)));
          const z0 = t0 * hl, z1 = t1 * hl, w0 = wid(t0), w1 = wid(t1);
          for (const sg of [-1, 1]) {
            b.quad([sg * w0 * 0.55, Y(-2), z0], [sg * w1 * 0.55, Y(-2), z1], [sg * w1, Y(2.2), z1], [sg * w0, Y(2.2), z0], body, [sg, -0.3, 0]);
            b.quad([sg * w0, Y(2.2), z0], [sg * w1, Y(2.2), z1], [sg * w1, top, z1], [sg * w0, top, z0], body, [sg, 0, 0]);
            // gilt bands, and the rows of gun ports between them (three decks of guns on the giant)
            const decks = giant ? [0.3, 0.52, 0.74] : [0.71];
            for (const dk of decks) {
              const yb = top * (dk - 0.17);
              b.quad([sg * (w0 + 0.03), yb, z0], [sg * (w1 + 0.03), yb, z1], [sg * (w1 + 0.03), yb + Y(0.5), z1], [sg * (w0 + 0.03), yb + Y(0.5), z0], band, [sg, 0, 0]);
              if (i > 1 && i < n - 2) for (let g = 0; g < 2; g++) { const gz = z0 + (g + 0.5) * (z1 - z0) / 2; b.box(sg * (w0 + 0.02) - 0.02, top * dk - Y(0.45), gz - 0.45 * vs * 0.6, sg * (w0 + 0.02) + 0.02, top * dk + Y(0.35), gz + 0.45 * vs * 0.6, col('#141110'), { noTop: true }); }
            }
          }
          b.quad([-w0, top, z0], [w0, top, z0], [w1, top, z1], [-w1, top, z1], deck, [0, 1, 0]);
        }
        // the transom: the flat stern closing the hull (it was open, a hole into an empty hull), a gilt band
        // and a row of stern windows across it, glowing at the giant's three decks
        {
          const ws = hb * Math.sqrt(0.35), z = -hl - 0.02, N = [0, 0, -1];
          b.quad([ws * 0.55, Y(-2), z], [-ws * 0.55, Y(-2), z], [-ws, Y(2.2), z], [ws, Y(2.2), z], body, N);
          b.quad([ws, Y(2.2), z], [-ws, Y(2.2), z], [-ws, top, z], [ws, top, z], body, N);
          const rows = giant ? [0.55, 0.8] : [0.8];
          for (const dk of rows) {
            const yb = top * dk;
            b.quad([ws + 0.05, yb - Y(0.9), z - 0.03], [-ws - 0.05, yb - Y(0.9), z - 0.03], [-ws - 0.05, yb - Y(0.4), z - 0.03], [ws + 0.05, yb - Y(0.4), z - 0.03], band, N);
            const nw = giant ? 7 : 4;
            for (let w = 0; w < nw; w++) {
              const wx = -ws * 0.8 + (w + 0.5) * (ws * 1.6) / nw;
              b.box(wx - 0.35 * vs, yb - Y(0.25), z - 0.06, wx + 0.35 * vs, yb + Y(0.35), z - 0.02, col('#e8c46a'), { noTop: true });
            }
          }
        }
        // the stern castle and its lantern
        b.box(-hb * 0.62, top, -hl, hb * 0.62, top + Y(4.2), -hl + hl * 0.22, body, { top: deck });
        b.box(-hb * 0.65, top + Y(2.6), -hl - 0.05, hb * 0.65, top + Y(3.1), -hl + hl * 0.22, band, { noTop: true });
        b.rod([0, top + Y(4.2), -hl + 1], [0, top + Y(7), -hl - 0.5], 0.12 * vs, IRON);
        // the bowsprit
        b.rod([0, top, hl - 1], [0, top + Y(6), hl + 14 * vs], 0.32 * vs, WOOD_DARK);
        // masts, yards, furled sails, shrouds
        const mz = masts === 3 ? [-0.42, 0.05, 0.5] : [-0.25, 0.35];
        mz.forEach((m, j) => {
          const H = (masts === 3 ? [36, 44, 34] : [26, 30])[j] * (giant ? vs * 1.15 : hl / 36), zz = m * hl, mw = giant ? vs * 0.8 : 1;
          b.cyl(0, zz, top, H, 0.55 * mw, 0.28 * mw, 6, WOOD_DARK);
          b.box(-1.4 * mw, H * 0.62, zz - 1.4 * mw, 1.4 * mw, H * 0.62 + 0.4 * mw, zz + 1.4 * mw, WOOD_DARK); // the top
          for (const [hgt, yw] of [[0.45, 0.6], [0.7, 0.45], [0.9, 0.3]]) {
            const yy = top + (H - top) * hgt, half = hb * (giant ? 1.4 : 2.2) * yw * 1.5;
            b.rod([-half, yy, zz], [half, yy, zz], 0.16 * mw, WOOD_DARK);
            b.cyl(0, zz, yy - 0.55 * mw, yy - 0.05, 0.4 * mw, 0.4 * mw, 4, col('#e2d6bc'), { noTop: true });
            b.obox(0, zz, 1, 0, half * 0.92, 0.4 * mw, yy - 0.6 * mw, yy - 0.05, col('#e2d6bc')); // furled sail
          }
          for (const sg of [-1, 1]) for (let q = -1; q <= 1; q++) b.rod([sg * hb, top, zz + q * 1.6 * mw], [0, H * 0.62, zz], 0.04 * mw, col('#2a2520'));
        });
        // gangway to the quay (the giant's moored mid-basin: none)
        if (!giant) b.obox(hb + 3, 0, 1, 0, 3.2, 0.9, top - 0.3, top - 0.1, WOOD);
      }));
      const [lx, lz] = f.grid(su, sv);
      out.glow.box(lx - 0.25, 10.8 * vs, lz - 0.25, lx + 0.25, 11.2 * vs, lz + 0.25, GLOW);
    } });
  });
  return S;
}

export { T as ARSENALE_WALL, GATE as ARSENALE_GATE };
