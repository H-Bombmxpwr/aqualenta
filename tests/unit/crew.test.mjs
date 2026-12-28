// Sailing together: what a joined job pays, who takes up a boat of the traffic, and the relay's side of it (mp.js):
// jobs and traffic only to the players named, signals and pings to everyone, bad ones and too many dropped.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { WebSocket } from 'ws';
import { attachMp, resetRooms, ROOM_MAX } from '../../mp.js';
import { share } from '../../src/net/crew.js';
import { heir, SEEN } from '../../src/net/sharedTraffic.js';
import { SIGNALS } from '../../src/net/signals.js';

test('a job done together pays everyone who gets there in full, and no one who doesn’t', () => {
  assert.equal(share(80, 20, 0), 80);
  assert.equal(share(80, 200, 10), null, 'still on the way');
  assert.equal(share(80, 50, 89), 80, 'late, but there');
  assert.equal(share(80, 200, 91), 0, 'too late');
});

test('a boat left behind goes to the first to have joined of those near it', () => {
  const at = (id, x) => ({ id, x, z: 0 });
  assert.equal(heir([at(7, 100), at(3, 200), at(1, SEEN + 50)], 0, 0), 3);
  assert.equal(heir([at(7, SEEN + 1)], 0, 0), null);
});

let server, port;
before(async () => {
  server = http.createServer((req, res) => res.end());
  attachMp(server, { perIp: ROOM_MAX });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
});
after(() => new Promise((r) => server.close(r)));

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function player(nick) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/mp?seed=715b8c74&nick=${nick}`), got = [];
  ws.on('message', (raw) => got.push(JSON.parse(raw)));
  while (!got.some((m) => m.t === 'welcome')) await wait(10);
  return { ws, id: got[0].id, send: (m) => ws.send(JSON.stringify(m)), take: (t) => { const out = got.filter((m) => m.t === t); got.length = 0; return out; } };
}

test('the relay: jobs and traffic to those named, signals and pings to all, the rest dropped', async () => {
  resetRooms();
  const a = await player('Ana'), b = await player('Bo'), c = await player('Cleo');
  // a job
  a.send({ t: 'crew', op: 'ask', to: [b.id], kid: 5, kind: 'fare', x: 10, z: -20, name: 'typed in' });
  await wait(80);
  assert.deepEqual(b.take('crew'), [{ t: 'crew', from: a.id, op: 'ask', kid: 5, kind: 'fare', x: 10, z: -20 }]);
  assert.equal(c.take('crew').length, 0);
  for (const bad of [{ op: 'ask', kid: 5, kind: 'heist', x: 0, z: 0 }, { op: 'done', kid: 5, pay: 1e6 }, { op: 'done', kid: 5, pay: -5 }, { op: 'join', kid: 'x' }, { op: 'nope', kid: 5 }]) a.send({ t: 'crew', to: [b.id], ...bad });
  a.send({ t: 'crew', op: 'done', to: [b.id], kid: 5, pay: 64 });
  await wait(80);
  assert.deepEqual(b.take('crew').map((m) => [m.op, m.pay]), [['done', 64]]);
  // the traffic
  const boat = [123, 2, 10.123, 20, 1.5, 3, 0];
  a.send({ t: 'tr', to: [b.id], b: [boat] });
  a.send({ t: 'tr', to: [b.id], b: [[1, 2, 3]] });
  a.send({ t: 'tr', to: [b.id], b: Array(37).fill(boat) });
  a.send({ t: 'tr', to: 'all', b: [boat] });
  await wait(80);
  assert.deepEqual(b.take('tr'), [{ t: 'tr', from: a.id, b: [[123, 2, 10.12, 20, 1.5, 3, 0]] }]);
  assert.equal(c.take('tr').length, 0);
  // signals and pings: to everyone else, and not two at once
  a.send({ t: 'sig', i: SIGNALS.length - 1 }); a.send({ t: 'sig', i: 0 });
  a.send({ t: 'ping', x: 5.4, z: 6 }); a.send({ t: 'ping', x: 1, z: 1 });
  b.send({ t: 'sig', i: 'Ahoy' }); b.send({ t: 'ping', x: 1e9, z: 0 });
  await wait(80);
  assert.deepEqual(c.take('sig'), [{ t: 'sig', id: a.id, i: SIGNALS.length - 1 }]);
  assert.deepEqual(b.take('ping'), [{ t: 'ping', id: a.id, x: 5, z: 6 }]);
  assert.equal(a.take('sig').length + a.take('ping').length, 0);
  // (the server ends its side when the sockets go)
  for (const p of [a, b, c]) p.ws.close();
  await wait(50);
});
