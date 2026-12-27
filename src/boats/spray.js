// Water spray particles: bow spray, stern rooster tail, sheets thrown off the
// outside of hard turns, and splash bursts on impacts. One shared pool of
// soft round point sprites, used by the player and fast AI boats.
import * as THREE from 'three';
import { FOAM_LIGHT } from '../environment/nightLights.js';

export class Spray {
  constructor(scene, max = 2200) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max).fill(1);
    this.size0 = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.size = new Float32Array(max);
    this.next = 0;
    this.acc = new Map(); // per-emitter fractional particle accumulator
    this.level = 0.5; // user setting: 0 off, 0.5 low, 1 medium, 1.6 high

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: 600 } }]),
      vertexShader: `
        attribute float aAlpha;
        attribute float aSize;
        uniform float uScale;
        varying float vA;
        #include <fog_pars_vertex>
        void main() {
          vA = aAlpha;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / max(0.5, -mvPosition.z);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        varying float vA;
        uniform float uLight;
        #include <fog_pars_fragment>
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float r = dot(d, d) * 4.0;
          float a = vA * smoothstep(1.0, 0.25, r);
          if (a < 0.01) discard;
          gl_FragColor = vec4(mix(vec3(0.82, 0.9, 0.93), vec3(1.0), 1.0 - r) * uLight, a);
          #include <fog_fragment>
        }`,
    });
    this.material.uniforms.uLight = FOAM_LIGHT; // dimmed after dark
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
    scene.add(this.points);
  }

  setViewport(heightPx, fovDeg) {
    this.material.uniforms.uScale.value = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
  }

  clear() {
    this.life.fill(0);
    this.alpha.fill(0);
  }

  spawn(x, y, z, vx, vy, vz, life, size) {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size0[i] = size;
  }

  burst(x, z, nx, nz, strength) {
    if (this.level <= 0) return;
    const lv = Math.sqrt(this.level);
    const n = Math.min(60, Math.floor(strength * 10 * this.level));
    for (let k = 0; k < n; k++) {
      const s = 1.2 + Math.random() * 2 * Math.min(2, strength / 3);
      this.spawn(x, 0.25, z,
        nx * s + (Math.random() - 0.5) * 2, (0.8 + Math.random() * 1.4 * Math.min(1.5, strength / 3)) * lv, nz * s + (Math.random() - 0.5) * 2,
        0.7 + Math.random() * 0.6, 0.25 + Math.random() * 0.35);
    }
  }

  // b: {x,z,heading,speed,yawRate,throttle,boosting, L, beam}
  emitBoat(key, dt, b, intensity = 1) {
    const s = b.speed;
    if (s < 2.5 || this.level <= 0) return;
    const lv = Math.sqrt(this.level); // heights grow gently with the setting
    const fx = Math.sin(b.heading), fz = Math.cos(b.heading);
    const lx = fz, lz = -fx; // local +x (left)
    const vx = fx * s, vz = fz * s;
    const k = Math.min(1.8, (s - 2.5) / 8) * intensity * (b.boosting ? 1.4 : 1) * this.level;
    let acc = (this.acc.get(key) || 0) + dt * 150 * k;
    const n = Math.floor(acc);
    this.acc.set(key, acc - n);
    const hb = b.beam * 0.5, hl = b.L * 0.5;
    const turn = b.yawRate || 0;
    const big = Math.max(0.8, Math.min(3.5, Math.sqrt(b.beam / 1.8))); // (a big hull throws bigger sheets of it)
    for (let q = 0; q < n; q++) {
      const r = Math.random();
      if (r < 0.5) {
        // bow spray, thrown outward on both sides
        const side = Math.random() < 0.5 ? -1 : 1;
        const out = (0.9 + Math.random() * 1.8) * Math.min(1.4, s / 9);
        const up = (0.3 + Math.random() * 1.0) * Math.min(1.4, s / 10) * lv;
        const px = b.x + fx * hl * 0.45 + lx * side * hb * 0.95, pz = b.z + fz * hl * 0.45 + lz * side * hb * 0.95;
        this.spawn(px, 0.15, pz, vx * 0.55 + lx * side * out, up, vz * 0.55 + lz * side * out, 0.6 + Math.random() * 0.6, (0.2 + Math.random() * 0.3) * big);
      } else if (r < 0.85) {
        // stern rooster tail
        const up = (0.4 + Math.random() * 1.1) * (0.4 + Math.max(0, b.throttle || 0) * 0.6) * Math.min(1.3, s / 10) * (b.boosting ? 1.25 : 1) * lv;
        const px = b.x - fx * hl * 1.02, pz = b.z - fz * hl * 1.02;
        const spread = (Math.random() - 0.5) * 1.6 * big;
        this.spawn(px, 0.1, pz, vx * 0.25 - fx * Math.random() * 1.5 + lx * spread, up, vz * 0.25 - fz * Math.random() * 1.5 + lz * spread, 0.8 + Math.random() * 0.7, (0.3 + Math.random() * 0.45) * big);
      } else if (Math.abs(turn) > 0.35) {
        // sheet off the outside of a hard turn (turning right => outside is left)
        const side = turn < 0 ? 1 : -1;
        const out = (1.6 + Math.random() * 2) * Math.min(1.5, Math.abs(turn)) * Math.min(1.3, s / 8);
        const along = (Math.random() - 0.3) * hl;
        const px = b.x + fx * along + lx * side * hb, pz = b.z + fz * along + lz * side * hb;
        this.spawn(px, 0.1, pz, vx * 0.4 + lx * side * out, (0.5 + Math.random() * 1.1) * lv, vz * 0.4 + lz * side * out, 0.7 + Math.random() * 0.5, (0.3 + Math.random() * 0.4) * big);
      }
    }
  }

  update(dt) {
    const g = 9.8;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const j = i * 3;
      this.vel[j + 1] -= g * dt;
      this.vel[j] *= 1 - dt * 0.6;
      this.vel[j + 2] *= 1 - dt * 0.6;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      if (this.pos[j + 1] < 0) this.life[i] = Math.min(this.life[i], 0.08);
      const t = 1 - this.life[i] / this.maxLife[i];
      this.alpha[i] = Math.max(0, (1 - t) * 0.6);
      this.size[i] = this.size0[i] * 0.7 * (1 + t * 1.6);
    }
    const geo = this.points.geometry;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
  }
}
