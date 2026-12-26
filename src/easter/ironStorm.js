// "Ride out the gale?": switch to the cinematic camera aboard the Iron Runner and you're asked. Say yes and, in
// about 20 s: a November gale at dusk, pouring rain and lightning all round, the ship rolling hard and the seas
// coming green over her deck; three big waves in a row (the "three sisters") roll up from astern and over her;
// then a wall of water far bigger than any of them rises off her beam, curls, and comes down on her, and she's
// gone in one go, driven straight under, leaving only foam. No distress call was ever sent. Then you're back in
// your own boat (boatScene.js), public/easter/boat-iron.mp3 from 60 s in over it all.
import * as THREE from 'three';
import { MeshBuilder } from '../world/meshbuilder.js';
import { modelIronRunner, IRON, ironGlow, oreHeaps } from '../boats/ironRunner.js';
import { WINDOW_GLOW } from '../environment/nightLights.js';
import { LOOKS } from '../environment/weather.js';
import { TIDE } from '../environment/tide.js';
import { BoatScene, openRun } from './boatScene.js';
import { SEAS } from '../physics/extras.js';

const L = IRON.L, HB = IRON.beam / 2;
const SPEED = 7; // m/s, ~14 kn: about her best, laden
const END = 22; // s, the whole scene
const SEE = 900; // m: watching someone else's, as close as this you're in the storm too

// the three sisters: [height m, crest's distance ahead of the third's] rolling up from astern, overtaking her
const SISTERS = [[8, 150], [10, 75], [14, 0]];
const WAVE_V = 40; // m/s, overtaking the ship (crossing her length in ~5.5 s)
const crestZ = (t) => -L / 2 - 200 + WAVE_V * (t - 2); // the third's crest, along the ship (at the stern at t = 7)
// a crest's profile: a long back and a steep front (the way it travels, +z)
const crest = (s) => Math.exp(-((s / (s > 0 ? 13 : 26)) ** 2));
const waveH = (z, zc) => SISTERS.reduce((h, [a, d]) => h + a * crest(z - zc - d), 0);

// the last wave: off her far beam from t = 8, coming on and building to 30 m, breaking over her at CRASH
const CRASH = 14.2, ROGUE_H = 30, ROGUE_FROM = 380;
const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { const k = clamp(x); return k * k * (3 - 2 * k); };
/** its crest's distance across from her (m, + toward the camera's side) and its height at t */
function rogue(t) {
  if (t < CRASH) { const k = clamp((t - 8) / (CRASH - 8)); return [-ROGUE_FROM * (1 - k), 9 + (ROGUE_H - 9) * ease(k)]; }
  const k = t - CRASH;
  return [k * 26, 4 + (ROGUE_H - 4) * (1 - ease(k / 1.6))]; // (the curl comes down, and it rolls on low)
}

// her pose [t, y, roll (toward the camera's side), pitch]: riding the gale, lifted and heeled by the wall, then under
const POSE = [[0, 0, 0, 0], [11, 0, 0.05, 0], [CRASH - 0.6, 2.5, 0.35, -0.04], [CRASH, 1.5, 0.55, 0.02], [CRASH + 0.6, -6, 0.7, 0.06],
  [CRASH + 2.2, -30, 0.8, 0.1], [END, -80, 0.85, 0.12]];
function key(frames, t) {
  if (t <= frames[0][0]) return frames[0];
  for (let i = 1; i < frames.length; i++) {
    if (t <= frames[i][0]) {
      const a = frames[i - 1], b = frames[i], k = ease((t - a[0]) / (b[0] - a[0]));
      return a.map((v, j) => v + (b[j] - v) * k);
    }
  }
  return frames[frames.length - 1];
}

/** the three sisters, one mesh: long ridges across the ship's way, fading out at the ends, foam on the crests */
function sisters() {
  const NX = 48, NU = 140, X = 150, U0 = -80, U1 = 230; // (narrow enough to fade out before the camera, off to one side)
  const pos = [], colr = [];
  const sea = new THREE.Color(0x3d4c52), foam = new THREE.Color(0xe8eef0), c = new THREE.Color();
  for (let j = 0; j <= NU; j++) {
    const u = U0 + (U1 - U0) * j / NU;
    for (let i = 0; i <= NX; i++) {
      const x = -X + 2 * X * i / NX, env = ease((X - Math.abs(x)) / 75);
      const h = env * waveH(u, 0);
      // foam where a crest stands tall and on its steep front
      const top = Math.max(...SISTERS.map(([a, d]) => crest(u - d) * (u - d > -4 ? 1 : 0.4)));
      c.copy(sea).lerp(foam, clamp((top * env - 0.72) * 3.5));
      pos.push(x, h - 0.6, u); colr.push(c.r, c.g, c.b);
    }
  }
  return sheet(pos, colr, NX, NU);
}

