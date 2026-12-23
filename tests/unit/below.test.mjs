// Below the waterline: things standing in the water reach the seabed, floating things don't, and natural
// shores shelve up to their own ground.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setSeed } from '../../src/core/rng.js';
import { sdfWorld, resetLayoutCache, toWorld } from '../../src/world/layout.js';
import { resetRegions } from '../../src/world/regions/index.js';
import { islandsNear } from '../../src/world/islandLayout.js';
import { bedAt, depthFor } from '../../src/world/below/seabed.js';
import { groundFootings } from '../../src/world/below/footings.js';
import { MeshBuilder } from '../../src/world/meshbuilder.js';

setSeed(0x715b8c74); resetLayoutCache(); resetRegions();

/** a spot in open water, well away from land */
function openWater() {
  for (let x = 0; x < 4000; x += 50) for (let z = 0; z < 4000; z += 50) if (sdfWorld(x, z) > 40) return [x, z];
  throw new Error('no open water');
}

test('footings: a post in the water reaches the bed, a moored hull and a pontoon stay put', () => {
  const [x, z] = openWater();
  const b = new MeshBuilder(false);
  b.cyl(x, z, -1.2, 2, 0.15, 0.15, 6, [0.5, 0.4, 0.3]); // a mooring post
  b.box(x + 3, -0.3, z, x + 6, 0.4, z + 2, [0.6, 0.5, 0.4]); // a pontoon, floating at -0.3
  b.afloat(() => b.box(x - 10, -2, z, x - 4, 3, z + 20, [0.1, 0.1, 0.1])); // a moored ship's hull
  const geo = groundFootings(b.build());
  const a = geo.attributes.position.array, ys = (x0, x1) => { const r = []; for (let i = 0; i < a.length; i += 3) if (a[i] >= x0 && a[i] <= x1) r.push(a[i + 1]); return r; };
  const bed = bedAt(x, z);
  assert.ok(bed < -10, `open water should be deep: ${bed}`);
  assert.ok(Math.abs(Math.min(...ys(x - 0.2, x + 0.2)) - (bed - 0.6)) < 0.3, 'the post stops short of the bed');
  assert.ok(Math.abs(Math.min(...ys(x + 2.9, x + 6.1)) + 0.3) < 1e-4, 'the pontoon was dragged down');
  assert.ok(Math.abs(Math.min(...ys(x - 10.1, x - 3.9)) + 2) < 1e-4, 'the floating hull was dragged down');
});

test('seabed: a natural island shelves up to its own beach; open water keeps the quay-side depth', () => {
  const [x, z] = openWater();
  assert.equal(bedAt(x, z), -depthFor(sdfWorld(x, z)));
  // just off a natural island's shore the bed is the island's own ground, far shallower than a quay's 2.6 m
  let near = null;
  for (let gx = -6000; gx < 6000 && !near; gx += 400)
    for (let gz = -6000; gz < 6000 && !near; gz += 400)
      for (const isl of islandsNear(gx, gz)) if (isl.kind !== 'huge' && isl.R > 20) { near = isl; break; }
  assert.ok(near, 'no natural island to test by');
  for (let r = near.R * 0.5; r < near.R * 2; r += 0.5) {
    const [wx, wz] = toWorld(near.cx + r, near.cz);
    const s = sdfWorld(wx, wz);
    if (s > 0.5 && s < 3) { assert.ok(bedAt(wx, wz) > -1.5, `bed ${bedAt(wx, wz)} m at ${s.toFixed(1)} m off the beach`); return; }
  }
  assert.fail('never found the shore');
});
