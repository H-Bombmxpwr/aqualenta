// The city's districts: every block is in one, the ones side by side differ, each has its landmark, they come out the
// same for everybody, and they only change how a block looks. (That nothing in the city moved: places.test.mjs.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setSeed, hash } from '../../src/core/rng.js';
import { resetLayoutCache, slab } from '../../src/world/layout.js';
import { regionStyle, resetRegions } from '../../src/world/regions/index.js';
import { cellParts } from '../../src/world/cell.js';
import { DISTRICTS, districtAt, districtSite, landmarkCell, isLandmark } from '../../src/world/districts/index.js';

const SEEDS = [0x715b8c74, 0xe6d5c492, 0x12345678];
const world = (seed) => { setSeed(seed); resetLayoutCache(); resetRegions(); };

test('five kinds, each with its own name, look and landmark', () => {
  assert.equal(DISTRICTS.length, 5);
  for (const k of ['kind', 'label', 'blurb', 'sight']) assert.equal(new Set(DISTRICTS.map((d) => d[k])).size, 5, k);
  for (const D of DISTRICTS) for (const fn of ['house', 'over', 'quay', 'landmark']) assert.equal(typeof D[fn], 'function', `${D.kind}: ${fn}`);
});

test('a district and the four round it are five different kinds', () => {
  for (const seed of SEEDS) {
    world(seed);
    for (let I = -6; I <= 6; I++) for (let J = -6; J <= 6; J++) {
      const kinds = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => districtSite(I + a, J + b).K.kind);
      assert.equal(new Set(kinds).size, 5, kinds.join());
    }
  }
});

test('the same from any direction, and for everybody in the world', () => {
  for (const seed of SEEDS) {
    world(seed);
    const there = [];
    for (let i = -25; i < 25; i++) for (let j = -25; j < 25; j++) there.push(districtAt(i, j).name);
    world(0x1); districtAt(0, 0); world(seed);
    const back = [];
    for (let i = 24; i >= -25; i--) for (let j = 24; j >= -25; j--) back.push(districtAt(i, j).name);
    assert.deepEqual(back.reverse(), there);
  }
});

test('most districts with city in the middle have their landmark, in a block of their own with nothing else in it', () => {
  let city = 0, have = 0;
  for (const seed of SEEDS) {
    world(seed);
    for (let I = -5; I <= 5; I++) for (let J = -5; J <= 5; J++) {
      const d = districtSite(I, J), at = landmarkCell(d);
      if (slab(d.ci, d.cj) && !regionStyle(d.ci, d.cj)) { city++; if (at) have++; }
      if (!at) continue;
      assert.equal(districtAt(...at), d);
      assert.ok(isLandmark(d, ...at) && !isLandmark(d, at[0] + 1, at[1]));
      assert.ok(hash(...at, 5000) >= 0.36, 'a church or a tower stands there already');
    }
  }
  assert.ok(have / city > 0.9, `${have} of ${city}`);
});

test('a block in each kind builds at every detail, with the same game data, nothing hung too low over a canal', () => {
  world(SEEDS[0]);
  const seen = new Set();
  for (let i = -30; i < 30 && seen.size < 5; i++) for (let j = -30; j < 30; j++) {
    const s = slab(i, j), d = s && !regionStyle(i, j) && districtAt(i, j);
    if (!d || seen.has(d.K.kind)) continue;
    seen.add(d.K.kind);
    const [low, , full] = [0, 1, 2].map((q) => cellParts(i, j, q));
    assert.deepEqual({ ...low.data, walls: 0 }, { ...full.data, walls: 0 }, d.K.kind);
    const cloth = full.parts.find((p) => p.key === 'cloth');
    if (cloth) for (let k = 1; k < cloth.attrs.position[0].length; k += 3) assert.ok(cloth.attrs.position[0][k] > 4.5, `${d.K.kind}: cloth ${cloth.attrs.position[0][k].toFixed(1)} m over the water`);
  }
  assert.equal(seen.size, 5);
});
