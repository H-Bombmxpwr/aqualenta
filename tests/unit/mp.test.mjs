// Multiplayer: the chat and name filter, and the relay (mp.js) end to end with real sockets on a spare port:
// two players in one world see each other, a third world is separate, chat is filtered and rate limited,
// only the opener sets the sky (and the next player takes over when they go), and the opener can remove someone.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { WebSocket } from 'ws';
import { cleanChat, cleanNick, cleanBoatName } from '../../src/net/filter.js';
import { attachMp, handleWorlds, resetRooms, ROOM_MAX } from '../../mp.js';

test('chat and names: swearing starred (through disguises), links dropped, innocent words left alone', () => {
  assert.equal(cleanChat('what the fuck'), 'what the ★★★★');
  assert.equal(cleanChat('f u c k this'), '★ ★ ★ ★ this');
  assert.equal(cleanChat('sh1t happens'), '★★★★ happens');
  for (const s of ['f.u.c.k', 'f*ck', '$hit', 'shιt', 'рussy', 'dumbass', 'kys', 'n1gger', 'fuuuuck', 'motherfucker']) assert.ok(cleanChat(s).includes('★'), `let through: ${s}`);
  for (const s of ['push it', 'nice canals', 'into the cockpit', 'the therapist', 'cumulus clouds', 'a class assassin', 'shiitake']) assert.ok(!cleanChat(s).includes('★'), `starred: ${s}`);
  assert.equal(cleanChat('see www.example.com now'), 'see [link] now');
  assert.equal(cleanChat('go to https://x.io/a'), 'go to [link]');
  assert.equal(cleanChat('a cocktail in Scunthorpe, spicy grapes, Dickens'), 'a cocktail in Scunthorpe, spicy grapes, Dickens');
  assert.equal(cleanChat('wheeeeeeeeeee'), 'wheee');
  assert.equal(cleanChat('x'.repeat(300)).length <= 120, true);
  assert.equal(cleanChat('   '), '');
  assert.equal(cleanNick('Gondoliera_7'), 'Gondoliera_7');
  assert.equal(cleanNick('<b>Bob</b>'), 'bBobb');
  assert.equal(cleanNick('fuckface'), 'Sailor');
  assert.equal(cleanNick(''), 'Sailor');
  // a boat's painted name: kept as a nickname is, but a rude one is painted out rather than renamed
  assert.equal(cleanBoatName('La Serenissima'), 'La Serenissima');
  assert.equal(cleanBoatName('fuckface'), '');
  assert.equal(cleanBoatName('x'.repeat(40)).length, 18);
});

let server, port;
before(async () => {
  server = http.createServer((req, res) => { if (!handleWorlds(req, res)) { res.writeHead(404); res.end(); } });
  attachMp(server, { perIp: ROOM_MAX + 4 });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
});
after(() => new Promise((r) => server.close(r)));

/** a test client: its messages queue up; next(t) waits for the next message of type t */
function client(seed, nick) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/mp?seed=${seed}&nick=${encodeURIComponent(nick)}`);
  const box = [], waiting = [];
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    const i = waiting.findIndex((w) => w.t === m.t);
    if (i >= 0) waiting.splice(i, 1)[0].resolve(m); else box.push(m);
  });
  const c = {
    ws,
    send: (m) => ws.send(JSON.stringify(m)),
    next: (t, ms = 2000) => {
      const i = box.findIndex((m) => m.t === t);
      if (i >= 0) return Promise.resolve(box.splice(i, 1)[0]);
      return new Promise((resolve, reject) => {
        const w = { t, resolve };
        waiting.push(w);
        setTimeout(() => { const k = waiting.indexOf(w); if (k >= 0) { waiting.splice(k, 1); reject(new Error(`${nick}: no '${t}' within ${ms} ms`)); } }, ms);
      });
    },
    none: async (t, ms = 300) => { await new Promise((r) => setTimeout(r, ms)); return !box.some((m) => m.t === t); },
    close: () => new Promise((r) => { if (ws.readyState === 3) return r(); ws.once('close', r); ws.close(); }),
  };
  return c;
}
const worlds = () => new Promise((r) => http.get(`http://127.0.0.1:${port}/api/worlds`, (res) => { let s = ''; res.on('data', (d) => (s += d)); res.on('end', () => r(JSON.parse(s).worlds)); }));

