// Speed trials: a route of floating gates generated along the canal network
// from wherever you are. Sprint and Grand Tour are against the clock (medals
// by average speed); Time Attack is endless, and each gate buys more time.
import { fmtTime } from '../ui/ui.js';
import { PathFollower } from '../navigation/pathFollower.js';
import { RiverPlanner } from '../navigation/riverPath.js';
import { GateSet } from './gates.js';
import { getSeed, seedToHex } from '../core/rng.js';
import { sdfWorld, toGrid } from '../world/layout.js';
import { nearGiant } from '../world/islandLayout.js';
import { DeepPlanner, deepEnough } from './deepCourse.js';
import { deepFor } from '../boats/deepSubs.js';

export const TRIALS = {
  sprint: { name: 'Sprint', length: 600, gateEvery: 85 },
  tour: { name: 'Grand Tour', length: 1500, gateEvery: 105 },
  timeattack: { name: 'Time Attack', length: Infinity, gateEvery: 90, startTime: 22 },
  regatta: { name: 'Regatta', length: 900, gateEvery: 95, race: true },
};
export const TRIAL_ORDER = ['sprint', 'tour', 'timeattack', 'regatta'];

// medal thresholds as average speeds (m/s) over the route
const MEDALS = [['Gold', 15], ['Silver', 12], ['Bronze', 9.5]];
const STORE = 'acqua-lenta-trials-v1';

function loadBests() {
  try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; }
}
function saveBests(b) {
  try { localStorage.setItem(STORE, JSON.stringify(b)); } catch { /* ignore */ }
}

export class Trials {
  /** hooks: { ui, audio } */
  constructor(scene, hooks) {
    this.gates = new GateSet(scene);
    this.ui = hooks.ui;
    this.audio = hooks.audio;
    this.onTeleport = hooks.onTeleport || (() => {});
    this.onRace = hooks.onRace || (() => {}); // (trials) => line up the rivals
    this.onRaceEnd = hooks.onRaceEnd || (() => {});
    this.onFinish = hooks.onFinish || (() => {}); // (time) a Sprint, Tour or Regatta completed
    this.onGate = hooks.onGate || (() => {}); // (index passed, time)
    this.place = 1; // regatta: your place, kept up to date by the game (or by a shared race, src/net/race.js)
    this.shared = false; // a race with other players: your place shows whatever the kind
    this.state = 'idle';
    this.bests = loadBests();
  }

  get active() {
    return this.state === 'countdown' || this.state === 'running';
  }

  _bestKey(type) {
    return `${seedToHex(getSeed())}:${type}${this.under ? ':under' : ''}`;
  }

  /** course: replay a recorded course ({ gates, start, path, under }) instead of making a new one;
   *  random: a seeded generator, for a course that comes out the same every time (the daily);
   *  under: { type, v } for a sub dived deep (its type, its top speed dived): an underwater course */
  start(type, player, course = null, random = null, under = null) {
    this.cancel(null);
    const def = TRIALS[type];
    this.type = type;
    this.def = def;
    // underwater: through open deep water, the gates down at the depth a dived sub holds (a replayed course says so)
    this.under = course ? (course.under && under ? under : null) : under;
    if (course && def.length !== Infinity) return this._startCourse(player, course);
    // by a giant island the route runs up one of its rivers; otherwise through the canals
    const [pgx, pgz] = toGrid(player.x, player.z);
    if (this.under) {
      this.planner = new DeepPlanner(this.under.type, player.x, player.z, player.heading, random || Math.random);
      if (!this.planner.ok) return false;
    } else this.planner = nearGiant(pgx, pgz, 900) ? RiverPlanner.near(player.x, player.z, 6000) : null;
    if (!this.planner) {
      this.planner = new PathFollower({ lane: () => 0, straightBias: 1.3, ...(random ? { random } : {}) });
      if (!this.planner.startNear(player.x, player.z, player.heading)) return false;
    }
    this._lay(def, player);
    // (under water its wandering can end in a corner of the deep with no way on: another go wanders another way)
    for (let n = 0; this.under && this.boxedIn && n < 6; n++) {
      this.planner = new DeepPlanner(this.under.type, player.x, player.z, player.heading, random || Math.random);
      this._lay(def, player);
    }
    if (def.length !== Infinity) this.route[this.route.length - 1].finish = true;
    this.gates.build(this.route);
    // line up just in front of the first gate, facing it
    const g0 = this.route[0];
    let back = this.under ? 24 : 18;
    while (back > 5) {
      const x = g0.x - g0.dx * back, z = g0.z - g0.dz * back;
      let clear = true;
      if (this.under) clear = deepEnough(this.under.type, x, z, this.planner.trench);
      else for (let k = -1; k <= 1; k++) if (sdfWorld(x + g0.dz * k * player.beam * 0.6, z - g0.dx * k * player.beam * 0.6) < player.beam * 0.6 + 0.4) clear = false;
      if (clear) break;
      back -= 3;
    }
    this.startPos = { x: g0.x - g0.dx * back, z: g0.z - g0.dz * back, h: Math.atan2(g0.dx, g0.dz) };
    return this._go(player);
  }

