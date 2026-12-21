// Weather: clear, rain, fog and thunderstorms, blending into each other over
// half a minute or so. "Auto" lets it change by itself every several minutes.
// Each kind is a set of levels (cloud, rain, fog, storm 0..1) that the sky,
// light, fog distance, the rain streaks, the sound and the crowds follow.
import * as THREE from 'three';

export const WEATHER_MODES = ['auto', 'clear', 'rain', 'fog', 'storm'];
export const LOOKS = {
  clear: { cloud: 0, rain: 0, fog: 0, storm: 0 },
  rain: { cloud: 0.88, rain: 0.7, fog: 0.3, storm: 0 },
  fog: { cloud: 0.45, rain: 0, fog: 1, storm: 0 },
  storm: { cloud: 1, rain: 1, fog: 0.35, storm: 1 },
};
const NAMES = { clear: 'Clear skies', rain: 'Rain', fog: 'Fog rolling in', storm: 'Thunderstorm' };

const RAIN_N = 7000, BOX = 70, H = 36;

export class Weather {
  constructor(scene) {
    this.scene = scene;
    this.kind = 'clear';
    this.lv = { ...LOOKS.clear }; // current levels
    this.mode = 'auto';
    this.nextChange = 300 + Math.random() * 300;
    this.flash = 0;
    this.nextBolt = 8;
    this.time = 0;
    this._grey = new THREE.Color();
    this._tmp = new THREE.Color();
    this._buildRain();
    // overcast: a dome in the fog's colour drawn over the (unfogged) sky,
    // thickest toward the horizon, so clouds and fog swallow the blue
    this.domeMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.BackSide, fog: false,
      uniforms: { uColor: { value: new THREE.Color() }, uK: { value: 0 } },
      vertexShader: `varying float vY; void main(){ vY = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uColor; uniform float uK; varying float vY;
        void main(){ float a = uK * mix(1.0, 0.97, smoothstep(0.0, 0.9, vY)); gl_FragColor = vec4(uColor, a); }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(2500, 24, 12), this.domeMat);
    this.dome.renderOrder = -0.5; // over the sun, moon and stars, under everything else
    this.dome.frustumCulled = false;
    this.dome.visible = false;
    scene.add(this.dome);
  }

  /** what the weather does to fog distance (multiplier on the normal far) */
  get fogMul() {
    return 1 - 0.78 * this.lv.fog - 0.25 * this.lv.rain;
  }

  setMode(m) {
    this.mode = m;
    if (m !== 'auto') this.kind = m;
    else this.nextChange = 240 + Math.random() * 300;
    this.plan = [];
  }

  // What's coming (auto weather): the next few changes are decided ahead, so
  // the tide planner can forecast the storm surges. rate: game hours per real
  // second, to guess the hour each change falls in (fog by night, storms in the afternoon).
  _fillPlan(hour, rate) {
    if (rate == null) rate = 0.0133;
    this.plan ||= [];
    let ahead = this.nextChange;
    for (const p of this.plan) ahead += p.dur;
    while (this.plan.length < 6) {
      const h = (hour + ahead * rate) % 24;
      const kind = this._pick(h);
      const dur = (kind === 'clear' ? 420 : 240) + Math.random() * 360;
      this.plan.push({ kind, dur });
      ahead += dur;
    }
  }

  /** the forecast: [{ kind, from, to }] in real seconds from now (fixed weather: one long spell) */
  forecast(hour, rate) {
    if (this.mode !== 'auto') return [{ kind: this.kind, from: 0, to: Infinity }];
    this._fillPlan(hour, rate);
    const out = [{ kind: this.kind, from: 0, to: this.nextChange }];
    let t = this.nextChange;
    for (const p of this.plan) { out.push({ kind: p.kind, from: t, to: t + p.dur }); t += p.dur; }
    return out;
  }

  /** jump straight to the current kind (at start) */
  snap() {
    Object.assign(this.lv, LOOKS[this.kind]);
  }

  label() {
    return NAMES[this.kind];
  }

  _pick(hour) {
    // fog likes the night and early morning; storms the afternoon
    const early = hour < 9 || hour > 21;
    const w = { clear: 55, rain: 18, fog: early ? 22 : 8, storm: hour > 13 && hour < 21 ? 14 : 6 };
    let r = Math.random() * Object.values(w).reduce((a, b) => a + b, 0);
    for (const [k, v] of Object.entries(w)) if ((r -= v) < 0) return k;
    return 'clear';
  }

  _buildRain() {
    const pos = new Float32Array(RAIN_N * 2 * 3), seed = new Float32Array(RAIN_N * 2 * 3);
    for (let i = 0; i < RAIN_N; i++) {
      const sx = Math.random(), sz = Math.random(), ph = Math.random();
      for (let e = 0; e < 2; e++) {
        seed.set([sx, sz, ph], (i * 2 + e) * 3);
        pos.set([0, e, 0], (i * 2 + e) * 3); // y: 0 bottom end, 1 top end of the streak
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    this.rainU = {
      uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uAmount: { value: 0 },
      uWind: { value: new THREE.Vector2(1.5, 0.6) }, uColor: { value: new THREE.Color(0.75, 0.8, 0.88) },
    };
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.rainU,
      vertexShader: `attribute vec3 aSeed; uniform float uTime; uniform vec3 uCam; uniform float uAmount; uniform vec2 uWind;
        varying float vA;
        void main() {
          // only the first uAmount of the drops fall: lighter rain is sparser
          float on = step(aSeed.z, uAmount);
          float B = ${BOX.toFixed(1)}, H = ${H.toFixed(1)};
          // world-fixed columns that wrap around the camera
          float x = uCam.x + mod(aSeed.x * B - uCam.x, B) - B * 0.5;
          float z = uCam.z + mod(aSeed.y * B - uCam.z, B) - B * 0.5;
          float fall = mod(aSeed.z * H * 7.0 + uTime * 13.0, H);
          float y = uCam.y + H * 0.55 - fall;
          float len = 0.55;
          vec3 p = vec3(x + uWind.x * position.y * len * 0.08, y + position.y * len, z + uWind.y * position.y * len * 0.08);
          p.xz += uWind * (H * 0.55 - fall) * 0.06;
          vA = on * mix(0.0, 1.0, position.y) * smoothstep(-1.0, 1.5, y);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vA *= smoothstep(${(BOX * 0.55).toFixed(1)}, 4.0, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 uColor; varying float vA;
        void main() { if (vA < 0.01) discard; gl_FragColor = vec4(uColor, vA * 0.6); }`,
    });
    this.rain = new THREE.LineSegments(g, mat);
    this.rain.frustumCulled = false;
    this.rain.renderOrder = 5;
    this.rain.visible = false;
    this.scene.add(this.rain);
  }

  /**
   * Advance: blend toward the current kind, move the rain, throw lightning.
   * Returns { changed: name } when auto weather has just turned.
   */
  update(dt, hour, camera) {
    this.time += dt;
    let changed = null;
    if (this.mode === 'auto') {
      this.nextChange -= dt;
      if (this.nextChange <= 0) {
        // the change the forecast said was coming
        this._fillPlan(hour, this.rate);
        const nx = this.plan.shift();
        if (nx.kind !== this.kind) { this.kind = nx.kind; changed = NAMES[nx.kind]; }
        this.nextChange = nx.dur;
      }
    }
    const T = LOOKS[this.kind], k = Math.min(1, dt / 25);
    for (const key of Object.keys(this.lv)) this.lv[key] += (T[key] - this.lv[key]) * k;
    // rain
    const r = this.lv.rain;
    this.rain.visible = r > 0.02;
    this.rainU.uAmount.value = r;
    this.rainU.uTime.value = this.time;
    this.rainU.uCam.value.copy(camera.position);
    this.dome.position.copy(camera.position);
    // lightning: a sharp flicker, thunder after a delay (distance)
    this.flash = Math.max(0, this.flash - dt * 4);
    this.bolt = null;
    if (this.lv.storm > 0.5) {
      this.nextBolt -= dt;
      if (this.nextBolt <= 0) {
        this.flash = 1;
        this.bolt = { delay: 0.6 + Math.random() * 3.5 };
        this.nextBolt = 7 + Math.random() * 16;
      }
    }
    return changed;
  }

  /** dull the sky and light after Atmosphere.setHour has set them */
  apply(atm) {
    const { cloud, fog, rain } = this.lv;
    const grey = Math.max(cloud, fog);
    const fl = this.flash > 0 ? this.flash * (0.6 + 0.4 * Math.sin(this.time * 90)) : 0;
    atm.sun.intensity *= 1 - 0.82 * cloud;
    atm.hemi.intensity *= 1 - 0.2 * cloud;
    atm.hemi.intensity += fl * 3.5;
    // a grey of the same brightness as the fog, to wash colours toward
    const f = atm.scene.fog.color;
    const lum = f.r * 0.3 + f.g * 0.55 + f.b * 0.15;
    this._grey.setRGB(lum * 0.95, lum, lum * 1.05).multiplyScalar(1 - 0.25 * rain);
    f.lerp(this._grey, grey * 0.8);
    if (fl) f.lerp(this._tmp.setRGB(0.75, 0.78, 0.9), fl * 0.35);
    atm.scene.background.copy(f);
    atm.hemi.color.lerp(this._grey, grey * 0.6);
    const u = atm.sky.material.uniforms;
    if (u.cloudCoverage) {
      u.cloudCoverage.value = 0.32 + 0.6 * cloud;
      u.cloudDensity.value = 0.45 + 0.5 * cloud;
    }
    if (atm.sunSprite) {
      atm.sunSprite.material.opacity *= 1 - cloud * 0.95;
      atm.moonSprite.material.opacity *= 1 - cloud * 0.9;
      atm.stars.material.opacity *= 1 - cloud;
    }
    this.rainU.uColor.value.copy(f).lerp(this._tmp.setRGB(0.85, 0.88, 0.95), 0.55);
    const dk = Math.min(1, grey * 1.05);
    this.dome.visible = dk > 0.02;
    this.domeMat.uniforms.uK.value = dk;
    this.domeMat.uniforms.uColor.value.copy(f);
  }
}