test('two players on one seed see each other; another seed is another world', async () => {
  resetRooms();
  const a = client('715b8c74', 'Ana'), wa = await a.next('welcome');
  assert.equal(wa.host, wa.id, 'the first one in opens the world');
  const b = client('715b8c74', 'Bo'), wb = await b.next('welcome');
  assert.deepEqual(wb.players.map((p) => p.nick), ['Ana']);
  assert.equal((await a.next('join')).nick, 'Bo');
  const c = client('deadbeef', 'Cy');
  await c.next('welcome');
  // a's boat reaches b, not c
  a.send({ t: 's', d: [10, 20, 1.5, 0, 4, 0.5, 0] });
  const s = await b.next('s');
  assert.equal(s.id, wa.id);
  assert.deepEqual(s.d.slice(0, 2), [10, 20]);
  assert.ok(await c.none('s'), 'a boat leaked into another world');
  // a malformed position is dropped
  a.send({ t: 's', d: [1, 2, 'x'] });
  assert.ok(await b.none('s'));
  // the lobby lists both worlds, the busy one first
  const w = await worlds();
  assert.deepEqual(w.map((x) => [x.seed, x.players]), [['715b8c74', 2], ['deadbeef', 1]]);
  assert.equal(w[0].host, 'Ana');
  // b leaves: a hears it
  await b.close();
  assert.equal((await a.next('leave')).id, wb.id);
  await Promise.all([a.close(), c.close()]);
});

test('what a boat’s E shows (and a horn) reaches the others; unknown keys and bad values are dropped', async () => {
  resetRooms();
  const a = client('fafa', 'Ana'), wa = await a.next('welcome');
  const b = client('fafa', 'Bo'); await b.next('welcome');
  a.send({ t: 'fx', fx: { f: 3.14, s: 2, p: [[1, 2, 0.5], [3, 4, 1]], m: [2, 31.5], o: [1, 2], w: [5, 6, 1.2, -0.9, 7, 8], q: [2, 10, -20, 1.57, 1, 6.5], i: [600, -300, 1.32], r: [1, 2.5, 10, 3, 20], b: [40, 50, 0.5], evil: 'x', k: ['no'] } });
  const got = await b.next('fx');
  assert.equal(got.id, wa.id);
  assert.deepEqual(got.fx, { f: 3.14, s: 2, p: [[1, 2, 0.5], [3, 4, 1]], m: [2, 31.5], o: [1, 2], w: [5, 6, 1.2, -0.9, 7, 8], q: [2, 10, -20, 1.57, 1, 6.5], i: [600, -300, 1.32], r: [1, 2.5, 10, 3, 20], b: [40, 50, 0.5] }, 'only the known keys, with numbers in them');
  a.send({ t: 'fx', fx: { p: [[[1]]] } }); // (too deep)
  assert.deepEqual((await b.next('fx')).fx, {});
  a.send({ t: 'fx', fx: 'nope' });
  assert.ok(await b.none('fx'), 'a malformed fx went through');
  a.send({ t: 'ev', e: 'horn' });
  assert.equal((await b.next('ev')).e, 'horn');
  for (const e of ['toot', 'cat-roar', 'cat-fish', 'cat-shoal', 'cat-swim']) {
    a.send({ t: 'ev', e });
    assert.equal((await b.next('ev')).e, e);
  }
  a.send({ t: 'ev', e: 'boom' });
  assert.ok(await b.none('ev'), 'an unknown event went through');
  a.send({ t: 'lion', l: 'gold:12,-4,2' });
  assert.equal((await b.next('lion')).l, 'gold:12,-4,2');
  a.send({ t: 'lion', l: '<b>' });
  assert.ok(await b.none('lion'), 'a made-up lion id went through');
  await Promise.all([a.close(), b.close()]);
});

test('a boat’s look: what the shop sells and the lions at home go through, anything else is dropped', async () => {
  const a = client('c0c0a', 'Anna'), b = client('c0c0a', 'Bepi');
  await Promise.all([a.next('welcome'), b.next('welcome')]);
  const skipper = { shirt: '#8e1f24', woman: true, hat: 'tricorn', top: 'jacket', face: 'shades' };
  a.send({ t: 'look', look: { type: 'dinghy', paint: { hull: '#b4683c', awning: 'red', lamp: 'paper', finish: 'gloss', font: 'block', extra: 'x' }, skipper, home: 5 } });
  const { look } = await b.next('look');
  assert.deepEqual(look.paint, { hull: '#b4683c', awning: 'red', lamp: 'paper', finish: 'gloss', font: 'block' });
  assert.deepEqual([look.skipper, look.home], [skipper, 5]);
  a.send({ t: 'look', look: { type: 'dinghy', paint: { awning: '<b>', lamp: 7, finish: 'x'.repeat(40) }, home: 1e12 } });
  const bad = (await b.next('look')).look;
  assert.deepEqual([bad.paint, bad.home], [{}, 0]);
  a.ws.close(); b.ws.close();
});