  /** the gates, as the planner finds the way, up to the course's length (or its first four: more come as you go) */
  _lay(def, player) {
    const from = this.planner.start ? { x: this.planner.start[0], z: this.planner.start[1] } : player;
    this.cursor = { x: from.x, z: from.z, acc: 0, since: -30 };
    this.path = [{ x: from.x, z: from.z, s: 0 }]; // the course's centreline, for the regatta's rivals
    this.route = [];
    this.boxedIn = false;
    const target = def.length === Infinity ? 4 : Infinity;
    while (this.route.length < target) {
      const g = this._nextGate(), last = this.route[this.route.length - 1];
      // no further on than the gate before: there's no way on from there, so the course ends at that one (it would
      // never come to its length, and the page would hang looking)
      if (last && g.dist - last.dist < 5) { this.boxedIn = true; break; }
      this.route.push(g);
      if (def.length !== Infinity && g.dist >= def.length) break;
    }
  }

  _startCourse(player, c) {
    this.planner = null;
    this.route = c.gates.map((g) => this._depth({ ...g }));
    this.route[this.route.length - 1].finish = true;
    this.path = c.path ? c.path.map((q) => ({ ...q })) : [{ x: c.start.x, z: c.start.z, s: 0 }];
    this.gates.build(this.route);
    this.startPos = { ...c.start };
    return this._go(player);
  }

  _go(player) {
    const def = this.def;
    // what it takes to set this exact course up again (ghost races, challenge links)
    this.course = def.length === Infinity ? null : {
      type: this.type, start: { ...this.startPos },
      gates: this.route.map(({ x, z, dx, dz, w, dist, finish }) => ({ x, z, dx, dz, w, dist, finish })),
      path: def.race ? this.path : null, under: !!this.under,
    };
    player.place(this.startPos.x, this.startPos.z, this.startPos.h);
    this.onTeleport();
    this.active_i = 0;
    this.prevSide = null;
    this.time = 0;
    this.timeLeft = def.startTime || 0;
    this.countdown = 3.2;
    this.lastBeep = 4;
    this.state = 'countdown';
    this.ui.trialShow(this.under ? `Underwater ${def.name}` : def.name);
    this.diveNag = 0;
    if (def.race) {
      // run the path on a little past the finish so rivals aim through it (a replayed course has it already)
      const c = { ...this.cursor };
      for (let k = 0; this.planner && k < 30; k++) {
        const w = this.planner.shift();
        c.acc += Math.hypot(w.x - c.x, w.z - c.z);
        c.x = w.x; c.z = w.z;
        this.path.push({ x: w.x, z: w.z, s: c.acc });
      }
      this.place = 1;
      this.onRace(this);
    }
    return true;
  }

  // a gate's height: on the water, or (underwater) down at the depth the sub holds there, and as tall as the sub
  _depth(g) {
    const u = this.under;
    g.y = u ? -(deepFor(u.type, g.x, g.z) || 6) : 0;
    if (u) g.sub = u.type;
    return g;
  }

