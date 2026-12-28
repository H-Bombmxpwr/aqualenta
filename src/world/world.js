// Streams grid cells in and out around the player. A worker works each cell out (cellWorker.js) and the page only
// puts finished ones in the scene, a couple a frame, so driving (or flying) never hitches.
import * as THREE from 'three';
import { S, toGrid, toWorld } from './layout.js';
import { getSeed, hash } from '../core/rng.js';
import { cellParts } from './cell.js';
import { makeFacadeTextures } from './textures.js';
import { cellGameplay } from './cellGameplay.js';
import { MooredFleet } from '../boats/moored.js';
import { lampGlowMesh, trackLampGroup } from '../environment/nightLights.js';
import { DockWorkers } from '../life/dockWorkers.js';
import { Skyline } from './skyline.js';

// cells further than this (in cells, ~72 m each) from the boat are built plainly:
// no facade relief, window frames or balconies. You can't make those out that far
// (and the fog's thickening), and it roughly halves what each far cell draws.
const LOD_R = 2.9;
// ...and once built in detail a cell keeps it until it's this much further out,
// so cells on the edge don't flip back and forth as you weave about
const LOD_KEEP = 1.3;
// streaming looks ahead: it centres on where the boat will be this many
// seconds from now (up to LEAD_MAX m), so at speed the city ahead is built
// (and in full detail) before you get there
const LEAD_T = 2.6, LEAD_MAX = 2.2 * 72;
// a cell this much past the fog's far edge (m) is drawn as solid fog colour anyway: skip it
const FOG_SLACK = 25;
// above this (m) no block's hidden behind another's houses worth the asking
const HIDE_UP = 60;
// a block further than this (m) shows in the water's mirror without its sills and flower boxes: under a pixel there
const MIRROR_TRIM = 80;
// cells asked of the worker at once: enough that it's never left waiting for the page's next frame, few enough that a
// turn's new cells don't wait behind a line of old ones
const ASKED = 3;
// finished cells put in the scene in one frame: each one's arrays go to the GPU in the draw that follows
const PLACED = 2;

