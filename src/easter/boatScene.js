// What the hidden boats' cinematic scenes share (the liner's iceberg, maidenVoyage.js; the Iron Runner's storm,
// ironStorm.js; the fishing boat's shark, sharkAttack.js): switch to the cinematic camera aboard and a card asks;
// say yes and the scene takes the ship and the camera (game.cutscene), with its own song, time of day and weather,
// the searchlight off and any lion hidden; at the end everything is put back and you're in your own boat where it
// ended, as if you'd pressed V.
// In a shared world everyone else sees it too: the scene's `fx` (where it is and how far in) goes out with your
// boat's extras (net/fx.js), and their game plays a copy of it there, watching (no camera, player, toasts or song
// of its own: the song is already heard through SongMix), in step with yours.
// A scene class extends this and gives: type (the boat), music (the game's PartyMusic for it, if it has a song), cardHtml (the
// offer), plan() (where it plays, from your boat: a pose [x, z, heading, side], or null with no room here),
// build(pose), play(t, dt), shot(t) (the camera: [tx, ty, tz, lx, ly, lz, phase, lock], a new phase being a cut,
// lock holding it there unsmoothed), end() (take it all away; where to put you back: [x, z, heading]); and END (s),
// T0 (the time it starts from, if not 0) and DONE (the toast after it, seen through).
import * as THREE from 'three';
import { settings, saveSettings } from '../core/settings.js';
import { sdfWorld } from '../world/layout.js';
import { getSeed } from '../core/rng.js';