  _nextGate() {
    const c = this.cursor;
    for (let guard = 0, still = 0; guard < 400 && still < 3; guard++) {
      const w = this.planner.shift();
      const d = Math.hypot(w.x - c.x, w.z - c.z);
      still = d < 0.01 ? still + 1 : 0; // (the same place over and over: boxed in, and slow to keep asking)
      c.acc += d;
      c.since += d;
      c.x = w.x;
      c.z = w.z;
      if (this.path) this.path.push({ x: w.x, z: w.z, s: c.acc });
      if (!w.node && c.since >= this.def.gateEvery) {
        const n = this.planner.wps[0];
        let dx = n.x - w.x, dz = n.z - w.z;
        const l = Math.hypot(dx, dz) || 1;
        dx /= l; dz /= l;
        c.since = 0;
        return this._depth({ x: w.x, z: w.z, dx, dz, w: Math.max(5, Math.min(16, w.hw * 2 - 1.2)), dist: c.acc });
      }
    }
    return this._depth({ x: c.x, z: c.z, dx: 0, dz: 1, w: 8, dist: c.acc });
  }

  cancel(reason) {
    if (this.state === 'idle') return;
    this.state = 'idle';
    this.onRaceEnd();
    this.gates.clear();
    this.ui.trialHide();
    if (reason) {
      this.ui.toast(reason);
      this.audio.fail();
    }
  }

  update(dt, player) {
    if (!this.active) return;
    const g = this.gates.gates[this.active_i];
    this.gates.update(dt, this.active_i);

    if (this.state === 'countdown') {
      // hold on the start line until "Go!"
      player.place(this.startPos.x, this.startPos.z, this.startPos.h);
      this.countdown -= dt;
      const n = Math.ceil(this.countdown);
      if (n < this.lastBeep && n >= 1) {
        this.lastBeep = n;
        this.ui.countdown(String(n));
        this.audio.beep(520, 0.15);
      }
      if (this.countdown <= 0) {
        this.state = 'running';
        this.ui.countdown('Go!');
        this.audio.beep(880, 0.35);
      }
    } else {
      this.time += dt;
      if (this.def.startTime) {
        this.timeLeft -= dt;
        if (this.timeLeft <= 0) return this._finishTimeAttack();
      }
    }

    // gate crossing: from behind the gate line to in front of it, within its width
    const rx = player.x - g.x, rz = player.z - g.z;
    const side = rx * g.dx + rz * g.dz;
    const lat = Math.abs(rx * g.dz - rz * g.dx);
    const crossed = this.prevSide !== null && this.prevSide < 0 && side >= 0 && lat < g.w / 2 + 1.5;
    this.prevSide = side;
    const dist = Math.hypot(rx, rz);
    // (an underwater gate counts only for a sub dived to it, give or take 8 m: up on the surface it's swum over)
    const atDepth = !this.under || (player.submerged && Math.abs((player.lift || 0) - g.y) < 8);
    if (this.state === 'running' && (crossed || dist < Math.max(2.5, g.w * 0.3)) && !atDepth) {
      this.diveNag -= dt;
      if (this.diveNag <= 0) { this.diveNag = 3; this.ui.toast('⬇ Dive deep (E): the gates are under water', 2200); }
    } else if (this.state === 'running' && (crossed || dist < Math.max(2.5, g.w * 0.3))) this._passGate(player);
    else if (dist > 320) this.cancel('Trial abandoned: off course');

    const next = this.gates.gates[this.active_i];
    if (next && this.active) {
      const bearing = Math.atan2(next.x - player.x, next.z - player.z) - player.heading;
      const total = this.def.length === Infinity ? null : this.gates.gates.length;
      this.ui.trialUpdate({
        time: this.def.startTime ? this.timeLeft : this.time,
        countdown: !!this.def.startTime,
        gate: this.active_i + 1, total,
        bearing, dist: Math.hypot(next.x - player.x, next.z - player.z),
        best: this.bests[this._bestKey(this.type)],
        timeAttack: !!this.def.startTime,
        place: this.def.race || this.shared ? this.place : null,
      });
    }
  }

