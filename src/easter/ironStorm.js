// "Ride out the gale?": switch to the cinematic camera aboard the Iron Runner and you're asked. Say yes and it
// plays the way the 1975 ore carrier it's drawn from is thought to have gone, in about 20 s: a November gale at
// dusk, steaming on with a list and the seas coming over the deck from astern; three big waves in a row (the
// "three sisters") roll up from behind, and the third buries the bow before the deck has cleared. She dives
// bow first, steeply (the wreck lies in less water than she was long, so the bow hit bottom with the stern
// still up), breaks in two, the bow going on down upright while the stern rolls over and goes under keel up.
// No distress call was ever sent. Then you're back in your own boat, as if you'd pressed V. Like the liner's
// scene (maidenVoyage.js), it owns the ship and the camera while it plays, and V ends it early.
import * as THREE from 'three';
import { MeshBuilder } from '../world/meshbuilder.js';
import { modelIronRunner, IRON, ironGlow } from '../boats/ironRunner.js';
import { WINDOW_GLOW } from '../environment/nightLights.js';
import { LOOKS } from '../environment/weather.js';
import { TIDE } from '../environment/tide.js';
import { settings, saveSettings } from '../core/settings.js';
import { splitGeo, openRun, hideExtras } from './maidenVoyage.js';

const L = IRON.L, HB = IRON.beam / 2;
const SPLIT = L / 2 - 90; // the break, aft of the pilothouse: the bow section the shorter one
const SPEED = 7; // m/s, ~14 kn: about her best, laden
const END = 22; // s, the whole scene

// the three sisters: [height m, crest's distance ahead of the third's] rolling up from astern, overtaking her
const SISTERS = [[7, 150], [9, 75], [13, 0]];
const WAVE_V = 40; // m/s, overtaking the ship (crossing her length in ~5.5 s)
const crestZ = (t) => -L / 2 - 200 + WAVE_V * (t - 2); // the third's crest, along the ship (at the stern at t = 7)
// a crest's profile: a long back and a steep front (the way it travels, +z)
const crest = (s) => Math.exp(-((s / (s > 0 ? 13 : 26)) ** 2));
const waveH = (z, zc) => SISTERS.reduce((h, [a, d]) => h + a * crest(z - zc - d), 0);

// keyframes [t, y, pitch, roll] (pitch > 0: bow down / stern up; roll > 0: starboard down). Together till the break
const DIVE = [[0, 0, 0, 0.02], [6, -0.8, 0.01, 0.06], [9.5, -2.5, 0.03, 0.09], [11, -12, 0.2, 0.1], [12.5, -35, 0.5, 0.1], [14.5, -70, 0.8, 0.1]];
const BOW = [...DIVE, [16.5, -125, 0.75, 0.15], [END, -200, 0.6, 0.2]];
const STERN = [...DIVE, [15.5, -55, 0.65, 0.5], [17.5, -24, 0.3, 2.4], [19.5, -16, 0.18, 3.1], [END, -80, 0.4, 3.14]]; // (keel up a while)
const BREAK = 14.5;

