// Passenger stories: every taxi fare is somebody, and most of them want
// something. The request sets the clock and decides the tip; the passenger
// says so (and says what they think of your driving) on the way.
//
//   rush      a train to catch: a tighter clock, a big tip if you make it
//   seasick   slowly, please: speeding sours the mood (and the tip)
//   fragile   carrying something breakable: every knock costs you
//   sightseer no rush at all: no clock, and the tip grows the longer the ride
//   thrill    first time on the water: wants speed, tips for it
//   plain     just going home

const FIRST = ['Giulia', 'Marco', 'Chiara', 'Luca', 'Francesca', 'Matteo', 'Elena', 'Paolo', 'Sofia', 'Andrea',
  'Anna', 'Lorenzo', 'Margot', 'Hiro', 'Ingrid', 'Tomás', 'Priya', 'Oskar', 'Nell', 'Amara', 'Signora Bellini', 'Don Carlo'];

const KINDS = {
  rush: {
    w: 3, time: 0.72, sub: 'Late for something: get there on time for a big tip',
    hello: ['My train leaves soon! Please, fast as you can!', 'I am so late, the meeting started already! Hurry!', 'The last vaporetto left without me. Please hurry!'],
    good: ['You are a hero! Grazie mille!', 'Made it! Keep the change, and then some.'],
    bad: ['Too late... the train has gone.', 'Well. I missed it.'],
  },
  seasick: {
    w: 2, time: 1.25, sub: 'Gets seasick: go easy on the turns and the speed',
    hello: ['Slowly, please. I get seasick.', 'Gently, gently. My stomach...', 'Please, no racing today. I am not good on boats.'],
    warn: ['Please! Slower!', 'Oh no... slower, please...', 'I think I will be ill...'],
    good: ['What a smooth ride. Thank you, truly.', 'I hardly felt the water. Grazie.'],
    bad: ['Never again. Never.', 'I need to sit on dry land for a while.'],
  },
  fragile: {
    w: 2, time: 1.15, sub: 'Carrying something fragile: don’t hit anything',
    hello: ['Careful, this is my grandmother\'s vase!', 'I have a wedding cake in this box. Please, no bumps!', 'These are hand-blown glasses. Mind the walls!'],
    warn: ['Careful!!', 'The cake!', 'Mamma mia, the glass!'],
    good: ['Not a scratch! Perfect.', 'Arrived in one piece. Bravo!'],
    bad: ['Look at it. Look what you did.', 'Well... it was a nice vase.'],
  },
  sightseer: {
    w: 2, time: null, sub: 'Sightseeing: no rush, take the long way round',
    hello: ['No hurry at all. Show me your city!', 'Take the scenic way, I have all afternoon.', 'I want to see the canals. The long way, please.'],
    good: ['What a tour! That was worth every euro.', 'I will tell everyone at home about this.'],
    bad: ['That was quick. I hardly saw anything.', 'Over already? Ah well.'],
  },
  thrill: {
    w: 2, time: 1.1, sub: 'Loves speed: the faster you go, the bigger the tip',
    hello: ['My first time on a fast boat! Go, go!', 'Show me what this boat can do!', 'Faster than the vaporetto, please!'],
    cheer: ['Wheee!', 'Faster!', 'Ha! Incredible!'],
    good: ['That was amazing! Again tomorrow?', 'Best ride of my life!'],
    bad: ['Is this boat always this slow?', 'I could have walked.'],
  },
  plain: {
    w: 4, time: 1, sub: null,
    hello: ['Home, please.', 'To my sister\'s, please.', 'Buongiorno! Just the usual, please.', 'Dinner reservation. Not too late, please.'],
    good: ['Grazie, perfect.', 'Thank you, have a good evening!'],
    bad: ['Finally.', 'Took your time, eh?'],
  },
};

const pick = (a) => a[Math.floor(Math.random() * a.length)];

export class Passenger {
  constructor() {
    const tot = Object.values(KINDS).reduce((s, k) => s + k.w, 0);
    let r = Math.random() * tot;
    this.kind = Object.keys(KINDS).find((k) => (r -= KINDS[k].w) <= 0) || 'plain';
    this.k = KINDS[this.kind];
    this.name = pick(FIRST);
    this.mood = 1; // 0..1, what the tip is scaled by
    this.fast = 0; // s spent fast (thrill)
    this.ride = 0;
    this.talkT = 6; // no chatter for the first few seconds
    this.said = null;
  }

  /** multiplier on the clock (null: no clock) */
  get timeMult() {
    return this.k.time;
  }

  get hello() {
    return pick(this.k.hello);
  }

  get face() {
    return this.mood > 0.75 ? 'happy' : this.mood > 0.4 ? 'uneasy' : 'unhappy';
  }

  /** the job panel's second line */
  sub(base) {
    return `${this.name}, ${this.face} · ${this.k.sub || base}`;
  }

  /** a knock against something (strength ~0.6..3); returns a remark or null */
  bump(s) {
    if (this.kind === 'fragile') {
      this.mood = Math.max(0, this.mood - 0.22 * Math.min(2, s));
      return pick(this.k.warn);
    }
    if (this.kind === 'seasick') this.mood = Math.max(0, this.mood - 0.08);
    return null;
  }

  /** each frame on the ride; returns something to say, or null */
  tick(dt, speed, topSpeed) {
    this.ride += dt;
    this.talkT -= dt;
    const quick = speed > Math.max(8, topSpeed * 0.55);
    if (this.kind === 'seasick' && quick) {
      this.mood = Math.max(0, this.mood - dt * 0.05);
      if (this.talkT <= 0) { this.talkT = 9; return pick(this.k.warn); }
    }
    if (this.kind === 'thrill') {
      if (quick) this.fast += dt;
      // bored when it's slow, delighted when it's quick
      this.mood = Math.max(0.2, Math.min(1, this.mood + (quick ? 0.03 : -0.012) * dt * 3));
      if (quick && this.talkT <= 0) { this.talkT = 12; return pick(this.k.cheer); }
    }
    return null;
  }

  /**
   * The tip, from the base tip the clock earned (0 when late), the fare, and
   * how the ride went. Returns { tip, line }.
   */
  settle(baseTip, fare, onTime, expected) {
    let tip = baseTip, happy;
    switch (this.kind) {
      case 'rush': tip = onTime ? Math.round(Math.min(fare * 1.2, baseTip * 1.5 + 3)) : 0; happy = onTime; break;
      case 'seasick': case 'fragile': tip = Math.round(baseTip * this.mood); happy = this.mood > 0.6; break;
      case 'sightseer': {
        // no clock: the longer the ride (up to about twice the direct time), the bigger the tip
        const k = Math.min(1, Math.max(0, (this.ride / expected - 0.7) / 1.3));
        tip = Math.round(2 + fare * 1.2 * k);
        happy = k > 0.4;
        break;
      }
      case 'thrill': tip = Math.round((baseTip + 2) * (0.4 + this.mood)); happy = this.mood > 0.6; break;
      default: happy = onTime;
    }
    return { tip, line: pick(happy ? this.k.good : this.k.bad) };
  }
}
