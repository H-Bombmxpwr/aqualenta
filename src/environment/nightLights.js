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

/**
 * Make a light's glow (a SpriteMaterial) carry: navigation lights are there to be seen from far off, but a glow a
 * few centimetres across is less than a pixel at 200 m, and the haze has greyed it out before that. So it never gets
 * smaller on screen than MIN_GLOW (radians), and it shines at full strength through the haze as far as what it's on is
 * drawn (the haze's far edge), then fades. One up in the air, with no city in the way, carries on to twice as far.
 */
const MIN_GLOW = 0.011;
export function carries(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', 'varying float vAloft;\nvoid main() {\n\tvAloft = smoothstep( 15.0, 45.0, modelMatrix[ 3 ].y );')
      .replace('vec2 alignedPosition =', `scale *= max( 1.0, ${MIN_GLOW} * - mvPosition.z / max( scale.x, 1e-4 ) );\n\tvec2 alignedPosition =`);
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', 'varying float vAloft;\nvoid main() {')
      .replace('#include <fog_fragment>', `#ifdef USE_FOG
        gl_FragColor.a *= 1.0 - smoothstep( 1.0, 1.25, vFogDepth / ( fogFar * ( 1.0 + vAloft ) ) );
      #endif`);
  };
  return mat;
}

const NAV = { red: 0xff2a1a, green: 0x22ff66, white: 0xfff4dc, amber: 0xff7a1c };
const bulbMats = {}, haloMats = {};
function bulb(color) {
  return (bulbMats[color] ||= new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.5), toneMapped: false }));
}
function halo(color) {
  const t = glowTexture();
  if (!t) return null;
  return (haloMats[color] ||= carries(new THREE.SpriteMaterial({ map: t, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })));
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

/** the lion lantern's own light (boats/paint.js): amber glass by day, its glow coming up with the dark like the others' */
export const lanternLight = (size) => light(NAV.amber, size);

/**
 * Nav lights for a player boat, as a group in the boat's model space (it goes
 * under the scaled tilt group, so world metres are divided by `scale`).
 * length, halfBeam: world metres; deckY: model-space gunwale height.
 */
export function makeNavLights({ length, halfBeam, scale = 1, deckY = 0.6, sternLight = null, sideLights = null }) {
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
  // a boat with a roof over its stern (the duck's canopy): the light sits on the roof, no pole
  if (sternLight) { stern.position.set(...sternLight); pole.visible = false; }
  // a plane's are out on its wingtips ([x, y, z] of the left one)
  if (sideLights) { port.position.set(...sideLights); stbd.position.set(-sideLights[0], sideLights[1], sideLights[2]); }
  grp.userData.stern = { at: stern.position.toArray(), deck: sternLight ? 0 : poleH + size, light: [pole, stern] };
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

/** lit cabin windows (the liner's portholes and promenade decks): warm, fading in with the dark */
export const WINDOW_GLOW = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.72, 0.36).multiplyScalar(1.6), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
WINDOW_GLOW.visible = false;

/** fade every halo in or out with the dark (night 0..1) */
export function setNavNight(night) {
  const o = Math.max(0, Math.min(1, (night - 0.15) / 0.5));
  for (const m of Object.values(haloMats)) m.opacity = o * 0.9;
  WINDOW_GLOW.opacity = o;
  WINDOW_GLOW.visible = o > 0.02;
  return o > 0.02;
}

/** brightness for unlit white effects (wake foam, spray): 1 by day, dim at night */
export const FOAM_LIGHT = { value: 1 };

// ---- street lamps ----
// Every lantern in a built cell gets painted-on light: a soft warm pool on its
// wall, another on the pavement below, and a halo round the lantern. They are
// one cheap mesh per cell, so lamps read as lit from as far as you can see
// them. Real point lights (LampPool) add true lighting close to the boat.
const LAMP_COL = new THREE.Color(1.0, 0.68, 0.32);
let poolMat = null, haloMat = null;
const LAMP_U = { value: 0 }; // night 0..1, shared by every cell
function lampMats() {
  if (poolMat) return;
  const t = glowTexture();
  poolMat = new THREE.MeshBasicMaterial({
    map: t, color: LAMP_COL, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, opacity: 0, fog: true, toneMapped: false,
  });
  haloMat = new THREE.PointsMaterial({
    map: t, color: new THREE.Color(1.0, 0.8, 0.5), size: 2.6, sizeAttenuation: true, transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: true, toneMapped: false,
  });
}

/** the painted light of a cell's lamps (null with no lamps); lamps: lampsW */
export function lampGlowMesh(lamps) {
  if (!lamps.length || !glowTexture()) return null;
  lampMats();
  const pos = [], uv = [], idx = [], hp = [];
  const quad = (c, ux, uy, uz, vx, vy, vz) => {
    const b = pos.length / 3;
    for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(c[0] + ux * s + vx * t, c[1] + uy * s + vy * t, c[2] + uz * s + vz * t);
      uv.push((s + 1) / 2, (t + 1) / 2);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  for (const l of lamps) {
    const tx = -l.nz, tz = l.nx; // along the wall
    const wx = l.x - l.nx * 0.47, wz = l.z - l.nz * 0.47; // on the wall face
    // on the wall: wide, centred a little below the lantern
    quad([wx, l.y - 0.9, wz], tx * 3.6, 0, tz * 3.6, 0, 3.4, 0);
    // on the pavement (or, over water, a faint shimmer just above it)
    const gw = l.ground > 0 ? Math.min(2.6, l.ground) : 2.2;
    const gy = l.ground > 0 ? 0.83 : 0.12;
    quad([wx + l.nx * gw * 0.5, gy, wz + l.nz * gw * 0.5], tx * 3.4, 0, tz * 3.4, l.nx * Math.max(1.6, gw * 0.9), 0, l.nz * Math.max(1.6, gw * 0.9));
    hp.push(l.x, l.y - 0.15, l.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const grp = new THREE.Group();
  const m = new THREE.Mesh(g, poolMat);
  m.renderOrder = 3;
  const hg = new THREE.BufferGeometry();
  hg.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3));
  const pts = new THREE.Points(hg, haloMat);
  pts.renderOrder = 4;
  grp.add(m, pts);
  grp.matrixAutoUpdate = false;
  grp.visible = LAMP_U.value > 0.02;
  return grp;
}
const lampGroups = new Set();
export function trackLampGroup(g, on) { if (on) lampGroups.add(g); else lampGroups.delete(g); }

/** how lit the lamps are (night 0..1) */
export function setLampNight(night) {
  const k = Math.max(0, Math.min(1, (night - 0.2) / 0.5));
  if (Math.abs(k - LAMP_U.value) < 0.002 && poolMat) return;
  LAMP_U.value = k;
  if (poolMat) { poolMat.opacity = 0.55 * k; haloMat.opacity = 0.9 * k; }
  for (const g of lampGroups) g.visible = k > 0.02;
}

/**
 * Real point lights on the lamps around and ahead of the boat. Lights fade
 * out before they move and fade in at their new lamp, and fade with distance,
 * so none of them switches on in front of you.
 */
export class LampPool {
  constructor(scene, n) {
    this.lights = [];
    for (let i = 0; i < n; i++) {
      const l = new THREE.PointLight(0xffb86a, 0, 30, 2);
      l.castShadow = false;
      l.userData = { lamp: null, want: null, k: 0 };
      scene.add(l);
      this.lights.push(l);
    }
    this.t = 0;
    this.active = n;
  }

  /** focus: {x, z, heading}; lamps: [{x, y, z}] around it; night 0..1 */
  update(dt, focus, lamps, night) {
    // (a light on something that moves, while there is one: spot { x, y, z, k: brightness }, the fortress's towers on you)
    const spot = this.active ? this.lights[0] : null, held = !!(spot && (this.spot || spot.userData.held));
    if (held) {
      const u = spot.userData, want = this.spot ? this.spot.k : 0;
      if (!u.held) { u.held = true; u.lamp = u.want = null; u.k = 0; }
      if (this.spot) spot.position.set(this.spot.x, this.spot.y, this.spot.z);
      u.k += (want - u.k) * Math.min(1, dt * 4);
      spot.color.setHex(0xf0f4ff);
      spot.intensity = 100 * u.k;
      if (!this.spot && u.k < 0.02) { u.held = false; u.k = 0; spot.color.setHex(0xffb86a); }
    }
    const L = this.lights.slice(held ? 1 : 0, this.active);
    const on = Math.max(0, Math.min(1, (night - 0.2) / 0.5));
    this.t -= dt;
    if (this.t <= 0 && lamps) {
      this.t = 0.3;
      // favour lamps ahead of the boat: score by distance from a point 30 m ahead
      const fx = focus.x + Math.sin(focus.heading || 0) * 30, fz = focus.z + Math.cos(focus.heading || 0) * 30;
      const best = lamps
        .map((l) => ({ l, d: Math.hypot(l.x - fx, l.z - fz) * 0.6 + Math.hypot(l.x - focus.x, l.z - focus.z) * 0.4 }))
        .sort((a, b) => a.d - b.d)
        .slice(0, L.length)
        .map((e) => e.l);
      const chosen = new Set(best);
      const free = [];
      for (const pl of L) {
        if (pl.userData.lamp && chosen.has(pl.userData.lamp)) { chosen.delete(pl.userData.lamp); pl.userData.want = pl.userData.lamp; }
        else free.push(pl);
      }
      const rest = [...chosen];
      free.forEach((pl, i) => { pl.userData.want = rest[i] || null; });
    }
    for (const pl of L) {
      const u = pl.userData;
      if (u.want !== u.lamp) {
        u.k = Math.max(0, u.k - dt * 3); // fade out, then hop to the new lamp
        if (u.k === 0) { u.lamp = u.want; if (u.lamp) pl.position.set(u.lamp.x, u.lamp.y - 0.4, u.lamp.z); }
      } else if (u.lamp) u.k = Math.min(1, u.k + dt * 1.5);
      const d = u.lamp ? Math.hypot(u.lamp.x - focus.x, u.lamp.z - focus.z) : 999;
      const far = Math.max(0, Math.min(1, (140 - d) / 50));
      pl.intensity = u.lamp ? 30 * on * u.k * far : 0;
    }
  }
}
