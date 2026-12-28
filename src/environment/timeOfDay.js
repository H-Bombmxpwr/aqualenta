// The clock: where the sun is at each hour and how the light looks for it.
// Everything is keyed on the sun's elevation, so midday, golden hour, dusk,
// blue hour and night blend smoothly into each other. Pure data and maths: the
// Atmosphere applies it to the sky, lights and fog.
import * as THREE from 'three';

export const SUNRISE = 6.5, SUNSET = 19.5;
/** the hour each fixed setting shows */
export const PRESET_HOURS = { day: 13, golden: 18.9, night: 0.5 };
export const TIME_MODES = ['cycle', 'day', 'golden', 'night'];

/** sun elevation (deg) and azimuth (deg) at hour h (0..24) */
export function sunAt(h) {
  const t = (h - SUNRISE) / (SUNSET - SUNRISE);
  // a 60° high summer sun by day; below the horizon it sinks to -30° at midnight
  const elev = t >= 0 && t <= 1 ? 60 * Math.sin(t * Math.PI) : -30 * Math.sin(((h < SUNRISE ? h + 24 - SUNSET : h - SUNSET) / (24 - (SUNSET - SUNRISE))) * Math.PI);
  const az = 90 + 180 * Math.min(1, Math.max(0, t)) + (t > 1 ? 30 : t < 0 ? -30 : 0); // east -> south -> west
  // a full moon: rises in the east at sunset, highest in the south at midnight, sets west at dawn
  const nf = ((h - SUNSET + 24) % 24) / (24 - (SUNSET - SUNRISE)); // 0..1 through the night
  const moonElev = nf <= 1 ? 50 * Math.sin(nf * Math.PI) - 4 : -10;
  const moonAz = 90 + 180 * Math.min(1, nf);
  return { elev, az, moonElev, moonAz };
}

// looks at a few sun elevations (deg), blended between
const KEYS = [
  { e: -18, sun: '#a8b8e8', sunI: 0.8, sky: '#4a5c8c', gnd: '#2c2a38', hemiI: 1.25, fog: '#1c2540', exp: 1.3, turb: 2, ray: 0.4, glow: 1 },
  { e: -6, sun: '#8c9cd0', sunI: 0.6, sky: '#5a6c98', gnd: '#36323e', hemiI: 1.15, fog: '#2c3552', exp: 1.2, turb: 3, ray: 0.8, glow: 0.9 },
  { e: 0, sun: '#ff8448', sunI: 1.1, sky: '#9a8aa8', gnd: '#6a5040', hemiI: 1.15, fog: '#b07c66', exp: 1.0, turb: 8, ray: 2.2, glow: 0.45 },
  { e: 9, sun: '#ffcf9a', sunI: 2.6, sky: '#c4d4e6', gnd: '#bd946a', hemiI: 1.95, fog: '#d9b48e', exp: 0.95, turb: 6.5, ray: 1.6, glow: 0.08 },
  { e: 25, sun: '#fff0dc', sunI: 2.9, sky: '#bcd4ee', gnd: '#b89e7e', hemiI: 2.15, fog: '#cfd8de', exp: 0.88, turb: 4, ray: 1.2, glow: 0 },
  { e: 60, sun: '#fff8ee', sunI: 3.0, sky: '#b4d0f0', gnd: '#b8a284', hemiI: 2.2, fog: '#c6d6e2', exp: 0.85, turb: 3, ray: 1.0, glow: 0 },
];
const cA = new THREE.Color(), cB = new THREE.Color();
function mixHex(a, b, t, out) {
  return out.copy(cA.set(a)).lerp(cB.set(b), t);
}

/**
 * The look at hour h: { elev, az, sun, sunI, sky, gnd, hemiI, fog, exp, turb,
 * ray, night } with colours as THREE.Color. night: 0 by day .. 1 when every
 * lamp is lit.
 */
export function lightAt(h, out = {}) {
  const { elev, az } = sunAt(h);
  let i = 0;
  while (i < KEYS.length - 2 && elev > KEYS[i + 1].e) i++;
  const A = KEYS[i], B = KEYS[i + 1];
  const t = Math.min(1, Math.max(0, (elev - A.e) / (B.e - A.e)));
  const L = (k) => A[k] + (B[k] - A[k]) * t;
  out.elev = elev; out.az = az;
  const m = sunAt(h);
  out.moonElev = m.moonElev; out.moonAz = m.moonAz;
  out.sun = mixHex(A.sun, B.sun, t, out.sun || new THREE.Color());
  out.sky = mixHex(A.sky, B.sky, t, out.sky || new THREE.Color());
  out.gnd = mixHex(A.gnd, B.gnd, t, out.gnd || new THREE.Color());
  out.fog = mixHex(A.fog, B.fog, t, out.fog || new THREE.Color());
  out.sunI = L('sunI'); out.hemiI = L('hemiI'); out.exp = L('exp'); out.turb = L('turb'); out.ray = L('ray');
  out.night = L('glow');
  return out;
}

/** "18:54" */
export function fmtClock(h) {
  const hh = Math.floor(((h % 24) + 24) % 24), mm = Math.floor((h - Math.floor(h)) * 60);
  return `${hh < 10 ? '0' : ''}${hh}:${mm < 10 ? '0' : ''}${mm}`;
}
