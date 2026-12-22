// User settings + graphics quality presets, persisted in localStorage.

export const IS_TOUCH = typeof window !== 'undefined' &&
  (('ontouchstart' in window) || navigator.maxTouchPoints > 0) &&
  window.matchMedia('(pointer: coarse)').matches;

const DPR = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

export const QUALITY_PRESETS = [
  { name: 'Low', radius: 3, shadows: false, shadowSize: 0, reflections: false, reflScale: 0, pixelRatio: Math.min(DPR, 1), traffic: 8, walkers: 12, detail: 0, fogFar: 230 },
  { name: 'Medium', radius: 4, shadows: true, shadowSize: 1024, reflections: true, reflScale: 0.35, pixelRatio: Math.min(DPR, 1.5), traffic: 12, walkers: 26, detail: 1, fogFar: 300 },
  { name: 'High', radius: 6, shadows: true, shadowSize: 2048, reflections: true, reflScale: 0.5, pixelRatio: Math.min(DPR, 2), traffic: 22, walkers: 45, detail: 2, fogFar: 430 },
  // for fast machines: the same detail, seen much further, with sharper shadows and reflections
  { name: 'Ultra', radius: 8, shadows: true, shadowSize: 4096, reflections: true, reflScale: 0.7, pixelRatio: Math.min(DPR, 2), traffic: 26, walkers: 55, detail: 2, fogFar: 600 },
];

export const CAMERA_MODES = ['chase', 'cockpit', 'cinematic'];
export const CAMERA_NAMES = { chase: 'Chase', cockpit: 'Cockpit', cinematic: 'Cinematic' };

const KEY = 'acqua-lenta-settings-v1';

const defaults = {
  quality: IS_TOUCH ? 0 : 2,
  master: 0.8,
  engine: 0.7,
  ambience: 0.8,
  music: 0.45,
  musicOn: true, // the background playlist (Settings: Music on/off)
  camera: 'chase',
  units: 'kn',
  boat: 'dinghy',
  favBoat: 'speedboat', // the R key's saved boat
  minimap: true,
  spray: 0.5,
  reflect: 0.5, // water reflections 0..1
  timeMode: 'cycle', // cycle | day | golden | night
  weather: 'auto',
  tide: 'auto', // auto | clear | rain | fog | storm
  dayMinutes: 30, // real minutes per full day when cycling
  radio: true, // Radio Venezia and the gondoliers' / taxis' calls
  autoQuality: true, // step graphics down when the frame rate sags
  musicStyle: 'adaptive', // adaptive (the synthesized score) | playlist
};

export const settings = { ...defaults };

try {
  Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}'));
} catch {
  /* ignore corrupt settings */
}
// Auto quality used to save the level it stepped down to, and never stepped back
// up, so one slow patch left the city on Low for good (no shadows or reflections
// under the boats). Its drops are for this visit only now; anyone who never
// picked a level themselves goes back to the default once.
if (!settings.qualityPicked && settings.quality < defaults.quality) settings.quality = defaults.quality;
/** this visit only: the level auto quality has stepped down to (null: none) */
export const session = { qualityCap: null };

// every visit starts in the dinghy with the chase camera (V / C to change)
settings.boat = 'dinghy';
settings.camera = 'chase';

export function saveSettings() {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* storage may be unavailable (private mode) */
  }
}

/** the graphics level in use: your pick, unless auto quality has eased it down for now */
export function qualityLevel() {
  return session.qualityCap == null ? settings.quality : Math.min(settings.quality, session.qualityCap);
}

export function preset() {
  return QUALITY_PRESETS[qualityLevel()] || QUALITY_PRESETS[1];
}
