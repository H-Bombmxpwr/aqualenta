// The flight-test station inside the sea fortress's old walls (seaFortress.js calls planTest), as such places were about
// 1960, all white steel, concrete and orange paint: numbered hangars, a control tower with a big slanting glass cab,
// mission control between its tracking dishes, an engine test stand whose flame trench opens out over the outer wall,
// the rocket plane's open hangar with its fuel tanks, a wind tunnel's ring of pipe, laboratories, and odd prototypes
// parked along the far side. What moves (the dishes, the engine runs, the second rocket plane being worked on) is
// life/testStation.js; the vehicles and people are fortressYard.js.
import { col, shade, GLOW, IRON } from './kit.js';

const WHITE = col('#eceae2'), PANEL = col('#d9dcda'), ORANGE = col('#e0662a'), CONCRETE = col('#b3afa5'), DARK = col('#23272b'), GLASS = col('#28404e');
const STEEL = col('#8f989d'), PALE = col('#9db4bd'), BLACK = col('#1c1d1f'), RED = col('#b8372a'), YELLOW = col('#d8b23a'), SILVER = col('#c3c8cb'), SOOT = col('#4a453f');

/** where the moving parts go, in the fortress's (u, v), with heights above its yard (y) */
export const TEST = {
  dishes: [{ u: -46, v: 34, y: 9, r: 9 }, { u: 57, v: 54, y: 5.5, r: 5 }, { u: 30, v: 18, y: 8.8, r: 2.4 }],
  cameras: [{ u: -30, v: 60, y: 1.5 }, { u: 30, v: 64, y: 1.5 }, { u: -90, v: 224, y: 1.5 }, { u: 90, v: 224, y: 1.5 }], // the tracking cameras
  radar: { u: 52, v: 18, y: 11 }, // mission control's turning aerial
  stand: { u: 314, v: 96, nozzle: 15.2, slot: [9, 11.2] }, // the engine's mouth (y), and the trench's (m toward the wall, y)
  shop: { u: -285, v: 35 }, // the rocket plane's hangar
  vents: [{ u: -318, v: 60, y: 13 }, { u: -318, v: 78, y: 13 }, { u: -304, v: 6, y: 3.2 }, { u: -266, v: 6, y: 3.2 }, { u: 300, v: 205, y: 13 }],
};

// a figure 1..9 as seven bars, h high, on a face looking along z's sign `n`
const SEG = { 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc' };
function figure(b, k, x, y, z, h, c, n) {
  const w = h * 0.55, t = h * 0.15, s = n; // (read from the front, whichever side that is)
  const bar = (x0, y0, x1, y1) => b.box(Math.min(x + s * x0, x + s * x1), y + y0, z - 0.03, Math.max(x + s * x0, x + s * x1), y + y1, z + 0.03, c);
  const A = { a: [-w / 2, h - t, w / 2, h], g: [-w / 2, h / 2 - t / 2, w / 2, h / 2 + t / 2], d: [-w / 2, 0, w / 2, t], f: [-w / 2, h / 2, -w / 2 + t, h], b: [w / 2 - t, h / 2, w / 2, h], e: [-w / 2, 0, -w / 2 + t, h / 2], c: [w / 2 - t, 0, w / 2, h / 2] };
  for (const q of SEG[k]) bar(...A[q]);
}

/** a low arched roof over x -hw..hw, z z0..z1, springing from height H: ribbed white steel, `rise` high */
function arch(b, hw, z0, z1, H, rise, under = false) {
  const N = 10;
  for (let k = 0; k < N; k++) {
    const p = (t) => { const x = -hw + 2 * hw * t; return [x, H + rise * (1 - (x / hw) ** 2)]; };
    const [xa, ya] = p(k / N), [xb, yb] = p((k + 1) / N), n = [(ya - yb), (xb - xa), 0];
    b.quad([xa, ya, z0], [xb, yb, z0], [xb, yb, z1], [xa, ya, z1], k % 2 ? WHITE : PANEL, n);
    if (under) b.quad([xa, ya - 0.15, z0], [xb, yb - 0.15, z0], [xb, yb - 0.15, z1], [xa, ya - 0.15, z1], PALE, [-n[0], -n[1], 0]);
  }
}
/** the flat end under that arch, from height y0 up */
function gable(b, hw, z, y0, H, rise, c, nz) {
  const N = 10, y = (x) => H + rise * (1 - (x / hw) ** 2);
  for (let k = 0; k < N; k++) { const a = -hw + (2 * hw * k) / N, d = a + (2 * hw) / N; b.quad([a, y0, z], [d, y0, z], [d, y(d), z], [a, y(a), z], c, [0, 0, nz]); }
}

/** a round tank on legs: liquid oxygen, or the like */
function ball(b, x, z, r) {
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; b.rod([x + Math.cos(a) * r * 0.95, 0, z + Math.sin(a) * r * 0.95], [x + Math.cos(a) * r * 0.9, r + 1.4, z + Math.sin(a) * r * 0.9], 0.18, STEEL); }
  b.dome(x, z, r + 1.4, r, WHITE, 14, 5);
  for (let i = 0; i < 4; i++) { const p0 = (i / 4) * Math.PI / 2, p1 = ((i + 1) / 4) * Math.PI / 2, y = (p) => r + 1.4 - Math.sin(p) * r; b.cyl(x, z, y(p1), y(p0), Math.cos(p1) * r, Math.cos(p0) * r, 14, i ? PANEL : ORANGE, { noTop: true }); }
  b.cyl(x, z, 2 * r + 1.3, 2 * r + 2.2, 0.3, 0.3, 8, STEEL);
  b.rod([x + r + 0.4, 0, z], [x + r * 0.5, 2 * r + 1.6, z], 0.07, IRON); b.rod([x + r + 1.1, 0, z], [x + r * 0.5 + 0.7, 2 * r + 1.6, z], 0.07, IRON); // the ladder
}

