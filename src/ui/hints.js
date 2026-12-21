// First-run hints: one untried shortcut at a time in the prompt pill, until the
// player has used each of them. Progress is remembered between visits.
import { IS_TOUCH } from '../core/settings.js';

const KEY = 'acqua-lenta-hints-v1';
const k = (key) => `<kbd>${key}</kbd> `;

// id is marked done by Hints.done(id); action makes the pill clickable
const ic = (i) => `<svg class="ic"><use href="#i-${i}"/></svg>`;
const HINTS = IS_TOUCH
  ? [
    { id: 'drive', text: 'Drag the left stick to drive and steer' },
    { id: 'boost', text: 'Hold Boost for a burst of speed' },
    { id: 'camera', text: `Tap ${ic('spyglass')} to change the camera`, action: 'camera' },
    { id: 'autopilot', text: `Tap ${ic('wheel')} to let the boat drive itself`, action: 'autopilot' },
    { id: 'menu', text: `Tap ${ic('gear')} for boats, trials and teleports`, action: 'menu' },
    { id: 'map', text: 'Tap the minimap for the big map', action: 'map' },
  ]
  : [
    { id: 'drive', text: `${k('W')}${k('A')}${k('S')}${k('D')}drive and steer` },
    { id: 'boost', text: `${k('Shift')}boost` },
    { id: 'camera', text: `${k('C')}change camera`, action: 'camera' },
    { id: 'cycleBoat', text: `${k('V')}change boat`, action: 'cycleBoat' },
    { id: 'autopilot', text: `${k('P')}autopilot`, action: 'autopilot' },
    { id: 'trial', text: `${k('T')}start a speed trial`, action: 'trial' },
    { id: 'minimap', text: `${k('N')}minimap: the markers are things to do`, action: 'minimap' },
    { id: 'map', text: `${k('M')}open the big map`, action: 'map' },
    { id: 'menu', text: `${k('Esc')}menu: teleports, seeds, settings`, action: 'menu' },
  ];

const SHOW = 7; // seconds a hint stays up
const GAP = 9; // quiet seconds between hints

export class Hints {
  constructor() {
    try { this.seen = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { this.seen = new Set(); }
    this.t = GAP - 2; // first hint shortly after starting
    this.cur = null;
    this.order = 0;
  }

  done(id) {
    if (this.seen.has(id) || !HINTS.some((h) => h.id === id)) return;
    this.seen.add(id);
    try { localStorage.setItem(KEY, JSON.stringify([...this.seen])); } catch { /* private mode */ }
    if (this.cur && this.cur.id === id) { this.cur = null; this.t = 0; }
  }

  /** the hint to show now, or null */
  update(dt) {
    this.t += dt;
    if (this.cur) {
      if (this.t < SHOW) return this.cur;
      this.cur = null;
      this.t = 0;
    }
    if (this.t < GAP) return null;
    const left = HINTS.filter((h) => !this.seen.has(h.id));
    if (!left.length) return null;
    this.cur = left[this.order++ % left.length];
    this.t = 0;
    return this.cur;
  }
}
