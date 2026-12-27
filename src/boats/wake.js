// A boat's wake: the V of its bow wave, spreading out and folding back off the quay walls, and the churned water
// behind its stern. Where the boat has been is kept as a row of samples; the newest is pinned to the hull, so the
// wake always starts at the boat, and the rest stay where they were left, spreading and fading with age.
// Everything about its size comes from the hull and its speed (wakeShape, wakeTan), so a skiff's and a liner's are
// the same wake at two sizes. On Ultra it also bends the water itself (environment/wakeSwell.js).
import * as THREE from 'three';
import { FOAM_LIGHT } from '../environment/nightLights.js';
import { TIDE } from '../environment/tide.js';
import { sdfWorld } from '../world/layout.js';

const MAX = 120;
const FAR = 45; // beyond this a wall is too far off to send the wake back
const STRIPS = 4; // the V's two arms, and the wash of one engine or two
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** how much detail the foam is drawn with: 0 Low, 1 Medium and High, 2 Ultra */
export const WAKE_DETAIL = { value: 1 };
/** the same ribbons again, drawn as slopes in the water's surface instead of foam (environment/wakeSwell.js) */
export const SWELL = new THREE.Scene();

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
// an arm spreading out to c (m across the wake) between walls at -lo and +hi bounces back and forth between them,
// losing a little each time: [where it is, how much is left, 1 or -1: still going the way it set out, or back]
function fold(c, lo, hi) {
  if (c <= hi && c >= -lo) return [c, 1, 1];
  if (!isFinite(lo) || !isFinite(hi)) return [c > hi ? 2 * hi - c : -2 * lo - c, 0.7, -1]; // one wall: a single bounce off it
  const span = lo + hi;
  if (!(span > 0.5)) return [Math.max(-lo, Math.min(hi, c)), 0.5, 1]; // wedged against a wall
  let u = (c + lo) % (2 * span);
  if (u < 0) u += 2 * span;
  const n = Math.floor(Math.abs(c + lo) / span);
  return [-lo + (u <= span ? u : 2 * span - u), 0.7 ** n, n % 2 ? -1 : 1];
}

const froude = (L, v) => v / Math.sqrt(9.8 * L); // (speed for its length: past ~0.5 a hull climbs onto its own wave)

/** how fast the V opens, m sideways per m sailed: a ship's is wide; a boat up on the plane outruns its own */
export function wakeTan(L, v) {
  return clamp(0.3 / (1 + 0.45 * Math.max(0, froude(L, v) - 0.7)), 0.11, 0.3);
}

/** whether (x, z) is on one of the V's arms behind traffic boat b, within `far` m of its stern */
export function onWake(b, x, z, far) {
  if (!b.wake || b.speed < 3) return false;
  const fx = Math.sin(b.heading), fz = Math.cos(b.heading), { L, beam } = b.spec;
  const dx = x - b.x, dz = z - b.z, astern = -(dx * fx + dz * fz) - L * 0.5;
  if (astern < 1 || astern > far) return false;
  return Math.abs(Math.abs(dx * fz - dz * fx) - (beam * 0.38 + (astern + L * 0.8) * wakeTan(L, b.speed))) < 1.2;
}

/** half the hull's width at the water, `along` m ahead of its middle: full aft, drawn in to the bow */
const halfAt = (L, beam, along) => beam * 0.5 * (1 - clamp((along / L - 0.15) / 0.35, 0, 1) ** 2);
/** half an arm's width: narrow at the hull, wider as it ages (q); wider on the side the hull's thrown against */
const armWidth = (beam, q, out) => (0.1 + beam * (0.13 + 0.6 * q)) * (1 + 0.8 * Math.max(0, out));

/** a hull's wake: L and beam in m; wash: how much the engine churns up (1; next to none under oars or sail); twin:
 *  how far each of two engines is from the middle. life in s: a long wave takes longer to die away */
export function wakeShape({ L, beam, wash = 1, twin = 0 }) {
  return { L, beam, wash, twin, life: clamp(2.4 * Math.sqrt(L), 3.6, 34), full: 4 + Math.min(5, 0.4 * Math.sqrt(L)), size: clamp(beam * 0.24, 0.3, 3.2) };
}

