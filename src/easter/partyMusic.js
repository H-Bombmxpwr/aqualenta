// Yacht party music: public/easter/boat-party.mp3, a clip you supply, played on
// repeat and faded by distance to the yacht. Without the file the party is
// silent. The clip is kept out of deploys by .railwayignore.
const CLIP = '/easter/boat-party.mp3';

async function localClip() {
  try {
    const r = await fetch(CLIP, { method: 'HEAD' });
    return r.ok && (r.headers.get('content-type') || '').includes('audio') ? CLIP : null;
  } catch {
    return null;
  }
}

export class PartyMusic {
  constructor(audio) {
    this.audio = audio;
    this.out = null;
    this.el = null;
    this.playing = false;
  }

  async start() {
    const ctx = this.audio.ctx;
    if (!ctx || this.playing) return;
    this.playing = true;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(this.audio.master); // follows the master volume and mute
    try {
      const url = await localClip();
      if (!url || !this.playing) return;
      this.el = new Audio();
      this.el.src = url;
      this.el.loop = true;
      ctx.createMediaElementSource(this.el).connect(this.out);
      await this.el.play();
    } catch (e) {
      console.warn('party: no music', e); // offline, or playback blocked: stay silent
    }
  }

  stop() {
    this.playing = false;
    const el = this.el, o = this.out;
    this.el = this.out = null;
    if (o) o.gain.setTargetAtTime(0, this.audio.ctx.currentTime, 0.4);
    setTimeout(() => { if (el) el.pause(); if (o) o.disconnect(); }, 2000);
  }

  /** 0..1, e.g. by distance to the yacht */
  setLevel(v) {
    if (this.out) this.out.gain.setTargetAtTime(v, this.audio.ctx.currentTime, 0.25);
  }
}
