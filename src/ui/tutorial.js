// A short first-time tour: drive, pick up and drop off a taxi passenger, take
// a postcard, cast a line. Each step has a card (top left), an arrow that
// points at the thing to go to (a bouncing marker over it when it's on
// screen, an arrow round the edge when it isn't) and a glow on the controls
// it's about. Offered once on the first visit; Settings → Replay tutorial.
import * as THREE from 'three';
import { IS_TOUCH } from '../core/settings.js';

const KEY = 'acqua-lenta-tutorial-v1';
const k = (key) => (IS_TOUCH ? '' : `<kbd>${key}</kbd>`);

function nearestMarker(g, kind) {
  const p = g.player;
  let best = null, bd = Infinity;
  for (const m of g.jobs.markers) {
    if (m.kind !== kind) continue;
    const d = Math.hypot(m.x - p.x, m.z - p.z);
    if (d < bd) { bd = d; best = m; }
  }
  return best;
}

const STEPS = [
  {
    title: 'Drive',
    text: IS_TOUCH
      ? 'Push the <b>lever</b> on the right up to go ahead (it stays where you leave it), and steer with your <b>left thumb</b>. Drive about 100 m.'
      : `Hold ${k('W')} to go ahead and ${k('S')} to slow or reverse; steer with ${k('A')} ${k('D')}. ${k('Shift')} boosts. Drive about 100 m.`,
    glow: IS_TOUCH ? ['#touch-lever', '#touch-joystick'] : ['#hud .throttle'],
    begin: (g, s) => { s.from = g.distance; },
    progress: (g, s) => Math.min(1, (g.distance - s.from) / 100),
    done: (g, s) => g.distance - s.from >= 100,
  },
  {
    title: 'Pick up a passenger',
    text: 'People in yellow on the quays want a water taxi. Follow the arrow, pull up right beside one and <b>stop</b>.',
    glow: ['#minimap'],
    target: (g) => nearestMarker(g, 'taxi'),
    none: 'No passengers in sight: drive on a little and one will turn up (yellow dots on the minimap).',
    done: (g) => !!g.jobs.taxi,
  },
  {
    title: 'Take them there',
    text: 'Follow the arrow (and the yellow light beam) to their quay, then stop beside it. On time means a tip, and smooth driving keeps them happy.',
    glow: ['#job'],
    target: (g) => (g.jobs.taxi ? { x: g.jobs.taxi.dest.water[0], z: g.jobs.taxi.dest.water[1] } : null),
    begin: (g, s) => { s.fares = g.jobs.stats.fares; },
    done: (g, s) => g.jobs.stats.fares > s.fares,
    back: (g) => !g.jobs.taxi, // the fare was cancelled: back a step
  },
  {
    title: 'Take a postcard',
    text: 'Orange rings on the grand canals and out on the lagoon are viewpoints. Stop inside one and hold still for a postcard. They go in the album.',
    glow: ['#topbar [data-panel="album-menu"]'],
    target: (g) => nearestMarker(g, 'view'),
    none: 'No viewpoint nearby.',
    go: { label: '✦ Take me to a grand canal', run: (g) => g.teleport('grand') },
    begin: (g, s) => { s.cards = g.jobs.stats.postcards; },
    done: (g, s) => g.jobs.stats.postcards > s.cards,
  },
  {
    title: 'Cast a line',
    text: `Out on open water, stop the boat and press ${k('J')}${IS_TOUCH ? '<b>tap the prompt</b>' : ''} to cast. When the float dips, strike, then keep the marker in the zone to reel in.`,
    glow: ['#prompt'],
    go: { label: '✦ Take me to open water', run: (g) => g.teleport('lake') },
    done: (g) => g.fishing.active,
  },
];

