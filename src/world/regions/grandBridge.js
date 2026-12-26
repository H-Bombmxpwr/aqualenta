// The grand bridge: two town quarters face each other across a wide stretch of
// water, each round a garden courtyard (parterres, a fountain, plane trees, a
// church and a ring of palazzi), and a great stone bridge of round arches runs
// between the two courtyards: high in the middle for a navigation span, with
// refuges and statues over its piers, lanterns, and people walking across.
//
// Frame: u runs along the bridge, v across it. The quarters' quays are at
// u = ±L; the bridge comes down onto the paving at u = ±E.
import { hash } from '../../core/rng.js';
import { frame, boxSdf, buildPlanned, rngFor, quaySlab, col, shade, mix, IRON, GLOW, GRASS } from './kit.js';

const ISTRIA = col('#e9e1cf'), PAVING = col('#a89a84'), GRAVEL = col('#d6c7a6'), BRICK = col('#b0664a');
const TILES = col('#9a4f36'), HEDGE = col('#4f6a36'), WATERC = col('#5f8ea0'), BRONZE = col('#6f6a4e');
const HOUSES = ['#e9c98f', '#e3a77a', '#efe2c6', '#d98f6f', '#f1d8a8', '#c97b5a', '#e8cfa0', '#dcb88e'].map(col);
export const BW = 7; // the deck's half width
const H = 19.5; // the deck at the crown, above the water
const WQ = 300, HQ = 200; // a quarter's land: this deep (u) from its quay, this half wide (v)
const SLAB = 1.4; // the paving's top
export const LEAF = 17; // the middle of the suspended span opens for tall ships: two leaves, each this long (drawn and worked by attractions/bridgeKeeper.js)
const G0 = 34, G1 = 200, GV = 90; // the garden courtyard: from u = L + G0 to L + G1, half wide GV

/** the deck's top at u (it comes down to the paving at ±E) */
export function deckY(r, u) {
  const t = Math.min(1, Math.abs(u) / r.E);
  return SLAB + (H - SLAB) * Math.pow(Math.cos(t * Math.PI / 2), 0.75);
}
/**
 * The bridge's layout: stone arches from each quay out to a tower, and between the two towers one long
 * suspended span hung from iron chains. A quarter fewer supports than an all-arch bridge of ~58 m spans
 * would need (the towers count among them), so the arches reach a little farther and the middle is open.
 * { sup: [{ u, tower }], spans: [{ ua, ub, main }], M, T } with u from -L to L.
 */
export function bridgeLayout(r) {
  if (r._layout) return r._layout;
  let n0 = Math.round((2 * r.L) / 58);
  if (n0 % 2 === 0) n0++;
  const want = Math.max(4, 2 * Math.round(((n0 - 1) * 0.75) / 2)); // supports in all, an even number
  const k = want / 2; // each side: k - 1 piers and the tower
  const M = 2 * r.L * 0.3, side = r.L - M / 2, sp = side / k;
  const sup = [], spans = [];
  for (const sg of [-1, 1]) for (let q = 1; q <= k; q++) sup.push({ u: sg * (r.L - q * sp), tower: q === k });
  sup.sort((a, b) => a.u - b.u);
  let ua = -r.L;
  for (const p of sup) { spans.push({ ua, ub: p.u, main: false }); ua = p.u; }
  spans.push({ ua, ub: r.L, main: false });
  const mid = spans.findIndex((q) => q.ua < 0 && q.ub > 0);
  spans[mid].main = true;
  return (r._layout = { sup, spans, M, T: H + 30 });
}
const quarterSdf = (r, u, v) => Math.min(boxSdf(u - (r.L + WQ / 2), v, WQ / 2, HQ), boxSdf(u + (r.L + WQ / 2), v, WQ / 2, HQ));
function pierSdf(r, u, v) {
  if (Math.abs(u) > r.L) return 1e3;
  let d = 1e3;
  for (const p of bridgeLayout(r).sup) {
    if (Math.abs(u - p.u) > 30) continue;
    d = Math.min(d, p.tower ? boxSdf(u - p.u, v, 4, BW + 5.5) : boxSdf(u - p.u, v, 2.4, BW + 3));
  }
  return d;
}
function sdf(r, gx, gz) {
  const [u, v] = r.f.local(gx, gz);
  return Math.min(quarterSdf(r, u, v), pierSdf(r, u, v));
}
function landSdf(r, gx, gz) {
  const [u, v] = r.f.local(gx, gz);
  return quarterSdf(r, u, v);
}

export default {
  kind: 'grandBridge', type: 'lagoon', label: 'Grand bridge', group: 'Lagoon',
  names: ['Ponte Grande', 'Ponte dei Giardini', 'Ponte delle Arcate', 'Ponte del Vento', 'Ponte delle Statue', 'Ponte dei Due Borghi'],
  size: (h) => { const L = 270 + h(3) * 90; return { ext: L + WQ + 500 }; },
  make(r) {
    r.L = r.ext - WQ - 500;
    r.E = r.L + 26;
    r.f = frame(r.cx, r.cz, r.yaw);
    const QN = ['Borgo di Levante', 'Borgo di Ponente', 'Borgo San Vio', 'Borgo dei Mercanti', 'Borgo del Sole', 'Borgo delle Rose', 'Borgo Nuovo', 'Borgo Vecchio'];
    const a = Math.floor(r.h(6) * QN.length), b = (a + 1 + Math.floor(r.h(7) * (QN.length - 1))) % QN.length;
    r.quarters = [QN[a], QN[b]];
  },
  sdf,
  blocksEdge(r, gx, gz) {
    const [u, v] = r.f.local(gx, gz);
    return quarterSdf(r, u, v) < 25;
  },
  mapKind: () => 1,
  mapSdf: landSdf,
  mapShapes,
  /** extra names for the big map: each quarter by its courtyard */
  labels(r) {
    return [-1, 1].map((sg, i) => ({ text: r.quarters[i], g: r.f.grid(sg * (r.L + 120), 0) }));
  },
  build(out, r, ci, cj, quality, building) {
    buildPlanned(out, r, () => plan(r), ci, cj, quality, building);
  },
  spots(r) {
    return [
      { g: r.f.grid(-r.L * 0.4, -240), look: r.f.grid(r.L * 0.1, 0) },
      { g: r.f.grid(r.L * 0.4, 240), look: r.f.grid(-r.L * 0.1, 0) },
      { g: r.f.grid(r.L - 110, -150), look: r.f.grid(r.L + 60, -20) },
    ];
  },
};

