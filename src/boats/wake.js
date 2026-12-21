// V-shaped foam wake: samples of the stern position are emitted while moving,
// then spread outward and fade. Rebuilt into one dynamic strip mesh per frame.
import * as THREE from 'three';
import { FOAM_LIGHT } from '../environment/nightLights.js';
import { sdfWorld } from '../world/layout.js';

const MAX = 120;
const FAR = 45; // beyond this a wall is too far off to send the wake back

// how far the water reaches from (x, z) along (dx, dz) before a quay wall
// (sphere-traced through the distance field: a handful of steps)
export function reach(x, z, dx, dz) {
  let t = 0;
  for (let k = 0; k < 14 && t < FAR; k++) {
    const d = sdfWorld(x + dx * t, z + dz * t);
    if (d < 0.15) return t;
    t += Math.max(0.4, d);
  }
  return Infinity;
}
// an arm spreading out to c (m across the wake) between walls at -lo and +hi
// bounces back and forth between them, losing a little each time
function fold(c, lo, hi) {
  if (c <= hi && c >= -lo) return [c, 1];
  if (!isFinite(lo) && !isFinite(hi)) return [c, 1];
  if (!isFinite(lo) || !isFinite(hi)) {
    // one wall: a single bounce off it
    return c > hi ? [hi - (c - hi), 0.7] : [-lo + (-lo - c), 0.7];
  }
  const span = lo + hi;
  if (!(span > 0.5)) return [Math.max(-lo, Math.min(hi, c)), 0.5]; // wedged against a wall
  let u = (c + lo) % (2 * span);
  if (u < 0) u += 2 * span;
  const n = Math.floor(Math.abs(c + lo) / span);
  return [-lo + (u <= span ? u : 2 * span - u), 0.7 ** n];
}

