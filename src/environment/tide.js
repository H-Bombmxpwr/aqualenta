// Tides. The lagoon rises and falls about every 12.4 hours; a storm piles a
// surge on top, and a storm at high water is acqua alta: the water comes over
// the fondamenta (they sit 0.8 m up). At high water some low bridges are too
// low for the taller boats to get under; at low water the narrow rii get
// shallow and the heavy boats scrape along.
//
// TIDE.h is the water level (m) everything afloat adds to its height.
import { toGrid, toWorld, edgeOn, S, sdfWorld } from '../world/layout.js';
import { bridgeOnEdge } from '../world/cell/plan.js';

export const TIDE = { h: 0 };
export const TIDE_MODES = ['auto', 'low', 'high', 'alta'];
const FIXED = { low: -0.4, high: 0.42, alta: 1.0 };
const ALTA = 0.85; // over the fondamenta from here up

// how tall each boat stands above the water (m): roof, mast or the gondola's ferro
export const AIR_DRAFT = {
  skiff: 1.0, dinghy: 1.1, runabout: 1.3, speedboat: 1.5, gondola: 1.6, taxi: 2.45, topo: 2.7,
  police: 2.95, ambulance: 2.95, vaporetto: 3.6, sailboat: 9, fanboat: 2.6,
  hydrofoil: 1.9, fireboat: 5.4, duck: 3.2, seaplane: 3.7, minisub: 1.9, tourist: 3.5,
};
// boats that draw enough water to scrape in a narrow rio at low tide
const DEEP = { topo: 1, vaporetto: 1, police: 1, ambulance: 1, taxi: 1, fireboat: 1 };

/** the bridge whose deck is over (x, z), or null (for echoes and shelter from the rain) */
export function bridgeOver(x, z) {
  const [gx, gz] = toGrid(x, z);
  const ci = Math.floor(gx / S), cj = Math.floor(gz / S);
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++)
      for (const axis of [0, 1]) {
        const i = ci + a, j = cj + b;
        if (!edgeOn(axis, i, j)) continue;
        const br = bridgeOnEdge(axis, i, j);
        if (!br) continue;
        const across = axis === 0 ? gx - br.line : gz - br.line;
        const along = axis === 0 ? gz - br.along : gx - br.along;
        if (Math.abs(across) <= br.hw + 1 && Math.abs(along) <= br.bw / 2) return br;
      }
  return null;
}

export class Tide {
  constructor() {
    this.mode = 'auto';
    this.h = 0;
    this.wasAlta = false;
  }

  setMode(m) {
    this.mode = TIDE_MODES.includes(m) ? m : 'auto';
  }

  /** where the water wants to be */
  target(hour, lv) {
    if (this.mode !== 'auto') return FIXED[this.mode];
    const astro = 0.34 * Math.sin((2 * Math.PI * (hour - 3)) / 12.4);
    const surge = 0.62 * (lv ? lv.storm : 0) + 0.18 * (lv ? lv.rain : 0);
    return astro + surge;
  }

  snap(hour, lv) {
    this.h = TIDE.h = this.target(hour, lv);
  }

  /** returns 'alta' as acqua alta arrives, 'over' as it goes */
  update(dt, hour, lv) {
    const t = this.target(hour, lv);
    // the water moves slowly, but a menu pick should show within a few seconds
    const rate = this.mode === 'auto' ? 0.02 : 0.35;
    this.h += Math.max(-rate * dt, Math.min(rate * dt, t - this.h));
    TIDE.h = this.h;
    const alta = this.h > ALTA;
    let ev = null;
    if (alta && !this.wasAlta) ev = 'alta';
    else if (!alta && this.wasAlta && this.h < ALTA - 0.1) ev = 'over';
    if (ev) this.wasAlta = alta;
    return ev;
  }

  label() {
    const h = this.h;
    const name = h > ALTA ? 'acqua alta' : h > 0.2 ? 'high water' : h < -0.2 ? 'low water' : 'mid tide';
    return `Tide ${h >= 0 ? '+' : '−'}${Math.abs(h).toFixed(2)} m · ${name}`;
  }

  /**
   * Keep boat p out from under bridges it can't clear at this tide. Only the
   * tide decides it: a boat that never fitted (the sailboat's mast) is left
   * alone as before. Returns true when it was stopped.
   */
  bridges(p) {
    if (this.h < 0.1 || p.lift > 1.5 || p.submerged) return false; // (flying, up on land, or under water)
    const air = AIR_DRAFT[p.type];
    if (!air) return false;
    const [gx, gz] = toGrid(p.x, p.z);
    const ci = Math.floor(gx / S), cj = Math.floor(gz / S);
    const half = (p.spec ? p.spec.length : 6) / 2;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const axis of [0, 1]) {
          const i = ci + a, j = cj + b;
          if (!edgeOn(axis, i, j)) continue;
          const br = bridgeOnEdge(axis, i, j);
          if (!br || air <= br.clear - this.h || air > br.clear) continue;
          // in grid space: across = distance across the canal, along = along it from the bridge
          const across = axis === 0 ? gx - br.line : gz - br.line;
          const along = axis === 0 ? gz - br.along : gx - br.along;
          const reach = br.bw / 2 + half * 0.9;
          if (Math.abs(across) > br.hw + 1 || Math.abs(along) > reach) continue;
          // back out the way it came, and stop
          const side = Math.sign(along) || 1;
          const out = side * reach;
          const ng = axis === 0 ? [gx, br.along + out] : [br.along + out, gz];
          const [x, z] = toWorld(ng[0], ng[1]);
          p.x = x; p.z = z;
          const dx = axis === 0 ? 0 : 1, dz = axis === 0 ? 1 : 0;
          const vAlong = p.vx * dx + p.vz * dz;
          if (vAlong * side < 0) { p.vx -= vAlong * dx * 1.2; p.vz -= vAlong * dz * 1.2; }
          return true;
        }
    return false;
  }

  /** scraping bottom: a deep boat in a narrow rio at low water */
  shallow(p, hw) {
    return this.h < -0.2 && DEEP[p.type] && hw < 4.5 && sdfWorld(p.x, p.z) < 4.5 && !(p.lift > 0.5);
  }
}
