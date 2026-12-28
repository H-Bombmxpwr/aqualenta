// The lion you're after and what you know of it: always one, unknown, then a circle, then a pin; bronze while there's
// one left, silver only after. Lions built bare, without a scene: only the list and the saved data matter here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../src/world/layout.js'; // (first: the world's modules import each other in a ring)
import { Lions, CORE } from '../../src/missions/lions/index.js';

const said = [];
function lions(found, saved = {}) {
  const l = Object.create(Lions.prototype);
  l.h = { ui: { toast: (t) => said.push(t) }, audio: { chime() {}, fanfare() {} }, jobs: { earn() {} }, onTaken: (id) => (l.told = id) };
  l.seedKey = 'test';
  l.data = { core: CORE.filter((c) => found.includes(c.id)).map((c) => c.id), gold: {}, charts: { test: saved }, bought: {} };
  l._save = () => {};
  l.quietUntil = 0;
  // the silver one right beside you, the bronze further and further off
  l.list = [{ id: 'silver', gold: true, x: 10, z: 0 }, ...CORE.map((c, i) => ({ id: c.id, core: i, x: 1000 + i * 100, z: 0 }))];
  l._setupClues();
  return l;
}
const allBut = (...ids) => CORE.map((c) => c.id).filter((id) => !ids.includes(id));

test('one lion at a time: unknown, a clue circles it, a chart pins it', () => {
  const l = lions([]), first = CORE[0].id;
  assert.equal(l.current.id, first, 'the nearest bronze one');
  assert.equal(l.lead, null, 'nothing known: no arrow');
  assert.ok(l.clueOk);
  assert.match(l.clue(0, 0).text, /winged lion/);
  assert.equal(l.lead.pin, false);
  assert.ok(Math.hypot(l.lead.x - 1000, l.lead.z) < l.lead.r, 'the lion is inside its circle');
  assert.equal(l.clue(0, 0), null, 'no second clue to a lion you have one to');
  assert.equal(l.price, 120);
  assert.equal(l.chart().id, first);
  assert.deepEqual([l.lead.x, l.lead.z, l.lead.pin], [1000, 0, true]);
  assert.equal(l.chart(), null, 'nor a second chart');
  assert.equal(l.price, 145);
});

test('the current lion stays the same as you move, until it’s found or you pick another', () => {
  const l = lions([]);
  l._pp = { x: 0, z: 0 };
  assert.equal(l.current.id, CORE[0].id);
  l._pp = { x: 1500, z: 0 };
  assert.equal(l.current.id, CORE[0].id);
  l.pick(CORE[9].id);
  assert.equal(l.current.id, CORE[9].id);
  l._found(l.current);
  assert.equal(l.told, CORE[9].id, 'friends are told');
  assert.equal(l.current.id, CORE[5].id, 'then the nearest to where you are');
  assert.equal(l.clueOk, false, 'and no clue at once');
});

test('the arrow put away comes back with a pick, and the clue is still on the maps', () => {
  const l = lions([]);
  l.clue(0, 0);
  l.stopFollowing();
  assert.equal(l.lead, null);
  assert.equal(l.markers.length, 1);
  l.pick(l.current.id);
  assert.ok(l.lead);
});

test('an older save: its charts carry over, a rough one as a circle, an exact one as a pin, and come first', () => {
  const l = lions([], { port: 'exact', lido: 'rough' });
  assert.equal(l.current.id, 'lido', 'the nearest you know something of');
  assert.equal(l.known(l.current), 'circle');
  assert.deepEqual(l.markers.map((m) => m.kind).sort(), ['lion', 'lionArea']);
});

test('silver once every bronze lion is found', () => {
  assert.equal(lions(allBut('seaFortress'), { silver: 'exact' }).current.id, 'seaFortress', 'even with a chart to the silver one');
  const l = lions(allBut());
  assert.equal(l.current.id, 'silver');
  assert.ok(l.silverKnown);
  assert.equal(lions([]).silverKnown, false);
});

test('a friend’s find counts for you beside them, once, and isn’t passed on again', () => {
  const l = lions([]);
  l._pp = { x: 0, z: 0 };
  l.sharedFind('marsh', { x: 200, z: 0, nick: 'Ada' });
  assert.equal(l.count, 0, 'too far off');
  l.sharedFind('marsh', { x: 40, z: 0, nick: 'Ada' });
  l.sharedFind('marsh', { x: 40, z: 0, nick: 'Ada' });
  assert.equal(l.count, 1);
  assert.equal(l.told, undefined);
  assert.match(said.at(-1), /^Ada found it/);
});
