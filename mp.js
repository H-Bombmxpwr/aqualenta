// Multiplayer: one room per world seed, held in memory on this one server. The world itself is built from the
// seed on every player's own machine, so only the boats travel: each player sends where their boat is about ten
// times a second and the room passes it on to the others. The server runs no game; it relays, checks sizes and
// rates, filters chat and nicknames (src/net/filter.js), and keeps the room's sky (its opener's clock, weather
// and tide) for anyone joining. Nothing is stored: a room is gone when its last player leaves.
//
//   WebSocket /mp?seed=<hex>&nick=<name>   join (or open) that world
//   GET /api/worlds                       the open worlds, for the lobby
//
// A socket is open only while someone has their world open or has joined one, so with nobody in multiplayer
// the server sleeps as before (Railway bills it only while it's awake).
import { WebSocketServer } from 'ws';
import { cleanChat, cleanNick, cleanBoatName } from './src/net/filter.js';

export const ROOM_MAX = 16; // players in one world
const ROOMS_MAX = 300; // worlds open at once on this server
const MSG_MAX = 2048; // bytes in one message
const RATE = 40; // messages a second a client may send (it sends ~12, ~22 while its E shows something moving, 4 more with other players near): past this they're dropped
const CHAT_GAP = 2000; // ms between one player's chat lines
const NICK_GAP = 5000; // ms between one player's name changes
const GAPS = { sig: 1000, ping: 2000 }; // ms between one player's signals, and map pings
const PER_SEC = { crew: 12, tr: 10 }; // job messages and lists of traffic a second (a few go at once, to different players)
const PING = 25000; // ms between heartbeats: a socket that misses one is closed
const PER_IP = 4; // sockets from one address at once (a family on one router, not one script filling the worlds)
let perIpMax = PER_IP, build = null;
const WEATHERS = new Set(['clear', 'rain', 'fog', 'storm']);
const TIDES = new Set(['auto', 'low', 'high', 'alta']);
const TYPE = /^[a-z][a-z0-9]{1,15}$/;
const HEX = /^#[0-9a-f]{6}$/i;

const rooms = new Map(); // seed -> { seed, players: Map<id, player>, host, sky, banned: Set<ip> }
let nextId = 1;
const perIp = new Map(); // address -> open sockets

const send = (p, msg) => { if (p.ws.readyState === 1) p.ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); };
function broadcast(room, msg, except = null) {
  const s = JSON.stringify(msg);
  for (const p of room.players.values()) if (p !== except) send(p, s);
}
const pub = (p) => ({ id: p.id, nick: p.nick, look: p.look, where: p.where });

