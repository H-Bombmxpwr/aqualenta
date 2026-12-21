// The mainland port: a long straight industrial waterfront on its own stretch
// of lagoon, with two deep docks cut into it, gantry cranes along the quay,
// stacks of containers, oil tanks, warehouses and a striped chimney, and
// container ships tied up. From the quay a long arched causeway bridge runs
// far out across the water to a terminal island; boats pass under its arches.
import { hash, rngFrom } from '../../core/rng.js';
import { frame, boxSdf, buildPlanned, rngFor, quaySlab, col, shade, mix, IRON, GLOW, STONE } from './kit.js';

const CONCRETE = col('#a9a49a'), ASPHALT = col('#6e6c68'), RUST = col('#9a4e32');
const CONTAINERS = ['#b8402e', '#2f5d8c', '#e0a43a', '#3f7d4a', '#d9d4c8', '#7a4a7a', '#c86a2a', '#4a6a8a'].map(col);
const CRANE = col('#d7782a'), HULLS = ['#2b3a4a', '#6a2a24', '#23272b', '#2f4a3a'].map(col);
const Q = 200; // the quay line, this far from the centre (v)
const DOCKS = [-330, 260], DOCK_W = 52, DOCK_L = 360;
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
function bridgeSdf(r, u, v) {
  if (v > Q || v < -r.B - 40) return 1e3;
  const k = Math.round((v - Q) / SPAN);
  if (k >= 0 || Q + k * SPAN < -r.B + 30) return 1e3;
  const pv = Q + k * SPAN;
  return boxSdf(u - r.bu, v - pv, BW + 1, 1.6); // a pier: a wall across the deck's width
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
    r.B = 700 + r.h(3) * 150; // the terminal island, this far out the other way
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
      { g: r.f.grid(r.bu + 60, Q - 300), look: r.f.grid(r.bu, Q - 260) },
      { g: r.f.grid(DOCKS[1], Q - 60), look: r.f.grid(DOCKS[1], Q + 200) },
    ];
  },
};

