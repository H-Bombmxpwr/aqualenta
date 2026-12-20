// Canal water. A three.js Reflector renders the mirrored scene; we swap its
// material for a MeshPhongMaterial patched via onBeforeCompile so the water
// also gets shadows, fog and sun glitter. Ripples come from the classic
// three.js waternormals.jpg normal map sampled at two scales.
import { TIDE } from './tide.js';
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

const SIZE = 3600; // big enough for the long views around the giant islands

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
      uNight: { value: 0 },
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
          uniform float uNight;
          varying vec4 vReflUv;
          varying vec3 vWPos;
          vec3 waterNormal(vec2 p) {
            vec2 uv0 = p / 23.0 + vec2(uTime / 31.0, uTime / 47.0);
            vec2 uv1 = p / 9.0 - vec2(uTime / 23.0, -uTime / 37.0);
            vec2 uv2 = p / 61.0 + vec2(-uTime / 101.0, uTime / 89.0);
            vec3 n = texture2D(tNormals, uv0).rgb + texture2D(tNormals, uv1).rgb + texture2D(tNormals, uv2).rgb * 0.7;
            n = n / 2.7 * 2.0 - 1.0;
            return normalize(vec3(n.x * uChop, 1.0, n.y * uChop));
          }`)
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
          vec3 wN = waterNormal(vWPos.xz);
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
          // by night the lamps and lighthouses shine in the water, so keep more of the mirror
          float rk = mix(uReflect, max(uReflect, 0.75), uNight);
          outgoingLight = mix(outgoingLight, refl * 0.92, fres * 0.95 * rk) + reflectedLight.directSpecular * 0.4;
          #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => (reflect ? 'water-r' : 'water-n');
    return mat;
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
      this.mesh.getRenderTarget().setSize(Math.max(256, Math.floor(width * p.reflScale)), Math.max(256, Math.floor(height * p.reflScale)));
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
  update(dt, focus, sea = 0.2) {
    this.uniforms.uTime.value += dt;
    this.uniforms.uChop.value = 0.5 + 0.42 * sea;
    if (this.mesh) {
      // follow the camera in 20 m steps (keeps texture coordinates stable)
      this.mesh.position.set(Math.round(focus.x / 20) * 20, TIDE.h, Math.round(focus.z / 20) * 20);
    }
  }
}
