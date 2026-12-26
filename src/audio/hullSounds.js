// The boat itself, heard close to: water slapping the hull (a lap now and then
// at rest, a quick patter at speed, a crack when the bow comes down off a
// wave), mooring ropes creaking when you're stopped by a quay, rain drumming on
// the deck (louder under a cabin roof, gone under a bridge), and the engine
// coming back off the walls: a slapback from each side in a narrow rio and a
// hollow boom in the tunnel under a bridge. All synthesized, like the rest.
import { reach } from '../boats/wake.js';
import { bridgeOver } from '../environment/tide.js';
import { sdfWorld } from '../world/layout.js';

// boats with a roof over your head: rain drums on it
const CABIN = { taxi: 1, topo: 0.6, police: 1, ambulance: 1, vaporetto: 1, fanboat: 0.2, fireboat: 1, hydrofoil: 0.7, seaplane: 1 };

export class HullSounds {
  constructor(audio) {
    this.a = audio;
    this.built = false;
    this.slapT = 0.5;
    this.creakT = 4;
    this.lookT = 0;
    this.wl = Infinity; this.wr = Infinity; this.bridge = null;
    this.lastPitch = 0; this.pitchRising = false;
  }

  _build() {
    const A = this.a, ctx = A.ctx;
    // rain on the deck: a loop of sparse clicks, brightened for a deck, dulled for a roof
    const len = ctx.sampleRate * 3, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      if (Math.random() < 0.0022) {
        const amp = 0.3 + Math.random() * 0.7, n = 40 + Math.floor(Math.random() * 120);
        for (let k = 0; k < n && i + k < len; k++) d[i + k] += (Math.random() * 2 - 1) * amp * Math.exp(-k / (n * 0.25));
      }
    }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.start();
    const deck = ctx.createBiquadFilter(); deck.type = 'bandpass'; deck.frequency.value = 2600; deck.Q.value = 0.7;
    const roof = ctx.createBiquadFilter(); roof.type = 'lowpass'; roof.frequency.value = 700; roof.Q.value = 1.4;
    this.deckG = ctx.createGain(); this.deckG.gain.value = 0;
    this.roofG = ctx.createGain(); this.roofG.gain.value = 0;
    src.connect(deck).connect(this.deckG).connect(A.ambBus);
    src.connect(roof).connect(this.roofG).connect(A.ambBus);

