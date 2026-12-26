// What the hidden boats' cinematic scenes share (the Iron Runner's storm, ironStorm.js; the fishing boat's shark,
// sharkAttack.js): switch to the cinematic camera aboard and a card asks; say yes and the scene takes the ship and
// the camera (game.cutscene), with its own song, time of day and weather, the searchlight off and any lion hidden;
// at the end everything is put back and you're in your own boat where it ended, as if you'd pressed V.
// A scene class extends this and gives: type (the boat), music (the game's PartyMusic for it), card (the offer's
// HTML), begin() (build it; false if there's no room here), play(t, dt), shot(t) (the camera: [tx, ty, tz, lx, ly,
// lz, phase, lock], a new phase being a cut, lock holding it there unsmoothed), end(); and END (s) and DONE (the toast after it, seen through).
import * as THREE from 'three';
import { settings, saveSettings } from '../core/settings.js';
import { hideExtras } from './maidenVoyage.js';

export class BoatScene {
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
    this.cam = new THREE.Vector3(); this.look = new THREE.Vector3(); this._v = new THREE.Vector3();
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

  start() {
    const g = this.g, p = g.player;
    if (p.type !== this.type || this.active) return;
    if (this.begin() === false) { g.ui.toast('Not enough open water here: find a bigger lake'); return; }
    this.active = true;
    this.extras = hideExtras(g);
    const W = g.weather, s = this.setting;
    this.saved = { clock: g.clock, mode: settings.timeMode, hour: settings.hour, weather: { mode: W.mode, kind: W.kind, next: W.nextChange, plan: W.plan } };
    if (s.clock != null) { g.clock = s.clock; g.setTimeMode('custom', true); g._timeOfDay(0); }
    if (s.weather) { W.setMode(s.weather); if (s.snap) W.snap(); } // (or it blows up as the scene plays)
    p.root.visible = false;
    if (g.autopilot.enabled) { g.autopilot.disable(); g.ui.setAutopilot(false); }
    g.music.duck(0); g.score.duck(0);
    this.music.start(); this.music.setLevel(0.9);
    this.t = 0; this.camSet = false; this.phase = -1;
  }

  /** each frame, after the physics: the scene plays, the player kept with it (so the world streams round it) */
  update(dt) {
    if (!this.active) return;
    const p = this.g.player;
    this.t += dt;
    this.play(this.t, dt);
    p.px = p.rx = p.x; p.pz = p.rz = p.z; p.ph = p.rh = p.heading; p.vx = p.vz = 0; p.throttle = 0;
    this.music.update(dt);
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

  /** over (or V): everything back as it was, and you in your own boat where it ended */
  finish(played = false) {
    if (!this.active) return;
    const g = this.g, p = g.player;
    this.active = false;
    const [x, z, h] = this.end();
    p.root.visible = true;
    this.music.stop();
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
    p.place(x, z, h);
    p.updateVisual(0);
    g.rig.snap(p);
    const name = p.spec.name.toLowerCase();
    g.ui.toast(played ? `Back in your ${name}. ${this.DONE}` : `Back in your ${name}`, 4500);
  }
}