function plan(r) {
  const T = [], f = r.f;
  const [ux, uz] = f.dir(1, 0), [vx, vz] = f.dir(0, 1);
  const yawU = Math.atan2(ux, uz), yawV = Math.atan2(vx, vz);
  // the land: concrete slabs, quay-walled, in ~60 m pieces
  const land = (u0, u1, v0, v1, y = 1.4) => {
    const n = Math.max(1, Math.ceil((u1 - u0) / 64)), m = Math.max(1, Math.ceil((v1 - v0) / 64));
    for (let a = 0; a < n; a++) for (let b = 0; b < m; b++) {
      const cu = u0 + (a + 0.5) * ((u1 - u0) / n), cv = v0 + (b + 0.5) * ((v1 - v0) / m);
      const [x, z] = f.grid(cu, cv);
      const hl = (u1 - u0) / n / 2 + 0.05, hw = (v1 - v0) / m / 2 + 0.05;
      T.push({ x, z, build(out) { quaySlab(out.plain, x, z, ux, uz, hl, hw, y, (a + b) % 2 ? CONCRETE : shade(CONCRETE, 0.94)); } });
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
        // four legs, a portal beam, the boom out over the water
        for (const [a, c] of [[-6, -8], [6, -8], [6, 8], [-6, 8]]) b.box(a - 0.6, 0, c - 0.6, a + 0.6, 34, c + 0.6, CRANE);
        b.box(-7, 34, -9, 7, 37, 9, CRANE);
        b.box(-1.2, 35, -50, 1.2, 37.5, 24, CRANE);
        b.box(-3, 37, -2, 3, 42, 6, col('#e8e2d4'));
        b.rod([0, 42, 2], [0, 37.5, -48], 0.15, IRON);
        b.rod([0, 42, 2], [0, 37.5, 22], 0.15, IRON);
        b.box(-1.4, 30, -30 + ((k * 13) % 24), 1.4, 31.5, -27 + ((k * 13) % 24), IRON); // the spreader
      });
      out.glow.box(x - 0.3, 42.2, z - 0.3, x + 0.3, 42.6, z + 0.3, col('#ff4a3a'));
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
      const [x, z] = f.grid(u, v);
      T.push({ x, z, build(out) {
        const rng = rngFrom(Math.round(u), Math.round(v), 9901), b = out.plain;
        b.withPlacement(x, 1.4, z, yawU, () => {
          for (let i = -1; i <= 1; i++) for (let j = 0; j < 3; j++) {
            const hgt = 1 + Math.floor(rng() * 4);
            for (let h = 0; h < hgt; h++) {
              const c = CONTAINERS[Math.floor(rng() * CONTAINERS.length)];
              b.box(i * 2.6 - 1.2, h * 2.6, j * 12.4 - 18.4, i * 2.6 + 1.2, h * 2.6 + 2.55, j * 12.4 - 6.4, c, { top: shade(c, 0.85) });
            }
          }
        });
      } });
    }
  // oil tanks and a striped chimney toward the back
  for (let k = 0; k < 6; k++) {
    const u = 380 + (k % 3) * 46, v = Q + r.D - 70 - Math.floor(k / 3) * 46;
    const [x, z] = f.grid(u, v);
    T.push({ x, z, build(out) {
      out.plain.cyl(x, z, 1.4, 16, 18, 18, 20, col('#dcd8cc'), { top: col('#b9b4a8') });
      out.plain.cyl(x, z, 15, 15.6, 18.3, 18.3, 20, RUST, { noTop: true });
    } });
  }
  {
    const [x, z] = f.grid(-560, Q + r.D - 60);
    T.push({ x, z, build(out) {
      for (let k = 0; k < 8; k++) out.plain.cyl(x, z, 1.4 + k * 11, 1.4 + (k + 1) * 11, 4 - k * 0.25, 4 - (k + 1) * 0.25, 10, k % 2 ? col('#f1ede4') : col('#c8443a'), { noTop: k < 7 });
      out.glow.box(x - 0.4, 90, z - 0.4, x + 0.4, 90.6, z + 0.4, col('#ff4a3a'));
    } });
  }
  // warehouses along the back
  for (let u = -500; u < 350; u += 90) {
    const [x, z] = f.grid(u, Q + r.D - 50);
    T.push({ x, z, build(out) {
      const b = out.plain;
      b.withPlacement(x, 1.4, z, yawU, () => {
        b.box(-28, 0, -18, 28, 11, 18, col('#c9c1b0'));
        b.box(-28.5, 11, -18.5, 28.5, 12, 18.5, col('#8f8a80'));
        for (let k = -20; k <= 20; k += 13) b.box(k - 3, 0, -18.06, k + 3, 6, -18.02, col('#5a5f64'), { noTop: true });
      });
    } });
  }
  // the ships: long dark hulls, a white superstructure aft, containers on deck
  ships(r).forEach(([su, sv, hl, hb, au], k) => {
    const [x, z] = f.grid(su, sv);
    T.push({ x, z, build(out) {
      const b = out.plain, rng = rngFor(r, 400 + k), hullC = HULLS[k % HULLS.length];
      b.withPlacement(x, 0, z, au ? yawU : yawV, () => {
        b.box(-hb, -2, -hl + 6, hb, 5, hl - 8, hullC, { top: col('#7a3a2a') });
        b.cyl(0, hl - 8, -2, 5, hb, 0.6, 8, hullC, { noTop: false }); // the bow, rounded
        b.box(-hb + 0.1, 0, -hl + 6.05, hb - 0.1, 0.8, hl - 8, col('#8a2a22'), { noTop: true });
        b.box(-hb + 1, 5, -hl + 7, hb - 1, 17, -hl + 16, col('#f1ede4'));
        b.box(-hb - 1, 15, -hl + 12, hb + 1, 17, -hl + 15, col('#f1ede4'));
        b.box(-1.2, 17, -hl + 9, 1.2, 22, -hl + 11, col('#c8443a'));
        for (let a = -hl + 20; a < hl - 14; a += 12.4) {
          const hgt = 1 + Math.floor(rng() * 4);
          for (let h = 0; h < hgt; h++) for (let i = -1; i <= 1; i++) {
            const c = CONTAINERS[Math.floor(rng() * CONTAINERS.length)];
            b.box(i * 2.6 - 1.2, 5 + h * 2.6, a, i * 2.6 + 1.2, 5 + h * 2.6 + 2.55, a + 12, c);
          }
        }
      });
      out.glow.box(x - 0.3, 22.2, z - 0.3, x + 0.3, 22.6, z + 0.3, GLOW);
    } });
  });
  // the causeway: piers every SPAN m, arches between, the deck on top, lamps along it
  for (let v = Q - SPAN, k = 0; v > -r.B + 30; v -= SPAN, k++) {
    const [x, z] = f.grid(r.bu, v);
    const [nx, nz] = f.grid(r.bu, v - SPAN);
    T.push({ x, z, build(out) {
      const b = out.plain, stone = col('#d9cdb4'), brick = col('#b0664a');
      b.withPlacement(x, 0, z, yawV, () => {
        b.box(-BW - 1, -1.5, -1.6, BW + 1, DECK - 1.2, 1.6, stone); // the pier
        // the arch to the next pier: a curved soffit made of flat steps
        const n = 6;
        for (let s = 0; s < n; s++) {
          const z0 = -1.6 - (s / n) * (SPAN - 3.2), z1 = -1.6 - ((s + 1) / n) * (SPAN - 3.2);
          const t = (s + 0.5) / n, y = DECK - 1.6 - (1 - Math.sin(t * Math.PI)) * 2.2; // springing low at the piers
          b.box(-BW, y, z1, BW, DECK - 0.6, z0, brick, { bottom: true, noTop: true });
        }
        b.box(-BW - 0.4, DECK - 0.6, -SPAN + 0.0, BW + 0.4, DECK, 0, col('#7a7670'), { top: ASPHALT }); // deck
        for (const sx of [-1, 1]) b.box(sx * (BW + 0.4) - 0.2, DECK, -SPAN, sx * (BW + 0.4) + 0.2, DECK + 1, 0, stone); // parapets
      });
      if (k % 2 === 0) {
        const [lx, lz] = f.grid(r.bu + BW, v - SPAN / 2);
        out.plain.cyl(lx, lz, DECK, DECK + 6, 0.1, 0.08, 5, IRON);
        out.glow.box(lx - 0.25, DECK + 6, lz - 0.25, lx + 0.25, DECK + 6.4, lz + 0.25, GLOW);
      }
    } });
  }
  // the terminal island at the far end: a station shed and a few cars
  {
    const [x, z] = f.grid(r.bu, -r.B);
    T.push({ x, z, build(out) {
      const b = out.plain;
      b.withPlacement(x, 1.4, z, yawU, () => {
        b.box(-40, 0, -14, 40, 9, 14, col('#e8e2d4'));
        b.box(-42, 9, -16, 42, 10, 16, col('#7a7670'));
        for (let k = -36; k <= 36; k += 6) b.box(k - 2, 1, -14.05, k + 2, 7, -14.01, col('#3a4a5a'), { noTop: true });
      });
      out.glow.box(x - 1, 10.1, z - 1, x + 1, 10.4, z + 1, GLOW);
    } });
  }
  return T;
}