/** the last wave: a ridge along her length (z), the profile across it (x, travelling +x) a long back up to the
 *  crest and a lip thrown forward and curling down over a hollow face. Height 1 (scaled to the wave's) */
function wall() {
  // the profile: [x m, y], from the trough behind, over the crest and round the curl, down the face to the trough ahead
  const P = [[-90, 0], [-55, 0.22], [-30, 0.55], [-14, 0.84], [-4, 0.98], [6, 1.04], [15, 1.0], [22, 0.86], [26, 0.66],
    [25, 0.5], [20, 0.42], [14, 0.45], [10, 0.36], [8, 0.2], [8.5, 0.06], [11, 0]];
  const FOAM = [0, 0, 0, 0.3, 0.7, 1, 1, 1, 0.95, 0.8, 0.3, 0.15, 0.05, 0, 0.1, 0.5]; // white water on the crest and lip
  // its own shading, unlit (the dusk light left it one flat grey): dark back, darker face, darkest in the hollow
  // under the curl, and the foam in broken streaks along it
  const back = new THREE.Color(0x1d2b2f), face = new THREE.Color(0x15302f), hollow = new THREE.Color(0x0b1a1a), foam = new THREE.Color(0xa3b1b5);
  const c = new THREE.Color(), NZ = 120, Z = 320, pos = [], colr = [];
  for (let j = 0; j <= NZ; j++) {
    const z = -Z + 2 * Z * j / NZ, env = ease((Z - Math.abs(z)) / 110);
    const streak = 0.65 + 0.35 * Math.sin(z * 0.11) * Math.sin(z * 0.037 + 1.3), lump = 1 + 0.05 * Math.sin(z * 0.06) + 0.03 * Math.sin(z * 0.21);
    P.forEach(([x, y], i) => {
      c.copy(i < 6 ? back : i >= 10 && i <= 13 ? hollow : face).lerp(foam, Math.min(1, FOAM[i] * streak * (0.4 + 0.6 * env)));
      pos.push(x * (0.5 + 0.5 * env), y * env * (i > 3 && i < 12 ? lump : 1), z); colr.push(c.r, c.g, c.b);
    });
  }
  const m = sheet(pos, colr, P.length - 1, NZ);
  m.material.dispose();
  m.material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }); // (sharp against the murk)
  return m;
}

/** a grid of (nx + 1) x (nu + 1) points as one double-sided, vertex-coloured mesh */
function sheet(pos, colr, nx, nu) {
  const idx = [];
  for (let j = 0; j < nu; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, d = a + nx + 1, e = d + 1;
    idx.push(a, d, b, b, d, e);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // (a little light of its own: lit only by a stormy dusk it went black, a hole in the sea)
  return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: 0x1e272b }));
}

export class IronStorm extends BoatScene {
  type = 'iron';
  END = END;
  DONE = 'She went down with all hands, and never sent a call for help';
  /** seen through to the end, not cut short with V: its trophy (missions/achievements.js) */
  done(played) { if (played) this.g.achievements.unlock('hidIron'); }
  cardHtml = '<div class="tut-t">Ride out the gale?</div><div class="tut-x">A November storm, laden deep with iron ore, and the seas building astern… or just the usual cinematic camera.</div>'
    + '<div class="tut-b"><button data-v="yes" class="primary">Into the storm</button><button data-v="no">No, just watch</button></div>';
  get music() { return this.g.ironMusic; }
  // dusk going on dark (she went down at about ten past seven), in a full gale from the first moment
  NIGHT = 19.4; // (the hour it plays at, for you and for players near it: core/game.js)
  get setting() { return { clock: (this.g.atmosphere.night || 0) < 0.4 ? this.NIGHT : null, weather: 'storm', snap: true }; }

  plan() {
    const p = this.g.player, run = openRun(p);
    return run && [p.x, p.z, run[0], run[1]];
  }

