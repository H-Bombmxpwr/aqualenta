// Which lion the charts, clues and Follow lead to: bronze while there's one left, silver only after (a charted lion
// isn't a found one). Lions built bare, without a scene: only the list and the saved data matter here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../src/world/layout.js'; // (first: the world's modules import each other in a ring)
import { Lions, CORE } from '../../src/missions/lions.js';

const L = CORE.length;
function lions(found, charts = {}) {
  const l = Object.create(Lions.prototype);
  l.h = { ui: { toast() {} } };
  l.seedKey = 'test';
  l.data = { core: CORE.filter((c) => found.includes(c.id)).map((c) => c.id), gold: {}, charts: {}, bought: {} };
  l.charts = charts;
  l.leads = new Map();
  l.lead = null;
  l._save = () => {};
  // the silver one right beside you, the bronze further and further off
  l.list = [{ id: 'silver', gold: true, x: 10, z: 0 }, ...CORE.map((c, i) => ({ id: c.id, core: i, x: 1000 + i * 100, z: 0 }))];
  return l;
}
const allBut = (...ids) => CORE.map((c) => c.id).filter((id) => !ids.includes(id));

test('a newly added bronze lion is charted before the silver one', () => {
  const l = lions(allBut('seaFortress'));
  assert.equal(l.count, L - 1);
  assert.equal(l.chart('exact', 0, 0).id, 'seaFortress');
  assert.equal(l.lead.id, 'seaFortress');
});

test('a charted bronze lion still comes before silver, and can be followed again for nothing', () => {
  const l = lions(allBut('seaFortress'), { seaFortress: 'exact' });
  assert.equal(l.chartTarget('exact', 0, 0), null, 'no chart sold past it to the silver one');
  assert.equal(l.chartedLead(0, 0).id, 'seaFortress');
  l.lead = l.chartLead(l.list[0], 'exact'); // (as a save already on the silver one's trail)
  assert.ok(l.follow(l.chartedLead(0, 0), true));
  assert.equal(l.lead.id, 'seaFortress');
  assert.equal(l.chartedLead(0, 0), null, 'nothing to offer once you are on its trail');
  assert.equal(l.bought, 0);
});

test('silver once every bronze lion is found', () => {
  const l = lions(allBut());
  assert.equal(l._nearest(0, 0).l.id, 'silver');
  assert.equal(l.chart('exact', 0, 0).id, 'silver');
});
