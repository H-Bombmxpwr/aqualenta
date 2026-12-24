// Multiplayer, the game's side: off until you open your world or join someone's (Worlds panel), then one
// WebSocket to the server's relay (mp.js) for this world's seed. It sends your boat about ten times a second
// and what it looks like when that changes; draws everyone else (remoteBoats.js); keeps the sky in step with
// the world's opener (their clock, weather and tide); nudges your boat off theirs when you touch (each player's
// own screen moves only their own boat, so nobody can be shoved far); and carries the chat (chat.js).
// If the server can't be reached, the game simply goes on alone.
import { RemoteBoat, TAG_LAYER } from './remoteBoats.js';
import { cleanNick } from './filter.js';
import { settings, saveSettings, IS_TOUCH } from '../core/settings.js';
import { paintFor } from '../boats/paint.js';
import { getSeed, seedToHex } from '../core/rng.js';
import { whereAmI } from '../world/whereAmI.js';

const SEND_HZ = 10;
const LOOK_EVERY = 1; // s between checks for a changed boat or paint
const SKY_EVERY = 3; // s between the opener's sky updates
const WHERE_EVERY = 8; // s between "where I am" for the lobby
const RETRIES = 5; // reconnects after a drop, backing off, before giving up
const PUSH_MAX = 2.5; // m/s: the most a bump pushes your boat away (no ramming anyone off across the lagoon)

export class Multiplayer {
  constructor(game) {
    this.g = game;
    this.ws = null;
    this.state = 'off'; // off | connecting | on
    this.want = false; // you asked to be in a world (so a drop reconnects)
    this.id = null;
    this.host = null;
    this.sky = null; // the opener's sky, when it isn't you: { clock, cycle, dm, wx, tide, got }
    this.others = new Map(); // id -> RemoteBoat
    this.muted = new Set(); // ids whose chat you've hidden
    this.max = 16;
    this.tries = 0;
    this.sendT = 0; this.lookT = 0; this.skyT = 0; this.whereT = 0;
    this.lookKey = '';
    this.listeners = new Set(); // the Worlds panel and the chat, told when anything changes
    this.onChat = null;
    game.camera.layers.enable(TAG_LAYER);
  }

  get on() { return this.state === 'on'; }
  get isHost() { return this.on && this.host === this.id; }
  get seedHex() { return seedToHex(getSeed()); }
  get nick() { return cleanNick(settings.nick || ''); }

  /** tell the panel and the chat something changed */
  _changed() { for (const f of this.listeners) f(this); }

  /** open your world (or join the one you're in): what the Worlds panel's button does */
  open() {
    if (this.ws) return;
    this.want = true;
    this.tries = 0;
    this._markUrl(true);
    this._connect();
  }

  /** leave: back to playing alone */
  leave() {
    this.want = false;
    this._markUrl(false);
    this._close();
    this.g.ui.toast('You left the world: playing alone again');
  }

  setNick(nick) {
    settings.nick = String(nick || '').slice(0, 16);
    saveSettings();
    if (this.on) this._send({ t: 'nick', nick: this.nick });
  }

  chat(text) {
    if (this.on && String(text).trim()) this._send({ t: 'chat', text: String(text).slice(0, 200) });
  }

  kick(id) { if (this.isHost) this._send({ t: 'kick', id }); }

  mute(id, on) { if (on) this.muted.add(id); else this.muted.delete(id); this._changed(); }

  // ---- the connection ----

