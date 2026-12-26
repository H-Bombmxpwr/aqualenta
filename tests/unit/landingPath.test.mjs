// The automatic landing's planned way in: from anywhere, smooth all the way, and dead on the centreline at the end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planLanding, timeIn, HeightHold } from '../../src/boats/landingPath.js';
import { setSeed } from '../../src/core/rng.js';
import { resetLayoutCache, toGrid, toWorld } from '../../src/world/layout.js';
import { resetRegions } from '../../src/world/regions/index.js';
import { hugeNear, islandHeight } from '../../src/world/islandLayout.js';

test('over a giant island’s mountains the planes ride smoothly, well clear of them', () => {
  setSeed(0x715b8c74); resetLayoutCache(); resetRegions();
  let isl = null;
  for (let r = 0; r < 12 && !isl; r++) for (let a = -r; a <= r && !isl; a++) for (let b = -r; b <= r && !isl; b++) isl = hugeNear(a * 5000, b * 5000)[0];
  const [cx, cz] = toWorld(isl.cx, isl.cz), ground = (x, z) => Math.max(0, islandHeight(isl, ...toGrid(x, z)));
  let peak = 0;
  for (const v of [206, 309, 278, 572]) for (let h = 0; h < 6.2; h += 0.52) {
    // straight across it, 6 km out to 6 km past, at the game's step
    const H = new HeightHold(), dx = Math.sin(h), dz = Math.cos(h), dt = 1 / 60;
    let alt = 160, climb = 0, turns = 0, way = 0;
    for (let s = -6000; s < 6000; s += v * dt) {
      const x = cx + dx * s, z = cz + dz * s, under = (d) => ground(x + dx * d, z + dz * d), was = climb;
      climb = H.climb(dt, Math.max(160, H.look(dt, under, v) + 60) - alt, climb);
      alt += climb * dt;
      peak = Math.max(peak, ground(x, z));
      assert.ok(alt > ground(x, z) + 25, `${Math.round(alt - ground(x, z))} m over the ground at ${v} m/s, heading ${h.toFixed(1)}`);
      assert.ok(Math.abs(climb - was) <= 14 * dt + 1e-9, 'a jolt');
      if (Math.abs(climb) > 3 && Math.sign(climb) !== way) { way = Math.sign(climb); turns++; }
    }
    assert.ok(turns <= 5, `up and down ${turns} times at ${v} m/s, heading ${h.toFixed(1)}`);
  }
  assert.ok(peak > 150, `only ${Math.round(peak)} m high: nothing to climb`);
});

const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const T = { x: 400, z: -900, h: 2.1 }, R = 400, FINAL = 1500, LEAST = 1000;
const starts = [];
for (let r = 100; r <= 9000; r += 890) for (let a = 0; a < 6.28; a += 0.5) for (let h = -3; h < 3.2; h += 0.7) starts.push({ x: T.x + Math.sin(a) * r, z: T.z + Math.cos(a) * r, h });

test('every way in ends on the centreline, headed down it, from at least 1 km out', () => {
  for (const A of starts) {
    const P = planLanding(A, T, R, FINAL, LEAST);
    for (const back of [0, 300, 600, LEAST - 1]) {
      const q = P.at(P.L - back), x = q.x - T.x, z = q.z - T.z;
      assert.ok(Math.abs(x * Math.cos(T.h) - z * Math.sin(T.h)) < 0.01, `off the line ${back} m out`);
      assert.ok(Math.abs(x * Math.sin(T.h) + z * Math.cos(T.h) + back) < 0.01, `not ${back} m out`);
      assert.ok(Math.abs(angle(q.h - T.h)) < 1e-6, `at an angle ${back} m out`);
    }
  }
});

test('it starts from your own pose, never jumps, and never turns tighter than it may', () => {
  for (const A of starts) {
    const P = planLanding(A, T, R, FINAL, LEAST);
    let q = P.at(0);
    assert.ok(Math.hypot(q.x - A.x, q.z - A.z) < 1e-6 && Math.abs(angle(q.h - A.h)) < 1e-6);
    for (let s = 5; s < P.L; s += 5) {
      const n = P.at(s);
      assert.ok(Math.hypot(n.x - q.x, n.z - q.z) < 5.001, 'a jump');
      assert.ok(Math.abs(angle(n.h - q.h)) < 5 / R + 1e-6, 'too tight a turn');
      q = n;
    }
  }
});

test('it stays close: never much further than going right round', () => {
  for (const A of starts) {
    const d = Math.hypot(A.x - T.x, A.z - T.z);
    assert.ok(planLanding(A, T, R, FINAL, LEAST).L < d + 2 * FINAL + 4 * Math.PI * R);
  }
});

test('the countdown: the time a steady speed takes, and longer when it has to slow down', () => {
  assert.ok(Math.abs(timeIn(1000, 100, () => 100, 20, 20) - 10) < 0.01);
  assert.ok(timeIn(4000, 200, (d) => Math.min(200, 80 + d * 0.07), 24, 26) > 20);
});
