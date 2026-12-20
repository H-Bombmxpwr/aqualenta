// The daily challenge: one Venice per calendar day (its seed comes from the
// date), the same boat for everyone, and two events on it: a time trial along
// a fixed course and a delivery run to a fixed quay. Best results and a streak
// of days played are kept on this device; a result link lets a friend race
// the same day against your times.

const STORE = 'acqua-lenta-daily-v1';
const BOATS = ['dinghy', 'runabout', 'skiff', 'speedboat', 'taxi', 'topo', 'police'];
export const DAILY_EVENTS = { sprint: 'Time trial', delivery: 'Delivery run' };
export const KNOCK_S = 5; // seconds added to a delivery for each hard knock

/** today's key in local time: YYYY-MM-DD */
export function dayKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function validKey(k) {
  return typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k) && !Number.isNaN(Date.parse(k));
}

function prevKey(k) {
  const [y, m, d] = k.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d - 1));
}

/** FNV-1a: a 32-bit hash of the text */
function hash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** a small seeded random generator (mulberry32) */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function dailySeed(key) { return hash(`acqua-lenta:${key}`); }
export function dailyBoat(key) { return BOATS[hash(`boat:${key}`) % BOATS.length]; }

export function prettyDay(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

/** a friend's results in a link: ?daily=KEY&beat=sprint.34.2~delivery.81.0 */
export function encodeBeat(best) {
  return Object.entries(best).filter(([k, v]) => DAILY_EVENTS[k] && v > 0).map(([k, v]) => `${k}.${v.toFixed(1)}`).join('~');
}
export function decodeBeat(s) {
  const out = {};
  for (const part of String(s || '').split('~')) {
    const [k, v] = [part.slice(0, part.indexOf('.')), Number(part.slice(part.indexOf('.') + 1))];
    if (DAILY_EVENTS[k] && v > 0 && v < 36000) out[k] = v;
  }
  return out;
}

export class Daily {
  constructor() {
    try { this.data = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { this.data = {}; }
    this.data.best ||= {};
    this.data.streak ||= { last: null, n: 0 };
    this.friend = {}; // results from a link: { key, sprint, delivery }
  }

  _save() {
    // keep the last 60 days
    const keys = Object.keys(this.data.best).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - 60))) delete this.data.best[k];
    try { localStorage.setItem(STORE, JSON.stringify(this.data)); } catch { /* private mode */ }
  }

  best(key) { return this.data.best[key] || {}; }

  /** the streak as of today: days in a row with a daily finished (0 once a day is missed) */
  get streak() {
    const s = this.data.streak, today = dayKey();
    return s.last === today || s.last === prevKey(today) ? s.n : 0;
  }
  get playedToday() { return this.data.streak.last === dayKey(); }

  /** a finished event: returns { improved, best, streak, beatFriend } */
  record(key, event, score) {
    const b = (this.data.best[key] ||= {});
    const improved = !(b[event] > 0) || score < b[event];
    if (improved) b[event] = score;
    // the streak only counts today's challenge
    const today = dayKey(), s = this.data.streak;
    if (key === today && s.last !== today) {
      s.n = s.last === prevKey(today) ? s.n + 1 : 1;
      s.last = today;
    }
    this._save();
    const f = this.friend.key === key ? this.friend[event] : undefined;
    return { improved, best: b[event], streak: this.streak, beatFriend: f ? score < f : null, friend: f };
  }
}
