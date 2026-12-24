// A shared race: in a multiplayer world, starting a Sprint, Grand Tour or Regatta invites the players within
// 300 m. Those who join (Y, within 10 s) are sent the starter's course and a place on the start line behind them,
// put in the starter's boat, and all go on one countdown. Each racer's own game runs the race (trials.js), telling
// the others each gate and its time; your place comes from those. When the first racer finishes, the rest have
// 60 s; then a board of places and times, and everyone goes back to the boat they had before.
// The server only relays (mp.js `race`): to the players each message names.
import { TRIALS } from '../missions/trials.js';
import { PLAYER_BOATS, BIG_SHIPS } from '../boats/playerBoats.js';
import { sdfWorld } from '../world/layout.js';
import { deepFor } from '../boats/deepSubs.js';

export const RACE_KINDS = ['sprint', 'tour', 'regatta'];
const REACH = 300; // m: how near a player must be to be asked
const ASK = 10; // s to answer an invite (and for the starter to wait for answers)
const WAIT_GO = 20; // s a joiner waits for the start before giving up
const CUTOFF = 60; // s the others have once the first racer is home

export class SharedRace {
  constructor(game) {
    this.g = game;
    this._reset();
  }

  _reset() {
    this.state = 'idle'; // idle | inviting (the starter, waiting for answers) | joined (waiting for the start) | racing | done
    this.rid = 0;
    this.racers = new Map(); // id -> { nick, gate, time (s, null = out, undefined = still going), order }
    this.t = 0;
    this.cutoff = null; // s left for the stragglers, once the first is home
    this.mine = undefined; // your own result, as the racers'
    this.home = null; // the boat you had before (put back afterwards)
    this.order = 0; // how many are home so far
    this.myOrder = 0;
    this.g.trials.shared = false;
  }

  /** a race with other players is on (or being got ready): a Regatta leaves out its computer rivals */
  get shared() { return this.state === 'racing' || this.state === 'done'; }
  get busy() { return this.state !== 'idle'; }
  /** asking, or asked and waiting for the start */
  get pending() { return this.state === 'inviting' || this.state === 'joined'; }
  /** done with it before the others are home: stop following it */
  end() { this._reset(); }
  /** other players will race this trial (from its start): no computer rivals in a Regatta */
  get humans() { return (this.state === 'inviting' && this.racers.size > 0) || this.state === 'joined' || this.shared; }

  _nickOf(id) {
    const r = this.g.mp.others.get(id);
    return r ? r.nick : 'Someone';
  }

  _to() { return [...this.racers.keys()]; }

  // ---- the starter ----

  /** startTrial in a shared world: ask the players near you. false when there's no one to ask (race alone) */
  invite(type) {
    const g = this.g, p = g.player, mp = g.mp;
    if (!mp.on || !RACE_KINDS.includes(type) || this.busy) return false;
    // (dived deep it's an underwater race: those who join are put in this sub, down at the start)
    this.under = !!g._underwater();
    if (BIG_SHIPS.includes(p.type) || p.lift > 2 || (p.submerged && !this.under)) return false;
    const near = [...mp.others.entries()].filter(([, r]) => r.snaps.length && Math.hypot(r.x - p.x, r.z - p.z) < REACH).map(([id]) => id);
    if (!near.length) return false;
    this._reset();
    this.state = 'inviting';
    this.type = type;
    this.boat = p.type;
    this.starter = mp.id;
    this.rid = Math.floor(Math.random() * 1e9);
    this.t = ASK;
    mp.race({ op: 'invite', to: near, rid: this.rid, type, boat: p.type, under: this.under });
    g.ui.toast(`🏁 ${near.length === 1 ? `${this._nickOf(near[0])} is` : `${near.length} players nearby are`} asked to race. Starting in ${ASK} s`, 3000);
    return true;
  }

