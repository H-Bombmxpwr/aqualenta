// The guided first voyage. On a first visit it's offered in a practice world (a fixed seed with the city,
// open water, a grand canal and a town all close by): fourteen short steps through driving, a taxi fare, a
// postcard, fishing, switching boats and their quirks, the big map with a pin and the autopilot, a lion clue,
// flying, an air job, a town's job board and, last, the Worlds panel for sailing with friends. Each step has a card (top left), an arrow to the thing to go
// to, a glow on the controls it's about, and can be skipped; some have a "take me there".
// Money and trophies earned on the voyage come with you (the purse is shared by every world); lions found there don't count (your collection
// starts in your own world). When it ends, or is skipped, you sail on in your own first world. Switching
// worlds reloads the page, so where the voyage is (and the world to go back to) is kept in localStorage.
// Settings → Replay tutorial runs it again.
import * as THREE from 'three';
import { IS_TOUCH } from '../core/settings.js';
import { getSeed } from '../core/rng.js';

const KEY = 'acqua-lenta-tutorial-v1';
const TOUR_KEY = 'acqua-lenta-tour';
export const TOUR_SEED = 0xe6d5c492;
const k = (key) => (IS_TOUCH ? '' : `<kbd>${key}</kbd>`);
const readTour = () => { try { return JSON.parse(localStorage.getItem(TOUR_KEY) || 'null'); } catch { return null; } };
const writeTour = (t) => { try { if (t) localStorage.setItem(TOUR_KEY, JSON.stringify(t)); else localStorage.removeItem(TOUR_KEY); } catch { /* private mode */ } };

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
const nearest = (g, list) => { let best = null, bd = Infinity; for (const o of list) { const d = Math.hypot(o.x - g.player.x, o.z - g.player.z); if (d < bd) { bd = d; best = o; } } return best; };
// a lion you can reach in an ordinary boat (not up a column, ashore, or down a gondola-only rio)
const easyLion = (g) => nearest(g, g.lions.list.filter((l) => !l.gold && !l.column && !l.island && !l.rio && !l.raft && !g.lions._got(l)));
const flying = (g) => !!(g.abilities.special && g.abilities.special.flying);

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
    text: 'Follow the arrow (and the yellow line on the minimap) to their quay, then stop beside it. On time means a tip, and smooth driving keeps them happy.',
    glow: ['#job'],
    target: (g) => (g.jobs.taxi ? { x: g.jobs.taxi.dest.water[0], z: g.jobs.taxi.dest.water[1] } : null),
    skipIf: (g) => !g.jobs.taxi, // (the pick-up was skipped)
    begin: (g, s) => { s.fares = g.jobs.stats.fares; },
    done: (g, s) => g.jobs.stats.fares > s.fares,
    back: (g, s) => !g.jobs.taxi && g.jobs.stats.fares === s.fares, // the fare was cancelled: back a step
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
  {
    title: 'Switch boats',
    text: `There are seventeen boats. ${k('V')} steps through them${IS_TOUCH ? ' (the boat button)' : ''}; the Boats panel (the boat in the toolbar) lists them all, in groups, and lets you take any of them out of the ${k('V')} rotation.`,
    glow: ['#topbar [data-panel="boats-menu"]'],
    begin: (g, s) => { s.type = g.player.type; },
    done: (g, s) => g.player.type !== s.type,
  },
  {
    title: 'A boat’s quirk',
    text: `Every boat has a trick on ${k('E')}. The skiff’s is a snap turn: get moving and tap ${k('E')} (steer to choose the side).`,
    glow: ['#prompt'],
    go: { label: '✦ Give me the skiff', run: (g) => g.setBoat('skiff') },
    begin: (g, s) => { s.n = g.abilities.snaps || 0; },
    done: (g, s) => (g.abilities.snaps || 0) > s.n,
  },
  {
    title: 'The big map and a pin',
    text: `${k('M')}${IS_TOUCH ? 'Tap the minimap' : ''} opens the big map: names, boats, the weather and a legend of what's about. Tap or click somewhere on the water to drop a pin.`,
    glow: ['#minimap'],
    done: (g) => !!g.mapPin,
  },
  {
    title: 'Autopilot to your pin',
    text: `Close the map and press ${k('P')}${IS_TOUCH ? 'the autopilot button' : ''}: the autopilot follows the yellow line to your pin and stops there. Steer yourself any time to take over.`,
    target: (g) => g.mapPin,
    skipIf: (g) => !g.mapPin, // (the pin step was skipped)
    begin: (g, s) => { s.n = g.pinArrivals || 0; },
    done: (g, s) => (g.pinArrivals || 0) > s.n,
    back: (g, s) => !g.mapPin && (g.pinArrivals || 0) === s.n, // the pin was cleared: drop another
  },
  {
    title: 'Follow a lion clue',
    text: 'Stone lions hide all over every world: finding them is the heart of the game. The gold ring on the minimap is a clue; the lion is somewhere inside it. Find it. (Practice lions here don’t count toward your collection.)',
    glow: ['#lion-badge'],
    begin: (g, s) => {
      s.n = g.lions.practiceFinds || 0;
      const l = easyLion(g);
      if (l) g.lions.lead = { id: l.id, x: l.x + 25, z: l.z - 20, r: 90, kind: 'area', label: 'A lion (the voyage’s clue)' };
    },
    target: (g) => (g.lions.lead ? { x: g.lions.lead.x, z: g.lions.lead.z } : null),
    none: 'No lion close by: try the button.',
    go: { label: '✦ Take me near one', run: (g) => { const l = easyLion(g); if (l) { g.teleportNear(l.x + 60, l.z); g.lions.lead = { id: l.id, x: l.x + 25, z: l.z - 20, r: 90, kind: 'area', label: 'A lion (the voyage’s clue)' }; } } },
    done: (g, s) => (g.lions.practiceFinds || 0) > s.n,
  },
  {
    title: 'Take to the air',
    text: `Two of the boats fly: the seaplane and the sea helicopter (Flying, in the Boats panel). The helicopter lifts straight up with ${k('E')}; the seaplane needs a run of water at speed first.`,
    go: { label: '✦ Give me the helicopter', run: (g) => g.setBoat('heli') },
    done: (g) => flying(g),
  },
  {
    title: 'An air job',
    text: 'The coloured beams in the sky are air jobs: a sea rescue (helicopter only), an air taxi, a ring race and aerial photos. Fly to one to start it.',
    target: (g) => nearest(g, g.airJobs.offers),
    none: 'Get airborne and the air jobs will appear.',
    done: (g) => !!g.airJobs.job,
  },
  {
    title: 'Town work',
    text: `Each town has its own job, at its own hours, from a job board on the water (a lantern post). ${k('E')} lands; ${k('V')} back to a boat; then pull up to the board.`,
    target: (g) => g.townJobs.board,
    none: 'No town close by: try the button.',
    go: { label: '✦ Take me to the town', run: (g) => { if (g.airJobs.job) g.airJobs.cancel(); g.setBoat('runabout'); g.teleport('paintedVillage'); } },
    done: (g) => !!g.townJobs.board && !flying(g) && Math.hypot(g.townJobs.board.x - g.player.x, g.townJobs.board.z - g.player.z) < 25,
  },
  {
    // (only a look at the panel: opening a world from the practice one would share the wrong world)
    title: 'Sail together',
    text: `Friends on the same seed sail the same world. The <b>two sails</b> in the toolbar open Worlds: choose a name, then open your world for others to join, or join one that’s open. You see each other’s boats, bump when you meet, and chat${IS_TOUCH ? ' with the 💬 button' : ` with ${k('Enter')}`}. Open the panel to have a look.`,
    glow: ['#tb-worlds'],
    done: (g) => !document.getElementById('worlds-menu').classList.contains('hidden') || g.mp.want,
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

  /** in the voyage's practice world, with the voyage under way */
  get inTourWorld() {
    const t = readTour();
    return !!(t && !t.done && getSeed() === TOUR_SEED);
  }

  /** at the start of a visit: carry on the voyage, settle up after it, or offer it to someone new */
  boot() {
    const t = readTour(), here = getSeed();
    if (t && t.done) {
      writeTour(null);
      this.g.ui.toast(`🎉 Your own world! ${t.carry > 0 ? `€${Math.round(t.carry)} from the voyage is in your purse. ` : ''}Everything else is under ⌨ Controls, and the toolbar up top`, 6000);
      return;
    }
    if (t && here === TOUR_SEED) { this._resume(t.step || 0); return; }
    if (t) writeTour(null); // went off to another world mid-voyage: that's the end of it
    if (!this.seen) this.offer();
  }

  /** the welcome card: the guided voyage, or straight to your own world */
  offer() {
    this.active = true;
    this.i = -1;
    this._card('Welcome aboard!', `A guided first voyage? ${STEPS.length} short steps in a practice world: driving, a fare, a postcard, fishing, the boats, the map, a lion, flying, work in the towns and sailing with friends. Skip any step; when it's done you sail on in your own world.`,
      '<button data-t="start" class="primary">Start the voyage</button><button data-t="no">Skip to my world</button>');
  }

  /** off to the practice world (the page reloads there and boot() picks the voyage up) */
  start() {
    if (this.g.autopilot.enabled) this.g.action('autopilot');
    const here = getSeed();
    const t = readTour();
    const home = here === TOUR_SEED ? (t && t.home) ?? here : here;
    writeTour({ home, step: 0, from: this.g.jobs.earned || 0 });
    if (here === TOUR_SEED) { this._resume(0); return; }
    this.g.ui.toast('⛵ Off to the practice world…', 2000);
    setTimeout(() => this.g.goToSeed(TOUR_SEED), 600);
  }

  _resume(step) {
    this.active = true;
    this.i = step - 1;
    this.g.ui.toast('⛵ The guided voyage: a practice world. Lions here don’t count; money does', 3500);
    this._next();
  }

  end(finished) {
    this._mark();
    this.active = false;
    this.i = -1;
    this.card.classList.add('hidden');
    this.arrow.classList.add('hidden');
    this._glow([]);
    const t = readTour();
    if (!t) return; // ("Skip to my world" from the welcome card: you're there already)
    // (the purse is the same in every world, so what you earned here simply comes with you)
    const carry = Math.max(0, (this.g.jobs.earned || 0) - (t.from || 0));
    writeTour({ done: true, home: t.home, carry });
    this.g.ui.toast(finished ? '🎉 Voyage done! Now to your own world…' : '⛵ To your own world…', 2200);
    setTimeout(() => this.g.goToSeed(t.home), 900);
  }

  _next() {
    this.i++;
    if (this.i >= STEPS.length) return this.end(true);
    this._enter();
  }

  _enter() {
    const s = STEPS[this.i];
    if (s.skipIf && s.skipIf(this.g)) return this._next(); // it follows on from a step that was skipped
    const t = readTour();
    if (t && !t.done) writeTour({ ...t, step: this.i });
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
      `${go}<button data-t="skip">Skip step</button><button data-t="end">End the voyage</button>`);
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
    if (s.back && s.back(g, this.state)) { this.i -= 2; return this._next(); }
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
