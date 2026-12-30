// The steamboat: a hidden boat (L, then 9), a little side-wheel steamer after the 1928 cartoon short (in the public
// domain), all in blacks, whites and greys: two tall funnels, three whistles on the wheelhouse roof, paddle wheels in
// their boxes, and the captain at a wheel as big as he is, whistling along. She's rubber, as everything was then: she
// bobs to the beat, and squashes and stretches. Her song, the short's own, plays while you're aboard
// (public/easter/boat-steamboat.mp3, core/game/boats.js).
// E (Whistles): the three whistles in turn, squashing her a little further each time, until she springs clean out of
// the water; and the world turns into an old film, black and white, till the next E brings the colour back.
import * as THREE from 'three';
import { hull, foredeck } from '../boats/models.js';
import { col } from '../world/meshbuilder.js';
import { clay, Rig } from './clay.js';

export const STEAMBOAT = { L: 15, beam: 5 };
const DECK = 1.25, ROOF = 3.15, TOP = 5.35; // m: the main deck, the deck over the cabin, the wheelhouse roof
const HUB = [2.95, 1.35, -1.7], WHEEL_R = 1.75; // a paddle wheel's middle, and its size
const HELM = 0.55; // where along her the captain stands
const FUNNELS = [[0.95, -1.9], [-0.95, -1.9]], WHISTLES = [[-0.55, 0.34], [0, 0.5], [0.55, 0.7]]; // [x, z] / [x, how tall]

const INK = col('#111111'), COAL = col('#2a2a2a'), DARK = col('#565656'), GREY = col('#8f8f8f'), PALE = col('#c6c6c6'), WHITE = col('#f4f4f2');
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

