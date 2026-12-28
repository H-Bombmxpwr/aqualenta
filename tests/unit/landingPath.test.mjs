// The automatic landing: planned from anywhere, flown with nothing but the plane's own helm, throttle and brakes, and
// dead on the centreline at the end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planLanding, steerAlong, heightAt, HeightHold, BRAKE, GATHER, BURN, TOUCH_V } from '../../src/boats/landingPath.js';
import { setSeed } from '../../src/core/rng.js';
import { resetLayoutCache, toGrid, toWorld } from '../../src/world/layout.js';
import { resetRegions } from '../../src/world/regions/index.js';
import { hugeNear, islandHeight } from '../../src/world/islandLayout.js';

test('over a giant island’s mountains the planes ride smoothly, well clear of them', () => {
  setSeed(0x715b8c74); resetLayoutCache(); resetRegions();
  let isl = null;
  for (let r = 0; r < 12 && !isl; r++) for (let a = -r; a <= r && !isl; a++) for (let b = -r; b <= r && !isl; b++) isl = hugeNear(a * 5000, b * 5000)[0];
  const [cx, cz] = toWorld(isl.cx, isl.cz), ground = (x, z) => Math.max(0, islandHeight(isl, ...toGrid(x, z)));
  let peak = 0;
  for (const v of [206, 309, 278, 572]) for (let h = 0; h < 6.2; h += 0.52) {
    // straight across it, 6 km out to 6 km past, at the game's step
    const H = new HeightHold(), dx = Math.sin(h), dz = Math.cos(h), dt = 1 / 60;
    let alt = 160, climb = 0, turns = 0, way = 0;
    for (let s = -6000; s < 6000; s += v * dt) {
      const x = cx + dx * s, z = cz + dz * s, under = (d) => ground(x + dx * d, z + dz * d), was = climb;
      climb = H.climb(dt, Math.max(160, H.look(dt, under, v) + 60) - alt, climb);
      alt += climb * dt;
      peak = Math.max(peak, ground(x, z));
      assert.ok(alt > ground(x, z) + 25, `${Math.round(alt - ground(x, z))} m over the ground at ${v} m/s, heading ${h.toFixed(1)}`);
      assert.ok(Math.abs(climb - was) <= 14 * dt + 1e-9, 'a jolt');
      if (Math.abs(climb) > 3 && Math.sign(climb) !== way) { way = Math.sign(climb); turns++; }
    }
    assert.ok(turns <= 5, `up and down ${turns} times at ${v} m/s, heading ${h.toFixed(1)}`);
  }
  assert.ok(peak > 150, `only ${Math.round(peak)} m high: nothing to climb`);
});

const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const T = { x: 400, z: -900, h: 2.1 }, FAR_END = { x: 1900, z: -1700, h: 2.1 + Math.PI };
// (as playerBoats.js and jet.js have them: response, 1/s, and rad/s with the helm hard over and the throttle closed)
const PLANES = { fighter: { cruise: 206, top: 309, turn: 0.72, response: 2.8 }, rocket: { cruise: 278, top: 571.9, turn: 0.504, response: 2.4 } };
const starts = [];
for (let r = 100; r <= 6000; r += 590) for (let a = 0; a < 6.28; a += 0.5) for (let h = -3; h < 3.2; h += 0.9) starts.push({ x: T.x + Math.sin(a) * r, z: T.z + Math.cos(a) * r, h });

