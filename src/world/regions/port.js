// The mainland port: a long straight working waterfront on its own stretch
// of lagoon, with two deep docks cut into it, old riveted cranes along the quay,
// cargo yards of freight boxes, sacks and barrels, tanks, brick warehouses and a
// brick chimney, and cargo steamers tied up. From the quay a long arched causeway bridge runs
// far out across the water to a terminal island; boats pass under its arches.
import { hash, rngFrom } from '../../core/rng.js';
import { frame, boxSdf, buildPlanned, rngFor, quaySlab, col, shade, IRON, GLOW } from './kit.js';

// an old working harbour rather than a modern terminal: worn stone quays, brick warehouses with tiled roofs,
// riveted lattice cranes in oxide red and bottle green, cargo in weathered wooden boxes and sacks under canvas,
// and steamers with tall funnels
// the ground: trachyte paving (warm grey-brown blocks) in the working yards, brick herringbone behind,
// both crossed by white Istrian stone bands, as in the city's squares
const CONCRETE = col('#9a8d7a'), PAVE_BRICK = col('#b27a5c'), ISTRIA = col('#e4dccb'), ASPHALT = col('#8f8574'), RUST = col('#8a4a30');
const CONTAINERS = ['#9a4a34', '#4f6a72', '#b98a46', '#5e6e48', '#c9bda4', '#7a5a46', '#a8643e', '#56645c'].map(col);
const CRANE = col('#7a3a26'), CRANE2 = col('#3f5a44'), HULLS = ['#24282c', '#3a2a24', '#2b3530', '#4a2a24'].map(col);
const BRICKW = col('#a8644a'), TILES = col('#9a4f36'), CANVAS = col('#cdbf98'), PLANK = col('#8a6a48'), FUNNEL = col('#c9a45a');
const Q = 200; // the quay line, this far from the centre (v)
const DOCKS = [-330, 260], DOCK_W = 52, DOCK_L = 360;
const GANTRY = 455; // (u) the working gantry and the coaster under it, drawn and worked by attractions/gantryCrane.js
const SPAN = 24, DECK = 7, BW = 7; // the causeway: pier spacing, deck height, half width

// the port's land, as rectangles (u0, u1, v0, v1): the land behind the quay, cut by the docks
function rects(r) {
  if (r._rects) return r._rects;
  const U = r.U, out = [];
  let u = -U;
  for (const dc of [...DOCKS].sort((a, b) => a - b)) {
    out.push([u, dc - DOCK_W, Q, Q + r.D]);
    out.push([dc - DOCK_W, dc + DOCK_W, Q + DOCK_L, Q + r.D]); // behind the dock's head
    u = dc + DOCK_W;
  }
  out.push([u, U, Q, Q + r.D]);
  return (r._rects = out);
}
const rectSdf = (u, v, [u0, u1, v0, v1]) => boxSdf(u - (u0 + u1) / 2, v - (v0 + v1) / 2, (u1 - u0) / 2, (v1 - v0) / 2);
// the ships tied up: [u, v, half length, half beam, along u?]
function ships(r) {
  if (r._ships) return r._ships;
  const s = [];
  s.push([-80, Q - 9, 70, 8, true], [150, Q - 9, 55, 7, true]);
  for (const dc of DOCKS) s.push([dc - DOCK_W + 10, Q + 130, 60, 7, false]);
  return (r._ships = s);
}
// the causeway runs from the quay at u = r.bu out along -v to the terminal island
/** the causeway's spans: as near SPAN m as divides the water between the quay and the terminal evenly */
function spans(r) {
  if (r._spans) return r._spans;
  const L = Q - (-r.B + 60), n = Math.max(2, Math.round(L / SPAN));
  return (r._spans = { n, span: L / n });
}
function bridgeSdf(r, u, v) {
  if (v > Q || v < -r.B + 60) return 1e3;
  const { n, span } = spans(r), k = Math.round((Q - v) / span);
  if (k < 1 || k > n - 1) return 1e3;
  const pv = Q - k * span;
  return boxSdf(u - r.bu, v - pv, BW + 1.6, 1.6); // a pier: a wall across the deck's width (and its cutwaters)
}
function terminalSdf(r, u, v) {
  return boxSdf(u - r.bu, v + r.B, 90, 60);
}
/** the land alone (no ships, no causeway piers): the outline the map draws */
function landSdf(r, gx, gz) {
  const [u, v] = r.f.local(gx, gz);
  let d = terminalSdf(r, u, v);
  for (const q of rects(r)) d = Math.min(d, rectSdf(u, v, q));
  return d;
}
function sdf(r, gx, gz) {
  const [u, v] = r.f.local(gx, gz);
  let d = Math.min(bridgeSdf(r, u, v), terminalSdf(r, u, v));
  for (const q of rects(r)) d = Math.min(d, rectSdf(u, v, q));
  d = Math.min(d, boxSdf(u - GANTRY, v - (Q - 11), 25, 6.6)); // (the coaster loading under the gantry)
  for (const [su, sv, hl, hb, au] of ships(r)) d = Math.min(d, au ? boxSdf(u - su, v - sv, hl, hb) : boxSdf(u - su, v - sv, hb, hl));
  return d;
}

