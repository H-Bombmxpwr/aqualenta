// Channel markers lit for the night (and for fog, when you need them most):
// the bricole out on the lagoon blink amber, and the posts at canal mouths show
// red and green, each with its own rhythm. A pool of glowing sprites is moved
// to the markers nearest the boat. They glow through the fog.
import * as THREE from 'three';
import { glowTexture } from './nightLights.js';

const N = 36;
const COL = { red: 0xff3a24, green: 0x2cff6a, amber: 0xffb43a };
// rhythm: [period s, on-fraction]
const RHYTHM = { red: [3, 0.35], green: [3, 0.35], amber: [4, 0.18] };

export class NavLights {
  constructor(scene) {
    this.sprites = [];
    this.mats = {};
    for (const [k, c] of Object.entries(COL)) {
      this.mats[k] = new THREE.SpriteMaterial({ map: glowTexture(), color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    }
    for (let i = 0; i < N; i++) {
      const s = new THREE.Sprite(this.mats.amber);
      s.visible = false;
      s.userData.mark = null;
      scene.add(s);
      this.sprites.push(s);
    }
    this.t = 0;
    this.look = 0;
  }

  /** on: 0..1 how much they show (night or fog) */
  update(dt, world, focus, on, tideH) {
    this.t += dt;
    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.5;
      const all = [];
      if (on > 0.02)
        for (const c of world.cells.values()) for (const m of c.data.navLightsW || []) {
          const d = Math.hypot(m.x - focus.x, m.z - focus.z);
          if (d < 700) all.push([d, m]);
        }
      all.sort((a, b) => a[0] - b[0]);
      this.sprites.forEach((s, i) => {
        const m = all[i] && all[i][1];
        s.userData.mark = m || null;
        s.visible = !!m;
        if (m) { s.material = this.mats[m.kind]; s.position.set(m.x, m.y, m.z); }
      });
    }
    for (const s of this.sprites) {
      const m = s.userData.mark;
      if (!m) continue;
      const [per, frac] = RHYTHM[m.kind];
      const ph = ((this.t / per + m.ph) % 1 + 1) % 1;
      const lit = ph < frac ? 1 : 0.08;
      const d = Math.hypot(m.x - focus.x, m.z - focus.z);
      s.position.y = m.y + tideH * 0; // posts stand on the bottom: the lamp stays put
      s.scale.setScalar((1.6 + d * 0.012) * (0.4 + 0.6 * lit));
      s.material.opacity = on;
      s.visible = lit > 0.5 || d < 60;
    }
  }
}