  build([x0, z0, bh, bs]) {
    const g = this.g;
    this.h = bh; this.bs = bs;
    this.x0 = x0; this.z0 = z0;
    const fx = Math.sin(bh), fz = Math.cos(bh), rx = fz * bs, rz = -fx * bs; // r: toward open water, the camera's side
    this.f = [fx, fz]; this.r = [rx, rz];
    // the ship, whole, laden to the hatches
    const b = new MeshBuilder(false);
    const info = modelIronRunner(b);
    this.fn = info.funnels;
    this.mat = g.player.material.clone();
    this.lights = WINDOW_GLOW.clone();
    this.lights.opacity = 1; this.lights.visible = true;
    this.ship = new THREE.Group();
    this.ship.rotation.order = 'YXZ'; // (pitch, then the roll about her own length)
    const hullM = new THREE.Mesh(b.build(), this.mat), glow = new THREE.Mesh(ironGlow().geometry, this.lights);
    hullM.castShadow = true; glow.renderOrder = 2;
    this.ship.add(hullM, glow, oreHeaps(this.mat));
    this.sea = sisters();
    this.sea.position.x = -bs * 60; // (off to the far side: it fades out before reaching the camera's side)
    this.seaRoot = new THREE.Group();
    this.seaRoot.add(this.sea);
    this.wall = wall();
    this.wall.scale.x = bs; // (its curl toward the camera's side, the way it's coming)
    this.wallRoot = new THREE.Group();
    this.wallRoot.add(this.wall);
    g.scene.add(this.ship, this.seaRoot, this.wallRoot);
    // the three sisters are real water to every other boat out there: they ride up over them (physics/extras.js SEAS),
    // and get carried along (play). The last wave isn't: it's for her alone
    const off = bs * 60;
    this.seaFn = (px, pz) => {
      const R0 = this.seaRoot;
      if (!R0.visible) return 0;
      const dx = px - R0.position.x, dz = pz - R0.position.z, sh = Math.sin(this.h), ch = Math.cos(this.h);
      const u = dx * sh + dz * ch, xl = dx * ch - dz * sh + off;
      if (u < -80 || u > 230 || Math.abs(xl) > 150) return 0;
      return Math.max(0, ease((150 - Math.abs(xl)) / 75) * waveH(u, 0) - 0.6);
    };
    SEAS.push(this.seaFn);
    this.said = false; this.crashed = false; this.flash = false;
    this.along = 0; this.at = [x0, z0, bh];
  }

  /** she keeps steaming on until the wall takes her */
  dist(t) { return SPEED * Math.min(t, CRASH); }

  /** each frame (BoatScene.update): the gale, the seas, the ship */
  play(t, dt) {
    const g = this.g, W = g.weather;
    // in it (your own scene, or near enough someone else's): a full gale, the rain pelting down, lightning all round
    // (yours snapped to the storm at the start; a watcher's goes back to its own weather by itself after)
    const inIt = this.near(SEE);
    if (inIt) {
      const k = Math.min(1, dt * 1.5);
      for (const n of Object.keys(W.lv)) W.lv[n] += (LOOKS.storm[n] - W.lv[n]) * k;
      W.downpour = 1;
      if (W.nextBolt > 3.5) W.nextBolt = 1 + Math.random() * 2.5;
      if (t > CRASH - 1 && !this.flash) { this.flash = true; W.nextBolt = 0; } // (a strike just as it comes down)
    }
    const [fx, fz] = this.f, [rx, rz] = this.r;
    const a = this.dist(t), x = this.x0 + fx * a, z = this.z0 + fz * a, y = TIDE.h;
    this.at = [x, z, this.h];
    // the seas: the three sisters roll up from astern (the wave moves in the ship's frame, along her course)
    const zc = crestZ(t);
    this.seaRoot.position.set(x + fx * zc, y, z + fz * zc);
    this.seaRoot.rotation.y = this.h;
    this.seaRoot.visible = t > 1 && zc < L + 300;
    // a boat caught on one (yours, watching someone else's) is shoved along with it as it lifts her, more the higher
    if (this.watching && this.seaRoot.visible) {
      const p = g.player, up = p.lift > 0.6 ? 0 : this.seaFn(p.x, p.z);
      if (up > 0.5) { const k = Math.min(9, up * 0.8) * dt; p.vx += fx * k; p.vz += fz * k; }
    }
    // the wall, off her far beam, coming on
    const [wc, wh] = rogue(t);
    this.wallRoot.position.set(x + rx * wc, y - 0.5, z + rz * wc);
    this.wallRoot.rotation.y = this.h;
    this.wall.scale.y = wh;
    this.wallRoot.visible = t > 7.5 && t < END - 1;
    // riding it all: the hull lifts and tips with the water under its ends, rolling hard, until the wall takes over
    const hs = waveH(-L / 2, zc) * 0.7, hb = waveH(L / 2, zc) * 0.7, ride = 1 - ease((t - 11) / 2);
    const [, ky, kr, kp] = key(POSE, t);
    const S = this.ship;
    S.position.set(x, y + ky + ((hs + hb) / 2 + Math.sin(t * 0.9) * 0.8) * ride, z);
    S.rotation.y = this.h;
    S.rotation.x = kp + Math.atan2(hs - hb, L) * ride + Math.sin(t * 0.7) * 0.015 * ride;
    S.rotation.z = -this.bs * kr + (0.12 * Math.sin(t * 1.1) + 0.05 * Math.sin(t * 2.3)) * ride; // (-bs: the camera's side down)
    // seas over the bow and green water down the deck
    if (t < CRASH) {
      const n = Math.random() < dt * (5 + 6 * clamp(t / 4)) ? 7 : 0;
      for (let i = 0; i < n; i++) {
        const lz = L / 2 - 4 - Math.random() * L * 0.7, sx = (Math.random() - 0.5) * HB * 2.2;
        g.spray.spawn(x + fx * lz + rx * sx, 3 + Math.random() * 6, z + fz * lz + rz * sx,
          (Math.random() - 0.5) * 8, 3 + Math.random() * 6, (Math.random() - 0.5) * 8, 1.6, 1 + Math.random());
      }
    }
    // a crest breaking against her as it passes: spray along where it meets the hull
    if (zc > -L / 2 - 20 && zc < L / 2 + 160 && Math.random() < dt * 10) {
      for (const [, d] of SISTERS) {
        const lz = zc + d;
        if (lz < -L / 2 || lz > L / 2) continue;
        for (const sg of [-1, 1]) g.spray.burst(x + fx * lz + rx * HB * sg, z + fz * lz + rz * HB * sg, 0, 0, 3.5);
      }
      if (Math.abs(zc) < L / 2) this.shake(0.06);
    }
    // spindrift torn off the wall's crest as it comes
    if (this.wallRoot.visible && t < CRASH + 1 && inIt) {
      for (let i = Math.round(dt * 60); i > 0; i--) {
        const lz = (Math.random() - 0.5) * 300, cx = wc + 8;
        g.spray.spawn(x + rx * cx + fx * lz, y + wh * 0.95, z + rz * cx + fz * lz, rx * 14, 2 + Math.random() * 3, rz * 14, 1.4, 1.2 + Math.random());
      }
    }
    if (t > 6 && !this.said) {
      this.said = true;
      this.say('“We are holding our own.” Her last word on the radio', 4500);
    }
    // the funnel's smoke, working hard, until it's over
    if (t < CRASH) {
      S.updateMatrixWorld(true);
      g.funnelSmoke.emit(S, this.fn, 3, dt, fx * SPEED, fz * SPEED);
    }
    // the lights flicker as she heels, and go out as it comes down on her
    this.lights.opacity = t > 11 && Math.sin(t * 9) + Math.sin(t * 23) > 0.9 ? 0.15 : 1;
    if (t > CRASH && !this.crashed) {
      this.crashed = true;
      this.lights.visible = false;
      this.shake(0.8); this.sfx('splash', 40); this.sfx('bump', 4);
      for (let i = 0; i < 24; i++) {
        const lz = (Math.random() - 0.5) * L * 1.1, sx = (Math.random() - 0.3) * HB * 3;
        g.spray.burst(x + fx * lz + rx * sx, z + fz * lz + rz * sx, 0, 0, 8);
      }
    }
    // white water over her as she goes, and the foam where she was
    if (t > CRASH && Math.random() < dt * 30) {
      const lz = (Math.random() - 0.5) * L, sx = (Math.random() - 0.5) * HB * 3;
      g.spray.burst(x + fx * lz + rx * sx, z + fz * lz + rz * sx, 0, 0, t < CRASH + 3 ? 4 : 1.5);
    }
  }

