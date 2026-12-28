// First-run hints in the prompt pill: what a new thing is for, the first time you come near it, and one untried shortcut
// at a time until the player has used each of them. Progress is remembered between visits.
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

// and what a thing on the maps is for, said once, the first time you come near one (by its marker's kind)
const MET = {
  bottle: 'A bottle adrift: sail over it to read the note inside',
  view: 'The ring on the water is a view: stop in it for a postcard',
  dock: 'Crates waiting: stop at the dock to deliver them for money',
  play: 'The gold ring: stop in it to play what this place is known for',
  'town-board': 'A job board: stop beside it for the town’s own work',
  fire: 'A house on fire: the fireboat’s water cannon puts it out',
};
const MET_R = 90; // m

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
    if (this.seen.has(id) || !(id in MET || HINTS.some((h) => h.id === id))) return;
    this.seen.add(id);
    try { localStorage.setItem(KEY, JSON.stringify([...this.seen])); } catch { /* private mode */ }
    if (this.cur && this.cur.id === id) { this.cur = null; this.t = 0; }
  }

  /** the hint to show now, or null. markers(): what's on the maps; at: the boat */
  update(dt, markers, at) {
    this.t += dt;
    if (this.cur) {
      if (this.t < SHOW) return this.cur;
      if (this.cur.id in MET) this.done(this.cur.id);
      this.cur = null;
      this.t = 0;
    }
    if (this.t < 2) return null;
    // (looked for once a second: the list of markers is made up afresh each time)
    if ((this.metT = (this.metT || 0) - dt) <= 0 && this.seen.size < HINTS.length + Object.keys(MET).length) {
      this.metT = 1;
      const m = markers().find((q) => MET[q.kind] && !this.seen.has(q.kind) && Math.hypot(q.x - at.x, q.z - at.z) < MET_R);
      if (m) { this.t = 0; return (this.cur = { id: m.kind, text: MET[m.kind] }); }
    }
    if (this.t < GAP) return null;
    const left = HINTS.filter((h) => !this.seen.has(h.id));
    if (!left.length) return null;
    this.cur = left[this.order++ % left.length];
    this.t = 0;
    return this.cur;
  }
}
