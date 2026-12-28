// Which lions there are and where each stands: a pure function of the seed and the start, so a world always hides
// them in the same places (tests/unit/places.test.mjs holds every one to its spot).
import { S, slab, toWorld, toGrid, SLAB_TOP, edgeHW, sdfWorld } from '../../world/layout.js';
import { fondamenta, bridgeOnEdge, campoSide, grandPiazzaAt, squeroSide } from '../../world/cell/plan.js';
import { hash } from '../../core/rng.js';
import { islandAt, islandHeight, G as IG } from '../../world/islandLayout.js';
import { regionSpots, KINDS as REGIONS } from '../../world/regions/index.js';
import { seabedDepth } from '../../world/below/seabed.js';
import { RAFT_R, COLUMN_H } from './models.js';

const NRM = [[-1, 0], [1, 0], [0, -1], [0, 1]];

/** the bronze lions, the same in every world: one for each kind of region, moored off the nearest of its kind, then
 *  three that need a particular boat. (New ones go on the end: older saves that kept only a count still mean the same) */
export const CORE = [
  { id: 'marsh', name: 'Salt-marsh lion', region: 'marsh' },
  { id: 'glassworks', name: 'Glassworks lion', region: 'glassworks' },
  { id: 'fishingTown', name: 'Fishing-town lion', region: 'fishingTown' },
  { id: 'paintedVillage', name: 'Painted-village lion', region: 'paintedVillage' },
  { id: 'lido', name: 'Beach lion', region: 'lido' },
  { id: 'arsenale', name: 'Shipyard lion', region: 'arsenale', how: 'aboard a little gilded boat in the flooded hold of the giant old ship in the nearest walled shipyard: steer in through the breach in its side' },
  { id: 'ruins', name: 'Ruins lion', region: 'ruins' },
  { id: 'fishFarms', name: 'Fish-farm lion', region: 'fishFarms' },
  { id: 'port', name: 'Harbour lion', region: 'port' },
  { id: 'riverLocks', name: 'River-lock lion', region: 'riverLocks' },
  { id: 'island', name: 'Hillside lion', need: 'duck', how: 'up on an island’s slope near the city: only a boat that can drive ashore reaches it' },
  { id: 'column', name: 'Column lion', need: 'seaplane', how: 'atop a tall column over the city’s rooftops: fly low past it in the seaplane' },
  { id: 'rio', name: 'Canal lion', need: 'gondola', how: 'up the narrowest canal near the start: it shows itself only to a gondolier' },
  { id: 'grandBridge', name: 'Bridge lion', region: 'grandBridge' },
  { id: 'deepTrench', name: 'Trench lion', region: 'deepTrench', need: 'minisub', how: 'at the bottom of the nearest deep trench, 70 m down by its diving station’s anchor: dive to it in a submarine' },
  { id: 'seaFortress', name: 'Fortress lion', region: 'seaFortress', how: 'aboard a little gilded boat in the inner harbour of the nearest sea fortress: in through the water gate between its towers' },
  { id: 'oreDock', name: 'Ore-dock lion', region: 'oreDock' },
];
for (const c of CORE) if (c.region && !c.how) c.how = `aboard a little gilded boat moored off the nearest ${REGIONS[c.region].label.toLowerCase()}`;
export const N_LIONS = CORE.length;

const SILVER_HOW = {
  raft: 'on a raft against a quay',
  column: 'atop a tall column over the rooftops: fly low past it in the seaplane',
  island: 'up the slope of an island: drive ashore in the duck boat',
  rio: 'up a narrow canal of a far-off city: it shows itself only to a gondolier',
  deepTrench: 'at the bottom of a far-off deep trench, 70 m down by its diving station’s anchor: dive to it in a submarine',
  arsenale: 'aboard a little gilded boat in the flooded hold of the giant old ship in a far-off walled shipyard: steer in through the breach in its side',
};
/** where a world's silver lion is, by its kind: any of the bronze lions' kinds (a region's: on a gilded boat off one) */
export const silverHow = (kind) => SILVER_HOW[kind] || (REGIONS[kind] ? `aboard a little gilded boat moored off a far-off ${REGIONS[kind].label.toLowerCase()}` : SILVER_HOW.raft);