test('only the version of the game being served is let in: another may build another city from the same seed', async () => {
  resetRooms();
  const srv = http.createServer();
  attachMp(srv, { perIp: ROOM_MAX + 4, build: 'index-New1.js' });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const first = (v) => new Promise((r) => { const ws = new WebSocket(`ws://127.0.0.1:${srv.address().port}/mp?seed=abc&nick=Ana${v}`); ws.on('message', (raw) => { r(JSON.parse(raw)); ws.close(); }); });
  try {
    assert.deepEqual(await first('&v=index-Old1.js'), { t: 'no', why: 'old' });
    assert.deepEqual(await first(''), { t: 'no', why: 'old' }, 'a page from before versions were asked for');
    assert.equal((await first('&v=index-New1.js')).t, 'welcome');
  } finally {
    const any = http.createServer();
    attachMp(any, { perIp: ROOM_MAX + 4 }); // (any version again, for the rest)
    any.emit('close'); // (its heartbeat with it)
    await new Promise((r) => { srv.close(r); srv.closeAllConnections(); });
  }
});

test('the shipyard’s gun: a shot goes to everyone, a hit only to the one struck, a sinking to everyone', async () => {
  resetRooms();
  const a = client('abab', 'Ana'), wa = await a.next('welcome');
  const b = client('abab', 'Bo'), wb = await b.next('welcome');
  const c = client('abab', 'Cy'); await c.next('welcome');
  a.send({ t: 'gun', op: 'shot', at: [0.3, -0.1] });
  assert.deepEqual(await b.next('gun'), { t: 'gun', op: 'shot', from: wa.id, at: [0.3, -0.1] });
  assert.equal((await c.next('gun')).op, 'shot');
  a.send({ t: 'gun', op: 'hit', to: wb.id });
  assert.deepEqual(await b.next('gun'), { t: 'gun', op: 'hit', from: wa.id });
  assert.ok(await c.none('gun'), 'a hit went to somebody else');
  b.send({ t: 'gun', op: 'sunk', by: wa.id });
  assert.deepEqual(await a.next('gun'), { t: 'gun', op: 'sunk', from: wb.id, by: wa.id });
  assert.equal((await c.next('gun')).by, wa.id);
  for (const bad of [{ op: 'shot', at: [9, 0] }, { op: 'shot', at: ['x', 0] }, { op: 'hit', to: 999 }, { op: 'sunk', by: 999 }, { op: 'boom' }]) a.send({ t: 'gun', ...bad });
  assert.ok(await b.none('gun'), 'a malformed one went through');
  await Promise.all([a.close(), b.close(), c.close()]);
});

test('chat is filtered, echoed to the sender and rate limited', async () => {
  resetRooms();
  const a = client('aaaa', 'Ana'); await a.next('welcome');
  const b = client('aaaa', 'Bo'); await b.next('welcome');
  a.send({ t: 'chat', text: 'shit, visit www.spam.com' });
  const got = await b.next('chat');
  assert.equal(got.text, '★★★★, visit [link]');
  assert.equal(got.nick, 'Ana');
  assert.equal((await a.next('chat')).text, got.text, 'the sender sees what everyone saw');
  a.send({ t: 'chat', text: 'again straight away' });
  await a.next('slow');
  assert.ok(await b.none('chat'), 'a second line inside two seconds went through');
  await Promise.all([a.close(), b.close()]);
});

test('only the opener sets the sky; when they go the next one takes over', async () => {
  resetRooms();
  const a = client('bbbb', 'Ana'), wa = await a.next('welcome');
  const b = client('bbbb', 'Bo'), wb = await b.next('welcome');
  b.send({ t: 'sky', sky: { clock: 3, wx: 'storm', tide: 'alta' } });
  assert.ok(await a.none('sky'), 'a joiner changed the sky');
  a.send({ t: 'sky', sky: { clock: 19.5, cycle: true, dm: 30, wx: 'fog', tide: 'auto' } });
  const sky = (await b.next('sky')).sky;
  assert.equal(sky.clock, 19.5); assert.equal(sky.wx, 'fog');
  // someone joining late gets the sky with their welcome
  const c = client('bbbb', 'Cy'), wc = await c.next('welcome');
  assert.equal(wc.sky.wx, 'fog');
  assert.equal(wc.host, wa.id);
  await a.close();
  assert.equal((await b.next('host')).id, wb.id, 'the next to have joined should take over');
  await Promise.all([b.close(), c.close()]);
});