  /** the trial key while it's being got ready: the starter calls it off; one who's joined drops out (and says so) */
  cancel() {
    if (this.state === 'joined') this.g.mp.race({ op: 'res', to: [this.starter], rid: this.rid, time: null });
    else if (this.state !== 'inviting') return false;
    this.g.ui.toast(this.state === 'joined' ? 'You dropped out of the race' : 'Race called off');
    this._reset();
    return true;
  }

  // the answers are in: start the trial here, then send the course and the line-up to those who joined
  _go() {
    const g = this.g, tr = g.trials;
    if (!this.racers.size) {
      this._reset();
      g.ui.toast('Nobody joined: racing alone');
      g.startTrial(this.type, null, null, null, true);
      return;
    }
    g.startTrial(this.type, null, null, null, true);
    if (!tr.active || !tr.course) { this._reset(); return; }
    const c = tr.course, s = tr.startPos;
    const slots = this._lineUp(s, this._to().length);
    const r1 = (v) => Math.round(v * 10) / 10, r3 = (v) => Math.round(v * 1000) / 1000;
    const course = { s: [r1(s.x), r1(s.z), r3(s.h)], g: c.gates.map((q) => [r1(q.x), r1(q.z), r3(q.dx), r3(q.dz), r1(q.w), Math.round(q.dist)]) };
    const ids = this._to();
    g.mp.race({ op: 'go', to: ids, rid: this.rid, type: this.type, boat: this.boat, under: this.under, course, racers: [g.mp.id, ...ids], slots: ids.map((id, k) => [id, r1(slots[k].x), r1(slots[k].z), r3(s.h)]) });
    this._racing([g.mp.id, ...ids]);
  }

  /** places on the start line behind the starter (who has the front middle): beside them first, then rows of
   * two, or one where the water's too narrow; each checked for room for the boat */
  _lineUp(s, n) {
    const spec = PLAYER_BOATS[this.boat], sc = spec.scale || 1, L = (spec.length || 6) * sc, hb = (spec.halfBeam || 1) * sc;
    const fx = Math.sin(s.h), fz = Math.cos(s.h), rx = fz, rz = -fx;
    const room = (x, z) => [-0.45, 0, 0.45].every((k) => (this.under ? deepFor(this.boat, x + fx * L * k, z + fz * L * k) > 0 : sdfWorld(x + fx * L * k, z + fz * L * k) > hb + 0.6));
    const out = [];
    for (let k = 0; k < 30 && out.length < n; k++) {
      const back = k * (L + 3), sides = k === 0 ? [-1, 1] : [-0.5, 0.5];
      let row = sides.map((a) => [s.x - fx * back + rx * a * (hb * 2 + 1.5), s.z - fz * back + rz * a * (hb * 2 + 1.5)]).filter(([x, z]) => room(x, z));
      if (k > 0 && row.length < 2 && room(s.x - fx * back, s.z - fz * back)) row = [[s.x - fx * back, s.z - fz * back]];
      for (const [x, z] of row) if (out.length < n) out.push({ x, z });
    }
    // (no room found for everyone: the rest in single file further back)
    for (let k = out.length; k < n; k++) out.push({ x: s.x - fx * (k + 1) * (L + 3), z: s.z - fz * (k + 1) * (L + 3) });
    return out;
  }

  // ---- everyone ----

