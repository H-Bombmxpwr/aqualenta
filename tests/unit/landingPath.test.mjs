// The automatic landing's planned way in: from anywhere, smooth all the way, and dead on the centreline at the end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planLanding, paceIn, timeIn, HeightHold } from '../../src/boats/landingPath.js';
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
const T = { x: 400, z: -900, h: 2.1 }, FAR_END = { x: 1900, z: -1700, h: 2.1 + Math.PI }, LIMIT = 14.5;
const PLANES = { fighter: { cruise: 206, top: 309 }, rocket: { cruise: 278, top: 571.9 } };
const starts = [];
for (let r = 100; r <= 6000; r += 590) for (let a = 0; a < 6.28; a += 0.5) for (let h = -3; h < 3.2; h += 0.9) starts.push({ x: T.x + Math.sin(a) * r, z: T.z + Math.cos(a) * r, h });

test('every way in ends on the centreline, headed down it, from at least 450 m out', () => {
  for (const V of Object.values(PLANES)) for (const A of starts) {
    const { way: P, end: E } = planLanding(A, [T, FAR_END], 150, V, LIMIT);
    for (const back of [0, 200, 449]) {
      const q = P.at(P.L - back), x = q.x - E.x, z = q.z - E.z;
      assert.ok(Math.abs(x * Math.cos(E.h) - z * Math.sin(E.h)) < 0.01, `off the line ${back} m out`);
      assert.ok(Math.abs(x * Math.sin(E.h) + z * Math.cos(E.h) + back) < 0.01, `not ${back} m out`);
      assert.ok(Math.abs(angle(q.h - E.h)) < 1e-6, `at an angle ${back} m out`);
    }
  }
});

test('it starts from your own pose, never jumps, and never turns tighter than 150 m', () => {
  for (const A of starts) {
    const { way: P } = planLanding(A, [T], 206, PLANES.fighter, LIMIT);
    let q = P.at(0);
    assert.ok(Math.hypot(q.x - A.x, q.z - A.z) < 1e-6 && Math.abs(angle(q.h - A.h)) < 1e-6);
    for (let s = 5; s < P.L; s += 5) {
      const n = P.at(s);
      assert.ok(Math.hypot(n.x - q.x, n.z - q.z) < 5.001, 'a jump');
      assert.ok(Math.abs(angle(n.h - q.h)) < 5 / 150 + 1e-6, 'too tight a turn');
      q = n;
    }
  }
});

test('it’s quick: 15 s from anywhere near, never faster than the plane goes, and at its landing speed at the end', () => {
  for (const V of Object.values(PLANES)) for (const v of [80, V.cruise, V.top]) {
    // called up 2 km ahead, lined up or a little across: always
    for (const h of [0, 0.5, -0.5]) for (const o of [0, 300]) {
      const { t } = planLanding({ x: 0, z: 0, h: 0 }, [{ x: o, z: 2000, h }], v, V, LIMIT);
      assert.ok(t <= 15, `${t.toFixed(1)} s to a carrier 2 km ahead at ${v} m/s`);
    }
    for (const A of starts) {
      const { way, speed, t } = planLanding(A, [T, FAR_END], v, V, LIMIT);
      let u = v, d = way.L, s = 0;
      for (const dt = 1 / 60; d > 0; s += dt) { u = paceIn(u, speed(d), dt); d -= u * dt; assert.ok(u <= V.top + 1e-6, 'faster than it goes'); }
      assert.ok(u < 84, `${u.toFixed(0)} m/s over the wire`);
      assert.ok(Math.abs(s - t) < 1, `the countdown said ${t.toFixed(1)} s, it took ${s.toFixed(1)}`);
    }
  }
});

test('the countdown: the time a steady speed takes, and longer when it has to slow down', () => {
  assert.ok(Math.abs(timeIn(1000, 100, () => 100, 20, 20) - 10) < 0.01);
  assert.ok(timeIn(4000, 200, (d) => Math.min(200, 80 + d * 0.07), 24, 26) > 20);
});
