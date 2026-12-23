// Touch wording: messages written for the keyboard name the touch buttons on a phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forTouch } from '../../src/ui/touchText.js';

const t = (s) => forTouch(s, true);

test('touch text: key names become buttons, the rest of the sentence stays', () => {
  assert.equal(t('Come down (E) over the boat'), 'Come down over the boat');
  assert.equal(t('You’re here: stop and press E to sell'), 'You’re here: stop and tap ✦ to sell');
  assert.equal(t('Deep · 19 m · E: rise'), 'Deep · 19 m · Tap ✦: rise');
  assert.equal(t('E: send a water-skier out on the tow line.'), 'Tap ✦: send a water-skier out on the tow line.');
  assert.equal(t('Landed · E to take off'), 'Landed · ✦ to take off');
  assert.equal(t('Follow the gold line, then E to sell'), 'Follow the gold line, then ✦ to sell');
  assert.equal(t('Bite! Strike now! (J)'), 'Bite! Strike now!');
});

test('touch text: ordinary capitals and words are left alone, and a computer sees the original', () => {
  assert.equal(t('A lion… but it hides from motorboats'), 'A lion… but it hides from motorboats');
  assert.equal(t('Periscope depth: as deep as it goes here'), 'Periscope depth: as deep as it goes here');
  assert.equal(forTouch('Landed · E to take off', false), 'Landed · E to take off');
});