// what a client says about its boat and its sky, checked field by field (anything else is dropped)
const KIND = /^[a-z]{1,16}$/; // a kind of flag, awning, lettering...
function cleanLook(l) {
  if (!l || typeof l !== 'object' || !TYPE.test(l.type)) return null;
  const paint = {};
  for (const k of ['hull', 'trim', 'uph', 'letters']) if (l.paint && HEX.test(l.paint[k])) paint[k] = l.paint[k];
  for (const k of ['font', 'finish', 'awning', 'lamp']) if (l.paint && KIND.test(l.paint[k])) paint[k] = l.paint[k];
  // (each boat's own flag and name: a flag by its kind's name, the name filtered as nicknames are)
  if (l.paint && KIND.test(l.paint.flag)) paint.flag = l.paint.flag;
  if (l.paint && l.paint.name) { const n = cleanBoatName(l.paint.name); if (n) paint.name = n; }
  return {
    type: l.type, paint,
    fig: ['bronze', 'silver', 'gold'].includes(l.fig) ? l.fig : l.fig === true ? 'bronze' : false,
    lantern: l.lantern === true,
    home: Number.isInteger(l.home) && l.home > 0 && l.home < 2 ** 20 ? l.home : 0, // (the lions on their Lion Quay, a bit each)
    skipper: l.skipper && typeof l.skipper === 'object' ? Object.fromEntries(Object.entries(l.skipper).filter(([k, v]) => /^[a-z]{1,12}$/i.test(k) && (typeof v === 'number' || typeof v === 'boolean' || (typeof v === 'string' && v.length < 16))).slice(0, 8)) : null,
  };
}
function cleanSky(s) {
  if (!s || typeof s !== 'object') return null;
  const clock = Number(s.clock), dm = Number(s.dm);
  if (!(clock >= 0 && clock < 24)) return null;
  return { clock, cycle: !!s.cycle, dm: dm >= 2 && dm <= 240 ? dm : 30, wx: WEATHERS.has(s.wx) ? s.wx : 'clear', tide: TIDES.has(s.tide) ? s.tide : 'auto', at: Date.now() };
}
// what a boat's E shows (src/net/fx.js): only its known keys, each a number or a short list of numbers (or of
// lists of numbers: the police boats after it), anything else dropped
const FX_KEYS = new Set(['f', 's', 'j', 'k', 'c', 'g', 'h', 'p', 'a', 'm', 'o', 'w', 'q', 'i', 'r', 'b', 'l', 'e', 't', 'u']);
const fxNum = (v) => Number.isFinite(v) && Math.abs(v) < 1e6;
const fxVal = (v, deep) => fxNum(v) || (Array.isArray(v) && v.length <= 8 && v.every((q) => fxNum(q) || (deep && fxVal(q, false))));
function cleanFx(f) {
  if (!f || typeof f !== 'object' || Array.isArray(f)) return null;
  const out = {};
  for (const [k, v] of Object.entries(f)) if (FX_KEYS.has(k) && fxVal(v, k === 'p')) out[k] = v;
  return out;
}
const EVENTS = new Set(['horn', 'fog', 'splash', 'toot', 'cat-roar', 'cat-fish', 'cat-shoal', 'cat-swim']);
const LION = /^[\w:,-]{1,48}$/; // a lion's id: 'marsh', 'gold:12,-4,2'
const cleanWhere = (w) => String(w ?? '').replace(/[^\p{L}\p{N} ,'·-]/gu, '').slice(0, 32);

// a shared race (src/net/race.js): the starter invites the players near them, those who join are sent the course
// and their places on the start line, and each racer tells the others their gates and their time. The server runs
// none of it: it checks each message's fields and passes it only to the players it names (`to`)
const RACES = new Set(['sprint', 'tour', 'regatta']);
const num = (v, lim) => Number.isFinite(v) && Math.abs(v) <= lim;
const ids = (a, n) => (Array.isArray(a) && a.length <= n && a.every((v) => Number.isInteger(v) && v > 0) ? a : null);
function cleanRace(m) {
  const to = ids(m.to, ROOM_MAX - 1);
  if (!to || !Number.isInteger(m.rid) || m.rid < 0 || m.rid > 1e9) return null;
  const base = { op: m.op, rid: m.rid };
  switch (m.op) {
    case 'invite':
      return RACES.has(m.type) && TYPE.test(m.boat) ? { to, msg: { ...base, type: m.type, boat: m.boat, under: !!m.under } } : null;
    case 'join': return { to, msg: base };
    case 'go': {
      const c = m.course, slots = m.slots, racers = ids(m.racers, ROOM_MAX);
      if (!RACES.has(m.type) || !TYPE.test(m.boat) || !racers || !c || !Array.isArray(c.s) || c.s.length !== 3 || !c.s.every((v) => num(v, 1e6))) return null;
      if (!Array.isArray(c.g) || !c.g.length || c.g.length > 40 || !c.g.every((g) => Array.isArray(g) && g.length === 6 && g.every((v) => num(v, 1e6)))) return null;
      if (!Array.isArray(slots) || slots.length > ROOM_MAX || !slots.every((q) => Array.isArray(q) && q.length === 4 && Number.isInteger(q[0]) && q.slice(1).every((v) => num(v, 1e6)))) return null;
      return { to, msg: { ...base, type: m.type, boat: m.boat, under: !!m.under, course: { s: c.s, g: c.g }, slots, racers } };
    }
    case 'gate': return Number.isInteger(m.i) && m.i >= 0 && m.i < 100 ? { to, msg: { ...base, i: m.i } } : null;
    case 'res': return m.time === null || (num(m.time, 3600) && m.time > 0) ? { to, msg: { ...base, time: m.time } } : null;
  }
  return null;
}

// sailing together: a job shared with the players near (src/net/crew.js) and the traffic one player's game runs, for
// the others round about (src/net/sharedTraffic.js). Both go only to the players they name
const JOBS = new Set(['fare', 'load']);
function cleanCrew(m) {
  const to = ids(m.to, ROOM_MAX - 1);
  if (!to || !Number.isInteger(m.kid) || m.kid < 0 || m.kid > 1e9) return null;
  const base = { op: m.op, kid: m.kid };
  switch (m.op) {
    case 'ask': return JOBS.has(m.kind) && num(m.x, 1e6) && num(m.z, 1e6) ? { to, msg: { ...base, kind: m.kind, x: m.x, z: m.z } } : null;
    case 'join': case 'out': case 'off': return { to, msg: base };
    case 'done': return num(m.pay, 1000) && m.pay >= 0 ? { to, msg: { ...base, pay: Math.round(m.pay) } } : null;
  }
  return null;
}
const TRAFFIC_MAX = 36; // boats in one list
const r2 = (v) => Math.round(v * 100) / 100;
/** a boat of the traffic: [its number, its kind, x, z, heading, speed, a flag or a player's id] */
const isTrafficBoat = (q) => Array.isArray(q) && q.length === 7 && q.every((v) => num(v, 1e9)) && Math.abs(q[2]) <= 1e6 && Math.abs(q[3]) <= 1e6
  && [0, 1, 6].every((k) => Number.isInteger(q[k])) && q[1] >= 0 && q[1] < 64 && Math.abs(q[5]) < 60;
function cleanTraffic(m) {
  const to = ids(m.to, ROOM_MAX - 1);
  if (!to || !Array.isArray(m.b) || m.b.length > TRAFFIC_MAX || !m.b.every(isTrafficBoat)) return null;
  return { to, msg: { b: m.b.map(([n, k, x, z, h, v, g]) => [n, k, r2(x), r2(z), r2(h), r2(v), g]) } };
}
const passOn = (room, p, t, r) => {
  const s = JSON.stringify({ t, from: p.id, ...r.msg });
  for (const id of new Set(r.to)) { const q = room.players.get(id); if (q && q !== p) send(q, s); }
};

function leave(room, p) {
  if (!room.players.delete(p.id)) return;
  if (!room.players.size) { rooms.delete(room.seed); return; }
  broadcast(room, { t: 'leave', id: p.id });
  if (room.host === p.id) {
    // the next to have joined keeps the sky going
    room.host = room.players.keys().next().value;
    broadcast(room, { t: 'host', id: room.host });
  }
}

function onMessage(room, p, raw) {
  const now = Date.now();
  if (now - p.rateT > 1000) { p.rateT = now; p.rateN = 0; p.count = {}; }
  if (++p.rateN > RATE) return;
  let m;
  try { m = JSON.parse(raw); } catch { return; }
  if (!m || typeof m !== 'object') return;
  if (Object.hasOwn(GAPS, m.t)) {
    if (now - (p.gapT[m.t] || 0) < GAPS[m.t]) return;
    p.gapT[m.t] = now;
  }
  if (Object.hasOwn(PER_SEC, m.t) && (p.count[m.t] = (p.count[m.t] || 0) + 1) > PER_SEC[m.t]) return;
  switch (m.t) {
    case 's': {
      // the boat: [x, z, heading, lift, speed, throttle, flags]
      const d = m.d;
      if (!Array.isArray(d) || d.length !== 7 || !d.every(Number.isFinite) || Math.abs(d[0]) > 1e6 || Math.abs(d[1]) > 1e6) return;
      broadcast(room, { t: 's', id: p.id, d: d.map((v, i) => (i < 2 ? Math.round(v * 100) / 100 : Math.round(v * 1000) / 1000)) }, p);
      break;
    }
    case 'look': {
      const look = cleanLook(m.look);
      if (!look) return;
      p.look = look;
      broadcast(room, { t: 'look', id: p.id, look }, p);
      break;
    }
    case 'fx': {
      const fx = cleanFx(m.fx);
      if (fx) broadcast(room, { t: 'fx', id: p.id, fx }, p);
      break;
    }
    case 'ev':
      if (EVENTS.has(m.e)) broadcast(room, { t: 'ev', id: p.id, e: m.e }, p);
      break;
    case 'lion': // they've found this world's lion of that id: whoever's beside them gets it too (missions/lions)
      if (typeof m.l === 'string' && LION.test(m.l)) broadcast(room, { t: 'lion', id: p.id, l: m.l }, p);
      break;
    case 'nick':
      if (now - p.nickT < NICK_GAP) return; // (a finished name now and then, not a stream of them)
      p.nickT = now;
      p.nick = cleanNick(m.nick);
      broadcast(room, { t: 'nick', id: p.id, nick: p.nick });
      break;
    case 'where':
      p.where = cleanWhere(m.where);
      break;
    case 'sky': {
      if (room.host !== p.id) return; // (only the world's opener sets its sky)
      const sky = cleanSky(m.sky);
      if (!sky) return;
      room.sky = sky;
      broadcast(room, { t: 'sky', sky }, p);
      break;
    }
    case 'chat': {
      if (now - p.chatT < CHAT_GAP) return send(p, { t: 'slow' });
      const text = cleanChat(m.text);
      if (!text) return;
      p.chatT = now;
      broadcast(room, { t: 'chat', id: p.id, nick: p.nick, text }); // (to the sender too: what everyone saw)
      break;
    }
    case 'race': {
      const r = cleanRace(m);
      if (r) passOn(room, p, 'race', r);
      break;
    }
    case 'crew': {
      const r = cleanCrew(m);
      if (r) passOn(room, p, 'crew', r);
      break;
    }
    case 'tr': {
      const r = cleanTraffic(m);
      if (r) passOn(room, p, 'tr', r);
      break;
    }
    case 'sig': // one of the set phrases over their boat (src/net/signals.js), by its number
      if (Number.isInteger(m.i) && m.i >= 0 && m.i < 16) broadcast(room, { t: 'sig', id: p.id, i: m.i }, p);
      break;
    case 'ping': // "look here": a spot on everyone's maps
      if (num(m.x, 1e6) && num(m.z, 1e6)) broadcast(room, { t: 'ping', id: p.id, x: Math.round(m.x), z: Math.round(m.z) }, p);
      break;
    case 'gun': {
      // the walled shipyard's gun (src/net/gunfire.js): a shot for everyone to watch, a hit for the one struck, and the
      // boat it sank for everyone again
      const msg = { t: 'gun', op: m.op, from: p.id };
      if (m.op === 'shot' && Array.isArray(m.at) && m.at.length === 2 && m.at.every((v) => num(v, 2))) broadcast(room, { ...msg, at: m.at }, p);
      else if (m.op === 'hit') { const q = room.players.get(m.to); if (q && q !== p) send(q, msg); }
      else if (m.op === 'sunk' && room.players.has(m.by)) broadcast(room, { ...msg, by: m.by }, p);
      break;
    }
    case 'kick': {
      if (room.host !== p.id || m.id === p.id) return;
      const q = room.players.get(m.id);
      if (!q) return;
      room.banned.add(q.ip); // (for as long as this world is open)
      send(q, { t: 'kicked' });
      q.ws.close(4001, 'removed');
      leave(room, q);
      break;
    }
  }
}

/** the lobby: open worlds with room to join, busiest first */
export function worldsList() {
  const out = [];
  for (const r of rooms.values()) {
    const host = r.players.get(r.host);
    out.push({ seed: r.seed, host: host ? host.nick : '', players: r.players.size, max: ROOM_MAX, where: host ? host.where : '', wx: r.sky ? r.sky.wx : null, clock: r.sky ? r.sky.clock : null });
  }
  return out.sort((a, b) => b.players - a.players).slice(0, 50);
}

/** GET /api/worlds; returns false for any other path */
export function handleWorlds(req, res) {
  if (!req.url.startsWith('/api/worlds')) return false;
  res.writeHead(req.method === 'GET' ? 200 : 405, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(req.method === 'GET' ? JSON.stringify({ worlds: worldsList() }) : '{}');
  return true;
}

/** take over /mp upgrades on this HTTP server (others, like Vite's hot reload, are left alone).
 * perIp: sockets one address may hold (the tests, all on 127.0.0.1, raise it); build: the version of the game being
 * served, which everyone has to be on: another version may build a different city from the same seed */
export function attachMp(server, { perIp: cap = PER_IP, build: b = null } = {}) {
  perIpMax = cap;
  build = b;
  const wss = new WebSocketServer({ noServer: true, maxPayload: MSG_MAX });
  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname !== '/mp') return;
    wss.handleUpgrade(req, socket, head, (ws) => join(ws, req, url));
  });
  // heartbeat: drop sockets whose other end has gone without a goodbye (a closed laptop)
  const beat = setInterval(() => {
    for (const ws of wss.clients) { if (ws.alive === false) { ws.terminate(); continue; } ws.alive = false; ws.ping(); }
  }, PING);
  server.on('close', () => clearInterval(beat));
  return wss;
}