export default {
  kind: 'port', type: 'lagoon', label: 'Mainland port', group: 'Shores',
  names: ['Porto Marghera', 'Porto di Fusina', 'Darsena Industriale', 'Porto di San Leonardo', 'Terminal Nord', 'Porto di Malcontenta'],
  size: () => ({ ext: 1350 }),
  make(r) {
    r.f = frame(r.cx, r.cz, r.yaw);
    r.U = 640; r.D = 560; // the land: 1280 m of quay, 560 m deep
    r.B = 20 + r.h(3) * 40; // the terminal island, this far out the other way (a short causeway: ~160–200 m of water)
    r.bu = -520 + r.h(4) * 140; // where the causeway leaves the quay
  },
  sdf,
  blocksEdge(r, gx, gz) {
    const [u, v] = r.f.local(gx, gz);
    return v > Q - 25 || Math.abs(u - r.bu) < 40 || boxSdf(u - r.bu, v + r.B, 110, 80) < 0;
  },
  mapKind: () => 2,
  /**
   * The working barges' beat (grid space): a long loop in the basin off the
   * quay, clear of the ships tied up and east of the causeway. traffic.js
   * keeps a couple of barges going round it while you're in the port.
   */
  trafficLoop(r) {
    if (r._loop) return r._loop;
    const u0 = Math.max(-260, r.bu + 150), u1 = 520, v0 = Q - 75, v1 = Q - 245, pts = [];
    // a rounded rectangle, walked one way round
    const R = 80, corner = (cu, cv, a0) => { for (let k = 0; k <= 4; k++) { const a = a0 - (k / 4) * (Math.PI / 2); pts.push(r.f.grid(cu + Math.cos(a) * R, cv + Math.sin(a) * R)); } };
    corner(u1 - R, v0 - R, Math.PI / 2); // top to right
    corner(u1 - R, v1 + R, 0); // right to bottom
    corner(u0 + R, v1 + R, -Math.PI / 2); // bottom to left
    corner(u0 + R, v0 - R, Math.PI); // left to top
    return (r._loop = pts);
  },
  mapSdf: landSdf,
  mapShapes,
  build(out, r, ci, cj, quality, building) {
    buildPlanned(out, r, () => plan(r), ci, cj, quality, building);
  },
  spots(r) {
    return [
      { g: r.f.grid(0, Q - 120), look: r.f.grid(0, Q + 100) },
      { g: r.f.grid(r.bu + 170, Q - 120), look: r.f.grid(r.bu, Q - 60) },
      { g: r.f.grid(DOCKS[1], Q - 60), look: r.f.grid(DOCKS[1], Q + 200) },
    ];
  },
};

