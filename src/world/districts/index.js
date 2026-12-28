// The city's five districts: which one a block is in, its name, and where its landmark stands. Pure functions of the
// seed. A district only changes how a block looks (each one's own file says how): never where a canal, a quay, a bridge
// or a mooring is, so everything placed in the city stays where it was.
import { hash, getSeed } from '../../core/rng.js';
import { slab } from '../layout.js';
import { regionStyle } from '../regions/index.js';
import { grandPiazzaAt, campoSide, fondamenta } from '../cell/plan.js';
import merchants from './merchants.js';
import dyers from './dyers.js';
import oldQuarter from './oldQuarter.js';
import gardens from './gardens.js';
import lanterns from './lanterns.js';

export const DISTRICTS = [merchants, dyers, oldQuarter, gardens, lanterns];
export const PITCH = 10; // cells from the middle of one district to the next, about 700 m
const DEEP = 14; // m: the deepest a block's houses go (cell.js)

// invented names: a word for a part of town, and two or three syllables that are nowhere real
const PART = ['Contrada', 'Borgo', 'Rione', 'Quartiere', 'Corte'];
const SY1 = ['Ca', 'Sa', 'Mo', 'Ve', 'Ri', 'Lo', 'To', 'Ba', 'Fe', 'Ne', 'Pa', 'Di', 'Ro', 'Ga', 'Se', 'Ar'];
const SY2 = ['re', 'no', 'le', 'vi', 'sco', 'ri', 'na', 'tel', 'lan', 'go', 'ber', 'mi', 'den', 'sar'];
const SY3 = ['', '', 'na', 'lo', 'ra', 'ta', 'sia', 'ne'];
function nameOf(I, J) {
  const h = (k) => hash(I, J * 13 + k, 9971), of = (list, k) => list[Math.floor(h(k) * list.length)];
  return `${of(PART, 4)} ${of(SY1, 1)}${of(SY2, 2)}${of(SY3, 3)}`;
}

let seed = null;
const sites = new Map(), cells = new Map();
/** the district with its middle in square I, J of the wide grid: { I, J, ci, cj (that middle), K (its look), name } */
export function districtSite(I, J) {
  if (seed !== getSeed()) { seed = getSeed(); sites.clear(); cells.clear(); }
  const key = `${I},${J}`;
  let d = sites.get(key);
  if (!d) {
    const at = (n, k) => Math.round((n + 0.5 + (hash(I, J, k) - 0.5) * 0.5) * PITCH);
    // (I + 2J: every district has the other four round it, and never its own kind next door)
    const n = ((I + 2 * J + Math.floor(hash(0, 0, 9974) * 5)) % 5 + 5) % 5;
    sites.set(key, d = { I, J, ci: at(I, 9972), cj: at(J, 9973), K: DISTRICTS[n], name: nameOf(I, J) });
  }
  return d;
}

/** the district of block ci, cj (a town's blocks have their own look instead: regionStyle) */
export function districtAt(ci, cj) {
  const key = `${ci},${cj}`;
  if (seed === getSeed() && cells.has(key)) return cells.get(key);
  const I = Math.floor(ci / PITCH), J = Math.floor(cj / PITCH);
  let best = null, bd = Infinity;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const d = districtSite(I + a, J + b), q = Math.hypot(ci - d.ci, cj - d.cj) + hash(ci, cj, 9975) * 0.9; // (a ragged edge)
    if (q < bd) { bd = q; best = d; }
  }
  if (cells.size > 20000) cells.clear();
  cells.set(key, best);
  return best;
}

/** the block a district's landmark stands in, as near its middle as there's room behind the houses: [ci, cj], or null */
export function landmarkCell(d) {
  if (d.at !== undefined) return d.at;
  for (let r = 0; r <= 4; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
    if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue;
    const ci = d.ci + a, cj = d.cj + b, s = slab(ci, cj);
    if (!s || regionStyle(ci, cj) || districtAt(ci, cj) !== d) continue;
    if (hash(ci, cj, 5000) < 0.36 || grandPiazzaAt(ci, cj) || campoSide(ci, cj) >= 0) continue; // (something else stands here: cell/interior.js)
    const f = (k) => fondamenta(ci, cj, k) + DEEP;
    if (s.x1 - s.x0 - f(0) - f(1) > 13 && s.z1 - s.z0 - f(2) - f(3) > 13) return (d.at = [ci, cj]);
  }
  return (d.at = null);
}
export const isLandmark = (d, ci, cj) => { const at = landmarkCell(d); return !!at && at[0] === ci && at[1] === cj; };
