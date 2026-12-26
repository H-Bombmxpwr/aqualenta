// How sounds reach you (src/audio/paths.js), in a made-up town: one square block of houses, 60 m a side, 14 m high,
// round the origin, and (for the echoes) a long wall.
import test from 'node:test';
import assert from 'node:assert/strict';
import { surveyNow, crossed, solve, echoes } from '../../src/audio/paths.js';

const box = (x, z, h) => { const ax = Math.abs(x) - h, az = Math.abs(z) - h; return Math.hypot(Math.max(ax, 0), Math.max(az, 0)) + Math.min(Math.max(ax, az), 0); };
const field = (sdf, top = 14) => ({ sdf, top: () => top, normal: (x, z) => { const e = 0.1, a = sdf(x + e, z) - sdf(x - e, z), b = sdf(x, z + e) - sdf(x, z - e), l = Math.hypot(a, b) || 1; return [a / l, b / l]; } });
const town = field((x, z) => box(x, z, 30));
const ear = (x, z, y = 1.5) => ({ x, y, z });

test('paths: over open water a sound comes straight, whole', () => {
  const L = ear(-60, -60), r = solve(town, L, ear(-60, 60), surveyNow(town, L.x, L.z).corners);
  assert.equal(r.via, 'direct');
  assert.equal(r.gain, 1);
  assert.ok(Math.abs(r.len - 120) < 1e-9);
});

test('paths: just round the corner it comes from the corner, longer, softer and duller', () => {
  const L = ear(-34, 0), S = ear(0, 36), r = solve(town, L, S, surveyNow(town, L.x, L.z).corners);
  assert.equal(r.via, 'corner');
  assert.ok(r.len > Math.hypot(34, 36) && r.gain < 1 && r.cut < 8000, JSON.stringify(r));
  assert.ok(r.x < -28 && r.z > 15, `it should seem to come from the corner's side: ${JSON.stringify(r)}`);
});

test('paths: ears and source right through a block lose the high notes', () => {
  const L = ear(-34, 0), S = ear(34, 0);
  assert.ok(crossed(town, L, S) > 40);
  const shut = solve(town, L, S, []); // (no way round found)
  assert.equal(shut.via, 'wall');
  assert.ok(shut.gain < 0.1 && shut.cut < 400, JSON.stringify(shut));
});

test('paths: from up in the air there is nothing in the way', () => {
  assert.equal(solve(town, ear(-34, 0, 60), ear(34, 0, 60), []).via, 'direct');
});

test('paths: a wall sends back an echo from the source\'s mirror image', () => {
  const wall = field((x) => 40 - x); // land from x = 40 on
  const L = ear(0, 0), S = ear(10, 20), e = echoes(wall, L, S, surveyNow(wall, 0, 0).rays);
  assert.equal(e.length, 1);
  assert.ok(Math.abs(e[0].x - 70) < 1 && Math.abs(e[0].z - 20) < 1, JSON.stringify(e));
  assert.ok(e[0].len > Math.hypot(10, 20));
});