function plan(r) {
  const T = [], f = r.f;
  const [ux, uz] = f.dir(1, 0), [vx, vz] = f.dir(0, 1);
  const yawU = Math.atan2(ux, uz), yawV = Math.atan2(vx, vz);
  // the land: paved, quay-walled, in ~60 m pieces: trachyte in the yards by the water, brick herringbone
  // further back, white stone bands across both (a grid of them, like a campo's)
  const land = (u0, u1, v0, v1, y = 1.4) => {
    const n = Math.max(1, Math.ceil((u1 - u0) / 64)), m = Math.max(1, Math.ceil((v1 - v0) / 64));
    const px = -uz, pz = ux; // (across: obox's perpendicular)
    for (let a = 0; a < n; a++) for (let b = 0; b < m; b++) {
      const cu = u0 + (a + 0.5) * ((u1 - u0) / n), cv = v0 + (b + 0.5) * ((v1 - v0) / m);
      const [x, z] = f.grid(cu, cv);
      const hl = (u1 - u0) / n / 2 + 0.05, hw = (v1 - v0) / m / 2 + 0.05;
      const back = cv > Q + 250;
      T.push({ x, z, build(out) {
        const top = back ? shade(PAVE_BRICK, (a + b) % 2 ? 1 : 0.95) : shade(CONCRETE, (a + b) % 2 ? 1 : 0.95);
        quaySlab(out.plain, x, z, ux, uz, hl, hw, y, top);
        const band = (du, dv, along, len) => out.plain.obox(x + ux * du + px * dv, z + uz * du + pz * dv, along ? ux : px, along ? uz : pz, len, 0.35, y, y + 0.02, ISTRIA);
        for (let d = -hw + 8; d < hw - 4; d += 16) band(0, d, true, hl);
        for (let d = -hl + 8; d < hl - 4; d += 16) band(d, 0, false, hw);
      } });
    }
  };
  for (const q of rects(r)) land(...q);
  land(r.bu - 90, r.bu + 90, -r.B - 60, -r.B + 60);
  // gantry cranes along the quay and down the docks
  const crane = (u, v, along, k) => {
    const [x, z] = f.grid(u, v);
    T.push({ x, z, build(out) {
      const b = out.plain, yaw = along ? yawU : yawV;
      b.withPlacement(x, 1.4, z, yaw, () => {
        // an old riveted portal crane: four braced legs, a slewing cab with a pitched roof, and a lattice jib
        // reaching out over the water (two colours of harbour paint)
        const C = k % 3 ? CRANE : CRANE2, H = 14;
        for (const [a, c] of [[-4, -4], [4, -4], [4, 4], [-4, 4]]) b.box(a - 0.35, 0, c - 0.35, a + 0.35, H, c + 0.35, C);
        for (const c of [-4, 4]) { b.rod([-4, 1, c], [4, H - 1, c], 0.14, C); b.rod([4, 1, c], [-4, H - 1, c], 0.14, C); }
        for (const a of [-4, 4]) { b.rod([a, 1, -4], [a, H - 1, 4], 0.14, C); b.rod([a, 1, 4], [a, H - 1, -4], 0.14, C); }
        b.box(-4.6, H, -4.6, 4.6, H + 0.8, 4.6, C);
        // the cab: planked sides, small windows, a tiled pitched roof
        b.box(-2.6, H + 0.8, -1.5, 2.6, H + 4.6, 4.2, PLANK);
        b.box(-2.62, H + 2.6, -1.52, 2.62, H + 3.6, -1.48, col('#3b4a58'), { noTop: true });
        b.quad([-3, H + 4.6, -2], [-3, H + 4.6, 4.6], [0, H + 6.2, 4.6], [0, H + 6.2, -2], TILES, [-1, 1.8, 0]);
        b.quad([3, H + 4.6, -2], [3, H + 4.6, 4.6], [0, H + 6.2, 4.6], [0, H + 6.2, -2], TILES, [1, 1.8, 0]);
        b.box(1.2, H + 5, 2.5, 1.9, H + 7.5, 3.2, IRON); // the boiler's stovepipe
        // the jib: two lattice chords, angled up and out over the quay's edge, with braces between
        const tip = [0, H + 16, -26], root = [0, H + 1.4, -1.2];
        for (const sx of [-0.9, 0.9]) b.rod([root[0] + sx, root[1], root[2]], [tip[0] + sx * 0.4, tip[1], tip[2]], 0.18, C);
        for (let q = 1; q < 8; q++) {
          const t0 = q / 8, t1 = (q + 0.5) / 8;
          const P = (t, sx) => [sx * (0.9 - 0.5 * t), root[1] + (tip[1] - root[1]) * t, root[2] + (tip[2] - root[2]) * t];
          b.rod(P(t0, -1), P(t1, 1), 0.08, C);
          b.rod(P(t1, 1), P(t1 + 0.0625, -1), 0.08, C);
        }
        b.rod([0, H + 6.2, 3.6], tip, 0.07, IRON); // the luffing rope
        // the hook hanging from the jib's tip, a cargo sling on it
        const hd = 6 + ((k * 7) % 9);
        b.rod(tip, [0, tip[1] - hd, tip[2]], 0.05, IRON);
        b.box(-1.1, tip[1] - hd - 1.6, tip[2] - 1.1, 1.1, tip[1] - hd, tip[2] + 1.1, CONTAINERS[k % CONTAINERS.length]);
      });
      out.glow.box(x - 0.25, 22, z - 0.25, x + 0.25, 22.4, z + 0.25, GLOW);
      out.obstacles.push({ g: [x, z], r: 1 });
    } });
  };
  // quay cranes stand on the land, their booms reaching out over the -v water
  for (let u = -560, k = 0; u < 560; u += 70, k++) {
    if (DOCKS.some((dc) => Math.abs(u - dc) < DOCK_W + 14) || Math.abs(u - r.bu) < 30) continue;
    crane(u, Q + 14, false, k);
  }
  for (const dc of DOCKS) for (let v = Q + 70; v < Q + DOCK_L - 40; v += 90) crane(dc + DOCK_W + 14, v, true, v);
  // container stacks in blocks behind the quay
  for (let u = -600; u < 600; u += 40)
    for (let v = Q + 60; v < Q + r.D - 120; v += 34) {
      if (DOCKS.some((dc) => Math.abs(u - dc) < DOCK_W + 30) && v < Q + DOCK_L + 20) continue;
      if (hash(Math.round(u), Math.round(v), r.I * 7 + 9900) < 0.3) continue;
      if (Math.abs(u - r.bu) < 34 && v < Q + 110) continue; // (the causeway's ramp and gateway)
      const [x, z] = f.grid(u, v);
      T.push({ x, z, build(out) {
        const rng = rngFrom(Math.round(u), Math.round(v), 9901), b = out.plain;
        b.withPlacement(x, 1.4, z, yawU, () => {
          // a cargo yard bay: low stacks of weathered wooden freight boxes, sack piles under canvas, barrels
          for (let i = -1; i <= 1; i++) for (let j = 0; j < 3; j++) {
            const kind = rng(), z0 = j * 12.4 - 18.4, x0 = i * 2.8;
            if (kind < 0.55) {
              // three short stacks of crates with walkways between, each crate banded at its ends
              for (let q = 0; q < 3; q++) {
                const za = z0 + 0.6 + q * 3.6, hgt = 1 + Math.floor(rng() * 2.4), w = 1.0 + rng() * 0.25;
                let y = 0; // (each crate sits right on the one below)
                for (let h = 0; h < hgt; h++) {
                  const c = CONTAINERS[Math.floor(rng() * CONTAINERS.length)], ch = 1.5 + rng() * 0.3, ww = w - h * 0.08;
                  b.box(x0 - ww, y, za + h * 0.08, x0 + ww, y + ch, za + 2.8 - h * 0.08, c, { top: shade(c, 0.82), bottom: h > 0 });
                  for (const e of [za + 0.15, za + 2.65]) b.box(x0 - ww - 0.03, y, e - 0.1, x0 + ww + 0.03, y + ch, e + 0.1, shade(c, 0.65), { noTop: true });
                  y += ch;
                }
              }
            } else if (kind < 0.8) {
              // sacks heaped up under a tarpaulin
              b.box(x0 - 1.3, 0, z0 + 1, x0 + 1.3, 1.6, z0 + 11, CANVAS);
              b.quad([x0 - 1.3, 1.6, z0 + 1], [x0 - 1.3, 1.6, z0 + 11], [x0, 2.5, z0 + 11], [x0, 2.5, z0 + 1], shade(CANVAS, 0.92), [-1, 1.4, 0]);
              b.quad([x0 + 1.3, 1.6, z0 + 1], [x0 + 1.3, 1.6, z0 + 11], [x0, 2.5, z0 + 11], [x0, 2.5, z0 + 1], shade(CANVAS, 0.85), [1, 1.4, 0]);
            } else {
              // barrels on a pallet
              b.box(x0 - 1.3, 0, z0 + 1, x0 + 1.3, 0.25, z0 + 11, PLANK);
              for (let q = 0; q < 4; q++) b.cyl(x0, z0 + 2.3 + q * 2.5, 0.25, 1.55, 0.55, 0.55, 8, q % 2 ? RUST : col('#6a4a30'), { top: col('#4a3424') });
            }
          }
        });
      } });
    }
  // where the oil tanks were: two long salt warehouses, and between them a domed customs tower with a gilt ball
  for (let k = 0; k < 2; k++) {
    const [x, z] = f.grid(400 + k * 110, Q + r.D - 110);
    T.push({ x, z, build(out) {
      const b = out.plain;
      b.withPlacement(x, 1.4, z, yawV, () => {
        b.box(-14, 0, -48, 14, 1, 48, ISTRIA);
        b.box(-13.6, 1, -47.6, 13.6, 9, 47.6, col('#c99a72'), { noTop: true });
        for (let q = -40; q <= 40; q += 10) for (const sx of [-1, 1]) {
          b.box(sx * 13.62 - 0.02, 1, q - 2, sx * 13.62 + 0.02, 6.2, q + 2, col('#4a3a2c'), { noTop: true });
          b.box(sx * 13.65 - 0.03, 6.2, q - 2.4, sx * 13.65 + 0.03, 6.9, q + 2.4, ISTRIA, { noTop: true });
        }
        for (const sx of [-1, 1]) b.quad([sx * 14.6, 8.8, -48.6], [sx * 14.6, 8.8, 48.6], [0, 15, 48.6], [0, 15, -48.6], sx < 0 ? TILES : shade(TILES, 0.9), [sx * 6.2, 14.6, 0]);
        for (const sz of [-1, 1]) b.tri([-14, 9, sz * 47.6], [14, 9, sz * 47.6], [0, 14.8, sz * 47.6], col('#c99a72'), [0, 0, sz]);
      });
    } });
  }
  {
    const [x, z] = f.grid(455, Q + r.D - 110);
    T.push({ x, z, build(out) {
      const b = out.plain, G = col('#d8b04a');
      b.box(x - 7, 1.4, z - 7, x + 7, 14, z + 7, ISTRIA, { top: col('#cfc3a6') });
      b.cyl(x, z, 14, 20, 5.6, 5.6, 12, col('#e8dfcc'), { noTop: true });
      b.cyl(x, z, 20, 21, 6.2, 6.2, 12, ISTRIA, { noTop: true });
      b.dome(x, z, 21, 5.8, col('#7d9a8a'), 12, 5);
      b.cyl(x, z, 26.6, 28.5, 0.35, 0.3, 6, G, { noTop: true });
      b.dome(x, z, 28.4, 1.3, G, 8, 4);
      b.cyl(x, z, 27.4, 28.4, 0.5, 1.3, 8, G, { noTop: true });
    } });
  }
  // a bell tower for the harbour, and a little harbour master's house at its foot
  {
    const [x, z] = f.grid(-200, Q + 70);
    T.push({ x, z, build(out) {
      const b = out.plain, BR = col('#b5614a');
      b.box(x - 3.6, 1.4, z - 3.6, x + 3.6, 30, z + 3.6, BR, { top: ISTRIA });
      b.box(x - 3.9, 30, z - 3.9, x + 3.9, 31, z + 3.9, ISTRIA);
      for (const [cx, cz] of [[-3.1, -3.1], [3.1, -3.1], [3.1, 3.1], [-3.1, 3.1]]) b.box(x + cx - 0.5, 31, z + cz - 0.5, x + cx + 0.5, 36, z + cz + 0.5, ISTRIA, { noTop: true });
      b.box(x - 3.9, 36, z - 3.9, x + 3.9, 37, z + 3.9, ISTRIA);
      b.box(x - 1.1, 31, z - 1.1, x + 1.1, 33, z + 1.1, col('#8a6a2a'));
      b.cyl(x, z, 37, 44, 3.6, 0.2, 4, col('#7d9a8a'));
      out.glow.box(x - 0.3, 44, z - 0.3, x + 0.3, 44.4, z + 0.3, GLOW);
      b.withPlacement(x + 10, 1.4, z, yawU, () => {
        b.box(-5, 0, -4, 5, 7, 4, col('#e3c79f'));
        for (const sz of [-1, 1]) b.quad([-5.6, 6.8, sz * 4.6], [5.6, 6.8, sz * 4.6], [5.6, 9.4, 0], [-5.6, 9.4, 0], TILES, [0, 4.6, sz * 2.6]);
        for (const sx of [-1, 1]) b.tri([sx * 5, 7, -4], [sx * 5, 7, 4], [sx * 5, 9.2, 0], col('#e3c79f'), [sx, 0, 0]);
        for (const xx of [-2.5, 2.5]) b.box(xx - 0.6, 3.6, -4.03, xx + 0.6, 5.2, -4.01, col('#3b5a40'), { noTop: true });
        b.box(-0.8, 0, -4.03, 0.8, 2.6, -4.01, col('#4a3a2c'), { noTop: true });
      });
    } });
  }
  // the quay's edge: an Istrian stone kerb with iron bollards, lanterns, and clusters of mooring posts in the water
  for (let u = -620; u < 620; u += 12) {
    if (DOCKS.some((dc) => Math.abs(u - dc) < DOCK_W + 2) || Math.abs(u - r.bu) < 12) continue;
    const [x, z] = f.grid(u, Q + 1.2);
    const k = Math.round(u / 12);
    T.push({ x, z, build(out) {
      const b = out.plain;
      b.obox(x, z, ux, uz, 6.05, 1.0, 1.4, 1.62, ISTRIA);
      b.cyl(x, z, 1.62, 2.3, 0.26, 0.2, 8, IRON, { top: col('#1c1c1c') });
      if (k % 4 === 0) {
        const [lx, lz] = f.grid(u + 6, Q + 2.4);
        b.cyl(lx, lz, 1.4, 5.6, 0.1, 0.08, 6, IRON);
        b.box(lx - 0.3, 5.6, lz - 0.3, lx + 0.3, 6.3, lz + 0.3, IRON, { noTop: true });
        out.glow.box(lx - 0.22, 5.7, lz - 0.22, lx + 0.22, 6.2, lz + 0.22, GLOW);
      }
      if (k % 7 === 3) {
        // a briccola: three leaning oak piles lashed together
        const [px, pz] = f.grid(u, Q - 22);
        for (const [dx, dz] of [[0.4, 0], [-0.3, 0.35], [-0.2, -0.4]]) b.rod([px + dx * 1.6, -1, pz + dz * 1.6], [px + dx * 0.25, 4.2, pz + dz * 0.25], 0.16, col('#6a5038'));
        out.obstacles.push({ g: [px, pz], r: 1.0, a: 'pile' });
      }
    } });
  }
  // rows of plane trees between the yards and the warehouses
  for (let u = -590; u < 600; u += 22) {
    if (DOCKS.some((dc) => Math.abs(u - dc) < DOCK_W + 10)) continue;
    const [x, z] = f.grid(u, Q + r.D - 100);
    if (u > 330 && u < 580) continue; // (the salt warehouses)
    T.push({ x, z, build(out) {
      const b = out.plain;
      b.cyl(x, z, 1.4, 5.5, 0.35, 0.28, 6, col('#8a7a62'));
      b.dome(x, z, 4.6, 3.6, col('#6f8a45'), 8, 4, 1.1);
    } });
  }
  {
    const [x, z] = f.grid(-560, Q + r.D - 60);
    T.push({ x, z, build(out) {
      // an old brick works chimney with stone bands and a corbelled crown
      out.plain.box(x - 5, 1.4, z - 5, x + 5, 8, z + 5, BRICKW, { top: col('#cfc3a6') });
      for (let k = 0; k < 6; k++) out.plain.cyl(x, z, 8 + k * 9, 8 + (k + 1) * 9, 3.4 - k * 0.22, 3.4 - (k + 1) * 0.22, 10, k % 2 ? shade(BRICKW, 0.92) : BRICKW, { noTop: true });
      for (const y of [26, 44]) out.plain.cyl(x, z, y, y + 0.8, 3.0, 3.0, 10, col('#d9cdb4'), { noTop: true });
      out.plain.cyl(x, z, 62, 64, 2.3, 2.8, 10, col('#d9cdb4'), { top: col('#2a2420') });
    } });
  }
  // warehouses along the back
  for (let u = -500; u < 350; u += 90) {
    const [x, z] = f.grid(u, Q + r.D - 50);
    T.push({ x, z, build(out) {
      const b = out.plain;
      b.withPlacement(x, 1.4, z, yawU, () => {
        // a brick magazzino: stone plinth and quoins, arched loading doors, a tiled roof with a ridge
        b.box(-28, 0, -18, 28, 1.2, 18, col('#cfc3a6'));
        b.box(-27.6, 1.2, -17.6, 27.6, 10, 17.6, BRICKW, { noTop: true });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * 27.6 - 0.7, 1.2, sz * 17.6 - 0.7, sx * 27.6 + 0.7, 10, sz * 17.6 + 0.7, col('#d9cdb4'), { noTop: true });
        for (let k = -20; k <= 20; k += 10) {
          b.box(k - 2.2, 1.2, -17.66, k + 2.2, 5.6, -17.62, col('#4a3a2c'), { noTop: true });
          b.box(k - 2.6, 5.6, -17.7, k + 2.6, 6.4, -17.6, col('#d9cdb4'), { noTop: true }); // the arch's stone head
          b.box(k - 1, 7.4, -17.66, k + 1, 8.8, -17.62, col('#3b4a58'), { noTop: true }); // a window over it
        }
        b.box(-28.2, 10, -18.2, 28.2, 10.6, 18.2, col('#d9cdb4'), { noTop: true });
        for (const sz of [-1, 1]) b.quad([-28.8, 10.4, sz * 19], [28.8, 10.4, sz * 19], [28.8, 16.5, 0], [-28.8, 16.5, 0], sz < 0 ? TILES : shade(TILES, 0.9), [0, 19, sz * 6.1]);
        for (const sx of [-1, 1]) b.tri([sx * 28, 10.6, -18.2], [sx * 28, 10.6, 18.2], [sx * 28, 16.2, 0], BRICKW, [sx, 0, 0]);
      });
    } });
  }
  // the ships: long dark hulls, a white superstructure aft, containers on deck
  ships(r).forEach(([su, sv, hl, hb, au], k) => {
    const [x, z] = f.grid(su, sv);
    T.push({ x, z, build(out) {
      const b = out.plain, rng = rngFor(r, 400 + k), hullC = HULLS[k % HULLS.length];
      b.afloat(() => b.withPlacement(x, 0, z, au ? yawU : yawV, () => { // (moored: it floats)
        // an old cargo steamer: a dark riveted hull with a red boot-top, a wooden deck, a midships bridge
        // house in cream with a tall buff funnel, masts with derricks, and hatches under canvas
        b.box(-hb, -2, -hl + 6, hb, 5, hl - 8, hullC, { top: col('#8a6a48') });
        b.cyl(0, hl - 8, -2, 5, hb, 0.6, 8, hullC, { noTop: false }); // the bow, rounded
        b.box(-hb + 0.1, 0, -hl + 6.05, hb - 0.1, 0.8, hl - 8, col('#8a2a22'), { noTop: true });
        b.box(-hb - 0.05, 4.4, -hl + 6, hb + 0.05, 5, hl - 8, col('#d9cdb4'), { noTop: true }); // the sheer strake
        const mid = -hl * 0.15;
        b.box(-hb + 1, 5, mid - 6, hb - 1, 10, mid + 6, col('#e8dcc0'));
        b.box(-hb + 1.6, 10, mid - 4, hb - 1.6, 13, mid + 3, col('#e8dcc0'));
        b.box(-hb - 0.6, 12.4, mid + 0.5, hb + 0.6, 13.2, mid + 3, col('#e8dcc0')); // the bridge wings
        b.box(-hb + 1.6, 11.2, mid + 2.98, hb - 1.6, 12.2, mid + 3.02, col('#3b4a58'), { noTop: true });
        b.cyl(0, mid - 1.5, 13, 21, 1.5, 1.4, 10, FUNNEL, { noTop: true });
        b.cyl(0, mid - 1.5, 21, 22.5, 1.4, 1.4, 10, col('#1e1e1e'), { top: col('#111111') });
        b.box(-hb + 1.5, 5, -hl + 7, hb - 1.5, 8.5, -hl + 13, col('#e8dcc0')); // the poop house aft
        for (const mz of [-hl * 0.55, hl * 0.4]) {
          b.cyl(0, mz, 5, 20, 0.35, 0.25, 6, col('#6a4a30'), { noTop: true });
          for (const sx of [-1, 1]) b.rod([0, 7, mz], [sx * (hb - 1), 12, mz + 7], 0.12, col('#6a4a30')); // derricks
        }
        for (let a = -hl + 16; a < hl - 14; a += 11) {
          if (Math.abs(a + 5 - mid) < 9) continue;
          const c = rng() < 0.5 ? CANVAS : col('#5e6e48');
          b.box(-hb + 1.4, 5, a, hb - 1.4, 6.4, a + 7, c, { top: shade(c, 0.9) }); // a hatch under its tarpaulin
        }
      }));
      out.glow.box(x - 0.3, 22.2, z - 0.3, x + 0.3, 22.6, z + 0.3, GLOW);
    } });
  });
  // the causeway: from the quay's edge to the terminal island's, in even spans (so it reaches both shores),
  // round brick arches on stone piers with cutwaters, a paved deck between parapets, lanterns; at each end a
  // ramp down onto the paving, and on the quay a stone gateway
  const { n: NS, span: SP } = spans(r), stone = col('#d9cdb4'), brick = col('#b0664a');
  for (let k = 0; k < NS; k++) {
    const v = Q - k * SP;
    const [x, z] = f.grid(r.bu, v);
    T.push({ x, z, build(out) {
      const b = out.plain;
      b.withPlacement(x, 0, z, yawV, () => {
        // the pier at the far end of this span (the ends are the shores)
        if (k < NS - 1) {
          b.box(-BW - 1, -1.5, -SP - 1.6, BW + 1, DECK - 0.6, -SP + 1.6, stone);
          for (const sx of [-1, 1]) {
            // cutwaters, pointed, on both faces
            b.quad([sx * (BW + 1), -1.5, -SP - 1.6], [sx * (BW + 1), -1.5, -SP + 1.6], [sx * (BW + 3), -1.5, -SP], [sx * (BW + 3), -1.5, -SP], stone, [0, -1, 0]);
            for (const sz of [-1, 1]) b.quad([sx * (BW + 1), -1.5, -SP + sz * 1.6], [sx * (BW + 3), -1.5, -SP], [sx * (BW + 3), 2.4, -SP], [sx * (BW + 1), 2.4, -SP + sz * 1.6], stone, [sx, 0, sz]);
            b.tri([sx * (BW + 1), 2.4, -SP - 1.6], [sx * (BW + 1), 2.4, -SP + 1.6], [sx * (BW + 3), 2.4, -SP], shade(stone, 0.9), [0, 1, 0]);
          }
        }
        // the arch: a round soffit springing near the water at each pier, up to its crown under the deck,
        // with a stone ring of voussoirs on both faces
        const z0 = k === 0 ? 0 : -1.6, z1 = k === NS - 1 ? -SP : -SP + 1.6, L = z0 - z1, m = 22;
        const Y = (t) => 0.6 + (DECK - 2.2) * Math.sqrt(Math.max(0, Math.sin(Math.min(1, Math.max(0, t)) * Math.PI))); // (a rounder curve)
        for (let q = 0; q < m; q++) {
          const za = z0 - (q / m) * L, zb = z0 - ((q + 1) / m) * L, ya = Y(q / m), yb = Y((q + 1) / m);
          // the spandrel faces, stone, cut to the curve; the brick soffit under; a brick ring round the arch's mouth
          for (const sx of [-1, 1]) {
            b.quad([sx * BW, ya, za], [sx * BW, yb, zb], [sx * BW, DECK - 0.6, zb], [sx * BW, DECK - 0.6, za], stone, [sx, 0, 0]);
            b.quad([sx * (BW + 0.12), ya, za], [sx * (BW + 0.12), yb, zb], [sx * (BW + 0.12), yb + 0.7, zb], [sx * (BW + 0.12), ya + 0.7, za], brick, [sx, 0, 0]);
          }
          b.quad([-BW, ya, za], [BW, ya, za], [BW, yb, zb], [-BW, yb, zb], shade(brick, 0.8), [0, -1, 0]);
        }
        b.box(-BW - 0.4, DECK - 0.6, -SP, BW + 0.4, DECK, 0, stone, { top: ASPHALT }); // the deck, paved
        b.box(-BW - 0.5, DECK - 0.9, -SP, BW + 0.5, DECK - 0.6, 0, stone, { bottom: true, noTop: true }); // a string course
        for (const sx of [-1, 1]) {
          b.box(sx * (BW + 0.4) - 0.25, DECK, -SP, sx * (BW + 0.4) + 0.25, DECK + 1.1, 0, stone); // parapets
          b.box(sx * (BW + 0.4) - 0.32, DECK + 1.1, -SP, sx * (BW + 0.4) + 0.32, DECK + 1.25, 0, ISTRIA);
        }
      });
      if (k % 2 === 0) for (const sx of [-1, 1]) {
        const [lx, lz] = f.grid(r.bu + sx * (BW + 0.4), v - SP / 2);
        out.plain.cyl(lx, lz, DECK + 1.25, DECK + 5.2, 0.09, 0.07, 6, IRON);
        out.plain.box(lx - 0.3, DECK + 5.2, lz - 0.3, lx + 0.3, DECK + 5.9, lz + 0.3, IRON, { noTop: true });
        out.glow.box(lx - 0.22, DECK + 5.3, lz - 0.22, lx + 0.22, DECK + 5.8, lz + 0.22, GLOW);
      }
    } });
  }
  // the ramps down onto the land at both ends: an embanked stone approach with parapets
  const ramp = (v0, dir, len) => {
    const [x, z] = f.grid(r.bu, v0);
    T.push({ x, z, build(out) {
      const b = out.plain, y1 = 1.4, w = BW + 0.4;
      b.withPlacement(x, 0, z, yawV, () => {
        const Z = dir * len;
        b.quad([-w, DECK, 0], [w, DECK, 0], [w, y1, Z], [-w, y1, Z], ASPHALT, [0, 1, 0]);
        for (const sx of [-1, 1]) {
          b.quad([sx * w, y1 - 0.2, 0], [sx * w, y1 - 0.2, Z], [sx * w, y1, Z], [sx * w, DECK, 0], stone, [sx, 0, 0]);
          // the parapet, following the slope down
          b.quad([sx * (w + 0.25), DECK + 1.1, 0], [sx * (w + 0.25), y1 + 1.1, Z], [sx * (w + 0.25), y1, Z], [sx * (w + 0.25), DECK, 0], stone, [sx, 0, 0]);
          b.quad([sx * (w - 0.25), DECK + 1.1, 0], [sx * (w - 0.25), y1 + 1.1, Z], [sx * (w - 0.25), y1, Z], [sx * (w - 0.25), DECK, 0], shade(stone, 0.92), [-sx, 0, 0]);
          b.quad([sx * (w - 0.3), DECK + 1.25, 0], [sx * (w + 0.3), DECK + 1.25, 0], [sx * (w + 0.3), y1 + 1.25, Z], [sx * (w - 0.3), y1 + 1.25, Z], ISTRIA, [0, 1, 0]);
          b.box(sx * w - 0.5, y1, Z - dir * 1, sx * w + 0.5, y1 + 2, Z, ISTRIA); // a newel post at the foot
        }
        b.quad([-w, y1, 0], [w, y1, 0], [w, DECK, 0], [-w, DECK, 0], stone, [0, 0, -dir]); // (closed under the top)
      });
    } });
  };
  ramp(Q, 1, 64);
  ramp(-r.B + 60, -1, 36);
  // the gateway at the foot of the quay ramp: two stone piers with a round arch and a tiled cap
  {
    const [x, z] = f.grid(r.bu, Q + 70);
    T.push({ x, z, build(out) {
      const b = out.plain, w = BW + 0.6;
      b.withPlacement(x, 1.4, z, yawV, () => {
        for (const sx of [-1, 1]) {
          b.box(sx * w, 0, -2, sx * (w + 3.4), 9.5, 2, stone);
          b.box(sx * (w - 0.2), 0, -2.2, sx * (w + 3.6), 0.8, 2.2, ISTRIA);
        }
        const m = 10;
        for (let q = 0; q < m; q++) {
          const xa = -w + (q / m) * 2 * w, xb = -w + ((q + 1) / m) * 2 * w, t = (q + 0.5) / m;
          b.box(xa, 6.4 + 1.8 * Math.sin(t * Math.PI), -2, xb, 9.5, 2, stone, { bottom: true, noTop: true });
        }
        b.box(-w - 3.8, 9.5, -2.4, w + 3.8, 10.3, 2.4, ISTRIA);
        for (const sz of [-1, 1]) b.quad([-w - 4.2, 10.2, sz * 2.8], [w + 4.2, 10.2, sz * 2.8], [w + 4.2, 11.8, 0], [-w - 4.2, 11.8, 0], TILES, [0, 2.8, sz * 1.6]);
        for (const sx of [-1, 1]) b.tri([sx * (w + 4.2), 10.2, -2.8], [sx * (w + 4.2), 10.2, 2.8], [sx * (w + 4.2), 11.8, 0], TILES, [sx, 0, 0]);
      });
      for (const sx of [-1, 1]) {
        const [lx, lz] = f.grid(r.bu + sx * (BW + 2.3), Q + 67.6);
        out.glow.box(lx - 0.25, 7.5, lz - 0.25, lx + 0.25, 8.1, lz + 0.25, GLOW);
      }
    } });
  }
  // the terminal island at the far end: a station shed and a few cars
  {
    const [x, z] = f.grid(r.bu, -r.B - 20); // (beyond the foot of the ramp)
    T.push({ x, z, build(out) {
      const b = out.plain;
      b.withPlacement(x, 1.4, z, yawU, () => {
        // a stone customs house: arcaded front, a cornice and a low tiled hip roof
        b.box(-40, 0, -14, 40, 9, 14, col('#e2d6bc'), { noTop: true });
        for (let k = -36; k <= 36; k += 6) {
          b.box(k - 2, 1, -14.05, k + 2, 5.4, -14.01, col('#4a3a2c'), { noTop: true });
          b.box(k - 2.4, 5.4, -14.1, k + 2.4, 6, -14, col('#cfc3a6'), { noTop: true });
        }
        b.box(-41, 9, -15, 41, 10, 15, col('#cfc3a6'));
        for (const sz of [-1, 1]) b.quad([-41.5, 10, sz * 15.5], [41.5, 10, sz * 15.5], [34, 14, 0], [-34, 14, 0], TILES, [0, 15.5, sz * 4]);
        for (const sx of [-1, 1]) b.tri([sx * 41.5, 10, -15.5], [sx * 41.5, 10, 15.5], [sx * 34, 14, 0], shade(TILES, 0.9), [sx * 4, 7.5, 0]);
      });
      out.glow.box(x - 1, 10.1, z - 1, x + 1, 10.4, z + 1, GLOW);
    } });
  }
  return T;
}