/** a palazzo in its own frame: front at +z, w wide, d deep, h to the eaves. Every face has its windows (the
 *  quarters are seen from the water, the lanes and the air as well as from the garden); the front has the
 *  door and the balcony, the back a smaller door, and the ends a column of windows each */
function palazzo(b, w, d, h, c, rng) {
  const floors = Math.max(2, Math.round((h - 1) / 3.4)), fh = (h - 1) / floors;
  // the walls in 2 m strips, so they bend with the world's warp the way the windows on them do (a flat
  // 20 m wall would sag behind its own windows in the middle)
  b.wall(-w / 2, d / 2, w / 2, d / 2, 0, h, c, [0, 1], 2);
  b.wall(w / 2, -d / 2, -w / 2, -d / 2, 0, h, c, [0, -1], 2);
  b.wall(w / 2, d / 2, w / 2, -d / 2, 0, h, c, [1, 0], 2);
  b.wall(-w / 2, -d / 2, -w / 2, d / 2, 0, h, c, [-1, 0], 2);
  b.quad([-w / 2, h, -d / 2], [w / 2, h, -d / 2], [w / 2, h, d / 2], [-w / 2, h, d / 2], shade(c, 0.8), [0, 1, 0]);
  b.box(-w / 2 - 0.05, 0, -d / 2 - 0.05, w / 2 + 0.05, 1, d / 2 + 0.05, ISTRIA, { noTop: true }); // a stone base all round
  const sh = rng() < 0.5 ? col('#3b5a40') : col('#6a3a2c'), DARK = col('#2e2a2a');
  // one face's windows: along a face of length len, with outward axis (nx, nz), at distance off from the centre
  const face = (len, off, nx, nz, door, balcony) => {
    const nw = Math.max(1, Math.floor(len / 3.6));
    // (local box from along-face coordinate a, height y0..y1, depth out from the wall)
    const put = (a0, a1, y0, y1, out0, out1, color) => {
      if (nz) { const z0 = nz * (off + out0), z1 = nz * (off + out1); b.box(a0, y0, Math.min(z0, z1), a1, y1, Math.max(z0, z1), color, { noTop: true }); }
      else { const x0 = nx * (off + out0), x1 = nx * (off + out1); b.box(Math.min(x0, x1), y0, a0, Math.max(x0, x1), y1, a1, color, { noTop: true }); }
    };
    for (let f = 0; f < floors; f++) {
      const y0 = 1 + f * fh;
      for (let k = 0; k < nw; k++) {
        const a = -len / 2 + (k + 0.5) * (len / nw);
        if (f === 0) {
          if (door && k === Math.floor(nw / 2)) put(a - 1, a + 1, 0, 2.9, 0, 0.16, col('#4a3a2c'));
          else if (door === 'shop' && k % 2) { put(a - 1.3, a + 1.3, 0.2, 2.8, 0, 0.16, DARK); put(a - 1.5, a + 1.5, 2.8, 3.1, 0, 1.2, shade(c, 0.7)); }
          else put(a - 0.55, a + 0.55, y0 + 0.4, y0 + 2, 0, 0.16, col('#3a3230'));
          continue;
        }
        put(a - 0.55, a + 0.55, y0 + 0.5, y0 + 2.4, 0, 0.16, DARK);
        put(a - 1.05, a - 0.6, y0 + 0.5, y0 + 2.4, 0, 0.2, sh);
        put(a + 0.6, a + 1.05, y0 + 0.5, y0 + 2.4, 0, 0.2, sh);
        put(a - 0.7, a + 0.7, y0 + 0.38, y0 + 0.5, 0, 0.32, ISTRIA);
      }
      if (balcony && f === 1) put(-len / 4, len / 4, 1 + fh, 1.25 + fh, 0, 1, ISTRIA);
    }
  };
  face(w, d / 2, 0, 1, true, rng() < 0.6);
  face(w, d / 2, 0, -1, 'shop', false);
  face(d, w / 2, 1, 0, false, false);
  face(d, w / 2, -1, 0, false, false);
  b.box(-w / 2 - 0.3, h - 0.4, -d / 2 - 0.3, w / 2 + 0.3, h, d / 2 + 0.3, ISTRIA); // the cornice
  // a hipped roof of tiles
  const rw = w / 2 + 0.5, rd = d / 2 + 0.5, rh = Math.min(w, d) * 0.22, ridge = Math.max(0.5, rw - rd);
  b.quad([-rw, h, rd], [rw, h, rd], [ridge, h + rh, 0], [-ridge, h + rh, 0], TILES, [0, rd, rh]);
  b.quad([rw, h, -rd], [-rw, h, -rd], [-ridge, h + rh, 0], [ridge, h + rh, 0], shade(TILES, 0.9), [0, rd, -rh]);
  for (const sx of [-1, 1]) b.tri([sx * rw, h, -rd * sx], [sx * rw, h, rd * sx], [sx * ridge, h + rh, 0], shade(TILES, 0.82), [sx, 1, 0]);
  if (rng() < 0.7) { const cx = (rng() - 0.5) * w * 0.6; b.box(cx - 0.5, h, -0.5, cx + 0.5, h + rh + 1.6, 0.5, shade(c, 0.85)); b.box(cx - 0.8, h + rh + 1.6, -0.8, cx + 0.8, h + rh + 2.1, 0.8, TILES); }
}

