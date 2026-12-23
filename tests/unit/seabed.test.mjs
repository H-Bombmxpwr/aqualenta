// The seabed: how deep the water is, and how deep a submarine may go there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setSeed } from '../../src/core/rng.js';
import { sdfWorld, resetLayoutCache } from '../../src/world/layout.js';
import { resetRegions } from '../../src/world/regions/index.js';
import { depthFor, limitFor, diveLimit, seabedDepth } from '../../src/world/below/seabed.js';

test('seabed: shallow at the quay, deeper away from land, never bottomless', () => {
  assert.ok(depthFor(0) < 3);
  assert.ok(depthFor(5) < depthFor(30));
  assert.equal(depthFor(5000), depthFor(10000));
});

test('seabed: canals are periscope depth at most, open lagoon is deep, land is surface', () => {
  assert.equal(limitFor(-1, 0), 'surface'); // on land
  assert.equal(limitFor(1, 0), 'surface'); // hard by the quay
  for (const hw of [3.3, 4, 10.5, 14]) assert.equal(limitFor(hw, 0), 'periscope', `canal centre, half-width ${hw}`);
  assert.equal(limitFor(80, 0), 'deep');
});

test('seabed: low tide shuts the canals to diving and shrinks the deep water', () => {
  assert.equal(limitFor(10.5, -0.4), 'surface');
  const edge = [...Array(200).keys()].find((s) => limitFor(s, 0) === 'deep');
  assert.equal(limitFor(edge, -0.4), 'periscope');
  assert.equal(limitFor(80, -0.4), 'deep');
});

test('seabed: the world has deep water somewhere, and its depth follows the seed', () => {
  setSeed(0x715b8c74); resetLayoutCache(); resetRegions();
  let deep = null;
  for (let x = -3000; x <= 3000 && !deep; x += 150)
    for (let z = -3000; z <= 3000 && !deep; z += 150) if (diveLimit(x, z, 0) === 'deep') deep = [x, z];
  assert.ok(deep, 'no deep water within 3 km');
  assert.ok(sdfWorld(deep[0], deep[1]) > 20);
  assert.equal(seabedDepth(deep[0], deep[1]), depthFor(sdfWorld(deep[0], deep[1])));
});
