// Easter egg music: public/easter/boat-party.mp3 (or the yellow sub's boat-beatle.mp3), a clip you supply, played on
// repeat for as long as you are that boat. Without the file the party is
// silent. The clip is kept out of deploys by .railwayignore.
//
// One <audio> element is created once and reused: play() is called straight
// from the key press (no await before it) so browsers count it as user-started,
// and if a browser still refuses, the next key press or tap tries again.
const CLIP = '/easter/boat-party.mp3';

export class PartyMusic {
  /** clip: the file; startAt: where in it to start (s); loop: round again at the end; there: another player's, heard
   *  from where `src` is (moved by net/fx.js SongMix) */
  constructor(audio, { clip = CLIP, startAt = 0, loop = true } = {}, there = false) {
    this.audio = audio;
    this.clip = clip;
    this.startAt = startAt;
    this.loopIt = loop;
    this.el = null;
    this.out = null;
    this.there = there; this.src = null;
    this.playing = false;
    this.level = 0.9;
    this._stopTimer = 0;
    this._retry = () => { if (this.playing) this._play(); };
    for (const ev of ['keydown', 'pointerdown', 'touchend']) window.addEventListener(ev, this._retry, { passive: true });
  }

  _ensure() {
    const ctx = this.audio.ctx;
    if (!ctx) return false;
    if (!this.el) {
      this.el = new Audio(this.clip);
      this.el.loop = this.loopIt;
      this.el.preload = 'auto';
      // belt and braces: if looping ever ends playback, start it again
      this.el.addEventListener('ended', () => { if (this.playing && this.loopIt) { this.el.currentTime = this.startAt; this._play(); } });
      // still loading when the yacht appeared: start the moment it can play
      this.el.addEventListener('canplay', () => { if (this.playing && this.el.paused) this._play(); });
      this.el.addEventListener('error', () => console.warn(`Easter egg music: couldn't load ${this.clip}, so it's silent.`));
      this.out = ctx.createGain();
      this.out.gain.value = 0;
      ctx.createMediaElementSource(this.el).connect(this.out);
      if (this.there) this.src = this.audio.space.source({ ref: 40, max: 350, bus: 'fx' });
      this.out.connect(this.src ? this.src.in : this.audio.master); // follows the master volume and mute
    }
    return true;
  }

  /** load the clip ahead of time so L starts it instantly */
  preload() {
    this._ensure();
  }

  _play() {
    const ctx = this.audio.ctx;
    if (ctx && ctx.state !== 'running') ctx.resume();
    const p = this.el.play();
    if (p && p.catch) p.catch(() => { /* blocked or not loaded yet: the next input retries */ });
  }

  start() {
    if (!this._ensure()) return;
    clearTimeout(this._stopTimer);
    if (this.src) this.src.level = 1;
    if (!this.playing) this.el.currentTime = this.startAt;
    this.playing = true;
    this.el.loop = this.loopIt;
    this._play();
    this.out.gain.cancelScheduledValues(this.audio.ctx.currentTime);
    this.out.gain.setTargetAtTime(this.level, this.audio.ctx.currentTime, 0.3);
  }

  stop() {
    if (!this.playing) return;
    this.playing = false;
    if (!this.out) return;
    this.out.gain.setTargetAtTime(0, this.audio.ctx.currentTime, 0.4);
    clearTimeout(this._stopTimer);
    this._stopTimer = setTimeout(() => { if (!this.playing) { this.el.pause(); if (this.src) this.src.level = 0; } }, 2500);
  }

  /** 0..1 */
  setLevel(v) {
    this.level = v;
    if (this.out && this.playing) this.out.gain.setTargetAtTime(v, this.audio.ctx.currentTime, 0.25);
  }

  /** keep it going: called every frame while on the yacht */
  update(dt = 1 / 60) {
    this._t = (this._t || 0) + dt;
    if (this._t < 1) return;
    this._t = 0;
    if (this.playing && this.el && this.el.paused && this.el.readyState >= 2) this._play();
  }
}