const ease = (x) => x * x * (3 - 2 * x);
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
  const pos = [], colr = [], idx = [];
  const sea = new THREE.Color(0x3d4c52), foam = new THREE.Color(0xe8eef0), c = new THREE.Color();
  for (let j = 0; j <= NU; j++) {
    const u = U0 + (U1 - U0) * j / NU;
    for (let i = 0; i <= NX; i++) {
      const x = -X + 2 * X * i / NX, env = ease(Math.min(1, (X - Math.abs(x)) / 75));
      const h = env * waveH(u, 0);
      // foam where a crest stands tall and on its steep front
      const top = Math.max(...SISTERS.map(([a, d]) => crest(u - d) * (u - d > -4 ? 1 : 0.4)));
      c.copy(sea).lerp(foam, Math.min(1, Math.max(0, (top * env - 0.72) * 3.5)));
      pos.push(x, h - 0.6, u); colr.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < NU; j++) for (let i = 0; i < NX; i++) {
    const a = j * (NX + 1) + i, b = a + 1, d = a + NX + 1, e = d + 1;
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

/** the ship's geometry cut in two at the break: hull and lit windows, [bow, stern] */
function splitShip() {
  const b = new MeshBuilder(false);
  const info = modelIronRunner(b);
  const g = b.build();
  const hull = splitGeo(g, SPLIT);
  g.dispose();
  return { hull, glow: splitGeo(ironGlow().geometry, SPLIT), funnels: info.funnels };
}

export class IronStorm {
  constructor(g) {
    this.g = g;
    this.active = false;
    this.card = document.getElementById('voyage'); // (the liner's card: one scene's offer at a time)
    this.card?.addEventListener('click', (e) => {
      const a = e.target.closest('button');
      if (!a || !this.offering) return;
      this.offering = false;
      this.card.classList.add('hidden');
      if (a.dataset.v === 'yes') this.start();
    });
  }

  /** switched to the cinematic camera in the Iron Runner: ask */
  offer() {
    if (this.active || !this.card) return;
    this.offering = true;
    this.card.innerHTML = '<div class="tut-t">Ride out the gale?</div><div class="tut-x">A November storm, laden deep with iron ore, and the seas building astern… or just the usual cinematic camera.</div>'
      + '<div class="tut-b"><button data-v="yes" class="primary">Into the storm</button><button data-v="no">No, just watch</button></div>';
    this.card.classList.remove('hidden');
    clearTimeout(this._hideT);
    this._hideT = setTimeout(() => { this.card.classList.add('hidden'); this.offering = false; }, 12000);
  }

  hideOffer() { if (this.offering) { this.card?.classList.add('hidden'); this.offering = false; } }

  start() {
    const g = this.g, p = g.player;
    if (p.type !== 'iron' || this.active) return;
    const run = openRun(p);
    if (!run) { g.ui.toast('Not enough open water here: find a bigger lake'); return; }
    const [bh, bs] = run;
    this.active = true;
    this.extras = hideExtras(g);
    // dusk going on dark (she went down at about ten past seven), in a full gale: both put back after
    this.saved = {
      clock: g.clock, mode: settings.timeMode, hour: settings.hour,
      weather: { mode: g.weather.mode, kind: g.weather.kind, next: g.weather.nextChange, plan: g.weather.plan },
    };
    if ((g.atmosphere.night || 0) < 0.4) { g.clock = 19.4; g.setTimeMode('custom', true); g._timeOfDay(0); }
    g.weather.setMode('storm');
    this.t = 0; this.along = 0;
    this.h = bh;
    this.x0 = p.x; this.z0 = p.z;
    const fx = Math.sin(bh), fz = Math.cos(bh), rx = fz * bs, rz = -fx * bs; // r: toward open water, the camera's side
    this.f = [fx, fz]; this.r = [rx, rz];
    const { hull, glow, funnels } = splitShip();
    this.fn = funnels.map(([a, y, z]) => [a, y, z - SPLIT]); // (the funnel is on the stern half)
    this.root = new THREE.Group();
    this.bow = new THREE.Group(); this.stern = new THREE.Group();
    this.mats = [p.material.clone(), p.material.clone()];
    this.lights = WINDOW_GLOW.clone();
    this.lights.opacity = 1; this.lights.visible = true;
    this.mats.push(this.lights);
    [this.bow, this.stern].forEach((h, i) => {
      const m = new THREE.Mesh(hull[i], this.mats[i]);
      m.castShadow = true;
      const w = new THREE.Mesh(glow[i], this.lights);
      w.renderOrder = 2;
      h.add(m, w);
      h.position.z = SPLIT;
      h.rotation.order = 'YXZ'; // (pitch, then the roll about the hull's own length)
      this.root.add(h);
    });
    this.wave = sisters();
    this.wave.position.x = -bs * 60; // (off to the far side: it fades out before reaching the camera's side)
    this.waveRoot = new THREE.Group();
    this.waveRoot.add(this.wave);
    g.scene.add(this.root, this.waveRoot);
    p.root.visible = false;
    if (g.autopilot.enabled) { g.autopilot.disable(); g.ui.setAutopilot(false); }
    g.music.duck(0); g.score.duck(0);
    g.ironMusic.start(); g.ironMusic.setLevel(0.9);
    this.split = false; this.said = false;
    this.cam = new THREE.Vector3(); this.look = new THREE.Vector3(); this._v = new THREE.Vector3(); this.camSet = false; this.phase = -1;
  }

  /** each frame, after the physics: move the ship and play the scene */
  update(dt) {
    if (!this.active) return;
    const g = this.g, p = g.player, t = (this.t += dt);
    // the gale comes on fast (the weather's own blend takes minutes)
    const lv = g.weather.lv, k = Math.min(1, dt * 1.2);
    for (const n of Object.keys(lv)) lv[n] += (LOOKS.storm[n] - lv[n]) * k;
    g.water.uniforms.uStorm.value += (1 - g.water.uniforms.uStorm.value) * k;
    // she keeps steaming on until she goes
    const v = t < 10 ? SPEED : Math.max(0, SPEED * (1 - (t - 10) / 3));
    this.along += v * dt;
    const [fx, fz] = this.f, [rx, rz] = this.r;
    const x = this.x0 + fx * this.along, z = this.z0 + fz * this.along, y = TIDE.h;
    this.root.position.set(x, y, z);
    this.root.rotation.y = this.h;
    p.x = p.px = p.rx = x; p.z = p.pz = p.rz = z; p.heading = p.ph = p.rh = this.h; p.vx = p.vz = 0; p.throttle = 0;
    // the seas: the three sisters roll up from astern (the wave moves in the ship's frame, along her course)
    const zc = crestZ(t);
    this.waveRoot.position.set(x + fx * zc, y, z + fz * zc);
    this.waveRoot.rotation.y = this.h;
    this.waveRoot.visible = t > 1 && zc < L + 300;
    // riding them: the hull lifts and tips with the water under its ends, until the dive takes over
    const hs = waveH(-L / 2, zc) * 0.7, hb = waveH(L / 2, zc) * 0.7, ride = 1 - ease(Math.min(1, Math.max(0, (t - 10) / 2)));
    const rideY = hs + (hb - hs) * (SPLIT + L / 2) / L, rideP = Math.atan2(hs - hb, L);
    const roll = (0.05 * Math.sin(t * 1.1) + 0.02 * Math.sin(t * 2.3)) * ride;
    const pose = (h, frames) => {
      const [, ky, kp, kr] = key(frames, t);
      h.position.y = ky + rideY * ride + Math.sin(t * 0.9) * 0.4 * ride;
      h.rotation.x = kp + rideP * ride;
      h.rotation.z = kr + roll;
    };
    pose(this.bow, BOW); pose(this.stern, STERN);
    // seas over the bow and green water down the deck
    if (t < 11) {
      const n = Math.random() < dt * (3 + 6 * Math.min(1, t / 5)) ? 6 : 0;
      for (let i = 0; i < n; i++) {
        const lz = L / 2 - 4 - Math.random() * L * 0.6, sx = (Math.random() - 0.5) * HB * 2.2;
        g.spray.spawn(x + fx * lz + rx * sx, 3 + Math.random() * 5, z + fz * lz + rz * sx,
          (Math.random() - 0.5) * 6, 3 + Math.random() * 5, (Math.random() - 0.5) * 6, 1.6, 0.9 + Math.random());
      }
    }
    // a crest breaking against her as it passes: spray along where it meets the hull
    if (zc > -L / 2 - 20 && zc < L / 2 + 160 && Math.random() < dt * 10) {
      for (const [, d] of SISTERS) {
        const lz = zc + d;
        if (lz < -L / 2 || lz > L / 2) continue;
        for (const sg of [-1, 1]) g.spray.burst(x + fx * lz + rx * HB * sg, z + fz * lz + rz * HB * sg, 0, 0, 3);
      }
      if (Math.abs(zc) < L / 2) g.rig.addShake(0.05);
    }
    if (t > 6 && !this.said) {
      this.said = true;
      g.ui.toast('“We are holding our own.” Her last word on the radio', 4500);
    }
    // the stern's smoke, working hard, until she dives
    if (t < 12) {
      this.root.updateMatrixWorld(true);
      g.funnelSmoke.emit(this.stern, this.fn, 3, dt, fx * v, fz * v);
    }
    // the lights flicker as she strains, and go out as she breaks
    if (!this.split) this.lights.opacity = t > 10 && Math.sin(t * 9) + Math.sin(t * 23) > 0.9 ? 0.15 : 1;
    if (t > 10.2 && !this.dove) { this.dove = true; g.audio.splash(30); g.rig.addShake(0.35); }
    if (t > BREAK && !this.split) {
      this.split = true;
      this.lights.visible = false;
      g.rig.addShake(0.5);
      g.audio.bump(4);
      for (let i = 0; i < 5; i++) g.spray.burst(x + fx * (SPLIT - i * 10), z + fz * (SPLIT - i * 10), 0, 0, 6);
    }
    // foam and bubbles where she goes under
    if (t > 10 && Math.random() < dt * 20) {
      const lz = SPLIT + (Math.random() - 0.4) * 80;
      g.spray.burst(x + fx * lz + rx * (Math.random() - 0.5) * HB * 2, z + fz * lz + rz * (Math.random() - 0.5) * HB * 2, 0, 0, 1.5);
    }
    g.ironMusic.update(dt);
    if (t >= END) this.finish(true);
  }

  /** the scene's own camera (instead of the cinematic rig's) */
  camera(dt) {
    const g = this.g, cam = g.camera, t = this.t;
    const [fx, fz] = this.f, [rx, rz] = this.r;
    const x = this.root.position.x, z = this.root.position.z;
    let tx, ty, tz, lx, ly, lz, k = Math.min(1, dt * 1.5);
    const phase = t < 5.5 ? 0 : t < 10 ? 1 : t < BREAK ? 2 : 3;
    // (the cinematic lens is wide: close in, or a 222 m ship looks like a toy)
    if (phase === 0) {
      // low off the bow, the pilothouse taking the seas, the long deck running back behind it
      tx = x + rx * 60 + fx * (L / 2 + 45); tz = z + rz * 60 + fz * (L / 2 + 45); ty = 10;
      lx = x + fx * 50; lz = z + fz * 50; ly = 8;
    } else if (phase === 1) {
      // out on the quarter, above the seas: the three sisters rolling up from astern
      tx = x + rx * 120 - fx * 70; tz = z + rz * 120 - fz * 70; ty = 24;
      lx = x + fx * 10; lz = z + fz * 10; ly = 0;
    } else if (phase === 2) {
      // ahead and out: the bow going down, the stern rising
      tx = x + rx * 120 + fx * 140; tz = z + rz * 120 + fz * 140; ty = 14;
      lx = x; lz = z; ly = 10;
    } else {
      // the stern, rolling over and going: watched from close by, wherever it is
      const c = this.stern.localToWorld(this._v.set(0, 0, -(SPLIT + L / 2) / 2));
      tx = c.x + rx * 110 - fx * 40; tz = c.z + rz * 110 - fz * 40; ty = 12;
      lx = c.x; lz = c.z; ly = Math.max(-4, c.y + 6);
    }
    if (!this.camSet || phase !== this.phase) { k = 1; this.camSet = true; this.phase = phase; } // a cut
    this.cam.x += (tx - this.cam.x) * k; this.cam.y += (ty - this.cam.y) * k; this.cam.z += (tz - this.cam.z) * k;
    this.look.set(lx, ly, lz);
    cam.position.copy(this.cam);
    const s = g.rig.shake || 0;
    if (s > 0.001) { cam.position.x += (Math.random() - 0.5) * s * 4; cam.position.y += (Math.random() - 0.5) * s * 4; g.rig.shake = s * Math.max(0, 1 - dt * 3); }
    cam.lookAt(this.look);
    g.rig.pos.copy(cam.position);
    g.rig.look.copy(this.look);
  }

  /** over: back in your own boat, as if you'd pressed V */
  finish(played = false) {
    if (!this.active) return;
    const g = this.g, p = g.player;
    this.active = false;
    g.scene.remove(this.root, this.waveRoot);
    for (const h of [this.bow, this.stern]) h.children.forEach((m) => m.geometry.dispose());
    this.mats.forEach((m) => m.dispose());
    this.wave.geometry.dispose(); this.wave.material.dispose();
    p.root.visible = true;
    g.ironMusic.stop();
    if (this.extras) { this.extras(); this.extras = null; }
    g.music.duck(1); g.score.duck(1);
    const st = this.saved;
    if (st) {
      g.clock = st.clock;
      g.setTimeMode(st.mode, true);
      if (st.mode !== 'custom') { settings.hour = st.hour; saveSettings(); }
      g.clock = st.clock; // (a preset mode would snap the clock: keep the time it was)
      g._timeOfDay(0);
      const W = g.weather, w = st.weather;
      W.mode = w.mode; W.kind = w.kind; W.nextChange = w.next; W.plan = w.plan;
      W.snap();
      this.saved = null;
    }
    g.setBoat(g.homeBoat);
    this.backToChase = true; // the camera goes back to the chase view once you open the throttle (game.js)
    p.place(this.root.position.x, this.root.position.z, this.h);
    p.updateVisual(0);
    g.rig.snap(p);
    g.ui.toast(played ? `Back in your ${p.spec.name.toLowerCase()}. She went down with all hands, and never sent a call for help` : `Back in your ${p.spec.name.toLowerCase()}`, 4500);
  }
}
