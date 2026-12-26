// All sound is synthesized with the Web Audio API (no audio files):
// a two-stroke outboard engine (and the carrier's rocket plane: _rocketVoice), water lapping and hull splash, canal reverb
// that grows between close walls, distant church bells, gulls, pigeon flutter,
// and soft bumps.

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

export const ENGINE_TRIM = 0.55, AMB_TRIM = 0.85, SCORE_TRIM = 3.2, PLAYLIST_TRIM = 1.25;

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

    this._buildEngine();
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

  _buildEngine() {
    const ctx = this.ctx;
    this.eOsc = ctx.createOscillator();
    this.eOsc.type = 'sawtooth';
    this.eSub = ctx.createOscillator();
    this.eSub.type = 'square';
    const oscG = ctx.createGain(); oscG.gain.value = 0.25;
    const subG = ctx.createGain(); subG.gain.value = 0.35;

    // pulsed noise: noise amplitude-modulated at the firing frequency
    const n = this._loop(this.white);
    const nbp = ctx.createBiquadFilter();
    nbp.type = 'bandpass'; nbp.frequency.value = 900; nbp.Q.value = 0.8;
    this.eAM = ctx.createGain(); this.eAM.gain.value = 0.25;
    const amDepth = ctx.createGain(); amDepth.gain.value = 0.25;
    this.eSub.connect(amDepth).connect(this.eAM.gain);
    n.connect(nbp).connect(this.eAM);

    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * 2.2); }
    shaper.curve = curve;

    this.eLP = ctx.createBiquadFilter();
    this.eLP.type = 'lowpass'; this.eLP.Q.value = 1.2;
    this.eGain = ctx.createGain(); this.eGain.gain.value = 0;

    this.eOsc.connect(oscG).connect(shaper);
    this.eSub.connect(subG).connect(shaper);
    this.eAM.connect(shaper);
    shaper.connect(this.eLP).connect(this.eGain).connect(this.engineBus);
    // sub-bass rumble for big diesels (silent unless the boat asks for it)
    this.eRumble = ctx.createOscillator();
    this.eRumble.type = 'triangle';
    const rlp = ctx.createBiquadFilter(); rlp.type = 'lowpass'; rlp.frequency.value = 140;
    this.eRumbleG = ctx.createGain(); this.eRumbleG.gain.value = 0;
    this.eRumble.connect(rlp).connect(this.eRumbleG).connect(this.engineBus);
    this.eOsc.start(); this.eSub.start(); this.eRumble.start();
    // an open propeller (the fan boat): a broad whoosh chopped at the blade rate, plus its buzz
    const pn = this._loop(this.white);
    const pbp = ctx.createBiquadFilter(); pbp.type = 'bandpass'; pbp.frequency.value = 700; pbp.Q.value = 0.6;
    this.ePropAM = ctx.createGain(); this.ePropAM.gain.value = 0.5;
    this.ePropLFO = ctx.createOscillator(); this.ePropLFO.type = 'sine'; this.ePropLFO.frequency.value = 20;
    const lfoDepth = ctx.createGain(); lfoDepth.gain.value = 0.5;
    this.ePropLFO.connect(lfoDepth).connect(this.ePropAM.gain);
    this.ePropBuzz = ctx.createOscillator(); this.ePropBuzz.type = 'sawtooth';
    const bz = ctx.createGain(); bz.gain.value = 0.12;
    const blp = ctx.createBiquadFilter(); blp.type = 'lowpass'; blp.frequency.value = 900;
    this.ePropG = ctx.createGain(); this.ePropG.gain.value = 0;
    pn.connect(pbp).connect(this.ePropAM).connect(this.ePropG);
    this.ePropBuzz.connect(blp).connect(bz).connect(this.ePropG);
    this.ePropG.connect(this.engineBus);
    this.ePropLFO.start(); this.ePropBuzz.start();
  }

  // a rocket engine (the carrier's rocket plane: engineSound.rocket), built the first time one runs: no turbine
  // whine, only fire. A harsh broad roar shaking with a fast ragged flutter, a deep rumble under it and a constant
  // crackle on top, all opening up with the throttle and harder still with Shift
  _buildRocket() {
    const ctx = this.ctx, R = (this.rocket = {});
    const ragged = (hz, depth, into) => { // a random wobble (low-passed noise) on a gain
      const n = this._loop(this.white), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = hz;
      const d = ctx.createGain(); d.gain.value = depth;
      n.connect(lp).connect(d).connect(into.gain);
    };
    const roar = this._loop(this.white);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 50;
    R.lp = ctx.createBiquadFilter(); R.lp.type = 'lowpass'; R.lp.Q.value = 0.3;
    const shaper = ctx.createWaveShaper(), curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * 3); }
    shaper.curve = curve; // (driven hard: the roar's rasp)
    const flutter = ctx.createGain(); flutter.gain.value = 1;
    ragged(14, 0.5, flutter);
    R.roarG = ctx.createGain(); R.roarG.gain.value = 0;
    roar.connect(hp).connect(shaper).connect(R.lp).connect(flutter).connect(R.roarG).connect(this.engineBus);
    const rum = this._loop(this.brown);
    const rlp = ctx.createBiquadFilter(); rlp.type = 'lowpass'; rlp.frequency.value = 160;
    R.rumG = ctx.createGain(); R.rumG.gain.value = 0;
    rum.connect(rlp).connect(R.rumG).connect(this.engineBus);
    // the crackle: band-passed noise chopped by a fast random wobble
    const cr = this._loop(this.white);
    const cbp = ctx.createBiquadFilter(); cbp.type = 'bandpass'; cbp.frequency.value = 2200; cbp.Q.value = 0.8;
    const chop = ctx.createGain(); chop.gain.value = 0;
    ragged(45, 3.5, chop);
    R.crG = ctx.createGain(); R.crG.gain.value = 0;
    cr.connect(cbp).connect(chop).connect(R.crG).connect(this.engineBus);
  }

  _rocketVoice(t, rpm, boost, on) {
    if (!this.rocket) { if (!on) return; this._buildRocket(); }
    const R = this.rocket, r = Math.max(0, Math.min(1.2, rpm));
    R.lp.frequency.setTargetAtTime(700 + r * 2400 + boost * 1500, t, 0.25);
    R.roarG.gain.setTargetAtTime(on ? 0.14 + r * 0.3 + boost * 0.18 : 0, t, 0.3);
    R.rumG.gain.setTargetAtTime(on ? 0.35 + r * 0.4 + boost * 0.5 : 0, t, 0.35);
    R.crG.gain.setTargetAtTime(on ? 0.04 + r * 0.05 + boost * 0.1 : 0, t, 0.3);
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
    const rpm = boat.rpm;
    // per-boat engine voice: pitch, tone (low-pass) and loudness multipliers, plus rumble
    const es = (boat.spec && boat.spec.engineSound) || {};
    const f = (16 + rpm * 82) * (es.pitch ?? 1);
    this.eOsc.frequency.setTargetAtTime(f * 2, t, 0.05);
    this.eSub.frequency.setTargetAtTime(f, t, 0.05);
    this.eLP.frequency.setTargetAtTime((260 + rpm * 2600 + (boat.boosting ? 900 : 0)) * (es.tone ?? 1), t, 0.08);
    // (the rocket plane has a voice of its own instead: _rocketVoice)
    const off = boat.spec && (boat.spec.noEngine || es.rocket);
    this._rocketVoice(t, rpm, boat.boosting ? 1 : 0, !!es.rocket);
    this.eGain.gain.setTargetAtTime(off ? 0 : (0.1 + rpm * 0.32) * (es.gain ?? 1), t, 0.15);
    this.eRumble.frequency.setTargetAtTime(26 + rpm * 20, t, 0.1);
    this.eRumbleG.gain.setTargetAtTime(off || !es.rumble ? 0 : (0.3 + rpm * 0.4) * es.rumble, t, 0.2);
    if (this.ePropG) {
      const blade = 12 + rpm * 70; // two blades: the chop rises with the engine
      this.ePropLFO.frequency.setTargetAtTime(blade, t, 0.1);
      this.ePropBuzz.frequency.setTargetAtTime(blade * 2, t, 0.1);
      this.ePropG.gain.setTargetAtTime(es.prop ? (0.08 + rpm * 0.5) * es.prop : 0, t, 0.15);
    }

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

  _panner(pan) {
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    return p;
  }

  /** a church bell: strikes times (default a random peal), loud 0..1 */
  bells(strikes = 3 + Math.floor(Math.random() * 6), loud = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    this._cap('bells', loud > 0.6 ? `church bells: ${strikes} strokes` : 'church bells, far off', null, 8);
    const base = 180 + Math.random() * 200;
    const pan = this._panner(Math.random() * 1.6 - 0.8);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
    const g = ctx.createGain(); g.gain.value = 0.18 * loud;
    lp.connect(pan).connect(g);
    g.connect(this.ambBus);
    g.connect(this.reverb);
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
    const pan = this._panner(Math.random() * 1.8 - 0.9);
    const g = ctx.createGain(); g.gain.value = 0.05;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 3;
    bp.connect(pan).connect(g);
    g.connect(this.ambBus);
    g.connect(this.reverb);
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

  flutter(distance = 10) {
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
    const v = Math.min(0.5, 4 / Math.max(3, distance));
    env.gain.setValueAtTime(v, t0);
    env.gain.exponentialRampToValueAtTime(0.001, t0 + 1.4);
    src.connect(bp).connect(am).connect(env).connect(this.ambBus);
    src.start(t0); lfo.start(t0);
    src.stop(t0 + 1.5); lfo.stop(t0 + 1.5);
  }

  _tone(freq, t0, dur, type = 'sine', vol = 0.2) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const e = ctx.createGain();
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime(vol, t0 + 0.01);
    e.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(e);
    e.connect(this.master);
    e.connect(this.reverb);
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
  whoosh() {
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
    n.connect(bp).connect(e).connect(this.engineBus);
    n.start(t0);
    n.stop(t0 + 0.75);
  }

  // ---- boat quirks ----
  // horn: deep = the barge's foghorn, else the vaporetto's toot; level: how loud (another player's, far off, is quieter)
  horn(deep, level = 1) {
    if (!this.ctx) return;
    this._cap('myhorn', deep ? 'your horn: a long blast' : 'your horn', null, 1);
    const ctx = this.ctx, t0 = ctx.currentTime, dur = deep ? 2.6 : 0.9;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = deep ? 420 : 1100;
    const e = ctx.createGain();
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime((deep ? 0.5 : 0.3) * level, t0 + 0.12);
    e.gain.setValueAtTime((deep ? 0.5 : 0.3) * level, t0 + dur - 0.3);
    e.gain.linearRampToValueAtTime(0, t0 + dur);
    lp.connect(e); e.connect(this.master); e.connect(this.reverb);
    for (const f of deep ? [73, 110, 146.5] : [233, 294]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = f * (1 + (Math.random() - 0.5) * 0.004);
      o.connect(lp); o.start(t0); o.stop(t0 + dur + 0.05);
    }
  }

  /** a vaporetto's fog horn: a long low two-note blast, far off in the murk */
  fogHorn(dist, pan = 0) {
    if (!this.ctx) return;
    this._cap('foghorn', `fog horn${dist > 200 ? ', far off' : ''}: a vaporetto`, pan, 6);
    const ctx = this.ctx, t0 = ctx.currentTime;
    const k = Math.max(0.12, Math.min(1, 60 / Math.max(30, dist)));
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380 + 400 * k;
    const e = ctx.createGain(), P = this._panner(pan);
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime(0.42 * k, t0 + 0.35);
    e.gain.setValueAtTime(0.42 * k, t0 + 2.4);
    e.gain.linearRampToValueAtTime(0, t0 + 3.1);
    lp.connect(e).connect(P);
    P.connect(this.ambBus); P.connect(this.reverb);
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

  /** a horn heard from another boat: quieter with distance (m), panned -1..1 */
  hornAt(dist, pan = 0) {
    if (!this.ctx) return;
    this._cap('toot', dist < 25 ? 'a water taxi toots at you' : 'a horn toots', pan, 3);
    const ctx = this.ctx, t0 = ctx.currentTime;
    const k = Math.max(0.05, Math.min(1, 14 / Math.max(6, dist)));
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1400;
    const e = ctx.createGain(), P = this._panner(pan);
    // two short toots, the impatient kind
    for (const [a, b] of [[0, 0.22], [0.32, 0.75]]) {
      e.gain.setValueAtTime(0, t0 + a);
      e.gain.linearRampToValueAtTime(0.22 * k, t0 + a + 0.03);
      e.gain.setValueAtTime(0.22 * k, t0 + b - 0.05);
      e.gain.linearRampToValueAtTime(0, t0 + b);
    }
    lp.connect(e).connect(P);
    P.connect(this.ambBus); P.connect(this.reverb);
    for (const f of [349, 440]) {
      const o = ctx.createOscillator();
      o.type = 'square'; o.frequency.value = f;
      o.connect(lp); o.start(t0); o.stop(t0 + 0.8);
    }
  }

  /** a gondolier's call round a blind corner: "Oé!" (two vowels, o sliding to e), or the longer "Oé, premé!" */
  hail(dist, pan = 0, long = false) {
    if (!this.ctx) return;
    this._cap('hail', `gondolier${dist > 40 ? ', round the corner' : ''}: “${long ? 'Oé, premé!' : 'Oé!'}”`, pan, 2);
    const ctx = this.ctx, t0 = ctx.currentTime + 0.02;
    const k = Math.max(0.06, Math.min(1, 16 / Math.max(6, dist)));
    const out = ctx.createGain(), P = this._panner(pan);
    out.gain.value = 0.5 * k;
    out.connect(P); P.connect(this.ambBus); P.connect(this.reverb);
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

  // looping siren; wail = police sweep, hilo = two-tone ambulance. Returns { stop }
  siren(kind) {
    if (!this.ctx) return { stop() {} };
    this._cap('siren' + kind, kind === 'wail' ? 'police siren' : 'ambulance siren', null, 6);
    const ctx = this.ctx, t0 = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'square';
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1800;
    const e = ctx.createGain();
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime(0.05, t0 + 0.2);
    o.connect(lp).connect(e).connect(this.master);
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    if (kind === 'wail') { lfo.type = 'triangle'; lfo.frequency.value = 0.33; o.frequency.value = 900; depth.gain.value = 320; }
    else { lfo.type = 'square'; lfo.frequency.value = 0.8; o.frequency.value = 800; depth.gain.value = 130; }
    lfo.connect(depth).connect(o.frequency);
    o.start(t0); lfo.start(t0);
    return {
      setLevel: (k) => e.gain.setTargetAtTime(0.05 * k, ctx.currentTime, 0.15),
      stop: () => {
        const t = ctx.currentTime;
        e.gain.cancelScheduledValues(t);
        e.gain.setValueAtTime(e.gain.value, t);
        e.gain.linearRampToValueAtTime(0, t + 0.25);
        o.stop(t + 0.3); lfo.stop(t + 0.3);
      },
    };
  }

  // the gondolier's song: a slow, lilting original barcarolle in 6/8, looped
  serenade(on) {
    this.song = on && this.ctx ? { next: this.ctx.currentTime + 0.3, i: 0 } : null;
  }

  serenadeTick() {
    const s = this.song;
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
      this._voice(f, s.next, dur * 0.95);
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
    lp.connect(e); e.connect(dest || this.master); e.connect(this.reverb);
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
    g.connect(this.ambBus);
    g.connect(this.reverb);
    src.start(t0, Math.random() * 2);
    src.stop(t0 + 7.5);
  }

  /** a firework bursting `delay` s away (sound lags the flash): a thump and a crackle */
  firework(delay = 1, size = 1) {
    this._cap('firework', 'fireworks bursting', null, 10);
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const loud = 0.5 * size * Math.max(0.25, 1 - delay / 3);
    const src = ctx.createBufferSource();
    src.buffer = this.brown;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(loud, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 1.2);
    src.connect(lp).connect(g);
    g.connect(this.ambBus);
    g.connect(this.reverb);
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
      n.connect(hp).connect(cg).connect(this.ambBus);
      n.start(t0, Math.random());
      n.stop(t0 + 1.4);
    }
  }

  /** someone jumping in off the quay, d metres away */
  splash(d = 20) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    const v = Math.min(0.35, 4 / Math.max(6, d));
    const n = ctx.createBufferSource();
    n.buffer = this.white;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(1800, t0); bp.frequency.exponentialRampToValueAtTime(500, t0 + 0.5);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.0001, t0); e.gain.exponentialRampToValueAtTime(v, t0 + 0.02); e.gain.exponentialRampToValueAtTime(0.001, t0 + 0.7);
    n.connect(bp).connect(e).connect(this.ambBus);
    n.start(t0, Math.random()); n.stop(t0 + 0.75);
    // the plunge: a quick falling bloop
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(320, t0 + 0.03); o.frequency.exponentialRampToValueAtTime(90, t0 + 0.2);
    const oe = ctx.createGain();
    oe.gain.setValueAtTime(v * 0.5, t0 + 0.03); oe.gain.exponentialRampToValueAtTime(0.001, t0 + 0.25);
    o.connect(oe).connect(this.ambBus);
    o.start(t0 + 0.03); o.stop(t0 + 0.3);
    this._cap('splash', 'Splash! Kids jumping in', 0, 6);
  }

  /** the fireboat's cannons: a steady roaring hiss (level 0 = off) */
  waterJet(level) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    if (!this._jet) {
      const n = ctx.createBufferSource();
      n.buffer = this.white;
      n.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.6;
      const g = ctx.createGain(); g.gain.value = 0;
      n.connect(bp).connect(g).connect(this.engineBus);
      n.start();
      this._jet = g;
    }
    this._jet.gain.cancelScheduledValues(t0);
    this._jet.gain.setTargetAtTime(level * 0.16, t0, 0.15);
  }

  bump(strength) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const v = Math.min(0.8, strength * 0.25);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(95, t0);
    o.frequency.exponentialRampToValueAtTime(45, t0 + 0.25);
    const e = ctx.createGain();
    e.gain.setValueAtTime(v, t0);
    e.gain.exponentialRampToValueAtTime(0.001, t0 + 0.35);
    o.connect(e).connect(this.ambBus);
    o.start(t0); o.stop(t0 + 0.4);
    const n = ctx.createBufferSource();
    n.buffer = this.white;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
    const ne = ctx.createGain();
    ne.gain.setValueAtTime(v * 0.6, t0);
    ne.gain.exponentialRampToValueAtTime(0.001, t0 + 0.15);
    n.connect(lp).connect(ne).connect(this.ambBus);
    n.start(t0); n.stop(t0 + 0.2);
  }
}
