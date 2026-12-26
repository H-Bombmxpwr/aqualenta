// The sea fortress: an old star-shaped fort of brick curtain walls and diamond bastions, long since turned air
// and naval station. Its -v half is an inner harbour, entered through a water gate between two round towers in
// the -u wall, where an aircraft carrier lies moored along the inner quay (its bow toward the gate); its +v half
// is the airfield: brick hangars under copper barrel roofs with their doors to the runway, a stone control
// tower with a clock and a flagpole, the apron, helicopter pads, and the runway along the far side. Old bronze
// cannon still stand on the bastions. By the gate, a marked flight-line berth on the quay: stop in it and you can
// take out the fortress's rocket plane.
//
// This file is the stone and brick (and the hulls, solid to boats); what moves or is a ship or an aircraft (the
// carrier itself, the two submarines moored along the outer wall, the parked and flying planes and helicopters, the
// runway's lights, the searchlights, the flag and the flight line) is life/fortressLife.js, near the fortress only,
// placed from fortressPlaces() below.
import { frame, boxSdf, polySdf, segDist, buildPlanned, quaySlab, col, shade, GLOW, STONE, BRICK, IRON } from './kit.js';
import { planYard, WATCH } from './fortressYard.js';
import { toWorld, toGrid } from '../layout.js';

const A = 340, B = 250; // the fortress's rectangle: half length (u) and half width (v), m
const T = 36; // the wall band round the harbour (m of land)
const VQ = -20; // the inner quay: the harbour on its -v side, the airfield on its +v
const VG = (VQ - B + T) / 2, GATE = 48; // the water gate in the -u wall: its middle (v) and half width
const BD = 64; // a bastion's reach from the corner or wall it stands on
const QY = 1.2, WY = 7.5; // the quays' and airfield's height; the walls' and bastions' top
// the runway and apron over the stone (well clear of it, or from high up the two flicker), and their markings over
// them; the aircraft stand on them (life/fortressLife.js: fortressPlaces' pave)
const PAVE_Y = 0.35;
const RV = 150, RW = 22, RL = A - 40; // the runway: its middle line (v), half width, half length (u)
const CU = 50, CV = VQ - 52; // the moored carrier's middle (u, v): along the quay, its bow toward the gate
const CHL = 190, CHB = 24; // its hull at the waterline: half length and half beam (boats/carrierModel.js: 380 m by 48)
const HANGARS = [-220, -160, -100, 100, 160, 220], HV = 45, HD = 17, HW = 22; // hangars: middles (u), middle v, half depth, half width
const PADS = [[-50, 96], [0, 102], [50, 96]]; // helicopter pads (u, v)
const STANDS = HANGARS.map((u) => [u, 92]); // the fighters' stands on the apron, before each hangar's doors
const BERTH = [-285, VQ - 9]; // the flight-line berth (water, just off the quay)
const ROCKET = [-285, VQ + 30]; // where the rocket plane stands, by its shed
/** the layout's figures other files frame or place things by (world/showcase.js) */
export const FORT = { A, B, T, VQ, VG, GATE, CU, CV };

const REDBRICK = col('#9c5a44'), CORDON = col('#e4dccb'), PAVE = col('#a49a88'), TARMAC = col('#5d5b57'), WHITE = col('#e8e6de');
const COPPER = col('#5f8c75'), COPPER2 = col('#6f9a82'), DARK = col('#2a2420'), BRONZE = col('#4f5a3c'), YELLOW = col('#d8b23a');
const GLASS = col('#22303c'), STUCCO = col('#e2cfac'), TILE = col('#b5624a'), OXIDE = col('#7a3a2a'), TURF = col('#7c8a55');

// the bastions, as polygons in the fortress's own (u, v): a diamond on each corner, and on the -v, +v and +u walls
// a diamond's outer half (cut at the wall band's inner edge, so none reaches into the harbour)
const diamond = (cu, cv) => [[cu + BD, cv], [cu, cv + BD], [cu - BD, cv], [cu, cv - BD]];
const BASTIONS = [
  diamond(-A, -B), diamond(A, -B), diamond(-A, B), diamond(A, B),
  [[0, -B - BD], [BD, -B], [BD - T, -B + T], [-(BD - T), -B + T], [-BD, -B]],
  [[0, B + BD], [-BD, B], [-(BD - T), B - T], [BD - T, B - T], [BD, B]],
  [[A + BD, 0], [A, BD], [A - T, BD - T], [A - T, -(BD - T)], [A, -BD]],
];
// the points the bastions reach out to (their searchlights and sentry boxes), and which way each looks out
const POINTS = [
  [-A - BD, -B, -1, 0], [A + BD, -B, 1, 0], [-A - BD, B, -1, 0], [A + BD, B, 1, 0],
  [0, -B - BD, 0, -1], [0, B + BD, 0, 1], [A + BD, 0, 1, 0],
];

/** the land, in (u, v): the rectangle and its bastions, less the harbour and its gate */
function land(u, v) {
  let d = boxSdf(u, v, A, B);
  for (const P of BASTIONS) d = Math.min(d, polySdf(P, u, v));
  d = Math.max(d, -boxSdf(u, v - (VQ - B + T) / 2, A - T, (VQ + B - T) / 2)); // the harbour
  return Math.max(d, -boxSdf(u + A - T / 2, v - VG, T / 2 + 4, GATE)); // its water gate
}

