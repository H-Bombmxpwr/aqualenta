// Sounds with a place in the world, heard in 3D on headphones (and as plain left and right on speakers). Anything
// that isn't your own boat goes through here: other players and their engines, horns, sirens and songs, traffic,
// gondoliers, cafés, bells, gulls, the festa, the fortress. paths.js works out the way each sound takes to you;
// this plays it: from the right direction (an HRTF panner: how a head and two ears colour a sound), as late as
// sound is slow (which bends its pitch as it passes, the Doppler effect), duller with distance and round corners,
// with its first echoes off the walls and more of the canal's reverb the further off it is.
//
// A source is only a place and a gain to play into (source.in). The costly part, a voice, is lent to the loudest
// few within earshot. Your ears are at your boat, facing the way the camera looks.
import { survey, solve, echoes, SOUND } from './paths.js';
import { sdfWorld, sdfNormal, toGrid } from '../world/layout.js';
import { regionLand } from '../world/regions/index.js';
import { terrainAt } from '../boats/seaplane.js';

const VOICES = 14; // at once
const LATE = 3; // s: the longest a sound is delayed (about a kilometre)
const BUSES = ['amb', 'engine', 'fx']; // which volume slider a source follows: ambience, engine, the master alone
const HIGH = 25; // m up, clear over the rooftops: nothing in the way and no walls to echo off

/** the world as paths.js wants it; what stands on land: houses in the city, trees and slopes on an island, the low
 *  quays and sheds of a region */
const WORLD = {
  sdf: sdfWorld,
  normal: sdfNormal,
  top(x, z) {
    if (regionLand(...toGrid(x, z))) return 5;
    const h = terrainAt(x, z);
    return h > 0 ? h + 2 : 13;
  },
};

class Voice {
  constructor(space) {
    const c = space.a.ctx;
    this.space = space;
    this.late = c.createDelay(LATE + 0.1);
    this.air = c.createBiquadFilter(); this.air.type = 'lowpass'; this.air.Q.value = 0.4;
    this.g = c.createGain(); this.g.gain.value = 0;
    this.pan = c.createPanner(); this.pan.panningModel = 'HRTF'; this.pan.rolloffFactor = 0; // (the distance is ours to work out)
    this.send = c.createGain(); this.send.gain.value = 0;
    this.late.connect(this.air).connect(this.g).connect(this.pan);
    this.air.connect(this.send);
    // two echoes off the walls: later, duller, from their own side
    this.echo = [0, 1].map(() => {
      const d = c.createDelay(1), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
      f.type = 'lowpass'; f.frequency.value = 2600; g.gain.value = 0;
      this.late.connect(d).connect(f).connect(g).connect(p);
      return { d, g, p };
    });
    this.src = null;
  }

  take(src) {
    const b = this.space.buses[src.bus];
    this.src = src; src.voice = this;
    this.fresh = true;
    src.in.connect(this.late);
    this.pan.connect(b.dry); this.send.connect(b.wet);
    for (const e of this.echo) e.p.connect(b.dry);
  }

  /** let go of its source: fades first (a cut would click), then goes back to the pool */
  drop() {
    const src = this.src, t = this.space.a.ctx.currentTime;
    if (!src) return;
    this.src = null; src.voice = null; this.leaving = true;
    for (const g of [this.g, this.send, ...this.echo.map((e) => e.g)]) g.gain.setTargetAtTime(0, t, 0.02);
    setTimeout(() => {
      src.in.disconnect(this.late);
      for (const n of [this.pan, this.send, ...this.echo.map((e) => e.p)]) n.disconnect();
      this.leaving = false;
    }, 120);
  }

