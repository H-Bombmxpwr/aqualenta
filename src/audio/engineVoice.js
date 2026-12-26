// An engine's sound: a two-stroke outboard by default, each boat with its own pitch, tone and loudness (engineSound
// in boats/playerBoats.js), and on top of it, where a boat has them, a big diesel's rumble, an open propeller, or a
// plane's rocket instead. Your own boat's plays as it is; Engines gives the other players near you, and the traffic
// close by, theirs, each heard from where it is (space.js).
import { PLAYER_BOATS as BOATS } from '../boats/playerBoats.js';

const drive = (k) => { const c = new Float32Array(1024); for (let i = 0; i < 1024; i++) c[i] = Math.tanh(((i / 1023) * 2 - 1) * k); return c; };

export class EngineVoice {
  /** a: the AudioEngine; out: where it plays; wash: with the hull's splash through the water too */
  constructor(a, out, wash = false) {
    this.a = a; this.out = out;
    this.running = []; // (every oscillator and loop, to stop)
    const ctx = a.ctx;
    this.osc = this._osc('sawtooth');
    this.sub = this._osc('square');
    const oscG = this._gain(0.25), subG = this._gain(0.35);
    // pulsed noise: noise amplitude-modulated at the firing frequency
    const nbp = this._filter('bandpass', 900, 0.8), am = this._gain(0.25), depth = this._gain(0.25);
    this.sub.connect(depth).connect(am.gain);
    this._loop(a.white).connect(nbp).connect(am);
    const shaper = ctx.createWaveShaper(); shaper.curve = drive(2.2);
    this.lp = this._filter('lowpass', 260, 1.2);
    this.gain = this._gain(0);
    this.osc.connect(oscG).connect(shaper);
    this.sub.connect(subG).connect(shaper);
    am.connect(shaper);
    shaper.connect(this.lp).connect(this.gain).connect(out);
    if (wash) { this.wash = this._gain(0); this._loop(a.white).connect(this._filter('bandpass', 1500, 0.5)).connect(this.wash).connect(out); }
  }

  _osc(type, f = 40) { const o = this.a.ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(); this.running.push(o); return o; }
  _loop(buf) { const s = this.a._loop(buf); this.running.push(s); return s; }
  _gain(v) { const g = this.a.ctx.createGain(); g.gain.value = v; return g; }
  _filter(type, f, q) { const b = this.a.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }

  // sub-bass rumble for big diesels
  _buildRumble() {
    this.rumble = this._osc('triangle');
    this.rumbleG = this._gain(0);
    this.rumble.connect(this._filter('lowpass', 140, 1)).connect(this.rumbleG).connect(this.out);
  }

  // an open propeller (the fan boat): a broad whoosh chopped at the blade rate, plus its buzz
  _buildProp() {
    const chop = this._gain(0.5), depth = this._gain(0.5);
    this.blade = this._osc('sine', 20);
    this.blade.connect(depth).connect(chop.gain);
    this.buzz = this._osc('sawtooth');
    this.propG = this._gain(0);
    this._loop(this.a.white).connect(this._filter('bandpass', 700, 0.6)).connect(chop).connect(this.propG);
    this.buzz.connect(this._filter('lowpass', 900, 1)).connect(this._gain(0.12)).connect(this.propG);
    this.propG.connect(this.out);
  }

  // a rocket engine (the planes: engineSound.rocket): no turbine whine, only fire. A harsh broad roar shaking with a
  // fast ragged flutter, a deep rumble under it and a constant crackle on top, all opening up with the throttle and
  // harder still with Shift
  _buildRocket() {
    const a = this.a, R = (this.rocket = {});
    const ragged = (hz, depth, into) => this._loop(a.white).connect(this._filter('lowpass', hz, 1)).connect(this._gain(depth)).connect(into.gain); // a random wobble (low-passed noise) on a gain
    const shaper = a.ctx.createWaveShaper(); shaper.curve = drive(3); // (driven hard: the roar's rasp)
    R.lp = this._filter('lowpass', 700, 0.3);
    const flutter = this._gain(1);
    ragged(14, 0.5, flutter);
    R.roarG = this._gain(0);
    this._loop(a.white).connect(this._filter('highpass', 50, 1)).connect(shaper).connect(R.lp).connect(flutter).connect(R.roarG).connect(this.out);
    R.rumG = this._gain(0);
    this._loop(a.brown).connect(this._filter('lowpass', 160, 1)).connect(R.rumG).connect(this.out);
    // the crackle: band-passed noise chopped by a fast random wobble
    const chop = this._gain(0);
    ragged(45, 3.5, chop);
    R.crG = this._gain(0);
    this._loop(a.white).connect(this._filter('bandpass', 2200, 0.8)).connect(chop).connect(R.crG).connect(this.out);
  }

