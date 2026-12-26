// The attractions' rings (src/attractions/): in every world, each has to be out on the water with room for a boat,
// near its place; and there has to be one, with a trophy, at every kind of place with a bronze lion.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sdfWorld, resetLayoutCache, toWorld } from '../../src/world/layout.js';
import { setSeed } from '../../src/core/rng.js';
import { regionSpots, resetRegions } from '../../src/world/regions/index.js';
import { LIST } from '../../src/attractions/attractions.js';
import { medalFor } from '../../src/attractions/game.js';
import { slotAt, worth } from '../../src/attractions/gantryCrane.js';
import { TROPHIES } from '../../src/missions/achievements.js';

test('every game says how it’s played, and has its trophy', () => {
  for (const K of LIST) {
    assert.ok(K.how?.goal && K.how.keys.length, `${K.id}: nothing for its how-to card`);
    assert.ok(TROPHIES.some((t) => t.id === K.id), `${K.id}: no trophy`);
  }
});

test('every ring is on open water by its place, whatever the world', () => {
  for (const seed of [0x715b8c74, 1, 99, 0xbeef]) {
    setSeed(seed); resetLayoutCache(); resetRegions();
    for (const K of LIST) {
      if (!K.kind) continue; // (not at a region: checked in the smoke tests)
      for (const reg of regionSpots(K.kind, 0, 0, 4).slice(0, 3)) {
        const P = K.place(reg), [cx, cz] = toWorld(reg.cx, reg.cz), at = `${K.id} in ${seed.toString(16)}`;
        assert.ok(Number.isFinite(P.h), `${at}: no heading`);
        assert.ok(sdfWorld(P.x, P.z) > 4, `${at}: the ring is ${sdfWorld(P.x, P.z).toFixed(1)} m from land`);
        for (const o of K.solids?.(P) || []) assert.ok(Math.hypot(o.x - P.x, o.z - P.z) - o.r > 3, `${at}: its stand's in the way of the ring`);
        assert.ok(Math.hypot(P.x - cx, P.z - cz) < reg.ext + 60, `${at}: the ring is ${Math.round(Math.hypot(P.x - cx, P.z - cz))} m off its place`);
      }
    }
  }
});

test('every attraction has its trophy and a prompt', () => {
  const ids = new Set(TROPHIES.map((a) => a.id));
  for (const K of LIST) {
    assert.ok(ids.has(K.id), `no trophy for ${K.id}`);
    assert.ok(K.verb && /^[A-Z]/.test(K.verb), `${K.id} has no prompt`);
  }
  assert.equal(new Set(LIST.map((K) => K.id)).size, LIST.length);
});

test('the port’s crane: every spot over the hold has a place, and its points fall off from the middle', () => {
  const seen = new Set();
  for (let x = -10.8; x <= 10.8; x += 0.1) for (let z = 6.7; z <= 15.3; z += 0.1) {
    const s = slotAt(x, z);
    assert.ok(s, `nowhere to put it at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    seen.add(s.k);
  }
  assert.equal(seen.size, 12);
  assert.equal(slotAt(0, 5.2), null); // (the edge of the deck)
  assert.deepEqual([0, 0.4, 0.5, 0.8, 1, 3].map(worth), [3, 3, 2, 2, 1, 1]);
});

test('medals: more is better, or less when the marks fall', () => {
  assert.equal(medalFor(5, [10, 20, 30]), 0);
  assert.equal(medalFor(20, [10, 20, 30]), 2);
  assert.equal(medalFor(31, [10, 20, 30]), 3);
  assert.equal(medalFor(61, [60, 50, 40]), 0);
  assert.equal(medalFor(45, [60, 50, 40]), 2);
});