// the carrier: rigid in world space (through the grid's warp a 380 m hull would bend), so its frame is worked out
// in the world, the bow toward the gate
function carrierFrame(r) {
  if (r._carrier) return r._carrier;
  const g = (u) => toWorld(...r.f.grid(u, CV)), [cx, cz] = g(CU), a = g(CU - 30), c = g(CU + 30);
  const yaw = Math.atan2(a[0] - c[0], a[1] - c[1]);
  return (r._carrier = { cx, cz, yaw, c: Math.cos(yaw), s: Math.sin(yaw) });
}
// its waterline: straight sides, a flared bow, a broad transom (as the model's hull: boats/carrierModel.js)
const HULL = (() => {
  const W = (t) => (t < 0.06 ? CHB * (0.86 + t * 2.3) : t < 0.66 ? CHB : CHB * Math.sqrt(Math.max(0, 1 - ((t - 0.66) / 0.34) ** 2.1)));
  const P = [], N = 24;
  for (let k = 0; k <= N; k++) P.push([W(k / N), -CHL + (2 * CHL * k) / N]);
  for (let k = N; k >= 0; k--) P.push([-W(k / N), -CHL + (2 * CHL * k) / N]);
  return P;
})();
/** the carrier's local (x across, z along, bow +z) <-> world */
const toCarrier = (F, wx, wz) => { const dx = wx - F.cx, dz = wz - F.cz; return [dx * F.c - dz * F.s, dx * F.s + dz * F.c]; };
const fromCarrier = (F, x, z) => [F.cx + x * F.c + z * F.s, F.cz - x * F.s + z * F.c];
function hull(r, gx, gz) {
  const [wx, wz] = toWorld(gx, gz), [x, z] = toCarrier(carrierFrame(r), wx, wz);
  const box = boxSdf(x, z, CHB + 1, CHL + 1);
  let d = box > 6 ? box : polySdf(HULL, x, z);
  // and the two submarines along the outer wall: long ovals (their hulls taper to points)
  for (const S of subBerths(r)) {
    const dx = wx - S.x, dz = wz - S.z, s = Math.sin(S.h), c = Math.cos(S.h);
    d = Math.min(d, segDist(dx * c - dz * s, dx * s + dz * c, 0, -44, 0, 44) - 5.4);
  }
  return d;
}

/** where the two military submarines lie, end to end along the harbour's outer wall: { x, z, h } in the world */
const SUBS = [[4, -B + T + 9], [128, -B + T + 9]];
function subBerths(r) {
  if (r._subs) return r._subs;
  const W = (u, v) => toWorld(...r.f.grid(u, v));
  return (r._subs = SUBS.map(([u, v]) => { const [x, z] = W(u, v), a = W(u - 40, v), b = W(u + 40, v); return { x, z, h: Math.atan2(a[0] - b[0], a[1] - b[1]) }; })); // (bows to the gate)
}

// the runway: rigid in the world too (through the warp it bowed by 5 to 20 m, and its ends pointed up to 7 degrees
// off it): the straight line that fits its middle line best. Its frame: u along it, v across, as the fortress's own
function runwayFrame(r) {
  if (r._runway) return r._runway;
  const pts = [];
  for (let u = -RL; u <= RL; u += 20) pts.push([u, ...toWorld(...r.f.grid(u, RV))]);
  const cx = pts.reduce((s, p) => s + p[1], 0) / pts.length, cz = pts.reduce((s, p) => s + p[2], 0) / pts.length;
  const sx = pts.reduce((s, p) => s + p[0] * p[1], 0), sz = pts.reduce((s, p) => s + p[0] * p[2], 0), L = Math.hypot(sx, sz);
  const du = [sx / L, sz / L], [qx, qz] = toWorld(...r.f.grid(0, RV + 40));
  const side = Math.sign((qx - cx) * -du[1] + (qz - cz) * du[0]), dv = [-du[1] * side, du[0] * side];
  return (r._runway = {
    h: Math.atan2(du[0], du[1]),
    local: (u, v) => [cx + du[0] * u + dv[0] * (v - RV), cz + du[1] * u + dv[1] * (v - RV)],
    uv: (x, z) => [(x - cx) * du[0] + (z - cz) * du[1], RV + (x - cx) * dv[0] + (z - cz) * dv[1]],
  });
}
// its lamps after dark, [u, v, colour]: white down both edges and the middle, green across the near end, red across
// the far one (life/fortressLife.js lights them, so they're seen from kilometres off)
const LAMPS = (() => {
  const L = [];
  for (let u = -RL; u <= RL; u += 30) for (const sg of [-1, 1]) L.push([u, RV + sg * (RW + 1), 'white']);
  for (let u = -RL + 45; u < RL - 30; u += 30) L.push([u, RV, 'white']);
  for (let v = -RW + 3; v <= RW - 3; v += 4.75) { L.push([-RL - 2, RV + v, 'green']); L.push([RL + 2, RV + v, 'red']); }
  return L;
})();
const LAMP_COL = { white: GLOW, green: col('#1fd860'), red: col('#ff2a1a') };

