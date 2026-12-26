// "Recreate the movie?": switch to the cinematic camera at the helm of the
// ocean liner and you're asked. Say yes and an iceberg rises ahead; the liner
// steams into it, scrapes down its side, settles by the head, breaks in two
// between the third and fourth funnels, the stern falls back, stands on end
// and slides under. Then you're back in your own boat, as if you'd pressed V.
// While it plays the scene owns the ship and the camera (see game.js); V ends
// it early.
import * as THREE from 'three';
import { MeshBuilder } from '../world/meshbuilder.js';
import { modelLiner, LINER, linerGlow } from '../boats/liner.js';
import { WINDOW_GLOW } from '../environment/nightLights.js';
import { sdfWorld } from '../world/layout.js';
import { vnoise } from '../core/rng.js';
import { settings, saveSettings } from '../core/settings.js';

const L = LINER.L, HB = LINER.beam / 2;
const SPLIT = -L * 0.12; // the break: between the third and fourth funnels
const SPEED = 12.5; // m/s at the collision (~24 kn)
const BERG_AHEAD = L / 2 + 90; // from the ship's centre at the start (~6 s to the ice)
const BERG_SIDE = HB + 6; // the berg's centre, out to starboard: it scrapes along that side
const END = 46; // story seconds after the collision...
const TS = 20 / END; // ...played quick: the whole sinking takes about 20 s

// keyframes [t, y, pitch] after the collision (pitch > 0: bow down / stern up)
const BOW = [[0, 0, 0], [4, 0, 0], [15, -7, 0.08], [18, -10, 0.17], [22, -30, 0.45], [30, -90, 0.75], [END, -200, 0.8]];
const STERN = [[0, 0, 0], [4, 0, 0], [15, -7, 0.08], [18, -9, 0.22], [20.5, -6, 0.02], [26, -14, 1.0], [29, -16, 1.45], [33, -30, 1.5], [44, -150, 1.52], [END, -200, 1.52]];

const ease = (x) => x * x * (3 - 2 * x);
function key(frames, t) {
  if (t <= frames[0][0]) return frames[0];
  for (let i = 1; i < frames.length; i++) {
    const [t1, y1, p1] = frames[i];
    if (t <= t1) {
      const [t0, y0, p0] = frames[i - 1];
      const k = ease((t - t0) / (t1 - t0));
      return [t, y0 + (y1 - y0) * k, p0 + (p1 - p0) * k];
    }
  }
  return frames[frames.length - 1];
}

/** the liner's geometry cut in two at local z = SPLIT: [bow, stern]. A clean
 * cut: triangles that cross the break are clipped at it (so the long hull
 * sides, decks and the mast wire end there instead of trailing whole). */
function splitShip() {
  const b = new MeshBuilder(false);
  const info = modelLiner(b);
  const g = b.build();
  const hull = splitGeo(g);
  g.dispose();
  // the lit windows too (built from the model just made; that geometry is shared, so it's kept)
  return { hull, glow: splitGeo(linerGlow().geometry), funnels: info.funnels };
}

/** a geometry cut in two at local z = at: [the part ahead, the part behind], each pivoted at the cut */
export function splitGeo(g, at = SPLIT) {
  const names = ['position', 'color', 'uv', 'normal'].filter((n) => g.attributes[n]);
  const sizes = names.map((n) => g.attributes[n].itemSize);
  const out = [names.map(() => []), names.map(() => [])];
  const P = g.attributes.position;
  // a vertex: every attribute's values, flattened in the order of names
  const vert = (i) => names.flatMap((n, k) => Array.from(g.attributes[n].array.slice(i * sizes[k], (i + 1) * sizes[k])));
  const lerp = (a, c, t) => a.map((x, i) => x + (c[i] - x) * t);
  const emit = (o, poly) => {
    for (let i = 1; i + 1 < poly.length; i++) for (const v of [poly[0], poly[i], poly[i + 1]]) {
      let off = 0;
      names.forEach((_, k) => { for (let c = 0; c < sizes[k]; c++) o[k].push(v[off + c]); off += sizes[k]; });
    }
  };
  for (let t = 0; t < P.count; t += 3) {
    const vs = [vert(t), vert(t + 1), vert(t + 2)];
    const d = [0, 1, 2].map((i) => P.getZ(t + i) - at);
    if (d.every((x) => x >= 0)) { emit(out[0], vs); continue; }
    if (d.every((x) => x < 0)) { emit(out[1], vs); continue; }
    // clip against each side of the plane (Sutherland-Hodgman, one plane)
    for (const [side, sg] of [[0, 1], [1, -1]]) {
      const poly = [];
      for (let i = 0; i < 3; i++) {
        const j = (i + 1) % 3, di = d[i] * sg, dj = d[j] * sg;
        if (di >= 0) poly.push(vs[i]);
        if ((di >= 0) !== (dj >= 0)) poly.push(lerp(vs[i], vs[j], di / (di - dj)));
      }
      if (poly.length >= 3) emit(out[side], poly);
    }
  }
  return out.map((o) => {
    const h = new THREE.BufferGeometry();
    names.forEach((n, k) => h.setAttribute(n, new THREE.Float32BufferAttribute(o[k], sizes[k])));
    h.translate(0, 0, -at); // pivot at the break
    h.computeBoundingSphere();
    return h;
  });
}