  /** each frame: on towards what paths.js last said */
  play(dt) {
    const S = this.space, s = this.src, E = S.ears, w = s.way, t = S.a.ctx.currentTime, k = this.fresh ? 0.001 : 0.05;
    if (!w) return;
    // the direct sound follows the source itself between answers; one round a corner stays at the corner
    const direct = w.via === 'direct', x = direct ? s.x : w.x, z = direct ? s.z : w.z;
    const D = Math.hypot(s.x - E.x, s.y - E.y, s.z - E.z), len = w.via === 'corner' ? w.len : D;
    const dx = x - E.x, dy = (direct ? s.y : E.y) - E.y, dz = z - E.z, l = Math.hypot(dx, dy, dz) || 1;
    // (the listener stays where Web Audio puts it: at the origin, facing -z; the world turns round it. Something
    // right alongside is all round you rather than hard in one ear)
    const near = Math.min(1, l / 4), P = this.pan;
    const px = ((dx * -E.fz + dz * E.fx) / l) * near, py = (dy / l) * near, pz = -((dx * E.fx + dz * E.fz) / l) * near - (1 - near);
    P.positionX.setTargetAtTime(px, t, k); P.positionY.setTargetAtTime(py, t, k); P.positionZ.setTargetAtTime(pz, t, k);
    // its delay slides with the distance, never faster than sound could; a jump (a teleport) starts over
    const want = Math.min(LATE, len / SOUND);
    if (this.fresh || Math.abs(want - this.lag) > 0.4) { this.lag = want; this.late.delayTime.cancelScheduledValues(t); this.late.delayTime.setValueAtTime(want, t); }
    else { this.lag += Math.max(-0.6 * dt, Math.min(0.6 * dt, want - this.lag)); this.late.delayTime.setTargetAtTime(this.lag, t, 0.05); }
    const loud = s.falloff(len) * w.gain, g = s.level * loud;
    this.g.gain.setTargetAtTime(g, t, this.fresh ? 0.02 : 0.08);
    this.air.frequency.setTargetAtTime(Math.max(150, Math.min(w.cut, 20000 / (1 + len / 220))), t, k * 2);
    // the reverb falls away slower than the sound itself, so what's far off is mostly echo
    this.send.gain.setTargetAtTime(s.level * Math.sqrt(loud * s.falloff(len)) * (0.25 + 0.5 * (1 - S.open)), t, 0.1);
    this.echo.forEach((e, i) => {
      const q = s.back && s.back[i];
      if (q) {
        e.d.delayTime.setTargetAtTime(Math.max(0, Math.min(1, (q.len - len) / SOUND)), t, 0.08);
        e.p.pan.setTargetAtTime(Math.max(-0.9, Math.min(0.9, S.pan(q.x, q.z))), t, 0.08);
      }
      e.g.gain.setTargetAtTime(q ? 0.45 * s.level * s.falloff(q.len) : 0, t, 0.1);
    });
    this.fresh = false;
  }
}

/** a place a sound comes from: play into `in`, move it with x, y (m over the water), z or have it `follow` something */
class Source {
  constructor(space, { x = 0, y = 1.5, z = 0, ref = 15, max = 400, level = 1, bus = 'amb', follow = null } = {}) {
    Object.assign(this, { space, x, y, z, ref, max, level, bus, follow });
    this.in = space.a.ctx.createGain();
    this.voice = null; this.way = null; this.back = null;
    this.until = Infinity;
    this._follow();
  }
  _follow() { const f = this.follow; if (f) { this.x = f.x; this.z = f.z; this.y = f.y ?? 1.5 + (f.lift || 0); } }
  /** how loud at d m: whole within ref, then as 1/d, gone by max */
  falloff(d) { return (this.ref / Math.max(this.ref, d)) * Math.max(0, Math.min(1, (this.max - d) / (this.max * 0.35))); }
  move(x, z, y = this.y) { this.x = x; this.z = z; this.y = y; }
  /** over, after s more seconds of it (heard as late as it is far) */
  end(s = 0) { this.until = Math.min(this.until, this.space.a.ctx.currentTime + s + Math.min(LATE, this.space.dist(this) / SOUND) + 0.1); }
}