/** fondamenta spots for lions, best first: [{ id, x, z, yaw, hw }] in world space (hw: the canal's half width) */
function quaySpots(startX, startZ, want) {
  const [gx, gz] = toGrid(startX, startZ);
  const c0 = Math.floor(gx / S), c1 = Math.floor(gz / S);
  const cand = [];
  for (let a = -11; a <= 11; a++)
    for (let b = -11; b <= 11; b++) {
      if (a * a + b * b > 121 || a * a + b * b < 4) continue;
      const ci = c0 + a, cj = c1 + b;
      const sl = slab(ci, cj);
      if (!sl || grandPiazzaAt(ci, cj)) continue;
      const cs = campoSide(ci, cj);
      for (let s = 0; s < 4; s++) {
        const side = sl.sides[s];
        if (!side.canal || s === cs || squeroSide(ci, cj, s)) continue;
        const dF = fondamenta(ci, cj, s);
        if (dF < 2) continue;
        cand.push({ ci, cj, s, dF, sl, score: hash(ci * 7 + s, cj, 9100) });
      }
    }
  cand.sort((p, q) => p.score - q.score);
  const out = [];
  for (const c of cand) {
    if (out.length >= want) break;
    if (out.some((o) => Math.hypot(o.ci - c.ci, o.cj - c.cj) < 3.2)) continue;
    const { sl, s, ci, cj, dF } = c;
    const f = [0, 1, 2, 3].map((k) => fondamenta(ci, cj, k));
    const lo = s < 2 ? sl.z0 + f[2] + 4 : sl.x0 + f[0] + 4, hi = s < 2 ? sl.z1 - f[3] - 4 : sl.x1 - f[1] - 4;
    if (hi - lo < 6) continue;
    let u = lo + (hi - lo) * (0.25 + 0.5 * hash(ci, cj * 7 + s, 9101));
    const br = bridgeOnEdge(sl.sides[s].axis, sl.sides[s].i, sl.sides[s].j);
    if (br && Math.abs(u - br.along) < br.bw / 2 + 6) u = br.along + (u < br.along ? -1 : 1) * (br.bw / 2 + 6);
    if (u < lo || u > hi) continue;
    // against the house fronts, looking out over the canal
    const d = dF - 0.85;
    const g = s === 0 ? [sl.x0 + d, u] : s === 1 ? [sl.x1 - d, u] : s === 2 ? [u, sl.z0 + d] : [u, sl.z1 - d];
    const n = NRM[s];
    const [x, z] = toWorld(g[0], g[1]);
    const [x2, z2] = toWorld(g[0] + n[0], g[1] + n[1]);
    const sd = sl.sides[s];
    out.push({ id: `${ci},${cj},${s}`, ci, cj, x, z, yaw: Math.atan2(x2 - x, z2 - z), hw: edgeHW(sd.axis, sd.i, sd.j), r: Math.hypot(ci - c0, cj - c1) });
  }
  return out;
}

/** a quay spot's lion put afloat: on a raft in the water just off it, hugging the wall so the canal stays passable */
function afloat(sp) {
  const fx = Math.sin(sp.yaw), fz = Math.cos(sp.yaw);
  // which way the water is: along the lion's gaze, or (failing that) the other way
  let best = null;
  for (const sg of [1, -1]) {
    let peak = -Infinity, at = null;
    for (let t = 0.5; t <= 30; t += 0.25) {
      const x = sp.x + fx * t * sg, z = sp.z + fz * t * sg, d = sdfWorld(x, z);
      if (d > peak) { peak = d; at = [x, z, t]; }
      if (d >= RAFT_R + 0.4) { at = [x, z, t]; peak = d; break; }
    }
    if (peak > 0.6 && (!best || at[2] < best[2])) best = at;
  }
  if (!best) return { raft: true, afloat: true };
  return { x: best[0], z: best[1], raft: true, afloat: true };
}

/** a mooring for a region's lion boat: in the water just off the nearest region of this kind, broadside to it
 *  (or: off one of `regs`, keeping clear of `avoid` { x, z, r }) */