export { Q as PORT_QUAY, DOCKS as PORT_DOCKS };

/**
 * What the map draws over the port's land (grid-space polygons and lines): the
 * causeway as a deck, the ships tied up as hulls, the container stacks in
 * their rows, and the gantry cranes along the quay.
 */
function mapShapes(r) {
  const f = r.f, P = (u, v) => f.grid(u, v), out = [];
  const rect = (u0, u1, v0, v1) => [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)];
  // the causeway and the terminal's apron
  out.push({ poly: rect(r.bu - BW, r.bu + BW, -r.B + 60, Q), fill: '#9d988d', stroke: '#5f5b53' });
  // container stacks, from the same rows the 3D port uses
  for (let u = -600; u < 600; u += 40)
    for (let v = Q + 60; v < Q + r.D - 120; v += 34) {
      if (DOCKS.some((dc) => Math.abs(u - dc) < DOCK_W + 30) && v < Q + DOCK_L + 20) continue;
      if (hash(Math.round(u), Math.round(v), r.I * 7 + 9900) < 0.3) continue;
      // muted on the map: a yard of colour, not a barcode
      const c = ['#b98a7c', '#8b9bab', '#c9b07c', '#8fa48f', '#a3909f', '#bf9a7c'][Math.floor(hash(Math.round(u), Math.round(v), 9905) * 6)];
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
    out.push({ poly: rect(u - 7, u + 7, Q + 4, Q + 24), fill: '#d7782a' });
  }
  return out;
}
