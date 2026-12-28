// Showcase shots: for each teleport destination, where to stand and what to
// look at so a single picture says what the place is. The fishing town is its
// pastel houses along the spine canal with the bragozzi moored in front; the
// walled shipyard is its water gate between the towers, seen from the
// lagoon; the river is a lock with its gates; and so on. Every shot is worked
// out from the place's own geometry (the same functions that build it), so
// it frames the real thing in any world.
//
// shot(kind, game) -> { eye: [x, y, z], at: [x, y, z], fov } in world space,
// or null when there's nothing to frame. Used by dev/thumbnails.js for the
// teleport menu's pictures; call it straight after game.teleport(kind).
import { toWorld, toGrid, sdfGrid, sdfWorld } from './layout.js';
import { shoreRadius, islandsNear } from './islandLayout.js';
import { CELL } from './regions/kit.js';
import { riverAt } from './regions/riverLocks.js';
import { huts as marshHuts, channelAt as marshChannel } from './regions/marsh.js';
import { lidoHalfWidth, LIDO_GAP } from './regions/lido.js';
import { PORT_QUAY } from './regions/port.js';
import { ARSENALE_WALL } from './regions/arsenale.js';
import { FORT } from './regions/seaFortress.js';
import { oreDockPlaces } from './regions/oreDock.js';
import { FARM_PU, FARM_PV, FARM_CH } from './regions/fishFarms.js';
import { hash } from '../core/rng.js';
import { bridgeOnEdge } from './cell/plan.js';

// grid-space eye/target (with heights) -> a world-space shot
const G = (eye, at, fov = 50) => {
  const e = toWorld(eye[0], eye[2]), a = toWorld(at[0], at[2]);
  return { eye: [e[0], eye[1], e[1]], at: [a[0], at[1], a[1]], fov };
};
const water = (gx, gz, m = 4) => sdfGrid(gx, gz) > m;
const dirTo = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };

// a canal town: down its grand canal (the spine), a little off centre so the
// houses on one bank fill half the frame and the canal leads the eye in
function canalTown(r, eyeH, atH) {
  const L = r.l0 * CELL, c = r.axis === 0 ? r.cz : r.cx;
  for (const end of [-1, 1]) for (const k of [0.55, 0.48, 0.62, 0.4, 0.7, 0.33, 0.25]) {
    const a = c + end * r.town * k;
    const eye = r.axis === 0 ? [L - 3, eyeH, a] : [a, eyeH, L - 3];
    if (!water(eye[0], eye[2], 3)) continue;
    // not under (or just behind) a bridge over the canal
    const j = Math.floor(a / CELL), near = [j - 1, j, j + 1].map((jj) => bridgeOnEdge(r.axis, r.axis === 0 ? r.l0 : jj, r.axis === 0 ? jj : r.l0));
    if (near.some((b) => b && Math.abs(b.along - a) < 24)) continue;
    const b = a - end * 85;
    const at = r.axis === 0 ? [L + 13, atH, b] : [b, atH, L + 13];
    return G(eye, at, 52);
  }
  return null;
}