export function modelSteamboat(b) {
  const { L } = STEAMBOAT, HB = STEAMBOAT.beam / 2;
  const W = (t) => HB * Math.min(1, (0.62 + t * 2.4)) * (t < 0.62 ? 1 : Math.sqrt(Math.max(0, 1 - ((t - 0.62) / 0.38) ** 2.4)));
  const H = (t) => DECK + 0.75 * Math.max(0, (t - 0.6) / 0.4) ** 1.8 + 0.35 * Math.max(0, (0.18 - t) / 0.18) ** 1.6;
  const sec = hull(b, { L, stations: 26, w: W, h: H, k: (t) => -0.8 + 0.6 * Math.max(0, (t - 0.8) / 0.2) ** 2, stripeH: 0.2,
    colors: { bottom: COAL, side: INK, stripe: WHITE, rim: PALE, inner: GREY, floor: GREY, transom: INK } });
  foredeck(b, sec, 0.005, 0.985, GREY, 30, -0.02);
  // the cabin: white boards, round-topped windows, a door aft; the deck over it, its edge scalloped like a doily
  const X = 1.75, Z0 = -4.6, Z1 = 2.3;
  b.box(-X, DECK, Z0, X, ROOF - 0.12, Z1, WHITE);
  for (const s of [-1, 1]) {
    for (let z = Z0 + 0.45; z < Z1 - 0.3; z += 0.95) {
      const x = s * (X + 0.012);
      b.quad([x, DECK + 0.75, z], [x, DECK + 0.75, z + 0.5], [x, DECK + 1.3, z + 0.5], [x, DECK + 1.3, z], INK, [s, 0, 0]);
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI, c = ((k + 1) / 8) * Math.PI; b.tri([x, DECK + 1.3, z + 0.25], [x, DECK + 1.3 + Math.sin(a) * 0.25, z + 0.25 + Math.cos(a) * 0.25], [x, DECK + 1.3 + Math.sin(c) * 0.25, z + 0.25 + Math.cos(c) * 0.25], INK, [s, 0, 0]); }
    }
  }
  b.box(-0.42, DECK, Z0 - 0.03, 0.42, DECK + 1.6, Z0, COAL);
  b.box(-X - 0.45, ROOF - 0.12, Z0 - 0.55, X + 0.45, ROOF, Z1 + 0.55, PALE, { bottom: true });
  const scallop = (x0, z0, x1, z1, y, n, c, out) => {
    for (let i = 0; i < n; i++) {
      const p = (q) => [x0 + ((x1 - x0) * q) / n, z0 + ((z1 - z0) * q) / n], [ax, az] = p(i), [bx, bz] = p(i + 1), mx = (ax + bx) / 2, mz = (az + bz) / 2, r = Math.hypot(bx - ax, bz - az) / 2;
      for (let k = 0; k < 6; k++) {
        const u = -1 + k / 3, v = -1 + (k + 1) / 3, q = (w) => [mx + ((bx - ax) / 2) * w, y - Math.sqrt(1 - w * w) * r * 0.9, mz + ((bz - az) / 2) * w];
        b.quad([q(u)[0], y, q(u)[2]], [q(v)[0], y, q(v)[2]], q(v), q(u), c, out);
      }
    }
  };
  for (const s of [-1, 1]) scallop(s * (X + 0.46), Z0 - 0.55, s * (X + 0.46), Z1 + 0.55, ROOF - 0.12, 16, WHITE, [s, 0, 0]);
  for (const [z, d] of [[Z0 - 0.56, -1], [Z1 + 0.56, 1]]) scallop(-X - 0.45, z, X + 0.45, z, ROOF - 0.12, 9, WHITE, [0, 0, d]);
  // posts under it, and rails: round the main deck forward and the upper deck aft
  for (const s of [-1, 1]) for (const z of [Z0 - 0.4, Z1 + 0.4]) b.rod([s * (X + 0.3), DECK, z], [s * (X + 0.3), ROOF - 0.12, z], 0.06, WHITE);
  const rail = (pts, h) => {
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[i + 1]; b.rod(p, [p[0], p[1] + h, p[2]], 0.035, WHITE); if (q) for (const f of [1, 0.55]) b.rod([p[0], p[1] + h * f, p[2]], [q[0], q[1] + h * f, q[2]], 0.03, WHITE); }
  };
  for (const s of [-1, 1]) {
    rail([0.68, 0.74, 0.8, 0.86, 0.92, 0.965].map((t) => { const S = sec(t); return [s * (S.w - 0.12), S.h, S.z]; }), 0.7);
    rail([Z0 - 0.45, -4, -3].map((z) => [s * (X + 0.35), ROOF, z]), 0.6);
  }
  rail([-X - 0.35, -0.7, 0.7, X + 0.35].map((x) => [x, ROOF, Z0 - 0.45]), 0.6);
  // the wheelhouse: open above the waist, so there's no missing who's at the wheel; its roof up on four posts
  const w = 1.25, z0 = HELM - 0.85, z1 = HELM + 1.55;
  for (const s of [-1, 1]) { b.box(s * w - 0.05, ROOF, z0, s * w + 0.05, ROOF + 0.62, z1, WHITE); for (const z of [z0 + 0.06, z1 - 0.06]) b.rod([s * w, ROOF, z], [s * w, TOP - 0.1, z], 0.06, WHITE); }
  b.box(-w, ROOF, z1 - 0.05, w, ROOF + 0.62, z1 + 0.05, WHITE);
  b.box(-w - 0.35, TOP - 0.12, z0 - 0.35, w + 0.35, TOP, z1 + 0.35, PALE);
  b.quad([-w - 0.35, TOP - 0.12, z0 - 0.35], [w + 0.35, TOP - 0.12, z0 - 0.35], [w + 0.35, TOP - 0.12, z1 + 0.35], [-w - 0.35, TOP - 0.12, z1 + 0.35], col('#8793b8'), [0, -1, 0]); // (bluish: what light gets under here is brown, and it should look grey)
  for (const s of [-1, 1]) scallop(s * (w + 0.36), z0 - 0.35, s * (w + 0.36), z1 + 0.35, TOP - 0.12, 7, WHITE, [s, 0, 0]);
  for (const [z, d] of [[z0 - 0.36, -1], [z1 + 0.36, 1]]) scallop(-w - 0.35, z, w + 0.35, z, TOP - 0.12, 7, WHITE, [0, 0, d]);
  // the paddle boxes: a half-round over each wheel, sunrays on its face
  for (const s of [-1, 1]) {
    const [hx, hy, hz] = HUB, R = WHEEL_R + 0.2, xi = s * (hx - 0.48), xo = s * (hx + 0.48), N = 18;
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI, c = ((k + 1) / N) * Math.PI, m = (a + c) / 2, P = (x, q, r) => [x, hy + Math.sin(q) * r, hz + Math.cos(q) * r];
      b.quad(P(xi, a, R), P(xo, a, R), P(xo, c, R), P(xi, c, R), PALE, [0, Math.sin(m), Math.cos(m)]);
      b.quad(P(xo, a, R), P(xo, c, R), P(xo, c, R - 0.2), P(xo, a, R - 0.2), INK, [s, 0, 0]);
      b.tri([xo, hy, hz], P(xo, a, R - 0.2), P(xo, c, R - 0.2), k % 2 ? WHITE : DARK, [s, 0, 0]);
    }
    b.box(Math.min(xi, xo), hy - 0.16, hz - R, Math.max(xi, xo), hy, hz + R, PALE, { bottom: true });
  }
  return {
    sternZ: -L / 2, gunwale: DECK, deckY: DECK, noOutboard: true, standing: true, hideDriver: true,
    driver: [0, ROOF, HELM], passenger: [-1.9, DECK, 3.6], eye: [0, ROOF + 1.5, HELM - 0.12], // (his: only his arms are drawn then, Steamer.update)
    parts: (mat) => new Steamer(mat).root,
  };
}