  _connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    this.state = 'connecting';
    this._changed();
    let ws;
    try { ws = new WebSocket(`${proto}://${location.host}/mp?seed=${this.seedHex}&nick=${encodeURIComponent(this.nick)}`); } catch { return this._dropped(); }
    this.ws = ws;
    // a sleeping server takes a few seconds to wake: say so rather than seem stuck
    const slow = setTimeout(() => { if (this.state === 'connecting') this.g.ui.toast('Waking the world server…', 3500); }, 1500);
    ws.onopen = () => { clearTimeout(slow); };
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } this._msg(m); };
    ws.onclose = () => { clearTimeout(slow); if (this.ws === ws) this._dropped(); };
    ws.onerror = () => {};
  }

  _close() {
    const ws = this.ws;
    this.ws = null;
    if (ws) { ws.onclose = null; try { ws.close(1000); } catch { /* already gone */ } }
    for (const r of this.others.values()) r.dispose();
    this.others.clear();
    this.muted.clear();
    const hadSky = !!this.sky;
    this.sky = null;
    this.state = 'off';
    this.id = this.host = null;
    if (hadSky) this._ownSky();
    this._changed();
  }

  _dropped() {
    const was = this.state;
    this._close();
    if (!this.want) return;
    if (this.tries >= RETRIES) {
      this.want = false;
      this._markUrl(false);
      this.g.ui.toast("Can't reach the world server: playing alone", 4000);
      return;
    }
    if (was === 'on' && !this.tries) this.g.ui.toast('Lost the connection: trying again…', 3000);
    const wait = 1000 * 2 ** this.tries++;
    setTimeout(() => { if (this.want && !this.ws) this._connect(); }, wait);
  }

  _send(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }

  _msg(m) {
    const now = performance.now() / 1000;
    switch (m.t) {
      case 'welcome':
        this.state = 'on';
        this.tries = 0;
        this.id = m.id;
        this.host = m.host;
        this.max = m.max || 16;
        for (const p of m.players) this._add(p);
        if (m.sky && m.host !== m.id) this._takeSky(m.sky);
        this.lookKey = ''; this.skyT = 0; this.whereT = 0;
        this.g.ui.toast(m.players.length ? `In ${m.players.length === 1 ? m.players[0].nick + "'s" : 'a shared'} world · ${m.players.length + 1} here · ${IS_TOUCH ? 'the 💬 button to chat' : 'Enter to chat'}` : 'Your world is open: anyone on this seed can join (Worlds panel)', 4000);
        break;
      case 'join':
        this._add(m);
        this.g.ui.toast(`${m.nick} joined`, 2500);
        break;
      case 'leave': {
        const r = this.others.get(m.id);
        if (r) { this.g.ui.toast(`${r.nick} left`, 2500); r.dispose(); this.others.delete(m.id); this.muted.delete(m.id); }
        break;
      }
      case 's': { const r = this.others.get(m.id); if (r) r.push(now, m.d); return; } // (no panel refresh ten times a second)
      case 'look': { const r = this.others.get(m.id); if (r) r.setLook(m.look); break; }
      case 'nick': { const r = this.others.get(m.id); if (r) r.setNick(m.nick); break; }
      case 'host':
        this.host = m.id;
        if (m.id === this.id) { this.sky = null; this.skyT = 0; this.g.ui.toast('The world’s opener left: you set its sky now', 3000); }
        break;
      case 'sky': if (!this.isHost) this._takeSky(m.sky); break;
      case 'chat':
        if (!this.muted.has(m.id) && this.onChat) this.onChat({ nick: m.nick, text: m.text, mine: m.id === this.id });
        return;
      case 'slow': this.g.ui.toast('One message every two seconds', 1800); return;
      case 'kicked': this.want = false; this._markUrl(false); this.g.ui.toast('The world’s opener removed you: playing alone', 4000); break;
      case 'no':
        this.want = false;
        this._markUrl(false);
        this.g.ui.toast(m.why === 'full' ? `That world is full (${this.max} players)` : m.why === 'removed' ? 'You were removed from that world' : 'Couldn’t join that world', 3500);
        break;
    }
    this._changed();
  }

  _add(p) {
    if (this.others.has(p.id)) return;
    this.others.set(p.id, new RemoteBoat(this.g.scene, this.g.boatMat, p));
  }

  /** keep ?mp in the address while you're in a world, so a reload (or joining another) brings you back in */
  _markUrl(on) {
    const q = new URLSearchParams(location.search);
    if (on) q.set('mp', ''); else q.delete('mp');
    const qs = q.toString().replace(/=(&|$)/g, '$1');
    history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
  }

  // ---- the sky: the opener's clock, weather and tide ----

  _takeSky(sky) {
    const first = !this.sky;
    this.sky = { ...sky, got: performance.now() / 1000 };
    const W = this.g.weather, T = this.g.tide;
    if (W.mode !== sky.wx) W.setMode(sky.wx);
    if (T.mode !== sky.tide) T.setMode(sky.tide);
    if (first) this.g.ui.toast('The sky, the weather and the tide follow the world’s opener now', 3000);
  }

  /** back to your own sky settings, when you leave or there's no opener to follow */
  _ownSky() {
    this.g.weather.setMode(settings.weather || 'auto');
    this.g.tide.setMode(settings.tide || 'auto');
  }

  /** the clock to show when following an opener (null when you aren't): theirs, run on since it arrived */
  skyClock(dt, clock) {
    const s = this.sky;
    if (!s) return null;
    const since = performance.now() / 1000 - s.got;
    const want = s.cycle ? (s.clock + (since * 24) / (60 * s.dm)) % 24 : s.clock;
    let d = want - clock;
    if (d > 12) d -= 24; else if (d < -12) d += 24;
    // a long way out (just joined): jump; otherwise ease in, so a correction never flickers the light
    return Math.abs(d) > 0.5 ? want : (clock + d * Math.min(1, dt * 2) + 24) % 24;
  }

  // ---- every frame ----

  update(dt) {
    if (!this.on) return;
    const g = this.g, p = g.player, now = performance.now() / 1000;
    this.sendT -= dt;
    if (this.sendT <= 0) {
      this.sendT = 1 / SEND_HZ;
      const flags = p.submerged ? 1 : 0;
      this._send({ t: 's', d: [p.x, p.z, p.heading, p.lift || 0, p.speed || 0, p.throttle || 0, flags] });
    }
    this.lookT -= dt;
    if (this.lookT <= 0) {
      this.lookT = LOOK_EVERY;
      const look = { type: p.type, paint: paintFor(p.type), fig: settings.figurehead || false, skipper: settings.skipper || null };
      const key = JSON.stringify(look);
      if (key !== this.lookKey) { this.lookKey = key; this._send({ t: 'look', look }); }
    }
    if (this.isHost) {
      this.skyT -= dt;
      if (this.skyT <= 0) {
        this.skyT = SKY_EVERY;
        this._send({ t: 'sky', sky: { clock: g.clock, cycle: settings.timeMode === 'cycle', dm: settings.dayMinutes || 30, wx: g.weather.kind, tide: g.tide.mode } });
      }
    }
    this.whereT -= dt;
    if (this.whereT <= 0) { this.whereT = WHERE_EVERY; const w = whereAmI(p.x, p.z); this._send({ t: 'where', where: w.name || w.label }); }
    // the water's mirror camera is a clone of yours (layers and all): keep the name tags out of it
    const R = g.water.mesh;
    if (R && R.getReflectionCamera) R.getReflectionCamera(g.camera).layers.disable(TAG_LAYER);
    const night = !!p.navOn, cam = g.camera.position;
    for (const r of this.others.values()) r.update(dt, now, night, cam);
  }

  /** after your boat's physics step: if it overlaps another player's, ease it off and take the edge off its speed */
  step(dt, p) {
    if (!this.on || !this.others.size || p.lift > 2) return;
    const mine = circles(p.x, p.z, p.heading, p.spec.length || 6, p.spec.halfBeam || 1);
    for (const r of this.others.values()) {
      if (!r.snaps.length || Math.abs((r.lift || 0) - (p.lift || 0)) > 2.5 || r.lift > 2) continue;
      const L = r.boat.spec.length || 6;
      if (Math.hypot(r.x - p.x, r.z - p.z) > (L + (p.spec.length || 6)) / 2 + 4) continue;
      const theirs = circles(r.x, r.z, r.heading, L, r.boat.spec.halfBeam || 1);
      let pen = 0, nx = 0, nz = 0;
      for (const a of mine) for (const b of theirs) {
        const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz) || 0.001, o = a.r + b.r - d;
        if (o > pen) { pen = o; nx = dx / d; nz = dz / d; }
      }
      if (pen <= 0) continue;
      // out of the overlap, half at a time (the other player's screen moves their boat the other half)
      p.x += nx * pen * 0.5; p.z += nz * pen * 0.5;
      // closing speed along the contact: stop it, plus a gentle push apart, capped
      const vn = (p.vx - r.vx) * nx + (p.vz - r.vz) * nz;
      if (vn < 0) {
        const push = Math.min(PUSH_MAX, -vn * 1.3);
        p.vx += nx * push; p.vz += nz * push;
        p.bump = Math.max(p.bump || 0, Math.min(1, -vn / 10));
      }
    }
  }

  /** the others, for the minimap and the big map */
  markers() {
    if (!this.on) return [];
    const out = [];
    for (const r of this.others.values()) if (r.snaps.length) out.push({ x: r.x, z: r.z, kind: 'player', label: r.nick, heading: r.heading });
    return out;
  }
}

/** a boat as a row of circles down its length (for the bumps), each overlapping the next by half: spaced any
 * wider, a boat crossing it slips between them and stops counting as touching */
function circles(x, z, h, L, hb) {
  const fx = Math.sin(h), fz = Math.cos(h), n = Math.max(2, Math.ceil(Math.max(0, L - hb * 2) / hb) + 1), out = [];
  for (let k = 0; k < n; k++) { const t = (k / (n - 1) - 0.5) * Math.max(0, L - hb * 2); out.push({ x: x + fx * t, z: z + fz * t, r: hb }); }
  return out;
}