function regionSpot(kind, sx, sz, regs = null, avoid = null) {
  const [gx, gz] = toGrid(sx, sz);
  const near = (x, z) => avoid && Math.hypot(x - avoid.x, z - avoid.z) < avoid.r;
  for (const reg of regs || regionSpots(kind, gx, gz).slice(0, 3)) {
    if (reg.K.lionSpot) {
      // a place's own spot: afloat (the shipyard giant's flooded hold, in through the breach), the boat moored
      // there; or, in a place with no shore (the deep trench), on the floor far down on a pedestal, which only
      // a submarine reaches, the arrow and the chart leading to the spot over it, by the diving station
      const m = reg.K.lionSpot(reg), [x, z] = toWorld(m.g[0], m.g[1]);
      if (near(x, z)) continue;
      if (reg.K.lionAfloat) return { x, z, yaw: m.yaw, where: reg.name, afloat: true };
      return { x, z, y: -seabedDepth(x, z) - 0.2, yaw: hash(x | 0, z | 0, 9147) * 6.28, deep: true, where: reg.name, afloat: false };
    }
    const cands = reg.K.spots(reg).slice();
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, d = (reg.town || reg.ext * 0.5) + 120;
      cands.push({ g: [reg.cx + Math.cos(a) * d, reg.cz + Math.sin(a) * d], look: [reg.cx, reg.cz] });
    }
    // from each viewing spot, in toward what it looks at, until the shore is near
    for (const c of cands) {
      const [x, z] = toWorld(c.g[0], c.g[1]);
      const [lx, lz] = toWorld(c.look[0], c.look[1]);
      if (sdfWorld(x, z) < 8) continue;
      const L = Math.hypot(lx - x, lz - z) || 1, ux = (lx - x) / L, uz = (lz - z) / L;
      for (let t = 0; t < L; t += 2) {
        const d = sdfWorld(x + ux * t, z + uz * t);
        if (d < 7) {
          if (d < 4) break; // straight onto land: no room to moor
          if (near(x + ux * t, z + uz * t)) break;
          return { x: x + ux * t, z: z + uz * t, yaw: Math.atan2(-ux, -uz), where: reg.name, afloat: true };
        }
      }
    }
  }
  return null;
}

/** a spot up the slope of the nearest big island, facing the start (null: none near enough) */
function islandSpot(sx, sz) {
  const [gx, gz] = toGrid(sx, sz);
  const I0 = Math.floor(gx / IG), J0 = Math.floor(gz / IG);
  let best = null;
  for (let a = -11; a <= 11; a++) for (let b = -11; b <= 11; b++) {
    const isl = islandAt(I0 + a, J0 + b);
    if (!isl || (isl.kind !== 'medium' && isl.kind !== 'large')) continue;
    const d = Math.hypot(isl.cx - gx, isl.cz - gz);
    if (d < 250 || (best && d >= best.d)) continue;
    best = { d, isl };
  }
  if (!best) return null;
  // up the slope on the side facing the start, a few metres above the beach (where wheels can reach)
  const { isl } = best, a = Math.atan2(gx - isl.cx, gz - isl.cz);
  for (let r = isl.R * 1.1; r > 2; r -= 1.5) {
    const qx = isl.cx + Math.sin(a) * r, qz = isl.cz + Math.cos(a) * r, h = islandHeight(isl, qx, qz);
    if (h < 3.5) continue;
    const [x, z] = toWorld(qx, qz);
    return { x, z, y: h, yaw: a };
  }
  return null;
}

/** the silver lion of a region's kind: off another region of it 1-10 km away (regions of a kind are few and far
 *  between), the seed picking which; failing that, the far side of the one the bronze lion's moored by */
function silverByRegion(kind, startX, startZ, mine) {
  const [gx, gz] = toGrid(startX, startZ);
  const all = regionSpots(kind, gx, gz, 14);
  const named = (at) => ({ ...at, id: `gold:${kind}:${Math.round(at.x)},${Math.round(at.z)}`, gold: true, kind });
  const near = (r) => { const [x, z] = toWorld(r.cx, r.cz); return mine && Math.hypot(x - mine.x, z - mine.z) < 2500 && r === all[0]; };
  const regs = all.filter((r) => { const [x, z] = toWorld(r.cx, r.cz), d = Math.hypot(x - startX, z - startZ); return d > 1000 && d < 10000 && !near(r); });
  for (let k = 0; k < regs.length; k++) {
    const at = regionSpot(kind, startX, startZ, [regs[(Math.floor(hash(regs.length, 4, 9145) * regs.length) + k) % regs.length]]);
    if (at) return named(at);
  }
  const at = all[0] && mine && regionSpot(kind, startX, startZ, [all[0]], { x: mine.x, z: mine.z, r: 250 });
  return at ? named(at) : null;
}

