// The city's voice: gondoliers calling "Oé!" as they come round a corner,
// water taxis tooting when you sit in their way, and Radio Venezia in a line at
// the top of the screen: weather alerts, acqua alta warnings, a festa tonight,
// police calls during a chase, and the odd time check or traffic report.
// Everything here can be switched off in Settings (Radio & hails).
import { fmtClock } from '../environment/timeOfDay.js';
import { ANY, MORNING, AFTERNOON, EVENING, NIGHT } from './radioLines.js';

const SHOW = 7; // s a radio line stays up
const GAP = 9; // s at least between ordinary lines
const CHATTER = [60, 110]; // s between filler lines

// filler: {place} is a quay name near you, {time} the clock
const FILLER = [
  'Time check: {time} on Radio Laguna, the voice of the lagoon.',
  'Traffic: the vaporetti are running a little slow near {place}. Patience, friends.',
  'A message for the gondoliers of {place}: your cousin says the dinner is at eight.',
  'Barge traffic out on the lagoon this hour: keep a lookout, small boats.',
  'Lost: one straw hat with a red ribbon, last seen floating past {place}. Reward offered.',
  'The fish market reports a fine catch of sea bream today. Good luck out there.',
  'Reminder: wake carefully in the narrow rii, the old walls thank you.',
  'Song request from {place}: something slow, for a slow evening.',
  'It is {time}. The bells of the city will keep you honest.',
  'Café owners near {place} say: the spritz is cold and the chairs are dry.',
];
const LATE = [
  'It is {time}. Lights low on the canals, voices low under the windows, please.',
  'Night service: the water taxis run until late. Sidelights on, everyone.',
];

export class Radio {
  /** h: { audio, ui-less: setLine(text|null, urgent), placeName(x, z) } */
  constructor(h) {
    this.h = h;
    this.on = true;
    this.queue = [];
    this.t = 0;
    this.lineT = 0;
    this.quiet = GAP;
    this.chatter = 40 + Math.random() * 30;
    this.cool = new Map(); // traffic boat -> s until it may hail / honk again
    this.hailT = 0;
    this.heads = new Map(); // gondola -> [heading 1.5 s ago, timer]
    this.wasChase = false;
    this.stars = 0;
    this.altaWarned = false;
  }

  setOn(on) {
    this.on = on;
    if (!on) { this.queue.length = 0; this.h.setLine(null); }
  }

  /** queue a line; urgent ones go first and jump the gap */
  say(text, urgent = false, action = null) {
    if (!this.on) return;
    if (urgent) this.queue.unshift({ text, urgent, action });
    else if (this.queue.length < 4) this.queue.push({ text, urgent, action });
  }

  // ---- events the game reports ----
  weather(label) { this.say(`Weather desk: ${label.toLowerCase()} over the city now.`); }
  festaTonight() { this.say('Tonight: a festa! The fireworks barge is moored out on the water for nine o’clock, and there’s a lantern procession you can join.'); }
  festaNow() { this.say('The festa has begun: follow the lanterns, and look up.', true); }

  /** ctx: { dt, player, traffic, pursuit, tide, weatherLv, clock } */
  update(ctx) {
    const { dt, player: p } = ctx;
    this.t += dt;
    for (const [b, t] of this.cool) { if (t - dt <= 0) this.cool.delete(b); else this.cool.set(b, t - dt); }
    if (!this.on) return;
    this._police(ctx.pursuit, p);
    this._alta(ctx);
    this._hails(dt, p, ctx.traffic);
    // filler now and then, when nothing else is going on
    this.chatter -= dt;
    if (this.chatter <= 0 && !this.queue.length && !ctx.pursuit.active) {
      this.chatter = CHATTER[0] + Math.random() * (CHATTER[1] - CHATTER[0]);
      const pool = this._pool(ctx.clock);
      const place = this.h.placeName(p.x, p.z) || 'the market bridge';
      // a third of the time: a listener's tip about a lion of St Mark
      const tip = Math.random() < 1 / 15 && this.h.lionRumour ? this.h.lionRumour(p.x, p.z) : null;
      if (tip) this.say(`Lion watch on Radio Laguna: a listener near ${place} writes, “${tip.text}”`, false, this.h.follow && this.h.follow(tip.lead));
      else this.say(this._draw(pool).replace(/\{place\}/g, place).replace(/\{time\}/g, fmtClock(ctx.clock)));
    }
    // the line on screen
    this.quiet -= dt;
    if (this.lineT > 0) {
      this.lineT -= dt;
      if (this.lineT <= 0) this.h.setLine(null);
    } else if (this.queue.length && (this.quiet <= 0 || this.queue[0].urgent)) {
      const m = this.queue.shift();
      this.h.setLine(m.text, m.urgent, m.action);
      this.h.audio.radioBlip(m.urgent);
      this.lineT = SHOW + Math.min(6, m.text.length / 25); // (it types out as it comes over the air)
      this.quiet = this.lineT + GAP;
    }
  }

