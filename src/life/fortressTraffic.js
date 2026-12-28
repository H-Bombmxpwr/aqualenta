// The sea fortress's own flights (life/fortressLife.js draws them): the ways they fly, and who has the runway.
//
// They keep to the wall clock (Date.now()), not to anything of yours, so everyone in a shared world sees the same
// fighter roll down the runway at the same moment with nothing sent between you: two fighters take turns round a wide
// circuit (taxi out, take off, round, land, taxi back, park), and each helicopter flies a lap from its pad.
//
// But while you take off or land there the runway's yours. A fighter not yet out waits at its stand; one on the
// runway pulls off beside it; one in the air goes round in a circle, higher up. Each runs late by as long as it
// waited, and afterwards makes that up a little at a time, until it's back in step with everybody else's.

export const FIGHTER_P = 380, FIGHTER_OFF = [0, 120]; // s: one fighter's turn, and when in it each of the two starts
export const HELI_P = 160; // s: one helicopter's turn (each pad a third of one later than the last)
const TOUCH = 180; // m in from the runway's -u end that a landing comes down
const ASIDE = 28; // m from the runway's middle line that one pulled off it waits (its wingtip just clear of the edge)
const ROUND = 900, HIGHER = 220; // m: the circle one in the air waits in, and how much higher
const DOWN = 1.8; // rad of the circle it takes to come down again
const CATCH_UP = 0.1; // how much faster than the clock a late one goes
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const toward = (a, b, d) => a + Math.max(-d, Math.min(d, b - a));

// ---- a flight path: legs one after another in the runway's straight frame (u, v, y; heading phi: forward = cos, sin) ----
class Track {
  constructor() { this.legs = []; this.T = 0; this.end = null; }
  _add(dur, at, kind) { this.legs.push({ t0: this.T, dur, at, kind }); this.T += dur; this.end = at(dur); return this; }
  /** a straight run from where it is to b, its speed going evenly from v0 to v1 (m/s) */
  line(b, v0, v1, kind = 'air') {
    // (timed along its whole length, straight up included: a helicopter lifting off its pad)
    const a = this.end, du = b[0] - a.u, dv = b[1] - a.v, dy = b[2] - a.y, L = Math.hypot(du, dv), L3 = Math.hypot(L, dy) || 1e-3;
    const phi = L > 0.5 ? Math.atan2(dv, du) : a.phi, dur = (2 * L3) / Math.max(0.1, v0 + v1), acc = (v1 - v0) / dur;
    const climb = L > 5 ? dy / L : 0; // (nose up only flying forward)
    return this._add(dur, (t) => {
      const s = Math.min(L3, v0 * t + 0.5 * acc * t * t), f = s / L3;
      return { u: a.u + du * f, v: a.v + dv * f, y: a.y + dy * f, phi, turn: 0, climb, speed: v0 + acc * t, rotor: 1 };
    }, kind);
  }
  /** round an arc about centre c (u, v) through `sweep` rad (positive: anticlockwise in u, v) at speed s, height to y1 */
  arc(c, sweep, s, y1, kind = 'air') {
    const a = this.end, r = Math.hypot(a.u - c[0], a.v - c[1]), a0 = Math.atan2(a.v - c[1], a.u - c[0]), dur = (r * Math.abs(sweep)) / s;
    return this._add(dur, (t) => {
      const f = t / dur, th = a0 + sweep * f, sg = Math.sign(sweep);
      return { u: c[0] + Math.cos(th) * r, v: c[1] + Math.sin(th) * r, y: a.y + (y1 - a.y) * f, phi: th + sg * (Math.PI / 2), turn: (sg * s) / r, climb: (y1 - a.y) / (r * Math.abs(sweep)), speed: s, rotor: 1 };
    }, kind);
  }
  /** turn on the spot to face phi1 */
  pivot(phi1, dur, kind = 'taxi') {
    const a = this.end, d = angle(phi1 - a.phi);
    return this._add(dur, (t) => ({ ...a, phi: a.phi + d * (t / dur), turn: d / dur, climb: 0, speed: 0 }), kind);
  }
  /** stay put (rotor: how fast the blades go, 0 to 1, from rotor0 to rotor1) */
  hold(dur, kind = 'park', rotor0 = 0, rotor1 = 0) {
    const a = this.end;
    return this._add(dur, (t) => ({ ...a, turn: 0, climb: 0, speed: 0, rotor: rotor0 + (rotor1 - rotor0) * (t / dur) }), kind);
  }
  at(t) {
    for (const L of this.legs) if (t < L.t0 + L.dur) { const s = L.at(Math.max(0, t - L.t0)); s.kind = L.kind; return s; }
    return { ...this.end, kind: 'park', turn: 0, climb: 0, speed: 0, rotor: 0 };
  }
}