export { Q as PORT_QUAY, DOCKS as PORT_DOCKS };
export { GANTRY as PORT_GANTRY };

/**
 * What the map draws over the port's land (grid-space polygons and lines): the
 * causeway as a deck, the ships tied up as hulls, the container stacks in
 * their rows, and the gantry cranes along the quay.
 */
function mapShapes(r) {
  const f = r.f, P = (u, v) => f.grid(u, v), out = [];
  const rect = (u0, u1, v0, v1) => [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)];
  // the causeway and the terminal's apron
  out.push({ poly: rect(r.bu - BW, r.bu + BW, -r.B + 60, Q), fill: '#c7b89a', stroke: '#7a6a52' });
  // container stacks, from the same rows the 3D port uses
  for (let u = -600; u < 600; u += 40)
    for (let v = Q + 60; v < Q + r.D - 120; v += 34) {
      if (DOCKS.some((dc) => Math.abs(u - dc) < DOCK_W + 30) && v < Q + DOCK_L + 20) continue;
      if (hash(Math.round(u), Math.round(v), r.I * 7 + 9900) < 0.3) continue;
      if (Math.abs(u - r.bu) < 34 && v < Q + 110) continue;
      // muted on the map: a yard of colour, not a barcode
      const c = ['#a98a74', '#8b9a94', '#c2a676', '#93a083', '#c9bda4', '#b08a6c'][Math.floor(hash(Math.round(u), Math.round(v), 9905) * 6)];
      out.push({ poly: rect(u - 18.5, u + 18.5, v - 4, v + 4), fill: c });
    }
  // the ships at the quays: dark hulls with a pointed bow and a white bridge aft
  for (const [su, sv, hl, hb, au] of ships(r)) {
    const pts = au
      ? [[su - hl, sv - hb], [su + hl - hb * 1.6, sv - hb], [su + hl, sv], [su + hl - hb * 1.6, sv + hb], [su - hl, sv + hb]]
      : [[su - hb, sv - hl], [su - hb, sv + hl - hb * 1.6], [su, sv + hl], [su + hb, sv + hl - hb * 1.6], [su + hb, sv - hl]];
    out.push({ poly: pts.map(([u, v]) => P(u, v)), fill: '#3b4652', stroke: '#1d242b' });
    const b0 = au ? rect(su - hl + 3, su - hl + 12, sv - hb + 1.5, sv + hb - 1.5) : rect(su - hb + 1.5, su + hb - 1.5, sv - hl + 3, sv - hl + 12);
    out.push({ poly: b0, fill: '#e8e2d4' });
  }
  // the gantry cranes: orange bars along the quay edge
  for (let u = -560; u < 560; u += 70) {
    if (DOCKS.some((dc) => Math.abs(u - dc) < DOCK_W + 14) || Math.abs(u - r.bu) < 30) continue;
    out.push({ poly: rect(u - 5, u + 5, Q + 9, Q + 19), fill: '#7a3a26' });
  }
  return out;
}