/** the captain, on his joints (his feet at the origin, facing +z), 1.75 m to the tips of his ears */
function makeCaptain(mat) {
  const R = new Rig(new THREE.Group());
  R.joint('body', null, [0, 0, 0], clay(mat, (c) => {
    c.ball([0, 0.3, 0], [0.17, 0.2, 0.16], INK, null, 18);
    c.ball([0, 0.14, 0], [0.215, 0.17, 0.2], GREY, null, 18); // the shorts, two big buttons
    for (const s of [-1, 1]) { c.ball([s * 0.075, 0.2, 0.18], [0.036, 0.05, 0.02], WHITE, null, 10); c.limb([s * 0.1, 0.06, 0], [s * 0.115, -0.04, 0], 0.1, 0.105, GREY, 14); }
    c.tube([[0, 0.12, -0.18], [0.03, 0.16, -0.38], [-0.03, 0.34, -0.52], [0.04, 0.5, -0.5]], 0.014, INK, 6);
  }));
  R.joint('head', 'body', [0, 0.47, 0.01], clay(mat, (c) => {
    c.ball([0, 0.26, 0], [0.27, 0.255, 0.25], INK, null, 26);
    for (const s of [-1, 1]) c.ball([s * 0.25, 0.53, -0.03], [0.175, 0.175, 0.035], INK, null, 24);
    for (const s of [-1, 1]) { c.ball([s * 0.088, 0.31, 0.12], [0.115, 0.15, 0.145], WHITE, null, 20); c.ball([s * 0.075, 0.325, 0.255], [0.026, 0.062, 0.018], INK, null, 12); }
    c.ball([0, 0.165, 0.13], [0.215, 0.125, 0.15], WHITE, null, 22);
    c.ball([0, 0.2, 0.27], [0.085, 0.066, 0.1], WHITE, null, 16);
    c.ball([0, 0.235, 0.375], [0.055, 0.042, 0.04], INK, null, 14);
    // his cap, a size too small, pushed up between his ears
    c.drum([0.03, 0.535, 0.03], 0.125, 0.15, 0.1, PALE, 18, [0.1, 0, -0.12]); c.ball([0.04, 0.585, 0.025], [0.17, 0.05, 0.16], WHITE, [0.1, 0, -0.12], 18);
    c.ball([0.02, 0.49, 0.15], [0.12, 0.018, 0.085], INK, [0.25, 0, -0.1], 14);
  }));
  R.joint('lips', 'head', [0, 0.13, 0.3], clay(mat, (c) => c.ring([0, 0, 0], 0.028, 0.017, INK, null, 14).ball([0, 0, -0.012], [0.026, 0.026, 0.012], COAL, null, 10)));
  for (const [s, k] of [[-1, 'r'], [1, 'l']]) {
    // hose for arms and legs: no elbows, no knees, each a curve
    R.joint(`a${k}`, 'body', [s * 0.15, 0.41, 0], clay(mat, (c) => c.tube([[0, 0, 0], [s * 0.13, -0.07, 0.13], [s * 0.15, -0.02, 0.33], [s * 0.12, 0.06, 0.47]], 0.032, INK).ball([s * 0.12, 0.07, 0.5], [0.068, 0.06, 0.07], INK, null, 12)));
    R.joint(`l${k}`, 'body', [s * 0.11, -0.05, 0], clay(mat, (c) => c.tube([[0, 0, 0], [s * 0.05, -0.17, 0.05], [s * 0.02, -0.36, 0]], 0.036, INK)));
    R.joint(`s${k}`, `l${k}`, [s * 0.02, -0.38, -0.03], clay(mat, (c) => c.ball([0, 0, 0.09], [0.12, 0.09, 0.2], PALE, null, 18).ball([0, 0.05, -0.02], [0.08, 0.06, 0.08], PALE, null, 12)));
  }
  return R;
}
const STAND = 0.5; // his hips over his soles

