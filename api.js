// The daily challenge leaderboard: the only thing the server keeps. Shared by
// server.js (production) and a Vite dev middleware (vite.config.js).
//
//   GET  /api/daily/<YYYY-MM-DD>              the top 10 of each event (no ghosts)
//   GET  /api/daily/<YYYY-MM-DD>/ghost/<id>   one entry's sprint ghost
//   POST /api/daily/<YYYY-MM-DD>              { event, name, time, ghost?, pid }
//
// Kept small and cheap on purpose: in memory, yesterday to tomorrow only, the best
// 50 per event, one entry per player (pid, a random id the browser makes), a
// per-IP rate limit, and bodies capped at 64 KB. If DATA_DIR is set (a Railway
// volume, say) the boards are saved there a few seconds after a change, so
// they survive a restart; without it they live until the server sleeps.
import fs from 'node:fs';
import path from 'node:path';

const EVENTS = new Set(['sprint', 'delivery']);
const KEEP_PER = 50, TOP = 10, MAX_BODY = 64 * 1024;
const FILE = process.env.DATA_DIR ? path.join(process.env.DATA_DIR, 'leaderboard.json') : null;

let boards = {}; // key -> { sprint: [entry], delivery: [entry] }; entry: { id, pid, name, time, at, ghost? }
if (FILE) {
  try { boards = JSON.parse(fs.readFileSync(FILE, 'utf8')) || {}; } catch { boards = {}; }
}
let saveT = null;
function save() {
  if (!FILE || saveT) return;
  saveT = setTimeout(() => {
    saveT = null;
    try {
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(boards));
      fs.renameSync(`${FILE}.tmp`, FILE);
    } catch (e) { console.warn('leaderboard save failed:', e.message); }
  }, 5000);
  saveT.unref?.();
}

const dayKey = (d) => d.toISOString().slice(0, 10);
/** a key the client may post to: today give or take a day (time zones) */
function okKey(k) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return false;
  const now = Date.now(), DAY = 864e5;
  return [now - DAY, now, now + DAY].some((t) => dayKey(new Date(t)) === k);
}
function prune() {
  const keep = new Set([-2, -1, 0, 1].map((o) => dayKey(new Date(Date.now() + o * 864e5))));
  for (const k of Object.keys(boards)) if (!keep.has(k)) delete boards[k];
}

// a few posts a minute per address is plenty for a person
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const h = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  h.push(now);
  hits.set(ip, h);
  if (hits.size > 5000) hits.clear();
  return h.length > 6;
}

const cleanName = (s) => String(s || '').replace(/[^\p{L}\p{N} _.'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Gondolier';
const newId = () => Math.random().toString(36).slice(2, 10);

/** a ghost the game packed (ghost.js encodeChallenge): base64url JSON. Checked loosely. */
function checkGhost(code, time) {
  if (typeof code !== 'string' || code.length > 60000 || !/^[A-Za-z0-9_-]+$/.test(code)) return false;
  try {
    const o = JSON.parse(Buffer.from(code, 'base64url').toString('utf8'));
    if (o.v !== 1 || o.t !== 'sprint' || Math.abs(o.T - time) > 0.5) return false;
    // ten samples a second, three bytes each: the run has to be about as long as the time says
    const n = Buffer.from(String(o.s?.d || ''), 'base64url').length / 3;
    return n > time * 10 * 0.8 && n < time * 10 * 1.2 + 20;
  } catch { return false; }
}

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

const publicBoard = (b) => Object.fromEntries([...EVENTS].map((ev) => [ev, (b?.[ev] || []).slice(0, TOP).map(({ id, name, time, ghost }) => ({ id, name, time, ghost: !!ghost }))]));

/** handles /api/... requests; returns false for anything else */
export function handleApi(req, res) {
  const url = new URL(req.url, 'http://x');
  const m = /^\/api\/daily\/(\d{4}-\d{2}-\d{2})(?:\/ghost\/([a-z0-9]{1,12}))?$/.exec(url.pathname);
  if (!url.pathname.startsWith('/api/')) return false;
  if (!m) { send(res, 404, { error: 'not found' }); return true; }
  const [, key, gid] = m;
  if (req.method === 'GET') {
    if (gid) {
      const e = Object.values(boards[key] || {}).flat().find((x) => x.id === gid);
      if (!e || !e.ghost) send(res, 404, { error: 'no ghost' });
      else send(res, 200, { name: e.name, time: e.time, ghost: e.ghost });
    } else send(res, 200, publicBoard(boards[key]));
    return true;
  }
  if (req.method !== 'POST' || gid) { send(res, 405, { error: 'method' }); return true; }
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  if (limited(ip)) { send(res, 429, { error: 'slow down' }); return true; }
  if (!okKey(key)) { send(res, 400, { error: 'that day is closed' }); return true; }
  let size = 0;
  const chunks = [];
  req.on('data', (c) => {
    size += c.length;
    if (size > MAX_BODY) { send(res, 413, { error: 'too big' }); req.destroy(); return; }
    chunks.push(c);
  });
  req.on('end', () => {
    if (size > MAX_BODY) return;
    let b;
    try { b = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return send(res, 400, { error: 'bad json' }); }
    if (!b || typeof b !== 'object') return send(res, 400, { error: 'bad json' }); // (null is valid JSON)
    const time = Number(b.time);
    if (!EVENTS.has(b.event) || !(time >= 5 && time <= 3600)) return send(res, 400, { error: 'bad result' });
    const pid = String(b.pid || '').slice(0, 24);
    if (!/^[a-z0-9]{6,24}$/.test(pid)) return send(res, 400, { error: 'bad player' });
    const ghost = b.event === 'sprint' && b.ghost && checkGhost(b.ghost, time) ? b.ghost : null;
    if (b.event === 'sprint' && b.ghost && !ghost) return send(res, 400, { error: 'bad ghost' });
    prune();
    const day = (boards[key] ||= {});
    const list = (day[b.event] ||= []);
    const name = cleanName(b.name);
    const prev = list.find((e) => e.pid === pid);
    let entry = prev;
    if (prev) {
      prev.name = name;
      if (time < prev.time) Object.assign(prev, { time, at: Date.now(), ghost: ghost || null });
    } else {
      entry = { id: newId(), pid, name, time, at: Date.now(), ghost };
      list.push(entry);
    }
    list.sort((p, q) => p.time - q.time || p.at - q.at);
    list.length = Math.min(list.length, KEEP_PER);
    save();
    const rank = list.indexOf(entry);
    send(res, 200, { rank: rank < 0 ? null : rank + 1, of: list.length, board: publicBoard(day) });
  });
  return true;
}