  _passGate() {
    const g = this.gates.gates[this.active_i];
    this.active_i++;
    this.prevSide = null;
    this.audio.chime(this.active_i);
    this.onGate(this.active_i - 1, this.time);
    if (this.def.startTime) {
      // time attack: buy time for the next stretch, keep the route topped up
      const nextG = this._nextGate();
      this.gates.add(nextG);
      const ahead = this.gates.gates[this.active_i];
      const gap = ahead ? Math.hypot(ahead.x - g.x, ahead.z - g.z) : 90;
      const bonus = gap / 12.5 + 1.2;
      this.timeLeft += bonus;
      this.ui.toast(`+${bonus.toFixed(1)} s`);
      return;
    }
    if (g.finish) this._finish();
  }

  _finish() {
    this.onFinish(this.time);
    if (this.def.race) return this._finishRace();
    const len = this.route[this.route.length - 1].dist;
    const avg = len / this.time;
    // (under water, by the sub's own top speed dived: the boats' marks are out of any sub's reach)
    const marks = this.under ? MEDALS.map(([m], k) => [m, this.under.v * [0.85, 0.72, 0.6][k]]) : MEDALS;
    const medal = (marks.find(([, v]) => avg >= v) || [null])[0];
    const key = this._bestKey(this.type);
    const prev = this.bests[key];
    const record = prev === undefined || this.time < prev;
    if (record) {
      this.bests[key] = this.time;
      saveBests(this.bests);
    }
    this.state = 'finished';
    this.gates.clear();
    this.ui.trialHide();
    this.audio.fanfare(!!medal);
    this.ui.trialResult({
      name: this.under ? `Underwater ${this.def.name}` : this.def.name, type: this.type, time: this.time, medal, record, best: this.bests[key],
      detail: `${(len / 1000).toFixed(2)} km at ${(avg * 1.94384).toFixed(1)} kn average`,
      targets: marks.map(([m, v]) => `${m} ${fmtTime(len / v)}`).join(' · '),
    });
  }

  _finishRace() {
    const place = this.place;
    const medal = ['Gold', 'Silver', 'Bronze'][place - 1] || null;
    const key = this._bestKey(this.type);
    const prev = this.bests[key];
    const record = place === 1 && (prev === undefined || this.time < prev);
    if (record) {
      this.bests[key] = this.time;
      saveBests(this.bests);
    }
    this.state = 'finished';
    this.gates.clear();
    this.ui.trialHide();
    this.onRaceEnd();
    this.audio.fanfare(place === 1);
    const ord = ['1st', '2nd', '3rd', '4th'][place - 1] || `${place}th`;
    this.ui.trialResult({
      name: `${this.under ? 'Underwater regatta' : 'Regatta'}: ${ord} place`, type: this.type, time: this.time, medal, record, best: this.bests[key],
      detail: place === 1 ? 'You won the regatta!' : `${place - 1} crew${place > 2 ? 's' : ''} beat you to the line`,
      targets: 'Win for gold · 2nd silver · 3rd bronze',
    });
  }

  _finishTimeAttack() {
    const passed = this.active_i;
    const key = this._bestKey(this.type);
    const prev = this.bests[key];
    const record = prev === undefined || passed > prev;
    if (record) {
      this.bests[key] = passed;
      saveBests(this.bests);
    }
    const medal = passed >= 15 ? 'Gold' : passed >= 10 ? 'Silver' : passed >= 6 ? 'Bronze' : null;
    this.state = 'finished';
    this.gates.clear();
    this.ui.trialHide();
    this.audio.fanfare(!!medal);
    this.ui.trialResult({
      name: this.def.name, type: this.type, gates: passed, medal, record, best: this.bests[key],
      detail: `${passed} gates in ${this.time.toFixed(1)} s`,
      targets: 'Gold 15 · Silver 10 · Bronze 6 gates',
    });
  }

  // for the minimap
  get upcoming() {
    return this.active ? this.gates.gates.slice(this.active_i) : [];
  }
}
