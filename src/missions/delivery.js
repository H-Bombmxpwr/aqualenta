// Deliveries: stop beside a loading dock (a pontoon with a cargo boat tied up)
// to take on crates, then carry them to a quay across the city. Bigger boats
// carry more crates but are only sent down canals wide enough for them; every
// hard knock on the way breaks a little of the load (and the pay).
import { toWorld } from '../world/layout.js';
import { sdfWorld } from '../world/layout.js';

// crates each boat can carry (none: no deliveries in it)
const CAPACITY = {
  skiff: 1, dinghy: 1, runabout: 2, speedboat: 1, taxi: 2, topo: 6, police: 1, ambulance: 1,
  gondola: 2, sailboat: 2, vaporetto: 8,
};
const KNOCK = 0.1; // share of the pay each hard knock breaks

export class Deliveries {
  constructor(jobs, hooks) {
    this.jobs = jobs; // shares the job panel, beam, markers and earnings
    this.ui = hooks.ui;
    this.audio = hooks.audio;
    this.job = null;
    this.docks = [];
    this.hold = 0;
    this.cool = new Map(); // dock id -> seconds before it has more cargo
  }

  capacity(player) {
    return CAPACITY[player.type] || 0;
  }

  /** loading docks with a cargo boat at them, in the built cells near the boat */
  refreshDocks(world, player) {
    this.docks = [];
    world.near(player.x, player.z, 6, (d, c) => {
      d.moored.forEach((mb, k) => {
        if (mb.type !== 'topo') return;
        const [x, z] = toWorld(mb.g[0], mb.g[1]);
        const [ax, az] = toWorld(mb.g[0] + mb.dir[0], mb.g[1] + mb.dir[1]);
        const l = Math.hypot(ax - x, az - z) || 1;
        let nx = -(az - z) / l, nz = (ax - x) / l;
        if (sdfWorld(x + nx * 4, z + nz * 4) < sdfWorld(x - nx * 4, z - nz * 4)) { nx = -nx; nz = -nz; }
        const off = 2.7 + player.beam * 0.5;
        this.docks.push({ id: `${c.ci},${c.cj},${k}`, x: x + nx * off, z: z + nz * off });
      });
    });
  }

  /** a quay 250-800 m away whose canal is wide enough for this boat */
  _pickDest(player, from) {
    const need = player.beam * 0.5 + 1.8;
    const cands = [];
    this.jobs._around(from.x, from.z, 12, (c) => {
      for (const s of c.stands) {
        if ((s.hw ?? 99) < need) continue;
        const d = Math.hypot(s.water[0] - from.x, s.water[1] - from.z);
        if (d > 250 && d < 800) cands.push([d, s]);
      }
    });
    if (!cands.length) return null;
    return cands[Math.floor(Math.random() * cands.length)];
  }

  _start(player, dock) {
    const n = this.capacity(player);
    const pick = this._pickDest(player, dock);
    if (!pick) { this.ui.toast('No orders for a boat this size right now'); this.cool.set(dock.id, 20); return; }
    const [dist, dest] = pick;
    const par = Math.round(dist * 1.85 / Math.max(4, player.vTop || 8) + 32);
    this.job = { dest, dist, crates: n, pay: Math.round(n * (5 + dist / 45)), broken: 0, t: 0, par };
    this.cool.set(dock.id, 90);
    this.audio.chime(2);
    this.ui.toast(`${n} crate${n > 1 ? 's' : ''} aboard for ${dest.name} (€${this.job.pay}). Mind the walls: knocks break the goods`, 3800);
    this.ui.jobShow();
  }

  /** a set run (the daily): crates already aboard, a given quay. Scored by time, plus KNOCK_S per knock */
  startFixed(player, dest, dist, extra = {}) {
    const n = Math.max(1, this.capacity(player));
    const par = Math.round(dist * 1.85 / Math.max(4, player.vTop || 8) + 32);
    this.job = { dest, dist, crates: n, pay: Math.round(n * (5 + dist / 45)), broken: 0, t: 0, par, knocks: 0, ...extra };
    this.ui.jobShow();
  }

  cancel(reason) {
    if (!this.job) return;
    this.job = null;
    this.ui.jobHide();
    this.jobs.beam.visible = false;
    if (reason) this.ui.toast(reason);
  }