  /** the lines for this hour: the hour's own, and the ones that suit any time */
  _pool(h) {
    const part = h >= 5 && h < 11 ? 'morning' : h < 18 && h >= 11 ? 'afternoon' : h >= 18 && h < 22 ? 'evening' : 'night';
    if (this._part !== part) {
      this._part = part;
      const own = { morning: MORNING, afternoon: AFTERNOON, evening: EVENING, night: [...NIGHT, ...LATE] }[part];
      this._lines = [...FILLER, ...ANY, ...own];
      this._deck = [];
    }
    return this._lines;
  }

  /** the next line from a shuffled deck: nothing comes round again until the deck's been through */
  _draw(pool) {
    if (!this._deck || !this._deck.length) {
      const seen = this._last;
      this._deck = [...pool].sort(() => Math.random() - 0.5);
      if (this._deck[this._deck.length - 1] === seen) this._deck.unshift(this._deck.pop()); // (not twice in a row)
    }
    return (this._last = this._deck.pop());
  }

  _police(P, p) {
    if (P.active && !this.wasChase) {
      const place = this.h.placeName(p.x, p.z);
      this.say(`Police channel: all units, a boat fleeing${place ? ` near ${place}` : ''}. Pursuit under way.`, true);
      this.stars = P.stars;
    } else if (P.active && P.stars > this.stars) {
      this.say(P.stars >= 3 ? 'Police channel: roadblock requested at the next bridge. All available boats respond.' : 'Police channel: backup requested, the suspect is not stopping.', true);
      this.stars = P.stars;
    } else if (!P.active && this.wasChase) {
      this.say(P.lastEnd === 'caught' ? 'Police channel: suspect stopped and fined. All units resume patrol.' : 'Police channel: we have lost the suspect. All units resume patrol.', true);
      this.stars = 0;
    }
    this.wasChase = P.active;
  }

  // acqua alta: a warning (and the city's siren) when the water is set to come over the quays within the hour
  _alta({ tide, weatherLv, clock }) {
    if (tide.mode !== 'auto') return;
    const soon = tide.target((clock + 1) % 24, weatherLv);
    const now = tide.h;
    if (!this.altaWarned && now < 0.8 && soon > 0.9) {
      this.altaWarned = true;
      const cm = Math.round(soon * 100 + 80);
      this.h.audio.altaSiren(cm >= 120 ? 4 : cm >= 110 ? 3 : 2);
      this.say(`Acqua alta warning: about ${cm} cm expected within the hour. The fondamenta will flood, and tall boats won't fit under the low bridges.`, true);
    }
    if (this.altaWarned && soon < 0.7 && now < 0.7) this.altaWarned = false;
  }

  _hails(dt, p, traffic) {
    this.hailT -= dt;
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    for (const b of traffic.boats) {
      const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz);
      if (d > 60) { this.heads.delete(b); continue; }
      // stereo: + to the right of the camera's forward
      const pan = Math.max(-0.9, Math.min(0.9, (dx * fz - dz * fx) / Math.max(8, d)));
      if (b.type === 'gondola') {
        // turning a corner (the heading swinging round) or meeting you head-on in a narrow canal
        let h = this.heads.get(b);
        if (!h) this.heads.set(b, (h = { from: b.heading, t: 0 }));
        h.t += dt;
        let turn = Math.abs(Math.atan2(Math.sin(b.heading - h.from), Math.cos(b.heading - h.from)));
        if (h.t > 1.5) { h.from = b.heading; h.t = 0; }
        const bf = [Math.sin(b.heading), Math.cos(b.heading)];
        const headOn = d < 30 && -(dx * bf[0] + dz * bf[1]) / d > 0.85 && (dx * fx + dz * fz) / d > 0.85;
        if ((turn > 0.3 || headOn) && d < 50 && this.hailT <= 0 && !this.cool.has(b)) {
          this.h.audio.hail(d, pan, headOn);
          this.cool.set(b, 30);
          this.hailT = 5;
        }
      } else if (b.type === 'taxi' && d < 22 && !this.cool.has(b)) {
        // you're sitting in its way: right ahead of it, it's barely moving, you're barely moving
        const bfx = Math.sin(b.heading), bfz = Math.cos(b.heading);
        const ahead = (-dx * bfx - dz * bfz) / Math.max(1, d);
        const blockT = ahead > 0.8 && b.speed < 1.2 && p.speed < 1.5 ? (b.blockT || 0) + dt : 0;
        b.blockT = blockT;
        if (blockT > 2.5) {
          this.h.audio.hornAt(d, pan);
          this.cool.set(b, 9);
          b.blockT = 0;
        }
      }
    }
  }
}
