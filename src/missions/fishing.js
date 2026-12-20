// Fishing. Stop out on open water and cast a line (J, or tap the prompt): the
// float sits out off the bow until something bites. Strike when it goes under
// (J again, quickly), then reel it in: press as the marker crosses the green,
// once for a small fish, up to three times for a big one, the green getting
// narrower each time. Miss and the line goes slack and it's gone. Everything you
// land goes in the catch log (in the album), and sells at the fish market.
import * as THREE from 'three';
import { TIDE } from '../environment/tide.js';

const STORE = 'acqua-lenta-catch-v1';

// the lagoon's catch: weight range (kg), price per kg, how hard to land (reel rounds), how often
export const SPECIES = [
  { id: 'cefalo', name: 'Cefalo (grey mullet)', kg: [0.3, 1.8], eur: 4, rounds: 1, w: 26 },
  { id: 'orata', name: 'Orata (gilt-head bream)', kg: [0.3, 2.2], eur: 9, rounds: 2, w: 16 },
  { id: 'branzino', name: 'Branzino (sea bass)', kg: [0.4, 3.5], eur: 10, rounds: 2, w: 14 },
  { id: 'seppia', name: 'Seppia (cuttlefish)', kg: [0.2, 1.2], eur: 8, rounds: 1, w: 12 },
  { id: 'moeca', name: 'Moeca (soft-shell crab)', kg: [0.05, 0.2], eur: 40, rounds: 1, w: 8 },
  { id: 'sogliola', name: 'Sogliola (sole)', kg: [0.2, 0.9], eur: 16, rounds: 2, w: 8 },
  { id: 'anguilla', name: 'Anguilla (eel)', kg: [0.3, 2.5], eur: 12, rounds: 3, w: 6 },
  { id: 'rombo', name: 'Rombo (turbot)', kg: [1, 6], eur: 18, rounds: 3, w: 3 },
  { id: 'boot', name: 'An old boot', kg: [0.6, 0.9], eur: 0, rounds: 1, w: 4 },
];

function pickSpecies() {
  const tot = SPECIES.reduce((s, f) => s + f.w, 0);
  let r = Math.random() * tot;
  for (const f of SPECIES) if ((r -= f.w) <= 0) return f;
  return SPECIES[0];
}