function iceberg() {
  const geo = new THREE.IcosahedronGeometry(1, 3);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = 1 + 0.35 * vnoise(x * 1.7 + 3, z * 1.7 + y * 1.3, 61) + 0.18 * vnoise(x * 4, y * 4 + z * 3, 62);
    // a peaked, lopsided top and a broad base under the water
    const yy = y > 0 ? y * (1.2 + 0.5 * Math.max(0, x)) : y * 0.8;
    p.setXYZ(i, x * r * 24, yy * r * 22 + 4, z * r * 18);
  }
  geo.computeVertexNormals();
  const berg = new THREE.Mesh(geo.toNonIndexed(), new THREE.MeshLambertMaterial({ color: 0xe9f4f8, flatShading: true }));
  berg.geometry.computeVertexNormals();
  berg.castShadow = true;
  return berg;
}

/** a straight run of open water ahead of p to steam down, with open water off one side too for the camera to watch
 *  from: [heading, side (1 starboard, -1 port)], or null with none near enough (the storm scene's too) */
export function openRun(p) {
  let best = -1, bh = p.heading, bs = 1;
  const water = (x, z) => sdfWorld(x, z) > 10;
  for (let k = 0; k < 48; k++) {
    const h = p.heading + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 24);
    const fx = Math.sin(h), fz = Math.cos(h), rx = fz, rz = -fx;
    let run = 0;
    for (let d = 0; d <= 560; d += 20) {
      if (Math.min(sdfWorld(p.x + fx * d, p.z + fz * d), sdfWorld(p.x + fx * d + rx * 30, p.z + fz * d + rz * 30), sdfWorld(p.x + fx * d - rx * 30, p.z + fz * d - rz * 30)) < 12) break;
      run = d;
    }
    if (run < 380) continue;
    for (const sg of [1, -1]) {
      let open = 0, n = 0;
      for (let d = 0; d <= 360; d += 40) for (let o = 40; o <= 260; o += 30) { n++; if (water(p.x + fx * d + rx * o * sg, p.z + fz * d + rz * o * sg)) open++; }
      const score = Math.min(run, 560) + (open / n) * 1000;
      if (score > best) { best = score; bh = h; bs = sg; }
    }
  }
  return best < 0 ? null : [bh, bs];
}

/** for a scene: the searchlight out at once (its beam and light would stay where the ship was) and any lion
 *  figurehead hidden; returns what puts them back as they were */
export function hideExtras(g) {
  const S = g.searchlight, on = S.on;
  S.on = false; S.k = 0; S.light.intensity = 0; S.beam.visible = false;
  const figs = [];
  g.player.tilt.traverse((o) => { if (o.userData.figurehead && o.visible) { o.visible = false; figs.push(o); } });
  return () => { S.on = on; for (const o of figs) o.visible = true; };
}

export class MaidenVoyage {
  constructor(g) {
    this.g = g;
    this.type = 'liner'; // (the boat whose cinematic camera offers it: game.scenes)
    this.active = false;
    this.card = document.getElementById('voyage');
    this.card?.addEventListener('click', (e) => {
      const a = e.target.closest('button');
      if (!a) return;
      this.card.classList.add('hidden');
      if (a.dataset.v === 'yes') this.start();
    });
  }

  /** switched to the cinematic camera in the liner: ask */
  offer() {
    if (this.active || !this.card) return;
    this.card.innerHTML = '<div class="tut-t">Recreate the movie?</div><div class="tut-x">Full speed through the ice field… or just the usual cinematic camera.</div>'
      + '<div class="tut-b"><button data-v="yes" class="primary">Full speed ahead</button><button data-v="no">No, just watch</button></div>';
    this.card.classList.remove('hidden');
    clearTimeout(this._hideT);
    this._hideT = setTimeout(() => this.card.classList.add('hidden'), 12000);
  }

  hideOffer() { this.card?.classList.add('hidden'); }

