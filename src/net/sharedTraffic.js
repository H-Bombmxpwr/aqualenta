// The same traffic for everyone: in a shared world each boat of the traffic is run by one player's game, the one it
// came up near, and the others near enough to see it are told where it is four times a second. Theirs join the list
// of your own (boats/traffic.js) with `owner` set, so all that looks at the traffic (the maps, a bump, the wakes, the
// radio) finds them there; they're only moved along here instead of being steered. A boat left behind is handed to a
// player it's still near; one whose player has gone, or gone quiet, is taken up by whoever is near it.
import { TRAFFIC_SPECS } from '../boats/trafficSpecs.js';

const KINDS = Object.keys(TRAFFIC_SPECS);
const EVERY = 0.25; // s between lists
const REACH = 800; // m: players this near are told (their game shows a boat out to SEEN)
export const SEEN = 380; // m from a player: a boat further off than this isn't there for them (as in traffic.js)
const QUIET = 3; // s without a word of a boat before someone takes it up
const LIST_MAX = 36; // (mp.js TRAFFIC_MAX)
// the last number of a boat's entry: a player's id (handed to them), or
const LOOP = -1, CLAIM = -2; // on a region's own round (the port's barges); taken over (it's after someone: missions/pursuit.js)

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const r2 = (v) => Math.round(v * 100) / 100;

/** who takes up a boat at (x, z): the first to have joined of those it's near ([{ id, x, z }]); null: no one */
export function heir(players, x, z) {
  let best = null;
  for (const p of players) if (Math.hypot(p.x - x, p.z - z) < SEEN && (best == null || p.id < best)) best = p.id;
  return best;
}

export class SharedTraffic {
  constructor(game) {
    this.g = game;
    this.T = game.traffic;
    this.t = 0;
    this.trimT = 0;
    this.now = 0;
  }

  get on() { return this.g.mp.on; }
  /** the other players about, as places */
  get others() { return this.on ? [...this.g.mp.others.values()].filter((r) => r.snaps.length) : []; }
  get _everyone() { return [{ id: this.g.mp.id, x: this.g.player.x, z: this.g.player.z }, ...this.others]; }

  _entry(b, flag = 0) {
    b.n ||= 1 + Math.floor(Math.random() * 1e8);
    return [b.n, KINDS.indexOf(b.type), r2(b.x), r2(b.z), r2(wrap(b.heading)), r2(b.speed || 0), flag || (b.loop ? LOOP : 0)];
  }

  _send(to, b) { if (to.length) this.g.mp.tell({ t: 'tr', to, b }); }
  _near() { const p = this.g.player; return this.others.filter((r) => Math.hypot(r.x - p.x, r.z - p.z) < REACH).map((r) => r.id); }

  update(dt) {
    this.now += dt;
    if (!this.on) return;
    const T = this.T;
    if ((this.t -= dt) <= 0) {
      this.t = EVERY;
      // (the police after you go with your boat's own extras: net/fx.js)
      const to = this._near(), gifts = this.gifts || [];
      this.gifts = null;
      if (to.length) this._send(to, [...gifts, ...T.boats.filter((b) => b.owner == null && !b.chase).map((b) => this._entry(b))].slice(0, LIST_MAX));
    }
    for (const b of [...T.boats]) {
      if (b.owner == null) continue;
      const far = Math.hypot(b.x - this.g.player.x, b.z - this.g.player.z);
      if (far > SEEN + 40) T.drop(b);
      else if (this.now - b.net.at > QUIET) this._pass(b, b.owner);
    }
    this._thin(dt);
  }

  /** two players' own boats together can be twice too many: one at a time, a boat of the later-joined goes, out of sight */
  _thin(dt) {
    if ((this.trimT -= dt) > 0) return;
    this.trimT = 0.5;
    const T = this.T, all = this._everyone;
    if (T.boats.length <= (T.lim || 99) + 2 || heir(all.filter((q) => Math.hypot(q.x - all[0].x, q.z - all[0].z) < SEEN), all[0].x, all[0].z) === all[0].id) return;
    const b = T.boats.find((q) => q.owner == null && !q.chase && !q.loop && all.every((p) => Math.hypot(p.x - q.x, p.z - q.z) > 130));
    if (b) T.drop(b);
  }

