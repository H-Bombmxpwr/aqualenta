// The walled shipyard (after the Arsenale): a great rectangle of brick walls
// and long gabled sheds (tese) round an inner basin, entered from the lagoon
// through a water gate between two crenellated towers. Inside: hulls on the
// slipways in their ribs, a dry dock, a tall crane, and a big ship fitting out
// at the quay.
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
function ship(r, u, v) {
  // the ship fitting out, along the inner quay on the +v side
  return boxSdf(u - r.shipU, v - (r.B - T - 9), 26, 5.5);
}
function sdf(r, gx, gz) {
  const [u, v] = r.f.local(gx, gz);
  return Math.min(shape(r, u, v), ship(r, u, v));
}

export default {
  kind: 'arsenale', type: 'lagoon', label: 'Walled shipyard', group: 'Shores',
  names: ['Arsenale Vecchio', 'Arsenale Novissimo', 'Darsena Grande', 'Arsenale di San Pietro', 'Cantiere della Tana', 'Arsenale del Leone'],
  size: (h) => { const A = 270 + h(3) * 60, B = 190 + h(4) * 40; return { ext: Math.hypot(A, B) + 320 }; },
  make(r) {
    r.A = 270 + r.h(3) * 60; r.B = 190 + r.h(4) * 40;
    r.f = frame(r.cx, r.cz, r.yaw);
    r.dock = (r.h(5) - 0.5) * (r.B - T) * 0.8;
    r.shipU = (r.h(6) - 0.5) * (r.A - T) * 0.6;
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
  // hulls on the slipways along the -v quay: keel, stem, ribs
  for (let k = 0; k < 4; k++) {
    const u = -A + T + 60 + k * 55;
    const [x, z] = f.grid(u, -B + T + 14);
    S.push({ x, z, build(out) {
      const b = out.plain, rr = rngFor(r, 20 + k), Lh = 30 + rr() * 10, done = rr();
      b.withPlacement(x, 0, z, yawV, () => {
        b.box(-0.3, -0.5, -Lh / 2, 0.3, 0.9, Lh / 2, WOOD_DARK); // keel on the slip
        for (let a = -Lh / 2 + 2; a < Lh / 2 - 1; a += 1.8) {
          const w = 3.6 * Math.sqrt(Math.max(0.1, 1 - (a / (Lh / 2)) ** 2));
          for (const sg of [-1, 1]) b.rod([0, 0.6, a], [sg * w, 3.8, a], 0.12, RIB);
          if (done > 0.5 && a < 0) for (const sg of [-1, 1]) b.quad([sg * w * 0.5, 2.2, a], [sg * w * 0.5, 2.2, a + 1.8], [sg * w, 3.8, a + 1.8], [sg * w, 3.8, a], HULL, [sg, 0.3, 0]);
        }
        b.rod([0, 0.6, Lh / 2 - 1], [0, 6.5, Lh / 2 + 2], 0.25, WOOD_DARK); // the stem
      });
      out.obstacles.push({ g: [x, z], r: 4 });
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
  // the ship fitting out: a black hull, three masts, no sails yet
  {
    const [x, z] = f.grid(r.shipU, B - T - 9);
    S.push({ x, z, build(out) {
      const b = out.plain;
      b.withPlacement(x, 0, z, yawU, () => {
        b.box(-5, -1.5, -26, 5, 4.2, 26, col('#23201e'), { top: col('#8a6a48') });
        b.box(-5.05, 2.6, -26.05, 5.05, 3.0, 26.05, col('#d9c07a'), { noTop: true });
        b.box(-4.5, 4.2, -25, 4.5, 6.4, -16, col('#5e4430'));
        for (const [z2, H] of [[-12, 30], [4, 34], [17, 26]]) {
          b.cyl(0, z2, 4.2, H, 0.45, 0.3, 6, WOOD_DARK);
          b.rod([-6, H * 0.6, z2], [6, H * 0.6, z2], 0.18, WOOD_DARK);
          b.rod([-5, H * 0.85, z2], [5, H * 0.85, z2], 0.14, WOOD_DARK);
        }
        b.rod([0, 4.5, 26], [0, 12, 36], 0.25, WOOD_DARK); // bowsprit
      });
    } });
  }
  return S;
}