export class Space {
  /** a: the AudioEngine, its context made */
  constructor(a) {
    const c = a.ctx;
    this.a = a;
    this.ears = { x: 0, y: 1.5, z: 0, fx: 0, fz: 1 };
    this.open = 1; // 0 shut in .. 1 open water
    this.sources = new Set();
    this.voices = [];
    this.around = { rays: [], corners: [] };
    this.look = null;
    this.turn = 0;
    // everything goes past here: under water, all of it is dull and faint
    this.under = c.createBiquadFilter(); this.under.type = 'lowpass'; this.under.frequency.value = 20000;
    this.under.connect(a.master);
    this.buses = {};
    for (const b of BUSES) {
      const dry = c.createGain(), wet = c.createGain();
      dry.connect(this.under); wet.connect(a.reverb);
      this.buses[b] = { dry, wet };
    }
  }

  /** the volume sliders (AudioEngine.applyVolumes) */
  volumes(v) {
    const t = this.a.ctx.currentTime;
    for (const b of BUSES) for (const n of [this.buses[b].dry, this.buses[b].wet]) n.gain.setTargetAtTime(v[b], t, 0.1);
  }

  /** a lasting sound: move it, or give it something to follow, and end() it */
  source(o) { const s = new Source(this, o); this.sources.add(s); return s; }
  /** a passing sound, dur s long: the node to play it into */
  once(dur, o) { const s = this.source(o); s.end(dur); return s.in; }

  dist(s) { const E = this.ears; return Math.hypot(s.x - E.x, s.y - E.y, s.z - E.z); }
  /** where (x, z) is: -1 left .. 1 right */
  pan(x, z) { const E = this.ears, dx = x - E.x, dz = z - E.z; return (dx * -E.fz + dz * E.fx) / (Math.hypot(dx, dz) || 1); }

  _solve(s) {
    const E = this.ears;
    if (E.y > HIGH) { s.way = { via: 'direct', gain: 1, cut: 20000 }; s.back = null; return; }
    s.way = solve(WORLD, E, s, this.around.corners);
    s.back = s.way.via === 'direct' && this.dist(s) < 200 && s.y < HIGH ? echoes(WORLD, E, s, this.around.rays) : null;
  }

  /** each frame. ears: { x, y, z, fx, fz: the way they face, under: beneath the surface } */
  update(dt, ears) {
    const E = Object.assign(this.ears, ears), t = this.a.ctx.currentTime;
    this.under.frequency.setTargetAtTime(E.under ? 420 : 20000, t, 0.1);
    // what stands round you, a few rays a frame
    if (E.y > HIGH) { this.look = null; this.open = 1; }
    else {
      this.look ||= survey(WORLD, E.x, E.z);
      const r = this.look.next();
      if (r.done) { this.around = r.value; this.open = r.value.open; this.look = null; }
    }
    // who's worth a voice: the loudest (those that have one keep it unless clearly beaten, so none flickers)
    const want = [];
    for (const s of this.sources) {
      s._follow();
      if (t > s.until) { this.sources.delete(s); s.voice?.drop(); continue; }
      const loud = s.level * s.falloff(this.dist(s)) * (s.voice ? 1.4 : 1);
      if (loud > 0.002) want.push([loud, s]); else s.voice?.drop();
    }
    want.sort((p, q) => q[0] - p[0]);
    for (const [, s] of want.slice(VOICES)) s.voice?.drop();
    for (const [, s] of want.slice(0, VOICES)) {
      if (s.voice) continue;
      let v = this.voices.find((q) => !q.src && !q.leaving);
      if (!v) { if (this.voices.length >= VOICES + 4) continue; this.voices.push((v = new Voice(this))); }
      this._solve(s);
      v.take(s);
    }
    // the paths, one a frame in turn
    const live = this.voices.filter((v) => v.src);
    if (live.length) this._solve(live[this.turn++ % live.length].src);
    for (const v of live) v.play(dt);
  }
}