/** a geometry cut in two at local z = at: [the part ahead, the part behind], each pivoted at the cut */
export function splitGeo(g, at) {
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

const r1 = (v) => Math.round(v * 10) / 10, r3 = (v) => Math.round(v * 1000) / 1000;

export class BoatScene {
  /** watching: a copy of another player's scene (net/fx.js), not one of your own */
  constructor(g, watching = false) {
    this.g = g;
    this.active = false;
    this.watching = watching;
    this.T0 = 0;
    this.cam = new THREE.Vector3(); this.look = new THREE.Vector3(); this._v = new THREE.Vector3();
    if (watching) return;
    this.card = document.getElementById('voyage'); // (one scene's offer at a time)
    this.card?.addEventListener('click', (e) => {
      const a = e.target.closest('button');
      if (!a || !this.offering) return;
      this.offering = false;
      this.card.classList.add('hidden');
      if (a.dataset.v === 'yes') this.start();
    });
  }

  /** switched to the cinematic camera aboard: ask */
  offer() {
    if (this.active || !this.card) return;
    this.offering = true;
    this.card.innerHTML = this.cardHtml;
    this.card.classList.remove('hidden');
    clearTimeout(this._hideT);
    this._hideT = setTimeout(() => { this.card.classList.add('hidden'); this.offering = false; }, 12000);
  }

  hideOffer() { if (this.offering) { this.card?.classList.add('hidden'); this.offering = false; } }

  /** the scene's time and weather: { clock (an hour, or null to leave it), weather, snap (straight into it) } */
  get setting() { return { clock: null, weather: null }; }
  NIGHT = null; // the hour a scene set at night plays at (MaidenVoyage, IronStorm), here and for players near it

  /** what others need to play it along with you (net/fx.js): [x, z, heading, side, seconds in] */
  get fx() { const [x, z, h, s] = this.pose; return [r1(x), r1(z), r3(h), s, r1(this.t)]; }

  // the scene's knocks, and what it says: yours, not a watcher's
  shake(a) { if (!this.watching) this.g.rig.addShake(a); }
  // (its sounds are heard by a watcher too, from where it is)
  sfx(name, k) { const [x, z] = this.at || this.pose; this.g.audio[name](k, this.watching ? { x, z } : null); }
  say(text, ms) { if (!this.watching) this.g.ui.toast(text, ms); }
  /** whether the camera is close enough to be in it (a watcher's weather) */
  near(d) { const c = this.g.camera.position, [x, z] = this.at || this.pose; return !this.watching || Math.hypot(c.x - x, c.z - z) < d; }

  start() {
    const g = this.g, p = g.player;
    if (p.type !== this.type || this.active) return;
    const pose = this.plan();
    if (!pose) { g.ui.toast('Not enough open water here: find a bigger lake'); return; }
    this.pose = pose;
    this.build(pose);
    this.active = true;
    this.extras = hideExtras(g);
    const W = g.weather, s = this.setting;
    this.saved = { clock: g.clock, at: performance.now(), mode: settings.timeMode, hour: settings.hour, weather: { mode: W.mode, kind: W.kind, next: W.nextChange, plan: W.plan } };
    if (s.clock != null) { g.clock = s.clock; g.setTimeMode('custom', true); g._timeOfDay(0); }
    if (s.weather) { W.setMode(s.weather); if (s.snap) W.snap(); } // (or it blows up as the scene plays)
    p.root.visible = false;
    if (g.autopilot.enabled) { g.autopilot.disable(); g.ui.setAutopilot(false); }
    g.music.duck(0); g.score.duck(0);
    this.music?.start(); this.music?.setLevel(0.9);
    this.t = this.T0; this.camSet = false; this.phase = -1;
  }

  /** another player's scene, from t s in (net/fx.js) */
  watch(pose, t) {
    this.pose = pose;
    this.build(pose);
    this.active = true;
    this.t = t;
  }

  /** each frame, after the physics: the scene plays, the player kept with it (so the world streams round it) */
  update(dt) {
    if (!this.active) return;
    this.t += dt;
    this.play(this.t, dt);
    if (this.watching) return;
    const p = this.g.player, [x, z, h] = this.at || this.pose;
    p.x = x; p.z = z; p.heading = h;
    p.px = p.rx = p.x; p.pz = p.rz = p.z; p.ph = p.rh = p.heading; p.vx = p.vz = 0; p.throttle = 0;
    this.music?.update(dt);
    if (this.t >= this.END) this.finish(true);
  }

  /** the scene's own camera (instead of the cinematic rig's): eased toward the shot, cut on a new phase */
  camera(dt) {
    const g = this.g, cam = g.camera;
    const [tx, ty, tz, lx, ly, lz, phase, lock] = this.shot(this.t);
    let k = Math.min(1, dt * 1.5);
    if (!this.camSet || phase !== this.phase || lock) { k = 1; this.camSet = true; this.phase = phase; }
    this.cam.x += (tx - this.cam.x) * k; this.cam.y += (ty - this.cam.y) * k; this.cam.z += (tz - this.cam.z) * k;
    this.look.set(lx, ly, lz);
    cam.position.copy(this.cam);
    const s = g.rig.shake || 0;
    if (s > 0.001) { cam.position.x += (Math.random() - 0.5) * s * 4; cam.position.y += (Math.random() - 0.5) * s * 4; g.rig.shake = s * Math.max(0, 1 - dt * 3); }
    cam.lookAt(this.look);
    g.rig.pos.copy(cam.position);
    g.rig.look.copy(this.look);
  }

  /** a watcher's copy, put away (it ended, or they stopped it) */
  stopWatching() {
    if (!this.active) return;
    this.active = false;
    this.end();
  }

  /** over (or V): everything back as it was, and you in your own boat where it ended */
  finish(played = false) {
    if (!this.active || this.watching) return;
    const g = this.g, p = g.player;
    this.active = false;
    const [x, z, h] = this.end();
    p.root.visible = true;
    this.music?.stop();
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
    this.done?.(played);
    g.setBoat(g.homeBoat);
    this.backToChase = true; // the camera goes back to the chase view once you open the throttle (game.js)
    p.place(x, z, h);
    p.updateVisual(0);
    g.rig.snap(p);
    const name = p.spec.name.toLowerCase();
    g.ui.toast(played ? `Back in your ${name}. ${this.DONE}` : `Back in your ${name}`, 4500);
  }
}

/** what a scene leaves behind (the castaway island and its wreck, the liner's iceberg): kept for this world in the
 *  browser until that scene plays again, solid, and shown to others (net/fx.js). View: new View(g, x, z, heading, side),
 *  with dispose() */
export class Keepsake {
  constructor(g, name, View) {
    this.g = g; this.name = name; this.View = View;
    this.view = null;
    this.reload();
  }

  /** this world's, from the browser (again on a new seed: game.regenerate) */
  reload() {
    if (this.view) this.view.dispose();
    this.view = null;
    try { this.state = JSON.parse(localStorage.getItem(this.key) || 'null'); } catch { this.state = null; }
    if (this.state) this.view = new this.View(this.g, this.state.x, this.state.z, this.state.h, this.state.s);
  }

  get key() { return `acqua-lenta-${this.name}-${getSeed()}`; }

  /** a new one (the scene's, at its end) */
  set(x, z, h, s = 1) {
    this.clear();
    this.state = { x, z, h, s };
    try { localStorage.setItem(this.key, JSON.stringify(this.state)); } catch { /* storage full or off: this session only */ }
    this.view = new this.View(this.g, x, z, h, s);
  }

  clear() {
    if (this.view) this.view.dispose();
    this.view = null; this.state = null;
    try { localStorage.removeItem(this.key); } catch { /* ignore */ }
  }

  /** each frame: whatever moves in it (the castaways' fire) */
  update(dt) { this.view?.update?.(dt); }

  /** for others in a shared world: [x, z, heading, side] */
  get fx() { const s = this.state, r1 = (v) => Math.round(v * 10) / 10; return s ? [r1(s.x), r1(s.z), Math.round(s.h * 1000) / 1000, s.s ?? 1] : null; }
}

