// Low-detail distant scenery, shown only when the fog is pushed back (around
// the giant islands, and up in the air): the city as blocks of simple houses with lanes between, their roofs in
// shades of terracotta, a bell tower here and there; and the
// giant islands as coarse terrain with a raised forest canopy and town roofs.
// Built in chunks of 8 x 8 cells, a chunk or two per frame. A hole is cut
// (in the shader) where the full-detail cells are, so the two never overlap.
import * as THREE from 'three';
import { hash } from '../core/rng.js';
import { S, slab } from './layout.js';
import { MeshBuilder, col, shade, shades } from './meshbuilder.js';
import { hugeNear, islandHeight, forestAt } from './islandLayout.js';
import { groundColour } from './islands.js';

const CH = 8; // cells per chunk side
const WALLS = shades(['#e2c9a0', '#d9a77f', '#e8d5b5', '#cf8f66', '#e6c08c', '#d4b28c']);
const ROOF = col('#b5624a'), CANOPY = col('#34502f'), CANOPY2 = col('#2c4530'), TOWN_ROOF = col('#b8664c');

export class FarLod {
  constructor(scene) {
    this.scene = scene;
    this.chunks = new Map();
    // two holes: round the boat and round the point ahead the detailed city is built about (world.js)
    this.uniforms = { uHoleC: { value: new THREE.Vector2() }, uHoleC2: { value: new THREE.Vector2() }, uHoleR: { value: 0 } };
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vFarXZ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFarXZ = (modelMatrix * vec4(position, 1.0)).xz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vFarXZ;\nuniform vec2 uHoleC;\nuniform vec2 uHoleC2;\nuniform float uHoleR;')
        .replace('void main() {', 'void main() {\n  if (distance(vFarXZ, uHoleC) < uHoleR || distance(vFarXZ, uHoleC2) < uHoleR) discard;');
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
   * gx, gz: the player in grid space; x, z in world space; holeR: radius (m) of
   * the full-detail area; far: how far to show (0 hides everything)
   */
  update(gx, gz, x, z, holeR, far, lead = null) {
    this.uniforms.uHoleC.value.set(x, z);
    this.uniforms.uHoleC2.value.set(...(lead || [x, z]));
    this.uniforms.uHoleR.value = holeR;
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

  _build(A, B) {
    const b = new MeshBuilder(true);
    for (let i = 0; i < CH; i++)
      for (let j = 0; j < CH; j++) {
        const ci = A * CH + i, cj = B * CH + j;
        const s = slab(ci, cj);
        if (s) {
          // a block of houses, 2 x 2 or 3 x 3 of them with lanes between, each its own height, wall and roof
          // shade (a little lower than the real thing): from the air, at the rocket plane's speed, it reads as the
          // city rather than a slab. Now and then a bell tower with a pointed roof
          const n = hash(ci, cj, 8803) < 0.5 ? 2 : 3, lane = 2.5, wx = (s.x1 - s.x0 - lane * (n - 1)) / n, wz = (s.z1 - s.z0 - lane * (n - 1)) / n;
          for (let u = 0; u < n; u++)
            for (let v = 0; v < n; v++) {
              const k = 8810 + u * 7 + v * 3, h = 8 + hash(ci, cj, k) * 13;
              const x0 = s.x0 + u * (wx + lane), z0 = s.z0 + v * (wz + lane);
              const wall = WALLS[Math.floor(hash(ci, cj, k + 1) * WALLS.length)];
              b.box(x0 + 0.6, 0, z0 + 0.6, x0 + wx - 0.6, h, z0 + wz - 0.6, wall, { top: shade(ROOF, 0.85 + hash(ci, cj, k + 2) * 0.3) });
            }
          if (hash(ci, cj, 8802) < 0.1) {
            const tx = s.x0 + wx * 0.5, tz = s.z0 + wz * 0.5, H = 34 + hash(ci, cj, 8804) * 18, w = 2.6, T = col('#a8553f');
            b.box(tx - w, 0, tz - w, tx + w, H, tz + w, WALLS[Math.floor(hash(ci, cj, 8805) * WALLS.length)]);
            for (const [ax, az, bx, bz] of [[-w, -w, w, -w], [w, -w, w, w], [w, w, -w, w], [-w, w, -w, -w]])
              b.tri([tx + ax, H, tz + az], [tx + bx, H, tz + bz], [tx, H + 9, tz], T, [(ax + bx) / 2, 2, (az + bz) / 2]);
          }
          continue;
        }
        const mx = (ci + 0.5) * S, mz = (cj + 0.5) * S;
        for (const isl of hugeNear(mx, mz)) {
          if (Math.hypot(mx - isl.cx, mz - isl.cz) > isl.R * 1.12 + S) continue;
          this._terrain(b, isl, ci, cj);
        }
      }
    if (b.empty) return { mesh: null };
    const mesh = new THREE.Mesh(b.build(), this.mat);
    mesh.matrixAutoUpdate = false;
    this.scene.add(mesh);
    return { mesh };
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
        if (y > 0.9) {
          if (isl.towns.some((T) => Math.hypot(x - T.x, z - T.z) < T.r * 0.95)) { y += 9; kind = 2; }
          else if (forestAt(isl, x, z, y) > 0.5) { y += 11; kind = 1; }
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
  }
}
