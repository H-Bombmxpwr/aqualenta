// Where a boat's spec places its lion by hand (figurehead.at) and a submarine's cockpit eye (info.eye, its
// crow's nest: the other boats' eyes sit in their wheelhouses on purpose): the lion must stand on the model, not float above it
// or sink into it, and the eye must have a metre of open air all round, not sit in the hull or right on top of
// the sail. Both went wrong on the submarines and only showed up in screenshots.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import '../../src/world/layout.js'; // (first: the models' imports need it loaded)
import { PLAYER_BOATS } from '../../src/boats/playerBoats.js';
import { MeshBuilder } from '../../src/world/meshbuilder.js';
import { SUBS } from '../../src/boats/submarine.js';

const ray = new THREE.Raycaster();
const built = (spec) => {
  const b = new MeshBuilder(false), info = spec.model(b) || {};
  return { mesh: new THREE.Mesh(b.build(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), info };
};
const hits = (mesh, from, dir) => { ray.set(new THREE.Vector3(...from), new THREE.Vector3(...dir)); ray.far = Infinity; return ray.intersectObject(mesh); };

test('every hand-placed lion stands on its boat', () => {
  for (const [type, spec] of Object.entries(PLAYER_BOATS)) {
    const at = spec.figurehead && spec.figurehead.at;
    if (!at || !spec.model) continue;
    const { mesh } = built(spec);
    // straight down from just above its feet: the deck or the sail top should be right there
    const h = hits(mesh, [at[0], at[1] + 0.05, at[2]], [0, -1, 0])[0];
    assert.ok(h, `${type}: nothing under the lion at ${at}`);
    const gap = at[1] - h.point.y;
    assert.ok(Math.abs(gap) < 0.15, `${type}: the lion's feet are ${gap.toFixed(2)} m off the model (at ${at})`);
  }
});

// 26 directions: the cube's faces, edges and corners
const DIRS = [];
for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) DIRS.push([x, y, z]);

test("a submarine's cockpit eye looks out from open air", () => {
  for (const [type, spec] of Object.entries(PLAYER_BOATS)) {
    if (!spec.model) continue;
    const { mesh, info } = built(spec);
    if (!(type in SUBS) || !info.eye) continue;
    const near = Math.min(...DIRS.map((d) => { const h = hits(mesh, info.eye, d)[0]; return h ? h.distance : Infinity; }));
    assert.ok(near >= 1, `${type}: the eye ${info.eye} is ${near.toFixed(2)} m from the model (in it, or right on top of it)`);
  }
});


test('the hydrofoil pennant staff reaches the hull below the gunwale', () => {
  const { mesh } = built(PLAYER_BOATS.hydrofoil);
  const h = hits(mesh, [0.2, 0.4, -3.9], [-1, 0, 0])[0];
  assert.ok(h && Math.abs(h.point.x) < 0.05, 'flagstaff floats above the open stern');
});
