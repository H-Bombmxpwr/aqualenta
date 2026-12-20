// Things that light up after dark:
//  - navigation lights on the boat you drive: red to port (left), green to
//    starboard (right), and a white all-round light on a pole at the stern
//  - a white stern light on the traffic
//  - pools of warm light from the street lamps nearest the boat (a small
//    fixed set of point lights moved to the closest lanterns)
// Plus the glow texture they share.
import * as THREE from 'three';

let glowTex = null;
/** soft round glow for additive sprites (null when there is no DOM, e.g. headless) */
export function glowTexture() {
  if (glowTex || typeof document === 'undefined') return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

const NAV = { red: 0xff2a1a, green: 0x22ff66, white: 0xfff4dc };
const bulbMats = {}, haloMats = {};
function bulb(color) {
  return (bulbMats[color] ||= new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.5), toneMapped: false }));
}
function halo(color) {
  const t = glowTexture();
  if (!t) return null;
  return (haloMats[color] ||= new THREE.SpriteMaterial({ map: t, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
}
const bulbGeo = new THREE.SphereGeometry(1, 8, 6);

function light(color, size) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(bulbGeo, bulb(color));
  m.scale.setScalar(size);
  g.add(m);
  const hm = halo(color);
  if (hm) {
    const sp = new THREE.Sprite(hm);
    sp.scale.setScalar(size * 7);
    g.add(sp);
  }
  return g;
}

/**
 * Nav lights for a player boat, as a group in the boat's model space (it goes
 * under the scaled tilt group, so world metres are divided by `scale`).
 * length, halfBeam: world metres; deckY: model-space gunwale height.
 */
export function makeNavLights({ length, halfBeam, scale = 1, deckY = 0.6 }) {
  const k = 1 / scale;
  const grp = new THREE.Group();
  const size = Math.max(0.045, Math.min(0.4, length * 0.009)) * k;
  const y = deckY + 0.12 * k;
  const bowZ = length * 0.3 * k, side = halfBeam * 0.92 * k;
  const port = light(NAV.red, size); port.position.set(side, y, bowZ); // local +x is port (left)
  const stbd = light(NAV.green, size); stbd.position.set(-side, y, bowZ);
  // the stern light on its pole
  const poleH = Math.max(1.1, Math.min(6, length * 0.16)) * k;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025 * k * Math.max(1, length / 10), 0.03 * k * Math.max(1, length / 10), poleH, 5), new THREE.MeshLambertMaterial({ color: 0xd8d8d8 }));
  pole.position.set(0, deckY + poleH / 2, -length * 0.42 * k);
  const stern = light(NAV.white, size * 1.1);
  stern.position.set(0, deckY + poleH + size, -length * 0.42 * k);
  grp.add(port, stbd, pole, stern);
  grp.userData.halos = [];
  grp.traverse((o) => { if (o.isSprite) grp.userData.halos.push(o); });
  return grp;
}

/** a single white stern light for a traffic boat (model space, unscaled) */
export function makeSternLight(length) {
  const g = light(NAV.white, Math.max(0.06, Math.min(0.5, length * 0.012)));
  g.position.set(0, Math.max(1.4, Math.min(6, length * 0.2)), -length * 0.42);
  return g;
}

/** fade every halo in or out with the dark (night 0..1) */
export function setNavNight(night) {
  const o = Math.max(0, Math.min(1, (night - 0.15) / 0.5));
  for (const m of Object.values(haloMats)) m.opacity = o * 0.9;
  return o > 0.02;
}

/** warm pools of light under the street lamps nearest the focus */
export class LampPool {
  constructor(scene, n) {
    this.lights = [];
    for (let i = 0; i < n; i++) {
      const l = new THREE.PointLight(0xffb86a, 0, 26, 2);
      l.castShadow = false;
      scene.add(l);
      this.lights.push(l);
    }
    this.t = 0;
  }

  /** lamps: [{x, y, z}] near the focus; night 0..1 */
  update(dt, focus, lamps, night) {
    if (!this.lights.length) return;
    this.t -= dt;
    if (this.t <= 0 && lamps) {
      this.t = 0.4;
      const near = lamps
        .map((l) => ({ l, d: (l.x - focus.x) ** 2 + (l.z - focus.z) ** 2 }))
        .sort((a, b) => a.d - b.d)
        .slice(0, this.lights.length);
      this.lights.forEach((pl, i) => {
        const n = near[i];
        if (n) { pl.position.set(n.l.x, n.l.y - 0.3, n.l.z); pl.userData.on = true; } else pl.userData.on = false;
      });
    }
    const I = 32 * Math.max(0, Math.min(1, (night - 0.2) / 0.5));
    for (const pl of this.lights) pl.intensity = pl.userData.on ? I : 0;
  }
}
