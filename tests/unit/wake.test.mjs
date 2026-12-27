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

// how far each arm's middle is out from the hull's own middle line (m, + on the arm's own side), alongside the hull
const alongside = (w, b) => {
  const r = [], c = Math.cos(b.heading), s = Math.sin(b.heading);
  for (let i = 0; i < w.samples.length; i++) for (const strip of [0, 1]) {
    const v = (i * 4 + strip) * 2, x = (w.pos[v * 3] + w.pos[v * 3 + 3]) / 2 - b.x, z = (w.pos[v * 3 + 2] + w.pos[v * 3 + 5]) / 2 - b.z;
    if (Math.abs(x * s + z * c) < w.shape.L * 0.45) r.push([strip ? 1 : -1, (strip ? 1 : -1) * (x * c - z * s), x * s + z * c]);
  }
  return r;
};

test('skidding through a turn, the hull pushes its wave aside: it never shows through the boat', () => {
  for (const type of ['dinghy', 'runabout', 'taxi']) for (const way of [1, -1]) {
    const w = make(type), v = 16, b = boat(v);
    sail(w, b, 1);
    let seen = 0;
    for (let t = 0; t < 2; t += 1 / 60) { // turning at 0.8 rad/s, pointing 20° inside of the way it's going
      b.heading += (way * 0.8) / 60;
      const go = b.heading - way * 0.35 * Math.min(1, t * 2);
      b.vx = Math.sin(go) * v; b.vz = Math.cos(go) * v;
      b.x += b.vx / 60; b.z += b.vz / 60;
      w.update(1 / 60, b);
      for (const [, off, along] of alongside(w, b)) {
        seen++;
        const half = (w.shape.beam / 2) * (1 - Math.max(0, (along / w.shape.L - 0.15) / 0.35) ** 2);
        assert.ok(off > half * 0.98, `${type}: foam ${off.toFixed(2)} m out, inside the hull (${half.toFixed(2)} m), ${along.toFixed(1)} m along it`);
      }
    }
    assert.ok(seen > 100, 'some of the wake should lie alongside');
    // turning to its +x side, the outside is the -x one: that arm's the stronger and the wider
    const at = (strip) => { const i = (8 + strip) * 2; return [w.foam[i * 4], Math.hypot(w.pos[i * 3] - w.pos[i * 3 + 3], w.pos[i * 3 + 2] - w.pos[i * 3 + 5])]; };
    const [outer, inner] = way > 0 ? [at(0), at(1)] : [at(1), at(0)];
    assert.ok(outer[0] > inner[0] * 1.8 && outer[1] > inner[1] * 1.3, `${type}: the bigger wave should be on the outside: ${outer} against ${inner}`);
  }
});

test('stopped and backed away, the wash astern isn’t joined to the wash ahead through the hull', () => {
  const w = make('taxi'), b = boat(6);
  sail(w, b, 2);
  b.vz = -3;
  for (let t = 0; t < 1; t += 1 / 60) {
    sail(w, b, 1 / 60);
    for (let i = 0; i < w.samples.length - 1; i++) {
      const v = (i * 4 + 2) * 2, a = w.pos[v * 3 + 2] - b.z, c = w.pos[v * 3 + 26] - b.z; // (its two ends, along the hull)
      if (a * c < 0) assert.ok(w.foam[v * 4] < 0.01 && w.foam[v * 4 + 32] < 0.01, 'foam from one end of the boat to the other');
    }
  }
});

test('sailing straight, both sides are the same', () => {
  const w = make('taxi'), b = boat(8);
  sail(w, b, 3);
  const arms = [0, 1].map((s) => [1, 5, 9].map((i) => { const v = (i * 4 + s) * 2; return [w.foam[v * 4], Math.abs((w.pos[v * 3] + w.pos[v * 3 + 3]) / 2 - b.x)].map((n) => n.toFixed(3)); }));
  assert.deepEqual(arms[0], arms[1]);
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