/** a pipe of radius r through points [[x, z], ...] at height y, square ends mitred by a sphere-ish collar */
function pipe(b, pts, y, r, c, bands) {
  const N = 14;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), dx = (q[0] - p[0]) / L, dz = (q[1] - p[1]) / L;
    const n = Math.max(1, Math.round(L / 6)), rr = bands[i];
    for (let s = 0; s < n; s++) {
      const t0 = (s / n) * L, t1 = ((s + 1) / n) * L, R0 = rr ? rr(t0 / L) : r, R1 = rr ? rr(t1 / L) : r;
      for (let k = 0; k < N; k++) {
        const a0 = (k / N) * Math.PI * 2, a1 = ((k + 1) / N) * Math.PI * 2;
        const P = (t, a, R) => [p[0] + dx * t - dz * Math.cos(a) * R, y + Math.sin(a) * R, p[1] + dz * t + dx * Math.cos(a) * R], m = (a0 + a1) / 2;
        b.quad(P(t0, a0, R0), P(t1, a0, R1), P(t1, a1, R1), P(t0, a1, R0), s % 2 ? c : shade(c, 0.94), [-dz * Math.cos(m), Math.sin(m), dx * Math.cos(m)]);
      }
      // a stiffening ring at each joint
      if (s) for (let k = 0; k < N; k++) { const a0 = (k / N) * Math.PI * 2, a1 = ((k + 1) / N) * Math.PI * 2, P = (a) => [p[0] + dx * t0 - dz * Math.cos(a) * (R0 + 0.12), y + Math.sin(a) * (R0 + 0.12), p[1] + dz * t0 + dx * Math.cos(a) * (R0 + 0.12)]; b.rod(P(a0), P(a1), 0.12, STEEL); }
    }
    // the corner: a drum on its end
    const R = Math.max(r, rr ? rr(0) : 0) + 0.25; b.cyl(p[0], p[1], y - R, y + R, R, R, 14, shade(c, 0.9)); b.cyl(p[0], p[1], 0, y - R, 1.1, 1.1, 8, CONCRETE);
  }
}

/**
 * The station, into seaFortress.js's plan. push(u, v, build(out)) puts one thing on the cell it stands in; F: its
 * figures { f (its frame), QY, PAVE, HANGARS, HV, HD, HW, yawU (facing +u), yawV (facing +v) }.
 */