    // echoes off the walls: one delay per side, panned that way
    this.echo = [-0.85, 0.85].map((pan) => {
      const dl = ctx.createDelay(0.5), fb = ctx.createGain(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), P = ctx.createStereoPanner();
      dl.delayTime.value = 0.08; fb.gain.value = 0.2; lp.type = 'lowpass'; lp.frequency.value = 2400; g.gain.value = 0; P.pan.value = pan;
      A.engineBus.connect(dl); dl.connect(lp).connect(fb).connect(dl);
      lp.connect(g).connect(P).connect(A.master);
      return { dl, g };
    });
    // the tunnel under a bridge: a short, ringing comb, dark and boomy
    const tdl = ctx.createDelay(0.1), tfb = ctx.createGain(), tlp = ctx.createBiquadFilter();
    tdl.delayTime.value = 0.019; tfb.gain.value = 0.55; tlp.type = 'lowpass'; tlp.frequency.value = 1100;
    this.tunnelG = ctx.createGain(); this.tunnelG.gain.value = 0;
    A.engineBus.connect(tdl); A.ambBus.connect(tdl);
    tdl.connect(tlp).connect(tfb).connect(tdl);
    tlp.connect(this.tunnelG).connect(A.master);
    this.built = true;
  }

  /** a slap of water on the hull: k loudness, f the pitch of the slap, pan */
  _slap(k, f = 420, pan = 0) {
    const A = this.a, ctx = A.ctx, t0 = ctx.currentTime;
    const n = ctx.createBufferSource(); n.buffer = A.white;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * (0.8 + Math.random() * 0.4); bp.Q.value = 1.3;
    const e = ctx.createGain(), P = ctx.createStereoPanner(); P.pan.value = pan;
    const dur = 0.09 + Math.random() * 0.1;
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime(0.5 * k, t0 + 0.006);
    e.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    n.connect(bp).connect(e).connect(P).connect(A.ambBus);
    n.start(t0, Math.random() * 1.5); n.stop(t0 + dur + 0.02);
    // the hollow knock of the hull itself
    const o = ctx.createOscillator(), oe = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(110 + Math.random() * 40, t0); o.frequency.exponentialRampToValueAtTime(60, t0 + 0.1);
    oe.gain.setValueAtTime(0.32 * k, t0); oe.gain.exponentialRampToValueAtTime(0.001, t0 + 0.12);
    o.connect(oe).connect(P); o.start(t0); o.stop(t0 + 0.14);
  }

  /** a mooring rope taking the strain: a stick-slip creak */
  _creak(k = 1) {
    const A = this.a, ctx = A.ctx, t0 = ctx.currentTime;
    const dur = 0.35 + Math.random() * 0.45, f = 150 + Math.random() * 90;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f, t0); o.frequency.linearRampToValueAtTime(f * (0.8 + Math.random() * 0.5), t0 + dur);
    // the grain: the strand catching and slipping, many times a second
    const am = ctx.createGain(); am.gain.value = 0.5;
    const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 22 + Math.random() * 20;
    const depth = ctx.createGain(); depth.gain.value = 0.5; lfo.connect(depth).connect(am.gain);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 800 + Math.random() * 500; bp.Q.value = 5;
    const e = ctx.createGain(), P = ctx.createStereoPanner(); P.pan.value = (Math.random() - 0.5) * 1.2;
    e.gain.setValueAtTime(0, t0); e.gain.linearRampToValueAtTime(0.11 * k, t0 + dur * 0.3); e.gain.linearRampToValueAtTime(0, t0 + dur);
    o.connect(am).connect(bp).connect(e).connect(P).connect(A.ambBus);
    o.start(t0); lfo.start(t0); o.stop(t0 + dur + 0.05); lfo.stop(t0 + dur + 0.05);
  }

  /** the bow crashing down off a storm wave */
  slam(k) {
    if (!this.built) return;
    this._slap(Math.min(1.4, 0.6 + k), 260, 0);
  }

  /** p: the player; rain 0..1; sea 0..1 (open water) */
  update(dt, p, { rain, sea }) {
    const A = this.a;
    if (!A.ctx || A.ctx.state !== 'running') return;
    if (!this.built) this._build();
    const t = A.ctx.currentTime, s = p.speed;
    // walls and bridges, a few times a second
    this.lookT -= dt;
    if (this.lookT <= 0) {
      this.lookT = 0.15;
      const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
      this.wr = reach(p.x, p.z, -fz, fx); // (right of the bow)
      this.wl = reach(p.x, p.z, fz, -fx);
      this.bridge = bridgeOver(p.x, p.z);
      this.quay = Math.min(this.wl, this.wr, sdfWorld(p.x, p.z) + 1);
    }
    // the slapback from each wall: further = later and quieter
    for (const [k, d] of [[0, this.wl], [1, this.wr]]) {
      const e = this.echo[k];
      const near = Number.isFinite(d) ? Math.max(0, 1 - d / 24) : 0;
      e.dl.delayTime.setTargetAtTime(Math.min(0.15, Math.max(0.012, (2 * (Number.isFinite(d) ? d : 30)) / 343)), t, 0.1);
      e.g.gain.setTargetAtTime(near * 0.4, t, 0.2);
    }
    this.tunnelG.gain.setTargetAtTime(this.bridge ? 0.55 : 0, t, 0.12);

    // water on the hull: the bow coming down off a swell gives a slap (at rest too)
    const pitch = p.pitch || 0;
    const rising = pitch > this.lastPitch;
    if (this.pitchRising && !rising && Math.abs(p.pitchVel || 0) + Math.abs(pitch) > 0.004 && s < 6) {
      this._slap(Math.min(0.7, 0.15 + Math.abs(pitch) * 9 + sea * 0.2), 380, (Math.random() - 0.5) * 0.6);
    }
    this.pitchRising = rising;
    this.lastPitch = pitch;
    // under way: a patter of small slaps that quickens with speed
    if (s > 1.5 && !p.air) {
      this.slapT -= dt;
      if (this.slapT <= 0) {
        this.slapT = 1 / (0.8 + s * 0.22) * (0.6 + Math.random() * 0.8);
        this._slap(Math.min(0.5, 0.08 + s * 0.012 + sea * 0.15), 480 + Math.min(500, s * 25), (Math.random() - 0.5) * 0.8);
      }
    }
    // stopped by a quay: the ropes (or the fenders) creak as the boat works
    this.creakT -= dt;
    if (this.creakT <= 0) {
      this.creakT = 3 + Math.random() * 6;
      if (s < 0.8 && this.quay < 5 && !p.spec.heavy) this._creak(0.7 + sea * 0.5);
    }
    // rain on the deck, drumming on a cabin roof; dry under a bridge
    const r = this.bridge ? 0 : rain;
    const cab = CABIN[p.type] || 0;
    this.deckG.gain.setTargetAtTime(r * 0.22 * (1 - cab * 0.6), t, 0.4);
    this.roofG.gain.setTargetAtTime(r * 0.5 * cab, t, 0.4);
  }
}
