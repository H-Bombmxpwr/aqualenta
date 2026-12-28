// The "Next" line: one thing at a time, and an arrow only when there's somewhere to point; and the Lion Quay, where
// every voyage starts, standing in open water clear of the city in every world.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sdfWorld, findStart } from '../../src/world/layout.js'; // (first: the world's modules import each other in a ring)
import { setSeed } from '../../src/core/rng.js';
import { nextLine } from '../../src/ui/nextLine.js';
import { quaySite } from '../../src/missions/lions/quay.js';

const lion = { name: 'Beach lion', at: null };
const at = { x: 5, z: 9 };

test('a lion to look for: no arrow till there’s a clue, a circle to head for, then a line to follow', () => {
  assert.deepEqual([nextLine({ lion }).title, nextLine({ lion }).at], ['Next: find the beach lion', null]);
  const circle = nextLine({ lion: { ...lion, at } }), pin = nextLine({ lion: { ...lion, at, pin: true } });
  assert.match(circle.sub, /circle on your map/);
  assert.equal(!!circle.route, false);
  assert.match(nextLine({ lion: { ...lion, at, inside: true } }).sub, /column of light/);
  assert.equal(pin.route, true);
});

test('what comes first: the fruit boat’s café, the first voyage, then the lion; nothing over a job’s own panel', () => {
  const voyage = { title: 'Drive out', sub: 'W', at: null, n: 1, of: 5 }, market = { ...at, label: 'A café' };
  assert.equal(nextLine({ market, voyage, lion, busy: true, hidden: true }).title, 'A café');
  assert.equal(nextLine({ voyage, lion, busy: true }).step, '1 of 5');
  assert.equal(nextLine({ lion, busy: true }), null);
  assert.equal(nextLine({ voyage, lion, hidden: true }), null, 'put away');
  assert.equal(nextLine({ lion: null }), null, 'every lion found');
});

test('the Lion Quay: in open water, near where the world starts, in every world', () => {
  for (const seed of [0x715b8c74, 1, 2, 3, 77, 0xe6d5c492, 0xffffffff, 123456]) {
    setSeed(seed);
    const q = quaySite(), s = findStart();
    assert.ok(q, `none in world ${seed}`);
    assert.ok(sdfWorld(q.x, q.z) >= 40);
    assert.ok(Math.hypot(q.x - s.x, q.z - s.z) < 1500, `${Math.hypot(q.x - s.x, q.z - s.z)} m off in world ${seed}`);
    assert.equal(quaySite(), q, 'the same one, asked again');
  }
});
