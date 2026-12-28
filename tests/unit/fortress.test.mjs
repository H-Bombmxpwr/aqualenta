// The sea fortress's own flights: while the runway's yours none of them is on it or low over the ways in to it,
// whenever you turn up; they never jump, never meet each other, and end up back in step with the clock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FighterFlights, fighterTrack, FIGHTER_P } from '../../src/life/fortressTraffic.js';

const P = { RV: 150, RL: 300 }, Y = 1.55, STANDS = [-220, -160, -100, 100, 160, 220].map((u) => [u, 92]);
const flights = () => new FighterFlights(P, STANDS.map(([u, v]) => fighterTrack(P, u, v, Y)), 0);
const onRunway = (st) => st.y < Y + 15 && Math.abs(st.v - P.RV) < 22 && Math.abs(st.u) < P.RL + 20;
const inTheWay = (st) => onRunway(st) || (st.y > Y + 1 && st.y < Y + 120 && Math.abs(st.v - P.RV) < 60 && Math.abs(st.u) < P.RL + 1500);

/** run them from t0 for `s` seconds, a frame every `step`, the runway yours while mine(t); each(states, t) */
const run = (F, t0, s, mine, each, step = 1 / 20) => { for (let t = 0; t < s; t += step) each(F.tick(t0 + t, mine(t)), t); };

test('it stays clear for as long as it’s yours on a slow computer too, and after the page has been hidden', () => {
  for (const step of [0.1, 0.3, 1]) for (let t0 = 0; t0 < FIGHTER_P; t0 += 7) {
    run(flights(), t0, 120, (t) => t > 1, (S, t) => {
      if (t > 28) for (const { st } of S) assert.ok(!st || !onRunway(st), `a frame every ${step} s, from ${t0} s, ${t.toFixed(0)} s in: ${JSON.stringify(st)}`);
    }, step);
    const F = flights();
    run(F, t0, 2, () => true, () => {});
    run(F, t0 + 500, 60, () => true, (S, t) => { for (const { st } of S) assert.ok(!st || !onRunway(st), `hidden, back at ${t0 + 500} s, ${t.toFixed(0)} s in: ${JSON.stringify(st)}`); });
  }
});

test('coming in from far off, it’s clear from the moment the fortress comes in sight', () => {
  for (let t0 = 0; t0 < FIGHTER_P; t0 += 3) run(flights(), t0, 60, () => true, (S, t) => {
    for (const { st } of S) assert.ok(!st || !onRunway(st), `from ${t0} s, ${t.toFixed(1)} s in: ${JSON.stringify(st)}`);
  });
});

test('coming in to land, the runway is clear before you’re down, whenever that is', () => {
  for (let t0 = 0; t0 < FIGHTER_P; t0 += 7) {
    const F = flights();
    run(F, t0, 120, (t) => t > 1, (S, t) => {
      if (t > 26) for (const { st } of S) assert.ok(!st || !inTheWay(st), `from ${t0} s, ${t.toFixed(0)} s in: ${JSON.stringify(st)}`);
    });
  }
});

test('taking off, it’s clear at once', () => {
  for (let t0 = 0; t0 < FIGHTER_P; t0 += 7) {
    const F = flights();
    run(F, t0, 1, () => false, () => {});
    F.clear(t0 + 1);
    run(F, t0 + 1, 60, () => true, (S, t) => { for (const { st } of S) assert.ok(!st || !onRunway(st), `from ${t0} s, ${t.toFixed(1)} s in: ${JSON.stringify(st)}`); });
  }
});

test('left alone, they keep to the clock exactly, the same for everybody', () => {
  const F = flights();
  run(F, 0, FIGHTER_P * 3, () => false, (_, t) => assert.ok(F.F.every((f) => f.late === 0), `late, ${t.toFixed(0)} s in`));
});

test('waiting, they never jump, never meet on the runway, and get back in step', () => {
  for (let t0 = 0; t0 < FIGHTER_P; t0 += 19) {
    const F = flights(), was = new Map();
    run(F, t0, 1400, (t) => t > 5 && t < 60, (S, t) => {
      const on = S.filter(({ st }) => st && onRunway(st) && ['roll', 'rollout'].includes(st.kind));
      assert.ok(on.length < 2, `two on the runway at once, from ${t0} s, ${t.toFixed(0)} s in`);
      for (const { s, id, st } of S) {
        const w = was.get(id);
        if (st && w) assert.ok(Math.hypot(st.u - w.u, st.v - w.v, st.y - w.y) < 12, `stand ${s} jumped ${Math.hypot(st.u - w.u, st.v - w.v, st.y - w.y).toFixed(0)} m, from ${t0} s, ${t.toFixed(1)} s in (${w.kind} to ${st.kind})`);
        was.set(id, st);
      }
    });
    assert.ok(F.F.every((f) => Math.abs(f.late) < 0.1), `back in step with the clock: ${F.F.map((f) => f.late.toFixed(1))}`);
  }
});
