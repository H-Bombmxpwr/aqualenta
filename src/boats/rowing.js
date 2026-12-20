// Rowing the gondola (the voga alla veneta): every stroke is one press of
// ahead (W / ↑, the trigger, or the Row button on touch). After a stroke the
// oar swings forward again; press as it reaches the front (the green zone on
// the rhythm bar) for a clean, full stroke. Too early and the stroke is weak
// and the boat wobbles and swings off line; too late and you've lost way
// waiting. Astern (S / ↓) is a back stroke that brakes. Steering stays on
// A / D: the gondolier steers with the oar. The autopilot rows by itself.

const PERIOD = 1.25; // s for the oar to come forward after a stroke
const ZONE = [0.8, 1.06]; // the sweet spot, as a share of PERIOD
const PERFECT = [0.88, 1.0];
const GLIDE = 1.5; // s: how long one stroke's push lasts (time constant)

export class Rowing {
  constructor() {
    this.phase = 1; // 0 just stroked .. 1 ready (and past 1: waiting, late)
    this.drive = 0; // push from the strokes, -1..1
    this.wasAhead = false;
    this.wasAstern = false;
    this.last = null; // the last stroke's grade, for the rhythm bar
    this.lastT = 0;
    this.combo = 0;
    this.kick = 0; // a wobble to put into the hull, rad/s
  }

  reset() {
    this.phase = 1;
    this.drive = 0;
    this.combo = 0;
    this.last = null;
  }

  /** read the stick / keys for presses; row: the touch Row button was pressed this frame */
  update(dt, input, row = false) {
    this.phase += dt / PERIOD;
    this.lastT += dt;
    this.drive *= Math.exp(-dt / GLIDE);
    const ahead = input.throttle > 0.5, astern = input.throttle < -0.5;
    if ((ahead && !this.wasAhead) || row) this._stroke(1);
    else if (astern && !this.wasAstern) this._stroke(-1);
    this.wasAhead = ahead;
    this.wasAstern = astern;
  }

  _stroke(dir) {
    const ph = this.phase;
    let power, grade, wobble;
    if (ph < 0.55) { power = 0.3; grade = 'Too early'; wobble = 0.35; }
    else if (ph < ZONE[0]) { power = 0.5; grade = 'Early'; wobble = 0.15; }
    else if (ph <= ZONE[1]) { power = 1; grade = ph >= PERFECT[0] && ph <= PERFECT[1] ? 'Perfect' : 'Good'; wobble = 0; }
    else { power = Math.max(0.55, 1 - (ph - ZONE[1]) * 0.6); grade = 'Late'; wobble = 0.08; }
    // from a standstill any first stroke is clean
    if (ph > 1.6) { power = 1; grade = 'Good'; wobble = 0; }
    this.combo = wobble === 0 ? this.combo + 1 : 0;
    if (dir < 0) { power *= 0.7; grade = 'Back stroke'; }
    this.drive = Math.max(-0.8, Math.min(1.3, this.drive * 0.6 + dir * power * 0.9));
    if (wobble) this.kick = (Math.random() < 0.5 ? -1 : 1) * wobble;
    this.last = grade;
    this.lastT = 0;
    this.phase = 0;
  }

  /** the throttle the hull sees: the strokes' push, a little more with a good run going */
  get throttle() {
    return Math.max(-0.8, Math.min(1, this.drive * (1 + Math.min(0.15, this.combo * 0.03))));
  }

  /** take the wobble (once) */
  takeKick() {
    const k = this.kick;
    this.kick = 0;
    return k;
  }

  /** 0..1 where the oar is in its swing, for the animation: the drive is the first quarter */
  get anim() {
    return Math.min(1, this.phase);
  }

  static get zone() { return ZONE; }
}