/** a church front with a dome behind and a bell tower beside, front at +z */
function church(b, out, place) {
  const c = col('#efe6d4');
  b.box(-11, 0, -20, 11, 17, 6, c, { top: shade(c, 0.85) });
  b.box(-12, 0, 5, 12, 1.2, 7, ISTRIA);
  for (const x of [-9, -3.2, 3.2, 9]) b.box(x - 0.8, 1.2, 6, x + 0.8, 14.5, 6.9, ISTRIA, { noTop: true }); // pilasters
  b.box(-12, 14.5, 5.6, 12, 16, 7.2, ISTRIA);
  b.tri([-12, 16, 7], [12, 16, 7], [0, 22, 7], ISTRIA, [0, 0, 1]); // the pediment
  b.quad([-12.4, 16, 7.2], [12.4, 16, 7.2], [12.4, 16, -20], [-12.4, 16, -20], TILES, [0, 1, 0]);
  b.quad([-12.4, 16, 7.2], [0, 22.2, 7.2], [0, 22.2, -20], [-12.4, 16, -20], TILES, [-1, 2, 0]);
  b.quad([0, 22.2, 7.2], [12.4, 16, 7.2], [12.4, 16, -20], [0, 22.2, -20], shade(TILES, 0.9), [1, 2, 0]);
  b.box(-1.8, 1.2, 6.9, 1.8, 6.5, 7, col('#4a3a2c'), { noTop: true });
  b.cyl(0, 6.9, 9, 10.2, 2, 2, 12, col('#4a4036'), { noTop: true }); // a rose window
  // the drum and dome over the crossing
  b.cyl(0, -10, 16, 22, 6.4, 6.4, 14, c, { noTop: true });
  b.cyl(0, -10, 22, 22.6, 7, 7, 14, ISTRIA, { noTop: true });
  b.dome(0, -10, 22.6, 6.8, col('#7d9a8a'), 14, 5);
  b.cyl(0, -10, 29, 31, 0.9, 0.7, 8, ISTRIA, { noTop: true });
  b.cyl(0, -10, 31, 32.5, 0.1, 0.1, 4, IRON);
  // the campanile
  b.box(13, 0, -8, 19, 34, -2, BRICK, { top: ISTRIA });
  b.box(12.6, 34, -8.4, 19.4, 35, -1.6, ISTRIA);
  for (const [x, z] of [[13.5, -7.5], [18.5, -7.5], [18.5, -2.5], [13.5, -2.5]]) b.box(x - 0.5, 35, z - 0.5, x + 0.5, 40, z + 0.5, ISTRIA, { noTop: true });
  b.box(12.6, 40, -8.4, 19.4, 41, -1.6, ISTRIA);
  b.cyl(16, -5, 41, 49, 3.4, 0.2, 4, col('#7d9a8a'));
  place();
}