/** the wake of any boat in playerBoats.js (yours, another player's, a rival's; and, over it, the traffic's own size) */
export function wakeFor(spec) {
  // (oars and sails leave the water nearly flat behind them; a propeller in the air only ruffles it)
  const wash = spec.wash ?? (spec.noEngine || spec.sail ? 0.15 : spec.engineSound?.prop ? 0.4 : 1);
  return wakeShape({ L: spec.length, beam: spec.halfBeam * 2, wash, twin: spec.twinWake });
}

// ---- how it's drawn ----
// aFoam: strength, age (0..1 of its life), the size of its foam patches (m), and 0 for an arm, 1 for the wash
const VERTEX = `
  attribute vec4 aFoam;
  attribute vec2 aOut;
  varying vec4 vFoam;
  varying vec2 vUv, vP, vOut;
  #include <fog_pars_vertex>
  void main() {
    vFoam = aFoam; vUv = uv; vOut = aOut;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vP = wp.xz; // (the foam's pattern belongs to the water, not to the boat: it stays where it was left)
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
const NOISE = `
  float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }`;
const FOAM = `
  uniform float uLight;
  uniform float uDetail;
  varying vec4 vFoam;
  varying vec2 vUv, vP;
  #include <fog_pars_fragment>
  ${NOISE}
  // one size of patch, evened out where it's finer than the screen can show (it would sparkle)
  float oct(vec2 p, float px) { return mix(n(p), 0.5, smoothstep(0.4, 1.1, px)); }
  // the net of bubbles old foam breaks up into: bright along the lines between cells
  float lace(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    float a = 8.0, b = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y)), c = g + vec2(h(i + g), h(i + g + 57.0)) - f;
      float d = dot(c, c);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    return 1.0 - smoothstep(0.02, 0.3, sqrt(b) - sqrt(a));
  }
  void main() {
    float A = vFoam.x, q = vFoam.y, wash = step(0.5, vFoam.w);
    if (A < 0.01) discard;
    vec2 p = vP / vFoam.z;
    float px = length(fwidth(p));
    p += (vec2(n(p * 0.6 + 9.0), n(p * 0.6 + 31.0)) - 0.5) * q * 3.0; // (it drifts apart as it ages)
    float f = 0.62 * oct(p, px) + 0.38 * oct(p * 2.7 + 5.0, px * 2.7);
    if (uDetail > 0.5) f += 0.22 * (oct(p * 6.1 + 13.0, px * 6.1) - 0.5);
    if (uDetail > 1.5) {
      f += 0.2 * (oct(p * 14.0 + 3.0, px * 14.0) - 0.5);
      float near = 1.0 - smoothstep(0.25, 0.7, px * 2.4);
      // (its cells bent out of shape, and only in patches: bubbles, not paving)
      vec2 bent = p * 2.4 + 1.3 * vec2(n(p * 1.9 + 23.0), n(p * 1.9 + 61.0));
      if (near > 0.0) f = mix(f, f * 0.45 + 0.5 * lace(bent), near * 0.6 * smoothstep(0.04, 0.4, q) * smoothstep(0.3, 0.65, n(p * 0.45 + 17.0)));
    }
    float u = vUv.x + (n(p * 0.7 + 71.0) - 0.5) * 0.3 * smoothstep(0.0, 0.1, q); // (a ragged edge)
    float cover;
    if (wash > 0.5) {
      float e = 1.0 - abs(2.0 * u - 1.0);
      cover = smoothstep(0.0, 0.6, e);
      // drawn out in streaks along the way she went
      f = mix(f, n(vec2(u * 7.0, vUv.y * 2.2)) * 0.6 + n(vec2(u * 15.0, vUv.y * 5.0 + 9.0)) * 0.4, 0.42);
    } else {
      // a steep crest at its outer edge, and behind it short waves in echelon, each trailing its own foam
      float crest = smoothstep(0.6, 0.84, u) * smoothstep(1.0, 0.9, u);
      float trail = smoothstep(0.0, 0.75, u) * smoothstep(1.0, 0.86, u);
      float comb = 0.5 + 0.5 * sin(6.2832 * (vUv.y - u * 1.3) + 2.0 * (n(p * 0.5) - 0.5));
      cover = max(crest * mix(1.0, 0.5 + 0.5 * comb, smoothstep(0.02, 0.2, q)), trail * mix(0.8, comb * comb, smoothstep(0.01, 0.12, q)));
    }
    float d = cover * pow(A, 0.65), thin = 0.8 - 0.56 * d - 0.3 * wash * smoothstep(0.05, 0.0, q); // (solid white only right behind the propeller)
    float foam = smoothstep(thin, thin + 0.26, f) * smoothstep(0.0, 0.2, d);
    float milk = d * mix(0.14, 0.42, wash); // (air beaten into the water: a pale green under the foam)
    float a = max(foam * 0.9, milk);
    if (a < 0.01) discard;
    gl_FragColor = vec4(mix(vec3(0.6, 0.79, 0.77), vec3(0.96, 0.96, 0.93), smoothstep(0.0, 0.5, foam)) * uLight, a);
    #include <fog_fragment>
  }`;
// the same ribbons as slopes (x, z), added up over each other
const SLOPE = `
  varying vec4 vFoam;
  varying vec2 vUv, vP, vOut;
  ${NOISE}
  void main() {
    float A = vFoam.x * smoothstep(0.0, 0.04, vFoam.y + 0.01), u = vUv.x;
    vec2 s;
    if (vFoam.w > 0.5) {
      vec2 p = vP / vFoam.z * 1.6;
      s = (vec2(n(p), n(p + 77.0)) + 0.6 * vec2(n(p * 2.6 + 11.0), n(p * 2.6 + 41.0)) - 0.8) * smoothstep(0.0, 0.5, 1.0 - abs(2.0 * u - 1.0));
    } else s = vOut * cos(6.2832 * (vUv.y - u * 2.5)) * smoothstep(0.0, 0.45, u) * smoothstep(1.0, 0.75, u) * 0.5;
    gl_FragColor = vec4(s * A, 0.0, 1.0);
  }`;

let mats = null; // (one of each for every wake there is)
function materials() {
  if (mats) return mats;
  const foam = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, // (it lies on the water: no flicker far off)
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]), vertexShader: VERTEX, fragmentShader: FOAM,
  });
  foam.uniforms.uLight = FOAM_LIGHT; // dimmed after dark
  foam.uniforms.uDetail = WAKE_DETAIL;
  const slope = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    vertexShader: VERTEX.replace(/#include <fog.*>/g, ''), fragmentShader: SLOPE,
  });
  return (mats = { foam, slope });
}

export class Wake {
  constructor(scene, shape) {
    this.scene = scene;
    this.samples = []; // newest first
    const nV = MAX * STRIPS * 2;
    const g = new THREE.BufferGeometry(), attr = (name, size) => {
      const a = new THREE.BufferAttribute(new Float32Array(nV * size), size).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a.array;
    };
    this.pos = attr('position', 3); this.uv = attr('uv', 2); this.foam = attr('aFoam', 4); this.out = attr('aOut', 2);
    const idx = [];
    for (let i = 0; i < MAX - 1; i++)
      for (let s = 0; s < STRIPS; s++) {
        const a = (i * STRIPS + s) * 2, b = a + STRIPS * 2;
        idx.push(a, a + 1, b + 1, a, b + 1, b);
      }
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere();
    this.mesh = new THREE.Mesh(g, materials().foam);
    this.mesh.renderOrder = 1;
    this.swell = new THREE.Mesh(g, materials().slope);
    scene.add(this.mesh);
    SWELL.add(this.swell);
    this.configure(shape);
  }

  /** a different boat makes a different wake: the old one's goes with it */
  configure(shape) {
    this.shape = shape;
    this.emitEvery = Math.max(0.09, shape.life / (MAX * 0.95)); // (enough samples for its whole life)
    this.clear();
  }

  clear() {
    this.samples.length = 0;
    this.on = false; // whether the newest sample is still pinned to the hull
    this.since = 0; this.sailed = 0; this.at = null; this.yaw = 0; this.way = 1;
    this.mesh.geometry.setDrawRange(0, 0);
  }

  dispose() {
    this.scene.remove(this.mesh);
    SWELL.remove(this.swell);
    this.mesh.geometry.dispose();
  }

  /** b: the boat, as it's drawn (rx, rz, rh) if that's not quite where it is; k: how much of it is in the water, 0
   *  out of it (flying, dived, ashore): it leaves nothing, and what it left before fades where it is */
  update(dt, b, k = 1) {
    const S = this.samples, { L, beam, life } = this.shape;
    const drawn = b.rx !== undefined && Math.abs(b.rx - b.x) + Math.abs(b.rz - b.z) < 30;
    const x = drawn ? b.rx : b.x, z = drawn ? b.rz : b.z, h = drawn ? b.rh : b.heading, v = Math.hypot(b.vx, b.vz);
    // put down somewhere else (a teleport, a landing, a new place in the world): nothing joins the two
    const gone = this.at ? Math.hypot(x - this.at[0], z - this.at[1]) : 0;
    if (gone > 6 + v * dt * 2) this.clear(); else this.sailed += gone;
    const dh = this.at ? h - this.at[2] : 0;
    this.yaw += (Math.atan2(Math.sin(dh), Math.cos(dh)) / Math.max(dt, 1e-3) - this.yaw) * Math.min(1, dt * 8); // rad/s
    this.at = [x, z, h];

    for (const s of S) s.age += dt;
    while (S.length && S[S.length - 1].age > life) S.pop();
    if (k > 0.02 && v > 0.4) {
      this.since += dt;
      const hx = Math.sin(h), hz = Math.cos(h), ahead = b.vx * hx + b.vz * hz, aside = b.vx * hz - b.vz * hx;
      // going astern, the bow wave's at the stern and the wash runs forward (sliding sideways, it stays as it was)
      const way = Math.abs(ahead) > v * 0.25 ? Math.sign(ahead) : this.way, turned = way !== this.way;
      this.way = way;
      // the arms open square to the way it's really going, which in a turn isn't quite where it points: it skids
      const skid = clamp(Math.atan2(aside, Math.abs(ahead)), -0.6, 0.6), t = h + way * skid, rx = Math.cos(t), rz = -Math.sin(t);
      // how hard its after half is thrown sideways through the water, -1..1 (+ to its +x side): the outside of a turn
      const out = clamp((aside - way * this.yaw * L * 0.35) / v / 0.35, -1, 1);
      if (!this.on || turned || this.since >= this.emitEvery) {
        // (room to either side before the quay walls: the arms bounce back off them; start: nothing before it to join,
        // or what's before it came off the hull's other end, and joined up would run right through the boat)
        S.unshift({ wr: reach(x, z, rx, rz), wl: reach(x, z, -rx, -rz), start: !this.on || turned });
        if (S.length > MAX) S.pop();
        this.since = 0; this.on = true;
      }
      const plane = clamp((froude(L, v) - 0.5) / 1.2, 0, 1); // (up on the plane the bow's out of the water: it starts further aft)
      const bow = way * L * (0.36 - 0.5 * plane), stern = -way * L * 0.46;
      Object.assign(S[0], {
        x, z, rx, rz, out, age: 0, v, d: this.sailed, k: Math.min(1, v / this.shape.full) * k, tan: wakeTan(L, v),
        bx: x + hx * bow, bz: z + hz * bow, sx: x + hx * stern, sz: z + hz * stern, from: halfAt(L, beam, bow), push: [0, 0, 0, 0],
      });
      this._shove(x, z, hx, hz, b.roll || 0);
    } else this.on = false;
    this._build();
  }

  /** one arm of a sample (sg: 1 its +x side, -1 the other): [how far out along its r, strength left, which way it's
   *  going now, half its width] */
  _arm(s, sg) {
    const q = Math.min(1, s.age / this.shape.life), out = sg * s.out, hw = armWidth(this.shape.beam, q, out);
    // (thrown out faster on the outside of a turn)
    const [c, keep, dir] = fold(sg * (s.from + 0.6 * hw + s.tan * (1 + 0.7 * Math.max(0, out)) * s.v * s.age), s.wl, s.wr);
    return [c, keep, dir, hw];
  }

  /** the hull's solid: skidding sideways it pushes the wave along its side ahead of it, and leaves it where that got
   *  to. Without this the boat slides over its own bow wave and the foam shows through it */
  _shove(x, z, hx, hz, roll) {
    const { L, beam } = this.shape;
    for (const s of this.samples) {
      if (this.sailed - s.d > L * 1.3) break; // (only what it's still alongside: it may cross its older wake)
      for (const sg of [-1, 1]) {
        const [c, , , hw] = this._arm(s, sg), i = sg > 0 ? 2 : 0;
        const dx = s.bx + s.rx * c + s.push[i] - x, dz = s.bz + s.rz * c + s.push[i + 1] - z, along = dx * hx + dz * hz;
        if (Math.abs(along) > L * 0.5) continue;
        // (banked, the side it leans on is wider at the water: +roll lifts its +x side)
        const need = halfAt(L, beam, along) * (1 + 0.6 * Math.max(0, -sg * Math.sin(roll))) + 0.6 * hw - sg * (dx * hz - dz * hx);
        if (need > 0) { s.push[i] += sg * need * hz; s.push[i + 1] -= sg * need * hx; }
      }
    }
  }

  _build() {
    const S = this.samples, n = S.length, g = this.mesh.geometry, { L, beam, wash, twin, life, size } = this.shape;
    this.mesh.position.y = TIDE.h;
    if (n < 2) { g.setDrawRange(0, 0); return; }
    const { pos, uv, foam, out } = this, comb = 1 / (size * 5); // (waves per m along the arms)
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const s = S[i], q = Math.min(1, s.age / life), { rx, rz } = s;
      // (none at a start's edge, on either side of it: a gap, not a bridge from one stretch to the next)
      const gap = s.start || (i > 0 && S[i - 1].start) ? 0 : 1;
      const left = s.k * gap * (1 - q), arm = left * Math.sqrt(1 - q) * Math.min(1, 0.45 + q * 14);
      for (let strip = 0; strip < STRIPS; strip++) {
        let c, hw, a, side = 1, X = s.sx, Z = s.sz;
        if (strip < 2) {
          const sg = strip ? 1 : -1, r = this._arm(s, sg);
          c = r[0]; hw = r[3]; side = sg * r[2];
          X = s.bx + s.push[strip * 2]; Z = s.bz + s.push[strip * 2 + 1];
          a = arm * r[1] * (1 + (sg * s.out > 0 ? 0.35 : 0.65) * sg * s.out); // (a big wave off the outside of a turn, next to none inside)
        } else {
          c = twin ? (strip === 2 ? -twin : twin) : 0;
          hw = beam * (twin ? 0.15 + 0.3 * q : 0.3 + 0.1 * wash + 0.4 * q) + Math.abs(s.out) * L * 0.07; // (sliding, the stern scrubs a wider path)
          a = strip === 3 && !twin ? 0 : left * wash * Math.max(0, 1 - q / 0.85);
        }
        for (let e = 0; e < 2; e++) {
          const o = c + (e ? hw : -hw), vi = (i * STRIPS + strip) * 2 + e, px = X + rx * o, pz = Z + rz * o;
          pos[vi * 3] = px; pos[vi * 3 + 1] = 0.035 + strip * 0.004; pos[vi * 3 + 2] = pz;
          if (px < x0) x0 = px; if (px > x1) x1 = px;
          if (pz < z0) z0 = pz; if (pz > z1) z1 = pz;
          uv[vi * 2] = side > 0 ? e : 1 - e; uv[vi * 2 + 1] = s.d * comb;
          foam[vi * 4] = a; foam[vi * 4 + 1] = q; foam[vi * 4 + 2] = size; foam[vi * 4 + 3] = strip < 2 ? 0 : 1;
          out[vi * 2] = rx * side; out[vi * 2 + 1] = rz * side;
        }
      }
    }
    g.setDrawRange(0, (n - 1) * STRIPS * 6);
    g.boundingSphere.center.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
    g.boundingSphere.radius = Math.hypot(x1 - x0, z1 - z0) / 2;
    for (const name of ['position', 'uv', 'aFoam', 'aOut']) g.attributes[name].needsUpdate = true;
  }
}
