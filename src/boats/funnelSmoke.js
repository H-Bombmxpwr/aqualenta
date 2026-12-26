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

/** the cartoon steamboat's: a fat white cloud with an inked edge, which shows against a pale sky as well */
function steamTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const lobes = [[64, 64, 32], [38, 58, 21], [90, 56, 22], [52, 36, 21], [80, 34, 19], [48, 88, 20], [80, 88, 22]];
  for (const [style, more] of [['#3c3c3c', 4], ['#ffffff', 0]]) {
    g.fillStyle = style;
    for (const [x, y, r] of lobes) { g.beginPath(); g.arc(x, y, r + more, 0, Math.PI * 2); g.fill(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const MAX = 160, LIFE = 7, STEAM_LIFE = 3.2;
const _v = new THREE.Vector3();

export class FunnelSmoke {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    const map = this.map = puffTexture();
    this.steamMap = null; // (drawn when first wanted)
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

  /** n puffs at once from one place on the ship: smoke, or cartoon steam (white clouds, popping out and slowing) */
  puff(obj, f, n, vx, vz, scale, steam = false) {
    const wide = 2 * Math.min(1, scale);
    while (n-- > 0) {
      const s = this.puffs[this.next];
      this.next = (this.next + 1) % MAX;
      _v.set(f[0] + (Math.random() - 0.5) * wide, f[1], f[2] + (Math.random() - 0.5) * wide).applyMatrix4(obj.matrixWorld);
      s.position.copy(_v);
      if (steam) s.material.color.setScalar(2.4); else s.material.color.set(0x4a4745); // (plain white comes out duller than the sky behind it)
      s.material.map = steam ? (this.steamMap ||= steamTexture()) : this.map;
      s.material.rotation = steam ? Math.random() * 6.3 : 0;
      const u = s.userData;
      u.steam = steam;
      u.age = 0;
      u.size = (3 + Math.random() * 2) * scale;
      // it leaves the funnel at the ship's speed and loses it to the air
      u.vx = vx * 0.6 + (Math.random() - 0.5) * 1.5;
      u.vz = vz * 0.6 + (Math.random() - 0.5) * 1.5;
      u.vy = 3 + Math.random() * 2;
      if (steam) { u.vx = vx * 0.6; u.vz = vz * 0.6; u.vy *= 0.6; }
      s.visible = true;
    }
  }

  update(dt) {
    for (const s of this.puffs) {
      const u = s.userData;
      if (u.age >= LIFE) continue;
      u.age += dt;
      const life = u.steam ? STEAM_LIFE : LIFE;
      if (u.age >= life) { u.age = LIFE; s.visible = false; continue; }
      const f = u.age / life;
      const drag = Math.max(0, 1 - dt * 0.9);
      u.vx *= drag; u.vz *= drag; u.vy *= Math.max(0, 1 - dt * 0.25);
      s.position.x += (u.vx + 1.2) * dt; // and the breeze takes it
      s.position.y += u.vy * dt;
      s.position.z += u.vz * dt;
      if (u.steam) { s.scale.setScalar(u.size * Math.min(1, 0.3 + f * 6) * (1 + f)); s.material.opacity = Math.min(1, (1 - f) * 3); continue; }
      s.scale.setScalar(u.size * (1 + f * 4));
      s.material.opacity = 0.55 * (f < 0.08 ? f / 0.08 : 1 - (f - 0.08) / 0.92);
    }
  }
}