/** this world's silver lion: anywhere in the world, not just round the start, and of any bronze lion's kind, as the
 *  seed says: on a gilded boat off a region, up an island's slope, atop a column or up a narrow canal 1.2-5 km off; a
 *  kind that can't be placed out there falls back to a raft by a quay, at worst (`rest`) one near the start */
function silverSpot(startX, startZ, lions, isl, rest) {
  const kind = CORE[Math.floor(hash(1, 2, 9144) * CORE.length) % CORE.length].id;
  const out = (k) => { const a = hash(k, 3, 9141) * Math.PI * 2, d = 1200 + hash(k, 5, 9142) * 3800; return [startX + Math.sin(a) * d, startZ + Math.cos(a) * d]; };
  const pick = (far, k) => far[Math.floor(hash(k, 7, 9143) * far.length) % far.length];
  const raft = (sp) => ({ ...sp, ...afloat(sp), id: `gold:${sp.id}`, gold: true, kind: 'raft' });
  if (REGIONS[kind]) {
    const at = silverByRegion(kind, startX, startZ, lions.find((l) => l.id === kind));
    if (at) return at;
  } else for (let k = 0; k < 12; k++) {
    const [fx, fz] = out(k);
    if (kind === 'island') {
      const at = islandSpot(fx, fz);
      if (at && (!isl || Math.hypot(at.x - isl.x, at.z - isl.z) > 120)) return { id: `gold:isle:${Math.round(at.x)},${Math.round(at.z)}`, ...at, island: true, gold: true, kind };
      continue;
    }
    const far = quaySpots(fx, fz, kind === 'rio' ? 6 : 3);
    if (!far.length) continue;
    if (kind === 'rio') {
      const sp = far.sort((p, q) => p.hw - q.hw)[0];
      return { ...sp, ...afloat(sp), id: `gold:${sp.id}`, rio: true, gold: true, kind };
    }
    const sp = pick(far, k);
    return { ...sp, id: `gold:${sp.id}`, column: true, y: SLAB_TOP + COLUMN_H, gold: true, kind };
  }
  for (let k = 0; k < 12; k++) {
    const far = quaySpots(...out(k), 3);
    if (far.length) return raft(pick(far, k));
  }
  return rest.length ? raft(rest[Math.floor(hash(rest.length, 7, 9140) * rest.length) % rest.length]) : null;
}

/** every lion of this world: [{ id, x, z, y?, yaw, core | gold, and how it stands: afloat, raft, column, island, rio, deep }] */
export function placeLions(startX, startZ) {
  const spots = quaySpots(startX, startZ, 14), used = new Set(), lions = [];
  const take = (pick) => { const s = pick(spots.filter((p) => !used.has(p.id))); if (s) used.add(s.id); return s; };
  const core = (id) => CORE.findIndex((c) => c.id === id);
  // the region lions: aboard little boats moored off the nearest region of each kind (the trench's on its floor)
  for (const c of CORE) {
    const at = c.region && regionSpot(c.region, startX, startZ);
    if (at) lions.push({ ...at, id: c.id, core: core(c.id) });
  }
  // the gondola's lion: the narrowest canal among the quay spots; the column: the farthest (it's seen from far off anyway)
  const rio = take((c) => c.sort((a, b) => a.hw - b.hw)[0]), column = take((c) => c.sort((a, b) => b.r - a.r)[0]);
  // the island lion: up the slope of the nearest island big enough; with none near, on a raft in a canal instead
  const isl = islandSpot(startX, startZ), instead = isl ? null : take((c) => c[0]);
  if (isl) lions.push({ id: 'island', core: core('island'), ...isl, island: true });
  else if (instead) lions.push({ ...instead, ...afloat(instead), core: core('island') });
  if (column) lions.push({ ...column, core: core('column'), column: true, y: SLAB_TOP + COLUMN_H });
  if (rio) lions.push({ ...rio, ...afloat(rio), core: core('rio'), rio: true });
  const silver = silverSpot(startX, startZ, lions, isl, spots.filter((p) => !used.has(p.id)));
  if (silver) lions.push(silver);
  return lions;
}