/** flown as jet.js flies it, at the game's step: the helm put over at the rate your hand does it, the plane answering */
function fly(A, ends, v, alt, V) {
  const P = planLanding(A, ends, v, alt, V), dt = 1 / 60, q = { ...A };
  let s = 0, t = 0, steer = 0, yaw = 0, climb = 0, aim = null, y = alt, worst = 0, hardest = 0, jerk = 0, sank = 0;
  const near = [];
  while (P.way.L - s > 0 && t < 200) {
    const left = P.way.L - s, want = P.speed(left);
    v = want > v ? Math.min(want, v + (want > V.cruise + 5 ? BURN : GATHER) * dt) : Math.max(want, v - BRAKE * dt);
    const S = steerAlong(P.way, s, q, v, 1 / V.response + 1 / 6, yaw), was = yaw;
    s = S.s;
    steer += (Math.max(-1, Math.min(1, S.rate / V.turn)) - steer) * dt * 6;
    yaw += (steer * V.turn - yaw) * dt * V.response;
    q.h += yaw * dt; q.x += Math.sin(q.h) * v * dt; q.z += Math.cos(q.h) * v * dt;
    const h = Math.min(alt, heightAt(P.time(left))), falls = aim == null ? 0 : (h - aim) / dt, up = climb;
    aim = h;
    climb += Math.max(-20 * dt, Math.min(20 * dt, falls + (h - y) * 1.2 - climb));
    y += climb * dt; t += dt;
    worst = Math.max(worst, Math.abs(S.off)); hardest = Math.max(hardest, Math.abs(yaw)); sank = Math.min(sank, climb);
    jerk = Math.max(jerk, Math.abs(yaw - was) / dt, Math.abs(climb - up) / dt / 20);
    if (left < 150) near.push([Math.abs((q.x - P.end.x) * Math.cos(P.end.h) - (q.z - P.end.z) * Math.sin(P.end.h)), Math.abs(angle(q.h - P.end.h))]);
  }
  return { P, t, v, y, worst, hardest, jerk, sank, off: Math.max(...near.map((n) => n[0])), askew: Math.max(...near.map((n) => n[1])) };
}

test('from anywhere, at any speed, it’s flown in with the helm it has: no jumps, on the centreline, down at landing speed', () => {
  for (const [name, V] of Object.entries(PLANES)) for (const v of [90, V.cruise, V.top]) for (const [i, A] of starts.entries()) {
    if (i % 3) continue;
    const F = fly(A, [T, FAR_END], v, 157, V), say = `${name} from ${Math.round(A.x)}, ${Math.round(A.z)} heading ${A.h.toFixed(1)} at ${v} m/s`;
    assert.ok(F.off < 1 && F.askew < 0.015, `${say}: ${F.off.toFixed(2)} m off the line, ${F.askew.toFixed(3)} rad askew in the last 150 m`);
    assert.ok(F.worst < 60, `${say}: ${F.worst.toFixed(0)} m off its way`);
    assert.ok(F.hardest <= V.turn * 0.95, `${say}: turning at ${F.hardest.toFixed(2)} rad/s`);
    assert.ok(F.v < TOUCH_V + 2 && F.y < 6 && F.y > -1.5, `${say}: ${F.v.toFixed(0)} m/s and ${F.y.toFixed(1)} m over the deck at the wire`);
    assert.ok(F.sank > -23, `${say}: sinking at ${F.sank.toFixed(0)} m/s`);
    assert.ok(Math.abs(F.t - F.P.t) < 1.5, `${say}: the countdown said ${F.P.t.toFixed(1)} s, it took ${F.t.toFixed(1)}`);
  }
});

test('a carrier called up a little way ahead: about 15 s', () => {
  for (const V of Object.values(PLANES)) {
    const quickest = Math.min(...[1800, 2000, 2400, 2700, 3200, 3800].map((z) => planLanding({ x: 0, z: 0, h: 0 }, [{ x: 0, z, h: 0 }], V.cruise, 160, V)).filter(Boolean).map((p) => p.t));
    assert.ok(quickest < 16.5, `${quickest.toFixed(1)} s`);
  }
});

test('higher up, there’s a longer way in to come down on', () => {
  const t = (h) => planLanding({ x: 0, z: 0, h: 0 }, [{ x: 0, z: 3000, h: 0 }], 206, h, PLANES.fighter).t;
  assert.ok(t(700) > t(160) + 15 && heightAt(t(700)) > 690);
});