export function planTest(push, F) {
  const { f, QY, HANGARS, HV, HD, HW, yawU, yawV } = F;
  const put = (u, v, yaw, model, solid = 0) => push(u, v, (out) => {
    const [x, z] = f.grid(u, v);
    out.plain.withPlacement(x, QY, z, yaw, () => model(out.plain));
    if (solid) out.obstacles.push({ g: [x, z], r: solid, a: 'stone' });
  });
  const glow = (u, v, y, w = 0.4, h = 0.4, c = GLOW) => push(u, v, (out) => { const [x, z] = f.grid(u, v); out.glow.box(x - w, QY + y, z - w, x + w, QY + y + h, z + w, c); });

  // ---- the hangars: white ribbed steel under low arched roofs, an orange band and a number over the great doors ----
  HANGARS.forEach((hu, k) => {
    put(hu, HV, yawV, (b) => {
      const H = 9, rise = 4.5;
      b.box(-HW, 0, -HD, HW, H, HD, WHITE, { noTop: true });
      for (let x = -HW + 2; x < HW; x += 2.2) for (const s of [-1, 1]) b.box(x - 0.06, 0, s > 0 ? HD : -HD - 0.08, x + 0.06, H, s > 0 ? HD + 0.08 : -HD, PANEL);
      for (let z = -HD + 2; z < HD; z += 2.2) for (const s of [-1, 1]) b.box(s > 0 ? HW : -HW - 0.08, 0, z - 0.06, s > 0 ? HW + 0.08 : -HW, H, z + 0.06, PANEL);
      arch(b, HW + 0.4, -HD - 0.6, HD + 0.6, H, rise);
      gable(b, HW, HD, H, H, rise, PANEL, 1); gable(b, HW, -HD, H, H, rise, PANEL, -1);
      b.box(-HW - 0.1, H - 1.2, HD, HW + 0.1, H + 0.2, HD + 0.35, ORANGE);
      figure(b, k + 1, 0, H + 0.8, HD + 0.08, 2.4, BLACK, 1);
      // the doors: the opening, its lamps far back inside, and the leaves run aside on their rails
      b.box(-HW + 5, 0, HD - 0.05, HW - 5, H - 1.2, HD + 0.06, DARK, { noTop: true });
      for (const s of [-1, 1]) for (const [q, c] of [[0, PALE], [1, shade(PALE, 0.92)]]) b.box(s * (HW - 5.4 + q * 2.4) - 2.6, 0, HD + 0.1 + q * 0.22, s * (HW - 5.4 + q * 2.4) + 2.6, H - 1.3, HD + 0.3 + q * 0.22, c);
      b.box(-HW, 5.4, -HD - 0.06, HW, 6.8, -HD + 0.02, GLASS, { noTop: true }); // the ribbon of windows along the back
      for (const s of [-1, 1]) b.box(s * HW - 0.07, 5.4, -HD + 2, s * HW + 0.07, 6.8, HD - 2, GLASS, { noTop: true });
    });
    push(hu, HV + HD, (out) => {
      const [x, z] = f.grid(hu, HV), [lx, lz] = f.grid(hu, HV + HD);
      out.glow.withPlacement(lx, QY, lz, yawV, () => { for (const q of [-9, 0, 9]) out.glow.box(q - 2, 6.4, 0.08, q + 2, 6.7, 0.12, GLOW); });
      out.obstacles.push({ g: [x, z], r: HD, a: 'stone' });
    });
  });

  // ---- the control tower: a slim white shaft ringed in orange, a cab of slanting glass, the flag's mast on top ----
  push(0, 40, (out) => {
    const b = out.plain, [x, z] = f.grid(0, 40);
    b.withPlacement(x, QY, z, yawV, () => {
      b.box(-9, 0, -6, 9, 4.4, 6, WHITE); b.box(-9.05, 1.6, -6.05, 9.05, 3.1, 6.05, GLASS, { noTop: true }); b.box(-9.4, 4.4, -6.4, 9.4, 4.8, 6.4, PANEL);
      b.box(-1.4, 0, 5.9, 1.4, 2.8, 6.15, DARK); b.box(-2.4, 3.0, 6, 2.4, 3.3, 9, ORANGE, { bottom: true }); // the door, under its canopy
      for (const s of [-1, 1]) b.rod([s * 2.1, 0, 8.7], [s * 2.1, 3, 8.7], 0.08, STEEL);
      for (let y = 4.8, k = 0; y < 21; y += 2.7, k++) b.cyl(0, 0, y, y + 2.7, 3.1, 3.1, 16, k % 3 === 2 ? ORANGE : WHITE, { noTop: true });
      b.cyl(0, 0, 21, 23.4, 3.1, 6, 16, PANEL); b.cyl(0, 0, 23.4, 23.8, 6.7, 6.7, 16, WHITE);
      b.cyl(0, 0, 23.8, 28.6, 5.3, 6.5, 16, GLASS, { noTop: true });
      for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; b.rod([Math.cos(a) * 5.35, 23.8, Math.sin(a) * 5.35], [Math.cos(a) * 6.55, 28.6, Math.sin(a) * 6.55], 0.1, WHITE); b.rod([Math.cos(a) * 6.6, 23.8, Math.sin(a) * 6.6], [Math.cos(a) * 6.6, 24.9, Math.sin(a) * 6.6], 0.04, IRON); }
      b.cyl(0, 0, 28.6, 29.3, 7.1, 7.1, 16, WHITE, { top: PANEL }); b.cyl(0, 0, 28.5, 28.6, 0.1, 7.1, 16, PANEL, { noTop: true });
      b.cyl(0, 0, 29.3, 33, 1.4, 1.1, 10, ORANGE); b.cyl(0, 0, 33, 44, 0.16, 0.1, 6, WHITE);
      for (const [q, h] of [[3.8, 5], [-3.8, 4], [2.4, 3]]) { b.rod([q, 29.3, q * 0.4], [q, 29.3 + h, q * 0.4], 0.05, IRON); b.rod([q - 0.6, 29.3 + h * 0.8, q * 0.4], [q + 0.6, 29.3 + h * 0.8, q * 0.4], 0.04, IRON); }
    });
    out.glow.cyl(x, z, QY + 24.6, QY + 27.4, 5.62, 6.3, 16, GLOW, { noTop: true }); // (the cab, lit at night)
    out.glow.box(x - 0.3, QY + 32.6, z - 0.3, x + 0.3, QY + 33.2, z + 0.3, col('#ff3a22'));
    out.obstacles.push({ g: [x, z], r: 7, a: 'stone' });
  });

  // ---- mission control: long, low and white, a ribbon of window right round it, aerials on the roof ----
  put(42, 18, yawV, (b) => {
    b.box(-18, 0, -8, 18, 7.6, 8, WHITE, { top: CONCRETE });
    for (const [y0, y1] of [[1.4, 3.1], [4.9, 6.5]]) b.box(-18.06, y0, -8.06, 18.06, y1, 8.06, GLASS, { noTop: true });
    for (let x = -18; x <= 18; x += 3) for (const s of [-1, 1]) b.box(x - 0.14, 0, s * 8.1 - 0.1, x + 0.14, 7.6, s * 8.1 + 0.1, WHITE);
    b.box(-18.5, 7.6, -8.5, 18.5, 8.2, 8.5, PANEL); b.box(-18.55, 7.75, -8.55, 18.55, 8.0, 8.55, ORANGE, { noTop: true });
    b.box(-2.6, 0, 8, 2.6, 3.2, 8.3, DARK); b.box(-4, 3.3, 8, 4, 3.7, 12, WHITE, { bottom: true }); for (const s of [-1, 1]) b.rod([s * 3.6, 0, 11.6], [s * 3.6, 3.3, 11.6], 0.1, ORANGE);
    b.box(6, 8.2, -4, 14, 10.4, 3, PANEL); b.box(5.95, 9, -4.05, 14.05, 9.7, 3.05, GLASS, { noTop: true }); // the plant room, under the radar
    for (const [x, h] of [[-15, 9], [-12, 6], [0, 7]]) { b.rod([x, 8.2, -5], [x, 8.2 + h, -5], 0.08, WHITE); for (let y = h * 0.5; y < h; y += 0.8) b.rod([x - 0.9, 8.2 + y, -5], [x + 0.9, 8.2 + y, -5], 0.035, STEEL); }
  }, 10);
  glow(42, 26.4, 3.0, 1.6, 0.2);
  // the pedestals its dishes and tracking cameras turn on
  for (const D of TEST.dishes.slice(0, 2)) put(D.u, D.v, yawV, (b) => {
    const r = D.r * 0.32;
    b.cyl(0, 0, 0, 1, r * 2, r * 1.9, 12, CONCRETE); b.cyl(0, 0, 1, D.y - 1, r * 1.25, r * 0.9, 12, WHITE); b.cyl(0, 0, D.y - 1, D.y, r * 1.3, r * 1.3, 12, ORANGE);
    b.box(-r * 0.4, 1, r * 0.9, r * 0.4, 3, r * 1.3, DARK); b.box(-r * 3, 0, -r * 1.5, -r * 2, 2.6, r * 1.5, PANEL);
  }, D.r * 0.6);
  for (const C of TEST.cameras) put(C.u, C.v, yawV, (b) => { b.cyl(0, 0, 0, C.y - 0.2, 2.4, 2.4, 12, CONCRETE); b.cyl(0, 0, C.y - 0.2, C.y, 0.9, 0.9, 10, STEEL); for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283, q = ((k + 1) / 8) * 6.283; b.rod([Math.cos(a) * 2.3, C.y - 0.2, Math.sin(a) * 2.3], [Math.cos(a) * 2.3, C.y + 0.8, Math.sin(a) * 2.3], 0.04, YELLOW); if (k) b.rod([Math.cos(a) * 2.3, C.y + 0.8, Math.sin(a) * 2.3], [Math.cos(q) * 2.3, C.y + 0.8, Math.sin(q) * 2.3], 0.04, YELLOW); } });

  // ---- the engine test stand: a concrete block with a trench through it, bent to throw the flame out over the outer
  // wall, and a steel tower on top holding a rocket's stage by its shoulders (+z is out over the wall) ----
  const S = TEST.stand;
  put(S.u, S.v, yawU, (b) => {
    for (const s of [-1, 1]) { b.box(Math.min(s * 3, s * 8), 0, -9, Math.max(s * 3, s * 8), 9.4, 8, CONCRETE); b.box(Math.min(s * 3, s * 3.8), 9.4, -3.6, Math.max(s * 3, s * 3.8), 13.2, 10, shade(CONCRETE, 0.92)); }
    b.box(-3, 0, -9, 3, 9.0, 8, shade(CONCRETE, 0.85), { top: SOOT });
    b.box(-3, 9, -9, 3, 14, -3.4, CONCRETE);
    // the bucket: from straight down to straight out, blackened
    const C = [[-3.4, 14], [-2.8, 12], [-1.4, 10.4], [1.2, 9.5], [10, 9.2]];
    for (let i = 0; i < C.length - 1; i++) b.quad([-3, C[i][1], C[i][0]], [3, C[i][1], C[i][0]], [3, C[i + 1][1], C[i + 1][0]], [-3, C[i + 1][1], C[i + 1][0]], i % 2 ? SOOT : BLACK, [0, 1, 0.6]);
    // the tower: four legs in orange and white, floors with rails, braces, a crane's arm
    for (const x of [-4.2, 4.2]) for (const z of [-4.2, 4.2]) for (let y = 9.4, k = 0; y < 31; y += 2.4, k++) b.box(x - 0.3, y, z - 0.3, x + 0.3, Math.min(31, y + 2.4), z + 0.3, k % 2 ? WHITE : ORANGE);
    for (const y of [18, 23, 28]) {
      for (const [x0, x1, z0, z1] of [[-5, 5, -5, -2], [-5, 5, 2, 5], [-5, -2, -2, 2], [2, 5, -2, 2]]) b.box(x0, y, z0, x1, y + 0.18, z1, STEEL, { bottom: true });
      for (const s of [-1, 1]) { b.rod([-5, y + 1.1, s * 5], [5, y + 1.1, s * 5], 0.05, YELLOW); b.rod([s * 5, y + 1.1, -5], [s * 5, y + 1.1, 5], 0.05, YELLOW); }
    }
    for (const [y0, y1] of [[13.4, 18], [18, 23], [23, 28]]) for (const s of [-1, 1]) { b.rod([s * 4.2, y0, -4.2], [s * 4.2, y1, 4.2], 0.12, STEEL); b.rod([-4.2, y0, s * 4.2], [4.2, y1, s * 4.2], 0.12, STEEL); }
    b.box(-4.5, 31, -4.5, 4.5, 31.4, 4.5, STEEL, { bottom: true }); b.box(-0.4, 31.4, -9, 0.4, 32.2, 9, YELLOW, { bottom: true }); b.rod([0, 31.4, -8.4], [0, 26, -8.4], 0.05, IRON);
    // the stage: a white tank banded in black, and its engine's bell
    b.cyl(0, 0, 18.6, 29, 1.6, 1.6, 16, WHITE); b.dome(0, 0, 29, 1.6, PANEL, 16, 4, 0.7);
    for (const y of [19.4, 24, 28]) b.cyl(0, 0, y, y + 0.7, 1.63, 1.63, 16, BLACK, { noTop: true });
    b.cyl(0, 0, 17.6, 18.6, 0.6, 1.2, 12, STEEL); b.cyl(0, 0, S.nozzle, 17.6, 1.25, 0.42, 14, shade(STEEL, 0.7), { noTop: true });
    for (const a of [0.6, 2.7, 4.8]) b.rod([Math.cos(a) * 0.9, 18.4, Math.sin(a) * 0.9], [Math.cos(a) * 0.7, 16.8, Math.sin(a) * 0.7], 0.12, SILVER);
    // its stair, tanks lying alongside, and the pipes up from them
    b.box(-10.5, 0, -8, -8.6, 18, -5.6, STEEL); for (let y = 1; y < 18; y += 2) b.box(-10.6, y, -8.1, -8.5, y + 0.2, -5.5, YELLOW);
    for (const [z, c] of [[-2, WHITE], [3, PANEL]]) { for (let k = 0; k < 12; k++) { const a0 = (k / 12) * 6.283, a1 = ((k + 1) / 12) * 6.283, P = (x, a) => [x, 2.6 + Math.sin(a) * 1.7, z + Math.cos(a) * 1.7]; b.quad(P(-18, a0), P(-9, a0), P(-9, a1), P(-18, a1), c, [0, Math.sin((a0 + a1) / 2), Math.cos((a0 + a1) / 2)]); b.tri([-18, 2.6, z], P(-18, a0), P(-18, a1), ORANGE, [-1, 0, 0]); } for (const x of [-16.5, -11]) b.box(x - 0.4, 0, z - 1.5, x + 0.4, 1.3, z + 1.5, CONCRETE); b.rod([-9, 2.6, z], [-8.4, 2.6, z], 0.3, STEEL); b.rod([-8.4, 2.6, z], [-8.4, 18.3, z], 0.22, z < 0 ? SILVER : RED); }
    for (const x of [-7.6, 7.6]) for (let z = -8.6; z < 8; z += 3.2) b.rod([x, 9.4, z], [x, 10.5, z], 0.05, YELLOW);
    for (const x of [-7.6, 7.6]) b.rod([x, 10.5, -8.6], [x, 10.5, 7.4], 0.05, YELLOW);
  }, 9);
  for (const dv of [-5, 5]) glow(S.u - 4, S.v + dv, 23.6, 0.3, 0.35);
  // the blockhouse its crew watch from: thick, low, a slit of glass
  put(278, 88, yawU, (b) => { b.box(-7, 0, -4, 7, 3.2, 4, CONCRETE); b.quad([-7, 3.2, -4], [7, 3.2, -4], [5.5, 4.4, 0], [-5.5, 4.4, 0], shade(CONCRETE, 0.95), [0, 1, -0.4]); b.quad([-5.5, 4.4, 0], [5.5, 4.4, 0], [7, 3.2, 4], [-7, 3.2, 4], shade(CONCRETE, 1.05), [0, 1, 0.4]); b.box(-6, 1.7, 3.95, 6, 2.3, 4.08, GLASS, { noTop: true }); b.box(-7.05, 0.2, 3.9, 7.05, 0.7, 4.06, YELLOW, { noTop: true }); b.box(4.6, 0, -4.1, 6, 2.2, -3.95, RED); b.rod([-6, 3.4, -2], [-6, 9, -2], 0.06, WHITE); }, 5);

  // ---- the rocket plane's hangar by its berth: open to the quay, lit inside (what's in it: life/testStation.js) ----
  const K = TEST.shop;
  put(K.u, K.v, yawV, (b) => {
    const w = 20, d = 13, H = 8.5, rise = 4;
    b.box(-w, 0, -d, w, 0.05, d, col('#c9c8c0'));
    for (const s of [-1, 1]) { const a = s * w, q = s * (w - 0.4); b.box(Math.min(a, q), 0, -d, Math.max(a, q), H, d, WHITE); b.box(Math.min(a, q) - 0.06, 3.6, -d + 2, Math.max(a, q) + 0.06, 5.4, d - 2, GLASS, { noTop: true }); }
    b.box(-w, 0, d - 0.4, w, H, d, WHITE); gable(b, w, d, H, H, rise, PANEL, 1); gable(b, w, d - 0.4, H, H, rise, PALE, -1);
    b.box(-w, 5, d - 0.46, w, 6.6, d + 0.06, GLASS, { noTop: true });
    arch(b, w + 0.4, -d - 0.8, d + 0.6, H, rise, true);
    for (let z = -d + 0.4; z < d; z += 4.2) for (let k = 0; k < 8; k++) { const y = (x) => H - 0.4 + rise * (1 - (x / w) ** 2), x0 = -w + (k * w) / 4, x1 = x0 + w / 4; b.rod([x0, y(x0), z], [x1, y(x1), z], 0.12, ORANGE); b.rod([x0, y(x0), z], [(x0 + x1) / 2, H - 0.3, z], 0.05, STEEL); b.rod([(x0 + x1) / 2, H - 0.3, z], [x1, y(x1), z], 0.05, STEEL); }
    b.box(-w, H - 0.6, -d - 0.05, w, H + 0.3, -d + 0.35, ORANGE, { bottom: true });
    for (const s of [-1, 1]) b.box(s * (w - 2.4) - 2.4, 0, -d - 0.4, s * (w - 2.4) + 2.4, H - 0.6, -d - 0.15, PALE); // (its doors, run back)
    // benches along the back, their tools; a rack of tyres; lockers; painted lines on the floor
    for (const x of [-14, -7, 7, 14]) { b.box(x - 2.4, 0.8, d - 1.8, x + 2.4, 0.92, d - 0.6, STEEL, { bottom: true }); for (const q of [-2.2, 2.1]) b.box(x + q, 0, d - 1.7, x + q + 0.12, 0.8, d - 0.7, STEEL); b.box(x - 1.6, 0.92, d - 1.3, x - 0.7, 1.3, d - 0.8, RED); b.box(x + 0.3, 0.92, d - 1.4, x + 1.3, 1.15, d - 0.8, PALE); }
    b.box(-2.5, 0, d - 1.4, 2.5, 2.2, d - 0.5, PALE); for (const x of [-1.5, -0.5, 0.5, 1.5]) b.box(x - 0.02, 0.1, d - 1.44, x + 0.02, 2.1, d - 1.4, DARK);
    for (const [x0, x1, z0, z1] of [[-6, 6, -8.6, -8.4], [-6, 6, 7.4, 7.6], [-6.1, -5.9, -8.6, 7.6], [5.9, 6.1, -8.6, 7.6]]) b.box(x0, 0.05, z0, x1, 0.07, z1, YELLOW);
  });
  push(K.u, K.v, (out) => { const [x, z] = f.grid(K.u, K.v); out.glow.withPlacement(x, QY, z, yawV, () => { for (const zz of [-8, 0, 8]) for (const xx of [-10, 0, 10]) out.glow.box(xx - 1.4, 8.15, zz - 0.15, xx + 1.4, 8.25, zz + 0.15, GLOW, { bottom: true }); }); for (const du of [-19, 19]) out.obstacles.push({ g: f.grid(K.u + du, K.v), r: 3, a: 'stone' }); });
  // its tanks: two great balls of liquid oxygen, and the pipe across to the berth
  for (const v of [60, 78]) put(-318, v, yawV, (b) => ball(b, 0, 0, 5), 6);
  put(300, 205, yawV, (b) => { ball(b, 0, 0, 5); }, 6); put(-300, 205, yawV, (b) => { ball(b, 0, 0, 5); }, 6);
  push(-312, 30, (out) => { const b = out.plain, P = (u, v, y) => { const [x, z] = f.grid(u, v); return [x, QY + y, z]; }; for (const [du, c] of [[0, SILVER], [0.8, ORANGE]]) { b.rod(P(-312 - du, 56, 0.7), P(-312 - du, 0, 0.7), 0.18, c); b.rod(P(-312 - du, 0, 0.7), P(-300, 0 - du, 0.7), 0.18, c); } for (let v = 4; v < 56; v += 6) { const p = P(-312.4, v, 0); b.box(p[0] - 0.7, p[1], p[2] - 0.7, p[0] + 0.7, p[1] + 0.5, p[2] + 0.7, CONCRETE); } });

  // ---- the water tower: a chequered drum on legs ----
  put(-262, 84, yawV, (b) => {
    for (const [x, z] of [[-3.4, -3.4], [3.4, -3.4], [3.4, 3.4], [-3.4, 3.4]]) b.rod([x, 0, z], [x * 0.8, 17, z * 0.8], 0.25, WHITE);
    for (const y of [4, 9, 14]) for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = 3.4 - y * 0.04; b.rod([x * q - z * q, y, z * q - x * q], [x * q + z * q, y, z * q + x * q], 0.08, STEEL); }
    b.rod([0, 0, 0], [0, 17, 0], 0.35, STEEL);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 12; k++) { const a0 = (k / 12) * 6.283, a1 = ((k + 1) / 12) * 6.283, P = (a, y) => [Math.cos(a) * 4.6, y, Math.sin(a) * 4.6]; b.quad(P(a0, 17 + r * 2), P(a1, 17 + r * 2), P(a1, 19 + r * 2), P(a0, 19 + r * 2), (r + k) % 2 ? ORANGE : WHITE, [Math.cos((a0 + a1) / 2), 0, Math.sin((a0 + a1) / 2)]); }
    b.cyl(0, 0, 16, 17, 1, 4.6, 12, PANEL, { noTop: true }); b.cyl(0, 0, 23, 25.2, 4.8, 0.3, 12, WHITE); b.cyl(0, 0, 25.2, 26.4, 0.08, 0.08, 5, RED);
  }, 4);

  // ---- the wind tunnel: a closed ring of pipe the air's blown round, swelling where the fan is; the hall over the
  // waist of it, where the models are tried ----
  put(274, 27, yawV, (b) => {
    const X = 20, Z = 27, y = 6.4;
    pipe(b, [[-X, -Z], [X, -Z], [X, Z], [-X, Z]], y, 3.2, WHITE, [null, (t) => 3.2 - 1.3 * Math.sin(t * Math.PI), null, (t) => 3.2 + 1.7 * Math.sin(t * Math.PI)]);
    b.box(X - 7, 0, -9, X + 7, 9.6, 9, PANEL, { top: CONCRETE }); b.box(X - 7.06, 5.6, -9.06, X + 7.06, 7.4, 9.06, GLASS, { noTop: true }); b.box(X - 7.3, 9.6, -9.3, X + 7.3, 10.1, 9.3, ORANGE);
    b.box(-X - 7, 0, -4, -X + 7, 1.6, 4, CONCRETE); // the fan's bed, and its motor
    b.box(-X - 9.4, 0, -2, -X - 6, 3.6, 2, col('#4d6a80')); for (let k = 0; k < 5; k++) b.box(-X - 9.45, 0.5 + k * 0.6, -1.7, -X - 9.38, 0.8 + k * 0.6, 1.7, DARK);
    b.box(-9, 0, -7, 6, 4.4, 7, WHITE, { top: CONCRETE }); b.box(-9.05, 1.5, -7.05, 6.05, 3, 7.05, GLASS, { noTop: true }); b.box(-9.3, 4.4, -7.3, 6.3, 4.8, 7.3, PANEL);
  }, 12);

  // ---- the laboratories beyond the runway: flat white blocks, ribbon windows, each its own coloured door ----
  [-235, -195, -155, 155, 195, 235].forEach((bu, k) => {
    const door = [ORANGE, col('#2f6f8f'), YELLOW][k % 3];
    put(bu, 216, yawV, (b) => {
      const H = k % 2 ? 7.2 : 4;
      b.box(-14, 0, -6, 14, H, 6, WHITE, { top: CONCRETE });
      for (let y = 1.2; y < H; y += 3.3) b.box(-13, y, -6.06, 13, y + 1.5, 6.06, GLASS, { noTop: true });
      for (let x = -13; x <= 13; x += 2.6) b.box(x - 0.09, 0, -6.12, x + 0.09, H, 6.12, WHITE);
      b.box(-14.5, H, -6.5, 14.5, H + 0.45, 6.5, PANEL); b.box(8, 0, -6.2, 10, 2.5, -6, door); b.box(7, 2.7, -8.4, 11, 2.95, -6, door, { bottom: true });
      b.box(-9, H + 0.45, -2, -5, H + 1.9, 2, STEEL); for (const x of [2, 5]) { b.cyl(x, 0, H + 0.45, H + 1.7, 0.5, 0.5, 8, SILVER); b.dome(x, 0, H + 1.7, 0.7, SILVER, 8, 3, 0.6); }
      if (k === 2) { b.cyl(9, 1, H + 0.45, H + 1.2, 3, 3, 14, PANEL); b.dome(9, 1, H + 1.2, 3, WHITE, 14, 5); } // (a white radome)
    }, 7);
    glow(bu, 209, 3.2, 0.3, 0.3);
  });

  // ---- the prototypes, parked where nobody has to explain them ----
  const proto = (u, v, turn, model) => put(u, v + (v > 200 ? 3 : 0), yawV + turn, model); // (clear of the patrol's jeep)
  // a saucer, on three legs, its hatch down
  proto(-46, 204, 0.3, (b) => { b.cyl(0, 0, 1.6, 2.3, 2.2, 5.4, 20, SILVER, { noTop: true }); b.cyl(0, 0, 2.3, 2.5, 5.4, 5.4, 20, ORANGE, { noTop: true }); b.cyl(0, 0, 2.5, 3.4, 5.4, 1.7, 20, SILVER); b.dome(0, 0, 3.3, 1.5, GLASS, 14, 4, 0.8); b.cyl(0, 0, 1.5, 1.6, 0.1, 2.2, 14, BLACK, { noTop: true }); for (const a of [0.5, 2.6, 4.7]) { b.rod([Math.cos(a) * 2.6, 1.8, Math.sin(a) * 2.6], [Math.cos(a) * 3.4, 0.2, Math.sin(a) * 3.4], 0.09, STEEL); b.cyl(Math.cos(a) * 3.4, Math.sin(a) * 3.4, 0, 0.2, 0.4, 0.4, 8, BLACK); } });
  // a tail-sitter, stood on its fins to go straight up
  proto(-82, 206, 0.8, (b) => { b.cyl(0, 0, 2.4, 9, 1.15, 1.0, 14, WHITE); b.cyl(0, 0, 9, 13.5, 1.0, 0.05, 14, ORANGE); b.cyl(0, 0, 1.6, 2.4, 0.8, 1.15, 14, BLACK); b.box(-0.45, 8.2, 0.8, 0.45, 10.2, 1.12, GLASS); for (let k = 0; k < 4; k++) { const a = (k / 4) * 6.283 + 0.785, c = Math.cos(a), s = Math.sin(a); b.quad([c, 6.5, s], [c * 4.2, 3.4, s * 4.2], [c * 4.2, 1.2, s * 4.2], [c, 2.4, s], WHITE, [-s, 0, c]); b.quad([c, 6.5, s], [c * 4.2, 3.4, s * 4.2], [c * 4.2, 1.2, s * 4.2], [c, 2.4, s], PANEL, [s, 0, -c]); b.rod([c * 4.2, 1.8, s * 4.2], [c * 4.2, 0.2, s * 4.2], 0.12, STEEL); b.cyl(c * 4.2, s * 4.2, 0, 0.3, 0.3, 0.3, 8, BLACK); } b.rod([2.6, 0, 3.4], [0.7, 8.4, 1.3], 0.06, YELLOW); b.rod([3.3, 0, 2.7], [1.2, 8.4, 0.9], 0.06, YELLOW); });
  // a wingless lifting body: a flat-topped half cone on stalky wheels
  const lifter = (b) => { const Q = [[4.2, 0.1, 1.35, 1.6], [2.6, 1.1, 0.9, 1.95], [0, 1.9, 0.75, 2.05], [-3, 2.5, 0.85, 2.05]]; for (let i = 0; i < 3; i++) { const [z0, w0, lo0, hi0] = Q[i], [z1, w1, lo1, hi1] = Q[i + 1]; b.quad([-w0, hi0, z0], [w0, hi0, z0], [w1, hi1, z1], [-w1, hi1, z1], SILVER, [0, 1, 0.1]); for (const s of [-1, 1]) b.quad([s * w0, hi0, z0], [0, lo0, z0], [0, lo1, z1], [s * w1, hi1, z1], shade(SILVER, 0.82), [s, -1, 0]); } b.tri([-2.5, 2.05, -3], [2.5, 2.05, -3], [0, 0.85, -3], BLACK, [0, 0, -1]); for (const s of [-1, 1]) { b.quad([s * 2.3, 2, -1.2], [s * 3, 3.9, -2.7], [s * 3, 3.9, -3.5], [s * 2.4, 2, -3.2], ORANGE, [s, 0.2, 0]); b.quad([s * 2.3, 2, -1.2], [s * 3, 3.9, -2.7], [s * 3, 3.9, -3.5], [s * 2.4, 2, -3.2], ORANGE, [-s, -0.2, 0]); b.rod([s * 1.2, 1.3, -1.6], [s * 1.3, 0.3, -1.7], 0.06, STEEL); b.cyl(s * 1.3, -1.7, 0, 0.5, 0.18, 0.18, 8, BLACK); } b.dome(0, 1.9, 1.85, 0.75, GLASS, 10, 3, 0.8); b.rod([0, 1.2, 3], [0, 0.3, 3.1], 0.05, STEEL); b.cyl(0, 3.1, 0, 0.4, 0.14, 0.14, 8, BLACK); };
  proto(48, 204, -0.4, lifter); proto(-326, 4, 2.6, lifter);
  // a flying wing with a row of little jets
  proto(84, 207, 0.2, (b) => { for (const s of [-1, 1]) { b.quad([0, 2.4, 3.4], [s * 10, 2.0, -3], [s * 10, 2.0, -4.6], [0, 2.5, -2], s > 0 ? WHITE : PANEL, [0, 1, 0]); b.quad([0, 1.5, 3.4], [s * 10, 1.9, -3], [s * 10, 1.9, -4.6], [0, 1.4, -2], STEEL, [0, -1, 0]); b.quad([0, 1.5, 3.4], [0, 2.4, 3.4], [s * 10, 2.0, -3], [s * 10, 1.9, -3], WHITE, [s * 0.6, 0, 1]); b.quad([0, 1.4, -2], [0, 2.5, -2], [s * 10, 2.0, -4.6], [s * 10, 1.9, -4.6], DARK, [s * 0.2, 0, -1]); b.quad([s * 6.8, 2.1, -1.8], [s * 10, 2.03, -3], [s * 10, 2.03, -4.6], [s * 6.8, 2.2, -3.8], ORANGE, [0, 1, 0]); for (const x of [2, 3.2, 4.4]) b.box(s * x - 0.4, 2.2, -3.4, s * x + 0.4, 2.8, 0.2, BLACK); b.rod([s * 2.8, 1.6, -1], [s * 2.8, 0.4, -1], 0.08, STEEL); b.cyl(s * 2.8, -1, 0, 0.7, 0.22, 0.22, 8, BLACK); } b.dome(0, 1, 2.3, 1.0, GLASS, 12, 3, 0.8); b.rod([0, 1.5, 2.4], [0, 0.4, 2.4], 0.07, STEEL); b.cyl(0, 2.4, 0, 0.5, 0.18, 0.18, 8, BLACK); });
  // a bedstead of pipes that flies on one jet pointed at the ground
  proto(118, 206, 0, (b) => { for (const x of [-1.8, 1.8]) for (const z of [-2.6, 2.6]) { b.rod([x, 0.3, z], [x, 2.4, z], 0.09, YELLOW); b.cyl(x, z, 0, 0.35, 0.25, 0.25, 8, BLACK); } for (const s of [-1, 1]) for (const y of [1.2, 2.4]) { b.rod([s * 1.8, y, -2.6], [s * 1.8, y, 2.6], 0.08, YELLOW); b.rod([-1.8, y, s * 2.6], [1.8, y, s * 2.6], 0.08, YELLOW); } b.cyl(0, -0.4, 0.8, 3, 0.7, 0.8, 12, SILVER); b.dome(-1, 1.4, 1.4, 0.55, ORANGE, 8, 4); b.dome(1, 1.4, 1.4, 0.55, ORANGE, 8, 4); b.box(-0.4, 2.4, 1.0, 0.4, 2.6, 1.8, DARK); b.box(-0.4, 2.6, 0.9, 0.4, 3.5, 1.05, DARK); });
}
