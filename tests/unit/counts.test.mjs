// Counts written out in words or digits across the README, the docs, the page and the code's comments must match
// the game: how many bronze lions there are (CORE) and how many kinds of region (KINDS). Adding a place changes
// both, and the written-out ones drifted ("ten region lions" lingered a whole place behind).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import '../../src/world/layout.js'; // (first: what the lions import needs it loaded)
import { CORE } from '../../src/missions/lions/index.js';
import { KINDS } from '../../src/world/regions/index.js';
import { BOAT_ORDER, BIG_SHIPS } from '../../src/boats/playerBoats.js';

const ROOT = join(import.meta.dirname, '../..');
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
for (let k = 1; k < 10; k++) WORDS.push(`twenty-${WORDS[k]}`);
const num = (w) => (/^\d+$/.test(w) ? +w : WORDS.indexOf(w.toLowerCase()));
const N = '(\\d+|' + WORDS.toReversed().join('|') + ')'; // ("twenty-one" before "twenty")

// what each count is, and how it's written: (the number is the first group)
const RULES = [
  { what: 'bronze lions', want: CORE.length, re: [`${N} (?:bronze|core) lions`, `collect ${N} lions`] },
  { what: 'kinds of region', want: Object.keys(KINDS).length, re: [`${N} (?:\\*\\*)?regions?\\b(?! lions)`, `${N} region kinds`, `${N} kinds of (?:\\*\\*)?(?:region|place)`] },
  // (the lions aboard a gilded boat: off every kind with a shore, inside the shipyard giant; the trench's stands on its floor)
  { what: 'region lions on boats', want: Object.values(KINDS).filter((k) => !k.lionSpot || k.lionAfloat).length, re: [`${N} region lions`] },
  { what: 'boats in the list', want: BOAT_ORDER.length, re: [`${N} boats to switch`, `${N} to drive, from`] },
  { what: 'big ships', want: BIG_SHIPS.length, re: [`${N} big ships for`, `a card of the ${N}\\b`] },
];
const MIN = 5; // (smaller numbers are about something else: "two regions side by side")

function* files(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { if (!['_build', '_static', 'node_modules'].includes(f)) yield* files(p); }
    else if (['.md', '.js', '.css', '.html'].includes(extname(p))) yield p;
  }
}

test('no emoji in anything the game says (the stars of the chat filter and the ratings aside)', () => {
  const found = [];
  for (const f of [join(ROOT, 'index.html'), ...files(join(ROOT, 'src'))]) if (/\.(js|html)$/.test(f)) {
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (/(?![★↗▶◀])\p{Extended_Pictographic}/u.test(line)) found.push(`${relative(ROOT, f)}:${i + 1}`);
    });
  }
  assert.deepEqual(found, []);
});

test('every written-out count of lions, regions and boats matches the game', () => {
  const where = [join(ROOT, 'README.md'), join(ROOT, 'index.html'), ...files(join(ROOT, 'docs')), ...files(join(ROOT, 'src'))];
  const wrong = [];
  for (const f of where) {
    const lines = readFileSync(f, 'utf8').split('\n');
    lines.forEach((line, i) => {
      for (const r of RULES) for (const src of r.re) for (const m of line.matchAll(new RegExp(src, 'gi'))) {
        const n = num(m[1]);
        if (n >= MIN && n !== r.want) wrong.push(`${relative(ROOT, f)}:${i + 1}: "${m[0]}" (there are ${r.want} ${r.what})`);
      }
    });
  }
  assert.deepEqual(wrong, [], `stale counts:\n${wrong.join('\n')}`);
});