/** a fighter's turn from stand (su, sv): taxi out to the runway's nearer end, take off away from it, a wide
 *  racetrack round to the far side and back, land, roll out, taxi back and park facing the runway again */
export function fighterTrack(P, su, sv, Y) {
  const { RV, RL } = P, dir = su > 0 ? -1 : 1, ue = -dir * (RL - 15), side = 1, R = 1400;
  const ulo = ue + dir * 361, uc1 = ulo + dir * 2500, utd = ue + dir * (TOUCH - 15), uc2 = utd - dir * 3000, uro = utd + dir * 284;
  const k = new Track();
  k.end = { u: su, v: sv, y: Y, phi: Math.PI / 2, rotor: 0 };
  k.line([su, RV, Y], 8, 8, 'taxi').pivot(dir > 0 ? Math.PI : 0, 3).line([ue, RV, Y], 10, 10, 'taxi').pivot(dir > 0 ? 0 : Math.PI, 3).hold(5, 'spool');
  k.line([ulo, RV, Y], 0, 85, 'roll').line([uc1, RV, Y + 220], 85, 150, 'climb');
  k.arc([uc1, RV + side * R], dir * side * Math.PI, 150, Y + 250).line([uc2, RV + 2 * side * R, Y + 250], 150, 150);
  k.arc([uc2, RV + side * R], dir * side * Math.PI, 140, Y + 200).line([utd, RV, Y], 130, 72, 'final');
  k.line([uro, RV, Y], 72, 8, 'rollout').pivot(Math.sign(su - uro) > 0 ? 0 : Math.PI, 3).line([su, RV, Y], 10, 10, 'taxi');
  k.pivot(-Math.PI / 2, 3).line([su, sv, Y], 8, 8, 'taxi').pivot(Math.PI / 2, 4);
  return k;
}

/** a helicopter's turn from its pad: spool up, lift, out to a lap round a ring off the fortress, back, down, wind down */
export function heliTrack(P, pu, pv, Y) {
  const R = 320, c = [pu, pv + 560], H = Y + 80;
  const k = new Track();
  k.end = { u: pu, v: pv, y: Y, phi: Math.PI / 2, rotor: 0 };
  k.hold(7, 'spool', 0, 1).line([pu, pv, Y + 30], 3, 3).line([c[0], c[1] - R, H], 8, 30);
  k.arc(c, Math.PI * 2, 42, H).line([pu, pv, Y + 30], 30, 6).line([pu, pv, Y], 3, 1.5, 'down').hold(7, 'spool', 1, 0);
  return k;
}

const AIR = new Set(['climb', 'air', 'final']), GOING = new Set(['roll', 'rollout']); // (going: too fast to stop, it runs on)

/** the fighters' turns, and their waiting for you. tracks: one a stand; salt: where in the clock this fortress is */
export class FighterFlights {
  constructor(P, tracks, salt) {
    Object.assign(this, { P, tracks, salt });
    this.F = FIGHTER_OFF.map(() => ({ late: 0, held: false, aside: 0, phi: null, round: 0, up: 0, end: 0 }));
  }

  _turn(f, now) {
    const t = now + this.salt * FIGHTER_P - FIGHTER_OFF[f] - this.F[f].late, n = Math.floor(t / FIGHTER_P), N = this.tracks.length;
    const s = (((n * 2 + f) % N) + N) % N;
    return { n, s, tt: t - n * FIGHTER_P, track: this.tracks[s] };
  }

  /** the runway's wanted this instant (you're put at the end of it, a cut in the picture): those on the ground are
   *  back at their stands, and those coming in or going out are already up out of the way */
  clear(now) {
    this.F.forEach((F, f) => {
      const { tt, track } = this._turn(f, now);
      if (tt >= track.T) return;
      const st = track.at(tt);
      if (AIR.has(st.kind)) { F.up = 1; F.held = true; return; }
      const off = track.legs.find((L) => L.kind === 'roll');
      F.late += tt <= off.t0 + off.dur ? tt : tt - track.T; // (not off yet: its turn starts over; down already: it's over)
      F.aside = 0; F.phi = null;
    });
  }