  /** spec: the boat's; rpm 0..1; speed: m/s through the water (0: none, or up in the air) */
  set(spec, rpm, boost = false, speed = 0) {
    const t = this.a.ctx.currentTime, es = (spec && spec.engineSound) || {}, off = !!(spec && spec.noEngine) || !!es.rocket;
    const f = (16 + rpm * 82) * (es.pitch ?? 1);
    this.osc.frequency.setTargetAtTime(f * 2, t, 0.05);
    this.sub.frequency.setTargetAtTime(f, t, 0.05);
    this.lp.frequency.setTargetAtTime((260 + rpm * 2600 + (boost ? 900 : 0)) * (es.tone ?? 1), t, 0.08);
    this.gain.gain.setTargetAtTime(off ? 0 : (0.1 + rpm * 0.32) * (es.gain ?? 1), t, 0.15);
    if (es.rumble && !this.rumble) this._buildRumble();
    if (this.rumble) {
      this.rumble.frequency.setTargetAtTime(26 + rpm * 20, t, 0.1);
      this.rumbleG.gain.setTargetAtTime(off || !es.rumble ? 0 : (0.3 + rpm * 0.4) * es.rumble, t, 0.2);
    }
    if (es.prop && !this.propG) this._buildProp();
    if (this.propG) {
      const blade = 12 + rpm * 70; // two blades: the chop rises with the engine
      this.blade.frequency.setTargetAtTime(blade, t, 0.1);
      this.buzz.frequency.setTargetAtTime(blade * 2, t, 0.1);
      this.propG.gain.setTargetAtTime(es.prop ? (0.08 + rpm * 0.5) * es.prop : 0, t, 0.15);
    }
    if (es.rocket && !this.rocket) this._buildRocket();
    if (this.rocket) {
      const R = this.rocket, on = !!es.rocket, r = Math.max(0, Math.min(1.2, rpm)), b = boost ? 1 : 0;
      R.lp.frequency.setTargetAtTime(700 + r * 2400 + b * 1500, t, 0.25);
      R.roarG.gain.setTargetAtTime(on ? 0.14 + r * 0.3 + b * 0.18 : 0, t, 0.3);
      R.rumG.gain.setTargetAtTime(on ? 0.35 + r * 0.4 + b * 0.5 : 0, t, 0.35);
      R.crG.gain.setTargetAtTime(on ? 0.04 + r * 0.05 + b * 0.1 : 0, t, 0.3);
    }
    if (this.wash) this.wash.gain.setTargetAtTime(Math.min(0.35, speed * speed * 0.006), t, 0.15);
  }

  stop() { for (const n of this.running) n.stop(); this.running = []; }
}

const PLAYERS = 5, TRAFFIC = 3; // engines at once, of each
const NEAR = 110; // m: how far off a traffic boat's engine is heard

/** the engines of the others round you: the nearest few players at any distance they'd carry, and the nearest traffic */
export class Engines {
  constructor(a) {
    this.a = a;
    this.on = new Map(); // boat: { voice, src }
    this.pickT = 0;
  }

  /** how far a boat's engine carries, and how close it's at its loudest: a jet from right across the lagoon */
  static reach(spec) {
    if (spec.engineSound && spec.engineSound.rocket) return { ref: 90, max: 4500 };
    const L = spec.length || 6;
    return { ref: 7 + L * 0.25, max: 260 + L * 4 };
  }

  /** others: the RemoteBoats; traffic: its boats; machines: anything else with an engine running, { x, y, z, spec, rpm }
   *  (the fortress's aircraft, another player's ship's helicopter) */
  update(dt, others, traffic, machines) {
    const a = this.a, S = a.space;
    if ((this.pickT -= dt) <= 0) {
      this.pickT = 0.3;
      const near = (list, n, max) => list.map((b) => [Math.hypot(b.x - S.ears.x, b.z - S.ears.z), b]).filter(([d, b]) => d < max(b)).sort((p, q) => p[0] - q[0]).slice(0, n).map((e) => e[1]);
      const players = [...others].filter((r) => r.snaps.length && !r.hidden && r.lift > -1.5);
      const specOf = (b) => (b.boat ? b.boat.spec : b.spec);
      const boats = traffic.filter((b) => !(BOATS[b.type] || {}).noEngine);
      const want = new Set([
        ...near([...players, ...machines], PLAYERS, (b) => Engines.reach(specOf(b)).max),
        ...near(boats, TRAFFIC, (b) => NEAR * (this.on.has(b) ? 1.1 : 1)),
      ]);
      for (const [b, e] of this.on) if (!want.has(b)) this._stop(b, e);
      for (const b of want) if (!this.on.has(b)) this._start(b, !boats.includes(b));
    }
    for (const [b, e] of this.on) {
      if (b.boat) { // a player
        const spec = b.boat.spec;
        if (spec !== e.spec) { this._stop(b, e); this.pickT = 0; continue; } // (they've changed boat)
        const plane = !!(spec.engineSound && spec.engineSound.rocket);
        e.voice.set(spec, Math.min(1, Math.max(Math.abs(b.boat.throttle) * 0.9, plane ? 0.5 : 0)), plane && b.speed > (b.look.type === 'rocket' ? 300 : 225), b.lift > 3 ? 0 : b.speed);
      } else if (b.rpm !== undefined && b.spec === e.spec) e.voice.set(e.spec, b.rpm);
      else e.voice.set(e.spec, Math.min(0.55, 0.15 + (b.speed || 0) * 0.05), false, b.speed || 0);
    }
  }

  _start(b, far) {
    const spec = b.boat ? b.boat.spec : far ? b.spec : BOATS[b.type] || {};
    const src = this.a.space.source({ follow: b, bus: 'engine', ...(far ? Engines.reach(spec) : { ref: 5, max: NEAR * 1.1, level: 0.6 }) });
    this.on.set(b, { spec, src, voice: new EngineVoice(this.a, src.in, !far || !!b.boat) });
  }

  _stop(b, e) {
    this.on.delete(b);
    e.src.level = 0; e.src.end();
    setTimeout(() => e.voice.stop(), 400);
  }
}