/** what moves aboard: the wheels, the funnels and whistles, the captain, and all of her, to the beat */
class Steamer {
  constructor(mat) {
    this.root = new THREE.Group();
    this.wheels = [-1, 1].map((s) => {
      const m = clay(mat, (c) => {
        for (const x of [-0.36, 0.36]) c.ring([x, 0, 0], WHEEL_R * 0.86, 0.05, WHITE, [0, Math.PI / 2, 0], 30);
        c.limb([-0.45, 0, 0], [0.45, 0, 0], 0.13, 0.13, INK, 12);
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2, y = Math.sin(a), z = Math.cos(a);
          for (const x of [-0.36, 0.36]) c.limb([x, 0, 0], [x, y * WHEEL_R * 0.9, z * WHEEL_R * 0.9], 0.04, 0.035, PALE, 6);
          c.add(new THREE.BoxGeometry(0.8, 0.42, 0.06), DARK, [0, y * WHEEL_R * 0.86, z * WHEEL_R * 0.86], [Math.PI / 2 - a, 0, 0]);
        }
      });
      m.position.set(s * HUB[0], HUB[1], HUB[2]);
      this.root.add(m);
      return m;
    });
    const stack = (at, mesh) => { mesh.position.set(...at); this.root.add(mesh); return mesh; };
    this.funnels = FUNNELS.map(([x, z]) => stack([x, ROOF - 0.05, z], clay(mat, (c) => {
      c.drum([0, 0.12, 0], 0.5, 0.46, 0.28, GREY); c.drum([0, 1.8, 0], 0.4, 0.34, 3.4, INK); c.drum([0, 2.75, 0], 0.385, 0.38, 0.34, WHITE);
      c.drum([0, 3.62, 0], 0.34, 0.6, 0.36, INK); c.ring([0, 3.8, 0], 0.58, 0.06, PALE, [Math.PI / 2, 0, 0]);
    })));
    this.whistles = WHISTLES.map(([x, h]) => stack([x, TOP - 0.02, HELM + 0.5], clay(mat, (c) => {
      const r = 0.075 + h * 0.09;
      c.drum([0, 0.07, 0], r * 0.5, r * 0.5, 0.16, DARK, 12); c.drum([0, 0.15 + h * 0.18, 0], r, r, h * 0.34, PALE, 16); c.drum([0, 0.17 + h * 0.43, 0], r * 0.72, r * 0.72, h * 0.12, INK, 16);
      c.drum([0, 0.17 + h * 0.75, 0], r, r, h * 0.5, PALE, 16); c.ball([0, 0.17 + h, 0], [r, r * 0.8, r], PALE, null, 16);
    })));
    // the ship's wheel, nearly as tall as he is
    this.helm = stack([0, ROOF + 0.76, HELM + 0.62], clay(mat, (c) => {
      c.ring([0, 0, 0], 0.48, 0.042, DARK); c.ring([0, 0, 0], 0.14, 0.04, DARK); c.ball([0, 0, 0], 0.1, PALE);
      for (let k = 0; k < 8; k++) { const a = ((k + 0.5) / 8) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a); c.limb([x * 0.1, y * 0.1, 0], [x * 0.66, y * 0.66, 0], 0.022, 0.03, GREY, 8); }
    }));
    stack([0, ROOF, HELM + 0.78], clay(mat, (c) => c.limb([0, 0, 0], [0, 0.74, 0], 0.08, 0.06, COAL)));
    this.cap = makeCaptain(mat);
    this.cap.root.scale.setScalar(1.14); // (as big as the roof lets him be)
    this.cap.root.position.set(0, ROOF, HELM);
    this.root.add(this.cap.root);
    this.t = -1; this.time = 0; this.puff = 0; this.spring = 0; this.springV = 0; this.arc = -1;
    this.g = null; this.at = null; // (the game, and whose boat it is: null yours, heard right here)
    this.root.userData = { crew: this, update: (dt, boat) => this.update(dt, boat) };
  }

  get act() { return this.t >= 0 ? 'toot' : null; }

  start() {
    if (this.t >= 0) return false;
    this.t = 0; this.did = 0;
    return true;
  }

  // a puff of steam from (x, y, z) aboard her
  _steam(boat, at, n, size) {
    this.g?.funnelSmoke.puff(boat.tilt, at, n, boat.vx, boat.vz, size, true);
  }

  update(dt, boat) {
    this.time += dt;
    const beat = this.time * Math.PI * 2 * 2.1, b = Math.sin(beat), go = clamp(Math.abs(boat.throttle || 0) * 1.4);
    // her squash and stretch: a spring, kicked by the whistles and by coming down on the water
    let want = 0;
    if (this.t >= 0) {
      this.t += dt;
      const t = this.t;
      for (let i = 0; i < 3; i++) if (this.did === i && t >= i * 0.42) {
        this.did = i + 1;
        this.springV -= 2.2 + i * 0.8;
        this.g?.audio.steamWhistle(i, this.at);
        this._steam(boat, [WHISTLES[i][0], TOP + 1.1, HELM + 0.5], 3, 0.22);
      }
      if (t > 1.3 && t < 1.55) want = -0.3; // (right down…)
      if (this.did === 3 && t >= 1.55) { this.did = 4; this.springV += 4; this.leap?.(); if (this.at) this.arc = 0; for (const [x, z] of FUNNELS) this._steam(boat, [x, ROOF + 4, z], 3, 0.6); } // (…and up)
      if (t > 3) this.t = -1;
    }
    if (boat.air > 0) this.up = true;
    else if (this.up) { this.up = false; this.springV -= 3; }
    this.springV += ((want - this.spring) * 160 - this.springV * 9) * dt;
    this.spring = clamp(this.spring + this.springV * dt, -0.38, 0.35);
    const sy = 1 + this.spring + 0.014 * b * (0.4 + go), sx = 1 / Math.sqrt(sy);
    boat.tilt.scale.set(sx, sy, sx);
    // (another player's: their leap isn't sent, so it's drawn here)
    if (this.arc >= 0) { this.arc += dt; boat.tilt.position.y += Math.max(0, 5.2 * this.arc - 4.9 * this.arc * this.arc); if (this.arc > 1.06) { this.arc = -1; this.springV -= 3; } }
    const spin = ((boat.forwardSpeed || boat.speed || 0) * 0.55 + (boat.throttle || 0) * 1.6) * dt;
    for (const w of this.wheels) w.rotation.x += spin;
    this.funnels.forEach((f, i) => { const q = Math.sin(beat + i * Math.PI); f.scale.set(1 - 0.04 * q, 1 + 0.05 * q, 1 - 0.04 * q); f.rotation.z = (i ? 1 : -1) * 0.02 * b; });
    this.whistles.forEach((w, i) => {
      const k = this.t >= 0 ? clamp(1 - Math.abs(this.t - i * 0.42 - 0.14) / 0.2) : 0;
      w.scale.set(1 - k * 0.25, 1 + k * 0.9, 1 - k * 0.25); w.rotation.z = k * 0.25 * (i - 1) + 0.03 * Math.sin(beat + i);
    });
    this.helm.rotation.z += (-(boat.steer || 0) * 2.2 + 0.12 * Math.sin(beat / 2) - this.helm.rotation.z) * Math.min(1, dt * 5);
    // the captain: bouncing at the knees, a foot tapping, swinging with the wheel; his arm up at the cord for the whistles
    const pull = this.t >= 0 && this.t < 1.3 ? 1 : 0, s = clamp(this.helm.rotation.z, -1, 1);
    this.cap.pose({
      up: STAND + 0.035 * Math.abs(b), body: [0.05, 0, 0.08 * Math.sin(beat / 2) + s * 0.1], head: [-0.05 + pull * -0.3, 0.2 * Math.sin(beat / 4), -0.12 * Math.sin(beat / 2)],
      al: [0.1 - s * 0.45, 0, 0], ar: [pull ? -1.5 - 0.35 * Math.sin(this.t * 15) : 0.1 + s * 0.45, 0, 0],
      ll: [0, 0, 0.05 * Math.sin(beat / 2)], sr: [-0.32 * Math.max(0, b), 0, 0],
    }, Math.min(1, dt * 16));
    this.cap.j.body.position.y = this.cap.up;
    this.cap.j.body.children[0].visible = this.cap.j.head.visible = !!this.at || this.g?.rig.mode !== 'cockpit'; // (in the cockpit you're him, your arms on the wheel)
    this.cap.j.lips.scale.setScalar(1 + 0.3 * Math.sin(beat));
    // steam: a puff from each funnel in turn, on the beat
    if (this.g && (this.puff -= dt) <= 0) {
      this.odd = !this.odd;
      const [x, z] = FUNNELS[this.odd ? 0 : 1];
      this._steam(boat, [x, ROOF + 4.1, z], 1, 0.32 + 0.06 * go);
      this.puff = 0.72 - 0.42 * go;
    }
  }
}

