// The first voyage: five steps in your own world, said in the "Next" line (nextLine.js) with an arrow in the view to
// what each is about. Drive, take a passenger, hear from them where a lion is, find it, bring it home to the Lion Quay:
// the whole game once through. It starts by itself for someone new, waits while you're in a shared world, picks up at
// the same step next time, and is over for good once it's done or put away. The rest is told as you first meet it
// (hints.js). Settings > Play the first voyage runs it again.
import * as THREE from 'three';
import { IS_TOUCH } from '../core/settings.js';
import { findStart } from '../world/layout.js';
import { named } from './nextLine.js';

const KEY = 'acqua-lenta-tutorial-v1'; // '1': done with; 'step2': at that step
const DRIVE = 60; // m
const CLUE_WAIT = 9; // s after the fare for the passenger to say it (game.js onFare); then it's yours anyway

/** the nearest passenger waiting; none in sight, the way into the city, where there are plenty */
function passenger(g) {
  const p = g.player, d = (m) => Math.hypot(m.x - p.x, m.z - p.z);
  return g.jobs.markers.filter((m) => m.kind === 'taxi' || m.kind === 'ferry').sort((a, b) => d(a) - d(b))[0] || findStart();
}

const STEPS = [
  {
    title: 'Drive out to the city',
    sub: IS_TOUCH ? 'Lever on the right: speed. Left thumb: steer' : 'W ahead, S back, A and D to steer',
    begin: (g, s) => { s.from = g.distance; },
    done: (g, s) => g.distance - s.from >= DRIVE,
  },
  {
    title: 'Pick up a passenger',
    sub: 'They wait on the quays in yellow. Stop beside one',
    at: passenger,
    done: (g) => !!g.jobs.taxi,
  },
  {
    title: 'Take them across the city',
    job: true,
    sub: 'Follow the gold line to their quay, and stop',
    at: (g) => g.jobs.taxi && { x: g.jobs.taxi.dest.water[0], z: g.jobs.taxi.dest.water[1] },
    begin: (g, s) => { s.fares = g.jobs.stats.fares; },
    done: (g, s) => g.jobs.stats.fares > s.fares,
    back: (g, s) => !g.jobs.taxi && g.jobs.stats.fares === s.fares, // (they got out: find another)
  },
  {
    title: (g) => (g.lions.current ? `Find ${named(g.lions.nameOf(g.lions.current))}` : 'Find a lion'),
    sub: (g) => {
      const l = g.lions.current, p = g.player;
      if (!g.lions.lead) return 'Your passenger knows something';
      if (l.rio && p.type !== 'gondola' && Math.hypot(l.x - p.x, l.z - p.z) < 90) return 'It hides from motorboats. Press V until you’re in the gondola';
      return 'It’s in the circle on your map';
    },
    at: (g) => g.lions.lead,
    begin: (g, s) => { s.n = g.lions.count; s.t = 0; },
    tick: (g, s, dt) => { if ((s.t += dt) > CLUE_WAIT && !g.lions.lead && g.lions.current) g.lions.know(g.lions.current, 'rough'); },
    done: (g, s) => g.lions.count > s.n || !g.lions.current, // (none left to find: a voyage taken again)
  },
  {
    title: 'Bring it home to the Lion Quay',
    sub: 'Its plinth is waiting for it',
    at: (g) => g.lions.quay.site,
    done: (g) => !g.lions.quay.site || g.lions.quay.home.length === g.lions.count,
  },
];

export class Tutorial {
  constructor(g) {
    this.g = g;
    this.i = -1;
    this.arrow = document.getElementById('tut-arrow');
    this.v = new THREE.Vector3();
    try { localStorage.removeItem('acqua-lenta-tour'); } catch { /* private mode: (an old practice-world voyage) */ }
  }

  get active() { return this.i >= 0; }
  /** 0..4: the step to start at; null: done with it */
  get _due() {
    try { const v = localStorage.getItem(KEY); return !v ? 0 : v.startsWith('step') ? +v.slice(4) || 0 : null; } catch { return null; }
  }
  _keep(v) { try { localStorage.setItem(KEY, v); } catch { /* private mode */ } }

  /** from the first step (Settings) */
  start() { this._enter(0); }

  /** over: finished, or put away */
  end(finished = false) {
    this._keep('1');
    this.i = -1;
    this.g.jobs.everyStand = false;
    this.arrow.classList.add('hidden');
    if (finished) this.g.ui.toast(`That’s the voyage. ${this.g.lions.total - this.g.lions.count} lions still to bring home`, 5000);
  }
  /** (the test scripts: no voyage in the way) */
  stop() { this.end(); }

  _enter(i) {
    if (i >= STEPS.length) return this.end(true);
    this.i = i;
    this.state = {};
    this.g.jobs.everyStand = STEPS[i].at === passenger; // (someone's waiting wherever you go)
    this._keep(`step${i}`);
    STEPS[i].begin?.(this.g, this.state);
    if (i) this.g.audio.chime(i);
  }

  /** the step for the "Next" line, or null */
  get line() {
    const s = STEPS[this.i], say = (v) => (typeof v === 'function' ? v(this.g) : v);
    return s ? { title: say(s.title), sub: say(s.sub), at: say(s.at) || null, job: s.job, n: this.i + 1, of: STEPS.length } : null;
  }

  update(dt, camera) {
    const g = this.g;
    if (g.mp.want || (!this.active && this._due == null)) { this.arrow.classList.add('hidden'); return; } // (with friends: later, when you're on your own)
    if (!this.active) this._enter(this._due);
    const s = STEPS[this.i];
    s.tick?.(g, this.state, dt);
    if (s.done(g, this.state)) return this._enter(this.i + 1);
    if (s.back && s.back(g, this.state)) return this._enter(this.i - 1);
    const at = this.line.at;
    if (at) this._point(at, camera);
    else this.arrow.classList.add('hidden');
  }

  _point(t, camera) {
    const p = this.g.player;
    const d = Math.hypot(t.x - p.x, t.z - p.z);
    const v = this.v.set(t.x, 3, t.z).project(camera);
    const W = window.innerWidth, H = window.innerHeight;
    const behind = v.z > 1;
    let x = (v.x * 0.5 + 0.5) * W, y = (-v.y * 0.5 + 0.5) * H;
    const on = !behind && x > 40 && x < W - 40 && y > 60 && y < H - 60;
    const el = this.arrow;
    el.classList.remove('hidden');
    el.classList.toggle('edge', !on);
    el.querySelector('span').textContent = `${Math.round(d)} m`;
    if (on) {
      el.style.transform = `translate(${x}px, ${y}px)`;
      el.querySelector('i').style.transform = '';
      return;
    }
    // off screen: pin to the edge, pointing toward it
    let dx = x - W / 2, dy = y - H / 2;
    if (behind) { dx = -dx; dy = -dy; if (Math.abs(dy) < 1) dy = 1; }
    const s = Math.min((W / 2 - 50) / Math.max(1, Math.abs(dx)), (H / 2 - 70) / Math.max(1, Math.abs(dy)));
    x = W / 2 + dx * s; y = H / 2 + dy * s;
    el.style.transform = `translate(${x}px, ${y}px)`;
    el.querySelector('i').style.transform = `rotate(${Math.atan2(dy, dx) * 180 / Math.PI - 90}deg)`;
  }
}