  /** each flight now: [{ s: its stand, id, st: where it is, or null once it's parked }]. mine: the runway's yours */
  tick(now, mine) {
    // (how long they've waited is told by the same clock as their turns, not the game's own step: that's cut short on a
    // slow frame, and one holding for you would creep on and land. After a long stop, a hidden tab say, start clear; so
    // too when the fortress has only now come in sight, you already on your way in)
    const gone = now - (this.last ?? -Infinity), dt = gone > 3 ? 0 : Math.max(0, gone);
    this.last = now;
    if (gone > 3 && mine) this.clear(now);
    for (const F of this.F) { if (F.held) F.late += dt; F.held = false; } // (before looking where they are: one about to touch down mustn't get a frame further)
    const turns = this.F.map((_, f) => this._turn(f, now));
    // who goes first on the runway, as run late by different times they could meet on it: those landing before those
    // going out, and of two the same the one further on (0: no need of it now)
    const LANDING = 1000, claim = turns.map(({ tt, track }) => {
      if (tt >= track.T) return 0;
      const st = track.at(tt), last = track.legs.find((L) => L.kind === 'final');
      if (tt >= last.t0) return st.v > this.P.RV - ASIDE ? LANDING + tt - last.t0 : 0;
      return st.kind === 'air' ? 0 : tt;
    });
    const circling = this.F.some((F) => F.round > 0);
    return this.F.map((F, f) => {
      const { n, s, tt, track } = turns[f], id = `f${n}:${f}`, wait = claim.some((q) => q > claim[f]);
      if (tt >= track.T) { F.aside = F.round = F.up = F.end = 0; F.phi = null; F.late -= Math.max(track.T - tt, Math.min(FIGHTER_P - tt, F.late)); return { s, id, st: null }; } // (parked, nobody sees it make its time up)
      const st = track.at(tt);
      if (GOING.has(st.kind)) return { s, id, st };
      if (AIR.has(st.kind)) return { s, id, st: this._circle(F, st, dt, mine || (wait && st.kind === 'final')) };
      return { s, id, st: this._aside(F, st, dt, mine || (claim[f] < LANDING && (circling || wait))) }; // (nor out in front of one still circling; one just down gets off the runway)
    });
  }

  _catchUp(F, dt) { F.late = toward(F.late, 0, dt * CATCH_UP); }

  // in the air: round a circle on the side away from the fortress, and back into its own way where it left it
  _circle(F, st, dt, mine) {
    if (!mine && !F.round) { F.up = 0; this._catchUp(F, dt); return st; }
    F.held = true;
    const speed = Math.max(80, st.speed), sg = Math.cos(st.phi) >= 0 ? 1 : -1, was = F.round, y0 = F.up, turn = 2 * Math.PI;
    F.round += was ? (speed / ROUND) * dt : 1e-6; // (the frame it begins, its own way has moved it on already)
    // (let go, it finishes this time round, or the next if there's not enough of this one left to come down in)
    if (mine) F.end = 0; else F.end ||= Math.ceil((F.round + DOWN) / turn) * turn;
    if (F.end && F.round >= F.end) { F.round = F.up = F.end = 0; return st; }
    F.up = mine ? Math.min(1, F.up + dt / 14) : Math.min(F.up, (F.end - F.round) / DOWN);
    const ease = (k) => k * k * (3 - 2 * k), phi = st.phi + sg * F.round, r = sg * ROUND;
    return {
      ...st, kind: 'air', speed, phi, turn: (sg * speed) / ROUND,
      u: st.u + r * (Math.sin(phi) - Math.sin(st.phi)), v: st.v - r * (Math.cos(phi) - Math.cos(st.phi)),
      y: st.y + HIGHER * ease(F.up), climb: dt > 0 ? (HIGHER * (ease(F.up) - ease(y0))) / (speed * dt) : 0,
    };
  }

  // on the ground: it stops where it is, and off the runway if it's on it; then back on, and on with its turn
  _aside(F, st, dt, wait) {
    const on = st.v > this.P.RV - ASIDE, want = wait && on ? this.P.RV - ASIDE - st.v : 0, go = want - F.aside;
    if (!wait && !F.aside && F.phi === null) { this._catchUp(F, dt); return st; }
    F.held = true;
    F.phi ??= st.phi;
    const way = Math.abs(go) > 0.05 ? Math.sign(go) * (Math.PI / 2) : st.phi, d = angle(way - F.phi);
    F.phi += toward(0, d, dt * 1.2);
    const speed = Math.abs(go) > 0.05 ? 10 * Math.max(0, Math.cos(d)) : 0;
    F.aside = Math.abs(go) > 0.05 ? toward(F.aside, want, speed * dt) : want;
    const phi = F.phi;
    if (!wait && !F.aside && Math.abs(angle(st.phi - F.phi)) < 0.01) F.phi = null; // (as it was: on it goes)
    return { ...st, v: st.v + F.aside, phi, speed, turn: 0, kind: 'taxi' };
  }
}
