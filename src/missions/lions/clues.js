// Which lion you're after, and what you know of where it is. There's always one current lion, in one of three states:
// unknown, a circle on the maps, or a pin. A clue (a passenger's, a dock hand's, a bottle's, the radio's) draws the
// circle; the cartographer's chart sets the pin. The arrow up top points to either. Find it and the next one's turn
// comes; the logbook lets you pick another. Bronze first, the silver one when those are done; gold ones are luck.
import { hash } from '../../core/rng.js';
import { CORE, silverHow } from './places.js';

const CIRCLE_R = 260; // m: the light over the lion shows from 350 m, so by the time you're in the circle you see it
const QUIET_MS = 120000; // no clue for this long after a lion's found, or its arrow put away
const DIRS = ['north', 'north-west', 'west', 'south-west', 'south', 'south-east', 'east', 'north-east'];
const dirTo = (dx, dz) => DIRS[Math.round(((Math.atan2(dx, dz) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8];
/** "400 m", "2.3 km": how far, in words */
const far = (d) => (d >= 1500 ? `${(d / 1000).toFixed(1)} km` : `${Math.max(100, Math.round(d / 100) * 100)} m`);

/** what a chart costs: more with each one bought in this world (docs/play/activities.md has the sums) */
export const chartPrice = (bought) => 120 + 25 * bought;

/** Half of Lions (index.js), which has the lions themselves: `list`, `_got(l)`, `count`, `data`, `seedKey`, `_save()`.
 *  Saved per world: `data.charts[seed]` { lion id: 'rough' (its circle) | 'exact' (its pin) }, `data.bought[seed]` and
 *  `data.after[seed]`, the current lion's id */
export class LionClues {
  quietUntil = 0; // (performance.now)
  away = false; // the arrow put away with its ✕, until the next clue, chart or pick

  /** what's known in this world so far (after the seed changes) */
  _setupClues() {
    this.charts = this.data.charts[this.seedKey] ||= {};
    this.away = false;
  }

  /** the nearest lion whose turn it is: a bronze one still to find, or, those all found, the silver one */
  _nearest(px, pz, only = () => true) {
    const left = this.list.filter((l) => !this._got(l)), bronze = left.filter((l) => !l.gold);
    let best = null;
    for (const l of bronze.length ? bronze : left) {
      const d = Math.hypot(l.x - px, l.z - pz);
      if (only(l) && (!best || d < best.d)) best = { d, l };
    }
    return best && best.l;
  }

  /** the lion you're after (null: this world has none left for you). Once it's found, the next: one you already have
   *  a clue to before one you haven't, the nearest first */
  get current() {
    const after = this.data.after ||= {}, was = this.list.find((l) => l.id === after[this.seedKey]);
    if (was && !this._got(was)) return was;
    const { x, z } = this._pp || { x: 0, z: 0 };
    // (the very first: one any boat gets to, not up a column or ashore)
    const l = this._nearest(x, z, (q) => this.charts[q.id]) || (!this.count && this._nearest(x, z, (q) => !q.gold && !CORE[q.core].need)) || this._nearest(x, z);
    if (l) after[this.seedKey] = l.id; // (kept, not looked for again as you move: the next save writes it)
    return l;
  }

  /** go after this one instead (from the logbook) */
  pick(id) {
    const l = this.list.find((q) => q.id === id);
    if (!l || this._got(l)) return null;
    (this.data.after ||= {})[this.seedKey] = id;
    this.away = false;
    this._save();
    return l;
  }

  /** what's known of lion l: 'circle', 'pin' or null */
  known(l) { return { rough: 'circle', exact: 'pin' }[this.charts[l.id]] || null; }

  nameOf(l) { return l.gold ? 'The silver lion' : CORE[l.core].name; }

  /** where lion l is as far as you know: its pin, or its circle (up to half its radius off, the same each time) */
  _where(l) {
    if (this.known(l) === 'pin') return { x: l.x, z: l.z };
    const a = hash(l.x | 0, l.z | 0, 9120) * Math.PI * 2, o = hash(l.z | 0, l.x | 0, 9121) * CIRCLE_R * 0.55;
    return { x: l.x + Math.cos(a) * o, z: l.z + Math.sin(a) * o, r: CIRCLE_R };
  }

  /** what the arrow up top points to: { id, x, z, r?, pin, label }, or null (nothing known of it yet, or put away) */
  get lead() {
    const l = this.away ? null : this.current;
    return l && this.known(l) ? { id: l.id, ...this._where(l), pin: this.known(l) === 'pin', label: this.nameOf(l) } : null;
  }

  /** the lead, with how far off it is and which way (relative to the heading) */
  nav(px, pz, heading) {
    const L = this.lead;
    if (!L) return null;
    const dx = L.x - px, dz = L.z - pz, dist = Math.hypot(dx, dz);
    return { ...L, dist, bearing: Math.atan2(dx, dz) - heading, inside: !L.pin && dist < L.r };
  }

  /** put the arrow away: what you know stays on the maps */
  stopFollowing() {
    if (this.lead) this._quiet();
    this.away = true;
  }

  _quiet() { this.quietUntil = performance.now() + QUIET_MS; }

  // ---- clues, free: the circle ----
  /** would a clue tell you anything now? Not once you have a circle, nor just after a find */
  get clueOk() {
    const l = this.current;
    return !!l && !this.known(l) && performance.now() >= this.quietUntil;
  }

  /** a clue to the current lion: its circle is on the maps from now on. Returns what's said, or null */
  clue(px, pz) {
    if (!this.clueOk) return null;
    const l = this.current, how = l.gold ? silverHow(l.kind) : CORE[l.core].how;
    this.know(l, 'rough');
    const what = l.gold ? 'a silver lion' : 'a winged lion', d = far(Math.hypot(l.x - px, l.z - pz)), dir = dirTo(l.x - px, l.z - pz);
    const lines = [
      `I swear I saw ${what}, maybe ${d} ${dir} of here.`,
      `My grandmother always said ${what} watches the water, ${d} or so ${dir}.`,
      `Somewhere ${dir} of here, ${d} perhaps: ${what}.`,
    ];
    return { l, text: `${lines[Math.floor(Math.random() * lines.length)]} They say it’s ${how}.` };
  }

  /** the current lion is l, and this much is known of it: 'rough' (its circle) or 'exact' (its pin) */
  know(l, how) {
    this.charts[l.id] = how;
    this.pick(l.id);
  }

  // ---- the cartographer: the pin ----
  get bought() { return this.data.bought[this.seedKey] || 0; }
  get price() {
    const p = chartPrice(this.bought);
    return this.count >= 6 ? Math.round((p * 0.75) / 5) * 5 : p; // six lions: a quarter off
  }

  /** a chart to the current lion, paid for: its pin */
  chart() {
    const l = this.current;
    if (!l || this.known(l) === 'pin') return null;
    this.data.bought[this.seedKey] = this.bought + 1;
    this.know(l, 'exact');
    return l;
  }

  /** the current lion for the logbook: { id, name, how, known, far, dir, need } */
  get looking() {
    const l = this.current;
    if (!l) return null;
    const { x, z } = this._pp || { x: 0, z: 0 };
    return { id: l.id, name: this.nameOf(l), how: l.gold ? silverHow(l.kind) : CORE[l.core].how, known: this.known(l), far: far(Math.hypot(l.x - x, l.z - z)), dir: dirTo(l.x - x, l.z - z) };
  }

  /** map markers: a pin or a circle for each lion you know something of; and with nine lions, the minimap's rim
   *  points to the nearest one still to find */
  get markers() {
    const out = [];
    const near = this.count >= 9 && this._pp && this._nearest(this._pp.x, this._pp.z);
    if (near) out.push({ x: near.x, z: near.z, kind: 'lionArrow', gold: !!near.gold });
    for (const l of this.list) if (this.known(l) && !this._got(l)) out.push({ ...this._where(l), kind: this.known(l) === 'pin' ? 'lion' : 'lionArea', gold: !!l.gold });
    return out;
  }
}
