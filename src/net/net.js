// Multiplayer, the game's side: off until you open your world or join someone's (Worlds panel), then one
// WebSocket to the server's relay (mp.js) for this world's seed. It sends your boat about ten times a second
// and what it looks like when that changes; draws everyone else (remoteBoats.js); keeps the sky in step with
// the world's opener (their clock, weather and tide); knocks boats apart when they touch, by their masses, as any
// other boats; and carries the chat (chat.js).
// If the server can't be reached, the game simply goes on alone.
import { RemoteBoat, TAG_LAYER } from './remoteBoats.js';
import { cleanNick } from './filter.js';
import { settings, saveSettings, IS_TOUCH } from '../core/settings.js';
import { paintFor } from '../boats/paint.js';
import { getSeed, seedToHex } from '../core/rng.js';
import { whereAmI } from '../world/whereAmI.js';
import { collidePair } from '../physics/collide.js';
import { localFx, moving, RemoteFx, SongMix } from './fx.js';

const BUILD = new URL(import.meta.url).pathname.split('/').pop(); // this version of the game: its built script's own name (server.js knows the newest)
const SEND_HZ = 10;
const LOOK_EVERY = 1; // s between checks for a changed boat or paint
const SKY_EVERY = 3; // s between the opener's sky updates
const WHERE_EVERY = 8; // s between "where I am" for the lobby
const FX_EVERY = 2; // s between repeats of unchanged extras (a siren left on), for anyone who missed them
const RETRIES = 5; // reconnects after a drop, backing off, before giving up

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
    this.arriving = false; // on your way in from the title screen (an invite link)
    this.tries = 0;
    this.sendT = 0; this.lookT = 0; this.skyT = 0; this.whereT = 0; this.fxT = 0;
    this.fxKey = '';
    this.songs = new SongMix(game); // (the others' easter-egg songs: which one you hear)
    this.lookKey = '';
    this.listeners = new Set(); // the Worlds panel and the chat, told when anything changes
    this.onChat = null;
    this.onNeedName = null;
    game.camera.layers.enable(TAG_LAYER);
  }

  get on() { return this.state === 'on'; }
  get isHost() { return this.on && this.host === this.id; }
  /** in someone else's world, which lions they have home at its Lion Quay (missions/lions/quay.js); null: it's yours */
  get hostLions() { return !this.on || this.isHost ? null : this.others.get(this.host)?.look?.home || 0; }
  get seedHex() { return seedToHex(getSeed()); }
  get nick() { return cleanNick(settings.nick || ''); }

  /** tell the panel and the chat something changed */
  _changed() { for (const f of this.listeners) f(this); }

  /** a name others can see: set, and kept whole by the filter (a rude or empty one isn't allowed in) */
  get nameOk() {
    const raw = String(settings.nick || '').trim();
    return !!raw && cleanNick(raw) === raw;
  }

  /** open your world (or join the one you're in): what the Worlds panel's button does. Without a name it
   * opens the panel at the name box instead (onNeedName) */
  open() {
    if (this.ws) return;
    if (!this.nameOk) { if (this.onNeedName) this.onNeedName(); return; }
    this.want = true;
    this.tries = 0;
    this.room = this.seedHex;
    this._markUrl(true);
    this._connect();
  }

  /** leave: back to playing alone */
  leave(why = 'You left the world: playing alone again') {
    this.want = false;
    this._markUrl(false);
    this._close();
    this.g.ui.toast(why, 3500);
  }

  /** everyone in a room must be in the same city: if yours has been swapped for another (the daily challenge's), you
   *  leave, or the others would see you sailing through their houses, and you them */
  _sameCity() {
    if (!this.want || this.room === this.seedHex) return true;
    this.leave('You left the shared world: the city you’re in now isn’t the one they’re in');
    return false;
  }

  /** a finished name (Enter, or leaving the box): only then do the others see it */
  setNick(nick) {
    const n = String(nick || '').trim().slice(0, 16);
    if (n === settings.nick) return;
    settings.nick = n;
    saveSettings();
    if (this.on && this.nameOk) this._send({ t: 'nick', nick: this.nick });
  }

  chat(text) {
    if (this.on && String(text).trim()) this._send({ t: 'chat', text: String(text).slice(0, 200) });
  }

  kick(id) { if (this.isHost) this._send({ t: 'kick', id }); }

  /** a shared race's message (src/net/race.js), to the players it names */
  race(m) { if (this.on) this._send({ t: 'race', ...m }); }
  /** a one-off sound from your boat for the others nearby to hear: 'horn' or 'fog' (fx.js) */
  event(e) { if (this.on) this._send({ t: 'ev', e }); }

  /** you've found lion `id`: friends beside you get it too */
  lion(id) { if (this.on) this._send({ t: 'lion', l: id }); }

  /** a message of the parts that sail together: signals.js, crew.js, sharedTraffic.js */
  tell(m) { if (this.on) this._send(m); }

  /** the shipyard gun's messages (src/net/gunfire.js) */
  gun(m) { if (this.on) this._send({ t: 'gun', ...m }); }

  mute(id, on) { if (on) this.muted.add(id); else this.muted.delete(id); this._changed(); }

  // ---- the connection ----

  _connect() {
    if (!this._sameCity()) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    this.state = 'connecting';
    this._changed();
    let ws;
    try { ws = new WebSocket(`${proto}://${location.host}/mp?seed=${this.room}&nick=${encodeURIComponent(this.nick)}&v=${BUILD}`); } catch { return this._dropped(); }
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
    this.songs.dispose(); // (their songs stop with them)
    this.muted.clear();
    const hadSky = !!this.sky;
    this.sky = null;
    this.state = 'off';
    this.id = this.host = null;
    if (hadSky) this._ownSky();
    if (this.g.race) this.g.race.offline();
    this.g.crew.offline(); this.g.signals.clear(); this.g.traffic.shared.clear();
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
        this.lookKey = ''; this.skyT = 0; this.whereT = 0; this.fxKey = '';
        this.g.ui.toast(m.players.length ? `In ${m.players.length === 1 ? m.players[0].nick + "'s" : 'a shared'} world · ${m.players.length + 1} here · ${IS_TOUCH ? 'the chat button to talk' : 'Enter to chat'}` : 'Your world is open: anyone on this seed can join (Worlds panel)', 4000);
        break;
      case 'join':
        this._add(m);
        this.fxKey = ''; // (they need to see your siren, your skier... too)
        this.g.ui.toast(`${m.nick} joined`, 2500);
        break;
      case 'leave': {
        const r = this.others.get(m.id);
        if (r) { this.g.ui.toast(`${r.nick} left`, 2500); r.dispose(); this.others.delete(m.id); this.muted.delete(m.id); }
        if (this.g.race) this.g.race.left(m.id);
        this.g.crew.left(m.id); this.g.signals.left(m.id); this.g.traffic.shared.left(m.id);
        break;
      }
      case 's': { const r = this.others.get(m.id); if (r) r.push(now, m.d); return; } // (no panel refresh ten times a second)
      case 'look': { const r = this.others.get(m.id); if (r) r.setLook(m.look); break; }
      case 'fx': { const r = this.others.get(m.id); if (r) r.fx.set(m.fx); return; }
      case 'ev': { const r = this.others.get(m.id); if (r) r.fx.event(m.e, this.g.camera.position); return; }
      case 'lion': { const r = this.others.get(m.id); if (r) this.g.lions.sharedFind(m.l, r); return; }
      case 'nick': { const r = this.others.get(m.id); if (r) r.setNick(m.nick); break; }
      case 'host':
        this.host = m.id;
        if (m.id === this.id) { this.sky = null; this.skyT = 0; this.g.ui.toast('The world’s opener left: you set its sky now', 3000); }
        break;
      case 'sky': if (!this.isHost) this._takeSky(m.sky); break;
      case 'chat':
        if (!this.muted.has(m.id) && this.onChat) this.onChat({ nick: m.nick, text: m.text, mine: m.id === this.id });
        return;
      case 'race': if (this.g.race) this.g.race.msg(m); return;
      case 'gun': this.g.gunfire.msg(m); return;
      case 'tr': if (this.others.has(m.from)) this.g.traffic.shared.msg(m); return;
      case 'crew': { const r = this.others.get(m.from); if (r) this.g.crew.msg(m, r); return; }
      case 'sig': case 'ping': { const r = this.others.get(m.id); if (r && !this.muted.has(m.id)) this.g.signals.msg(m, r); return; }
      case 'slow': this.g.ui.toast('One message every two seconds', 1800); return;
      case 'kicked': this.want = false; this._markUrl(false); this.g.ui.toast('The world’s opener removed you: playing alone', 4000); break;
      case 'no':
        // the game's been updated since this page was loaded, and a new version can build a city differently: load the
        // new one, which comes straight back in here. (Once: not round and round, if the page that comes is still old)
        if (m.why === 'old' && sessionStorage.getItem('acqua-lenta-reloaded') !== BUILD) {
          sessionStorage.setItem('acqua-lenta-reloaded', BUILD);
          this.g.ui.toast('The game’s been updated: loading the new version…', 3000);
          this.want = false; // (no reconnecting meanwhile; the address still says you're coming back)
          setTimeout(() => this.g.goToSeed(getSeed(), true, true), 1200);
          break;
        }
        this.want = false;
        this._markUrl(false);
        this.g.ui.toast(m.why === 'full' ? `That world is full (${this.max} players)` : m.why === 'removed' ? 'You were removed from that world' : m.why === 'old' ? 'The game’s been updated: refresh the page to sail together' : 'Couldn’t join that world', 3500);
        break;
    }
    this._changed();
  }

  _add(p) {
    if (this.others.has(p.id)) return;
    const r = new RemoteBoat(this.g.scene, this.g.boatMat, p);
    r.fx = new RemoteFx(this.g, r); // (what its E shows: fx.js)
    this.others.set(p.id, r);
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
    // (not while you play a cinematic scene: it has its own weather, and puts the world's back after)
    const inScene = this.g.scenes.some((s) => s.active && !s.watching);
    if (W.mode !== sky.wx && !inScene) W.setMode(sky.wx);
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
    if (!this._sameCity() || !this.on) return;
    const g = this.g, p = g.player, now = performance.now() / 1000;
    if (this.arriving) {
      // come by an invite link: straight to the friend, once word comes of where they are
      if (this.isHost) this.arriving = false;
      else if (this.others.get(this.host)?.snaps.length) { this.arriving = false; g.teleportToPlayer(this.host, 0); }
    }
    this.sendT -= dt;
    if (this.sendT <= 0) {
      this.sendT = 1 / SEND_HZ;
      const flags = p.submerged ? 1 : 0;
      this._send({ t: 's', d: [p.x, p.z, p.heading, p.lift || 0, p.speed || 0, p.throttle || 0, flags] });
      // what your E shows: with each packet while something in it moves, else when it changes (and now and then)
      const fx = localFx(g), key = JSON.stringify({ ...fx, m: fx.m && fx.m[0], q: fx.q && fx.q.slice(0, 5) }); // (a song's or a scene's place in it isn't a change)
      this.fxT -= 1 / SEND_HZ;
      if (moving(fx) || key !== this.fxKey || (key !== '{}' && this.fxT <= 0)) { this.fxKey = key; this.fxT = FX_EVERY; this._send({ t: 'fx', fx }); }
    }
    this.lookT -= dt;
    if (this.lookT <= 0) {
      this.lookT = LOOK_EVERY;
      const look = { type: p.type, paint: paintFor(p.type), fig: settings.figurehead || false, lantern: !!settings.lionLantern, skipper: settings.skipper || null, home: g.lions.quay.mask };
      const key = JSON.stringify(look);
      if (key !== this.lookKey) { this.lookKey = key; this._send({ t: 'look', look }); }
    }
    if (this.isHost) {
      this.skyT -= dt;
      if (this.skyT <= 0) {
        this.skyT = SKY_EVERY;
        // (playing a scene, the hour and weather it put you in are yours alone: the world keeps what you had, the
        // clock running on from where it was)
        const sc = g.scenes.find((s) => s.active && !s.watching && s.saved), S = sc && sc.saved, dm = settings.dayMinutes || 30;
        const mode = S ? S.mode : settings.timeMode, cycle = mode === 'cycle';
        const clock = S ? (S.clock + (cycle ? ((performance.now() - S.at) / 1000) * 24 / (60 * dm) : 0)) % 24 : g.clock;
        this._send({ t: 'sky', sky: { clock, cycle, dm, wx: S ? S.weather.kind : g.weather.kind, tide: g.tide.mode } });
      }
    }
    this.whereT -= dt;
    if (this.whereT <= 0) { this.whereT = WHERE_EVERY; const w = whereAmI(p.x, p.z); this._send({ t: 'where', where: w.name || w.label }); }
    // the water's mirror camera is a clone of yours (layers and all): keep the name tags out of it
    const R = g.water.mesh;
    if (R && R.getReflectionCamera) R.getReflectionCamera(g.camera).layers.disable(TAG_LAYER);
    const night = !!p.navOn, cam = g.camera.position;
    for (const r of this.others.values()) { r.update(dt, now, night, cam); r.fx.update(dt, cam); }
    this.songs.update(this.others.values(), cam);
  }

  /** after your boat's physics step: another player's boat is a body like any traffic boat (physics/collide.js),
   * at its own mass and moving as it was: the knock exchanges momentum both ways, so a dinghy glances off a barge
   * and a barge shoves a dinghy aside. Your boat takes its share here; theirs takes its share on their screen, and
   * meanwhile it slides off on yours by what this hit gave it (RemoteBoat.nudge), until their positions catch up. */
  step(dt, p) {
    if (!this.on || !this.others.size) return;
    // the boats your game runs (the traffic, the police after you) are solid to the others too: a bump shoves one about here (and
    // their boat on your screen, as any bump), and it goes on from where the knock left it
    const mine = this.g.traffic.boats.filter((b) => b.owner == null);
    for (const r of this.others.values()) {
      if (!r.snaps.length || r.lift > 2 || r.lift < -1.5) continue;
      for (const b of mine) {
        const B = r.boat, bx = B.x, bz = B.z, bvx = B.vx, bvz = B.vz;
        if (collidePair(b, B)) r.nudge(B.x - bx, B.z - bz, B.vx - bvx, B.vz - bvz);
      }
    }
    if (p.lift > 2 || p.air > 0.6) return;
    for (const r of this.others.values()) {
      if (!r.snaps.length) continue;
      // the police after them: solid to you as well, whoever's chase it is (pushed aside here, they ease back to
      // where their player's game has them)
      for (const c of r.fx.cops) collidePair(p, c.b);
      if (Math.abs((r.lift || 0) - (p.lift || 0)) > 2.5 || r.lift > 2) continue;
      const B = r.boat, bx = B.x, bz = B.z, bvx = B.vx, bvz = B.vz;
      if (!collidePair(p, B)) continue;
      r.nudge(B.x - bx, B.z - bz, B.vx - bvx, B.vz - bvz);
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
