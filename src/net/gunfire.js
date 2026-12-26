// The walled shipyard's gun (attractions/giantGuns.js) in a shared world. The gunner's game says what a ball struck: it's
// the one that sees both the ball and the boat. The player whose boat it was sinks it, tells everyone, and starts again
// outside the shipyard's water gate; hearing that, the gunner's paid. Three messages, passed on by the server (mp.js):
//   shot  [yaw, elevation], to everyone: the ball, for them to watch
//   hit   to the one struck
//   sunk  by whom, to everyone: the boat goes down on their screens too, and the gunner has their money
import { regionSpots } from '../world/regions/index.js';
import { openWater, toGrid, toWorld } from '../attractions/game.js';
import { PLANES } from '../boats/jet.js';

const PRIZE = 200; // €
const RANGE = 400; // m: no ball goes further
const GONE = 3.6; // s from the hit till you start again
const CLAIM = 5; // s the gunner waits to hear that it sank

/** how far down a boat struck t s ago is, 0 .. 1 */
export const sunkBy = (t) => Math.max(0, Math.min(1, t / (GONE - 0.3)));

export class Gunfire {
  constructor(g) {
    this.g = g;
    this.sinking = null; // your boat going down: { t, x, z }
    this.hits = new Map(); // the boats you've struck, till their players answer: id -> when (s)
  }

  shot(yaw, el) { this.g.mp.gun({ op: 'shot', at: [yaw, el] }); }

  /** the other player whose boat a ball at (x, z), y over the water, has gone into, if any */
  struck(x, y, z) {
    if (!this.g.mp.on) return null;
    for (const r of this.g.mp.others.values()) {
      const B = r.boat, last = r.snaps[r.snaps.length - 1];
      if (!last || r.sunkAt != null || r.hidden || r.lift > 3 || last.flags & 1) continue; // (flags & 1: dived)
      const dx = x - r.x, dz = z - r.z, s = Math.sin(r.heading), c = Math.cos(r.heading), along = Math.max(0, Math.abs(dx * s + dz * c) - B.segHalf);
      if (y < r.lift + 1.6 + B.L * 0.06 && Math.hypot(along, dx * c - dz * s) < B.radius + 0.3) return r;
    }
    return null;
  }

  hit(r) {
    this.hits.set(r.id, performance.now() / 1000);
    this.g.mp.gun({ op: 'hit', to: r.id });
  }

  msg(m) {
    const g = this.g, r = g.mp.others.get(m.from);
    if (!r) return;
    const gun = g.attractions.shown.get(r.fx), at = gun?.K.id === 'giantGuns' ? r.fx.fx.t : null; // (only from somebody serving it)
    if (m.op === 'shot' && at) {
      for (const A of g.attractions.near.values()) if (A.K === gun.K && Math.hypot(A.place.gx - at[1], A.place.gz - at[3]) < 20) A.scenery.shot(...m.at);
    } else if (m.op === 'hit' && at && Math.hypot(g.player.x - at[1], g.player.z - at[3]) < RANGE) this._sink(r);
    else if (m.op === 'sunk') {
      const now = performance.now() / 1000, when = this.hits.get(r.id);
      r.sunkAt = now;
      g.audio.splash(0, r);
      if (m.by !== g.mp.id || when == null) return;
      this.hits.delete(r.id);
      if (now - when > CLAIM) return;
      g.jobs.earn(PRIZE);
      g.audio.chime(3);
      g.ui.toast(`You sank ${r.nick}! +€${PRIZE}`, 3000);
    }
  }

  /** your boat's been hit (not in a race, a scene, a game or the air, nor twice) */
  _sink(r) {
    const g = this.g, p = g.player;
    if (!g.started || this.sinking || g.cutscene || g.attractions.on || g.trials.active || g.race.pending || p.submerged || p.lift > 3 || PLANES.includes(p.type)) return;
    this.sinking = { t: 0, x: p.x, z: p.z };
    if (g.autopilot.enabled) { g.autopilot.disable(); g.ui.setAutopilot(false); }
    g.mp.gun({ op: 'sunk', by: r.id });
    g.audio.bump(3, p); g.audio.splash(0, p);
    g.spray.burst(p.x, p.z, 0, 0, 5);
    g.rig.addShake(1);
    g.ui.toast(`${r.nick} hit you with the giant’s gun: she’s going down!`, 3400);
  }

  update(dt) {
    const S = this.sinking, g = this.g, p = g.player;
    if (!S) return;
    S.t += dt;
    p.foundering = sunkBy(S.t);
    if (Math.hypot(p.x - S.x, p.z - S.z) > 80) return this.clear(); // (you teleported away meanwhile)
    if (S.t < GONE) return;
    this.clear();
    const reg = regionSpots('arsenale', ...toGrid(p.x, p.z), 1)[0];
    if (!reg) return;
    const front = reg.K.spots(reg)[0], [fx, fz] = toWorld(...front.g), [lx, lz] = toWorld(...front.look); // (the first: outside the water gate)
    const at = openWater(fx, fz, Math.max(6, p.spec.halfBeam * 2.5));
    g._jumpTo(at.x, at.z, Math.atan2(lx - at.x, lz - at.z));
    g.ui.toast('A new boat, outside the shipyard’s gate', 3000);
  }

  clear() { this.sinking = null; this.g.player.foundering = 0; }
}