  /** the camera (BoatScene.camera) */
  shot(t) {
    const [fx, fz] = this.f, [rx, rz] = this.r, [x, z] = this.at;
    // (the cinematic lens is wide: close in, or a 222 m ship looks like a toy)
    if (t < 5.5) {
      // low off the bow, the pilothouse taking the seas, the long deck running back behind it
      return [x + rx * 60 + fx * (L / 2 + 45), 10, z + rz * 60 + fz * (L / 2 + 45), x + fx * 50, 8, z + fz * 50, 0];
    }
    if (t < 10) {
      // out on the quarter, above the seas: the three sisters rolling up from astern
      return [x + rx * 120 - fx * 70, 24, z + rz * 120 - fz * 70, x + fx * 10, 0, z + fz * 10, 1];
    }
    // low off her near bow quarter: the wall rising behind her, its curl in profile, and coming down
    const k = ease((t - 10) / 6);
    return [x + rx * (105 + 25 * k) + fx * 95, 5 + 5 * k, z + rz * (105 + 25 * k) + fz * 95, x - rx * 25 * (1 - k) - fx * 20, 15 - 9 * k, z - rz * 25 * (1 - k) - fz * 20, 2];
  }

  /** over (BoatScene.finish, or a watcher's stopWatching) */
  end() {
    this.g.scene.remove(this.ship, this.seaRoot, this.wallRoot);
    const i = SEAS.indexOf(this.seaFn);
    if (i >= 0) SEAS.splice(i, 1);
    this.g.weather.downpour = 0;
    this.ship.children[0].geometry.dispose(); // (the glow's and the heaps' geometry are shared)
    this.mat.dispose(); this.lights.dispose();
    for (const m of [this.sea, this.wall]) { m.geometry.dispose(); m.material.dispose(); }
    return this.at;
  }
}