  /** returns a prompt or null; bumped: a hard knock this frame */
  update(dt, player, enabled, bumped) {
    for (const [id, t] of this.cool) { if (t - dt <= 0) this.cool.delete(id); else this.cool.set(id, t - dt); }
    const cap = this.capacity(player);
    if (this.job) return this._carry(dt, player, bumped);
    if (!enabled || !cap || this.jobs.taxi || this.jobs.cargoRun) { this.hold = 0; return null; }
    // docks on the minimap; stop beside one to load up
    let near = null, nd = 1e9;
    for (const d of this.docks) {
      if (this.cool.has(d.id)) continue;
      this.jobs.markers.push({ x: d.x, z: d.z, kind: 'dock' });
      const dd = Math.hypot(d.x - player.x, d.z - player.z);
      if (dd < nd) { nd = dd; near = d; }
    }
    if (!near || nd > 6 + player.beam * 0.5) { this.hold = 0; return near && nd < 45 ? 'Loading dock: stop alongside for a delivery' : null; }
    if (player.speed > 1.2 || player.lift > 1) { this.hold = 0; return 'Loading dock: stop alongside for a delivery'; }
    this.hold += dt;
    if (this.hold > 1.2) { this.hold = 0; this._start(player, near); return null; }
    return `Loading ${cap} crate${cap > 1 ? 's' : ''}…`;
  }

  _carry(dt, player, bumped) {
    const j = this.job;
    j.t += dt;
    if (bumped) j.knocks = (j.knocks || 0) + 1;
    if (bumped && j.broken < j.crates) {
      j.broken = Math.min(j.crates, j.broken + KNOCK * j.crates);
      if (!j.daily && j.broken >= j.crates - 1e-6) {
        // nothing left worth delivering: the job's off
        this.cancel('Every crate is smashed: the delivery is off. Pick up another at a loading dock');
        return;
      }
      this.ui.toast(`Crash! Some of the goods are broken (−${Math.round(KNOCK * 100)}%)`, 1500);
    }
    const [wx, wz] = j.dest.water;
    const dx = wx - player.x, dz = wz - player.z, d = Math.hypot(dx, dz);
    this.jobs.markers.push({ x: wx, z: wz, kind: 'dest' });
    const b = this.jobs.beam;
    b.visible = true;
    b.position.set(wx, 35, wz);
    b.material.opacity = 0.16 + 0.07 * Math.sin(j.t * 3);
    const left = j.par - j.t;
    const intact = Math.max(0, 1 - j.broken / j.crates);
    this.ui.jobUpdate({
      title: j.daily ? `Daily delivery: ${j.dest.name}` : `Delivery: ${j.dest.name}`,
      time: j.daily ? j.t : left > 0 ? left : null, up: !!j.daily, dist: d, at: [wx, wz], bearing: Math.atan2(dx, dz) - player.heading,
      sub: j.daily ? `${j.knocks || 0} knock${j.knocks === 1 ? '' : 's'} (+${(j.knocks || 0) * 5} s) · stop at the quay to finish` : `${j.crates} crate${j.crates > 1 ? 's' : ''} · ${Math.round(intact * 100)}% intact · €${Math.round(j.pay * intact)}${left > 0 ? ' + speed bonus' : ''}`,
    });
    if (d < 7 + player.beam * 0.5 && player.speed < 1.3 && !(player.lift > 1)) {
      const pay = Math.round(j.pay * intact), bonus = left > 0 ? Math.round(j.pay * 0.3 * intact) : 0;
      this.jobs.earn(pay + bonus);
      j.paid = pay + bonus; // (what those sailing with you get too: net/crew.js)
      this.jobs.deliveries = (this.jobs.deliveries || 0) + 1;
      this.jobs.cooldown.set(j.dest.id, 45); // no passenger jumping aboard the moment the crates are off
      this.jobs._save();
      this.audio.fanfare(bonus > 0 && intact > 0.7);
      this.ui.toast(`Delivered! €${pay}${bonus ? ` + €${bonus} on-time bonus` : ''} (€${this.jobs.earned} earned)`, 3500);
      this.cancel(null);
      if (this.onDelivered) this.onDelivered(j);
      return null;
    }
    return d < 40 ? `${j.dest.name}: pull up at the quay and stop` : null;
  }
}