const REGION = {
  // the deep trench: the dive station riding over the dark water, its bell out over the side
  deepTrench(r) {
    const [sx, sz] = r.station.g, a = r.yaw + 1.1;
    return G([sx + Math.cos(a) * 34, 7, sz + Math.sin(a) * 34], [sx, 2.5, sz], 52);
  },
  fishingTown: (r) => canalTown(r, 6.5, 5),
  glassworks: (r) => canalTown(r, 7, 8),
  // the painted village: from the water just off its edge, straight at a row
  // of its coloured houses, the leaning tower over the roofs behind
  paintedVillage(r) {
    for (let k = 0; k < 24; k++) {
      const a = r.h(5) * 6.28 + (k / 24) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      for (const d of [r.town * 1.15 + 30, r.town * 1.15 + 55, r.town * 1.3 + 40]) {
        const eye = [r.cx + ca * d, 5.5, r.cz + sa * d];
        if (!water(eye[0], eye[2], 6)) continue;
        const at = [r.cx + ca * r.town * 0.55, 8, r.cz + sa * r.town * 0.55];
        if (sdfGrid(r.cx + ca * r.town * 0.9, r.cz + sa * r.town * 0.9) > 0) continue; // houses there?
        return G(eye, at, 48);
      }
    }
    return null;
  },
  // the salt marsh: from the marked channel, its posts leading past a
  // fisherman's hut on the reedy bank
  marsh(r) {
    for (const h of marshHuts(r)) {
      const e0 = marshChannel(r, h.t - 34), c = marshChannel(r, h.t + 26);
      // a little over to the hut's side of the channel
      const e = [e0[0] + (h.x - c[0]) * 0.2, e0[1] + (h.z - c[1]) * 0.2];
      if (!water(e[0], e[1], 3)) continue;
      return G([e[0], 5, e[1]], [h.x * 0.45 + c[0] * 0.55, 1.2, h.z * 0.45 + c[1] * 0.55], 56);
    }
    for (const s of r.K.spots(r)) {
      if (!water(s.g[0], s.g[1], 3)) continue;
      const [dx, dz] = dirTo(s.g, s.look);
      return G([s.g[0], 9, s.g[1]], [s.g[0] + dx * 100, 0, s.g[1] + dz * 100], 58);
    }
    return null;
  },
  // the fish farms: up on a corner where four ponds meet, along the dikes
  fishFarms(r) {
    // a block of four ponds that's there (the edge ones are sometimes left out),
    // from the channel just off its corner, looking in along the diagonal
    const SU = 2 * FARM_PU + FARM_CH, SV = 2 * FARM_PV + FARM_CH;
    for (let iu = -1; iu >= -r.nU; iu--) for (let iv = -1; iv >= -r.nV; iv--) {
      for (const [a, b] of [[iu + 1, iv + 1], [iu, iv]]) {
        if (a < -r.nU || a >= r.nU || b < -r.nV || b >= r.nV || r.gone.has(`${a},${b}`)) continue;
        const u0 = a * SU + FARM_CH / 2, v0 = b * SV + FARM_CH / 2;
        const eye = r.f.grid(u0 - 13, v0 - 13), at = r.f.grid(u0 + FARM_PU * 0.85, v0 + FARM_PV * 0.85);
        return G([eye[0], 11, eye[1]], [at[0], 0, at[1]], 58);
      }
    }
    return null;
  },
  // the abandoned islands: the monastery island from its old landing, close in
  ruins(r) {
    const isl = r.isles[0], a = isl.yaw + Math.PI;
    const d = shoreRadius(isl, a) + 30;
    const eye = [isl.cx + Math.cos(a) * d, 6, isl.cz + Math.sin(a) * d];
    return G(eye, [isl.cx, 6, isl.cz], 40);
  },
  // the barrier beach: on the sea side, along the striped huts and umbrellas
  lido(r) {
    const f = r.f, want = r.gap > 0 ? -r.L * 0.3 : r.L * 0.3;
    let u = want;
    for (let k = 0; k < 40; k++) {
      const uu = want + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 30;
      if (Math.abs(uu - r.gap) < LIDO_GAP + 60) continue;
      if (hash(Math.floor((uu + 10000) / 90), r.I, 9866) >= 0.3) { u = Math.floor((uu + 10000) / 90) * 90 - 10000 + 45; break; }
    }
    const w = lidoHalfWidth(r, u);
    const eye = f.grid(u - 16, w - 26), at = f.grid(u + 14, w - 62);
    return G([eye[0], 3.4, eye[1]], [at[0], 2.2, at[1]], 55);
  },
  // the walled shipyard: its front, the water gate between the towers, from the lagoon
  arsenale(r) {
    const eye = r.f.grid(-r.A - 62, -10), at = r.f.grid(-r.A + ARSENALE_WALL * 0.5, 0);
    return G([eye[0], 5.5, eye[1]], [at[0], 12, at[1]], 58);
  },
  // the sea fortress: from the air off its water gate, over the wall to the test station and the carrier
  seaFortress(r) {
    const eye = r.f.grid(-FORT.A - 60, FORT.VG - 60), at = r.f.grid(-FORT.A + 190, FORT.VG + 70);
    return G([eye[0], 62, eye[1]], [at[0], 4, at[1]], 56);
  },
  // the ore dock: off its head to one side, the whole length of it running back to the shore
  oreDock(r) {
    const P = oreDockPlaces(r), eye = toGrid(...P.local(P.D1 + 70, -120)), at = toGrid(...P.local(P.D1 - 170, 0));
    return G([eye[0], 11, eye[1]], [at[0], 14, at[1]], 52);
  },
  // the port: the gantry cranes over the quay, from the water in front
  port(r) {
    const eye = r.f.grid(-90, PORT_QUAY - 115), at = r.f.grid(10, PORT_QUAY + 20);
    return G([eye[0], 10, eye[1]], [at[0], 17, at[1]], 55);
  },
  // the grand bridge: from the water off one side, the arches running away to the far quarter
  grandBridge(r) {
    const eye = r.f.grid(-r.L * 0.55, -190), at = r.f.grid(r.L * 0.15, 0);
    return G([eye[0], 9, eye[1]], [at[0], 11, at[1]], 55);
  },
  // the river: up to the first lock, its gates and the keeper's house
  riverLocks(r) {
    const tk = r.locks[0], p = riverAt(r, tk - 48), q = riverAt(r, tk + 4);
    const side = -6;
    return G([p.x, 5, p.z], [q.x - q.tz * side, 3, q.z + q.tx * side], 55);
  },
};

