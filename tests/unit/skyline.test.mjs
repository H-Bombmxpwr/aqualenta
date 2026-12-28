// A block may be left out of the picture only if it truly can't be seen (src/world/skyline.js). Checked against the
// real thing: lines of sight, traced from the eye to points all over the block, through the walls in between.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setSeed } from '../../src/core/rng.js';
import { resetLayoutCache, findStart, toGrid, S } from '../../src/world/layout.js';
import { cellParts } from '../../src/world/cell.js';
import { Skyline, houseWalls, WALL } from '../../src/world/skyline.js';

const block = (x0, z0, x1, z1, top, walls = []) => ({ box: [x0, 0, z0, x1, top, z1], walls });
const house = (x0, z0, x1, z1, top) => { const w = []; houseWalls(w, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], top); return block(x0, z0, x1, z1, top, w); };
const look = (eye, blocks) => { const seen = new Map(); new Skyline().look(eye, blocks, (b, on) => seen.set(b, on)); return blocks.map((b) => seen.get(b)); };

test('a low block behind a tall row is hidden; one that stands above it, or looks round its end, is not', () => {
  const eye = { x: 0, y: 3, z: 0 }, row = house(10, -40, 20, 40, 15);
  assert.deepEqual(look(eye, [row, block(50, -10, 70, 10, 15)]), [true, false]);
  assert.deepEqual(look(eye, [row, block(40, -10, 60, 10, 70)]), [true, true], 'a tower over the roofs');
  assert.deepEqual(look(eye, [row, block(40, 150, 60, 190, 15)]), [true, true], 'past the end of the row');
  assert.deepEqual(look(eye, [row, block(-60, -10, -40, 10, 15)]), [true, true], 'behind you');
  // whichever way the row's corners go round, and whichever way you look (over the seam of the circle too)
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2, at = ([x, z]) => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)], w = [];
    const corners = [[10, -40], [20, -40], [20, 40], [10, 40]].map(at);
    houseWalls(w, k % 2 ? corners : corners.reverse(), 15);
    const [x, z] = at([60, 0]);
    assert.deepEqual(look(eye, [block(...at([15, 0]), ...at([15, 0]), 15, w), block(x - 5, z - 5, x + 5, z + 5, 15)]), [true, false], `turned ${k}/16 round`);
  }
});

test('neighbours hide what is behind them together, a gap between them does not', () => {
  const eye = { x: 0, y: 3, z: 0 }, behind = block(60, -8, 80, 8, 12);
  const row = (gap) => Array.from({ length: 10 }, (_, k) => house(10, -40 + k * 8, 20, -32 + k * 8 - gap, 15));
  assert.equal(look(eye, [...row(0), behind]).at(-1), false);
  assert.equal(look(eye, [...row(1.5), behind]).at(-1), true);
});

test('from above the roofs, and in the water’s mirror', () => {
  const row = house(10, -15, 20, 15, 15), low = block(26, -5, 40, 5, 6);
  assert.deepEqual(look({ x: 0, y: 60, z: 0 }, [row, low]), [true, true], 'looking down behind the row');
  assert.deepEqual(look({ x: 0, y: -3, z: 0 }, [row, low]), [true, false], 'the eye under the water, where the mirror’s is');
});

test('in the real city, nothing that can be seen is ever left out', () => {
  let hidden = 0, asked = 0;
  for (const seed of [0x715b8c74, 0x12345678]) {
    setSeed(seed);
    resetLayoutCache();
    const start = findStart(), [gx, gz] = toGrid(start.x, start.z), ci = Math.floor(gx / S), cj = Math.floor(gz / S), R = 4, blocks = [], points = new Map();
    for (let a = ci - R; a <= ci + R; a++) for (let b = cj - R; b <= cj + R; b++) {
      const { data, parts } = cellParts(a, b, 0), box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], P = [];
      for (const p of parts) {
        for (let i = 0; i < 3; i++) { box[i] = Math.min(box[i], p.box[i]); box[i + 3] = Math.max(box[i + 3], p.box[i + 3]); }
        const v = p.attrs.position[0];
        for (let i = 0; i < v.length; i += 3 * 23) P.push([v[i], v[i + 1], v[i + 2]]);
      }
      const B = { box, walls: data.walls, ci: a, cj: b };
      blocks.push(B);
      points.set(B, P);
    }
    const walls = blocks.flatMap((b) => { const out = []; for (let i = 0; i < b.walls.length; i += WALL) out.push(b.walls.slice(i, i + WALL)); return out; });
    // is the line from e to p clear of every wall? (between its ends: a point on a wall's own face is seen)
    const clear = (e, p) => !walls.some(([ax, az, bx, bz, top]) => {
      const dx = p[0] - e.x, dz = p[2] - e.z, wx = bx - ax, wz = bz - az, D = dx * wz - dz * wx;
      if (Math.abs(D) < 1e-9) return false;
      const t = ((ax - e.x) * wz - (az - e.z) * wx) / D, u = ((ax - e.x) * dz - (az - e.z) * dx) / D;
      return t > 0 && t < 0.995 && u >= 0 && u <= 1 && e.y + (p[1] - e.y) * t < top - 0.05;
    });
    // down the canal from the start, at the heights of the cockpit, the chase camera and a bridge, and in the mirror
    for (const [along, y] of [[0, 2], [0, 4.5], [25, 3], [60, 7], [-30, 14], [0, -4.5], [40, -3]]) {
      const eye = { x: start.x + Math.sin(start.heading) * along, y, z: start.z + Math.cos(start.heading) * along };
      new Skyline().look(eye, blocks, (b, on) => {
        asked++;
        if (on) return;
        hidden++;
        const p = points.get(b).find((q) => (y > 0 || q[1] > 0) && clear(eye, q));
        assert.ok(!p, `cell ${b.ci},${b.cj} left out, but ${p?.map((v) => v.toFixed(1))} shows from ${along} m along at ${y} m`);
      });
    }
  }
  assert.ok(hidden > asked * 0.4, `only ${hidden} of ${asked} blocks found hidden`);
});
