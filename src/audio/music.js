// Background music: a shuffled playlist of calm, freely licensed recordings of
import { PLAYLIST_TRIM } from './audio.js';
// Venetian and Venice-inspired pieces (gondola songs, barcarolles, Vivaldi's slow
// movements), streamed one at a time from public/music/ (see CREDITS.md there).
// Played through the game's audio graph so the master volume, mute, the Music
// slider and the on/off setting all apply; ducked under the party yacht's song.

export const TRACKS = [
  { file: '01-mendelssohn-gondola-song-op30.mp3', title: 'Venetian Gondola Song, Op. 30 No. 6', by: 'Mendelssohn', perf: 'Membeth', license: 'CC0' },
  { file: '02-vivaldi-spring-largo.mp3', title: 'Spring: II. Largo', by: 'Vivaldi', perf: 'The Modena Chamber Orchestra', license: 'Public domain' },
  { file: '03-chopin-barcarolle.mp3', title: 'Barcarolle, Op. 60', by: 'Chopin', perf: 'Musopen', license: 'CC BY 3.0' },
  { file: '04-vivaldi-lute-largo-accordion.mp3', title: 'Lute Concerto RV 93: II. Largo (accordion orchestra)', by: 'Vivaldi', perf: 'Paul De Bra', license: 'CC BY 4.0' },
  { file: '05-mendelssohn-gondola-song-op19.mp3', title: 'Venetian Gondola Song, Op. 19 No. 6', by: 'Mendelssohn', perf: 'FAE Piano cafe', license: 'CC BY 3.0' },
  { file: '06-vivaldi-autumn-adagio.mp3', title: 'Autumn: II. Adagio molto', by: 'Vivaldi', perf: 'The Modena Chamber Orchestra', license: 'Public domain' },
  { file: '07-vivaldi-winter-largo.mp3', title: 'Winter: II. Largo', by: 'Vivaldi', perf: 'The Modena Chamber Orchestra', license: 'Public domain' },
];

const GAP = 4; // seconds of quiet between tracks

export class Music {
  constructor(audio, onTrack) {
    this.audio = audio;
    this.onTrack = onTrack; // (track) => void, for a "now playing" note
    this.on = false;
    this.level = 1; // ducked to 0 under the party yacht's music
    this.order = [];
    this.wait = 0;
  }

  start() {
    const a = this.audio;
    if (!a.ctx) return;
    this.on = true;
    if (!this.el) {
      this.el = new Audio();
      this.el.preload = 'auto';
      this.el.crossOrigin = 'anonymous';
      this.bus = a.ctx.createGain();
      this.bus.gain.value = 0;
      a.ctx.createMediaElementSource(this.el).connect(this.bus);
      this.bus.connect(a.master);
      this.el.addEventListener('ended', () => { this.wait = GAP; this.playing = false; });
      this.el.addEventListener('error', () => { this.wait = GAP; this.playing = false; });
      this._next();
    }
    this.apply();
  }

  /** volume from settings (0 = off) times the duck level */
  apply() {
    if (!this.bus) return;
    const v = (this.audio.vol.music ?? 0.45) * this.level * PLAYLIST_TRIM;
    this.bus.gain.setTargetAtTime(this.on ? v : 0, this.audio.ctx.currentTime, 0.6);
    // pause the stream while it's silent, so nothing downloads or decodes for nothing
    if (v <= 0.001) this.el.pause();
    else if (this.playing && this.el.paused) this.el.play().catch(() => {});
  }

  stop() {
    this.on = false;
    this.apply();
  }

  duck(level) {
    if (level === this.level) return;
    this.level = level;
    this.apply();
  }

  // every frame: start the next track after the gap
  tick(dt = 1 / 60) {
    if (!this.on || !this.el || this.playing) return;
    if ((this.audio.vol.music ?? 0.45) * this.level <= 0.001) return;
    this.wait -= dt;
    if (this.wait <= 0) this._next();
  }

  _next() {
    if (!this.order.length) {
      // shuffle, never repeating the last track first
      const last = this.track;
      this.order = TRACKS.slice().sort(() => Math.random() - 0.5);
      if (this.order[0] === last) this.order.push(this.order.shift());
    }
    this.track = this.order.shift();
    this.el.src = `${import.meta.env.BASE_URL}music/${this.track.file}`;
    this.playing = true;
    const p = this.el.play();
    if (p) p.then(() => this.onTrack && this.onTrack(this.track)).catch(() => { this.playing = false; this.wait = GAP; });
  }
}