  msg(m) {
    const g = this.g;
    switch (m.op) {
      case 'invite': {
        // (busy in a trial or another race, or flying, or diving: not asked)
        if (this.busy || g.trials.active || g.player.lift > 2 || (g.player.submerged && !m.under)) return;
        const name = TRIALS[m.type].name, boat = PLAYER_BOATS[m.boat] ? PLAYER_BOATS[m.boat].name.toLowerCase() : 'boat';
        const nick = this._nickOf(m.from);
        g.ui.ask('race', `race${m.rid}`, {
          icon: '🏁', title: `Race ${nick}`, did: `${nick} is starting ${m.under ? 'an underwater' : 'a'} ${name} nearby.`,
          desc: `You'd race in their ${boat}, from beside them, and get your own boat back after. ${ASK} s to answer.`,
          accept: () => {
            if (this.busy || g.trials.active) return;
            this._reset();
            this.state = 'joined';
            this.rid = m.rid;
            this.starter = m.from;
            this.type = m.type;
            this.t = WAIT_GO;
            g.mp.race({ op: 'join', to: [m.from], rid: m.rid });
            g.ui.toast(`🏁 You're in ${nick}'s ${name}: the start's in a moment`, 3000);
          },
        });
        this._askT = ASK;
        return;
      }
      case 'join':
        if (this.state !== 'inviting' || m.rid !== this.rid) return;
        this.racers.set(m.from, { nick: this._nickOf(m.from), gate: 0 });
        g.ui.toast(`🏁 ${this._nickOf(m.from)} is in`, 1800);
        return;
      case 'go': {
        if (this.state !== 'joined' || m.rid !== this.rid || m.from !== this.starter) return;
        const me = m.slots.find((q) => q[0] === g.mp.id);
        if (!me || g.player.lift > 2 || g.player.submerged) { this._reset(); return; }
        this.type = m.type;
        this.boat = m.boat;
        this.home = g.player.type;
        if (g.player.type !== m.boat) g.setBoat(m.boat);
        const [sx, sz, sh] = m.course.s;
        const gates = m.course.g.map(([x, z, dx, dz, w, dist], k, all) => ({ x, z, dx, dz, w, dist, finish: k === all.length - 1 }));
        g.startTrial(m.type, null, null, { type: m.type, start: { x: sx, z: sz, h: sh }, gates, path: null, under: m.under }, true);
        if (!g.trials.active) { this._back(); this._reset(); return; }
        // your own place on the line (the trial holds you there until "Go!")
        g.trials.startPos = { x: me[1], z: me[2], h: me[3] };
        g.player.place(me[1], me[2], me[3]);
        // (an underwater race: straight down to the deep level, beside the starter)
        if (m.under && g.abilities.special && g.abilities.special.diveNow) g.abilities.special.diveNow(g.player);
        g.rig.snap(g.player);
        this._racing(m.racers);
        return;
      }
      case 'gate': {
        const r = this.racers.get(m.from);
        if (r && this.shared) r.gate = m.i + 1;
        return;
      }
      case 'res': {
        const r = this.racers.get(m.from);
        // (one who joined dropped out before the start: not lined up after all)
        if (r && this.state === 'inviting' && m.time === null) { this.racers.delete(m.from); return; }
        if (!r || !this.shared || r.time !== undefined) return;
        this._result(r, m.time);
        return;
      }
    }
  }

  _racing(ids) {
    const g = this.g;
    this.state = 'racing';
    this.racers = new Map(ids.filter((id) => id !== g.mp.id).map((id) => [id, { nick: this._nickOf(id), gate: 0 }]));
    this.order = 0;
    this.mine = undefined;
    this.cutoff = null;
    g.trials.shared = true;
  }

  _result(r, time) {
    r.time = time;
    if (time !== null) {
      r.order = ++this.order;
      if (this.cutoff === null && this.mine === undefined) {
        this.cutoff = CUTOFF;
        this.g.ui.toast(`🏁 ${r.nick} is home! ${CUTOFF} s to finish`, 3000);
      }
    }
    this._board();
  }

  /** your gate (trials.onGate) */
  gate(i) {
    if (this.state === 'racing') this.g.mp.race({ op: 'gate', to: this._to(), rid: this.rid, i });
  }

  /** your finish (trials.onFinish), before the trial shows its result: your place is the racers home before you */
  finish(time) {
    if (this.state !== 'racing') return;
    this.mine = time;
    this.myOrder = ++this.order;
    this.g.trials.place = this.myOrder;
    if (this.cutoff === null) this.cutoff = CUTOFF;
    this.g.mp.race({ op: 'res', to: this._to(), rid: this.rid, time });
    this._stop();
  }

  // you're out: the trial was quit, went off course, or the clock ran out on you
  _out(why) {
    if (this.state !== 'racing' || this.mine !== undefined) return;
    this.mine = null;
    this.g.mp.race({ op: 'res', to: this._to(), rid: this.rid, time: null });
    if (this.g.trials.active) this.g.trials.cancel(null);
    if (why) this.g.ui.toast(why, 3000);
    this._stop();
  }

