// The lions of St Mark: twelve winged bronze lions on stone plinths, hidden on
// the fondamenta within a kilometre or so of where each Venice starts. Pass
// close by one (16 m) and it's found: €25, a chime, and a tick in the trophy
// cabinet. Find all twelve for the gold-leaf paint and the golden lion flag in
// the paint shop. Each world seed hides its own twelve; what you've found is
// kept per seed.
//
// Placement is a pure function of the seed and the start (hash-ranked
// fondamenta sides, kept apart from each other, away from bridges and campi),
// so the same Venice always hides them in the same places.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { S, slab, toWorld, toGrid, SLAB_TOP } from '../world/layout.js';
import { fondamenta, bridgeOnEdge, campoSide, grandPiazzaAt, squeroSide } from '../world/cell.js';
import { hash, getSeed } from '../core/rng.js';
import { glowTexture } from '../environment/nightLights.js';

export const N_LIONS = 12;
const FIND_R = 16;
const STORE = 'acqua-lenta-lions-v1';
const NRM = [[-1, 0], [1, 0], [0, -1], [0, 1]];

/** where the twelve lions stand: [{ id, x, z, yaw }] in world space */
export function placeLions(startX, startZ) {
  const [gx, gz] = toGrid(startX, startZ);
  const c0 = Math.floor(gx / S), c1 = Math.floor(gz / S);
  const cand = [];
  for (let a = -11; a <= 11; a++)
    for (let b = -11; b <= 11; b++) {
      if (a * a + b * b > 121 || a * a + b * b < 4) continue;
      const ci = c0 + a, cj = c1 + b;
      const sl = slab(ci, cj);
      if (!sl || grandPiazzaAt(ci, cj)) continue;
      const cs = campoSide(ci, cj);
      for (let s = 0; s < 4; s++) {
        const side = sl.sides[s];
        if (!side.canal || s === cs || squeroSide(ci, cj, s)) continue;
        const dF = fondamenta(ci, cj, s);
        if (dF < 2) continue;
        cand.push({ ci, cj, s, dF, sl, score: hash(ci * 7 + s, cj, 9100) });
      }
    }
  cand.sort((p, q) => p.score - q.score);
  const out = [];
  for (const c of cand) {
    if (out.length >= N_LIONS) break;
    if (out.some((o) => Math.hypot(o.ci - c.ci, o.cj - c.cj) < 3.2)) continue;
    const { sl, s, ci, cj, dF } = c;
    const f = [0, 1, 2, 3].map((k) => fondamenta(ci, cj, k));
    const lo = s < 2 ? sl.z0 + f[2] + 4 : sl.x0 + f[0] + 4, hi = s < 2 ? sl.z1 - f[3] - 4 : sl.x1 - f[1] - 4;
    if (hi - lo < 6) continue;
    let u = lo + (hi - lo) * (0.25 + 0.5 * hash(ci, cj * 7 + s, 9101));
    const br = bridgeOnEdge(sl.sides[s].axis, sl.sides[s].i, sl.sides[s].j);
    if (br && Math.abs(u - br.along) < br.bw / 2 + 6) u = br.along + (u < br.along ? -1 : 1) * (br.bw / 2 + 6);
    if (u < lo || u > hi) continue;
    // against the house fronts, looking out over the canal
    const d = dF - 0.85;
    const g = s === 0 ? [sl.x0 + d, u] : s === 1 ? [sl.x1 - d, u] : s === 2 ? [u, sl.z0 + d] : [u, sl.z1 - d];
    const n = NRM[s];
    const [x, z] = toWorld(g[0], g[1]);
    const [x2, z2] = toWorld(g[0] + n[0], g[1] + n[1]);
    out.push({ id: `${ci},${cj},${s}`, ci, cj, x, z, yaw: Math.atan2(x2 - x, z2 - z) });
  }
  return out;
}

