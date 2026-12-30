// Fire on the quay! While you're in the fireboat, now and then a building
// beside a canal catches fire somewhere near you: flames in the windows and a
// column of smoke you can see across the city. Get within reach and hose it
// down (boats/fireboat.js) before it burns out of control. Pays more the
// quicker you are. Placed at the taxi stands' quays (missions/places.js), so a
// fire is always somewhere a boat can reach.
import * as THREE from 'three';
import { S, toGrid, toWorld } from '../world/layout.js';
import { taxiStands } from './places.js';

const FIRST = 14, GAP = [35, 70]; // s before the first fire, then between fires
const LIMIT = 320; // s before the mainland brigade gets there first
const HP = 1; // how much hosing a fresh fire takes (it grows while it burns)

function glowTexture(inner, outer) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, inner);
  gr.addColorStop(0.45, outer);
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Fires {
  constructor(scene, hooks) {
    this.scene = scene;
    this.ui = hooks.ui;
    this.audio = hooks.audio;
    this.jobs = hooks.jobs;
    this.busy = hooks.busy; // () => true while the job panel belongs to something else
    this.on = false;
    this.fire = null;
    this.timer = FIRST;
    this.recent = [];
    this.markers = [];
    this.root = new THREE.Group();
    this.root.visible = false;
    scene.add(this.root);
    const flameTex = glowTexture('rgba(255,250,200,1)', 'rgba(255,120,20,0.85)');
    const smokeTex = glowTexture('rgba(70,66,62,0.85)', 'rgba(50,48,46,0.45)');
    this.flames = [];
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      s.userData = { ph: Math.random() * 10, ox: (Math.random() - 0.5) * 7, oy: 1.5 + Math.random() * 7, oz: (Math.random() - 0.5) * 3 };
      this.root.add(s);
      this.flames.push(s);
    }
    this.smoke = [];
    for (let i = 0; i < 26; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false }));
      s.userData = { t: i / 26 };
      this.root.add(s);
      this.smoke.push(s);
    }
  }

  /** fires only break out while you're in the fireboat */
  enable(on) {
    this.on = on;
    if (on) this.timer = Math.min(this.timer, FIRST);
    else if (this.fire) this._end(null);
  }

  reset() {
    if (this.fire) this._end(null);
    this.timer = FIRST;
    this.recent = [];
  }

  /** stand down from the current call (T / ✕ on its panel); the next comes a while later */
  cancel(reason) {
    if (!this.fire) return false;
    this._end(null);
    this.timer = 60 + Math.random() * 40;
    if (reason) this.ui.toast(reason);
    return true;
  }

  /** the cannons are on it (dt s of water) */
  douse(dt) {
    const f = this.fire;
    if (!f || f.out) return;
    f.hp -= dt * 0.2;
    f.hosed = 0.4;
    if (f.hp <= 0) {
      f.out = true;
      const pay = Math.round(25 + 45 * Math.max(0, f.left / LIMIT));
      this.jobs.earn(pay);
      this.audio.fanfare(true);
      this.ui.toast(`The fire at ${f.name} is out! +€${pay}`, 3200);
      f.fade = 3;
    }
  }

  update(dt, player) {
    this.markers.length = 0;
    const f = this.fire;
    if (!f) {
      if (!this.on || this.busy()) return; // (no call while you've something else in hand)
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = GAP[0] + Math.random() * (GAP[1] - GAP[0]);
        this._start(player);
      }
      return;
    }
    const t = (this.t = (this.t || 0) + dt);
    if (!f.out) {
      f.left -= dt;
      f.hp = Math.min(2.2, f.hp + dt * 0.006); // left alone, it spreads
      f.hosed = Math.max(0, (f.hosed || 0) - dt);
      this.markers.push({ x: f.x, z: f.z, kind: 'fire' });
      // out of time: the call's over (but not while your water's on it: then you may finish)
      if (f.left <= 0 && !f.hosed) {
        this.audio.fail();
        this.ui.toast(`Out of time: the mainland fire brigade got to ${f.name} first. Another call will come`, 3600);
        f.out = true;
        f.fade = 3;
      }
    } else {
      f.fade -= dt;
      if (f.fade <= 0) return this._end(null);
    }
    // flames sized by how much fire is left, smoke rising and drifting
    const k = f.out ? 0 : Math.min(1.3, 0.35 + f.hp * 0.55);
    for (const s of this.flames) {
      const u = s.userData, fl = 0.75 + 0.25 * Math.sin(t * 9 + u.ph) * Math.sin(t * 5.3 + u.ph * 2);
      s.position.set(f.x + f.nx * 0.5 + f.tx * u.ox, u.oy * Math.min(1, 0.4 + k * 0.6), f.z + f.nz * 0.5 + f.tz * u.ox);
      s.scale.setScalar(Math.max(0.01, (2.2 + u.oy * 0.15) * fl * k));
      s.material.opacity = Math.min(1, k * 1.2);
    }
    const steam = f.hosed > 0;
    for (const s of this.smoke) {
      const u = s.userData;
      u.t += dt * 0.09;
      if (u.t > 1) u.t -= 1;
      const h = 6 + u.t * 55;
      s.position.set(f.x + f.nx * 1.5 + u.t * 14, h, f.z + f.nz * 1.5 + u.t * 6);
      s.scale.setScalar(4 + u.t * 16);
      const a = (1 - u.t) * (f.out ? Math.max(0, f.fade / 3) * 0.6 : Math.min(0.75, 0.3 + f.hp * 0.3));
      s.material.opacity = a;
      s.material.color.setScalar(steam ? 1.8 : 1); // white steam over the black while it's hosed
    }
    if (f.out || this.busy()) {
      if (this.panel && f.out && !this.busy()) this.ui.jobHide();
      if (f.out) this.panel = false;
      return;
    }
    if (!this.panel) { this.ui.jobShow(); this.panel = true; }
    const dx = f.x - player.x, dz = f.z - player.z;
    this.ui.jobUpdate({
      title: `Fire at ${f.name}`, at: [f.x, f.z], time: f.left, dist: Math.hypot(dx, dz), bearing: Math.atan2(dx, dz) - player.heading,
      sub: f.hosed > 0 ? `Keep it on! ${Math.max(0, Math.round((1 - f.hp / f.hp0) * 100))}% out` : 'E: cannons on, then get within 45 m',
    });
  }

  _start(player) {
    const [gx, gz] = toGrid(player.x, player.z);
    const pci = Math.floor(gx / S), pcj = Math.floor(gz / S);
    const opts = [];
    for (let a = -6; a <= 6; a++)
      for (let b = -6; b <= 6; b++) {
        if (Math.max(Math.abs(a), Math.abs(b)) < 2) continue;
        for (const st of taxiStands(pci + a, pcj + b)) {
          const d = Math.hypot(st.water[0] - player.x, st.water[1] - player.z);
          if (d > 140 && d < 420) opts.push(st);
        }
      }
    if (!opts.length) { this.timer = 10; return; } // out on the lagoon: no buildings about
    const key = (st) => st.gQuay.join(',');
    // Exhaust other nearby houses before returning to one that just burned.
    let pool = opts.filter((st) => !this.recent.includes(key(st)));
    while (!pool.length && this.recent.length) {
      this.recent.shift();
      pool = opts.filter((st) => !this.recent.includes(key(st)));
    }
    const st = pool[Math.floor(Math.random() * pool.length)];
    this.recent.push(key(st));
    if (this.recent.length > 32) this.recent.shift();
    // the building face behind the quay: the walkway is twice as deep as the stand's spot on it
    const [nx, nz] = st.nrm; // grid, out toward the canal
    const depth = Math.abs((st.gSign[0] - st.gQuay[0]) * nx + (st.gSign[1] - st.gQuay[1]) * nz) / 0.35;
    const g = [st.gQuay[0] - nx * (depth * 0.5 + 0.5), st.gQuay[1] - nz * (depth * 0.5 + 0.5)];
    const [x, z] = toWorld(g[0], g[1]);
    const [wx, wz] = toWorld(g[0] + nx, g[1] + nz);
    const nl = Math.hypot(wx - x, wz - z) || 1;
    this.fire = {
      name: st.name, x, z, y: 4, nx: (wx - x) / nl, nz: (wz - z) / nl, tx: -(wz - z) / nl, tz: (wx - x) / nl,
      hp: HP, hp0: HP, left: LIMIT, out: false, fade: 0,
    };
    this.root.visible = true;
    this.audio.radioBlip(true);
    this.ui.toast(`Fire reported at ${st.name}! Follow the smoke`, 3600);
  }

  _end() {
    this.fire = null;
    this.root.visible = false;
    if (this.panel && !this.busy()) this.ui.jobHide();
    this.panel = false;
  }
}
