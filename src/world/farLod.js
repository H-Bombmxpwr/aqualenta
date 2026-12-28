// Low-detail distant scenery, shown only when the fog is pushed back (around
// the giant islands, and up in the air): the city as blocks of simple houses with lanes between, their roofs in
// shades of terracotta, a bell tower here and there; and the
// islands as coarse terrain, the giants with a raised forest canopy and town roofs.
// Built in chunks of 8 x 8 cells, a chunk or two per frame. The shader drops it cell by cell wherever a
// full-detail cell stands (the mask below), so the two never overlap and never leave a gap.
import * as THREE from 'three';
import { hash, vnoise } from '../core/rng.js';
import { S, slab } from './layout.js';
import { MeshBuilder, col, shade, shades } from './meshbuilder.js';
import { islandsNear, islandHeight, forestAt } from './islandLayout.js';
import { groundColour } from './islands.js';
import { districtAt } from './districts/index.js';
import { regionLand, regionsNear, regionStyle } from './regions/index.js';

const CH = 8; // cells per chunk side
const WALLS = shades(['#e2c9a0', '#d9a77f', '#e8d5b5', '#cf8f66', '#e6c08c', '#d4b28c']);
const ROOF = col('#b5624a'), CANOPY = col('#34502f'), CANOPY2 = col('#2c4530'), TOWN_ROOF = col('#b8664c');
// a region's land seen from afar: broad patches of field in the islands' colours, a sandy shore, its works stone
const FIELDS = [col('#cdb56a'), col('#8c9f4e'), col('#7d8f45'), col('#97a068')], SHORE = col('#dcc89c'), WORKS = col('#b3ab9c');
// the cells round the boat the full-detail city may have built, as a mask (one texel a cell): the far scenery
// gives way exactly where a detailed cell stands, cell by cell. (It used to cut round holes, which left rings of
// bare ground and water wherever the circle and the square cells inside it didn't meet, as up in a plane.)
const MASK_N = 64;