function sdf(r, gx, gz) {
  const [u, v] = r.f.local(gx, gz);
  const far = boxSdf(u, v, A + BD, B + BD);
  if (far > 60) return far;
  return Math.min(land(u, v), hull(r, gx, gz));
}

export default {
  kind: 'seaFortress', type: 'lagoon', label: 'Sea fortress', group: 'Shores',
  names: ['Forte del Vento', 'Forte delle Ali', 'Bastione Nuovo', 'Forte San Bartolo', 'Forte della Stella', 'Forte del Faro Vecchio'],
  size: () => ({ ext: Math.hypot(A + BD, B + BD) + 300 }),
  make(r) {
    r.f = frame(r.cx, r.cz, r.yaw);
  },
  sdf,
  blocksEdge(r, gx, gz) {
    const [u, v] = r.f.local(gx, gz);
    return boxSdf(u, v, A + BD + 20, B + BD + 20) < 0; // (the harbour is its own world, behind the gate)
  },
  mapKind: () => 2,
  mapShapes(r) {
    if (r._shapes) return r._shapes;
    const f = r.f, box = (u0, u1, v0, v1) => [f.grid(u0, v0), f.grid(u1, v0), f.grid(u1, v1), f.grid(u0, v1)];
    const run = runwayFrame(r), strip = (u, v) => toGrid(...run.local(u, v));
    const sub = subBerths(r).map((S) => ({ poly: [[0, -50], [4.5, -30], [5.2, 25], [3, 44], [0, 50], [-3, 44], [-5.2, 25], [-4.5, -30]].map(([x, z]) => toGrid(S.x + x * Math.cos(S.h) + z * Math.sin(S.h), S.z - x * Math.sin(S.h) + z * Math.cos(S.h))), fill: '#3a4046' }));
    const F = carrierFrame(r), deck = [[-41, -188], [30, -188], [46, -40], [46, 40], [30, 150], [18, 190], [-14, 190], [-41, 120]];
    r._shapes = [
      { poly: box(-RL - 10, RL + 10, 66, RV + RW), fill: '#b9b0a0' }, // the apron and taxiways
      { poly: [strip(-RL, RV - RW), strip(RL, RV - RW), strip(RL, RV + RW), strip(-RL, RV + RW)], fill: '#5d5b57' }, // the runway
      ...sub,
      ...HANGARS.map((u) => ({ poly: box(u - HW, u + HW, HV - HD, HV + HD), fill: '#5f8c75' })),
      { poly: box(-6, 6, 34, 46), fill: '#e4dccb' }, // the tower
      { poly: deck.map(([x, z]) => toGrid(...fromCarrier(F, x, z))), fill: '#6d747b', stroke: 'rgba(30,30,30,0.6)' },
    ];
    return r._shapes;
  },
  build(out, r, ci, cj, quality, building) {
    buildPlanned(out, r, () => plan(r), ci, cj, quality, building);
  },
  /** the lion's boat: inside the harbour against the far wall, in sight as you come in through the gate */
  lionAfloat: true,
  lionSpot(r) {
    const g = r.f.grid(-A + T + 110, -B + T + 7), [x0, z0] = toWorld(...g), [x1, z1] = toWorld(...r.f.grid(-A + T + 120, -B + T + 7));
    return { g, yaw: Math.atan2(x1 - x0, z1 - z0) };
  },
  spots(r) {
    return [
      { g: r.f.grid(-A - 150, VG), look: r.f.grid(0, VG) }, // outside the water gate
      { g: r.f.grid(-A + T + 60, VG), look: r.f.grid(CU, VG) }, // just inside it, the carrier ahead
    ];
  },
};

/** where the fortress's moving parts go, in world space (life/fortressLife.js): each { x, z, h } has h the heading
 *  (forward = sin h, cos h); ys are above the datum */
export function fortressPlaces(r) {
  if (r._places) return r._places;
  const f = r.f, W = (u, v) => toWorld(...f.grid(u, v));
  const at = (u, v, du, dv) => { const [x, z] = W(u, v), [x1, z1] = W(u + du, v + dv); return { x, z, h: Math.atan2(x1 - x, z1 - z) }; };
  const F = carrierFrame(r), run = runwayFrame(r), y0 = QY;
  r._places = {
    id: r.id, name: r.name, y: y0, pave: y0 + PAVE_Y,
    carrier: { x: F.cx, z: F.cz, h: F.yaw },
    subs: subBerths(r),
    // the runway's own straight frame, for all that flies from it: local(u, v) -> world, uv(x, z) back, h its heading
    // (+u, the way planes take off and land), and its lamps
    runway: { ...run, lamps: LAMPS.map(([u, v, c]) => { const [x, z] = run.local(u, v); return { x, z, c }; }) },
    stands: STANDS.map(([u, v]) => at(u, v, 0, -1)), // (nose to the hangar doors: they face the runway)
    pads: PADS.map(([u, v]) => at(u, v, 0, 1)),
    rocket: at(ROCKET[0], ROCKET[1], 0, 1),
    berth: at(BERTH[0], BERTH[1], -1, 0), // (along the quay, bow to the gate: you drive straight out)
    tower: { ...at(0, 40, 0, 1), top: y0 + 33, pole: y0 + 44 },
    lights: POINTS.map(([u, v, du, dv]) => ({ ...at(u, v, du, dv), y: WY + 3 })),
    // the corner watch towers' lamps, and the hangars they look over (life/fortressGuard.js)
    watch: [[-A, -B], [A, -B], [-A, B], [A, B]].map(([u, v]) => ({ ...at(u, v, 0, -Math.sign(v)), y: WY + WATCH.lamp })),
    hangars: HANGARS.map((u) => ({ u, v: HV, hw: HW, hd: HD })),
    // the fortress's own (u, v) frame, bent with the world as its walls are
    local: (u, v) => W(u, v), uv: (x, z) => f.local(...toGrid(x, z)),
    RV, RL, A, B, VQ,
  };
  return r._places;
}

