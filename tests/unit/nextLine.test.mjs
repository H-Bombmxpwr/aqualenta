// The "Next" line: one thing at a time, and an arrow only when there's somewhere to point; and the Lion Quay, where
// every voyage starts, standing in open water clear of the city in every world.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sdfWorld, findStart } from '../../src/world/layout.js'; // (first: the world's modules import each other in a ring)
import { setSeed } from '../../src/core/rng.js';
import { nextLine } from '../../src/ui/nextLine.js';
import { quaySite, roundQuay } from '../../src/missions/lions/quay.js';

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
  const during = nextLine({ voyage, lion, busy: true });
  assert.deepEqual([during.step, during.folded, during.sub], ['1 of 5', true, 'Drive out, after this'], 'a line in the job’s own panel');
  assert.equal(nextLine({ voyage: { ...voyage, job: true }, busy: true }).sub, 'W');
  assert.equal(nextLine({ voyage }).folded, false);
  assert.equal(nextLine({ lion, busy: true }), null);
  assert.equal(nextLine({ voyage, lion, hidden: true }), null, 'put away');
  assert.equal(nextLine({ lion: null }), null, 'every lion found');
  const pinned = { ...lion, at, pin: true };
  assert.equal(nextLine({ voyage, lion: pinned }).at, at, 'a chart paid for comes before the voyage’s steps');
  assert.equal(nextLine({ voyage, lion: pinned, busy: true }).folded, true, 'but not before a job');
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

test('a route goes out of the quay by its mouth and round its stone, whichever way it’s bound; one well clear is left alone', () => {
  const at = { x: 100, z: -50, yaw: 0.7 }, off = (x, z) => Math.hypot(x - at.x, z - at.z);
  const mouth = (x, z) => Math.abs(Math.atan2(Math.sin(Math.atan2(x - at.x, z - at.z) - at.yaw), Math.cos(Math.atan2(x - at.x, z - at.z) - at.yaw))) < 0.95;
  const clear = (path) => path.every((q, i) => {
    if (!i) return true;
    const p = path[i - 1];
    for (let t = 0; t <= 1; t += 0.002) {
      const x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t, r = off(x, z);
      if (r > 11 && r < 20 && !mouth(x, z)) return false;
    }
    return true;
  });
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2, far = [at.x + Math.sin(a) * 300, at.z + Math.cos(a) * 300], over = [at.x - Math.sin(a + 0.05) * 90, at.z - Math.cos(a + 0.05) * 90];
    for (const path of [[[at.x, at.z], far], [far, [at.x, at.z]], [over, far], [over, [at.x, at.z], far]]) {
      const got = roundQuay(path, at);
      assert.deepEqual([got[0], got.at(-1)].map((p) => p.map(Math.round)), [path[0], path.at(-1)].map((p) => p.map(Math.round)));
      assert.ok(clear(got), `through the stone, bound ${k}: ${JSON.stringify(got.map((p) => p.map(Math.round)))}`);
    }
  }
  const past = [[at.x + 60, at.z - 200], [at.x + 60, at.z + 200]];
  assert.equal(roundQuay(past, at), past);
});