export class FarLod {
  constructor(scene) {
    this.scene = scene;
    this.chunks = new Map();
    this.mask = new Uint8Array(MASK_N * MASK_N);
    const tex = new THREE.DataTexture(this.mask, MASK_N, MASK_N, THREE.RedFormat, THREE.UnsignedByteType);
    tex.magFilter = tex.minFilter = THREE.NearestFilter;
    this.maskTex = tex;
    this.uniforms = { uMask: { value: tex }, uMaskO: { value: new THREE.Vector2() } };
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aCell;\nvarying vec2 vCell;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCell = aCell;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec2 vCell;\nuniform sampler2D uMask;\nuniform vec2 uMaskO;`)
        .replace('void main() {', `void main() {
  vec2 mc = (floor(vCell + 0.5) - uMaskO + 0.5) / ${MASK_N}.0;
  if (mc.x > 0.0 && mc.x < 1.0 && mc.y > 0.0 && mc.y < 1.0 && texture2D(uMask, mc).r > 0.5) discard;`);
    };
  }

  reset() {
    for (const c of this.chunks.values()) this._dispose(c);
    this.chunks.clear();
  }

  _dispose(c) {
    if (c.mesh) {
      this.scene.remove(c.mesh);
      c.mesh.geometry.dispose();
    }
  }

  /**
   * gx, gz: the player in grid space; far: how far to show (0 hides everything); cells: the full-detail
   * city's cells (world.js), which the far scenery gives way to
   */
  update(gx, gz, far, cells) {
    if (far > 0) this._mask(gx, gz, cells);
    const want = new Set();
    if (far > 0) {
      const I = Math.floor(gx / (CH * S)), J = Math.floor(gz / (CH * S));
      const r = Math.ceil(far / (CH * S)) + 1;
      for (let a = -r; a <= r; a++)
        for (let b = -r; b <= r; b++) {
          const cx = (I + a + 0.5) * CH * S, cz = (J + b + 0.5) * CH * S;
          if (Math.hypot(cx - gx, cz - gz) < far + CH * S * 0.75) want.add(`${I + a},${J + b}`);
        }
    }
    for (const [k, c] of this.chunks) if (!want.has(k)) { this._dispose(c); this.chunks.delete(k); }
    // build the nearest missing chunk (a little each frame)
    let best = null, bd = Infinity;
    for (const k of want) {
      if (this.chunks.has(k)) continue;
      const [a, b] = k.split(',').map(Number);
      const d = Math.hypot((a + 0.5) * CH * S - gx, (b + 0.5) * CH * S - gz);
      if (d < bd) { bd = d; best = [a, b, k]; }
    }
    if (best) this.chunks.set(best[2], this._build(best[0], best[1]));
  }

  /** mark the detailed cells round (gx, gz) in the mask (sent to the GPU only when it changes) */
  _mask(gx, gz, cells) {
    const i0 = Math.floor(gx / S) - MASK_N / 2, j0 = Math.floor(gz / S) - MASK_N / 2;
    const m = this._next || (this._next = new Uint8Array(MASK_N * MASK_N));
    m.fill(0);
    for (const c of cells.values()) {
      const u = c.ci - i0, v = c.cj - j0;
      if (c.shown !== false && u >= 0 && v >= 0 && u < MASK_N && v < MASK_N) m[v * MASK_N + u] = 255;
    }
    const O = this.uniforms.uMaskO.value;
    if (O.x === i0 && O.y === j0 && m.every((b, k) => b === this.mask[k])) return;
    this.mask.set(m);
    O.set(i0, j0);
    this.maskTex.needsUpdate = true;
  }

  _build(A, B) {
    const b = new MeshBuilder(true), runs = []; // (runs: where each cell's vertices start, to tag them with it)
    for (let i = 0; i < CH; i++)
      for (let j = 0; j < CH; j++) {
        const ci = A * CH + i, cj = B * CH + j;
        runs.push([b.pos.length / 3, ci, cj]);
        const s = slab(ci, cj);
        if (s) {
          // a block of houses, 2 x 2 or 3 x 3 of them with lanes between, each its own height, wall and roof
          // shade (a little lower than the real thing): from the air, at a plane's speed, it reads as the
          // city rather than a slab. Now and then a bell tower with a pointed roof
          const { walls, roof } = regionStyle(ci, cj) ? { walls: WALLS, roof: ROOF } : districtAt(ci, cj).K.far;
          const n = hash(ci, cj, 8803) < 0.5 ? 2 : 3, lane = 2.5, wx = (s.x1 - s.x0 - lane * (n - 1)) / n, wz = (s.z1 - s.z0 - lane * (n - 1)) / n;
          for (let u = 0; u < n; u++)
            for (let v = 0; v < n; v++) {
              const k = 8810 + u * 7 + v * 3, h = 8 + hash(ci, cj, k) * 13;
              const x0 = s.x0 + u * (wx + lane), z0 = s.z0 + v * (wz + lane);
              const wall = walls[Math.floor(hash(ci, cj, k + 1) * walls.length)];
              b.box(x0 + 0.6, 0, z0 + 0.6, x0 + wx - 0.6, h, z0 + wz - 0.6, wall, { top: shade(roof, 0.85 + hash(ci, cj, k + 2) * 0.3) });
            }
          if (hash(ci, cj, 8802) < 0.1) {
            const tx = s.x0 + wx * 0.5, tz = s.z0 + wz * 0.5, H = 34 + hash(ci, cj, 8804) * 18, w = 2.6, T = col('#a8553f');
            b.box(tx - w, 0, tz - w, tx + w, H, tz + w, walls[Math.floor(hash(ci, cj, 8805) * walls.length)]);
            for (const [ax, az, bx, bz] of [[-w, -w, w, -w], [w, -w, w, w], [w, w, -w, w], [-w, w, -w, -w]])
              b.tri([tx + ax, H, tz + az], [tx + bx, H, tz + bz], [tx, H + 9, tz], T, [(ax + bx) / 2, 2, (az + bz) / 2]);
          }
          continue;
        }
        const mx = (ci + 0.5) * S, mz = (cj + 0.5) * S;
        // every island, the ordinary ones too: they were left to the detailed cells alone, so from the air they
        // only came into being close by, cut off square at the edge of the detail
        for (const isl of islandsNear(mx, mz, 1)) {
          if (Math.hypot(mx - isl.cx, mz - isl.cz) > isl.R * 1.12 + S) continue;
          this._terrain(b, isl, ci, cj);
        }
        // and the regions' own land (the river locks' farmland, the towns, the works), as plain ground
        if (regionsNear(mx, mz, S).length) this._regionGround(b, ci, cj);
      }
    if (b.empty) return { mesh: null };
    // every vertex knows its cell, so the shader can drop it where the detailed city stands
    const geo = b.build(), nv = b.pos.length / 3, cell = new Float32Array(nv * 2);
    runs.forEach(([v0, ci, cj], k) => {
      const v1 = k + 1 < runs.length ? runs[k + 1][0] : nv;
      for (let v = v0; v < v1; v++) { cell[v * 2] = ci; cell[v * 2 + 1] = cj; }
    });
    geo.setAttribute('aCell', new THREE.BufferAttribute(cell, 2));
    const mesh = new THREE.Mesh(geo, this.mat);
    mesh.matrixAutoUpdate = false;
    this.scene.add(mesh);
    return { mesh };
  }

  // a region's land for one cell, flat and plain at this distance: fields on its land, stone on its works (quays,
  // dikes, walls), sloping down under the water at the shore, as coarse as the islands' (3 x 3 quads)
  _regionGround(b, ci, cj) {
    const n = 3, st = S / n, x0 = ci * S, z0 = cj * S, V = [];
    let land = false;
    for (let a = 0; a <= n; a++) {
      V.push([]);
      for (let c = 0; c <= n; c++) {
        const x = x0 + a * st, z = z0 + c * st, k = regionLand(x, z);
        if (k) land = true;
        V[a].push([x, k ? 0.9 : -1.5, z, k]);
      }
    }
    if (!land) return;
    for (let a = 0; a < n; a++)
      for (let c = 0; c < n; c++) {
        const p = V[a][c], q = V[a + 1][c], r = V[a + 1][c + 1], u = V[a][c + 1], ks = [p[3], q[3], r[3], u[3]];
        if (!ks.some(Boolean)) continue;
        // one colour a quad: works, the shore (a corner in the water), or the field this patch falls in
        const mx = (p[0] + r[0]) / 2, mz = (p[2] + r[2]) / 2, f = (vnoise(mx / 110, mz / 110, 9541) + 1) / 2;
        const k = ks.includes(2) ? WORKS : !ks.every(Boolean) ? SHORE : FIELDS[Math.min(3, Math.floor(f * 4))];
        b.tri(p, u, r, k, [0, 1, 0]);
        b.tri(p, r, q, k, [0, 1, 0]);
      }
  }
  // coarse island terrain for one cell: 3 x 3 quads, with the forest canopy and
  // the towns' roofs raised as a surface over the ground
  _terrain(b, isl, ci, cj) {
    const n = 3, st = S / n, x0 = ci * S, z0 = cj * S;
    const V = [];
    let land = false;
    for (let a = 0; a <= n; a++) {
      V.push([]);
      for (let c = 0; c <= n; c++) {
        const x = x0 + a * st, z = z0 + c * st;
        let y = islandHeight(isl, x, z);
        let kind = 0;
        if (y > 0.9 && isl.kind === 'huge') { // (the giants' towns and forests, raised as a surface)
          if (isl.towns.some((T) => Math.hypot(x - T.x, z - T.z) < T.r * 0.95)) { y += 9; kind = 2; }
          else if (forestAt(isl, x, z, y) > 0.5 && Math.abs(islandHeight(isl, x + 2, z) - y) + Math.abs(islandHeight(isl, x, z + 2) - y) <= 3.4) { y += 11; kind = 1; } // (none on the cliffs: giantIslands.js)
        }
        if (y > -1.2) land = true;
        V[a].push([x, y - 0.6, z, kind]);
      }
    }
    if (!land) return;
    const colour = (p, q, r) => {
      const k = Math.max(p[3], q[3], r[3]);
      if (k === 2) return TOWN_ROOF;
      if (k === 1) return (p[0] + p[2]) % 3 < 1.5 ? CANOPY : CANOPY2;
      return groundColour(isl, p, q, r);
    };
    for (let a = 0; a < n; a++)
      for (let c = 0; c < n; c++) {
        const p = V[a][c], q = V[a + 1][c], r = V[a + 1][c + 1], u = V[a][c + 1];
        if (Math.max(p[1], q[1], r[1], u[1]) < -1.5) continue;
        b.tri(p, u, r, colour(p, u, r), [0, 1, 0]);
        b.tri(p, r, q, colour(p, r, q), [0, 1, 0]);
      }
    // the land has sides at the cell's edges, down past the ground under a forest or roofs: where the next cell is a
    // detailed one, lying lower, the sky would show in between
    const side = (p, q, nx, nz) => {
      if (Math.max(p[1], q[1]) < -1.5) return;
      const k = Math.max(p[3], q[3]), foot = ([x, y, z, r]) => [x, y - (r ? 16 : 5), z];
      b.quad(p, q, foot(q), foot(p), k ? shade(k === 2 ? TOWN_ROOF : CANOPY2, 0.85) : groundColour(isl, p, q, foot(q)), [nx, 0, nz]);
    };
    for (let a = 0; a < n; a++) {
      side(V[a][0], V[a + 1][0], 0, -1); side(V[a][n], V[a + 1][n], 0, 1);
      side(V[0][a], V[0][a + 1], -1, 0); side(V[n][a], V[n][a + 1], 1, 0);
    }
  }
}