  start() {
    const g = this.g, p = g.player;
    if (p.type !== 'liner' || this.active) return;
    const run = openRun(p);
    if (!run) { g.ui.toast('Not enough open water here: find a bigger lake'); return; }
    const [bh, bs] = run;
    this.active = true;
    this.extras = hideExtras(g);
    // it happened at night: make it night for the scene, and put the clock back after
    this.savedTime = { clock: g.clock, mode: settings.timeMode, hour: settings.hour };
    if ((g.atmosphere.night || 0) < 0.6) { g.clock = 23.2; g.setTimeMode('custom', true); g._timeOfDay(0); }
    this.t = -BERG_AHEAD / SPEED + (L / 2 + 6) / SPEED; // the bow meets the berg at t = 0
    this.h = bh;
    this.x0 = p.x; this.z0 = p.z;
    const fx = Math.sin(bh), fz = Math.cos(bh), rx = fz * bs, rz = -fx * bs; // r: toward the berg's side
    this.f = [fx, fz]; this.r = [rx, rz]; this.side = bs;
    // the ship, in two halves that start as one
    const { hull, glow, funnels } = splitShip();
    this.funnels = funnels; this._fn = null;
    this.root = new THREE.Group();
    this.bow = new THREE.Group(); this.stern = new THREE.Group();
    this.mats = [p.material.clone(), p.material.clone()];
    // every light aboard burning, until she breaks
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
      this.root.add(h);
    });
    this.berg = iceberg();
    const bx = p.x + fx * BERG_AHEAD + rx * BERG_SIDE, bz = p.z + fz * BERG_AHEAD + rz * BERG_SIDE;
    this.berg.position.set(bx, 0, bz);
    this.berg.rotation.y = Math.random() * 6.28;
    g.scene.add(this.root, this.berg);
    this.bergAt = [bx, bz];
    p.root.visible = false;
    if (g.autopilot.enabled) { g.autopilot.disable(); g.ui.setAutopilot(false); }
    g.audio.horn(true);
    // the music, over everything else
    g.music.duck(0); g.score.duck(0);
    g.crashMusic.start(); g.crashMusic.setLevel(0.9);
    this.hit = false; this.split = false; this.slam = false; this.along = 0; this.v = SPEED;
    this.cam = new THREE.Vector3(); this.look = new THREE.Vector3(); this.camSet = false;
  }

  /** each frame, after the physics: move the ship and play the scene */
  update(dt) {
    if (!this.active) return;
    const g = this.g, p = g.player;
    this.t += dt;
    const t = this.t > 0 ? this.t / TS : this.t; // story time (the approach plays as is)
    // under way until the collision, then she loses way over a few seconds
    if (t > 0) this.v = Math.max(0, this.v - dt * SPEED / (6 * TS));
    this.along += this.v * dt;
    const [fx, fz] = this.f, [rx, rz] = this.r;
    const x = this.x0 + fx * this.along, z = this.z0 + fz * this.along;
    this.root.position.set(x, 0, z);
    this.root.rotation.y = this.h;
    // the player stays with the ship (so the world streams round it), going nowhere by itself
    p.x = p.px = p.rx = x; p.z = p.pz = p.rz = z; p.heading = p.ph = p.rh = this.h; p.vx = p.vz = 0; p.throttle = 0;
    if (t > 0 && !this.hit) {
      this.hit = true;
      g.rig.addShake(0.5);
      g.audio.bump(3);
      g.audio.splash(30);
    }
    // grinding down the starboard side: ice and spray along the waterline
    if (this.hit && t < 7) {
      const zl = BERG_AHEAD - this.along; // where on the hull the berg is (local z)
      for (let i = 0; i < 3; i++) {
        const lz = zl + (Math.random() - 0.5) * 10;
        g.spray.spawn(x + rx * HB + fx * lz, 1 + Math.random() * 4, z + rz * HB + fz * lz,
          rx * (2 + Math.random() * 4), 2 + Math.random() * 4, rz * (2 + Math.random() * 4), 1.2, 0.8 + Math.random());
      }
      if (Math.random() < dt * 4) g.rig.addShake(0.08);
    }
    // full ahead: the three working funnels pour smoke (the fourth was a dummy), less once she's struck
    if (!this.split) {
      const fn = (this._fn ||= this.funnels.map(([fx0, fy, fz0]) => [fx0, fy, fz0 - SPLIT]));
      this.root.updateMatrixWorld(true);
      g.funnelSmoke.emit(this.bow, fn, t < 0 ? 4 : 1.5, dt, fx * this.v, fz * this.v);
    }
    const [, by, bp] = key(BOW, t), [, sy, sp] = key(STERN, t);
    this.bow.position.y = by; this.bow.rotation.x = bp;
    this.stern.position.y = sy; this.stern.rotation.x = sp;
    // the lights flicker as she strains, and go out as she breaks
    if (!this.split) this.lights.opacity = t > 15 && Math.sin(t * 9) + Math.sin(t * 23) > 0.9 ? 0.15 : 1;
    if (t > 17 && !this.split) {
      this.split = true;
      this.lights.visible = false;
      g.rig.addShake(0.45);
      g.audio.bump(4);
      g.spray.burst(x + fx * SPLIT, z + fz * SPLIT, 0, 0, 6);
    }
    if (t > 20.5 && !this.slam) {
      this.slam = true;
      g.audio.splash(10);
      g.rig.addShake(0.3);
      for (let i = 0; i < 6; i++) g.spray.burst(x + fx * (SPLIT - i * 12) + rx * (Math.random() - 0.5) * 20, z + fz * (SPLIT - i * 12) + rz * (Math.random() - 0.5) * 20, 0, 0, 5);
    }
    // bubbles and foam where she goes under
    if (t > 12 && t < 44 && Math.random() < dt * 18) {
      const lz = SPLIT + (Math.random() - 0.3) * 40;
      g.spray.burst(x + fx * lz + rx * (Math.random() - 0.5) * HB * 2, z + fz * lz + rz * (Math.random() - 0.5) * HB * 2, 0, 0, 1.5);
    }
    g.crashMusic.update(dt);
    if (t >= END) this.finish(true);
  }

  /** the scene's own camera (instead of the cinematic rig's) */
  camera(dt) {
    const g = this.g, cam = g.camera, t = this.t > 0 ? this.t / TS : this.t;
    const [fx, fz] = this.f, [rx, rz] = this.r;
    const x = this.root.position.x, z = this.root.position.z;
    let tx, ty, tz, lx, ly, lz, k = Math.min(1, dt * 1.5);
    if (t < -2) {
      // from the ice: low, off the berg's far side, watching her come on
      const [bx, bz] = this.bergAt;
      tx = bx + rx * 70 + fx * 40; tz = bz + rz * 70 + fz * 40; ty = 9;
      lx = x + fx * L * 0.3; lz = z + fz * L * 0.3; ly = 14;
    } else if (t < 9) {
      // along the starboard side as she scrapes by
      tx = x + rx * 110 + fx * 50; tz = z + rz * 110 + fz * 50; ty = 24;
      lx = x + fx * 30; lz = z + fz * 30; ly = 10;
    } else if (t < 25) {
      // broadside and well back: the settling and the break
      const a = (t - 9) * 0.012;
      tx = x + (rx * Math.cos(a) + fx * Math.sin(a)) * 210; tz = z + (rz * Math.cos(a) + fz * Math.sin(a)) * 210; ty = 26;
      lx = x + fx * SPLIT; lz = z + fz * SPLIT; ly = 0;
    } else {
      // the stern standing on end, and going
      const sx = x + fx * SPLIT, sz = z + fz * SPLIT;
      tx = sx + rx * 170 - fx * 50; tz = sz + rz * 170 - fz * 50; ty = 16;
      lx = sx - fx * 20; lz = sz - fz * 20; ly = Math.max(-10, this.stern.position.y + 30);
    }
    if (!this.camSet) { k = 1; this.camSet = true; }
    this._lastPhase ??= 0;
    const phase = t < -2 ? 0 : t < 9 ? 1 : t < 25 ? 2 : 3;
    if (phase !== this._lastPhase) { k = 1; this._lastPhase = phase; } // a cut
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
    g.scene.remove(this.root, this.berg);
    for (const h of [this.bow, this.stern]) h.children.forEach((m) => m.geometry.dispose());
    this.mats.forEach((m) => m.dispose());
    this.berg.geometry.dispose(); this.berg.material.dispose();
    p.root.visible = true;
    g.crashMusic.stop();
    if (this.extras) { this.extras(); this.extras = null; } // (the searchlight and the lion, as they were)
    g.music.duck(1); g.score.duck(1);
    const st = this.savedTime;
    if (st) {
      g.clock = st.clock;
      g.setTimeMode(st.mode, true);
      if (st.mode !== 'custom') { settings.hour = st.hour; saveSettings(); }
      g.clock = st.clock; // (a preset mode would snap the clock: keep the time it was)
      g._timeOfDay(0);
      this.savedTime = null;
    }
    g.setBoat(g.homeBoat);
    if (played) g.achievements.unlock('titanic'); // (seen through to the end, not cut short with V)
    this.backToChase = true; // the camera goes back to the chase view once you open the throttle (game.js)
    p.place(this.root.position.x, this.root.position.z, this.h);
    p.updateVisual(0);
    g.rig.snap(p);
    g.ui.toast(`Back in your ${p.spec.name.toLowerCase()}. She was unsinkable, they said`, 4000);
  }
}
