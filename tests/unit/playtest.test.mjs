import test from 'node:test';
import assert from 'node:assert/strict';
import { Tide } from '../../src/environment/tide.js';
import { sdfWorld } from '../../src/world/layout.js';
import { setSeed } from '../../src/core/rng.js';

test('deep-draft boats do not scrape imaginary narrow canals on open water', () => {
  setSeed(0x715b8c74);
  let spot;
  for (let x = -3000; x < 3000 && !spot; x += 100)
    for (let z = -3000; z < 3000 && !spot; z += 100)
      if (sdfWorld(x, z) > 50) spot = { x, z };
  assert.ok(spot);
  const tide = new Tide(); tide.h = -0.4;
  for (const type of ['fireboat', 'taxi', 'topo', 'vaporetto', 'police', 'ambulance'])
    assert.ok(!tide.shallow({ ...spot, type, lift: 0 }, 3), `${type} slowed in deep open water`);
});

import { Fires } from '../../src/missions/fires.js';
import { findStart } from '../../src/world/layout.js';

test('successive fire calls rotate houses even when random selection repeats', () => {
  const fires = Object.assign(Object.create(Fires.prototype), {
    root: {}, audio: { radioBlip() {} }, ui: { toast() {} }, recent: [],
  });
  const p = findStart();
  const random = Math.random;
  Math.random = () => 0;
  try {
    fires._start(p);
    assert.ok(fires.fire, 'fixture has nearby houses');
    const first = [fires.fire.x, fires.fire.z];
    fires._end();
    fires._start(p);
    assert.ok(fires.fire);
    assert.notDeepEqual([fires.fire.x, fires.fire.z], first);
  } finally { Math.random = random; }
});

import { Lions } from '../../src/missions/lions/index.js';
import { LionQuay } from '../../src/missions/lions/quay.js';
import { travelMethods } from '../../src/core/game/travel.js';

test('canal lion can be collected from an ordinary boat', () => {
  const lions = Object.assign(Object.create(Lions.prototype), { warned: new Set(), h: { ui: { toast() {} } } });
  assert.equal(lions._reached({ id: 'rio', rio: true }, { type: 'dinghy', lift: 0 }, 4), true);
});

test('collected lions are home immediately, including old undelivered saves', () => {
  const quay = Object.assign(Object.create(LionQuay.prototype), { L: { data: { core: ['rio'], home: [] } } });
  assert.deepEqual(quay.home, ['rio']);
});

test('Lion Quay teleport is free even for a previously carried lion', () => {
  const game = { lions: { count: 3, quay: { home: [] } } };
  assert.equal(travelMethods._teleportFee.call(game, 'lionQuay'), 0);
  assert.equal(travelMethods._teleportFee.call(game, 'lake'), 150);
});

import * as THREE from 'three';
import { CameraRig } from '../../src/camera/cameraRig.js';

test('cinematic snap discards an old fixed camera after relocating or changing boats', () => {
  const rig = new CameraRig(new THREE.PerspectiveCamera());
  rig.mode = 'cinematic'; rig._shotBoat = 'dinghy';
  rig.shot = { type: 'fixed', x: 5000, y: 400, z: 5000, t: 2, dur: 10 };
  const p = { type: 'dinghy', x: 0, z: 0, heading: 0, speed: 0, L: 4.2, spec: { halfBeam: 1 } };
  rig.snap(p);
  assert.ok(rig.camera.position.length() < 200, `camera stranded ${rig.camera.position.length()} m away`);
});

import { churchFront } from '../../src/world/cityDetail.js';
import { MeshBuilder, col } from '../../src/world/meshbuilder.js';
import { toWorld, SLAB_TOP } from '../../src/world/layout.js';

test('church rose window stays in front of its facade across warped city blocks', () => {
  const dark = col('#22201d');
  for (const [x, z] of [[0, 0], [350, 450], [1100, -800], [-4200, 1900]]) {
    const b = new MeshBuilder(), glow = new MeshBuilder();
    churchFront(b, glow, () => 0.5, [[x, z], [x + 20, z], [x + 20, z + 15], [x, z + 15]], [0, -1], SLAB_TOP);
    const mesh = new THREE.Mesh(b.build(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const ry = (SLAB_TOP + 4.6 + 16) / 2 + 0.6;
    for (let k = 0; k < 12; k++) {
      const a = k * Math.PI / 6, [wx, wz] = toWorld(x + 10 + Math.cos(a) * 1.5, z);
      const ray = new THREE.Raycaster(new THREE.Vector3(wx, ry + Math.sin(a) * 1.5, wz - 3), new THREE.Vector3(0, 0, 1));
      const hit = ray.intersectObject(mesh)[0];
      assert.ok(hit);
      const color = mesh.geometry.attributes.color;
      assert.ok(Math.abs(color.getX(hit.face.a) - dark[0]) < 1e-5, `window intersects wall at ${x},${z}, sample ${k}`);
    }
    mesh.geometry.dispose(); mesh.material.dispose();
  }
});

import { Minimap } from '../../src/ui/minimap.js';

test('parking markers refresh when a streamed island cell is rebuilt', () => {
  const map = Object.assign(Object.create(Minimap.prototype), { features: new Map() });
  const world = { cells: new Map([['1,2', { data: { parkingW: [{ x: 10, z: 20 }] } }]]) };
  map._remember(world);
  world.cells.set('1,2', { data: { parkingW: [{ x: 50, z: 60 }] } });
  map._remember(world);
  assert.deepEqual(map.features.get('1,2').parkingW, [{ x: 50, z: 60 }]);
});