// city spots: the teleport stands the boat before the thing, facing it
const CITY = {
  grand: { h: 7, d: 120, ay: 6, fov: 52 },
  campo: { h: 6, d: 45, ay: 4, fov: 58 },
  cathedral: { h: 24, d: 95, ay: 6, fov: 55, back: 18 },
  bridge: { h: 4.5, d: 34, ay: 5, fov: 55 },
  shipyard: { h: 4.5, d: 30, ay: 2.5, fov: 58 },
  island: { h: 9, d: 380, ay: 22, fov: 50 },
};

export function shot(kind, game) {
  const spot = game.lastTeleport, p = game.player;
  if (!spot) return null;
  if (spot.region && REGION[kind]) return REGION[kind](spot.region);
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  if (CITY[kind]) {
    const c = CITY[kind];
    let [dx, dz] = [fx, fz];
    if (kind === 'grand') {
      // up the canal, into the city (the spot can sit at its mouth facing the lagoon)
      const along = (sx, sz) => { let t = 0; for (let d = 30; d <= 150; d += 20) t += Math.min(60, sdfWorld(p.x + sx * d, p.z + sz * d)); return t; };
      if (along(-fx, -fz) < along(fx, fz)) [dx, dz] = [-fx, -fz];
    }
    const back = c.back || 4, ex = p.x - dx * back, ez = p.z - dz * back;
    return { eye: [ex, c.h, ez], at: [p.x + dx * c.d, c.ay, p.z + dz * c.d], fov: c.fov };
  }
  // the Lion Quay: in at its mouth, over the water, to the plinths round the back
  if (kind === 'lionQuay') return { eye: [p.x + fx * 32 + fz * 9, 9, p.z + fz * 32 - fx * 9], at: [p.x - fx * 6, 2.5, p.z - fz * 6], fov: 50 };
  if (kind === 'lighthouse') {
    // the nearest lighthouse, from low on the water
    let best = null;
    for (const c of game.world.cells.values()) for (const l of c.data.lights) {
      const w = toWorld(l.g[0], l.g[1]), d = Math.hypot(w[0] - p.x, w[1] - p.z);
      if (!best || d < best.d) best = { w, d, y: l.y };
    }
    if (!best) return null;
    const [dx, dz] = dirTo([p.x, p.z], best.w);
    return { eye: [best.w[0] - dx * 70, 5, best.w[1] - dz * 70], at: [best.w[0], best.y * 0.55, best.w[1]], fov: 50 };
  }
  if (kind === 'lake') {
    // out on open water: the nearest islet, from a little way off
    const [gx, gz] = toGrid(p.x, p.z);
    const isl = islandsNear(gx, gz, 3).filter((i) => i.kind !== 'huge').sort((a, b) => Math.hypot(a.cx - gx, a.cz - gz) - Math.hypot(b.cx - gx, b.cz - gz))[0];
    if (!isl) return { eye: [p.x, 20, p.z], at: [p.x + fx * 300, 0, p.z + fz * 300], fov: 50 };
    const [dx, dz] = dirTo([isl.cx, isl.cz], [gx, gz]), d = isl.R + 75;
    return G([isl.cx + dx * d, 16, isl.cz + dz * d], [isl.cx, 2, isl.cz], 50);
  }
  return null;
}