function join(ws, req, url) {
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  const seed = String(url.searchParams.get('seed') || '').toLowerCase();
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const no = (why) => { ws.send(JSON.stringify({ t: 'no', why })); ws.close(4000, why); };
  if (!/^[0-9a-f]{1,8}$/.test(seed)) return no('bad world');
  if (build && url.searchParams.get('v') !== build) return no('old');
  if ((perIp.get(ip) || 0) >= perIpMax) return no('busy');
  perIp.set(ip, (perIp.get(ip) || 0) + 1);
  ws.once('close', () => { const n = (perIp.get(ip) || 1) - 1; if (n > 0) perIp.set(ip, n); else perIp.delete(ip); });
  let room = rooms.get(seed);
  if (!room) {
    if (rooms.size >= ROOMS_MAX) return no('busy');
    room = { seed, players: new Map(), host: null, sky: null, banned: new Set() };
    rooms.set(seed, room);
  }
  if (room.banned.has(ip)) return no('removed');
  if (room.players.size >= ROOM_MAX) return no('full');
  const p = { id: nextId++, ws, ip, nick: cleanNick(url.searchParams.get('nick')), look: null, where: '', rateT: 0, rateN: 0, chatT: 0, nickT: 0, gapT: {}, count: {} };
  room.players.set(p.id, p);
  if (room.host == null) room.host = p.id;
  send(p, { t: 'welcome', id: p.id, host: room.host, sky: room.sky, max: ROOM_MAX, players: [...room.players.values()].filter((q) => q !== p).map(pub) });
  broadcast(room, { t: 'join', ...pub(p) }, p);
  ws.on('message', (raw) => onMessage(room, p, raw));
  ws.on('close', () => leave(room, p));
  ws.on('error', () => leave(room, p));
}

/** for the tests: forget every room */
export function resetRooms() { rooms.clear(); perIp.clear(); nextId = 1; }
