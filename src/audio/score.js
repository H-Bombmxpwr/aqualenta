// The adaptive score: synthesized music in layers that fade in and out with
import { SCORE_TRIM } from './audio.js';
// what's happening, all locked to one clock so they always fit together.
//   strings   a soft pad, always there (thinner in a chase)
//   accordion a lazy waltzing tune when you're idling or drifting
//   pulse     a bass and hi-hat pulse that grows with your speed
//   chase     toms, a snare and a nervous low ostinato while the police are after you
//   festa     a bright tarantella with a tambourine on festa nights
// Calm music is in D minor; a chase pulls it toward E flat (tense); a festa
// lifts it to F major. Routed through the music bus, so the Music slider,
// the on/off toggle and mute all apply. Settings: Music style.

const MIDI = (n) => 440 * Math.pow(2, (n - 69) / 12);

// chords as MIDI notes (pad voicing), one per bar
const CALM = [[50, 57, 62, 65], [46, 53, 58, 62], [41, 53, 57, 60], [48, 55, 60, 64]]; // Dm Bb F C
const TENSE = [[50, 57, 62, 65], [51, 58, 63, 67], [50, 57, 62, 65], [49, 56, 61, 64]]; // Dm Eb Dm C#dim-ish
const BRIGHT = [[41, 53, 57, 60], [46, 53, 58, 62], [48, 55, 60, 64], [41, 53, 57, 60]]; // F Bb C F

// the accordion's tune: scale steps over each chord, 16ths; null = rest (a lazy 3-against-4 feel)
const TUNE = [
  [2, null, null, 1, null, null, 0, null, null, null, 2, null, 4, null, null, null],
  [3, null, null, 2, null, null, 1, null, null, null, 0, null, 1, null, 2, null],
  [2, null, null, 4, null, null, 5, null, 4, null, 2, null, null, null, null, null],
  [1, null, null, 2, null, null, 3, null, 2, null, 1, null, 0, null, null, null],
];
// the festa tune: running 16ths
const JIG = [
  [0, 2, 4, 2, 5, 4, 2, 4, 0, 2, 4, 2, 5, 4, 2, 0],
  [1, 3, 5, 3, 6, 5, 3, 5, 1, 3, 5, 3, 4, 3, 1, 3],
  [2, 4, 6, 4, 7, 6, 4, 6, 4, 2, 4, 6, 7, 6, 4, 2],
  [0, 2, 4, 2, 4, 2, 0, null, 0, 4, 7, 4, 2, null, 0, null],
];
const MINOR = [0, 2, 3, 5, 7, 8, 10, 12, 14, 15];
const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16];

export class Score {
  constructor(audio) {
    this.audio = audio;
    this.on = false;
    this.level = 1; // ducked to 0 under the party yacht's song
    this.mood = { speed: 0, chase: 0, festa: 0, night: 0 };
    this.mix = { pad: 0.8, acc: 0.8, pulse: 0, chase: 0, festa: 0 };
    this.step = 0;
    this.bar = 0;
  }

