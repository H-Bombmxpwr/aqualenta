// Wakes: each starts at its boat, never reaches back to where the boat was before it was moved, and is as big as the
// boat that made it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { setSeed } from '../../src/core/rng.js';
import { resetLayoutCache, sdfWorld } from '../../src/world/layout.js';
import { resetRegions } from '../../src/world/regions/index.js';
import { Wake, wakeFor, wakeTan } from '../../src/boats/wake.js';
import { PLAYER_BOATS } from '../../src/boats/playerBoats.js';

setSeed(0x715b8c74); resetLayoutCache(); resetRegions();

const [X, Z] = (() => {
  for (let x = 0; x < 4000; x += 50) for (let z = 0; z < 4000; z += 50) if (sdfWorld(x, z) > 40) return [x, z];
  throw new Error('no open water');
})();
const sail = (w, b, s, k = 1) => { for (let t = 0; t < s; t += 1 / 60) { b.x += b.vx / 60; b.z += b.vz / 60; w.update(1 / 60, b, k); } };
const boat = (v) => ({ x: X, z: Z, heading: 0, vx: 0, vz: v });
/** the foam that shows: [x, z] of every corner of it with any strength */
const foam = (w) => {
  const n = w.mesh.geometry.drawRange.count ? w.samples.length * 8 : 0, r = [];
  for (let i = 0; i < n; i++) if (w.foam[i * 4] > 0.001) r.push([w.pos[i * 3], w.pos[i * 3 + 2]]);
  return r;
};
const make = (type) => new Wake(new THREE.Scene(), wakeFor(PLAYER_BOATS[type]));

test('a wake starts at the boat and trails behind it', () => {
  const w = make('taxi'), b = boat(8);
  sail(w, b, 4);
  const zs = foam(w).map(([, z]) => z);
  assert.ok(Math.max(...zs) > b.z - 5 && Math.max(...zs) < b.z + 4.5, 'it should start along the hull');
  assert.ok(Math.min(...zs) < b.z - 20, 'and trail out behind');
});

test('moved somewhere else, or changed for another boat, it leaves nothing where it was', () => {
  const w = make('taxi'), b = boat(8);
  sail(w, b, 4);
  b.x += 300;
  sail(w, b, 1);
  assert.ok(foam(w).length && foam(w).every(([x]) => Math.abs(x - b.x) < 30), 'no foam back where it came from');
  w.configure(wakeFor(PLAYER_BOATS.barge));
  assert.equal(w.mesh.geometry.drawRange.count, 0, 'a new boat starts with clean water behind it, at once');
});

test('taken off and set down again, the two stretches aren’t joined', () => {
  const w = make('seaplane'), b = boat(10);
  sail(w, b, 1);
  const up = b.z;
  sail(w, b, 1.5, 0);
  const down = b.z;
  sail(w, b, 1);
  // (between them, only faint slack: nothing with strength in the gap)
  assert.ok(foam(w).every(([, z]) => z < up + 5 || z > down - 6), 'no foam where it was in the air');
});

test('a wake is the size of its boat', () => {
  const wide = (type, v) => { const w = make(type), b = boat(v); sail(w, b, w.shape.life); const xs = foam(w).map(([x]) => x); return Math.max(...xs) - Math.min(...xs); };
  const sizes = [['skiff', 6], ['taxi', 6], ['vaporetto', 6], ['barge', 6]].map(([t, v]) => wide(t, v));
  for (let i = 1; i < sizes.length; i++) assert.ok(sizes[i] > sizes[i - 1] * 1.2, `each bigger boat, a wider wake: ${sizes.map((s) => s.toFixed(1))}`);
  for (const [t, s] of Object.entries(PLAYER_BOATS)) {
    const { beam, life, size } = wakeFor(s);
    assert.ok(beam > 0 && life >= 3.6 && life <= 34 && size > 0, `${t} should have a wake its own size`);
  }
  assert.ok(wakeTan(7, 40) < wakeTan(7, 6) && wakeTan(200, 6) === 0.3, 'a fast boat outruns its V; a ship’s is wide');
});