  // your race is over (home or out): your own boat back, and the board
  _stop() {
    this.state = 'done';
    this._back();
    this._board(true);
  }

  _back() {
    const g = this.g, home = this.home;
    this.home = null;
    if (!home || home === g.player.type) return;
    if (g.boatFits(home)) g.setBoat(home);
    else g.ui.toast(`No room for your ${PLAYER_BOATS[home].name.toLowerCase()} here: the Boats panel has it when there is`, 3000);
  }

  /** a player left the world: out of the race */
  left(id) {
    const r = this.racers.get(id);
    if (!r) return;
    if (this.state === 'inviting') { this.racers.delete(id); return; }
    if (r.time === undefined) this._result(r, null);
  }

  /** the connection's gone: a race in hand goes on alone (your own trial is still running) */
  offline() {
    if (this.state === 'racing' || this.state === 'done') { this.g.trials.shared = false; this._back(); }
    this.g.ui.unask('race');
    this._reset();
  }

  /** the results so far: places by finishing order, then those still going, then those out */
  rows() {
    const g = this.g, all = [];
    all.push({ nick: g.mp.nick || 'You', you: true, time: this.mine, order: this.myOrder, gate: g.trials.active_i || 0 });
    for (const r of this.racers.values()) all.push(r);
    const rank = (r) => (r.time > 0 ? r.order : r.time === undefined ? 1000 - (r.gate || 0) : 2000);
    return all.sort((a, b) => rank(a) - rank(b));
  }

  _board(open = false) {
    if (this.state !== 'done') return;
    const going = [...this.racers.values()].some((r) => r.time === undefined);
    this.g.ui.raceBoard(this.rows(), { open, going: going && this.cutoff !== null ? this.cutoff : going ? -1 : 0, out: this.mine === null, name: TRIALS[this.type].name });
  }

  update(dt) {
    const g = this.g;
    if (this._askT > 0 && (this._askT -= dt) <= 0) g.ui.unask('race');
    if (this.state === 'idle') return;
    if (this.state === 'inviting') {
      this.t -= dt;
      if (this.t <= 0) this._go();
      return;
    }
    if (this.state === 'joined') {
      this.t -= dt;
      if (this.t <= 0) { this._reset(); g.ui.toast('The race didn’t start'); }
      return;
    }
    // your place: those home before you, then by gates passed and how near each is to their next gate
    if (this.state === 'racing') {
      const tr = g.trials, p = g.player, next = tr.gates.gates[tr.active_i];
      const me = (tr.active_i || 0) - (next ? Math.hypot(next.x - p.x, next.z - p.z) / 1e4 : 0);
      let place = 1;
      for (const [id, r] of this.racers) {
        if (r.time > 0) { place++; continue; }
        if (r.time === null) continue;
        const o = g.mp.others.get(id), ng = tr.gates.gates[r.gate];
        const them = r.gate - (o && ng ? Math.hypot(ng.x - o.x, ng.z - o.z) / 1e4 : 0);
        if (them > me) place++;
      }
      tr.place = place;
      if (!tr.active) return this._out(tr.state === 'finished' ? null : 'You’re out of the race');
    }
    if (this.cutoff !== null) {
      this.cutoff -= dt;
      if (this.cutoff <= 0) {
        this.cutoff = 0;
        if (this.state === 'racing') this._out('⏱ Time’s up: out of the race');
        for (const r of this.racers.values()) if (r.time === undefined) r.time = null;
        this._board();
        this.cutoff = null;
      } else if (this.state === 'done' && Math.ceil(this.cutoff) !== Math.ceil(this.cutoff + dt)) this._board();
    }
    // everyone's in (or out): the race is over
    if (this.state === 'done' && ![...this.racers.values()].some((r) => r.time === undefined)) {
      this._board();
      this._reset();
    }
  }
}