  _build() {
    const a = this.audio, ctx = a.ctx;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(a.master);
    const send = ctx.createGain();
    send.gain.value = 0.35;
    this.bus.connect(send).connect(a.reverb);
    this.layers = {};
    for (const k of ['pad', 'acc', 'pulse', 'chase', 'festa']) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(this.bus);
      this.layers[k] = g;
    }
    // strings: one shared low-pass, so the pad stays soft
    this.padLP = ctx.createBiquadFilter();
    this.padLP.type = 'lowpass'; this.padLP.frequency.value = 900;
    this.padLP.connect(this.layers.pad);
    this.next = ctx.currentTime + 0.2;
  }

  start() {
    if (!this.audio.ctx) return;
    if (!this.bus) this._build();
    this.on = true;
    this.next = Math.max(this.next, this.audio.ctx.currentTime + 0.1);
    this.apply();
  }

  stop() {
    this.on = false;
    this.apply();
  }

  apply(tc = 0.5) {
    if (!this.bus) return;
    const v = (this.audio.vol.music ?? 0.45) * this.level * 0.9 * SCORE_TRIM;
    const t = this.audio.ctx.currentTime;
    this.bus.gain.cancelScheduledValues(t);
    this.bus.gain.setTargetAtTime(this.on ? v : 0, t, tc);
  }

  duck(level) {
    if (level === this.level) return;
    this.level = level;
    this.apply(level === 0 ? 0.05 : 0.5); // out of the way at once for the yacht's song
  }

  /** what's going on: speed 0..1 (of top speed), chase 0..3 stars, festa 0/1, night 0..1 */
  setMood(m) {
    Object.assign(this.mood, m);
  }

  tick(dt) {
    if (!this.on || !this.bus) return;
    const ctx = this.audio.ctx;
    // silent (ducked under the yacht's song, muted, suspended): don't let
    // missed notes pile up, or they'd all play at once when it comes back
    if (this.audio.vol.music * this.level <= 0.001 || ctx.state !== 'running') { this.next = ctx.currentTime + 0.15; return; }
    if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.05;
    // the mix follows the mood, smoothly
    const m = this.mood, chase = Math.min(1, m.chase), festa = chase ? 0 : m.festa;
    const fast = Math.min(1, Math.max(0, (m.speed - 0.25) / 0.6));
    const want = {
      pad: chase ? 0.35 : festa ? 0.5 : 0.75,
      acc: chase ? 0 : festa ? 0.35 : 0.7 * (1 - fast * 0.6),
      pulse: chase ? 0.55 : festa ? 0.3 : fast * 0.7,
      chase: chase ? 0.6 + 0.15 * Math.min(3, m.chase) : 0,
      festa: festa ? 0.85 : 0,
    };
    const t = ctx.currentTime;
    for (const k in want) {
      this.mix[k] += (want[k] - this.mix[k]) * Math.min(1, dt * 0.8);
      this.layers[k].gain.setTargetAtTime(this.mix[k], t, 0.3);
    }
    // schedule what's due in the next 200 ms
    while (this.next < t + 0.2) {
      this._step(this.next);
      // tempo by mood: a lazy 76 bpm, up to 100 at speed, 132 in a chase, 120 for the festa
      const bpm = chase ? 132 : festa ? 120 : 76 + 24 * fast;
      this.next += 60 / bpm / 4;
      this.step = (this.step + 1) % 16;
      if (this.step === 0) this.bar++;
    }
  }

  _chords() {
    const m = this.mood;
    if (m.chase) return [TENSE, MINOR];
    if (m.festa) return [BRIGHT, MAJOR];
    return [CALM, MINOR];
  }

  _step(t) {
    const [prog, scale] = this._chords();
    const chord = prog[this.bar % 4];
    const s = this.step, mix = this.mix;
    const root = chord[0];
    // strings: a new chord on each bar
    if (s === 0 && mix.pad > 0.02) {
      const len = 60 / (this.mood.chase ? 132 : 80) * 4 * 1.05;
      for (const n of chord) this._pad(MIDI(n + 12), t, len);
    }
    // accordion
    if (mix.acc > 0.02) {
      const st = TUNE[this.bar % 4][s];
      if (st !== null) this._reed(MIDI(root + 24 + scale[st]), t, 0.32, this.layers.acc, 0.12);
    }
    // pulse: bass on the 8ths, a hat on the off-beats
    if (mix.pulse > 0.02) {
      if (s % 2 === 0) this._bass(MIDI(root - 12 + (s % 8 === 4 ? 7 : 0)), t, 0.16);
      if (s % 4 === 2) this._noise(t, 0.04, 7000, 0.12, this.layers.pulse);
    }
    // chase: tom on 1 and the "and" of 2, snare on 2 and 4, an ostinato on every 16th
    if (mix.chase > 0.02) {
      if (s === 0 || s === 6 || s === 10) this._tom(t, s === 10 ? 1.3 : 1);
      if (s === 4 || s === 12) this._noise(t, 0.16, 1800, 0.35, this.layers.chase);
      const o = s % 2 === 0 ? 0 : 1; // root, minor second above, nervously
      this._bass(MIDI(root - 12 + o), t, 0.08, this.layers.chase, 'sawtooth', 0.07);
    }
    // festa: the jig and a tambourine
    if (mix.festa > 0.02) {
      const st = JIG[this.bar % 4][s];
      if (st !== null) this._reed(MIDI(root + 24 + MAJOR[st]), t, 0.11, this.layers.festa, 0.1);
      if (s % 4 === 0 || s % 4 === 3) this._noise(t, 0.09, 9000, s % 4 === 0 ? 0.22 : 0.12, this.layers.festa);
      if (s % 8 === 0) this._bass(MIDI(root - 12), t, 0.2, this.layers.festa, 'triangle', 0.25);
    }
  }

  // ---- instruments ----
  _env(t, a, len, vol, dest) {
    const e = this.audio.ctx.createGain();
    e.gain.setValueAtTime(0, t);
    e.gain.linearRampToValueAtTime(vol, t + a);
    e.gain.setTargetAtTime(0, t + Math.max(a, len - a), Math.max(0.03, len * 0.25));
    e.connect(dest);
    return e;
  }

  _pad(f, t, len) {
    const ctx = this.audio.ctx;
    const e = this._env(t, 0.9, len, 0.045, this.padLP);
    for (const d of [-6, 6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = d;
      o.connect(e);
      o.start(t); o.stop(t + len + 1.5);
    }
  }

  // accordion: two reeds a few cents apart (the musette shimmer) through a reedy band-pass
  _reed(f, t, len, dest, vol) {
    const ctx = this.audio.ctx;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 0.7;
    const e = this._env(t, 0.03, len, vol, dest);
    bp.connect(e);
    for (const [type, d] of [['square', -9], ['sawtooth', 9]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.detune.value = d;
      const g = ctx.createGain(); g.gain.value = type === 'square' ? 0.35 : 0.5;
      o.connect(g).connect(bp);
      o.start(t); o.stop(t + len + 0.3);
    }
  }

  _bass(f, t, len, dest = this.layers.pulse, type = 'triangle', vol = 0.3) {
    const ctx = this.audio.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 500;
    const e = this._env(t, 0.01, len, vol, dest);
    lp.connect(e);
    const o = ctx.createOscillator();
    o.type = type; o.frequency.value = f;
    o.connect(lp);
    o.start(t); o.stop(t + len + 0.3);
  }

  _noise(t, len, freq, vol, dest) {
    const ctx = this.audio.ctx;
    const n = ctx.createBufferSource();
    n.buffer = this.audio.white;
    n.loopStart = Math.random();
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass'; hp.frequency.value = freq; hp.Q.value = 0.8;
    const e = ctx.createGain();
    e.gain.setValueAtTime(vol, t);
    e.gain.exponentialRampToValueAtTime(0.001, t + len);
    n.connect(hp).connect(e).connect(dest);
    n.start(t, Math.random()); n.stop(t + len + 0.02);
  }

  _tom(t, pitch = 1) {
    const ctx = this.audio.ctx;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(150 * pitch, t);
    o.frequency.exponentialRampToValueAtTime(55 * pitch, t + 0.25);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.55, t);
    e.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(e).connect(this.layers.chase);
    o.start(t); o.stop(t + 0.4);
  }
}
