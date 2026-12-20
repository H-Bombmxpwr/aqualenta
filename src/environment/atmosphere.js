// The sky and light: physically based sky (three.js Sky addon), a sun (or by
// night the moon) with a shadow camera that follows the boat, hemisphere fill
// and fog, all following the clock (see timeOfDay.js): midday, golden hour,
// dusk and night.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { lightAt } from './timeOfDay.js';

export const SUN_ELEVATION = 9; // degrees above horizon
export const SUN_AZIMUTH = 235; // degrees
export const FOG_COLOR = new THREE.Color('#d9b48e');

export class Atmosphere {
  constructor(scene) {
    this.scene = scene;
    const phi = THREE.MathUtils.degToRad(90 - SUN_ELEVATION);
    const theta = THREE.MathUtils.degToRad(SUN_AZIMUTH);
    this.sunDir = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);

    // sky
    this.sky = new Sky();
    this.sky.scale.setScalar(4000);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 6.5;
    u.rayleigh.value = 1.6;
    u.mieCoefficient.value = 0.006;
    u.mieDirectionalG.value = 0.86;
    u.sunPosition.value.copy(this.sunDir);
    if (u.cloudCoverage) {
      u.cloudCoverage.value = 0.32;
      u.cloudDensity.value = 0.45;
      u.cloudElevation.value = 0.6;
    }
    this.sky.frustumCulled = false;
    scene.add(this.sky);

    // fog matches the hazy horizon
    scene.fog = new THREE.Fog(FOG_COLOR, 60, 430);
    scene.background = FOG_COLOR.clone();

    this.look = {};
    // lights
    this.hemi = new THREE.HemisphereLight('#c4d4e6', '#b08a62', 1.45);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight('#ffcf9a', 2.6);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -95; sc.right = 95; sc.top = 95; sc.bottom = -95;
    sc.near = 1; sc.far = 600;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.6;
    this.sun.shadow.mapSize.set(2048, 2048);
    scene.add(this.sun);
    scene.add(this.sun.target);

