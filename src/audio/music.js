// Background music: an endless, gentle Venetian waltz generated on the fly
// (original, so no licensing): a soft bass on the downbeat, accordion-ish
// chords on beats two and three, and a tremolo-mandolin melody improvised
// from the chord tones, with plenty of rests. 16-bar cycle in D major with a
// turn to B minor; each pass varies the melody and how busy it is.
// Runs on its own bus (settings volume "music") into the shared master/reverb.

const A4 = 440;
const hz = (semisFromA4) => A4 * Math.pow(2, semisFromA4 / 12);
const D4 = -7; // semitones from A4

// [root semitones above D, minor?, seventh?]
const CYCLE = [
  [0, 0], [9, 1], [2, 1], [7, 0, 1], [0, 0], [5, 0], [7, 0, 1], [0, 0],
  [9, 1], [4, 1], [5, 0], [0, 0], [2, 1], [7, 0, 1], [0, 0], [0, 0],
];
const BPM = 84;
const BEAT = 60 / BPM;

// a few lilting 3/4 rhythms (in beats); null = a bar of rest for the melody
const RHYTHMS = [[1.5, 0.5, 1], [2, 1], [1, 1, 1], [3], [1, 0.5, 0.5, 1], [0.5, 0.5, 2]];

export class Music {
  constructor(audio) {
    this.audio = audio;
    this.on = false;
    this.level = 1; // ducked under the party yacht's music
  }

  start() {
    const a = this.audio;
    if (!a.ctx || this.bus) { this.on = !!a.ctx; return; }
    const ctx = a.ctx;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(a.master);
    const send = ctx.createGain();
    send.gain.value = 0.6;
    this.bus.connect(send).connect(a.reverb);
    this.next = ctx.currentTime + 0.5;
    this.bar = 0;
    this.pass = 0;
    this.note = 12; // last melody note, semitones above D4
    this.on = true;
    this.apply();
  }

  /** volume from settings (0..1) times the duck level */
  apply() {
    if (!this.bus) return;
    const v = (this.audio.vol.music ?? 0.45) * this.level * 0.55;
    this.bus.gain.setTargetAtTime(this.on ? v : 0, this.audio.ctx.currentTime, 0.8);
  }

  duck(level) {
    if (level === this.level) return;
    this.level = level;
    this.apply();
  }

  // schedule bars a little ahead of the audio clock (call every frame)
  tick() {
    const ctx = this.audio.ctx;
    if (!this.on || !this.bus || !ctx || ctx.state !== 'running') return;
    if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.1; // the tab was asleep
    while (this.next < ctx.currentTime + 0.8) {
      this._bar(this.next);
      this.next += BEAT * 3;
      this.bar = (this.bar + 1) % CYCLE.length;
      if (this.bar === 0) this.pass++;
    }
  }

  _bar(t0) {
    const [root, minor, seventh] = CYCLE[this.bar];
    const third = minor ? 3 : 4;
    const chord = [root, root + third, root + 7];
    if (seventh) chord.push(root + 10);
    // bass: root on one, the fifth on three now and then
    this._bass(hz(D4 - 24 + root), t0, BEAT * 1.6);
    if (Math.random() < 0.35) this._bass(hz(D4 - 24 + root + 7), t0 + BEAT * 2, BEAT * 0.9, 0.6);
    // "oom-pah-pah": the chord on two and three
    for (const b of [1, 2]) for (const n of chord) this._squeeze(hz(D4 - 12 + n), t0 + BEAT * b, BEAT * 0.8);
    // melody: busier on some passes, resting more on others, always quiet at the turnaround
    const busy = [0.75, 0.45, 0.85, 0.3][this.pass % 4];
    if (this.bar === CYCLE.length - 1 || Math.random() > busy) return;
    const rhythm = RHYTHMS[Math.floor(Math.random() * RHYTHMS.length)];
    let t = t0;
    for (const len of rhythm) {
      this.note = this._nextNote(chord, len >= 1);
      this._mandolin(hz(D4 + this.note), t, len * BEAT * 0.95);
      t += len * BEAT;
    }
  }

  // step to a nearby note: chord tones on long notes, scale steps allowed on short ones
  _nextNote(chord, strong) {
    const SCALE = [0, 2, 4, 5, 7, 9, 11];
    const pool = [];
    for (let o = 0; o <= 24; o++) {
      const pc = o % 12;
      const ok = strong ? chord.some((c) => c % 12 === pc) : SCALE.includes(pc);
      if (ok && o >= 2 && o <= 21) pool.push(o);
    }
    // prefer small steps, drifting back toward the middle of the range
    const w = pool.map((n) => Math.exp(-Math.abs(n - this.note) / 2.2) * Math.exp(-Math.abs(n - 12) / 14) * (n === this.note ? 0.3 : 1));
    let r = Math.random() * w.reduce((s, x) => s + x, 0);
    for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) return pool[i]; }
    return pool[0];
  }

  _env(t0, dur, peak, attack = 0.02) {
    const e = this.audio.ctx.createGain();
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime(peak, t0 + attack);
    e.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    e.connect(this.bus);
    return e;
  }

  _bass(f, t0, dur, vol = 1) {
    const ctx = this.audio.ctx;
    const e = this._env(t0, dur, 0.22 * vol, 0.015);
    for (const [type, mul, g] of [['sine', 1, 1], ['triangle', 2, 0.25]]) {
      const o = ctx.createOscillator();
      o.type = type; o.frequency.value = f * mul;
      const og = ctx.createGain(); og.gain.value = g;
      o.connect(og).connect(e);
      o.start(t0); o.stop(t0 + dur + 0.05);
    }
  }

  // accordion-ish: two slightly detuned reeds through a soft low-pass
  _squeeze(f, t0, dur) {
    const ctx = this.audio.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1300; lp.Q.value = 0.4;
    const e = this._env(t0, dur, 0.028, 0.04);
    lp.connect(e);
    for (const d of [-4, 4]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d;
      o.connect(lp);
      o.start(t0); o.stop(t0 + dur + 0.05);
    }
  }

  // mandolin: plucked, with tremolo on the longer notes
  _mandolin(f, t0, dur) {
    const ctx = this.audio.ctx;
    const o = ctx.createOscillator();
    o.type = 'triangle'; o.frequency.value = f;
    const o2 = ctx.createOscillator();
    o2.type = 'square'; o2.frequency.value = f * 2;
    const g2 = ctx.createGain(); g2.gain.value = 0.08;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 2600;
    const e = ctx.createGain();
    e.connect(this.bus);
    lp.connect(e);
    o.connect(lp); o2.connect(g2).connect(lp);
    e.gain.setValueAtTime(0, t0);
    const pick = 1 / 11; // tremolo picking rate
    const n = dur > BEAT * 0.9 ? Math.max(1, Math.floor(dur / pick)) : 1;
    for (let i = 0; i < n; i++) {
      const t = t0 + i * pick;
      const fade = 1 - (i / n) * 0.35;
      e.gain.linearRampToValueAtTime(0.11 * fade, t + 0.008);
      e.gain.exponentialRampToValueAtTime(0.03 * fade, t + (n > 1 ? pick * 0.95 : dur));
    }
    e.gain.exponentialRampToValueAtTime(0.0008, t0 + dur + 0.25);
    o.start(t0); o2.start(t0);
    o.stop(t0 + dur + 0.3); o2.stop(t0 + dur + 0.3);
  }
}
