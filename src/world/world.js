// Streams grid cells in and out around the player, building their merged
// geometry within a per-frame time budget so driving never hitches.
import * as THREE from 'three';
import { S, toGrid, toWorld } from './layout.js';
import { buildCell } from './cell.js';
import { makeFacadeTexture } from './textures.js';
import { modelGondola, modelSkiff } from '../boats/models.js';

export class World {
  constructor(scene, renderer) {
    this.scene = scene;
    this.cells = new Map();
    this.radius = 5;
    this.quality = 2;
    this.shadows = true;
    const tex = makeFacadeTexture(renderer);
    this.mats = {
      facade: new THREE.MeshLambertMaterial({ map: tex, vertexColors: true }),
      plain: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
      glow: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.2, 1.8, 1.3) }),
    };
    this.center = [Infinity, Infinity];
    this.queue = [];
  }

  setQuality(q, radius, shadows) {
    const changed = q !== this.quality;
    this.quality = q;
    this.radius = radius;
    this.shadows = shadows;
    for (const c of this.cells.values()) for (const m of c.meshes) { m.castShadow = shadows; m.receiveShadow = shadows; }
    if (changed) this.reset();
  }

  reset() {
    for (const c of this.cells.values()) this._dispose(c);
    this.cells.clear();
    this.center = [Infinity, Infinity];
    this.queue = [];
  }

  _dispose(c) {
    for (const m of c.meshes) {
      this.scene.remove(m);
      m.geometry.dispose();
    }
  }

  _build(ci, cj) {
    const data = buildCell(ci, cj, this.quality);
    // moored boats are baked into the cell's plain geometry
    for (const mb of data.moored) {
      const yaw = Math.atan2(mb.dir[0], mb.dir[1]);
      data.plain.setPlacement(mb.g[0], 0, mb.g[1], yaw);
      if (mb.type === 'gondola') modelGondola(data.plain, { covered: true });
      else modelSkiff(data.plain);
      data.plain.clearPlacement();
    }
    const meshes = [];
    for (const [key, b] of [['facade', data.facade], ['plain', data.plain], ['glow', data.glow]]) {
      if (b.empty) continue;
      const m = new THREE.Mesh(b.build(), this.mats[key]);
      m.castShadow = this.shadows && key !== 'glow';
      m.receiveShadow = this.shadows && key !== 'glow';
      m.matrixAutoUpdate = false;
      this.scene.add(m);
      meshes.push(m);
    }
    // world-space helpers for gameplay
    data.obstaclesW = data.obstacles.map((o) => {
      const w = toWorld(o.g[0], o.g[1]);
      return { x: w[0], z: w[1], r: o.r };
    });
    data.pigeonSpotsW = data.pigeonSpots.map((p) => {
      const w = toWorld(p.g[0], p.g[1]);
      return { x: w[0], z: w[1], y: p.y };
    });
    return { ci, cj, meshes, data };
  }

  // Build everything within radius immediately (used at start / after reset).
  buildAllNow(x, z) {
    this.update(x, z, Infinity);
  }

  update(x, z, budgetMs = 6) {
    const [gx, gz] = toGrid(x, z);
    const ci = Math.floor(gx / S), cj = Math.floor(gz / S);
    const R = this.radius;
    if (ci !== this.center[0] || cj !== this.center[1]) {
      this.center = [ci, cj];
      // unload far cells
      for (const [k, c] of this.cells) {
        if (Math.hypot(c.ci - ci, c.cj - cj) > R + 1.5) {
          this._dispose(c);
          this.cells.delete(k);
        }
      }
      // queue missing cells, nearest first
      const q = [];
      for (let a = -R; a <= R; a++)
        for (let b = -R; b <= R; b++) {
          const d = Math.hypot(a, b);
          if (d > R + 0.5) continue;
          const k = `${ci + a},${cj + b}`;
          if (!this.cells.has(k)) q.push([d, ci + a, cj + b]);
        }
      q.sort((p, r) => p[0] - r[0]);
      this.queue = q;
    }
    const t0 = performance.now();
    while (this.queue.length && performance.now() - t0 < budgetMs) {
      const [, a, b] = this.queue.shift();
      const k = `${a},${b}`;
      if (this.cells.has(k)) continue;
      this.cells.set(k, this._build(a, b));
    }
  }

  get loading() {
    return this.queue.length;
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
  }
}

