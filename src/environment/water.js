// Canal water. A three.js Reflector renders the mirrored scene; we swap its
// material for a MeshPhongMaterial patched via onBeforeCompile so the water
// also gets shadows, fog and sun glitter. Ripples come from the classic
// three.js waternormals.jpg normal map sampled at two scales.
import { TIDE } from './tide.js';
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { qualityLevel } from '../core/settings.js';

const SIZE = 3600; // big enough for the long views around the giant islands

const NOOP = () => {};
export class Water {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.normals = new THREE.TextureLoader().load('/waternormals.jpg');
    this.normals.wrapS = this.normals.wrapT = THREE.RepeatWrapping;
    this.uniforms = {
      tRefl: { value: null },
      textureMatrix: { value: new THREE.Matrix4() },
      tNormals: { value: this.normals },
      uTime: { value: 0 },
      uChop: { value: 0.55 }, // normal-map strength: calm canals .. choppy open water
      uSkyCol: { value: new THREE.Color('#7fa6c2') },
      uReflect: { value: 0.5 }, // how mirror-like (Settings: Water reflections)
      uReflFade: { value: 1 }, // 1 near the water, 0 high above it (where the mirror isn't drawn at all)
      uNight: { value: 0 },
      uStorm: { value: 0 }, // 0 calm .. 1 storm-tossed: rougher, faster, big swells, whitecaps, darker
      // deep trenches nearby (regions/deepTrench.js): x, z, the deep disc's radius, the rim's outer radius (0: none)
      uDeep: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0)) },
      // the wakes' waves near you, on Ultra (wakeSwell.js)
      tWake: { value: null },
      uWake: { value: new THREE.Vector4(0, 0, 1, 0) },
    };
    this.mesh = null;
    this.reflections = null;
  }

  _material(reflect) {
    const mat = new THREE.MeshPhongMaterial({
      color: new THREE.Color('#2d5650'),
      specular: new THREE.Color('#ffd9a8'),
      shininess: 140,
    });
    mat.defines = reflect ? { USE_REFL: '' } : {};
    const U = this.uniforms;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          uniform mat4 textureMatrix;
          varying vec4 vReflUv;
          varying vec3 vWPos;`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vReflUv = textureMatrix * vec4(position, 1.0);
          vWPos = (modelMatrix * vec4(position, 1.0)).xyz;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D tRefl;
          uniform sampler2D tNormals;
          uniform float uTime;
          uniform float uChop;
          uniform vec3 uSkyCol;
          uniform float uReflect;
          uniform float uReflFade;
          uniform float uNight;
          uniform float uStorm;
          uniform vec4 uDeep[4];
          uniform sampler2D tWake;
          uniform vec4 uWake;
          varying vec4 vReflUv;
          varying vec3 vWPos;
          float wCrest;
          vec3 waterNormal(vec2 p) {
            vec2 uv0 = p / 23.0 + vec2(uTime / 31.0, uTime / 47.0);
            vec2 uv1 = p / 9.0 - vec2(uTime / 23.0, -uTime / 37.0);
            vec2 uv2 = p / 61.0 + vec2(-uTime / 101.0, uTime / 89.0);
            vec3 a = texture2D(tNormals, uv0).rgb, b = texture2D(tNormals, uv1).rgb;
            vec3 n = a + b + texture2D(tNormals, uv2).rgb * 0.7;
            n = n / 2.7 * 2.0 - 1.0;
            // a storm: long rows of swell rolling slowly through (one more, broad sample, ~2-3 m/s), and much rougher on top
            vec3 sw = texture2D(tNormals, p / 150.0 + vec2(uTime / 62.0, uTime / 88.0)).rgb * 2.0 - 1.0;
            n += sw * 1.6 * uStorm;
            float k = uChop * (1.0 + 1.3 * uStorm);
            // crests: where the two quick samples peak together (bright in both), the steepest bits break white
            wCrest = smoothstep(0.42, 0.62, length(a.rg + b.rg - 1.0 + sw.xy * 0.25)) * uStorm;
            return normalize(vec3(n.x * k, 1.0, n.y * k));
          }`)
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
          vec3 wN = waterNormal(vWPos.xz);
          if (uWake.w > 0.0) {
            vec2 wk = (vWPos.xz - uWake.xy) / uWake.z; // (-0.5 .. 0.5 across the picture, fading out at its edge)
            float inside = 1.0 - smoothstep(0.42, 0.49, max(abs(wk.x), abs(wk.y)));
            if (inside > 0.0) { vec2 ws = texture2D(tWake, vec2(wk.x, -wk.y) + 0.5).rg * inside; wN = normalize(wN + vec3(ws.x, 0.0, ws.y)); }
          }
          normal = normalize((viewMatrix * vec4(wN, 0.0)).xyz);`)
        .replace('#include <opaque_fragment>', `
          vec3 Vw = normalize(cameraPosition - vWPos);
          float fres = clamp(0.32 + 0.68 * pow(1.0 - max(dot(wN, Vw), 0.0), 3.0), 0.0, 1.0);
          #ifdef USE_REFL
            vec2 ruv = vReflUv.xy / vReflUv.w + wN.xz * 0.045;
            vec3 refl = texture2D(tRefl, ruv).rgb;
          #else
            vec3 refl = uSkyCol * (0.75 + 0.25 * wN.x);
          #endif
          // a deep trench: ink-blue over the deep, a paler turquoise band where the rim shelves up
          float dk = 0.0, rimk = 0.0;
          for (int i = 0; i < 4; i++) {
            vec4 t = uDeep[i];
            if (t.w <= 0.0) continue;
            float q = length(vWPos.xz - t.xy);
            dk = max(dk, 1.0 - smoothstep(t.z - 25.0, t.z, q));
            rimk = max(rimk, smoothstep(t.z - 10.0, t.z + 8.0, q) * (1.0 - smoothstep(t.w - 25.0, t.w, q)));
          }
          float lit = 1.0 - 0.7 * uNight;
          outgoingLight = mix(outgoingLight, vec3(0.16, 0.42, 0.5) * lit, rimk * 0.45);
          outgoingLight = mix(outgoingLight, vec3(0.02, 0.07, 0.24) * lit, dk * 0.8);
          // by night the lamps and lighthouses shine in the water, so keep more of the mirror
          float rk = mix(uReflect, max(uReflect, 0.75), uNight) * (1.0 - 0.45 * uStorm) * uReflFade; // (a broken sea mirrors less)
          outgoingLight = mix(outgoingLight, refl * 0.92, fres * 0.95 * rk) + reflectedLight.directSpecular * 0.4;
          // (and the sky it mirrors comes back darker and bluer off the deep: it must read as ink from a boat too)
          outgoingLight = mix(outgoingLight, outgoingLight * vec3(0.32, 0.46, 0.9) + vec3(0.0, 0.02, 0.1) * lit, dk * 0.8);
          // a storm darkens the water to slate, and its crests break in foam (dimmer at night)
          outgoingLight = mix(outgoingLight, outgoingLight * vec3(0.62, 0.7, 0.72), uStorm * 0.7);
          outgoingLight = mix(outgoingLight, vec3(0.78, 0.82, 0.84) * (1.0 - 0.75 * uNight), wCrest * 0.6);
          #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => (reflect ? 'water-r' : 'water-n');
    return mat;
  }

  /** the same water for a sheet of its own at another level (a full lock): no mirror, the sky's colour instead */
  sheetMaterial() { return this._material(false); }

  /** the deep trenches near the camera: [{ x, z, R, rim }] in world space (at most four) */
  setDeep(list) {
    this.uniforms.uDeep.value.forEach((v, i) => { const d = list[i]; v.set(d ? d.x : 0, d ? d.z : 0, d ? d.R : 0, d ? d.rim : 0); });
  }

  setQuality(p, width, height) {
    const reflect = p.reflections;
    if (this.mesh && this.reflections === reflect) {
      this.resize(width, height, p);
      return;
    }
    if (this.mesh) {
      this.scene.remove(this.mesh);
      this.mesh.geometry.dispose();
      if (this.mesh.dispose) this.mesh.dispose();
    }
    const geo = new THREE.PlaneGeometry(SIZE, SIZE);
    if (reflect) {
      const w = Math.max(256, Math.floor(width * p.reflScale));
      const h = Math.max(256, Math.floor(height * p.reflScale));
      const r = new Reflector(geo, { textureWidth: w, textureHeight: h, clipBias: 0.02, multisample: 0 });
      // reuse Reflector's render target and texture matrix in our own material
      this.uniforms.tRefl.value = r.getRenderTarget().texture;
      this.uniforms.textureMatrix.value = r.material.uniforms.textureMatrix.value;
      r.material.dispose();
      r.material = this._material(true);
      this.mesh = r;
      this._mirror = null;
      this._full = [w, h]; // (the mirror's size near the water; high up on High/Ultra it's drawn smaller)
      this._small = false;
    } else {
      this.mesh = new THREE.Mesh(geo, this._material(false));
    }
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    // drawn after opaque geometry so the player boat's water mask can hide it inside the hull
    this.mesh.renderOrder = 2;
    this.reflections = reflect;
    this.scene.add(this.mesh);
  }

  resize(width, height, p) {
    if (this.mesh && this.mesh.getRenderTarget && p.reflections) {
      this._full = [Math.max(256, Math.floor(width * p.reflScale)), Math.max(256, Math.floor(height * p.reflScale))];
      this._small = null; // (update() sets the size for the height)
    }
  }

  /** reflectivity 0 (matt) .. 1 (a mirror) */
  setReflect(k) {
    this.uniforms.uReflect.value = k;
  }
  setNight(n) {
    this.uniforms.uNight.value = n;
  }

  /** sea 0..1 (sheltered canal .. open lagoon) */
  update(dt, focus, sea = 0.2, storm = 0) {
    this.uniforms.uTime.value += dt * (1 + 0.25 * storm); // (a storm's sea runs a little faster: rougher, not racing)
    this.uniforms.uStorm.value += (storm - this.uniforms.uStorm.value) * Math.min(1, dt * 0.5);
    this.uniforms.uChop.value = 0.5 + 0.42 * sea;
    // From high up the mirror costs a whole second drawing of the scene. On Medium (the laptops and phones)
    // it fades out between 40 and 70 m above the water and isn't drawn above that; on High and Ultra it
    // stays, a little softer, drawn at 60% of its size up there (the sea looks flat and dull without it)
    const up = Math.max(0, Math.min(1, (focus.y - TIDE.h - 40) / 30));
    const keep = qualityLevel() >= 2;
    const fade = keep ? 1 - 0.2 * up : 1 - up;
    this.uniforms.uReflFade.value = fade;
    if (this.mesh && this.mesh.getRenderTarget) {
      if (!this._mirror) this._mirror = this.mesh.onBeforeRender;
      this.mesh.onBeforeRender = fade > 0 ? this._mirror : NOOP;
      const small = keep && up > 0.5;
      if (small !== this._small && this._full) {
        this._small = small;
        const k = small ? 0.6 : 1;
        this.mesh.getRenderTarget().setSize(Math.max(256, Math.floor(this._full[0] * k)), Math.max(256, Math.floor(this._full[1] * k)));
      }
    }
    if (this.mesh) {
      // follow the camera in 20 m steps (keeps texture coordinates stable)
      this.mesh.position.set(Math.round(focus.x / 20) * 20, TIDE.h, Math.round(focus.z / 20) * 20);
    }
  }
}
