// The city's own sounds, layered on the engine's water and boat: church bells
// striking the hour (and the odd peal between), gondoliers singing as you pass
// them, chatter from café terraces, gulls by day (more over open water), and
// crickets after dark, when the city quietens. Synthesized like everything
// else (see audio.js), placed left/right of the boat by where they are.

// a few phrases a gondolier might sing: [semitones above the root, eighth notes]
const PHRASES = [
  [[0, 2], [4, 1], [7, 3], [9, 1], [7, 2], [5, 2], [4, 4]],
  [[7, 3], [9, 1], [7, 2], [5, 3], [4, 3], [2, 4]],
  [[4, 2], [5, 1], [7, 2], [12, 3], [11, 1], [9, 2], [7, 5]],
  [[12, 3], [11, 1], [9, 2], [7, 3], [5, 2], [4, 1], [2, 3], [0, 5]],
];

export class Soundscape {
  constructor(engine) {
    this.a = engine;
    this.lastHour = null;
    this.nextPeal = 40;
    this.nextGull = 10;
    this.nextSong = 4;
    this.nextChirp = 0;
    this.built = false;
  }

  _build() {
    const a = this.a, ctx = a.ctx;
    a.scape = this; // the engine leaves bells and gulls to us
    // café chatter: a few band-passed noise "voices" with a slow, uneven
    // syllable rhythm, summed and panned to the nearest terrace
    this.chatPan = ctx.createStereoPanner();
    this.chatGain = ctx.createGain();
    this.chatGain.gain.value = 0;
    this.chatPan.connect(this.chatGain);
    this.chatGain.connect(a.ambBus);
    for (const [f, rate] of [[520, 3.1], [880, 4.3], [1250, 3.7], [700, 5.2]]) {
      const src = a._loop(a.white);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 4;
      const am = ctx.createGain(); am.gain.value = 0.5;
      const lfo = ctx.createOscillator(); lfo.frequency.value = rate;
      const lfo2 = ctx.createOscillator(); lfo2.frequency.value = rate * 0.37;
      const d1 = ctx.createGain(); d1.gain.value = 0.35;
      const d2 = ctx.createGain(); d2.gain.value = 0.25;
      lfo.connect(d1).connect(am.gain);
      lfo2.connect(d2).connect(am.gain);
      lfo.start(); lfo2.start();
      src.connect(bp).connect(am).connect(this.chatPan);
    }
    this.built = true;
  }

  /** where a world point sits left (-1) .. right (+1) of the boat */
  _pan(p, x, z) {
    const dx = x - p.x, dz = z - p.z, l = Math.hypot(dx, dz) || 1;
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    return Math.max(-1, Math.min(1, (dx * -fz + dz * fx) / l));
  }

  /**
   * hour: the clock; night 0..1; p: the player boat; gondolas: [{x, z}] nearby;
   * cafes: [{x, z}] nearby; enclosure 0..1; nearOpen: by the lagoon
   */
  update(dt, { hour, night, p, gondolas, cafes, enclosure, nearOpen }) {
    const a = this.a;
    if (!a.ctx || a.ctx.state !== 'running') return;
    if (!this.built) this._build();
    const ctx = a.ctx, t = ctx.currentTime;
    const day = 1 - night;

    // the hour: one stroke per hour (1-12), only when the clock ticks over by itself
    const h = Math.floor(hour);
    if (this.lastHour !== null && h !== this.lastHour && ((h - this.lastHour + 24) % 24) === 1) a.bells(h % 12 || 12, 0.9);
    this.lastHour = h;
    // and a peal now and then (rarely at night)
    this.nextPeal -= dt * (night > 0.6 ? 0.25 : 1);
    if (this.nextPeal <= 0) { a.bells(undefined, 0.8); this.nextPeal = 70 + Math.random() * 90; }

    // gulls: by day, more over open water
    this.nextGull -= dt * day;
    if (this.nextGull <= 0) { a.gull(); this.nextGull = (nearOpen ? 8 : 22) + Math.random() * 20; }

    // café chatter, from the nearest terrace within earshot, mostly by day and evening
    let best = null, bd = 40;
    for (const c of cafes) { const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < bd) { bd = d; best = c; } }
    const chat = best ? (1 - bd / 40) ** 1.5 * (0.35 + 0.65 * (1 - night * 0.8)) * 0.12 : 0;
    this.chatGain.gain.setTargetAtTime(chat, t, 0.6);
    if (best) this.chatPan.pan.setTargetAtTime(this._pan(p, best.x, best.z) * 0.8, t, 0.3);

    // a gondolier sings when you come near (one at a time, now and then)
    this.nextSong -= dt;
    if (this.nextSong <= 0 && !a.song) {
      let g = null, gd = 45;
      for (const o of gondolas) { const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < gd) { gd = d; g = o; } }
      if (g) {
        const pan = ctx.createStereoPanner();
        pan.pan.value = this._pan(p, g.x, g.z) * 0.85;
        pan.connect(a.ambBus);
        const vol = 0.11 * Math.max(0.25, 1 - gd / 45);
        const ph = PHRASES[Math.floor(Math.random() * PHRASES.length)];
        const root = 146.8 * (Math.random() < 0.5 ? 1 : 1.122); // D3 or E3: a baritone
        let t0 = t + 0.1;
        for (const [n, len] of ph) {
          const dur = len * 0.26;
          a._voice(root * Math.pow(2, n / 12), t0, dur * 0.95, pan, vol);
          t0 += dur;
        }
        this.nextSong = 14 + Math.random() * 18;
      } else this.nextSong = 2;
    }

    // crickets after dark: short trains of high chirps, quieter between tall walls
    if (night > 0.5) {
      this.nextChirp -= dt;
      if (this.nextChirp <= 0) {
        this._chirp((night - 0.5) * 2 * (1 - enclosure * 0.6));
        this.nextChirp = 0.35 + Math.random() * 0.9;
      }
    }
  }

  _chirp(level) {
    const a = this.a, ctx = a.ctx;
    const t0 = ctx.currentTime + Math.random() * 0.1;
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    const g = ctx.createGain();
    g.gain.value = 0.018 * level;
    pan.connect(g).connect(a.ambBus);
    const f = 4200 + Math.random() * 600;
    const n = 3 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) {
      const s = t0 + k * 0.055;
      const o = ctx.createOscillator();
      o.frequency.value = f;
      const e = ctx.createGain();
      e.gain.setValueAtTime(0, s);
      e.gain.linearRampToValueAtTime(1, s + 0.008);
      e.gain.exponentialRampToValueAtTime(0.001, s + 0.04);
      o.connect(e).connect(pan);
      o.start(s);
      o.stop(s + 0.05);
    }
  }
}