export class Fishing {
  /** hooks: { ui, audio, jobs } */
  constructor(scene, hooks) {
    this.scene = scene;
    this.h = hooks;
    this.state = 'idle'; // idle | wait | bite | reel
    try { this.log = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { this.log = {}; }
    // the float: a little red-and-white bobber
    const g = new THREE.Group();
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xe8332a }));
    const bot = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xf4f1ea }));
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.25, 4), new THREE.MeshLambertMaterial({ color: 0x222222 }));
    stick.position.y = 0.2;
    g.add(top, bot, stick);
    g.visible = false;
    scene.add(g);
    this.float = g;
    this.el = document.getElementById('fishing');
  }

  get active() {
    return this.state !== 'idle';
  }

  _save() {
    try { localStorage.setItem(STORE, JSON.stringify(this.log)); } catch { /* ignore */ }
  }

  /** the catch log for the album: [{ name, n, best }] in species order */
  get entries() {
    return SPECIES.filter((f) => this.log[f.id]).map((f) => ({ name: f.name, n: this.log[f.id].n, best: this.log[f.id].best, boot: f.id === 'boot' }));
  }

  /** J or a tap: cast, strike, or reel, depending */
  press(player) {
    if (this.state === 'idle') return this._cast(player);
    if (this.state === 'wait') { this._show('Too soon: wait for it to go under…'); this.waitT += 1.5; return; }
    if (this.state === 'bite') return this._strike();
    if (this.state === 'reel') return this._reel();
  }

  _cast(player) {
    const fx = Math.sin(player.heading), fz = Math.cos(player.heading);
    this.at = { x: player.x + fx * (player.spec.length / 2 + 6), z: player.z + fz * (player.spec.length / 2 + 6) };
    this.float.position.set(this.at.x, TIDE.h, this.at.z);
    this.float.visible = true;
    this.state = 'wait';
    this.waitT = 3 + Math.random() * 9;
    this.t = 0;
    this.h.audio.beep(300, 0.08);
    this._show('Waiting for a bite… (J when the float goes under)');
  }

  _strike() {
    this.fish = pickSpecies();
    this.round = 0;
    this.state = 'reel';
    this.mk = 0;
    this.dir = 1;
    this._zone();
    this.h.audio.beep(700, 0.08);
  }

  _zone() {
    // the green gets narrower each round, and the marker quicker
    const w = Math.max(0.1, 0.26 - this.round * 0.06 - (this.fish.rounds - 1) * 0.02);
    this.zone = [0.1 + Math.random() * (0.8 - w), 0];
    this.zone[1] = this.zone[0] + w;
    this.speed = 0.9 + this.round * 0.35 + this.fish.rounds * 0.1;
  }

  _reel() {
    if (this.mk >= this.zone[0] && this.mk <= this.zone[1]) {
      this.round++;
      this.h.audio.beep(900 + this.round * 120, 0.06);
      if (this.round >= this.fish.rounds) return this._land();
      this._zone();
    } else {
      this.h.audio.fail();
      this._end('The line went slack. It got away!');
    }
  }

  _land() {
    const f = this.fish;
    const kg = +(f.kg[0] + (f.kg[1] - f.kg[0]) * Math.random() ** 1.6).toFixed(2);
    const eur = Math.round(kg * f.eur);
    const e = (this.log[f.id] ||= { n: 0, best: 0 });
    e.n++;
    const record = kg > e.best && f.id !== 'boot';
    if (kg > e.best) e.best = kg;
    this._save();
    if (eur) this.h.jobs.earn(eur);
    this.h.audio.chime(3);
    this._end(f.id === 'boot'
      ? '🥾 An old boot. Into the bin with it.'
      : `🐟 ${f.name}, ${kg} kg${record ? ' (your biggest!)' : ''}. Sold at the market: +€${eur}`);
  }

  cancel(why) {
    if (this.state === 'idle') return;
    this._end(why);
  }

  _end(msg) {
    this.state = 'idle';
    this.float.visible = false;
    this.el.classList.add('hidden');
    if (msg) this.h.ui.toast(msg, 3500);
  }

  _show(text, bar = false) {
    this.el.classList.remove('hidden');
    this.el.querySelector('.fi-t').textContent = text;
    this.el.querySelector('.fi-bar').style.display = bar ? '' : 'none';
  }

  /** each frame; moving off reels the line in */
  update(dt, player) {
    if (this.state === 'idle') return;
    this.t += dt;
    if (player.speed > 1.2) return this.cancel('You reeled in to get going');
    const f = this.float;
    if (this.state === 'wait') {
      f.position.y = TIDE.h + Math.sin(this.t * 2.2) * 0.03;
      // the odd nibble before the real thing
      if (Math.random() < dt * 0.4) f.position.y -= 0.05;
      if ((this.waitT -= dt) <= 0) {
        this.state = 'bite';
        this.biteT = 1.1;
        this.h.audio.beep(520, 0.12);
        this._show('Bite! Strike now! (J)');
      }
    } else if (this.state === 'bite') {
      f.position.y = TIDE.h - 0.2 + Math.sin(this.t * 18) * 0.05;
      if ((this.biteT -= dt) <= 0) {
        this.state = 'wait';
        this.waitT = 4 + Math.random() * 8;
        this._show('Too slow, it took the bait. Waiting again…');
      }
    } else if (this.state === 'reel') {
      f.position.y = TIDE.h - 0.1 + Math.sin(this.t * 9) * 0.06;
      // the line coming in toward the boat as you reel
      const k = Math.min(1, dt * 0.15 * this.fish.rounds);
      f.position.x += (player.x - f.position.x) * k;
      f.position.z += (player.z - f.position.z) * k;
      this.mk += this.dir * this.speed * dt;
      if (this.mk > 1) { this.mk = 1; this.dir = -1; }
      if (this.mk < 0) { this.mk = 0; this.dir = 1; }
      this._show(`Reel it in! (J in the green) ${'●'.repeat(this.round)}${'○'.repeat(this.fish.rounds - this.round)}`, true);
      const z = this.el.querySelector('.fi-zone'), m = this.el.querySelector('.fi-mk');
      z.style.left = `${this.zone[0] * 100}%`;
      z.style.width = `${(this.zone[1] - this.zone[0]) * 100}%`;
      m.style.left = `${this.mk * 100}%`;
    }
  }
}