export class World {
  constructor(scene, renderer) {
    this.scene = scene;
    this.cells = new Map();
    this.radius = 5;
    this.cap = Infinity; // (cells: a limit on the radius for now, as in the planes: core/game.js)
    this.quality = 2;
    this.shadows = true;
    this.tex = makeFacadeTextures(renderer);
    this.mats = {
      facade: this._facadeMat(),
      plain: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
      glow: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.2, 1.8, 1.3) }),
      terrain: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.FrontSide }),
      cloth: this._clothMat(),
      afloat: this._afloatMat(),
    };
    this.wind = 0.3; // 0 still .. 1 a gale (set by the game from the weather)
    this.center = [Infinity, Infinity];
    this.queue = [];
    this.asked = new Set(); // cells the worker is on
    this.done = []; // ...and those it has finished, waiting to be put in the scene
    this.paintOf = () => null; // the houses painted in a cell (attractions/housePaint.js): 'ci,cj' -> { house: [wall, shutters, door] }
    this.repainted = new Map(); // 'ci,cj' -> times, so that one worked out before the last coat is done again
    this.gen = 0; // (goes up with every reset: what was asked for before it is thrown away)
    this._startWorker();
    this._initBeams();
    this.workers = new DockWorkers(scene);
    // moored boats: pushable bodies drawn as instances (not baked into the cells)
    this.fleet = new MooredFleet(scene, this.mats.plain);
    this.skyline = new Skyline();
    this.hides = true; // leave out the blocks hidden behind others (off: to compare, tests/smoke/perf.mjs)
    this.mirror = null; // () => the water's mirror picture (set by the game: environment/water.js)
    this._drawOnlyWhatShows(scene, renderer);
  }

  // Rotating lighthouse beams: a long soft cone, or two back to back, plus a lamp glow.
  _initBeams() {
    const LEN = 160;
    const g = new THREE.CylinderGeometry(0.35, 6, LEN, 24, 8, true);
    g.translate(0, LEN / 2, 0);
    g.rotateZ(-Math.PI / 2); // point along +x
    // fade toward the far end
    const pos = g.attributes.position;
    const fade = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) fade[i] = Math.pow(1 - pos.getX(i) / LEN, 1.6);
    g.setAttribute('aFade', new THREE.BufferAttribute(fade, 1));
    this.beamGeo = g;
    this.beamMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(1.0, 0.88, 0.62) }, uI: { value: 0.4 } },
      // soft volumetric look: bright down the core of the cone, fading to nothing at
      // its silhouette edges, along its length, and with distance from the viewer
      vertexShader: `attribute float aFade; varying float vF; varying vec3 vN; varying vec3 vV; varying float vD;
        void main(){
          vF = aFade;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal);
          vV = normalize(-mv.xyz);
          vD = length(mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 uColor; uniform float uI; varying float vF; varying vec3 vN; varying vec3 vV; varying float vD;
        void main(){
          float core = pow(abs(dot(normalize(vN), normalize(vV))), 2.2);
          float dist = smoothstep(700.0, 120.0, vD);
          gl_FragColor = vec4(uColor * uI * core * vF * dist, 1.0);
        }`,
    });
    this.glowTex = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const x = c.getContext('2d');
      const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,240,200,1)');
      gr.addColorStop(0.3, 'rgba(255,210,140,0.5)');
      gr.addColorStop(1, 'rgba(255,200,120,0)');
      x.fillStyle = gr;
      x.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(c);
    })();
    this.glowMat = new THREE.SpriteMaterial({ map: this.glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.beams = new Set();
    this.time = 0;
  }

  // House fronts. After dark a random share of the windows glow warm, more of
  // them as the evening goes on: which ones comes from the bay, the floor and
  // the house's tint, so the pattern holds still and differs house to house.
  _facadeMat() {
    const m = new THREE.MeshLambertMaterial({ map: this.tex.map, vertexColors: true });
    this.windowU = { uGlass: { value: this.tex.glass }, uNight: { value: 0 } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.windowU);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vWY;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWY = (modelMatrix * vec4(transformed, 1.0)).y;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uGlass;\nuniform float uNight;\nvarying float vWY;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          if (uNight > 0.01 && vMapUv.y < 0.75) { // not row 0: ground-floor doors stay dark
            float glass = texture2D(uGlass, vMapUv).r;
            float bay = floor(vMapUv.x), fl = floor(vWY / 3.3);
            float hs = fract(sin(dot(vec3(bay, fl, vColor.r * 97.0 + vColor.g * 13.0 + vColor.b * 5.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
            float lit = step(hs, 0.34 * uNight);
            vec3 warm = mix(vec3(1.0, 0.5, 0.18), vec3(1.0, 0.7, 0.38), fract(hs * 7.31));
            totalEmissiveRadiance += smoothstep(0.35, 0.8, glass) * lit * warm * 0.85 * smoothstep(0.0, 0.4, uNight);
          }`);
    };
    return m;
  }

  /** after dark: lanterns blaze, lighthouse beams sweep bright (night 0..1) */
  setNight(n) {
    if (Math.abs(n - (this._night ?? -1)) < 0.005) return;
    this._night = n;
    if (this.windowU) this.windowU.uNight.value = n;
    // unlit glass by day, a warm blaze at night
    const k = 0.55 + 1.6 * n;
    this.mats.glow.color.setRGB(2.2 * k * (0.75 + 0.25 * n), 1.8 * k * (0.8 + 0.2 * n), 1.3 * k * (0.9 + 0.1 * n));
    this.beamMat.uniforms.uI.value = 0.25 + 1.1 * n;
    this.glowMat.opacity = 0.5 + 0.5 * n;
  }

  // washing on the lines: each piece swings from the line, the hem most, and
  // harder in the wind (aHang: m below the line, aPh: its own phase)
  _clothMat() {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.clothU = { uTime: { value: 0 }, uWind: { value: 0.3 } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.clothU);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aHang;\nattribute float aPh;\nuniform float uTime;\nuniform float uWind;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float sw = sin(uTime * (1.3 + uWind * 1.6) + aPh + position.x * 0.15) * (0.25 + uWind)
                   + sin(uTime * 3.1 + aPh * 2.0) * 0.12 * uWind;
          transformed.x += sw * aHang * 0.35;
          transformed.z += sw * aHang * 0.35 * 0.6;
          transformed.y += abs(sw) * aHang * 0.08;`);
    };
    return m;
  }

  // the docks' pontoons ride on the tide (as the moored boats beside them do): lifted by the water level in the
  // shader, so the cells' geometry stays built once. A vertex held fast (aHeld 1: a gangway's head) stays put
  _afloatMat() {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.afloatU = { uTide: { value: 0 } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.afloatU);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aHeld;\nuniform float uTide;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n          transformed.y += uTide * (1.0 - aHeld);');
    };
    return m;
  }

  /** the water level (m) the pontoons float at */
  setTide(h) { this.afloatU.uTide.value = h; }

  /** both: shining two ways, back to back (or one beam alone, sweeping round) */
  _makeBeam(x, y, z, phase, both) {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    for (const r of both ? [0, Math.PI] : [0]) {
      const m = new THREE.Mesh(this.beamGeo, this.beamMat);
      m.rotation.y = r;
      m.rotation.z = -0.02; // sweep just above the horizon
      grp.add(m);
    }
    const sp = new THREE.Sprite(this.glowMat);
    sp.scale.setScalar(7);
    grp.add(sp);
    Object.assign(grp.userData, { phase, both, lamp: sp });
    this.scene.add(grp);
    this.beams.add(grp);
    return grp;
  }

  animate(dt, camera) {
    this.time += dt;
    for (const g of this.beams) {
      const th = this.time * 0.7 + g.userData.phase;
      g.rotation.y = th;
      // the lamp flares when a beam sweeps across the viewer
      let flash = 0;
      if (camera) {
        const dx = camera.position.x - g.position.x, dz = camera.position.z - g.position.z;
        const l = Math.hypot(dx, dz) || 1;
        const facing = (dx * Math.cos(th) - dz * Math.sin(th)) / l;
        flash = Math.pow(g.userData.both ? Math.abs(facing) : Math.max(0, facing), 60);
      }
      g.userData.lamp.scale.setScalar(5 + 38 * flash);
    }
    this.workers.update(dt);
    this.clothU.uTime.value += dt;
    this.clothU.uWind.value += (this.wind - this.clothU.uWind.value) * Math.min(1, dt * 0.5);
  }

  /** the radius (cells) the full detail is built to now: the quality's, or less while the cap holds */
  get reach() {
    return Math.min(this.radius, this.cap);
  }

  setQuality(q, radius, shadows) {
    const changed = q !== this.quality;
    this.quality = q;
    this.radius = radius;
    this.shadows = shadows;
    // High: stucco relief, recessed windows and raised frames via a bump map
    const bump = q >= 2 ? this.tex.bump : null;
    if (this.mats.facade.bumpMap !== bump) {
      this.mats.facade.bumpMap = bump;
      this.mats.facade.bumpScale = 2.2;
      this.mats.facade.needsUpdate = true;
    }
    for (const c of this.cells.values()) for (const m of c.meshes) { m.castShadow = shadows; m.receiveShadow = shadows; }
    if (changed) this.reset();
  }

  reset() {
    for (const c of this.cells.values()) this._dispose(c);
    this.cells.clear();
    this._wide = null;
    this.queue = [];
    this._forget();
  }

  _startWorker() {
    // no worker after all (an old browser, a blocked file): the cells are built in the page, a few ms a frame
    const without = (why) => {
      console.warn('no city worker:', why);
      this.worker = null;
      this._forget();
    };
    try {
      const w = (this.worker = new Worker(new URL('./cellWorker.js', import.meta.url), { type: 'module' }));
      w.onmessage = ({ data: m }) => { if (m.gen === this.gen) this.done.push(m); };
      w.onerror = (e) => { w.terminate(); without(e.message); };
    } catch (e) { without(e.message); }
  }

  /** drop whatever the worker was asked for, and queue the city round you again */
  _forget() {
    this.gen++;
    this.asked.clear();
    this.done.length = 0;
    this.center = [Infinity, Infinity];
  }

  _dispose(c) {
    for (const m of c.meshes) {
      this.scene.remove(m);
      m.geometry.dispose();
    }
    this.workers.remove(`${c.ci},${c.cj}`);
    this.fleet.removeCell(c.data.mooredBodies);
    if (c.lampGlow) {
      this.scene.remove(c.lampGlow);
      trackLampGroup(c.lampGlow, false);
      c.lampGlow.children.forEach((m) => m.geometry.dispose());
    }
    for (const g of c.beams || []) {
      this.scene.remove(g);
      this.beams.delete(g);
    }
  }

  /** the detail a cell this far off (see _off) should have */
  _detailAt(d) {
    // (capped, as in a plane, all of it: a cell comes into reach and is gone again in a couple of seconds, no time to
    // build it plain first and then once more)
    return d <= LOD_R || this.cap < Infinity ? this.quality : 0;
  }

  /** put a worked-out cell (cellParts) in the scene, in place of the one that stood there */
  _place(ci, cj, detail, { data, parts }, coat = this.repainted.get(`${ci},${cj}`) || 0) {
    const k = `${ci},${cj}`, old = this.cells.get(k);
    if (old) this._dispose(old);
    const meshes = [], box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const { key, attrs, index, main, sphere: [x, y, z, r], box: b } of parts) {
      const geo = new THREE.BufferGeometry();
      for (const [name, [array, size, normalized]] of Object.entries(attrs)) geo.setAttribute(name, new THREE.BufferAttribute(array, size, normalized));
      geo.setIndex(new THREE.BufferAttribute(index, 1));
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, y, z), r);
      const m = new THREE.Mesh(geo, this.mats[key]);
      m.castShadow = this.shadows && key !== 'glow';
      m.receiveShadow = this.shadows && key !== 'glow';
      m.matrixAutoUpdate = false;
      m.userData.main = main;
      this.scene.add(m);
      meshes.push(m);
      // (a little over: the washing swings and the pontoons ride the tide)
      for (let i = 0; i < 3; i++) { box[i] = Math.min(box[i], b[i] - 1); box[i + 3] = Math.max(box[i + 3], b[i + 3] + 1); }
    }
    // world-space helpers for gameplay
    // obstacles with their masses, and the moored boats as live bodies
    cellGameplay(data, this.fleet);
    data.navLightsW = data.navLights.map((l, k) => {
      const w = toWorld(l.g[0], l.g[1]);
      return { x: w[0], z: w[1], y: l.y, kind: l.kind, ph: (ci * 0.37 + cj * 0.71 + k * 0.53) % 1 };
    });
    data.pigeonSpotsW = data.pigeonSpots.map((p) => {
      const w = toWorld(p.g[0], p.g[1]);
      return { x: w[0], z: w[1], y: p.y };
    });
    const beams = data.lights.map((l, k) => {
      const w = toWorld(l.g[0], l.g[1]);
      return this._makeBeam(w[0], l.y, w[1], (ci * 1.7 + cj * 2.3 + k) % 6.28, hash(ci * 31 + k, cj, 7741) < 0.4);
    });
    // how many cells past its own this cell's things reach: an island is built
    // in the cell holding its centre, but its pier (berth, piles) can stand a
    // cell or two away. near() looks that far for such cells.
    let over = 0;
    const reach = (g) => { over = Math.max(over, ci * S - g[0], g[0] - (ci + 1) * S, cj * S - g[1], g[1] - (cj + 1) * S); };
    for (const o of data.obstacles) reach(o.g);
    for (const p of data.parking) { reach(p.a); reach(p.b); }
    data.reach = over > 0 ? Math.ceil(over / S) : 0;
    // parking spots in world space: centre, unit direction along the berth, size
    data.parkingW = data.parking.map((p, k) => {
      const a = toWorld(p.a[0], p.a[1]), b = toWorld(p.b[0], p.b[1]);
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
      return { id: `${ci},${cj},${k}`, x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, dx: dx / l, dz: dz / l, len: l, wid: p.wid };
    });
    // people loading/unloading at docks: paths of [x, y, z] points, quay -> boat
    if (data.loaders.length) {
      this.workers.add(`${ci},${cj}`, data.loaders.map((l) => ({
        kind: l.kind,
        pts: l.pts.map(([gx, y, gz]) => { const w = toWorld(gx, gz); return [w[0], y, w[1]]; }),
      })));
    }
    // painted lamplight, seen from afar after dark
    const lampGlow = lampGlowMesh(data.lampsW);
    if (lampGlow) { this.scene.add(lampGlow); trackLampGroup(lampGlow, true); }
    const c = { ci, cj, meshes, beams, data, lampGlow, detail, coat, shown: true, box, walls: data.walls, near: 0, hidden: false };
    // built hidden if it's past the fog: at speed the city ahead is built out there, and shown until the next
    // cull its buildings stand as flat fog-coloured shapes against the sky, then vanish, then come back (a blink)
    if (this._fog && !this._inSight(c, false)) this._setShown(c, false);
    this.cells.set(k, c);
    this._wide = null;
  }

  // Build everything within radius immediately (used at start / after reset).
  buildAllNow(x, z) {
    this._fog = null; // (a jump: the last cull was somewhere else, so build all shown and let the next cull sort them)
    this.update(x, z, Infinity);
  }

  update(x, z, budgetMs = 6, vx = 0, vz = 0) {
    // where the boat will be shortly, in grid cells (fractional)
    let lx = vx * LEAD_T, lz = vz * LEAD_T;
    const ll = Math.hypot(lx, lz), cap = Math.max(LEAD_MAX, Math.hypot(vx, vz) * 2.4); // (the seaplane: ~260 m ahead)
    if (ll > cap) { lx *= cap / ll; lz *= cap / ll; }
    const [gx, gz] = toGrid(x, z), [hx, hz] = toGrid(x + lx, z + lz);
    const pc = [gx / S - 0.5, gz / S - 0.5], lc = [hx / S - 0.5, hz / S - 0.5];
    this._pc = pc; this._lc = lc;
    const ci = Math.round(lc[0]), cj = Math.round(lc[1]);
    const R = this.reach;
    if (ci !== this.center[0] || cj !== this.center[1]) {
      this.center = [ci, cj];
      // unload cells far from both the boat and where it's heading
      for (const [k, c] of this.cells) {
        if (this._gone(c.ci, c.cj)) {
          this._dispose(c);
          this.cells.delete(k);
          this._wide = null;
        }
      }
      // queue missing cells, nearest first; then cells to rebuild at another
      // level of detail (coming closer: more; going away: less, after the rest)
      const q = [], bi = Math.round(pc[0]), bj = Math.round(pc[1]);
      for (let a = Math.min(bi, ci) - R; a <= Math.max(bi, ci) + R; a++)
        for (let b = Math.min(bj, cj) - R; b <= Math.max(bj, cj) + R; b++) {
          if (this._off(a, b) > R + 0.5) continue;
          const c = this.cells.get(`${a},${b}`), want = this._want(a, b, c), d = Math.hypot(a - pc[0], b - pc[1]);
          if (!c) q.push([d, a, b]);
          else if (c.detail < want) q.push([d + 0.25, a, b]);
          else if (c.detail > want) q.push([d + 100, a, b]);
        }
      q.sort((p, r) => p[0] - r[0]);
      this.queue = q;
    }
    if (this.worker && budgetMs < Infinity) return this._stream();
    // a jump, or no worker: built here and now.
    // more time when something close by is still missing or plain: better a
    // slightly longer frame than a street popping in in front of the bow
    const urgent = this.queue.length && this.queue[0][0] < 2.2;
    const budget = urgent ? budgetMs * 2.4 : budgetMs;
    const t0 = performance.now();
    while (this.queue.length && performance.now() - t0 < budget) {
      const [, a, b] = this.queue.shift(), old = this.cells.get(`${a},${b}`), want = this._want(a, b, old);
      if (this._built(old, want)) continue;
      this._place(a, b, want, cellParts(a, b, want, this.paintOf(`${a},${b}`)));
    }
  }

  /** the worker's finished cells into the scene, and the next few asked for */
  _stream() {
    for (let n = 0; this.done.length && n < PLACED;) {
      const { a, b, detail, coat, cell } = this.done.shift(), k = `${a},${b}`, old = this.cells.get(k);
      this.asked.delete(k);
      if (this._built(old, this._want(a, b, old)) || this._gone(a, b)) continue; // (built meanwhile by a jump, or left behind)
      this._place(a, b, detail, cell, coat);
      if (!this._built(this.cells.get(k), this._want(a, b, this.cells.get(k)))) this.queue.push([0, a, b]); // (you came closer meanwhile, or painted)
      n++;
    }
    while (this.queue.length && this.asked.size < ASKED) {
      const [, a, b] = this.queue.shift(), k = `${a},${b}`, old = this.cells.get(k), detail = this._want(a, b, old);
      if (this.asked.has(k) || this._built(old, detail) || this._gone(a, b)) continue;
      this.asked.add(k);
      this.worker.postMessage({ seed: getSeed(), gen: this.gen, a, b, detail, coat: this.repainted.get(k) || 0, paint: this.paintOf(k) });
    }
  }

  /** how far (cells) cell (a, b) is from the stretch between the boat and where it's heading. (The whole stretch: a
   *  plane's lead runs ten cells ahead, and a circle round each end left a band of the plain far city between them) */
  _off(a, b) {
    const [x, z] = this._pc, dx = this._lc[0] - x, dz = this._lc[1] - z, L = dx * dx + dz * dz;
    const t = L ? Math.max(0, Math.min(1, ((a - x) * dx + (b - z) * dz) / L)) : 0;
    return Math.hypot(a - x - dx * t, b - z - dz * t);
  }

  /** is cell (a, b) too far to keep? */
  _gone(a, b) {
    return this._off(a, b) > this.reach + 1.5;
  }

  /** the detail cell (a, b) should have: full near the boat or where it's heading */
  _want(a, b, c) {
    const d = this._off(a, b);
    if (c && c.detail > 0 && d <= LOD_R + LOD_KEEP) return c.detail; // keep what it has
    return this._detailAt(d);
  }

  /** does cell c stand as it should: at this detail, and with its last coat of paint? */
  _built(c, detail) {
    return !!c && c.detail === detail && c.coat === (this.repainted.get(`${c.ci},${c.cj}`) || 0);
  }

  /** a house in cell k ('ci,cj') has been painted: build the cell again, ahead of the rest */
  repaint(k) {
    this.repainted.set(k, (this.repainted.get(k) || 0) + 1);
    this.queue.unshift([0, ...k.split(',').map(Number)]);
  }

  _setShown(c, on) {
    c.shown = on;
    for (const m of c.meshes) m.visible = on; // (lighthouse beams stay: they shine through fog)
  }

  /**
   * What each picture of a frame needs of the city, settled just before it's drawn (three.js calls these for the view
   * and for the water's mirror; the shadows come between). Blocks hidden behind nearer houses (skyline.js) are left out
   * of the view and the mirror, but still throw their shadows; small trim is left out of the shadows, and of the mirror
   * further off. Only the city's own blocks: never a boat, a player or anyone on a quay. Between pictures every block
   * is as cull() left it, for whatever else asks.
   */
  _drawOnlyWhatShows(scene, renderer) {
    const eye = new THREE.Vector3(), draw = (c, on, trim) => {
      for (const m of c.meshes) {
        m.visible = on && c.shown;
        m.geometry.drawRange.count = trim ? Infinity : m.userData.main;
      }
    };
    const all = (trim) => { for (const c of this.cells.values()) draw(c, true, trim); };
    // (what's to be drawn is listed before the shadows are, so what they change here doesn't touch the picture)
    const shadowsOf = (map) => {
      const render = map.render.bind(map);
      map.render = (lights, s, camera) => {
        if (!map.enabled || !lights.length || !(map.autoUpdate || map.needsUpdate)) return; // (the mirror uses the view's)
        all(false);
        render(lights, s, camera);
        all(true);
      };
      map.trimmed = true;
    };
    scene.onBeforeRender = (r, s, camera, target) => {
      if (!renderer.shadowMap.trimmed) shadowsOf(renderer.shadowMap); // (a new one after the graphics card was lost and found)
      if (target && target === this.mirror?.()) {
        // the mirror's eye is right below the view's, as far under the water as that is over it: the houses hide at least
        // as much from there, so whatever the view leaves out can be left out here too
        for (const c of this.cells.values()) draw(c, !c.hidden, c.near < MIRROR_TRIM);
        return;
      }
      eye.setFromMatrixPosition(camera.matrixWorld);
      // (from high up little is hidden; from under the water the houses' feet show beneath one another)
      if (this.hides && eye.y > 0 && eye.y < HIDE_UP) this.skyline.look(eye, this.cells.values(), (c, on) => { c.hidden = !on; });
      else for (const c of this.cells.values()) c.hidden = false;
      for (const c of this.cells.values()) draw(c, !c.hidden, true);
    };
    scene.onAfterRender = () => all(true);
  }

  /** hide cells lost in the fog (cam: camera position, fogFar: m where the fog is solid) */
  cull(cam, fogFar) {
    this._fog = { x: cam.x, z: cam.z, lim: fogFar + FOG_SLACK + S * 0.71 }; // (+ the cell's half diagonal)
    for (const c of this.cells.values()) {
      const on = this._inSight(c, c.shown);
      if (on !== c.shown) this._setShown(c, on);
    }
  }

  /** is cell c inside the fog, as of the last cull? (hidden only well past the edge, shown again inside it) */
  _inSight(c, shown) {
    const f = this._fog, [x, z] = toWorld((c.ci + 0.5) * S, (c.cj + 0.5) * S);
    const d = Math.hypot(x - f.x, z - f.z);
    return shown ? d < f.lim + 40 : d < f.lim;
  }

  get loading() {
    return this.queue.length + this.asked.size;
  }

  // Gather data from cells near a world point
  near(x, z, rangeCells, fn) {
    const [gx, gz] = toGrid(x, z);
    const ci = Math.floor(gx / S), cj = Math.floor(gz / S);
    for (let a = -rangeCells; a <= rangeCells; a++)
      for (let b = -rangeCells; b <= rangeCells; b++) {
        const c = this.cells.get(`${ci + a},${cj + b}`);
        if (c) fn(c.data, c);
      }
    // cells whose things spill over into this neighbourhood (big islands' piers)
    if (!this._wide) this._wide = [...this.cells.values()].filter((c) => c.data.reach);
    for (const c of this._wide) {
      const r = c.data.reach;
      const a = Math.abs(c.ci - ci), b = Math.abs(c.cj - cj);
      if (Math.max(a, b) > rangeCells && Math.max(a, b) <= rangeCells + r) fn(c.data, c);
    }
  }
}

