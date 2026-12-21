// The festa band: a tarantella played from the fireworks barge's loudspeakers for as long as the festa
// lasts. All of it is synthesized here (an oom-pah bass, accordion chords, a running lead, tambourine
// and claps), so there's nothing to license. It sounds from the barge: loud alongside, fading and
// muffling with distance (silent past ~450 m), and panned to where the barge is from you.
// Routed through the master bus, so the volume and mute apply.

const MIDI = (n) => 440 * Math.pow(2, (n - 69) / 12);
const BPM = 132, STEP = 60 / BPM / 4; // 16th notes
const NEAR = 45, FAR = 450; // m: full volume inside NEAR, silent past FAR

// A harmonic minor, as semitones above A4 per scale degree (degrees past 6 go up an octave)
const SCALE = [0, 2, 3, 5, 7, 8, 11];
const deg = (d) => 69 + SCALE[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);

// eight bars, round and round: Am Dm E Am | Am Dm E Am
const CHORDS = [[57, 60, 64], [57, 62, 65], [56, 59, 64], [57, 60, 64], [57, 60, 64], [57, 62, 65], [56, 59, 64], [57, 60, 64]];
const BASS = [[45, 52], [50, 45], [52, 47], [45, 52], [45, 52], [50, 45], [52, 47], [45, 45]];
const N = null;
const LEAD = [
  [4, 2, 0, 2, 4, 2, 0, 2, 4, 5, 4, 2, 0, 2, 4, 7],
  [5, 3, 1, 3, 5, 3, 1, 3, 5, 7, 5, 3, 2, 3, 5, 7],
  [4, 6, 8, 6, 4, 6, 8, 6, 8, 9, 8, 6, 4, 3, 2, 1],
  [0, 2, 4, 7, 4, 2, 0, 2, 4, 2, 0, -1, 0, N, N, N],
  [7, 6, 7, 9, 7, 6, 4, 6, 7, 6, 4, 2, 4, 2, 0, 2],
  [8, 7, 5, 7, 8, 7, 5, 3, 5, 3, 1, 3, 5, 7, 8, 10],
  [9, 8, 6, 8, 9, 8, 6, 4, 6, 4, 2, 4, 6, 8, 9, 11],
  [7, 4, 2, 0, 2, 4, 7, 9, 7, N, 0, N, 7, N, N, N],
];

export class FestaBand {
  constructor(audio) {
    this.audio = audio;
    this.on = false;
    this.vol = 0; // 0..1, follows distance
    this.step = 0;
    this.next = 0;
  }

  _init() {
    const ctx = this.audio.ctx;
    if (!ctx || this.out) return !!this.out;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.tone = ctx.createBiquadFilter(); // far off: only the low end carries over the water
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 12000;
    this.pan = ctx.createStereoPanner();
    this.mix = ctx.createGain();
    this.mix.gain.value = 0.9;
    this.mix.connect(this.tone).connect(this.pan).connect(this.out).connect(this.audio.master);
    if (this.audio.reverb) { const send = ctx.createGain(); send.gain.value = 0.25; this.out.connect(send).connect(this.audio.reverb); }
    // a second of noise for the tambourine and the claps
    const n = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, n, n);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }

  // ---- the instruments: one short note each, scheduled at time t ----
  _env(t, a, peak, dec) {
    const g = this.audio.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
    g.connect(this.mix);
    return g;
  }
  _osc(type, f, t, dur, dest, detune = 0) {
    const o = this.audio.ctx.createOscillator();
    o.type = type; o.frequency.value = f; o.detune.value = detune;
    o.connect(dest); o.start(t); o.stop(t + dur + 0.05);
    return o;
  }
  _bass(n, t) {
    const g = this._env(t, 0.008, 0.32, 0.28);
    this._osc('triangle', MIDI(n - 12), t, 0.32, g);
    this._osc('sine', MIDI(n - 24), t, 0.32, g);
  }
  _chord(ns, t) {
    const ctx = this.audio.ctx, f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 2400; f.Q.value = 0.7;
    const g = this._env(t, 0.012, 0.075, 0.2);
    f.connect(g);
    for (const n of ns) { this._osc('sawtooth', MIDI(n), t, 0.24, f, -7); this._osc('sawtooth', MIDI(n), t, 0.24, f, 7); }
  }
  _lead(n, t) {
    const ctx = this.audio.ctx, f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 3600;
    const g = this._env(t, 0.006, 0.085, STEP * 1.6);
    f.connect(g);
    const o = this._osc('square', MIDI(n), t, STEP * 1.8, f);
    const lfo = ctx.createOscillator(), dep = ctx.createGain(); // a little vibrato, a reed's wobble
    lfo.frequency.value = 6; dep.gain.value = 6;
    lfo.connect(dep).connect(o.detune); lfo.start(t); lfo.stop(t + STEP * 2);
  }
  _hit(t, freq, q, peak, dec, type = 'highpass') {
    const ctx = this.audio.ctx, s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    s.buffer = this.noise;
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this._env(t, 0.002, peak, dec);
    s.connect(f).connect(g);
    s.start(t, Math.random() * 0.5, dec + 0.05);
  }

  _play(i, t) {
    const bar = Math.floor(i / 16) % 8, s = i % 16;
    // oom (root, then fifth) on the beat, pah (the chord) off it
    if (s === 0 || s === 8) this._bass(BASS[bar][s ? 1 : 0], t);
    if (s === 4 || s === 12 || s === 6 || s === 14) this._chord(CHORDS[bar], t);
    const n = LEAD[bar][s];
    if (n !== null) this._lead(deg(n), t);
    // tambourine on every eighth, shaken harder on the beats; claps on two and four
    if (s % 2 === 0) this._hit(t, 7000, 0.8, s % 4 === 0 ? 0.11 : 0.06, 0.09);
    if (s === 4 || s === 12) this._hit(t, 1400, 1.2, 0.16, 0.12, 'bandpass');
  }

  /** each frame. on: the festa's playing; at: the barge {x, z}; me: the listener {x, z, heading} */
  update(dt, on, at, me) {
    if (!on && !this.on && this.vol <= 0.001) return 0;
    if (!this._init()) return 0;
    const ctx = this.audio.ctx;
    if (on && !this.on) { this.on = true; this.step = 0; this.next = ctx.currentTime + 0.1; }
    if (!on) this.on = false;
    // how loud and from where
    let want = 0;
    if (on && at && me) {
      const dx = at.x - me.x, dz = at.z - me.z, d = Math.hypot(dx, dz);
      want = Math.pow(Math.max(0, Math.min(1, 1 - (d - NEAR) / (FAR - NEAR))), 1.6);
      const rel = Math.atan2(dx, dz) - me.heading;
      this.pan.pan.setTargetAtTime(-Math.sin(rel) * 0.75 * Math.min(1, d / 25), ctx.currentTime, 0.15);
      this.tone.frequency.setTargetAtTime(1200 + 10800 * want, ctx.currentTime, 0.3);
    }
    this.vol += (want - this.vol) * Math.min(1, dt * 1.5);
    this.out.gain.setTargetAtTime(this.vol * 0.6, ctx.currentTime, 0.1);
    // the band plays on whether you hear it or not (so it's mid-tune when you arrive), but only notes worth hearing are scheduled
    if (this.on) {
      if (this.next < ctx.currentTime - 0.5) this.next = ctx.currentTime + 0.05; // (back from a hidden tab)
      while (this.next < ctx.currentTime + 0.15) {
        if (this.vol > 0.01) this._play(this.step, this.next);
        this.step++;
        this.next += STEP;
      }
    }
    return this.vol;
  }
}