function plan(r) {
  const T = [], f = r.f;
  const [ux, uz] = f.dir(1, 0);
  const yawU = Math.atan2(ux, uz);
  const LAY = bridgeLayout(r);
  const yawTo = (fu, fv, tu, tv) => { const [ax, az] = f.grid(fu, fv), [bx, bz] = f.grid(tu, tv); return Math.atan2(bx - ax, bz - az); };

  // --- the two quarters: quay-walled paving, the garden, the palazzi, the church
  for (const sg of [-1, 1]) {
    const U = (d) => sg * (r.L + d); // d m in from the quay
    // the paving, in ~64 m pieces, with white stone bands in a grid (a campo's)
    const n = 4, m = 5;
    for (let a = 0; a < n; a++) for (let b = 0; b < m; b++) {
      const du = (a + 0.5) * (WQ / n), dv = -HQ + (b + 0.5) * ((2 * HQ) / m);
      const [x, z] = f.grid(U(du), dv);
      const hl = WQ / n / 2 + 0.05, hw = HQ / m + 0.05;
      T.push({ x, z, build(out) {
        quaySlab(out.plain, x, z, ux, uz, hl, hw, SLAB, shade(PAVING, (a + b) % 2 ? 1 : 0.96));
        const px = -uz, pz = ux;
        for (let d = -hw + 7; d < hw - 3; d += 14) out.plain.obox(x + px * d, z + pz * d, ux, uz, hl, 0.3, SLAB, SLAB + 0.02, ISTRIA);
      } });
    }
    // the garden courtyard: four parterres of lawn edged with box hedge, gravel walks between, a fountain in the middle
    const gc = (G0 + G1) / 2, gh = (G1 - G0) / 2;
    {
      const [x, z] = f.grid(U(gc), 0);
      T.push({ x, z, build(out) {
        const b = out.plain;
        b.withPlacement(x, SLAB, z, yawU, () => {
          b.box(-GV, 0, -gh, GV, 0.05, gh, GRAVEL);
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
            const x0 = sx * 5, x1 = sx * (GV - 5), z0 = sz * 5, z1 = sz * (gh - 5);
            b.box(Math.min(x0, x1), 0, Math.min(z0, z1), Math.max(x0, x1), 0.3, Math.max(z0, z1), HEDGE, { top: HEDGE });
            b.box(Math.min(x0, x1) + 0.9, 0.3, Math.min(z0, z1) + 0.9, Math.max(x0, x1) - 0.9, 0.32, Math.max(z0, z1) - 0.9, mix(GRASS, HEDGE, 0.15));
            // a flower bed and a clipped cone in each
            const cx = sx * GV / 2, cz = sz * gh / 2;
            b.cyl(cx, cz, 0.3, 0.6, 3.2, 3.2, 10, col('#c8443a'));
            b.cyl(cx, cz, 0.6, 3.6, 1.1, 0.1, 8, HEDGE);
          }
          // the fountain: a round stone basin, water, a column with a bowl, and a jet
          b.cyl(0, 0, 0, 0.9, 5.4, 5.4, 18, ISTRIA, { noTop: true });
          b.cyl(0, 0, 0.7, 0.75, 5.0, 5.0, 18, WATERC);
          b.cyl(0, 0, 0.75, 3.4, 0.6, 0.45, 8, ISTRIA);
          b.cyl(0, 0, 3.4, 3.9, 0.5, 1.8, 10, ISTRIA);
          b.cyl(0, 0, 3.85, 3.9, 1.6, 1.6, 10, WATERC);
          b.cyl(0, 0, 3.9, 5.2, 0.12, 0.02, 6, col('#d8ecf2'));
        });
        out.walkPaths.push({ type: 'line', a: f.grid(U(G0 + 2), 0), b: f.grid(U(G1 - 2), 0), y: SLAB + 0.05 });
        out.walkPaths.push({ type: 'line', a: f.grid(U(gc), -GV + 2), b: f.grid(U(gc), GV - 2), y: SLAB + 0.05 });
        for (const sv of [-1, 1]) out.walkPaths.push({ type: 'line', a: f.grid(U(G0 - 4), sv * (GV + 6)), b: f.grid(U(G1 + 4), sv * (GV + 6)), y: SLAB });
      } });
    }
    // plane trees round the garden, benches and lamps between them
    let k = 0;
    const ring = [];
    for (let du = G0; du <= G1; du += 14) ring.push([du, -GV - 4], [du, GV + 4]);
    for (let dv = -GV + 10; dv <= GV - 10; dv += 14) if (Math.abs(dv) > 10) ring.push([G1 + 4, dv]);
    for (const [du, dv] of ring) {
      const [x, z] = f.grid(U(du), dv), kk = k++;
      T.push({ x, z, build(out) {
        const b = out.plain;
        if (kk % 3 === 2) {
          b.cyl(x, z, SLAB, SLAB + 4.2, 0.09, 0.07, 6, IRON);
          b.box(x - 0.3, SLAB + 4.2, z - 0.3, x + 0.3, SLAB + 4.9, z + 0.3, IRON, { noTop: true });
          out.glow.box(x - 0.22, SLAB + 4.3, z - 0.22, x + 0.22, SLAB + 4.8, z + 0.22, GLOW);
          out.lamps && out.lamps.push({ g: [x, z], y: SLAB + 4.5 });
          return;
        }
        b.cyl(x, z, SLAB, SLAB + 4.6, 0.32, 0.26, 6, col('#9a8a70'));
        b.dome(x, z, SLAB + 3.8, 3.8, mix(col('#6f8a45'), col('#5a7a3a'), hash(kk, r.I, 9921)), 8, 4, 1.15);
        if (kk % 3 === 1) {
          // a bench beside the tree
          const [bx, bz] = f.grid(U(du) + sg * 3, dv);
          b.withPlacement(bx, SLAB, bz, yawU, () => {
            b.box(-0.3, 0, -1.2, 0.3, 0.45, -1, IRON); b.box(-0.3, 0, 1, 0.3, 0.45, 1.2, IRON);
            b.box(-0.35, 0.45, -1.3, 0.35, 0.55, 1.3, col('#7a5a3a'));
          });
        }
        out.obstacles.push({ g: [x, z], r: 0.6 });
      } });
    }
    // a pair of tall columns with gilt balls where the bridge comes down onto the paving
    for (const sv of [-1, 1]) {
      const [x, z] = f.grid(U(30), sv * (BW + 5));
      T.push({ x, z, build(out) {
        const b = out.plain;
        b.box(x - 1.6, SLAB, z - 1.6, x + 1.6, SLAB + 2.2, z + 1.6, ISTRIA);
        b.cyl(x, z, SLAB + 2.2, SLAB + 13, 0.85, 0.7, 12, col('#cfc6b4'), { noTop: true });
        b.box(x - 1.1, SLAB + 13, z - 1.1, x + 1.1, SLAB + 13.8, z + 1.1, ISTRIA);
        b.dome(x, z, SLAB + 13.8, 0.9, col('#d8b04a'), 8, 4);
        b.cyl(x, z, SLAB + 13.8 - 0.01, SLAB + 13.8, 0.9, 0.9, 8, col('#d8b04a'), { noTop: true });
        out.obstacles.push({ g: [x, z], r: 1.8 });
      } });
    }
    // the palazzi, in back-to-back pairs of rows with a lane between: the inner rows face the garden and its
    // campo, the outer rows face the water, so the quarter has a front on every side; a row on the quay
    // either side of the bridge's foot; the church in the middle of the inner back row
    const rng = rngFor(r, sg > 0 ? 400 : 500);
    const houses = [];
    const row = (fixed, from, to, alongV, d, face, skip) => {
      for (let p = from; p < to;) {
        const w = 15 + rng() * 10;
        if (p + w > to + 4) break;
        const mid = p + w / 2;
        if (!(skip && skip(mid, w))) houses.push(alongV ? { du: fixed, dv: mid, w, d, face } : { du: mid, dv: fixed, w, d, face });
        p += w + 0.2;
      }
    };
    row(WQ - 12, -HQ + 12, HQ - 12, true, 16, [1, 0]); // the outer back row, facing out over the water
    row(WQ - 46, -HQ + 50, HQ - 50, true, 16, [-1, 0], (mid, w) => Math.abs(mid) < 20 + w / 2); // the inner back row
    houses.push({ church: true, du: WQ - 62, dv: 0 });
    for (const sv of [-1, 1]) {
      row(sv * (HQ - 12), 22, WQ - 26, false, 16, [0, sv]); // outer side rows, facing out
      row(sv * (HQ - 46), G0, WQ - 64, false, 16, [0, -sv]); // inner side rows, facing the campo
      // the quay rows by the bridge's foot, facing the water it crosses
      // (the last house takes whatever room is left up to the corner, so the corner is built up)
      for (let p = GV + 16; HQ - 20 - p >= 12;) {
        let w = 18 + rng() * 10;
        if (p + w > HQ - 20 - 12) w = HQ - 20 - p;
        houses.push({ du: 12, dv: sv * (p + w / 2), w, d: 16, face: [-1, 0] });
        p += w + 0.2;
      }
    }
    for (const hs of houses) {
      const [x, z] = f.grid(U(hs.du), hs.dv);
      if (hs.church) {
        const yaw = yawTo(U(hs.du), 0, U(0), 0);
        T.push({ x, z, build(out) { const b = out.plain; b.withPlacement(x, SLAB, z, yaw, () => church(b, out, () => {})); out.obstacles.push({ g: [x, z], r: 14 }); } });
        continue;
      }
      const yaw = yawTo(U(hs.du), hs.dv, U(hs.du) + sg * hs.face[0], hs.dv + hs.face[1]);
      const c = HOUSES[Math.floor(rng() * HOUSES.length)], h = 11 + Math.floor(rng() * 4) * 3.4, seed = rng() * 1e9;
      T.push({ x, z, build(out) {
        const b = out.plain, rr = rngFor(r, Math.floor(seed) % 100000);
        b.withPlacement(x, SLAB, z, yaw, () => palazzo(b, hs.w, hs.d, h, c, rr));
      } });
    }
    // bollards round every quay, and lanterns on the outer ones (the fondamenta in front of the outer rows)
    const edge = [];
    for (let dv = -HQ + 10; dv < HQ - 8; dv += 12) if (Math.abs(dv) > BW + 10) edge.push([1.2, dv]);
    for (let dv = -HQ + 10; dv < HQ - 8; dv += 12) edge.push([WQ - 1.2, dv]);
    for (const sv of [-1, 1]) for (let du = 10; du < WQ - 8; du += 12) edge.push([du, sv * (HQ - 1.2)]);
    edge.forEach(([du, dv], i) => {
      const [x, z] = f.grid(U(du), dv);
      T.push({ x, z, build(out) {
        out.plain.cyl(x, z, SLAB, SLAB + 0.7, 0.24, 0.2, 8, IRON, { top: col('#1c1c1c') });
        if (i % 4 === 2) {
          // a lantern a step in from the edge
          const [lx, lz] = f.grid(U(du < 2 ? 3 : du > WQ - 2 ? du - 1.8 : du), Math.abs(dv) > HQ - 2 ? dv - Math.sign(dv) * 1.8 : dv);
          out.plain.cyl(lx, lz, SLAB, SLAB + 4.2, 0.09, 0.07, 6, IRON);
          out.plain.box(lx - 0.3, SLAB + 4.2, lz - 0.3, lx + 0.3, SLAB + 4.9, lz + 0.3, IRON, { noTop: true });
          out.glow.box(lx - 0.22, SLAB + 4.3, lz - 0.22, lx + 0.22, SLAB + 4.8, lz + 0.22, GLOW);
        }
      } });
    });
    // people strolling the outer fondamenta: one long walk along each outer quay (split in two, each half
    // filed in its own part of the quay), so they spread out along it instead of bunching
    const strolls = [[[WQ - 5, -HQ + 8], [WQ - 5, 0]], [[WQ - 5, 0], [WQ - 5, HQ - 8]]];
    for (const sv of [-1, 1]) strolls.push([[8, sv * (HQ - 5)], [WQ / 2, sv * (HQ - 5)]], [[WQ / 2, sv * (HQ - 5)], [WQ - 8, sv * (HQ - 5)]]);
    for (const [[au, av], [bu, bv]] of strolls) {
      const [x, z] = f.grid(U((au + bu) / 2), (av + bv) / 2);
      T.push({ x, z, build(out) { out.walkPaths.push({ type: 'line', a: f.grid(U(au), av), b: f.grid(U(bu), bv), y: SLAB }); } });
    }
  }

  // --- the bridge. Arch spans: each its arch, spandrels, deck and parapets. The suspended span: an iron
  // girder deck with railings on hangers. Piers with refuges (a statue or a lantern) over the cutwaters;
  // two stone towers with an arched portal over the deck, copper caps and gilt balls; iron chains over them
  const stone = col('#ddd2bb'), CHAIN = col('#2a2a2c'), GIRDER = col('#3a4a44');
  const Ya = (u) => deckY(r, u);
  // the deck, string course and parapets (stone) or railings (iron) between local z0 and z1 about uc
  const deck = (b, uc, z0, z1, iron) => {
    const m = Math.max(4, Math.round((z1 - z0) / 8)), w = BW + 0.4;
    for (let q = 0; q < m; q++) {
      const za = z0 + (q / m) * (z1 - z0), zb = z0 + ((q + 1) / m) * (z1 - z0), ya = Ya(uc + za), yb = Ya(uc + zb);
      b.quad([-w, ya, za], [-w, yb, zb], [w, yb, zb], [w, ya, za], PAVING, [0, 1, 0]);
      for (const sx of [-1, 1]) {
        if (iron) {
          // a riveted iron girder along the edge, and a railing of posts and two rails
          b.quad([sx * (w + 0.2), ya - 1.8, za], [sx * (w + 0.2), yb - 1.8, zb], [sx * (w + 0.2), yb + 0.1, zb], [sx * (w + 0.2), ya + 0.1, za], GIRDER, [sx, 0, 0]);
          b.quad([sx * (w + 0.2), ya - 1.8, za], [sx * (w + 0.2), yb - 1.8, zb], [-sx * (w + 0.2), yb - 1.8, zb], [-sx * (w + 0.2), ya - 1.8, za], shade(GIRDER, 0.7), [0, -1, 0]);
          for (const yy of [0.55, 1.1]) b.rod([sx * w, ya + yy, za], [sx * w, yb + yy, zb], 0.05, IRON);
          b.rod([sx * w, ya, za], [sx * w, ya + 1.15, za], 0.045, IRON);
          continue;
        }
        b.quad([sx * (w + 0.1), ya - 1.2, za], [sx * (w + 0.1), yb - 1.2, zb], [sx * (w + 0.1), yb - 0.8, zb], [sx * (w + 0.1), ya - 0.8, za], ISTRIA, [sx, 0, 0]);
        b.quad([sx * w, ya - 1.0, za], [sx * w, yb - 1.0, zb], [sx * w, yb, zb], [sx * w, ya, za], stone, [sx, 0, 0]);
        for (const [o, nn] of [[0.3, sx], [-0.3, -sx]]) b.quad([sx * w + o, ya, za], [sx * w + o, yb, zb], [sx * w + o, yb + 1.1, zb], [sx * w + o, ya + 1.1, za], o > 0 === sx > 0 ? stone : shade(stone, 0.92), [nn, 0, 0]);
        b.quad([sx * w - 0.38, ya + 1.1, za], [sx * w + 0.38, ya + 1.1, za], [sx * w + 0.38, yb + 1.1, zb], [sx * w - 0.38, yb + 1.1, zb], ISTRIA, [0, 1, 0]);
      }
    }
  };
  for (const sp of LAY.spans) {
    const uc = (sp.ua + sp.ub) / 2, SL = sp.ub - sp.ua;
    const [x, z] = f.grid(uc, 0);
    T.push({ x, z, build(out) {
      const b = out.plain;
      b.withPlacement(x, 0, z, yawU, () => {
        if (sp.main) { for (const sg of [-1, 1]) deck(b, uc, sg > 0 ? LEAF : -SL / 2, sg > 0 ? SL / 2 : -LEAF, true); return; }
        // a round stone arch springing near the water, brick soffit, Istrian ring, stone spandrels
        const m = 18, spring = 1.0, crown = Ya(uc) - 2.2;
        const z0 = -SL / 2 + (sp.ua <= -r.L + 0.1 ? 0 : 2.4), z1 = SL / 2 - (sp.ub >= r.L - 0.1 ? 0 : 2.4);
        const soff = (t, u) => Math.min(Ya(u) - 1.4, spring + (crown - spring) * Math.sqrt(Math.max(0, Math.sin(t * Math.PI))));
        for (let q = 0; q < m; q++) {
          const za = z0 + (q / m) * (z1 - z0), zb = z0 + ((q + 1) / m) * (z1 - z0);
          const ya = soff(q / m, uc + za), yb = soff((q + 1) / m, uc + zb), da = Ya(uc + za) - 1.0, db = Ya(uc + zb) - 1.0;
          for (const sx of [-1, 1]) {
            b.quad([sx * BW, ya, za], [sx * BW, yb, zb], [sx * BW, db, zb], [sx * BW, da, za], stone, [sx, 0, 0]);
            b.quad([sx * (BW + 0.12), ya, za], [sx * (BW + 0.12), yb, zb], [sx * (BW + 0.12), Math.min(db, yb + 0.9), zb], [sx * (BW + 0.12), Math.min(da, ya + 0.9), za], ISTRIA, [sx, 0, 0]);
          }
          b.quad([-BW, ya, za], [BW, ya, za], [BW, yb, zb], [-BW, yb, zb], shade(BRICK, 0.85), [0, -1, 0]);
        }
        deck(b, uc, -SL / 2, SL / 2, false);
      });
      // people walking over: the deck as a path that climbs and falls with it
      // (on the span that opens, up to the leaves on either side: over them they go when the keeper lets them)
      for (const [ua, ub] of sp.main ? [[sp.ua, -LEAF - 5], [LEAF + 5, sp.ub]] : [[sp.ua, sp.ub]]) {
        const pts = [];
        for (let q = 0; q <= 10; q++) { const u = ua + (q / 10) * (ub - ua), [gx, gz] = f.grid(u, 0); pts.push([gx, gz, deckY(r, u)]); }
        out.walkPaths.push({ type: 'poly', pts, w: BW - 1.2 });
      }
    } });
  }
  // the supports
  LAY.sup.forEach((p, i) => {
    const [x, z] = f.grid(p.u, 0), yp = Ya(p.u);
    T.push({ x, z, build(out) {
      const b = out.plain;
      b.withPlacement(x, 0, z, yawU, () => {
        if (!p.tower) {
          // a pier: cutwaters up to a refuge jutting out over each side, a statue or a lantern in it
          b.box(-BW - 1, -1.5, -2.4, BW + 1, yp - 1, 2.4, stone);
          for (const sx of [-1, 1]) {
            b.quad([sx * (BW + 1), -1.5, -2.4], [sx * (BW + 3.4), -1.5, 0], [sx * (BW + 3.4), yp - 3, 0], [sx * (BW + 1), yp - 3, -2.4], stone, [sx, 0, -1]);
            b.quad([sx * (BW + 3.4), -1.5, 0], [sx * (BW + 1), -1.5, 2.4], [sx * (BW + 1), yp - 3, 2.4], [sx * (BW + 3.4), yp - 3, 0], shade(stone, 0.93), [sx, 0, 1]);
            b.box(sx > 0 ? BW + 0.4 : -BW - 3.6, yp - 3, -2.6, sx > 0 ? BW + 3.6 : -BW - 0.4, yp, 2.6, stone, { top: PAVING });
            b.box(sx > 0 ? BW + 3.3 : -BW - 3.7, yp, -2.6, sx > 0 ? BW + 3.7 : -BW - 3.3, yp + 1.1, 2.6, stone, { top: ISTRIA });
            for (const e of [-1, 1]) b.box(sx > 0 ? BW + 0.4 : -BW - 3.7, yp, e * 2.6 - 0.2, sx > 0 ? BW + 3.7 : -BW - 0.4, yp + 1.1, e * 2.6 + 0.2, stone, { top: ISTRIA });
            const cx = sx * (BW + 2.1);
            if ((i + (sx > 0 ? 0 : 1)) % 2 === 0) {
              b.box(cx - 0.8, yp, -0.8, cx + 0.8, yp + 1.8, 0.8, ISTRIA);
              b.cyl(cx, 0, yp + 1.8, yp + 3.6, 0.45, 0.35, 8, BRONZE);
              b.box(cx - 0.55, yp + 3.0, -0.2, cx + 0.55, yp + 3.6, 0.2, BRONZE);
              b.dome(cx, 0, yp + 3.6, 0.32, BRONZE, 6, 3);
            } else {
              b.cyl(cx, 0, yp, yp + 4.8, 0.1, 0.08, 6, IRON);
              b.box(cx - 0.35, yp + 4.8, -0.35, cx + 0.35, yp + 5.6, 0.35, IRON, { noTop: true });
            }
          }
          return;
        }
        // a tower: two square stone legs either side of the deck on a plinth with cutwaters, joined over the
        // deck by an arched portal and at the top by a cornice; copper caps and gilt balls; the chains' saddles
        const TT = LAY.T, lx = BW + 2.2, lw = 1.9;
        b.box(-lx - lw - 1, -1.5, -4, lx + lw + 1, 2.2, 4, stone, { top: ISTRIA });
        for (const sx of [-1, 1]) {
          b.quad([sx * (lx + lw + 1), -1.5, -4], [sx * (lx + lw + 4), -1.5, 0], [sx * (lx + lw + 4), 2.2, 0], [sx * (lx + lw + 1), 2.2, -4], stone, [sx, 0, -1]);
          b.quad([sx * (lx + lw + 4), -1.5, 0], [sx * (lx + lw + 1), -1.5, 4], [sx * (lx + lw + 1), 2.2, 4], [sx * (lx + lw + 4), 2.2, 0], shade(stone, 0.93), [sx, 0, 1]);
          const c = sx * lx;
          b.box(c - lw, 2.2, -lw, c + lw, TT, lw, stone, { top: ISTRIA });
          // bands of white stone, a tall niche on each face
          for (let y = 6; y < TT - 2; y += 9) b.box(c - lw - 0.12, y, -lw - 0.12, c + lw + 0.12, y + 0.6, lw + 0.12, ISTRIA, { noTop: true });
          for (const sz of [-1, 1]) b.box(c - 0.7, yp + 14, sz * lw - 0.06, c + 0.7, yp + 21, sz * lw + 0.06, col('#4a4036'), { noTop: true });
          b.box(c - lw - 0.4, TT, -lw - 0.4, c + lw + 0.4, TT + 1, lw + 0.4, ISTRIA);
          b.cyl(c, 0, TT + 1, TT + 5.5, lw * 1.25, 0.25, 4, col('#7d9a8a'));
          b.dome(c, 0, TT + 5.4, 0.5, col('#d8b04a'), 8, 4);
          b.box(c - 0.8, TT - 0.6, -0.8, c + 0.8, TT + 0.3, 0.8, CHAIN); // the saddle
        }
        // the portal: a round arch spanning the deck, and a cornice beam at the top between the legs
        const yA = yp + 9, yB = yp + 13.5, m = 12;
        for (let q = 0; q < m; q++) {
          const xa = -lx + lw + (q / m) * 2 * (lx - lw), xb = -lx + lw + ((q + 1) / m) * 2 * (lx - lw), t = (q + 0.5) / m;
          b.box(xa, yA + 3 * Math.sin(t * Math.PI), -1.4, xb, yB, 1.4, stone, { bottom: true, noTop: true });
        }
        b.box(-lx + lw, yB, -1.6, lx - lw, yB + 0.8, 1.6, ISTRIA);
        b.box(-lx + lw, TT - 4, -1.2, lx - lw, TT - 1.5, 1.2, stone, { bottom: true, top: ISTRIA });
      });
      out.obstacles.push({ g: [x, z], r: 0.1 });
    } });
    // lanterns in the refuges
    if (!p.tower) for (const sx of [-1, 1]) if ((i + (sx > 0 ? 0 : 1)) % 2 === 1) {
      const [lx, lz] = f.grid(p.u, sx * (BW + 2.1));
      T.push({ x: lx, z: lz, build(out) { out.glow.box(lx - 0.25, yp + 4.9, lz - 0.25, lx + 0.25, yp + 5.5, lz + 0.25, GLOW); } });
    }
  });
  // the chains: over the towers and down in a curve to the hinges of the opening leaves, and to anchor blocks on the
  // deck beyond each tower; hangers every 6 m carry the suspended deck. Built in short pieces (each its cell)
  {
    const towers = LAY.sup.filter((p) => p.tower).map((p) => p.u).sort((a, b) => a - b);
    const ut = towers[1], TT = LAY.T - 0.2, low = Ya(LEAF) + 1.4, cx = BW + 2.2;
    const chainY = (u) => {
      const a = Math.abs(u);
      if (a <= ut) return low + (TT - low) * (Math.max(0, a - LEAF) / (ut - LEAF)) ** 2; // (down to the deck at the leaves' hinges, so nothing hangs over the opening)
      const ua = ut + 70; // the back span, straight down to the anchor on the deck
      return TT + (Ya(ua) + 1.2 - TT) * Math.min(1, (a - ut) / (ua - ut));
    };
    const ends = ut + 70;
    const pieces = [];
    for (let a = LEAF; a < ends - 0.1; a += 12) { const c = Math.min(ends, a + 12); pieces.push([-c, -a], [a, c]); }
    for (const [u0, u1] of pieces) {
      const um = (u0 + u1) / 2, [x, z] = f.grid(um, 0);
      T.push({ x, z, build(out) {
        const b = out.plain;
        for (const sx of [-1, 1]) {
          const st = 6, segs = Math.round((u1 - u0) / 3);
          for (let q = 0; q < segs; q++) {
            const ua = u0 + (q / segs) * (u1 - u0), ub = u0 + ((q + 1) / segs) * (u1 - u0);
            const off = (u) => (Math.abs(u) > ut ? BW + 0.9 + (cx - BW - 0.9) * Math.max(0, 1 - (Math.abs(u) - ut) / 70) : cx);
            const [ax, az] = f.grid(ua, sx * off(ua)), [bx, bz] = f.grid(ub, sx * off(ub));
            b.rod([ax, chainY(ua), az], [bx, chainY(ub), bz], 0.32, CHAIN);
          }
          // hangers in the main span
          for (let u = Math.ceil(u0 / st) * st; u < u1; u += st) {
            if (Math.abs(u) >= ut - 3) continue;
            const [hx, hz] = f.grid(u, sx * (BW + 0.6)), [tx, tz] = f.grid(u, sx * cx);
            b.rod([hx, Ya(u) + 0.1, hz], [tx, chainY(u), tz], 0.06, CHAIN);
          }
        }
      } });
    }
    // anchor blocks where the chains come down, with a lantern on each
    for (const sg of [-1, 1]) for (const sx of [-1, 1]) {
      const ua = sg * ends, [x, z] = f.grid(ua, sx * (BW + 0.9)), y = Ya(ua);
      T.push({ x, z, build(out) {
        out.plain.box(x - 1.3, y - 0.2, z - 1.3, x + 1.3, y + 2.4, z + 1.3, ISTRIA, { top: stone });
        out.plain.cyl(x, z, y + 2.4, y + 4.6, 0.12, 0.09, 6, IRON);
        out.glow.box(x - 0.25, y + 4.6, z - 0.25, x + 0.25, y + 5.2, z + 0.25, GLOW);
      } });
    }
  }
  // the ramps on the land, from the quay to where the bridge comes down onto the paving
  for (const sg of [-1, 1]) {
    const um = sg * (r.L + 13);
    const [x, z] = f.grid(um, 0);
    T.push({ x, z, build(out) {
      const b = out.plain, w = BW + 0.4;
      b.withPlacement(x, 0, z, yawU, () => {
        for (let q = 0; q < 6; q++) {
          const za = -13 + (q / 6) * 26, zb = -13 + ((q + 1) / 6) * 26, ya = deckY(r, um + za), yb = deckY(r, um + zb);
          b.quad([-w, ya, za], [-w, yb, zb], [w, yb, zb], [w, ya, za], PAVING, [0, 1, 0]);
          for (const sx of [-1, 1]) {
            b.quad([sx * w, SLAB - 0.1, za], [sx * w, SLAB - 0.1, zb], [sx * w, yb, zb], [sx * w, ya, za], stone, [sx, 0, 0]);
            for (const [o, nn] of [[0.3, sx], [-0.3, -sx]]) b.quad([sx * w + o, ya, za], [sx * w + o, yb, zb], [sx * w + o, yb + 1.1, zb], [sx * w + o, ya + 1.1, za], o > 0 === sx > 0 ? stone : shade(stone, 0.92), [nn, 0, 0]);
            b.quad([sx * w - 0.38, ya + 1.1, za], [sx * w + 0.38, ya + 1.1, za], [sx * w + 0.38, yb + 1.1, zb], [sx * w - 0.38, yb + 1.1, zb], ISTRIA, [0, 1, 0]);
          }
        }
        // a newel post at the foot of each parapet
        const zf = sg * 13;
        for (const sx of [-1, 1]) b.box(sx * w - 0.55, SLAB, zf - 0.55, sx * w + 0.55, SLAB + 2.2, zf + 0.55, ISTRIA);
      });
      const pts = [];
      for (let q = 0; q <= 6; q++) { const u = sg * r.L + sg * (q / 6) * 26, [gx, gz] = f.grid(u, 0); pts.push([gx, gz, deckY(r, u)]); }
      out.walkPaths.push({ type: 'poly', pts, w: BW - 1.2 });
    } });
  }
  return T;
}