export class Tutorial {
  constructor(g) {
    this.g = g;
    this.active = false;
    this.i = -1;
    this.card = document.getElementById('tutorial');
    this.arrow = document.getElementById('tut-arrow');
    this.v = new THREE.Vector3();
    this.card.addEventListener('click', (e) => {
      e.stopPropagation();
      const a = e.target.closest('button');
      if (!a) return;
      if (a.dataset.t === 'start') this.start();
      else if (a.dataset.t === 'no') this.end(false);
      else if (a.dataset.t === 'skip') this._next();
      else if (a.dataset.t === 'end') this.end(false);
      else if (a.dataset.t === 'go' && STEPS[this.i] && STEPS[this.i].go) STEPS[this.i].go.run(this.g);
    });
  }

  get seen() {
    try { return !!localStorage.getItem(KEY); } catch { return true; }
  }

  _mark() {
    try { localStorage.setItem(KEY, '1'); } catch { /* private mode */ }
  }

  /** the welcome card: start the tour or not */
  offer() {
    this.active = true;
    this.i = -1;
    this._card('Welcome aboard!', 'A quick tour? Five short steps: driving, a taxi fare, a postcard and a fishing line. You can skip any step.',
      '<button data-t="start" class="primary">Start the tour</button><button data-t="no">No thanks</button>');
  }

  start() {
    this.active = true;
    this.i = -1;
    if (this.g.autopilot.enabled) this.g.action('autopilot');
    this._next();
  }

  end(finished) {
    this._mark();
    this.active = false;
    this.i = -1;
    this.card.classList.add('hidden');
    this.arrow.classList.add('hidden');
    this._glow([]);
    if (finished) this.g.ui.toast('🎉 Tour done! Everything else is under ⌨ Controls, and the toolbar up top', 4500);
  }

  _next() {
    this.i++;
    if (this.i >= STEPS.length) return this.end(true);
    this._enter();
  }

  _enter() {
    const s = STEPS[this.i];
    this.state = {};
    if (s.begin) s.begin(this.g, this.state);
    this._glow(s.glow || []);
    this.g.audio.chime(this.i);
    this._show();
  }

  _show(extra = '') {
    const s = STEPS[this.i];
    const go = s.go ? `<button data-t="go">${s.go.label}</button>` : '';
    this._card(`<span class="tut-n">${this.i + 1}/${STEPS.length}</span> ${s.title}`, s.text + extra,
      `${go}<button data-t="skip">Skip step</button><button data-t="end">End tour</button>`);
  }

  _card(title, text, buttons) {
    this.card.innerHTML = `<div class="tut-t">${title}</div><div class="tut-x">${text}</div><div class="tut-p"><div></div></div><div class="tut-b">${buttons}</div>`;
    this.card.classList.remove('hidden');
    this._bar = this.card.querySelector('.tut-p div');
    this.card.querySelector('.tut-p').style.display = 'none';
  }

  _glow(sel) {
    document.querySelectorAll('.tut-glow').forEach((el) => el.classList.remove('tut-glow'));
    for (const q of sel) document.querySelectorAll(q).forEach((el) => el.classList.add('tut-glow'));
  }

  update(dt, camera) {
    if (!this.active || this.i < 0) { this.arrow.classList.add('hidden'); return; }
    const g = this.g, s = STEPS[this.i];
    if (s.done(g, this.state)) { this.g.ui.toast(`✓ ${s.title}`, 1400); return this._next(); }
    if (s.back && s.back(g)) { this.i -= 2; return this._next(); }
    if (s.progress) {
      this.card.querySelector('.tut-p').style.display = '';
      this._bar.style.width = `${Math.round(s.progress(g, this.state) * 100)}%`;
    }
    // the pointer
    const t = s.target ? s.target(g) : null;
    const noneShown = !!this.card.querySelector('.tut-none');
    if (!t && s.none && !noneShown) this._show(`<div class="tut-none">${s.none}</div>`);
    else if (t && noneShown) this._show();
    if (!t) { this.arrow.classList.add('hidden'); return; }
    this._point(t, camera);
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
