// The adaptive score: synthesized music in layers that fade in and out with
// what's happening, all locked to one clock so they always fit together.
//   strings   a soft pad, always there (thinner in a chase)
//   accordion a lazy waltzing tune when you're idling or drifting
//   pulse     a bass and hi-hat pulse that grows with your speed
//   chase     toms, a snare and a nervous low ostinato while the police are after you
//   festa     a bright tarantella with a tambourine on festa nights
// The calm music is composed as it goes: a "piece" is an eight-bar tune over a chord progression, in the
// style of where you are (the city's lazy accordion waltz, a flute out on the open lagoon, bells in the
// air, a jig in a fishing town, a mandolin in a painted village, glassy bells at the glassworks, a slow
// flute at night). Each plays two or three times round (about a minute or so), then a new one is written;
// going somewhere else changes it at the end of the phrase. A chase pulls it toward E flat (tense); a festa
// lifts it to F major (the old fixed tunes). Routed through the music bus, so the Music slider, the on/off
// toggle and mute all apply. Settings: Music style.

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

// ---- the composer ----
const SCALES = {
  minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], major: [0, 2, 4, 5, 7, 9, 11],
  lydian: [0, 2, 4, 6, 7, 9, 11], mixo: [0, 2, 4, 5, 7, 9, 10], harm: [0, 2, 3, 5, 7, 8, 11],
};
/** semitones above the key of scale degree d (any integer: 7 is the octave) */
const deg = (sc, d) => sc[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
// where a note starts in a bar of sixteen 16ths, by feel
const RHYTHMS = {
  waltz: [[0, 3, 6, 10, 12], [0, 3, 6, 12], [0, 6, 10, 12, 14], [0, 4, 6, 10]],
  long: [[0, 8], [0, 6, 12], [0], [0, 10, 12]],
  arp: [[0, 2, 4, 6, 8, 10, 12, 14], [0, 3, 6, 9, 12], [0, 2, 4, 8, 10, 12]],
  jig: [[0, 2, 3, 4, 6, 8, 10, 11, 12, 14], [0, 2, 4, 6, 8, 11, 12, 14], [0, 3, 4, 6, 8, 10, 12]],
  skip: [[0, 3, 4, 7, 8, 11, 12], [0, 3, 4, 8, 12, 14], [0, 2, 4, 7, 8, 12]],
};
// each place's music: scales, keys (MIDI of the key note, around D3), tempo range, the lead's voice, and
// progressions as scale degrees (one chord a bar)
export const STYLES = {
  city: { scales: ['minor', 'dorian'], keys: [50, 48, 53, 45], bpm: [72, 82], lead: 'reed', rhythm: 'waltz', progs: [[0, 5, 2, 6], [0, 3, 6, 2], [0, 5, 3, 4], [0, 6, 5, 4], [0, 3, 4, 0]] },
  lagoon: { scales: ['major', 'dorian', 'mixo'], keys: [48, 50, 53, 55], bpm: [62, 70], lead: 'flute', rhythm: 'long', progs: [[0, 4, 5, 3], [0, 3, 0, 4], [0, 5, 3, 4], [0, 1, 3, 0]] },
  air: { scales: ['lydian', 'major'], keys: [53, 55, 50], bpm: [80, 90], lead: 'bell', rhythm: 'arp', progs: [[0, 1, 4, 0], [0, 3, 5, 4], [0, 1, 0, 4]] },
  night: { scales: ['minor', 'dorian'], keys: [45, 48, 50], bpm: [58, 66], lead: 'flute', rhythm: 'long', progs: [[0, 5, 3, 4], [0, 3, 5, 6], [0, 5, 6, 4]] },
  fishingTown: { scales: ['dorian', 'minor'], keys: [50, 52], bpm: [96, 108], lead: 'reed', rhythm: 'jig', progs: [[0, 6, 0, 4], [0, 3, 6, 4], [0, 6, 5, 4]] },
  paintedVillage: { scales: ['major', 'mixo'], keys: [53, 55, 48], bpm: [92, 104], lead: 'pluck', rhythm: 'skip', progs: [[0, 3, 4, 0], [0, 5, 3, 4], [0, 4, 5, 3]] },
  glassworks: { scales: ['harm', 'minor'], keys: [50, 52, 45], bpm: [66, 74], lead: 'bell', rhythm: 'arp', progs: [[0, 5, 4, 0], [0, 3, 4, 4], [0, 1, 4, 0]] },
};
const pick = (a, r = Math.random) => a[Math.floor(r() * a.length) % a.length];

/** a new eight-bar piece in a style: { style, key, scale, bpm, lead, chords[8], tune[8][16] (degree or null), len[8][16] } */
export function compose(styleName, r = Math.random) {
  const st = STYLES[styleName] || STYLES.city;
  const sc = SCALES[pick(st.scales, r)];
  const a = pick(st.progs, r), b = pick(st.progs, r).slice();
  b[3] = 0; // (home at the end of the phrase)
  const chords = [...a, ...b];
  const tune = [], len = [];
  const tones = (c) => [c, c + 2, c + 4];
  let cur = 7 + tones(chords[0])[Math.floor(r() * 3)] % 7; // around the upper octave
  const bar = (i, rh) => {
    const row = Array(16).fill(null), ln = Array(16).fill(0);
    const c = chords[i];
    rh.forEach((on, k) => {
      const next = k + 1 < rh.length ? rh[k + 1] : 16;
      const strong = on % 8 === 0;
      if (strong || r() < 0.3) {
        // a chord tone, the one nearest the line
        let best = cur, bd = 99;
        for (const t of tones(c)) for (const o of [0, 7, 14]) { const d = t + o; if (d >= 4 && d <= 14 && Math.abs(d - cur) < bd) { bd = Math.abs(d - cur); best = d; } }
        cur = best;
      } else {
        cur += pick([-1, -1, 1, 1, -2, 2], r);
        cur = Math.max(4, Math.min(13, cur));
      }
      row[on] = cur;
      ln[on] = next - on;
    });
    return [row, ln];
  };
  const shift = (src, i, j) => { // bar i's line, moved to fit bar j's chord
    const d = chords[j] - chords[i], row = src[0].map((v) => (v == null ? null : Math.max(4, Math.min(14, v + d)))), ln = src[1].slice();
    return [row, ln];
  };
  const rhA = pick(RHYTHMS[st.rhythm], r), rhB = pick(RHYTHMS[st.rhythm], r);
  const bars = [];
  bars[0] = bar(0, rhA);
  bars[1] = bar(1, rhB);
  bars[2] = shift(bars[0], 0, 2); // the motif again, over the next chord
  bars[3] = bar(3, pick(RHYTHMS[st.rhythm], r));
  bars[4] = shift(bars[0], 0, 4);
  bars[5] = shift(bars[1], 1, 5);
  bars[6] = bar(6, pick(RHYTHMS[st.rhythm], r));
  // the cadence: a long note on the key note
  const end = Array(16).fill(null), el = Array(16).fill(0);
  end[0] = 7; el[0] = 12;
  bars[7] = [end, el];
  for (const [row, ln] of bars) { tune.push(row); len.push(ln); }
  const bpm = st.bpm[0] + r() * (st.bpm[1] - st.bpm[0]);
  return { style: styleName, key: pick(st.keys, r), scale: sc, bpm, lead: st.lead, chords, tune, len, rounds: 2 + (r() < 0.5 ? 1 : 0) };
}

export class Score {
  constructor(audio) {
    this.audio = audio;
    this.on = false;
    this.level = 1; // ducked to 0 under the party yacht's song
    this.mood = { speed: 0, chase: 0, festa: 0, night: 0, place: 'city' };
    this.piece = null; // the calm music now playing (compose())
    this.pbar = 0; // bars into it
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
    const v = (this.audio.vol.music ?? 0.45) * this.level * 2.9; // (level with the engine and the city: see audio.js's trims)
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
      // tempo by mood: the piece's own (58-108 bpm), a little quicker at speed, 132 in a chase, 120 for the festa
      const base = this.piece ? this.piece.bpm : 76;
      const bpm = chase ? 132 : festa ? 120 : Math.min(base * 1.3, base + 22 * fast);
      this.next += 60 / bpm / 4;
      this.step = (this.step + 1) % 16;
      if (this.step === 0) { this.bar++; this.pbar++; this._turn(); }
    }
  }

  /** the style for where you are (at night the city and the lagoon go quiet and slow) */
  _style() {
    const m = this.mood;
    const p = m.place || 'city';
    if (m.night > 0.6 && (p === 'city' || p === 'lagoon')) return 'night';
    return STYLES[p] ? p : 'city';
  }

  /** at each bar line: a new piece when this one's played its rounds, or (at a phrase's end) for a new place */
  _turn() {
    const want = this._style();
    const P = this.piece;
    const done = !P || this.pbar >= 8 * P.rounds + 1; // (+1: a bar of just the strings between pieces)
    // (after a teleport: the next bar, not the phrase's end)
    const moved = P && P.style !== want && (this.pbar % 4 === 0 || this.jumped);
    if (done || moved) { this.piece = compose(want); this.pbar = 0; }
    this.jumped = false; // (the game has already told it the new place: it looks before each bar)
  }

  _chords() {
    const m = this.mood;
    if (m.chase) return [TENSE, MINOR];
    if (m.festa) return [BRIGHT, MAJOR];
    return [CALM, MINOR];
  }

  _step(t) {
    if (!this.piece) this._turn();
    const P = this.piece, calm = !this.mood.chase && !this.mood.festa;
    let chord, root;
    if (calm) {
      // the piece: its chord (root, fifth, octave, tenth: open, like the strings had)
      const b = this.pbar % 8, c = P.chords[b];
      chord = [c, c + 4, c + 7, c + 9].map((d) => P.key + deg(P.scale, d));
      root = chord[0];
    } else {
      const [prog] = this._chords();
      chord = prog[this.bar % 4];
      root = chord[0];
    }
    const [, scale] = this._chords();
    const s = this.step, mix = this.mix;
    const bpmNow = this.mood.chase ? 132 : this.mood.festa ? 120 : P.bpm;
    const sixteenth = 60 / bpmNow / 4;
    // strings: a new chord on each bar
    if (s === 0 && mix.pad > 0.02) {
      const len = sixteenth * 16 * 1.05;
      for (const n of chord) this._pad(MIDI(n + 12), t, len);
    }
    // the lead: the piece's tune in its own voice (silent for the bar between pieces); in a chase or a festa, the old accordion line
    if (mix.acc > 0.02) {
      if (calm) {
        const b = this.pbar;
        if (b < 8 * P.rounds) {
          const d = P.tune[b % 8][s];
          // (the first round's opening bar a touch quieter: it comes in)
          if (d != null) this._lead(P.lead, MIDI(P.key + 12 + deg(P.scale, d)), t, Math.max(0.12, P.len[b % 8][s] * sixteenth * 0.92), b === 0 ? 0.75 : 1);
        }
      } else {
        const st = TUNE[this.bar % 4][s];
        if (st !== null) this._reed(MIDI(root + 24 + scale[st]), t, 0.32, this.layers.acc, 0.12);
      }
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
  _lead(kind, f, t, len, k = 1) {
    const dest = this.layers.acc;
    if (kind === 'flute') this._flute(f, t, len, dest, 0.11 * k);
    else if (kind === 'bell') this._bell(f, t, Math.max(len, 0.6), dest, 0.09 * k);
    else if (kind === 'pluck') this._pluck(f, t, len, dest, 0.1 * k);
    else this._reed(f, t, Math.min(len, 0.9), dest, 0.12 * k);
  }

  // a flute: a soft sine with a breath of triangle, a slow vibrato, and a little air at the start
  _flute(f, t, len, dest, vol) {
    const ctx = this.audio.ctx;
    const e = this._env(t, 0.08, len, vol, dest);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
    lp.connect(e);
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 5.2; lg.gain.value = f * 0.006;
    lfo.connect(lg);
    for (const [type, g0] of [['sine', 0.8], ['triangle', 0.25]]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
      lg.connect(o.frequency);
      const g = ctx.createGain(); g.gain.value = g0;
      o.connect(g).connect(lp);
      o.start(t); o.stop(t + len + 0.4);
    }
    lfo.start(t); lfo.stop(t + len + 0.4);
    this._noise(t, 0.06, 3000, vol * 0.35, dest);
  }

  // a bell (a celesta): a sine and a quiet inharmonic partial, struck and ringing away
  _bell(f, t, len, dest, vol) {
    const ctx = this.audio.ctx;
    for (const [m, v, dec] of [[1, 1, 1], [2.76, 0.28, 0.35], [4.07, 0.1, 0.2]]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * m;
      const e = ctx.createGain();
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(vol * v, t + 0.005);
      e.gain.exponentialRampToValueAtTime(0.0005, t + len * dec + 0.3);
      o.connect(e).connect(dest);
      o.start(t); o.stop(t + len * dec + 0.4);
    }
  }

  // a mandolin: a bright plucked string; a long note is played as a tremolo, the way a mandolin holds one
  _pluck(f, t, len, dest, vol) {
    const ctx = this.audio.ctx;
    const n = len > 0.45 ? Math.min(10, Math.floor(len / 0.09)) : 1;
    for (let i = 0; i < n; i++) {
      const t0 = t + i * 0.09, v = vol * (i === 0 ? 1 : 0.55);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.setValueAtTime(4200, t0); lp.frequency.exponentialRampToValueAtTime(900, t0 + 0.25);
      const e = ctx.createGain();
      e.gain.setValueAtTime(v, t0);
      e.gain.exponentialRampToValueAtTime(0.0005, t0 + (n > 1 ? 0.12 : 0.45));
      lp.connect(e).connect(dest);
      for (const d of [-5, 5]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d;
        o.connect(lp);
        o.start(t0); o.stop(t0 + 0.5);
      }
    }
  }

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