export class Wake {
  constructor(scene, opts = {}) {
    this.configure(opts);
    this.samples = [];
    this.emitTimer = 0;

    // 3 strips (left arm, right arm, centre foam) * MAX samples * 2 verts
    const nV = 3 * MAX * 2;
    this.pos = new Float32Array(nV * 3);
    this.alpha = new Float32Array(nV);
    this.uv = new Float32Array(nV * 2);
    const idx = [];
    for (let s = 0; s < 3; s++)
      for (let i = 0; i < MAX - 1; i++) {
        const a = (s * MAX + i) * 2;
        idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    g.setDrawRange(0, 0);

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
      vertexShader: `
        attribute float alpha;
        varying float vA;
        varying vec2 vUv;
        #include <fog_pars_vertex>
        void main() {
          vA = alpha; vUv = uv;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        varying float vA;
        varying vec2 vUv;
        uniform float uTime;
        uniform float uLight;
        #include <fog_pars_fragment>
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        void main() {
          float edge = smoothstep(0.0, 0.35, vUv.x) * smoothstep(1.0, 0.65, vUv.x);
          float foam = n(vec2(vUv.x * 6.0, vUv.y * 1.3)) * 0.6 + n(vec2(vUv.x * 13.0, vUv.y * 3.1 + 7.0)) * 0.4;
          float a = vA * edge * smoothstep(0.25, 0.75, foam + vA * 0.3);
          if (a < 0.01) discard;
          gl_FragColor = vec4(vec3(0.95, 0.94, 0.9) * uLight, a * 0.85);
          #include <fog_fragment>
        }`,
    });
    mat.uniforms.uLight = FOAM_LIGHT; // dimmed after dark
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
  }

  /**
   * scale widens the arms and the speed at which they open; churn (0..1) makes the
   * propeller wash down the middle wider, brighter and longer lived (big ships).
   */
  configure({ halfBeam = 0.75, sternOffset = -2.0, life = 7, spread = 0.55, scale = 1, churn = 0, lateral = 0 } = {}) {
    this.lateral = lateral; // offset from the centreline (+ = right), for twin engines
    this.halfBeam = halfBeam;
    this.sternOffset = sternOffset;
    this.life = life;
    this.spread = spread;
    this.scale = scale;
    this.churn = churn;
    this.emitEvery = Math.max(0.09, life / (MAX * 0.95)); // the strip always covers the whole life
  }

  clear() {
    this.samples.length = 0;
  }

  update(dt, boat) {
    const speed = boat.speed;
    for (const s of this.samples) s.age += dt;
    while (this.samples.length && this.samples[this.samples.length - 1].age > this.life) this.samples.pop();

    this.emitTimer -= dt;
    if (this.emitTimer <= 0 && speed > 0.4) {
      this.emitTimer = this.emitEvery;
      const fx = Math.sin(boat.heading), fz = Math.cos(boat.heading);
      this.samples.unshift({
        x: boat.x + fx * this.sternOffset + fz * this.lateral, z: boat.z + fz * this.sternOffset - fx * this.lateral,
        rx: fz, rz: -fx, age: 0,
        // room to either side before the quay walls (the arms bounce back off them)
        wr: reach(boat.x + fx * this.sternOffset, boat.z + fz * this.sternOffset, fz, -fx),
        wl: reach(boat.x + fx * this.sternOffset, boat.z + fz * this.sternOffset, -fz, fx),
        str: Math.min(1, speed / (6 + this.churn * 4)), v: speed,
      });
      if (this.samples.length > MAX) this.samples.pop();
    }

    const n = this.samples.length;
    let dist = 0;
    for (let i = 0; i < n; i++) {
      const s = this.samples[i];
      if (i > 0) dist += Math.hypot(s.x - this.samples[i - 1].x, s.z - this.samples[i - 1].z);
      const life = 1 - s.age / this.life;
      const fade = Math.max(0, life) ** 1.6 * s.str * Math.min(1, s.age * 6 + 0.3);
      const spread = this.halfBeam + s.age * this.spread * s.v * 0.5;
      const w = (0.22 + s.age * 0.3) * this.scale;
      for (let strip = 0; strip < 3; strip++) {
        let c, hw, a;
        if (strip < 2) {
          const sg = strip === 0 ? -1 : 1;
          const [fc, keep] = fold(sg * spread + this.lateral, s.wl, s.wr);
          c = fc - this.lateral; hw = w; a = fade * keep;
        } else {
          const cl = 0.3 + this.churn * 0.4;
          c = 0; hw = this.halfBeam * (0.45 + this.churn * 0.25 + s.age * 0.5 / this.scale);
          a = fade * Math.max(0, 1 - s.age / (this.life * cl)) * (0.55 + this.churn * 0.4);
        }
        const k = (strip * MAX + i) * 2;
        for (let e = 0; e < 2; e++) {
          const off = c + (e ? hw : -hw);
          const vi = k + e;
          this.pos[vi * 3] = s.x + s.rx * off;
          this.pos[vi * 3 + 1] = 0.04 + strip * 0.004;
          this.pos[vi * 3 + 2] = s.z + s.rz * off;
          this.alpha[vi] = Math.min(1, a);
          this.uv[vi * 2] = e;
          this.uv[vi * 2 + 1] = dist * 0.5 + s.age * 0.3;
        }
      }
    }
    // collapse unused samples onto the last live one (zero area, alpha 0)
    const g = this.mesh.geometry;
    for (let strip = 0; strip < 3; strip++)
      for (let i = n; i < MAX; i++) {
        const k = (strip * MAX + i) * 2;
        this.alpha[k] = this.alpha[k + 1] = 0;
        if (n) {
          const src = (strip * MAX + n - 1) * 2;
          for (let e = 0; e < 2; e++) for (let c = 0; c < 3; c++) this.pos[(k + e) * 3 + c] = this.pos[(src + e) * 3 + c];
        }
      }
    g.setDrawRange(0, 3 * (MAX - 1) * 6);
    g.attributes.position.needsUpdate = true;
    g.attributes.alpha.needsUpdate = true;
    g.attributes.uv.needsUpdate = true;
    this.mesh.material.uniforms.uTime.value += dt;
  }
}