/** a winged lion of St Mark on a plinth, facing +z, base at y = 0 */
export function modelLion(b) {
  const stone = col('#e6dcc7'), bronze = col('#b08a3e'), dark = shade(bronze, 0.75), page = col('#f2ecd8');
  // the plinth: a moulded base, the die, a cornice
  b.box(-0.75, 0, -0.75, 0.75, 0.25, 0.75, shade(stone, 0.9));
  b.box(-0.6, 0.25, -0.6, 0.6, 1.35, 0.6, stone);
  b.box(-0.72, 1.35, -0.72, 0.72, 1.5, 0.72, shade(stone, 1.05));
  const y = 1.5;
  // body, striding: one forepaw raised onto the open book
  b.box(-0.24, y + 0.38, -0.55, 0.24, y + 0.78, 0.35, bronze);
  for (const [x, z, up] of [[-0.16, 0.25, 0.12], [0.16, 0.25, 0], [-0.16, -0.45, 0], [0.16, -0.45, 0]]) b.box(x - 0.07, y + up, z - 0.07, x + 0.07, y + 0.42, z + 0.07, dark);
  b.box(-0.27, y + 0.55, 0.25, 0.27, y + 1.05, 0.62, dark); // the mane
  b.box(-0.17, y + 0.62, 0.55, 0.17, y + 0.95, 0.82, bronze); // the face
  b.box(-0.08, y + 0.64, 0.8, 0.08, y + 0.78, 0.88, dark); // muzzle
  // the book (PAX TIBI MARCE): open, propped under the raised paw
  b.quad([-0.3, y + 0.05, 0.42], [0, y + 0.14, 0.42], [0, y + 0.14, 0.72], [-0.3, y + 0.05, 0.72], page, [0, 1, 0]);
  b.quad([0, y + 0.14, 0.42], [0.3, y + 0.05, 0.42], [0.3, y + 0.05, 0.72], [0, y + 0.14, 0.72], page, [0, 1, 0]);
  // the wings: swept up and back from the shoulders, feathered in steps
  for (const sg of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const z0 = 0.2 - k * 0.22, z1 = z0 - 0.3;
      const top = y + 1.55 - k * 0.12;
      b.quad([sg * 0.22, y + 0.75, z0], [sg * 0.3, top, z0 - 0.2], [sg * 0.33, top - 0.35, z1 - 0.15], [sg * 0.24, y + 0.72, z1], k % 2 ? bronze : dark, [sg, 0.2, 0]);
    }
  }
  // the tail, curling up
  b.rod([0, y + 0.6, -0.55], [0, y + 0.45, -0.85], 0.035, dark);
  b.rod([0, y + 0.45, -0.85], [0, y + 0.85, -1.0], 0.035, dark);
  b.box(-0.06, y + 0.82, -1.05, 0.06, y + 0.95, -0.95, dark);
}

export class Lions {
  /** hooks: { ui, audio, jobs, onFound(n), onAll() } */
  constructor(scene, material, hooks) {
    this.scene = scene;
    this.h = hooks;
    const b = new MeshBuilder(false);
    modelLion(b);
    this.geo = b.build();
    this.mat = material;
    this.group = new THREE.Group();
    scene.add(this.group);
    // a glint off the gilt now and then, to catch the eye of anyone passing
    this.glintMat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffe2a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.list = [];
    this.found = new Set();
    this.t = 0;
  }

  _load() {
    try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; }
  }

  /** hide this Venice's lions (call after the world is set up, with the start position) */
  setup(startX, startZ) {
    for (const l of this.list) this.group.remove(l.mesh);
    this.seedKey = getSeed().toString(16);
    this.found = new Set(this._load()[this.seedKey] || []);
    this.list = placeLions(startX, startZ).map((p) => {
      const mesh = new THREE.Mesh(this.geo, this.mat);
      mesh.castShadow = true;
      mesh.position.set(p.x, SLAB_TOP, p.z);
      mesh.rotation.y = p.yaw;
      const glint = new THREE.Sprite(this.glintMat.clone());
      glint.position.set(0, 3.2, 0.3);
      glint.scale.setScalar(0.01);
      mesh.add(glint);
      this.group.add(mesh);
      return { ...p, mesh, glint, phase: hash(p.ci, p.cj, 9102) * 6 };
    });
  }

  get count() {
    return this.found.size;
  }

  get total() {
    return this.list.length || N_LIONS;
  }

  /** every lion found in any Venice (for the paint shop's rewards) */
  get everFoundAll() {
    const all = this._load();
    return Object.values(all).some((ids) => ids.length >= N_LIONS) || !!all.__all;
  }

  /** a hint: how far and which way to the nearest one not yet found */
  hint(px, pz) {
    let best = null;
    for (const l of this.list) {
      if (this.found.has(l.id)) continue;
      const d = Math.hypot(l.x - px, l.z - pz);
      if (!best || d < best.d) best = { d, l };
    }
    if (!best) return null;
    // on the north-up map, north is +z and west is +x
    const ang = Math.atan2(best.l.x - px, best.l.z - pz);
    const dirs = ['north', 'north-west', 'west', 'south-west', 'south', 'south-east', 'east', 'north-east'];
    const k = Math.round(((ang + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
    return { d: best.d, dir: dirs[k] };
  }

  update(dt, player) {
    this.t += dt;
    for (const l of this.list) {
      const d = Math.hypot(l.x - player.x, l.z - player.z);
      const got = this.found.has(l.id);
      // the glint: unfound lions within 90 m catch the light every few seconds
      const ph = (this.t + l.phase) % 4.5;
      const s = !got && d < 90 && ph < 0.5 ? Math.sin((ph / 0.5) * Math.PI) * 1.6 : 0.01;
      l.glint.scale.setScalar(s);
      if (got || d > FIND_R) continue;
      this.found.add(l.id);
      const all = this._load();
      all[this.seedKey] = [...this.found];
      if (this.found.size >= this.list.length) all.__all = true;
      try { localStorage.setItem(STORE, JSON.stringify(all)); } catch { /* ignore */ }
      this.h.jobs.earn(25);
      this.h.audio.chime(3);
      const n = this.found.size, N = this.list.length;
      if (n >= N) {
        this.h.audio.fanfare(true);
        this.h.ui.toast(`🦁 All ${N} lions of St Mark found! The paint shop now has gold leaf and the golden lion flag`, 6000);
        if (this.h.onAll) this.h.onAll();
      } else this.h.ui.toast(`🦁 A lion of St Mark! ${n} of ${N} found · +€25`, 3200);
      if (this.h.onFound) this.h.onFound(n);
    }
  }
}
