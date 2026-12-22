// The lagoon breeze: one wind for the whole world. `from` is the heading the
// wind blows from, in the boat heading convention (forward = (sin h, cos h)).
// The sailboat's wind panel lets the player turn it and change its strength.
export const WIND_LEVELS = [
  { name: 'Calm', k: 0.35, kn: 4 },
  { name: 'Light air', k: 0.65, kn: 8 },
  { name: 'Breeze', k: 1, kn: 12 },
  { name: 'Fresh', k: 1.35, kn: 18 },
  { name: 'Strong', k: 1.7, kn: 25 },
];

// a storm blows a gale, whatever the panel's set to (storm: 0..1, from the weather, set each frame by the game)
const GALE = { name: 'Gale', k: 2.3, kn: 40 };
export const wind = { from: 2.3, level: 2, storm: 0 };
/** the wind blowing now: the panel's level, or in a storm a gale (rising with it) */
export function windNow() {
  const L = WIND_LEVELS[wind.level];
  if (wind.storm < 0.35) return L;
  const f = Math.min(1, (wind.storm - 0.35) / 0.45);
  const k = Math.max(L.k, L.k + (GALE.k - L.k) * f);
  return f >= 1 ? GALE : { name: f > 0.5 ? 'Gale' : 'Near gale', k, kn: Math.round(Math.max(L.kn, L.kn + (GALE.kn - L.kn) * f)) };
}
export const windStrength = () => windNow().k;

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function turnWind(da) {
  wind.from = wrap(wind.from + da);
}
export function setWindFrom(a) {
  wind.from = wrap(a);
}
export function changeWind(d) {
  wind.level = Math.max(0, Math.min(WIND_LEVELS.length - 1, wind.level + d));
}

/** wind angle relative to a heading: + = coming over the right (starboard) side */
export function windRel(heading) {
  return wrap(wind.from - heading);
}

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** sail drive 0..1 by point of sail: none head to wind, best on a reach */
export function sailDrive(heading) {
  const a = Math.abs(windRel(heading));
  return Math.max(0.06, smooth(0.5, 1.2, a) * (1 - 0.22 * smooth(2.3, Math.PI, a)));
}

/** boom angle (rad, 0 = centreline) for a heading; ease 0..1 lets the sheet out */
export function boomAngle(heading, ease = 0) {
  const a = Math.abs(windRel(heading));
  return Math.max(0.12, Math.min(1.35, a * 0.5 - 0.15)) + ease * 0.35;
}