// ---- her quirk (E) ----
const HOP = 5.2 * Math.SQRT2; // twice the height: ballistic height is proportional to launch speed squared
export class Whistles {
  constructor(g, p) {
    this.g = g;
    this.crew = p.parts.userData.crew;
    this.crew.g = g;
    this.crew.leap = () => { if (p.type === 'steamboat') { p.hop(HOP); g.spray.burst(p.x, p.z, p.vx, p.vz, 5); g.audio.splash(4); this.film(!this.on); } };
    this.msgKey = true;
    this.on = false;
  }

  get msg() { return this.crew.act ? '' : this.on ? 'Toot the whistles, and back to colour' : 'Toot the whistles'; }

  trigger(p) {
    if (!this.crew.start()) return;
    this.g.mp.event('toot');
    this.g.traffic.clearWay(p, { radius: 170, hold: 4, shift: 3 });
  }

  /** the world as an old film (style.css .film-1928), on your screen only */
  film(on) {
    this.on = on;
    document.body.classList.toggle('film-1928', on);
    if (on && !this.reel) { this.reel = document.createElement('div'); this.reel.id = 'film'; this.reel.innerHTML = '<i></i><b></b>'; document.getElementById('app').append(this.reel); }
    if (!on && this.reel) { this.reel.remove(); this.reel = null; }
  }

  dispose(p) { this.film(false); p.tilt.scale.setScalar(p.spec.scale || 1); }
}
