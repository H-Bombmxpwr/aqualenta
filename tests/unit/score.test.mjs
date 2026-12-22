// The adaptive score's composer: every style writes a playable eight-bar piece, and pieces differ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compose, STYLES } from '../../src/audio/score.js';

test('every style composes a full eight-bar piece in range', () => {
  for (const style of Object.keys(STYLES)) {
    for (let k = 0; k < 20; k++) {
      const P = compose(style);
      assert.equal(P.style, style);
      assert.equal(P.chords.length, 8);
      assert.equal(P.tune.length, 8);
      assert.ok(P.bpm >= STYLES[style].bpm[0] && P.bpm <= STYLES[style].bpm[1]);
      assert.equal(P.chords[7], 0, 'ends at home');
      for (const row of P.tune) {
        assert.equal(row.length, 16);
        assert.ok(row[0] != null || row.some((d) => d != null), 'a bar with no notes');
        for (const d of row) if (d != null) assert.ok(d >= 4 && d <= 14, `note out of range: ${d}`);
      }
    }
  }
});

test('the pieces vary', () => {
  const seen = new Set();
  for (let k = 0; k < 12; k++) seen.add(JSON.stringify(compose('city').tune));
  assert.ok(seen.size >= 10, `only ${seen.size} different tunes in 12`);
});