test('the opener can remove someone, and they can’t come straight back', async () => {
  resetRooms();
  const a = client('cccc', 'Ana'); await a.next('welcome');
  const b = client('cccc', 'Bo'), wb = await b.next('welcome');
  b.send({ t: 'kick', id: 1 });
  assert.ok(await a.none('kicked'), 'a joiner removed the opener');
  a.send({ t: 'kick', id: wb.id });
  await b.next('kicked');
  assert.equal((await a.next('leave')).id, wb.id);
  const again = client('cccc', 'Bo');
  assert.equal((await again.next('no')).why, 'removed');
  await Promise.all([a.close(), again.close()]);
});

test('a world holds ROOM_MAX players; a bad seed is turned away', async () => {
  resetRooms();
  const cs = [];
  for (let i = 0; i < ROOM_MAX; i++) { const c = client('dddd', 'P' + i); await c.next('welcome'); cs.push(c); }
  const extra = client('dddd', 'Late');
  assert.equal((await extra.next('no')).why, 'full');
  const bad = client('not-a-seed', 'X');
  assert.equal((await bad.next('no')).why, 'bad world');
  // one address can't hold more than its share of sockets
  // (the cap here is ROOM_MAX + 4 and 16 are held: of five more, at least the last is turned away)
  const flood = [];
  for (let i = 0; i < 5; i++) flood.push(client('eeee', 'F' + i));
  const quiet = (p) => p.catch(() => null); // (whichever of the two doesn't come times out later: not a failure)
  const first = await Promise.all(flood.map((c) => Promise.race([quiet(c.next('welcome')), quiet(c.next('no'))])));
  assert.ok(first.some((m) => m && m.t === 'no' && m.why === 'busy'), 'one address held more sockets than allowed');
  await Promise.all([...cs, extra, bad, ...flood].map((c) => c.close()));
});

test('a shared race: invites reach only the players named, the course and results go through, bad ones are dropped', async () => {
  resetRooms();
  const a = client('ffff', 'Ana'), wa = await a.next('welcome');
  const b = client('ffff', 'Bo'), wb = await b.next('welcome');
  const c = client('ffff', 'Cy'); await c.next('welcome');
  // Ana asks Bo only (Cy is too far off)
  a.send({ t: 'race', op: 'invite', to: [wb.id], rid: 7, type: 'sprint', boat: 'runabout', under: true });
  const inv = await b.next('race');
  assert.deepEqual([inv.op, inv.from, inv.rid, inv.type, inv.boat, inv.under], ['invite', wa.id, 7, 'sprint', 'runabout', true]);
  assert.ok(await c.none('race'), 'an invite reached someone it didn’t name');
  // Bo joins; Ana sends the course and his place on the line
  b.send({ t: 'race', op: 'join', to: [wa.id], rid: 7 });
  assert.equal((await a.next('race')).op, 'join');
  const course = { s: [10, 20, 0.5], g: [[30, 40, 0.6, 0.8, 9, 85], [60, 80, 0.6, 0.8, 9, 170]] };
  a.send({ t: 'race', op: 'go', to: [wb.id], rid: 7, type: 'sprint', boat: 'runabout', course, racers: [wa.id, wb.id], slots: [[wb.id, 8, 15, 0.5]] });
  const go = await b.next('race');
  assert.deepEqual(go.course, course);
  assert.deepEqual(go.slots, [[wb.id, 8, 15, 0.5]]);
  // gates and times both ways; a time that isn't one is dropped
  b.send({ t: 'race', op: 'gate', to: [wa.id], rid: 7, i: 0 });
  assert.equal((await a.next('race')).i, 0);
  b.send({ t: 'race', op: 'res', to: [wa.id], rid: 7, time: 'fast' });
  assert.ok(await a.none('race'), 'a bad time went through');
  b.send({ t: 'race', op: 'res', to: [wa.id], rid: 7, time: 42.5 });
  assert.equal((await a.next('race')).time, 42.5);
  b.send({ t: 'race', op: 'res', to: [wa.id], rid: 7, time: null });
  assert.equal((await a.next('race')).time, null, 'out of the race (null) should go through');
  // a trial kind that can't be shared, an unknown step, a course with junk in it: dropped
  a.send({ t: 'race', op: 'invite', to: [wb.id], rid: 8, type: 'timeattack', boat: 'runabout' });
  a.send({ t: 'race', op: 'boom', to: [wb.id], rid: 8 });
  a.send({ t: 'race', op: 'go', to: [wb.id], rid: 8, type: 'sprint', boat: 'runabout', course: { s: [1, 2, 3], g: [['x']] }, racers: [wa.id], slots: [] });
  assert.ok(await b.none('race'), 'a bad race message went through');
  await Promise.all([a.close(), b.close(), c.close()]);
});
