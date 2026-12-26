// World generation: pure functions of the seed, so they run in Node without a browser.
// node --test tests/unit   (npm test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setSeed } from '../../src/core/rng.js';
import { findStart, sdfWorld, cellOpen, slab, resetLayoutCache, toWorld } from '../../src/world/layout.js';
import { regionAt, resetRegions, KINDS } from '../../src/world/regions/index.js';
import { clearRun } from '../../src/navigation/pilot.js';
import { shades } from '../../src/world/meshbuilder.js';
import { cellParts } from '../../src/world/cell.js';

const SEEDS = [0x715b8c74, 0x12345678, 0xdeadbeef];
const reset = (s) => { setSeed(s); resetLayoutCache(); resetRegions(); };

test('the same seed always makes the same world', () => {
  for (const s of SEEDS) {
    reset(s);
    const a = [findStart(), sdfWorld(130, -410), sdfWorld(-2200, 900), cellOpen(7, -3), JSON.stringify(slab(4, 5))];
    reset(0x1); sdfWorld(130, -410); // something else in between
    reset(s);
    const b = [findStart(), sdfWorld(130, -410), sdfWorld(-2200, 900), cellOpen(7, -3), JSON.stringify(slab(4, 5))];
    assert.deepEqual(b, a, `seed ${s.toString(16)}`);
  }
});

test('looking ahead for land, the looks skipped where it’s far off never miss any, and most are skipped', () => {
  let looks = 0, every = 0;
  for (const s of SEEDS) {
    reset(s);
    for (let i = 0; i < 1500; i++) {
      const x = ((i * 397) % 9000) - 4500, z = ((i * 751) % 9000) - 4500, h = i * 0.7, dx = Math.sin(h), dz = Math.cos(h);
      const [far, r] = [[45, 1.5], [120, 4], [350, 24]][i % 3], step = far / 14;
      if (sdfWorld(x, z) < r) continue;
      let want = far;
      for (let d = step; d <= far; d += step) { every++; if (sdfWorld(x + dx * d, z + dz * d) < r) { want = d - step * 0.5; break; } }
      const got = clearRun(x, z, dx, dz, step, far, r, (a, b) => { looks++; return sdfWorld(a, b); });
      assert.ok(Math.abs(got - want) < 1e-6, `from ${x}, ${z} heading ${h.toFixed(1)}: ${got}, not ${want}`);
    }
  }
  assert.ok(looks < every * 0.6, `${looks} looks of ${every}`);
});

test('a cell survives the trip from the worker, and comes out the same whatever was built before it', () => {
  const make = (s, a, b, detail) => { reset(s); return cellParts(a, b, detail); };
  for (const s of SEEDS) for (const [a, b] of [[0, 0], [7, -3], [-20, 14], [31, 9]]) for (const detail of [0, 2]) {
    const cell = make(s, a, b, detail), sent = structuredClone(cell); // (throws on anything that can't be posted)
    assert.deepEqual(sent, cell);
    make(0x1, b, a, detail); // another world in between, as when the seed changes
    assert.deepEqual(make(s, a, b, detail), sent, `cell ${a},${b} of ${s.toString(16)}`);
  }
});

test('every voyage starts on the water', () => {
  for (const s of SEEDS) {
    reset(s);
    const st = findStart();
    assert.ok(sdfWorld(st.x, st.z) > 1, `start of ${s.toString(16)} is ${sdfWorld(st.x, st.z).toFixed(1)} m from land`);
  }
});

test('regions: the three towns are equally common, every kind turns up', () => {
  reset(SEEDS[0]);
  const n = {};
  // (20 000 blocks: with thirteen kinds a smaller sample leaves the towns' counts within noise of the 6% bar)
  for (let I = 0; I < 200; I++) for (let J = -150; J < -50; J++) for (const r of regionAt(I, J)) n[r.kind] = (n[r.kind] || 0) + 1;
  for (const k of Object.keys(KINDS)) assert.ok(n[k] > 300, `${k}: only ${n[k] || 0}`);
  const towns = ['fishingTown', 'paintedVillage', 'glassworks'].map((k) => n[k]);
  const spread = (Math.max(...towns) - Math.min(...towns)) / Math.max(...towns);
  assert.ok(spread < 0.06, `towns ${towns.join('/')} differ by ${(spread * 100).toFixed(1)}%`);
});

test('regions: two towns never share a block, and a pair has water between them', () => {
  for (const s of SEEDS) {
    reset(s);
    for (let I = -30; I < 30; I++) for (let J = -30; J < 30; J++) {
      const rs = regionAt(I, J);
      if (rs.length < 2) continue;
      const [a, b] = rs;
      assert.ok(!(a.type === 'town' && b.type === 'town'), `two towns at ${I},${J}`);
      const land = (r) => (r.type === 'town' ? r.town * 1.12 : r.ext - 300);
      assert.ok(Math.hypot(a.cx - b.cx, a.cz - b.cz) - land(a) - land(b) > 150, `pair at ${I},${J} too close`);
    }
  }
});

test('regions: the same kind never turns up in two blocks side by side (or corner to corner)', () => {
  for (const s of SEEDS) {
    reset(s);
    const kinds = (I, J) => regionAt(I, J).map((r) => r.kind);
    for (let I = -40; I < 40; I++) for (let J = -40; J < 40; J++) {
      const here = kinds(I, J);
      for (const [di, dj] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
        const twice = kinds(I + di, J + dj).filter((k) => here.includes(k));
        assert.equal(twice.length, 0, `${twice} at ${I},${J} and ${I + di},${J + dj}`);
      }
    }
  }
});

test('the shipyard giant: a solid hull, its breach open on one side only, water in the hold behind it', () => {
  for (const s of SEEDS) {
    reset(s);
    let r = null;
    for (let I = -12; I < 12 && !r; I++) for (let J = -12; J < 12 && !r; J++) r = regionAt(I, J).find((q) => q.kind === 'arsenale') || null;
    assert.ok(r, 'a walled shipyard nearby');
    // the giant's own frame, rigid in world space: across the basin at v = 15, its bow toward the water gate (-u)
    const at = (u) => toWorld(...r.f.grid(u, 15)), [cx, cz] = at(0), a = at(-30), c = at(30);
    const yaw = Math.atan2(a[0] - c[0], a[1] - c[1]), C = Math.cos(yaw), S = Math.sin(yaw);
    const sdf = (x, z) => sdfWorld(cx + x * C + z * S, cz - x * S + z * C);
    assert.ok(sdf(0, 40) < -10, 'solid amidships, forward of the hold');
    assert.ok(sdf(30, 40) > 3 && sdf(-30, 40) > 3, 'water alongside');
    assert.ok(sdf(0, 92) > 2, 'water off the bow');
    assert.ok(sdf(0, -14) > 10, 'water in the hold');
    const mouths = [sdf(19, -13.7), sdf(-19, -13.7)].sort((p, q) => p - q);
    assert.ok(mouths[0] < 0 && mouths[1] > 2, `one side's breach open (${mouths})`);
  }
});

test('shades: about fifteen close variants of each colour', () => {
  const out = shades(['#c8603f', '#e3c79f']);
  assert.equal(out.length, 30);
  for (const c of out) assert.ok(Array.isArray(c) && c.length === 3 && c.every((v) => v >= 0 && v <= 1.5));
});
