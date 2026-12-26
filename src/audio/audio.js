// All sound is synthesized with the Web Audio API (no audio files):
// your engine (engineVoice.js), water lapping and hull splash, canal reverb
// that grows between close walls, distant church bells, gulls, pigeon flutter,
// and soft bumps. A sound made somewhere else (at: { x, z }, or a boat to follow) is heard from there: space.js.

import { EngineVoice, Engines } from './engineVoice.js';
import { Space } from './space.js';

function noiseBuffer(ctx, seconds, brown = false) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else d[i] = w;
  }
  return buf;
}

function impulse(ctx, seconds, decay) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

export const ENGINE_TRIM = 0.55, AMB_TRIM = 0.85, PLAYLIST_TRIM = 1.25;

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.vol = { master: 0.8, engine: 0.7, ambience: 0.8 };
    this.nextBell = 25;
    this.nextGull = 12;
    this.t = 0;
    this.onCaption = null; // (text, pan) for the sound captions (Settings → Accessibility)
    this._capAt = {};
  }

  /** a caption for a sound, no more than once every gap s for the same kind */
  _cap(key, text, pan = null, gap = 2.5) {
    if (!this.onCaption) return;
    const now = performance.now() / 1000;
    if (now - (this._capAt[key] || -99) < gap) return;
    this._capAt[key] = now;
    this.onCaption(text, pan);
  }

  // Must be called from a user gesture.
  start() {
    if (this.ctx) {
      this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.white = noiseBuffer(ctx, 2);
    this.brown = noiseBuffer(ctx, 4, true);

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.connect(comp);

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = impulse(ctx, 2.6, 3);
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.2;
    this.reverb.connect(this.wet).connect(this.master);

    this.engineBus = ctx.createGain();
    this.engineBus.connect(this.master);
    this.engineSend = ctx.createGain();
    this.engineSend.gain.value = 0.5;
    this.engineBus.connect(this.engineSend).connect(this.reverb);

    this.ambBus = ctx.createGain();
    this.ambBus.connect(this.master);
    this.ambSend = ctx.createGain();
    this.ambSend.gain.value = 0.6;
    this.ambBus.connect(this.ambSend).connect(this.reverb);

    this.own = new EngineVoice(this, this.engineBus); // (your own engine: right there with you, so not placed)
    this.space = new Space(this); // (everything else, heard from where it is)
    this.engines = new Engines(this);
    this._buildWater();
    this.applyVolumes();
  }

  _loop(buf) {
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.start();
    return s;
  }

  _buildWater() {
    const ctx = this.ctx;
    const lap = this._loop(this.brown);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
    this.lapGain = ctx.createGain(); this.lapGain.gain.value = 0.35;
    lap.connect(lp).connect(this.lapGain).connect(this.ambBus);

    const sp = this._loop(this.white);
    const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 1500; hp.Q.value = 0.5;
    this.splashGain = ctx.createGain(); this.splashGain.gain.value = 0;
    sp.connect(hp).connect(this.splashGain).connect(this.ambBus);
  }

  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.vol.master, t, 0.1);
    // the mix, balanced by measurement: the engine sat ~20 dB over the score, so it's trimmed ~5 dB here and
    // the score brought up (score.js, music.js), the sliders still scaling each from there
    // (on the title, only the music and the water: no engine until you cast off)
    this.engineBus.gain.setTargetAtTime(this.titleQuiet ? 0 : this.vol.engine * ENGINE_TRIM, t, 0.1);
    this.ambBus.gain.setTargetAtTime(this.vol.ambience * AMB_TRIM, t, 0.1);
    this.space.volumes({ amb: this.vol.ambience * AMB_TRIM, engine: this.titleQuiet ? 0 : this.vol.engine * ENGINE_TRIM, fx: 1 });
  }

  setMuted(m) {
    this.muted = m;
    this.applyVolumes();
  }

  // enclosure: 0 = open water, 1 = tight canal between walls
  update(dt, boat, enclosure, nearOpenWater) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    this.t += dt;
    this.own.set(boat.spec, boat.rpm, boat.boosting);
    const s = boat.speed;
    // (the hull's splash only on the water: up in the air there's none)
    this.splashGain.gain.setTargetAtTime((boat.lift || 0) > 3 ? 0 : Math.min(0.35, s * s * 0.006), t, 0.15);
    const lap = 0.22 + 0.12 * Math.sin(this.t * 0.37) * Math.sin(this.t * 0.23 + 1);
    this.lapGain.gain.setTargetAtTime(lap, t, 0.3);

    this.wet.gain.setTargetAtTime(0.06 + enclosure * 0.55, t, 0.4);

    if (this.scape) return; // the soundscape runs bells and gulls (see soundscape.js)
    this.nextBell -= dt;
    if (this.nextBell <= 0) {
      this.bells();
      this.nextBell = 50 + Math.random() * 70;
    }
    this.nextGull -= dt;
    if (this.nextGull <= 0) {
      this.gull();
      this.nextGull = (nearOpenWater ? 8 : 20) + Math.random() * 20;
    }
  }

  /** play node e, dur s long: at a place in the world (at: { x, y, z } or a boat, followed), or, with none, right here
   *  with you, out to `own` */
  _play(e, at, dur, o, own = [this.master, this.reverb]) {
    if (at) e.connect(this.space.once(dur, { ...o, follow: at }));
    else for (const n of own) e.connect(n);
  }

  /** somewhere d0..d1 m off, y m up, any way round: a bell tower, a gull */
  _somewhere(d0, d1, y) {
    const a = Math.random() * Math.PI * 2, d = d0 + Math.random() * (d1 - d0), E = this.space.ears;
    return { x: E.x + Math.sin(a) * d, y, z: E.z + Math.cos(a) * d };
  }

  /** a church bell: strikes times (default a random peal), loud 0..1 */
  bells(strikes = 3 + Math.floor(Math.random() * 6), loud = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    this._cap('bells', loud > 0.6 ? `church bells: ${strikes} strokes` : 'church bells, far off', null, 8);
    const base = 180 + Math.random() * 200;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
    const g = ctx.createGain(); g.gain.value = 0.18 * loud;
    lp.connect(g);
    this._play(g, this._somewhere(120, 380, 30), strikes * 2.4 + 6, { ref: 230, max: 1500 }); // (up in its tower)
    const partials = [[0.5, 0.5, 5], [1, 1, 4], [1.19, 0.5, 3], [1.5, 0.35, 2.5], [2, 0.4, 2], [2.52, 0.2, 1.5], [3.01, 0.15, 1.2]];
    for (let k = 0; k < strikes; k++) {
      const t0 = ctx.currentTime + 0.3 + k * (2.1 + Math.random() * 0.3);
      for (const [r, a, d] of partials) {
        const o = ctx.createOscillator();
        o.frequency.value = base * r * (1 + (Math.random() - 0.5) * 0.004);
        const e = ctx.createGain();
        e.gain.setValueAtTime(0, t0);
        e.gain.linearRampToValueAtTime(a * 0.25, t0 + 0.01);
        e.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
        o.connect(e).connect(lp);
        o.start(t0);
        o.stop(t0 + d + 0.1);
      }
    }
  }

  gull() {
    const ctx = this.ctx;
    const g = ctx.createGain(); g.gain.value = 0.05;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 3;
    bp.connect(g);
    this._play(g, this._somewhere(15, 70, 14), 1.8, { ref: 35, max: 250 }); // (overhead)
    const calls = 2 + Math.floor(Math.random() * 3);
    for (let k = 0; k < calls; k++) {
      const t0 = ctx.currentTime + k * 0.38;
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      const f0 = 1300 + Math.random() * 300;
      o.frequency.setValueAtTime(f0, t0);
      o.frequency.linearRampToValueAtTime(f0 * 1.45, t0 + 0.08);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.7, t0 + 0.32);
      const e = ctx.createGain();
      e.gain.setValueAtTime(0, t0);
      e.gain.linearRampToValueAtTime(1, t0 + 0.04);
      e.gain.exponentialRampToValueAtTime(0.001, t0 + 0.34);
      o.connect(e).connect(bp);
      o.start(t0);
      o.stop(t0 + 0.4);
    }
  }

  /** a camera's shutter: two small ticks */
  click(at) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime, src = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), env = ctx.createGain();
    src.buffer = this.white;
    hp.type = 'highpass'; hp.frequency.value = 2400;
    env.gain.value = 0;
    for (const t of [0, 0.075]) { env.gain.setValueAtTime(0.35, t0 + t); env.gain.exponentialRampToValueAtTime(0.001, t0 + t + 0.03); }
    src.connect(hp).connect(env);
    this._play(env, at, 0.3, { ref: 5, max: 60 });
    src.start(t0); src.stop(t0 + 0.2);
  }

  flutter(at) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.white;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.7;
    const am = ctx.createGain(); am.gain.value = 0;
    const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 17;
    const depth = ctx.createGain(); depth.gain.value = 0.5;
    lfo.connect(depth).connect(am.gain);
    const env = ctx.createGain();
    const v = 0.5;
    env.gain.setValueAtTime(v, t0);
    env.gain.exponentialRampToValueAtTime(0.001, t0 + 1.4);
    src.connect(bp).connect(am).connect(env);
    this._play(env, at, 1.5, { ref: 8, max: 80 });
    src.start(t0); lfo.start(t0);
    src.stop(t0 + 1.5); lfo.stop(t0 + 1.5);
  }

  _tone(freq, t0, dur, type = 'sine', vol = 0.2, to = null) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const e = ctx.createGain();
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime(vol, t0 + 0.01);
    e.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(e);
    if (to) e.connect(to); else for (const n of [this.master, this.reverb]) e.connect(n);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  beep(freq, dur) {
    if (!this.ctx) return;
    this._tone(freq, this.ctx.currentTime, dur, 'triangle', 0.18);
  }

  // checkpoint chime, rising a little with each gate
  chime(i) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    const base = 660 * Math.pow(2, ((i % 8) * 2) / 12);
    this._tone(base, t0, 0.5, 'sine', 0.16);
    this._tone(base * 1.5, t0 + 0.07, 0.6, 'sine', 0.1);
  }

  fanfare(good) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    const notes = good ? [523, 659, 784, 1047] : [440, 523, 587];
    notes.forEach((f, k) => this._tone(f, t0 + k * 0.13, 0.9, 'triangle', 0.15));
  }

  fail() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    this._tone(330, t0, 0.35, 'triangle', 0.14);
    this._tone(247, t0 + 0.18, 0.6, 'triangle', 0.14);
  }

  // a submarine's sonar: one long ping, and its faint echo coming back
  sonar() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    this._tone(1320, t0, 1.4, 'sine', 0.16);
    this._tone(1320, t0 + 0.75, 0.9, 'sine', 0.05);
  }

  // rising whoosh when boost kicks in
  whoosh(at = null) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.white;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(400, t0);
    bp.frequency.exponentialRampToValueAtTime(2400, t0 + 0.5);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime(0.22, t0 + 0.08);
    e.gain.exponentialRampToValueAtTime(0.001, t0 + 0.7);
    n.connect(bp).connect(e);
    this._play(e, at, 0.75, { ref: 40, max: 1200, bus: 'engine' }, [this.engineBus]);
    n.start(t0);
    n.stop(t0 + 0.75);
  }

  // ---- boat quirks ----
  // horn: deep = the barge's foghorn, else the vaporetto's toot; at: another boat's, there
  horn(deep, at = null) {
    if (!this.ctx) return;
    if (at) this._cap('horn', deep ? 'a long blast on a horn' : 'a horn', this.space?.pan(at.x, at.z), 3); else this._cap('myhorn', deep ? 'your horn: a long blast' : 'your horn', null, 1);
    const ctx = this.ctx, t0 = ctx.currentTime, dur = deep ? 2.6 : 0.9;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = deep ? 420 : 1100;
    const e = ctx.createGain();
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime(deep ? 0.5 : 0.3, t0 + 0.12);
    e.gain.setValueAtTime(deep ? 0.5 : 0.3, t0 + dur - 0.3);
    e.gain.linearRampToValueAtTime(0, t0 + dur);
    lp.connect(e); this._play(e, at, dur, { ref: 60, max: deep ? 1500 : 800, bus: 'fx' });
    for (const f of deep ? [73, 110, 146.5] : [233, 294]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = f * (1 + (Math.random() - 0.5) * 0.004);
      o.connect(lp); o.start(t0); o.stop(t0 + dur + 0.05);
    }
  }

  /** a vaporetto's fog horn, at: a long low two-note blast in the murk */
  fogHorn(at) {
    if (!this.ctx) return;
    this._cap('foghorn', `fog horn${this.space.dist({ y: 1.5, ...at }) > 200 ? ', far off' : ''}: a vaporetto`, this.space.pan(at.x, at.z), 6);
    const ctx = this.ctx, t0 = ctx.currentTime;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 780;
    const e = ctx.createGain();
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime(0.42, t0 + 0.35);
    e.gain.setValueAtTime(0.42, t0 + 2.4);
    e.gain.linearRampToValueAtTime(0, t0 + 3.1);
    lp.connect(e);
    this._play(e, at, 3.2, { ref: 60, max: 900 });
    // the diaphone's "beee-oh": a held note that drops at the end
    for (const f of [98, 147, 196.5]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t0);
      o.frequency.setValueAtTime(f, t0 + 2.2);
      o.frequency.linearRampToValueAtTime(f * 0.84, t0 + 2.6);
      o.connect(lp); o.start(t0); o.stop(t0 + 3.2);
    }
  }

  /** an impatient water taxi, at */
  hornAt(at) {
    if (!this.ctx) return;
    this._cap('toot', this.space.dist({ y: 1.5, x: at.x, z: at.z }) < 25 ? 'a water taxi toots at you' : 'a horn toots', this.space.pan(at.x, at.z), 3);
    const ctx = this.ctx, t0 = ctx.currentTime;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1400;
    const e = ctx.createGain();
    // two short toots, the impatient kind
    for (const [a, b] of [[0, 0.22], [0.32, 0.75]]) {
      e.gain.setValueAtTime(0, t0 + a);
      e.gain.linearRampToValueAtTime(0.22, t0 + a + 0.03);
      e.gain.setValueAtTime(0.22, t0 + b - 0.05);
      e.gain.linearRampToValueAtTime(0, t0 + b);
    }
    lp.connect(e);
    this._play(e, at, 0.8, { ref: 14, max: 200 });
    for (const f of [349, 440]) {
      const o = ctx.createOscillator();
      o.type = 'square'; o.frequency.value = f;
      o.connect(lp); o.start(t0); o.stop(t0 + 0.8);
    }
  }

  /** a gondolier's call round a blind corner: "Oé!" (two vowels, o sliding to e), or the longer "Oé, premé!" */
  hail(at, long = false) {
    if (!this.ctx) return;
    this._cap('hail', `gondolier${this.space.dist({ y: 1.5, x: at.x, z: at.z }) > 40 ? ', round the corner' : ''}: “${long ? 'Oé, premé!' : 'Oé!'}”`, this.space.pan(at.x, at.z), 2);
    const ctx = this.ctx, t0 = ctx.currentTime + 0.02;
    const out = this.space.once(1.6, { follow: at, ref: 16, max: 120, level: 0.5 });
    const f0 = 150 + Math.random() * 40; // a man's voice, each one a little different
    // syllables: [start, length, pitch from, pitch to, formant1 from/to, formant2 from/to]
    const syl = [[0, 0.22, 1, 1.25, 500, 430, 900, 2000], [0.2, 0.55, 1.35, 1.1, 430, 420, 2000, 2100]];
    if (long) syl.push([0.85, 0.16, 1.15, 1.15, 380, 400, 1900, 2000], [1.0, 0.5, 1.3, 1.0, 420, 410, 2050, 2000]);
    for (const [a, len, pa, pb, f1a, f1b, f2a, f2b] of syl) {
      const t = t0 + a;
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0 * pa, t);
      o.frequency.linearRampToValueAtTime(f0 * pb, t + len);
      const e = ctx.createGain();
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(0.5, t + 0.04);
      e.gain.setValueAtTime(0.5, t + len * 0.7);
      e.gain.linearRampToValueAtTime(0, t + len);
      o.connect(e);
      // two formant bands make the vowel
      for (const [fa, fb, q, g] of [[f1a, f1b, 6, 1], [f2a, f2b, 9, 0.45]]) {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass'; bp.Q.value = q;
        bp.frequency.setValueAtTime(fa, t);
        bp.frequency.linearRampToValueAtTime(fb, t + len);
        const gg = ctx.createGain(); gg.gain.value = g * 3;
        e.connect(bp).connect(gg).connect(out);
      }
      o.start(t); o.stop(t + len + 0.05);
    }
  }

  /** the radio's little jingle before an announcement */
  radioBlip(urgent = false) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    const notes = urgent ? [880, 660, 880] : [784, 988, 1175];
    notes.forEach((f, k) => this._tone(f, t0 + k * 0.11, 0.25, 'sine', 0.06));
  }

  /** Venice's acqua alta warning: rising tones, one per 10 cm expected (here 2-4) */
  altaSiren(steps = 3) {
    if (!this.ctx) return;
    this._cap('alta', `acqua alta siren: ${steps} rising tones`, null, 5);
    const t0 = this.ctx.currentTime;
    for (let k = 0; k < steps; k++) this._tone(440 * Math.pow(2, k * 2 / 12), t0 + k * 0.9, 0.85, 'triangle', 0.08);
  }

  // looping siren; wail = police sweep, hilo = two-tone ambulance. at: the boat it's on
  // (none: yours). Returns { at(boat): it's on this one now, stop() }
  siren(kind, at = null) {
    if (!this.ctx) return { at() {}, stop() {} };
    this._cap('siren' + kind, kind === 'wail' ? 'police siren' : 'ambulance siren', null, 6);
    const ctx = this.ctx, t0 = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'square';
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1800;
    const e = ctx.createGain();
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime(0.05, t0 + 0.2);
    o.connect(lp).connect(e);
    const src = at && this.space.source({ follow: at, ref: 35, max: 700, bus: 'fx' });
    e.connect(src ? src.in : this.master);
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    if (kind === 'wail') { lfo.type = 'triangle'; lfo.frequency.value = 0.33; o.frequency.value = 900; depth.gain.value = 320; }
    else { lfo.type = 'square'; lfo.frequency.value = 0.8; o.frequency.value = 800; depth.gain.value = 130; }
    lfo.connect(depth).connect(o.frequency);
    o.start(t0); lfo.start(t0);
    return {
      at: (b) => { if (src) src.follow = b; },
      stop: () => {
        const t = ctx.currentTime;
        e.gain.cancelScheduledValues(t);
        e.gain.setValueAtTime(e.gain.value, t);
        e.gain.linearRampToValueAtTime(0, t + 0.25);
        o.stop(t + 0.3); lfo.stop(t + 0.3);
        src?.end(0.3);
      },
    };
  }

  // the gondolier's song: a slow, lilting original barcarolle in 6/8, looped
  serenade(on) {
    this.song = on && this.ctx ? { next: this.ctx.currentTime + 0.3, i: 0 } : null;
  }

  /** a singer: play into `to`, and serenadeTick(it) each frame */
  singer(to) { return { next: this.ctx.currentTime + 0.3, i: 0, to }; }

  serenadeTick(s = this.song) {
    if (!s || !this.ctx) return;
    // [semitones above A3, eighth notes]
    const TUNE = [
      [7, 3], [9, 1], [7, 2], [5, 3], [4, 3], [5, 2], [7, 1], [9, 3], [7, 3],
      [12, 3], [11, 1], [9, 2], [7, 3], [5, 2], [4, 1], [2, 3], [0, 3],
      [4, 3], [5, 1], [7, 2], [9, 3], [12, 3], [11, 2], [9, 1], [7, 6],
      [5, 3], [7, 1], [5, 2], [4, 3], [2, 3], [4, 2], [2, 1], [0, 6],
    ];
    const EIGHTH = 0.24;
    while (s.next < this.ctx.currentTime + 0.4) {
      const [n, len] = TUNE[s.i % TUNE.length];
      const f = 220 * Math.pow(2, n / 12), dur = len * EIGHTH;
      this._voice(f, s.next, dur * 0.95, s.to);
      s.next += dur;
      s.i++;
      if (s.i % TUNE.length === 0) s.next += 1.2; // a breath between verses
    }
  }

  _voice(freq, t0, dur, dest = null, vol = 0.09) {
    const ctx = this.ctx;
    const e = ctx.createGain();
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime(vol, t0 + 0.08);
    e.gain.setValueAtTime(vol, t0 + Math.max(0.1, dur - 0.12));
    e.gain.linearRampToValueAtTime(0, t0 + dur);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1500;
    const vib = ctx.createOscillator(), vd = ctx.createGain();
    vib.frequency.value = 5.2; vd.gain.value = freq * 0.012;
    vib.connect(vd);
    for (const [type, mul, g] of [['sawtooth', 1, 0.5], ['triangle', 2, 0.35]]) {
      const o = ctx.createOscillator();
      o.type = type; o.frequency.value = freq * mul;
      vd.connect(o.frequency);
      const og = ctx.createGain(); og.gain.value = g;
      o.connect(og).connect(lp);
      o.start(t0); o.stop(t0 + dur + 0.05);
    }
    lp.connect(e);
    for (const n of dest ? [dest] : [this.master, this.reverb]) e.connect(n);
    vib.start(t0); vib.stop(t0 + dur + 0.05);
  }

  /** steady rain hiss, 0..1 */
  setRain(level) {
    if (!this.ctx) return;
    if (!this.rainG) {
      const src = this._loop(this.white);
      const hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
      const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7000;
      this.rainG = this.ctx.createGain(); this.rainG.gain.value = 0;
      src.connect(hp).connect(lp).connect(this.rainG).connect(this.ambBus);
    }
    this.rainG.gain.setTargetAtTime(level * 0.16, this.ctx.currentTime, 0.8);
  }

  /** a roll of thunder, `delay` s after the flash */
  thunder(delay = 1, close = delay < 1.8) {
    if (!this.ctx) return;
    if (close) {
      // close by: a sharp crack, then the roll
      const ctx = this.ctx, t1 = ctx.currentTime + delay, s = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), cg = ctx.createGain();
      s.buffer = this.brown; hp.type = 'highpass'; hp.frequency.value = 900;
      cg.gain.setValueAtTime(0, t1); cg.gain.linearRampToValueAtTime(0.7, t1 + 0.01); cg.gain.exponentialRampToValueAtTime(0.001, t1 + 0.45);
      s.connect(hp).connect(cg); cg.connect(this.ambBus); cg.connect(this.reverb);
      s.start(t1, Math.random()); s.stop(t1 + 0.5);
    }
    setTimeout(() => this._cap('thunder', delay < 1.5 ? 'thunder, close' : 'thunder rumbling', null, 4), delay * 1000);
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.brown;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160 + Math.random() * 120;
    const g = ctx.createGain();
    const loud = 0.9 * Math.max(0.35, 1 - delay / 5);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(loud, t0 + 0.15 + Math.random() * 0.3);
    g.gain.exponentialRampToValueAtTime(loud * 0.35, t0 + 1.4);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 5 + Math.random() * 2);
    src.connect(lp).connect(g);
    g.connect(this.ambBus); g.connect(this.reverb);
    src.start(t0, Math.random() * 2);
    src.stop(t0 + 7.5);
  }

  /** a firework bursting at { x, y, z }: a thump and a crackle, as late after the flash as it's far (space.js) */
  firework(at) {
    this._cap('firework', 'fireworks bursting', null, 10);
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    const loud = 0.5, out = ctx.createGain();
    this._play(out, at, 1.6, { ref: 130, max: 2500 });
    const src = ctx.createBufferSource();
    src.buffer = this.brown;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(loud, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 1.2);
    src.connect(lp).connect(g).connect(out);
    src.start(t0, Math.random() * 2);
    src.stop(t0 + 1.3);
    // the crackle: short bursts of high noise
    if (this.white) {
      const n = ctx.createBufferSource();
      n.buffer = this.white;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3000;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0, t0);
      for (let k = 0; k < 10; k++) {
        const t = t0 + 0.25 + k * 0.09 + Math.random() * 0.05;
        cg.gain.setValueAtTime(loud * 0.12 * Math.random(), t);
        cg.gain.setValueAtTime(0, t + 0.02);
      }
      n.connect(hp).connect(cg).connect(out);
      n.start(t0, Math.random());
      n.stop(t0 + 1.4);
    }
  }

  /** a splash: yours, d metres off (the others hear it too: onSplash), or, at, someone else's */
  splash(d = 20, at = null) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    const v = at ? 0.35 : Math.min(0.35, 4 / Math.max(6, d)), out = ctx.createGain();
    this._play(out, at, 0.8, { ref: 10, max: 250 }, [this.ambBus]);
    if (!at) this.onSplash?.();
    const n = ctx.createBufferSource();
    n.buffer = this.white;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(1800, t0); bp.frequency.exponentialRampToValueAtTime(500, t0 + 0.5);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.0001, t0); e.gain.exponentialRampToValueAtTime(v, t0 + 0.02); e.gain.exponentialRampToValueAtTime(0.001, t0 + 0.7);
    n.connect(bp).connect(e).connect(out);
    n.start(t0, Math.random()); n.stop(t0 + 0.75);
    // the plunge: a quick falling bloop
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(320, t0 + 0.03); o.frequency.exponentialRampToValueAtTime(90, t0 + 0.2);
    const oe = ctx.createGain();
    oe.gain.setValueAtTime(v * 0.5, t0 + 0.03); oe.gain.exponentialRampToValueAtTime(0.001, t0 + 0.25);
    o.connect(oe).connect(out);
    o.start(t0 + 0.03); o.stop(t0 + 0.3);
    if (at) this._cap('splash', 'a splash', this.space.pan(at.x, at.z), 6);
  }

  /** the lifeboat's tiger, at: 'growl', 'roar', 'snarl', 'snap' (its jaws) or 'purr' */
  tiger(kind, at = null) {
    if (!this.ctx) return;
    // [s long, throat's pitch from, highest, to (Hz), how fast it rattles (Hz) and how much, mouth shut / open / shut
    // (its formant, Hz), breath, loudness, what a caption calls it]
    const T = { growl: [2.3, 52, 60, 46, 23, 0.9, 260, 340, 240, 0.35, 0.5, 'a tiger growls'], roar: [2.6, 88, 172, 66, 31, 0.6, 320, 880, 280, 0.8, 1, 'a tiger roars'],
      snarl: [0.75, 118, 196, 92, 37, 0.7, 520, 1000, 420, 0.8, 0.75, 'a tiger snarls'], snap: [0.16, 90, 80, 60, 40, 0.2, 900, 600, 300, 1.2, 0.5, null], purr: [2.7, 27, 31, 26, 13, 0.95, 190, 260, 180, 0.8, 0.42, 'a tiger purrs'] }[kind];
    if (!T) return;
    const [dur, f0, f1, f2, rattle, rough, m0, m1, m2, breath, loud, name] = T, ctx = this.ctx, t0 = ctx.currentTime + 0.01;
    if (name) this._cap(`tiger${kind}`, name, at && this.space.pan(at.x, at.z), 2);
    const out = ctx.createGain(), sum = ctx.createGain(), am = ctx.createGain(), curve = (p, a, b, c) => { p.setValueAtTime(a, t0); p.linearRampToValueAtTime(b, t0 + dur * 0.3); p.linearRampToValueAtTime(c, t0 + dur); };
    out.gain.setValueAtTime(0.0001, t0); out.gain.linearRampToValueAtTime(loud, t0 + dur * 0.16); out.gain.setValueAtTime(loud, t0 + dur * 0.5); out.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    this._play(out, at, dur, { ref: kind === 'roar' ? 45 : 14, max: kind === 'roar' ? 900 : 180, bus: 'fx' });
    const run = (n) => { n.start(t0); n.stop(t0 + dur + 0.05); return n; };
    // the throat: two rough saws an octave apart, and breath, all shaken by the rattle
    for (const [k, v] of [[1, 0.5], [0.5, 0.45], [1.51, 0.16]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth'; g.gain.value = v; curve(o.frequency, f0 * k, f1 * k, f2 * k);
      run(o).connect(g).connect(sum);
    }
    const n = ctx.createBufferSource(), ng = ctx.createGain(); n.buffer = this.brown; n.loop = true; ng.gain.value = breath;
    run(n).connect(ng).connect(sum);
    am.gain.value = 1 - rough / 2;
    const lfo = ctx.createOscillator(), depth = ctx.createGain(); depth.gain.value = rough / 2;
    curve(lfo.frequency, rattle, rattle * 1.15, rattle * 0.8);
    run(lfo).connect(depth).connect(am.gain);
    sum.connect(am);
    // the mouth, opening and closing on it: two formants over a deep chest
    for (const [k, q, v] of [[1, 2.2, 1.5], [2.6, 3, 0.6]]) {
      const f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = 'bandpass'; f.Q.value = q; g.gain.value = v; curve(f.frequency, m0 * k, m1 * k, m2 * k);
      am.connect(f).connect(g).connect(out);
    }
    const chest = ctx.createBiquadFilter(), cg = ctx.createGain(); chest.type = 'lowpass'; chest.frequency.value = 210; cg.gain.value = 0.7;
    am.connect(chest).connect(cg).connect(out);
  }

  /** the steamboat's whistles, at: the i-th of three, each higher and longer than the last */
  steamWhistle(i, at = null) {
    if (!this.ctx) return;
    if (i === 0) this._cap('steam', 'three steam whistles', at && this.space.pan(at.x, at.z), 2);
    const ctx = this.ctx, t0 = ctx.currentTime, dur = i === 2 ? 0.6 : 0.34, f = [523, 659, 784][i], out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t0); out.gain.linearRampToValueAtTime(0.16, t0 + 0.03); out.gain.setValueAtTime(0.16, t0 + dur - 0.1); out.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    this._play(out, at, dur, { ref: 45, max: 800, bus: 'fx' });
    for (const [k, v] of [[1, 0.8], [2, 0.25], [3, 0.12]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      g.gain.value = v; o.frequency.setValueAtTime(f * k * 0.9, t0); o.frequency.linearRampToValueAtTime(f * k, t0 + 0.07); o.frequency.setValueAtTime(f * k, t0 + dur - 0.1); o.frequency.linearRampToValueAtTime(f * k * 0.92, t0 + dur); // (scooped up to, and falling off)
      o.connect(g).connect(out); o.start(t0); o.stop(t0 + dur + 0.05);
    }
    const n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(); n.buffer = this.white; bp.type = 'bandpass'; bp.frequency.value = f * 2.5; bp.Q.value = 0.8;
    const ng = ctx.createGain(); ng.gain.value = 0.5;
    n.connect(bp).connect(ng).connect(out); n.start(t0, Math.random()); n.stop(t0 + dur + 0.05);
  }

  /** a fireboat's cannons, a steady roaring hiss, into `to`: its level, to turn up and down */
  jet(to) {
    const ctx = this.ctx, bp = ctx.createBiquadFilter(), g = ctx.createGain();
    bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.6; g.gain.value = 0;
    this._loop(this.white).connect(bp).connect(g).connect(to);
    return g;
  }

  /** your own cannons (0 = off) */
  waterJet(level) {
    if (!this.ctx) return;
    this._jet ||= this.jet(this.engineBus);
    this._jet.gain.setTargetAtTime(level * 0.16, this.ctx.currentTime, 0.15);
  }

  bump(strength, at = null) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const v = Math.min(0.8, strength * 0.25), out = ctx.createGain();
    this._play(out, at, 0.5, { ref: 25, max: 500 }, [this.ambBus]);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(95, t0);
    o.frequency.exponentialRampToValueAtTime(45, t0 + 0.25);
    const e = ctx.createGain();
    e.gain.setValueAtTime(v, t0);
    e.gain.exponentialRampToValueAtTime(0.001, t0 + 0.35);
    o.connect(e).connect(out);
    o.start(t0); o.stop(t0 + 0.4);
    const n = ctx.createBufferSource();
    n.buffer = this.white;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
    const ne = ctx.createGain();
    ne.gain.setValueAtTime(v * 0.6, t0);
    ne.gain.exponentialRampToValueAtTime(0.001, t0 + 0.15);
    n.connect(lp).connect(ne).connect(out);
    n.start(t0); n.stop(t0 + 0.2);
  }
}
