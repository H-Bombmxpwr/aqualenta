// The city's bridges: white stone over the grand canals (some lined with shops), brick, iron railings or timber over
// the small ones. Where they stand and how high they arch is plan.js's say.
import { hash, rngFrom } from '../../core/rng.js';
import { col, shade } from '../meshbuilder.js';
import * as CD from '../cityDetail.js';
import { bridgeProfile, bridgePoint, coveredBridgeOn } from './plan.js';

/** look: its district's (districts/), which says what it's made of and hangs things on it; null in a region's town */
export function buildBridge(out, br, look, quality) {
  const b = out.plain;
  const N = br.major ? 22 : 16;
  const half = br.bw / 2;
  const h = hash(br.i, br.j, br.axis + 3006);
  // grand canals get white stone; smaller canals brick, iron railings or timber
  const kind = br.major ? 'stone' : look ? look.bridge : h < 0.6 ? 'brick' : h < 0.86 ? 'iron' : 'wood';
  const brick = col(kind === 'stone' ? '#e6e0d2' : kind === 'wood' ? '#6b4a30' : kind === 'iron' ? '#c9b8a0' : '#b06048');
  const under = shade(brick, 0.6);
  const top = col(kind === 'wood' ? '#8b6a44' : '#d8d0c0');
  const cap = col(kind === 'wood' ? '#5a3e28' : '#efe9dc');
  const P = (a, y, w) => {
    const g = bridgePoint(br, a, w);
    return [g[0], y, g[1]];
  };
  const wx = br.axis === 0 ? 0 : 1, wz = br.axis === 0 ? 1 : 0;
  for (let k = 0; k < N; k++) {
    const a0 = -br.hs + (2 * br.hs * k) / N, a1 = -br.hs + (2 * br.hs * (k + 1)) / N;
    const p0 = bridgeProfile(br, a0), p1 = bridgeProfile(br, a1);
    // deck: alternating treads read as steps (planks on timber bridges)
    b.quad(P(a0, p0.top, -half), P(a1, p1.top, -half), P(a1, p1.top, half), P(a0, p0.top, half), k % 2 ? shade(top, 0.86) : top, [0, 1, 0]);
    // sides, with faint brick courses
    const face = shade(brick, 0.95 + 0.07 * (k % 2));
    for (const sgn of [-1, 1]) {
      const n = [wx * sgn, 0, wz * sgn];
      b.quad(P(a0, p0.bot, sgn * half), P(a1, p1.bot, sgn * half), P(a1, p1.top, sgn * half), P(a0, p0.top, sgn * half), [under, under, face, face], n);
      // white Istrian stone trim round the arch
      if ((Math.abs(a0) < br.hw || Math.abs(a1) < br.hw) && kind !== 'wood') {
        const o = sgn * (half + 0.03);
        b.quad(P(a0, p0.bot, o), P(a1, p1.bot, o), P(a1, Math.min(p1.top, p1.bot + 0.32), o), P(a0, Math.min(p0.top, p0.bot + 0.32), o), col('#efe9dc'), n);
      }
      const pw = 0.22, ph = br.major ? 1.1 : 0.9;
      const inner = sgn * (half - pw);
      if (kind === 'iron' || kind === 'wood') {
        // railings: a top rail and uprights
        const rc = kind === 'iron' ? col('#2b2b2b') : cap;
        const rw = sgn * (half - 0.06);
        b.rod(P(a0, p0.top + 0.95, rw), P(a1, p1.top + 0.95, rw), kind === 'iron' ? 0.035 : 0.06, rc);
        b.rod(P(a0, p0.top, rw), P(a0, p0.top + 0.95, rw), kind === 'iron' ? 0.025 : 0.05, rc);
        if (kind === 'iron') b.rod(P(a0, p0.top + 0.12, rw), P(a1, p1.top + 0.12, rw), 0.025, rc);
        continue;
      }
      // parapet
      b.quad(P(a0, p0.top, sgn * half), P(a1, p1.top, sgn * half), P(a1, p1.top + ph, sgn * half), P(a0, p0.top + ph, sgn * half), face, n);
      b.quad(P(a0, p0.top, inner), P(a1, p1.top, inner), P(a1, p1.top + ph, inner), P(a0, p0.top + ph, inner), face, [-n[0], 0, -n[2]]);
      b.quad(P(a0, p0.top + ph, inner), P(a1, p1.top + ph, inner), P(a1, p1.top + ph, sgn * half), P(a0, p0.top + ph, sgn * half), cap, [0, 1, 0]);
    }
    // underside
    if (Math.abs(a0) < br.hw || Math.abs(a1) < br.hw)
      b.quad(P(a0, p0.bot, -half), P(a1, p1.bot, -half), P(a1, p1.bot, half), P(a0, p0.bot, half), under, [0, -1, 0]);
  }
  // (at(a, y, sgn): a m along it from its middle, y over the deck, on its left or right edge)
  if (look?.onBridge && quality > 0 && !br.major) look.onBridge(out, (a, y, sgn) => P(a, bridgeProfile(br, a).top + y, sgn * (half - 0.08)), br, rngFrom(br.i, br.j, br.axis, 9985));
  if (coveredBridgeOn(br)) CD.coveredBridge(b, br, bridgeProfile, bridgePoint);
}