function plan(r) {
  const S = [], f = r.f;
  const [ux, uz] = f.dir(1, 0), [vx, vz] = f.dir(0, 1);
  const yawU = Math.atan2(ux, uz), yawV = Math.atan2(vx, vz);
  const push = (u, v, build) => { const [x, z] = f.grid(u, v); S.push({ x, z, build }); };

  // the land, in slabs of 60 m at most (each on the cell of its middle), stone-edged at the water
  const piece = (u0, u1, v0, v1, y = QY) => {
    const n = Math.max(1, Math.ceil((u1 - u0) / 60)), m = Math.max(1, Math.ceil((v1 - v0) / 60));
    for (let a = 0; a < n; a++) for (let b = 0; b < m; b++) {
      const cu = u0 + (a + 0.5) * ((u1 - u0) / n), cv = v0 + (b + 0.5) * ((v1 - v0) / m);
      const hl = (u1 - u0) / n / 2 + 0.05, hw = (v1 - v0) / m / 2 + 0.05;
      push(cu, cv, (out) => { const [x, z] = f.grid(cu, cv); quaySlab(out.plain, x, z, ux, uz, hl, hw, y); });
    }
  };
  piece(-A, A, VQ, B); // the airfield, out to the walls
  piece(-A, A, -B, -B + T); // the harbour's -v wall
  piece(-A, -A + T, -B + T, VG - GATE); piece(-A, -A + T, VG + GATE, VQ); // the -u wall, either side of the gate
  piece(A - T, A, -B + T, VQ); // the +u wall

  // a flat surface laid over the airfield in tiles (the runway, the apron), just proud of the stone
  const lay = (u0, u1, v0, v1, c, y = QY + PAVE_Y) => {
    const n = Math.max(1, Math.ceil((u1 - u0) / 40)), m = Math.max(1, Math.ceil((v1 - v0) / 40));
    for (let a = 0; a < n; a++) for (let b = 0; b < m; b++) {
      const cu = u0 + (a + 0.5) * ((u1 - u0) / n), cv = v0 + (b + 0.5) * ((v1 - v0) / m), hl = (u1 - u0) / n / 2, hw = (v1 - v0) / m / 2;
      push(cu, cv, (out) => { const [x, z] = f.grid(cu, cv); out.plain.obox(x, z, ux, uz, hl, hw, y - 0.08, y, c); });
    }
  };
  // the runway: dead straight in the world, its corners worked back through the warp; and the apron, in tiles whose far
  // edge follows it
  const run = runwayFrame(r), onRun = (u, v) => toGrid(...run.local(u, v)), py = QY + PAVE_Y;
  const flat = (P, c, y) => {
    const x = (P[0][0] + P[2][0]) / 2, z = (P[0][1] + P[2][1]) / 2;
    S.push({ x, z, build: (out) => out.plain.quad(...P.map(([gx, gz]) => [gx, y, gz]), c, [0, 1, 0]) });
  };
  const strip = (u0, u1, v0, v1, c, y = py + 0.1) => {
    const n = Math.max(1, Math.ceil((u1 - u0) / 20)), d = (u1 - u0) / n;
    for (let k = 0; k < n; k++) flat([onRun(u0 + k * d, v0), onRun(u0 + (k + 1) * d, v0), onRun(u0 + (k + 1) * d, v1), onRun(u0 + k * d, v1)], c, y);
  };
  for (let u = -RL - 10; u < RL + 10; u += 20) for (const [t0, t1] of [[0, 0.5], [0.5, 1]]) {
    const at = (uu, t) => { const p = f.grid(uu, 66), q = onRun(uu, RV - RW); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; };
    flat([at(u, t0), at(u + 20, t0), at(u + 20, t1), at(u, t1)], PAVE, py);
  }
  strip(-RL, RL, RV - RW, RV, TARMAC, py); strip(-RL, RL, RV, RV + RW, TARMAC, py);
  // its markings: the centreline dashes, the threshold bars at each end, the touchdown blocks, and the edge lines
  for (let u = -RL + 60; u < RL - 60; u += 30) strip(u, u + 14, RV - 0.5, RV + 0.5, WHITE);
  for (const sg of [-1, 1]) {
    for (let k = -4; k <= 4; k++) strip(sg * (RL - 14) - 9, sg * (RL - 14) + 9, RV + k * 4.4 - 1.2, RV + k * 4.4 + 1.2, WHITE);
    for (const dv of [-9, 9]) strip(sg * (RL - 70) - 15, sg * (RL - 70) + 15, RV + dv - 2, RV + dv + 2, WHITE);
    strip(-RL, RL, RV + sg * (RW - 1) - 0.25, RV + sg * (RW - 1) + 0.25, WHITE);
  }
  for (const [u, v, c] of LAMPS) {
    const [x, z] = onRun(u, v);
    S.push({ x, z, build: (out) => out.glow.box(x - 0.18, py, z - 0.18, x + 0.18, py + (v === RV ? 0.12 : 0.4), z + 0.18, LAMP_COL[c]) });
  }
  // the submarines' moorings: bollards on the outer wall's quay, and a line out to each end of each hull
  for (const [k, Sb] of subBerths(r).entries()) for (const e of [-34, -12, 12, 34]) push(SUBS[k][0] - e, -B + T - 1.2, (out) => {
    const b = out.plain, [x, z] = f.grid(SUBS[k][0] - e, -B + T - 1.2), a = e * 0.9;
    b.cyl(x, z, QY, QY + 0.8, 0.35, 0.3, 8, IRON);
    const [hx, hz] = toGrid(Sb.x + Math.sin(Sb.h) * a, Sb.z + Math.cos(Sb.h) * a);
    b.rod([x, QY + 0.6, z], [hx, 3.2, hz], 0.08, col('#3a3226'));
  });
  // the helicopter pads: a white ring and an H; the stands' yellow lines
  for (const [pu, pv] of PADS) push(pu, pv, (out) => {
    const b = out.plain, [x, z] = f.grid(pu, pv), y = QY + PAVE_Y + 0.1;
    for (let k = 0; k < 24; k++) {
      const a0 = (k / 24) * Math.PI * 2, a1 = ((k + 1) / 24) * Math.PI * 2;
      const P = (a, rr) => { const [gx, gz] = f.grid(pu + Math.cos(a) * rr, pv + Math.sin(a) * rr); return [gx, y, gz]; };
      b.quad(P(a0, 8.4), P(a1, 8.4), P(a1, 9.4), P(a0, 9.4), WHITE, [0, 1, 0]);
    }
    b.withPlacement(x, y, z, yawU, () => {
      b.box(-2.4, 0, -3, -1.4, 0.01, 3, WHITE); b.box(1.4, 0, -3, 2.4, 0.01, 3, WHITE); b.box(-1.4, 0, -0.5, 1.4, 0.01, 0.5, WHITE);
    });
  });
  for (const [su, sv] of STANDS) lay(su - 0.4, su + 0.4, sv - 12, sv + 26, YELLOW, QY + PAVE_Y + 0.1);

  // the curtain walls along the rectangle's edges, outside the bastions and the gate: brick, battered a little,
  // a stone cordon, and a parapet with merlons; built in 10 m lengths so they follow the warp
  const curtain = (u0, v0, u1, v1, nu, nv) => {
    const len = Math.hypot(u1 - u0, v1 - v0), n = Math.ceil(len / 10);
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, cu = u0 + (u1 - u0) * t - nu * 1.6, cv = v0 + (v1 - v0) * t - nv * 1.6;
      if (BASTIONS.some((P) => polySdf(P, cu + nu * 1.6, cv + nv * 1.6) < -1)) continue; // (the bastion stands there)
      if (Math.abs(cu + A) < T && Math.abs(cv - VG) < GATE + 2) continue; // (the water gate)
      push(cu, cv, (out) => {
        const b = out.plain, [x, z] = f.grid(cu, cv), [dx, dz] = f.dir((u1 - u0) / len, (v1 - v0) / len), hl = len / n / 2 + 0.02;
        b.obox(x, z, dx, dz, hl, 1.6, -1.5, WY, REDBRICK, { top: STONE });
        const [ox, oz] = f.grid(cu + nu * 1.62, cv + nv * 1.62);
        b.obox(ox, oz, dx, dz, hl, 0.08, WY - 2.2, WY - 1.7, CORDON, { noTop: false }); // (the cordon, proud of the face)
        for (let m = -hl + 1.2; m < hl - 0.6; m += 3) {
          const [mx, mz] = f.grid(cu + ((u1 - u0) / len) * m + nu * 1.1, cv + ((v1 - v0) / len) * m + nv * 1.1);
          b.obox(mx, mz, dx, dz, 0.8, 0.45, WY, WY + 1.3, REDBRICK, { top: STONE });
        }
      });
    }
  };
  curtain(-A, -B, A, -B, 0, -1); curtain(-A, B, A, B, 0, 1); curtain(-A, -B, -A, B, -1, 0); curtain(A, -B, A, B, 1, 0);

  // the bastions: raised brick terraces, stone-capped and paved, a parapet round their outer faces, two old
  // bronze cannon at each point and a little round sentry box under a dome
  BASTIONS.forEach((P, k) => {
    const cu = P.reduce((s, p) => s + p[0], 0) / P.length, cv = P.reduce((s, p) => s + p[1], 0) / P.length;
    push(cu, cv, (out) => {
      const b = out.plain, G = P.map(([u, v]) => f.grid(u, v)), [gx, gz] = f.grid(cu, cv);
      // the faces: brick, in 2 m strips (they bend with the world), the stone cordon round them, and a parapet
      // 1.2 m high along the top, stone-capped; inside it, the old rampart grassed over
      const PH = 1.2, PT = 1.4;
      for (let i = 0; i < G.length; i++) {
        const [x0, z0] = G[i], [x1, z1] = G[(i + 1) % G.length], L = Math.hypot(x1 - x0, z1 - z0) || 1;
        const n2 = [(z1 - z0) / L, -(x1 - x0) / L], o = (gx - x0) * n2[0] + (gz - z0) * n2[1] < 0 ? n2 : [-n2[0], -n2[1]];
        const ix0 = x0 - o[0] * PT, iz0 = z0 - o[1] * PT, ix1 = x1 - o[0] * PT, iz1 = z1 - o[1] * PT;
        b.wall(x0, z0, x1, z1, -1.5, WY + PH, REDBRICK, o, 2);
        b.wall(x0 + o[0] * 0.1, z0 + o[1] * 0.1, x1 + o[0] * 0.1, z1 + o[1] * 0.1, WY - 2.2, WY - 1.7, CORDON, o, 2);
        b.wall(ix1, iz1, ix0, iz0, WY, WY + PH, shade(REDBRICK, 0.85), [-o[0], -o[1]], 2);
        b.quad([x0, WY + PH, z0], [x1, WY + PH, z1], [ix1, WY + PH, iz1], [ix0, WY + PH, iz0], STONE, [0, 1, 0]);
      }
      // the rampart's top: a fan from the middle, its rim split into 4 m pieces so it meets the bent faces
      for (let i = 0; i < G.length; i++) {
        const [x0, z0] = G[i], [x1, z1] = G[(i + 1) % G.length], n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 4));
        for (let s = 0; s < n; s++) {
          const pa = [x0 + ((x1 - x0) * s) / n, WY, z0 + ((z1 - z0) * s) / n], pb = [x0 + ((x1 - x0) * (s + 1)) / n, WY, z0 + ((z1 - z0) * (s + 1)) / n];
          b.tri([gx, WY, gz], pa, pb, TURF, [0, 1, 0]);
        }
      }
      // the point: the sentry box, and the cannon either side of it looking out
      const [pu, pv, du, dv] = POINTS[k], [sx, sz] = f.grid(pu - du * 8, pv - dv * 8);
      b.cyl(sx, sz, WY, WY + 3.4, 1.4, 1.4, 10, STONE);
      b.cyl(sx, sz, WY + 3.4, WY + 4.6, 1.6, 0.2, 10, COPPER);
      b.box(sx - 0.35, WY + 0.4, sz - 0.35, sx + 0.35, WY + 2.6, sz + 0.35, DARK);
      for (const side of [-1, 1]) {
        const cu2 = pu - du * 16 + dv * side * 9, cv2 = pv - dv * 16 - du * side * 9, [cx, cz] = f.grid(cu2, cv2), [ex, ez] = f.grid(cu2 + du * 4.2, cv2 + dv * 4.2);
        b.box(cx - 1, WY, cz - 1, cx + 1, WY + 0.8, cz + 1, col('#5a4632')); // the carriage
        b.rod([cx, WY + 1.1, cz], [ex, WY + 1.5, ez], 0.34, BRONZE);
      }
      out.glow.box(sx - 0.25, WY + 2.9, sz - 0.25, sx + 0.25, WY + 3.3, sz + 0.25, GLOW);
      out.obstacles.push({ g: [sx, sz], r: 1.8, a: 'stone' });
    });
  });

  // the water gate's two round towers, crenellated, a lantern on each
  for (const sg of [-1, 1]) {
    const tu = -A + T / 2, tv = VG + sg * (GATE + 9);
    push(tu, tv, (out) => {
      const b = out.plain, [x, z] = f.grid(tu, tv), H = 19;
      b.cyl(x, z, -1.5, H, 9.4, 9, 16, BRICK);
      b.cyl(x, z, H - 2.4, H - 1.9, 9.25, 9.25, 16, CORDON);
      b.cyl(x, z, H, H + 0.4, 9.4, 9.4, 16, STONE);
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2, mx = x + Math.cos(a) * 8.7, mz = z + Math.sin(a) * 8.7;
        b.box(mx - 0.8, H + 0.4, mz - 0.8, mx + 0.8, H + 1.9, mz + 0.8, BRICK);
      }
      for (let y = 5; y < H - 4; y += 6) { const a = sg > 0 ? 0 : Math.PI; b.box(x + Math.cos(a) * 9.1 - 0.3, y, z + Math.sin(a) * 9.1 - 0.3, x + Math.cos(a) * 9.1 + 0.3, y + 1.8, z + Math.sin(a) * 9.1 + 0.3, DARK); }
      out.glow.box(x - 0.3, H + 2.2, z - 0.3, x + 0.3, H + 2.8, z + 0.3, GLOW);
      out.obstacles.push({ g: [x, z], r: 9.6, a: 'stone' });
    });
  }

  // the hangars: brick halls under copper barrel vaults, their great doors (oxide red, half open) to the runway
  for (const hu of HANGARS) push(hu, HV, (out) => {
    const b = out.plain, [x, z] = f.grid(hu, HV), H = 8, N = 12;
    b.withPlacement(x, QY, z, yawV, () => {
      // (local: x across the hall, z along it toward the runway)
      b.box(-HW, 0, -HD, HW, H, HD, REDBRICK, { top: COPPER });
      for (let k = 0; k < N; k++) {
        const a0 = (k / N) * Math.PI, a1 = ((k + 1) / N) * Math.PI, R = HW + 0.3;
        const p = (a, zz) => [Math.cos(a) * R, H + Math.sin(a) * R * 0.55, zz];
        b.quad(p(a1, -HD - 0.5), p(a0, -HD - 0.5), p(a0, HD + 0.5), p(a1, HD + 0.5), k % 2 ? COPPER : COPPER2, [Math.cos((a0 + a1) / 2), Math.sin((a0 + a1) / 2), 0]);
        for (const sg of [-1, 1]) b.tri([0, H, sg * HD], p(a0, sg * HD), p(a1, sg * HD), shade(REDBRICK, 0.92), [0, 0, sg]);
      }
      // the doors: the dark opening, the two leaves pushed back, brick piers and a stone lintel over
      b.box(-HW + 3, 0, HD - 0.05, HW - 3, H + 5, HD + 0.12, DARK, { noTop: true });
      for (const sg of [-1, 1]) b.box(sg * (HW - 9) - 5, 0, HD + 0.12, sg * (HW - 9) + 5, H + 4.5, HD + 0.5, OXIDE);
      for (const sg of [-1, 1]) b.box(sg * HW - 2.6 * sg - 1.4, 0, HD, sg * HW - 2.6 * sg + 1.4, H + 1, HD + 1, BRICK, { top: STONE });
      b.box(-HW + 2, H + 5, HD, HW - 2, H + 6.2, HD + 0.9, STONE);
      // round windows along the sides
      for (let zz = -HD + 5; zz < HD - 4; zz += 6) for (const sg of [-1, 1]) b.box(sg * HW - 0.02 * sg - 0.04, 4.5, zz - 1, sg * HW + 0.06 * sg, 6.5, zz + 1, GLASS, { noTop: true });
    });
    const [lx, lz] = f.grid(hu, HV + HD + 1.2);
    out.glow.box(lx - 0.4, QY + H + 6.4, lz - 0.2, lx + 0.4, QY + H + 6.9, lz + 0.2, GLOW);
    out.obstacles.push({ g: [x, z], r: HD, a: 'stone' });
  });

  // the control tower: a square stone shaft, a clock on its two broad faces, the glazed cab on top under a copper
  // roof, and the flagpole above (the flag itself goes up and down: fortressLife.js)
  push(0, 40, (out) => {
    const b = out.plain, [x, z] = f.grid(0, 40);
    b.withPlacement(x, QY, z, yawV, () => {
      b.box(-5, 0, -5, 5, 21, 5, STONE);
      b.box(-5.3, 21, -5.3, 5.3, 21.6, 5.3, CORDON);
      b.box(-4.2, 21.6, -4.2, 4.2, 25.8, 4.2, STONE);
      b.box(-4.6, 25.8, -4.6, 4.6, 26.3, 4.6, CORDON);
      b.box(-4.4, 26.3, -4.4, 4.4, 30, 4.4, GLASS);
      for (const xx of [-4.4, -1.5, 1.5, 4.4]) for (const sg of [-1, 1]) { b.box(xx - 0.15, 26.3, sg * 4.4 - 0.15, xx + 0.15, 30, sg * 4.4 + 0.15, STONE); b.box(sg * 4.4 - 0.15, 26.3, xx - 0.15, sg * 4.4 + 0.15, 30, xx + 0.15, STONE); }
      b.box(-4.9, 30, -4.9, 4.9, 30.5, 4.9, COPPER);
      for (const [a, c] of [[[-4.9, -4.9], [4.9, -4.9]], [[4.9, -4.9], [4.9, 4.9]], [[4.9, 4.9], [-4.9, 4.9]], [[-4.9, 4.9], [-4.9, -4.9]]]) b.tri([a[0], 30.5, a[1]], [c[0], 30.5, c[1]], [0, 33, 0], COPPER2, [(a[0] + c[0]) / 2, 2, (a[1] + c[1]) / 2]);
      b.cyl(0, 0, 33, 44, 0.16, 0.1, 6, WHITE);
      // the clocks: a white face with a stone rim, its hands at ten to two
      for (const sg of [-1, 1]) {
        const zf = sg * 5.02;
        for (let k = 0; k < 16; k++) {
          const a0 = (k / 16) * Math.PI * 2, a1 = ((k + 1) / 16) * Math.PI * 2, P = (a, r2) => [Math.cos(a) * r2, 16 + Math.sin(a) * r2, zf];
          b.tri(P(a0, 0), sg > 0 ? P(a0, 2.2) : P(a1, 2.2), sg > 0 ? P(a1, 2.2) : P(a0, 2.2), WHITE, [0, 0, sg]);
          b.quad(P(a0, 2.2), P(a1, 2.2), P(a1, 2.6), P(a0, 2.6), CORDON, [0, 0, sg]);
        }
        b.rod([0, 16, zf + sg * 0.04], [-1.1, 16.9, zf + sg * 0.04], 0.09, IRON);
        b.rod([0, 16, zf + sg * 0.04], [1.5, 17.1, zf + sg * 0.04], 0.07, IRON);
      }
      b.box(-1.2, 0, 4.9, 1.2, 3, 5.15, DARK); // the door
    });
    out.glow.box(x - 4.5, QY + 27.5, z - 4.5, x + 4.5, QY + 28.8, z + 4.5, GLOW); // (the cab, lit at night)
    out.obstacles.push({ g: [x, z], r: 6, a: 'stone' });
  });

  // the rocket plane's shed by the flight-line berth: a little brick hall, its doors open, a stucco office beside
  push(ROCKET[0], ROCKET[1] + 16, (out) => {
    const b = out.plain, [x, z] = f.grid(ROCKET[0], ROCKET[1] + 16);
    b.withPlacement(x, QY, z, yawV, () => {
      b.box(-9, 0, -6, 9, 6.5, 6, REDBRICK);
      for (const sg of [-1, 1]) b.quad([sg * 9.6, 6.5, -6.6], [sg * 9.6, 6.5, 6.6], [0, 10, 6.6], [0, 10, -6.6], TILE, [sg, 1.4, 0]);
      for (const sg of [-1, 1]) b.tri([-9, 6.5, sg * 6], [9, 6.5, sg * 6], [0, 10, sg * 6], shade(REDBRICK, 0.92), [0, 0, sg]);
      b.box(-6, 0, -6.1, 6, 5.5, -5.95, DARK, { noTop: true });
      b.box(11, 0, -3, 17, 5, 4, STUCCO, { top: TILE });
      b.box(13, 1.2, -3.08, 15, 3.2, -3.02, GLASS, { noTop: true });
    });
    out.obstacles.push({ g: [x, z], r: 8, a: 'stone' });
  });
  // the berth itself: a stretch of quay edge painted in yellow and black, a sign on a post, two lamps
  push(BERTH[0], VQ + 1, (out) => {
    const b = out.plain, [x, z] = f.grid(BERTH[0], VQ + 1.2);
    b.withPlacement(x, QY, z, yawU, () => {
      for (let k = -6; k < 6; k++) b.box(-0.6, 0.02, k * 1.6, 0.6, 0.06, k * 1.6 + 1.6, k % 2 ? YELLOW : DARK);
    });
    const [sx, sz] = f.grid(BERTH[0] + 12, VQ + 3);
    b.cyl(sx, sz, QY, QY + 3.2, 0.1, 0.1, 5, IRON);
    b.withPlacement(sx, QY + 3.2, sz, yawV, () => { b.box(-1.3, 0, -0.06, 1.3, 1.2, 0.06, col('#1e3a5a')); b.box(-0.9, 0.35, 0.065, 0.9, 0.85, 0.08, YELLOW, { noTop: true }); });
    for (const sg of [-1, 1]) { const [lx, lz] = f.grid(BERTH[0] + sg * 11, VQ + 1.5); b.cyl(lx, lz, QY, QY + 4, 0.08, 0.08, 5, IRON); out.glow.box(lx - 0.2, QY + 4, lz - 0.2, lx + 0.2, QY + 4.5, lz + 0.2, GLOW); }
  });

  // the quay along the carrier: bollards, lamps, the mooring lines out to her side and a gangway up to it
  {
    const F = carrierFrame(r), [qx, qz] = toWorld(...f.grid(CU, VQ)), side = Math.sign(toCarrier(F, qx, qz)[0]) || 1;
    for (let u = CU - CHL + 20; u <= CU + CHL - 20; u += 40) push(u, VQ + 1.5, (out) => {
      const b = out.plain, [x, z] = f.grid(u, VQ + 1.5);
      b.cyl(x, z, QY, QY + 0.8, 0.35, 0.3, 8, IRON);
      const [hx, hz] = fromCarrier(F, side * (CHB - 0.5), (CU - u) * 1.08), [hgx, hgz] = toGrid(hx, hz);
      b.rod([x, QY + 0.6, z], [hgx, 6.5, hgz], 0.09, col('#3a3226'));
      const [lx, lz] = f.grid(u + 20, VQ + 3);
      b.cyl(lx, lz, QY, QY + 5, 0.09, 0.09, 5, IRON);
      out.glow.box(lx - 0.22, QY + 5, lz - 0.22, lx + 0.22, QY + 5.5, lz + 0.22, GLOW);
    });
    push(CU + 30, VQ + 4, (out) => {
      const b = out.plain, [x0, z0] = f.grid(CU + 30, VQ + 5), [hx, hz] = fromCarrier(F, side * CHB, -30), [x1, z1] = toGrid(hx, hz);
      const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz) || 1, nx = -dz / L * 1.2, nz = dx / L * 1.2;
      b.quad([x0 - nx, QY + 0.2, z0 - nz], [x0 + nx, QY + 0.2, z0 + nz], [x1 + nx, 10, z1 + nz], [x1 - nx, 10, z1 - nz], col('#6b6258'), [0, 1, 0]);
      for (const sg of [-1, 1]) b.rod([x0 + nx * sg, QY + 1.2, z0 + nz * sg], [x1 + nx * sg, 11, z1 + nz * sg], 0.05, IRON);
    });
  }

  // the garrison's things and people, the watch towers, the berth's gantry and buoys (those on the move:
  // life/fortressGuard.js; no townspeople stroll in here)
  planYard(push, { f, A, B, VQ, QY, WY, PAVE: py, BERTH, HANGARS, yawU, yawV });
  return S;
}
