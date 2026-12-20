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
  }

  /** set the clock: hour 0..24 */
  setHour(h) {
    const L = lightAt(h, this.look);
    this.night = L.night;
    this.exposure = L.exp;
    // below the horizon the light comes from the moon, high on the other side
    const moon = L.elev < 0;
    const elev = moon ? 25 + Math.min(15, -L.elev) : Math.max(1.5, L.elev);
    const az = moon ? L.az + 180 : L.az;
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
    const u = this.sky.material.uniforms;
    if (u.time) u.time.value += dt;
    // keep the shadow camera centred on the boat, snapped to texels to avoid shimmer
    const size = 190 / this.sun.shadow.mapSize.x;
    const fx = Math.round(focus.x / size) * size, fz = Math.round(focus.z / size) * size;
    this.sun.target.position.set(fx, 0, fz);
    this.sun.position.set(fx + this.sunDir.x * 300, this.sunDir.y * 300, fz + this.sunDir.z * 300);
  }
}