    this._initBodies();
  }

  // The sun and moon as discs in the sky, plus stars at night. Drawn far out
  // (inside the camera's far plane), unfogged, behind everything.
  _initBodies() {
    this.realSun = new THREE.Vector3();
    this.moonDir = new THREE.Vector3();
    if (typeof document === 'undefined') return;
    const canvasTex = (draw) => {
      const c = document.createElement('canvas');
      c.width = c.height = 256;
      draw(c.getContext('2d'));
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    // the sun: a solid disc (so it shows against a bright sky) with a thin rim glow
    const sunTex = canvasTex((x) => {
      const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.3, 'rgba(255,255,255,1)');
      g.addColorStop(0.36, 'rgba(255,255,255,0.35)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    });
    const moonTex = canvasTex((x) => {
      // soft glow, then the disc with a few darker seas
      const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
      g.addColorStop(0.3, 'rgba(200,215,255,0.25)');
      g.addColorStop(1, 'rgba(200,215,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 256, 256);
      x.beginPath(); x.arc(128, 128, 38, 0, Math.PI * 2); x.fillStyle = '#eef0ea'; x.fill();
      x.save(); x.clip();
      x.fillStyle = 'rgba(150,158,165,0.45)';
      for (const [cx, cy, r] of [[116, 114, 13], [142, 122, 9], [131, 146, 11], [108, 138, 6], [147, 104, 5]]) { x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); }
      x.restore();
    });
    const mat = (map) => new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending });
    this.sunSprite = new THREE.Sprite(mat(sunTex));
    this.sunSprite.material.blending = THREE.NormalBlending;
    this.sunSprite.scale.setScalar(220);
    this.moonSprite = new THREE.Sprite(mat(moonTex));
    this.moonSprite.material.blending = THREE.NormalBlending;
    this.moonSprite.scale.setScalar(330);
    for (const sp of [this.sunSprite, this.moonSprite]) { sp.renderOrder = -1; sp.frustumCulled = false; this.scene.add(sp); }
    // stars: a fixed dome of points that fades in after dusk
    const n = 1400, pos = new Float32Array(n * 3), rnd = (k) => { const v = Math.sin(k * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
    for (let i = 0; i < n; i++) {
      const u = rnd(i), v = rnd(i + 5000);
      const th = u * Math.PI * 2, y = 0.06 + v * 0.94, r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(th) * r * 2400, y * 2400, Math.sin(th) * r * 2400], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xdfe6ff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    this.stars.renderOrder = -2;
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);
  }

  /** set the clock: hour 0..24 */
  setHour(h) {
    const L = lightAt(h, this.look);
    this.night = L.night;
    this.exposure = L.exp;
    // below the horizon the light comes from the moon (kept a little high so
    // the city still has some shape at night)
    const moon = L.elev < 0;
    this.realSun.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - L.elev), THREE.MathUtils.degToRad(L.az));
    // the moon: high on the far side of the sky at night (where its light comes from)
    this.moonDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - L.moonElev), THREE.MathUtils.degToRad(L.moonAz));
    if (this.sunSprite) {
      // sun: warm and big at the horizon, white high up; gone once it sets
      this.sunSprite.material.color.set('#ff8a3c').lerp(this._sunHi ||= new THREE.Color('#fff4d6'), Math.min(1, Math.max(0, L.elev / 22)) ** 0.7);
      this.sunSprite.material.opacity = Math.max(0, Math.min(1, (L.elev + 2) / 3));
      this.sunSprite.visible = L.elev > -2;
      this.sunSprite.scale.setScalar(220 * (1 + 0.3 * Math.max(0, 1 - L.elev / 12))); // looks bigger low down
      const mo = Math.max(0, Math.min(1, (-L.elev - 1) / 6)) * Math.max(0, Math.min(1, (L.moonElev + 2) / 4));
      this.moonSprite.material.opacity = mo;
      this.moonSprite.visible = mo > 0.01;
      this.stars.material.opacity = Math.max(0, Math.min(1, (-L.elev - 4) / 10)) * 0.9;
      this.stars.visible = this.stars.material.opacity > 0.01;
    }
    const elev = moon ? Math.max(22, L.moonElev) : Math.max(1.5, L.elev);
    const az = moon ? L.moonAz : L.az;
    this.sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elev), THREE.MathUtils.degToRad(az));
    const u = this.sky.material.uniforms;
    // the sky shader itself wants the real sun (dark sky when it has set)
    u.sunPosition.value.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - L.elev), THREE.MathUtils.degToRad(L.az));
    u.turbidity.value = L.turb;
    u.rayleigh.value = L.ray;
    this.sky.visible = L.elev > -10; // deep night: just the fog colour (a dark blue)
    this.sun.color.copy(L.sun);
    this.sun.intensity = L.sunI;
    this.hemi.color.copy(L.sky);
    this.hemi.groundColor.copy(L.gnd);
    this.hemi.intensity = L.hemiI;
    this.scene.fog.color.copy(L.fog);
    this.scene.background.copy(L.fog);
  }

  setQuality(p) {
    this.sun.castShadow = p.shadows;
    if (p.shadows && this.sun.shadow.mapSize.x !== p.shadowSize) {
      this.sun.shadow.mapSize.set(p.shadowSize, p.shadowSize);
      if (this.sun.shadow.map) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null;
      }
    }
    this.baseFog = p.fogFar;
    this.fogFar = this.fogFar || p.fogFar;
    this.scene.fog.far = this.fogFar;
    this.scene.fog.near = this.fogFar * 0.18;
  }

  /** ease the fog toward `far` (m): pushed back around the giant islands */
  setFogTarget(far, dt) {
    this.fogFar += (far - this.fogFar) * Math.min(1, dt * 0.6);
    this.scene.fog.far = this.fogFar;
    this.scene.fog.near = Math.min(this.fogFar * 0.18, this.baseFog * 0.18 + (this.fogFar - this.baseFog) * 0.25);
  }

  update(dt, camera, focus) {
    this.sky.position.copy(camera.position);
    if (this.sunSprite) {
      this.sunSprite.position.copy(camera.position).addScaledVector(this.realSun, 2200);
      this.moonSprite.position.copy(camera.position).addScaledVector(this.moonDir, 2200);
      this.stars.position.copy(camera.position);
    }
    const u = this.sky.material.uniforms;
    if (u.time) u.time.value += dt;
    // keep the shadow camera centred on the boat, snapped to texels to avoid shimmer
    const size = 190 / this.sun.shadow.mapSize.x;
    const fx = Math.round(focus.x / size) * size, fz = Math.round(focus.z / size) * size;
    this.sun.target.position.set(fx, 0, fz);
    this.sun.position.set(fx + this.sunDir.x * 300, this.sunDir.y * 300, fz + this.sunDir.z * 300);
  }
}