/** the map: the bridge's deck, and each quarter's garden, fountain and church */
function mapShapes(r) {
  const f = r.f, P = (u, v) => f.grid(u, v), out = [];
  const rect = (u0, u1, v0, v1) => [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)];
  out.push({ poly: rect(-r.E, r.E, -BW - 0.4, BW + 0.4), fill: '#e6dcc6', stroke: '#8a7a62' });
  for (const p of bridgeLayout(r).sup) {
    if (p.tower) { for (const sv of [-1, 1]) out.push({ poly: rect(p.u - 2, p.u + 2, sv * (BW + 0.3), sv * (BW + 4.1)), fill: '#b8ab92', stroke: '#6a5a44' }); continue; }
    for (const sv of [-1, 1]) out.push({ poly: rect(p.u - 2.6, p.u + 2.6, sv * (BW + 0.4), sv * (BW + 3.6)), fill: '#e6dcc6' });
  }
  for (const sg of [-1, 1]) {
    const U = (d) => sg * (r.L + d);
    const a = Math.min(U(G0), U(G1)), b = Math.max(U(G0), U(G1));
    out.push({ poly: rect(a, b, -GV, GV), fill: '#d9cba6' });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const c = (U(G0) + U(G1)) / 2, gh = (G1 - G0) / 2;
      const u0 = c + sz * 5, u1 = c + sz * (gh - 5), v0 = sx * 5, v1 = sx * (GV - 5);
      out.push({ poly: rect(Math.min(u0, u1), Math.max(u0, u1), Math.min(v0, v1), Math.max(v0, v1)), fill: '#7d9a4e' });
    }
    const c = (U(G0) + U(G1)) / 2, ring = [];
    for (let q = 0; q < 12; q++) { const t = (q / 12) * Math.PI * 2; ring.push(P(c + Math.cos(t) * 5.4, Math.sin(t) * 5.4)); }
    out.push({ poly: ring, fill: '#6d9fb3', stroke: '#e9e1cf' });
    out.push({ poly: rect(Math.min(U(WQ - 90), U(WQ - 55)), Math.max(U(WQ - 90), U(WQ - 55)), -12, 12), fill: '#cdbfa6', stroke: '#8a7a62' });
  }
  return out;
}
