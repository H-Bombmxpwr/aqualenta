// Smoke from a big ship's funnels: puffs that rise, spread, drift aft on the
// wind of the ship's way and fade. A ship's model lists its funnel tops
// (info.funnels, model space); emit() puts out puffs from each, as many as the
// rate asks (the cruise ship and the liner when you open the throttle; the
// liner in its movie scene). A fixed pool of sprites, reused.
import * as THREE from 'three';

function puffTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const MAX = 160, LIFE = 7;
const _v = new THREE.Vector3();

export class FunnelSmoke {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    const map = puffTexture();
    this.puffs = [];
    for (let i = 0; i < MAX; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: 0x4a4745, transparent: true, depthWrite: false, opacity: 0 }));
      s.visible = false;
      s.userData = { age: LIFE, vx: 0, vy: 0, vz: 0, size: 1 };
      this.group.add(s);
      this.puffs.push(s);
    }
    this.next = 0;
    this.acc = 0;
  }

  /**
   * puffs from each funnel top of a ship: obj is the object the funnels are
   * modelled in (its matrixWorld places them), rate puffs a second from each,
   * (vx, vz) the ship's velocity (the smoke is left behind as it goes)
   */
  emit(obj, funnels, rate, dt, vx = 0, vz = 0, scale = 1) {
    if (!funnels || !funnels.length || rate <= 0) return;
    this.acc += rate * dt;
    while (this.acc >= 1) {
      this.acc -= 1;
      for (const f of funnels) this.puff(obj, f, 1, vx, vz, scale);
    }
  }

  /** n puffs at once from one place on the ship: smoke, or steam (white, and thicker) */
  puff(obj, f, n, vx, vz, scale, steam = false) {
    const wide = 2 * Math.min(1, scale);
    while (n-- > 0) {
      const s = this.puffs[this.next];
      this.next = (this.next + 1) % MAX;
      _v.set(f[0] + (Math.random() - 0.5) * wide, f[1], f[2] + (Math.random() - 0.5) * wide).applyMatrix4(obj.matrixWorld);
      s.position.copy(_v);
      s.material.color.set(steam ? 0xffffff : 0x4a4745);
      const u = s.userData;
      u.thick = steam ? 1 : 0.55;
      u.age = 0;
      u.size = (3 + Math.random() * 2) * scale;
      // it leaves the funnel at the ship's speed and loses it to the air
      u.vx = vx * 0.6 + (Math.random() - 0.5) * 1.5;
      u.vz = vz * 0.6 + (Math.random() - 0.5) * 1.5;
      u.vy = 3 + Math.random() * 2;
      s.visible = true;
    }
  }

  update(dt) {
    for (const s of this.puffs) {
      const u = s.userData;
      if (u.age >= LIFE) continue;
      u.age += dt;
      if (u.age >= LIFE) { s.visible = false; continue; }
      const f = u.age / LIFE;
      const drag = Math.max(0, 1 - dt * 0.9);
      u.vx *= drag; u.vz *= drag; u.vy *= Math.max(0, 1 - dt * 0.25);
      s.position.x += (u.vx + 1.2) * dt; // and the breeze takes it
      s.position.y += u.vy * dt;
      s.position.z += u.vz * dt;
      s.scale.setScalar(u.size * (1 + f * 4));
      s.material.opacity = u.thick * (f < 0.08 ? f / 0.08 : 1 - (f - 0.08) / 0.92);
    }
  }
}