  /** a boat of yours is out of your sight: is there someone it's still near? (they're given it) */
  give(b) {
    if (!this.on || b.chase || b.loop) return;
    const id = heir(this.others, b.x, b.z);
    if (id == null) return;
    // (with the next list; to someone out of its reach, by itself)
    if (this._near().includes(id)) (this.gifts ||= []).push(this._entry(b, id));
    else this._send([id], [this._entry(b, id)]);
  }

  /** the one it belonged to is gone (or silent): on to whoever's near it, you perhaps */
  _pass(b, from) {
    const id = heir(this._everyone.filter((q) => q.id !== from), b.x, b.z);
    if (id == null || b.loop) this.T.drop(b);
    else if (id === this.g.mp.id) this._take(b);
    else { b.owner = id; b.net.at = this.now; }
  }

  _take(b) {
    b.owner = null;
    b.pilot.start(b);
  }

  /** one of theirs is to be yours: the police boat you've rammed */
  claim(b) {
    if (b.owner == null) return;
    this._send([b.owner], [this._entry(b, CLAIM)]);
    this._take(b);
  }

  /** a player's list: what they run round about them */
  msg(m) {
    const { mp, player: p } = this.g, T = this.T, from = m.from, seen = new Set();
    for (const [n, k, x, z, h, v, flag] of m.b) {
      let b = T.boats.find((q) => q.n === n);
      if (flag === CLAIM) { if (b && b.owner == null && !b.chase) T.drop(b); return; }
      // (yours by both accounts, after a lost connection: the first to have joined keeps it)
      if (b && b.owner == null && (b.chase || mp.id < from)) continue;
      if (Math.hypot(x - p.x, z - p.z) > SEEN + 20 || !KINDS[k]) continue;
      if (!b) {
        b = T.add(KINDS[k], x, z, h, v);
        b.n = n;
      }
      const o = b.net, gone = o && this.now - o.at;
      b.net = { x, z, h, v, w: gone > 0.05 && gone < 1 ? wrap(h - o.h) / gone : 0, at: this.now };
      b.owner = flag > 0 ? flag : from;
      if (flag === LOOP) b.loop = 'theirs';
      if (b.owner === mp.id) this._take(b);
      seen.add(b);
    }
    for (const b of [...T.boats]) if (b.owner === from && !seen.has(b)) T.drop(b);
  }

  /** a player's left: their boats go to whoever is near them */
  left(id) { for (const b of [...this.T.boats]) if (b.owner === id) this._pass(b, id); }

  /** alone again: only your own */
  clear() {
    for (const b of [...this.T.boats]) if (b.owner != null) this.T.drop(b);
    this.gifts = null;
  }

  /** one step of someone else's boat: on along the way it was last heard going, eased to where that puts it */
  follow(b, dt) {
    const o = b.net, t = Math.min(this.now - o.at, 1), h = o.h + o.w * Math.min(t, 0.4);
    const tx = o.x + Math.sin(o.h) * o.v * t, tz = o.z + Math.cos(o.h) * o.v * t, dx = tx - b.x, dz = tz - b.z;
    if (Math.hypot(dx, dz) > 25) { b.x = b.px = tx; b.z = b.pz = tz; b.heading = b.ph = h; }
    b.vx = Math.sin(b.heading) * o.v + dx * 2; b.vz = Math.cos(b.heading) * o.v + dz * 2;
    b.x += b.vx * dt; b.z += b.vz * dt;
    b.yawRate = Math.max(-1, Math.min(1, wrap(h - b.heading) * 3));
    b.heading += b.yawRate * dt;
    b.vf = b.speed = o.v;
  }
}
