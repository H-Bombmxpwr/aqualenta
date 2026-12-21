// Waves you can feel: a boat going by sends its wake out to the boats tied up
// along the quays (they rock, then settle), and to the traffic and to you;
// in a storm the moored boats snatch at their lines on their own. The wave
// travels: it arrives a moment after the boat has passed, later the further off
// you are, and it's bigger from a fast, heavy boat. The drawn wakes fold back
// off the quay walls (see boats/wake.js).
const WAVE_SPEED = 3.5; // m/s the wake spreads out across the water
const CHECK = 0.12; // s between looks

export class WakeWaves {
  constructor() {
    this.q = []; // waves on their way: { t, target, amp, kind }
    this.t = 0;
    this.cool = new WeakMap(); // target -> time it was last hit by a given source
    this.stormT = 0;
  }

  clear() {
    this.q.length = 0;
  }

  /**
   * sources: moving boats [{ x, z, vx, vz, speed, L, id }], moored: bodies near
   * the player, traffic: AI boats, player, fleet: MooredFleet, chop: 0..1 storm
   */
  update(dt, { sources, moored, traffic, player, fleet, chop }) {
    this.t += dt;
    this._look = (this._look || 0) - dt;
    if (this._look <= 0) {
      this._look = CHECK;
      for (const s of sources) {
        if (s.speed < 2.5) continue;
        const reach = 10 + s.speed * 2.2;
        // the size of the wave: speed and hull length (a big hull pushes more water)
        const size = Math.min(1, (s.speed - 2) / 10) * Math.min(1.4, 0.5 + s.L / 12);
        const hit = (target, kind) => {
          const dx = target.x - s.x, dz = target.z - s.z, d = Math.hypot(dx, dz);
          if (d > reach || d < 0.5) return;
          // only once the boat has drawn level or gone past (the wake trails behind it)
          const ahead = (dx * s.vx + dz * s.vz) / Math.max(0.1, s.speed);
          if (ahead > (target.L || 4) * 0.5) return;
          const key = s.id;
          let m = this.cool.get(target);
          if (!m) { m = new Map(); this.cool.set(target, m); }
          if (this.t - (m.get(key) ?? -99) < 3) return;
          m.set(key, this.t);
          // which way it heels: away from the side the wave comes from
          const side = Math.sign(dx * Math.cos(target.heading) - dz * Math.sin(target.heading)) || 1;
          const amp = size * (1 - d / reach) * side;
          this.q.push({ t: this.t + Math.abs(Math.abs(dx * s.vz - dz * s.vx) / Math.max(0.1, s.speed)) / WAVE_SPEED, target, amp, kind });
        };
        for (const m of moored) hit(m, 'moored');
        for (const b of traffic) if (b.id !== s.id) hit(b, 'traffic');
        if (s.id !== 'player') hit(player, 'player');
      }
    }
    // storms: the moored boats snatch at their lines
    if (chop > 0.2 && moored.length) {
      this.stormT -= dt;
      if (this.stormT <= 0) {
        this.stormT = 0.25;
        for (let k = 0; k < 2; k++) {
          const m = moored[Math.floor(Math.random() * moored.length)];
          fleet.rock(m, (Math.random() - 0.5) * chop * 0.12);
        }
      }
    }
    // the waves that have arrived
    for (let i = this.q.length - 1; i >= 0; i--) {
      const w = this.q[i];
      if (w.t > this.t) continue;
      this.q.splice(i, 1);
      if (w.kind === 'moored') fleet.rock(w.target, w.amp * 0.16);
      else if (w.kind === 'traffic') {
        // a gentle roll that dies away (long hulls barely notice); a runabout's
        // rooster tail right alongside still rocks them harder (abilities.js)
        const k = Math.min(1, 6 / Math.max(5, w.target.spec?.L || 6));
        w.target.rock = Math.min(1, Math.max(w.target.rock || 0, Math.min(0.35, Math.abs(w.amp) * 0.4 * k)));
      }
      else if (w.kind === 'player') {
        // a passing wake under you: the hull rolls and the bow lifts over it
        const k = Math.min(1.4, 5 / Math.max(2, player.L)) * (player.spec.heavy ? 0.05 : 1);
        player.rollVel += w.amp * 0.38 * k;
        player.pitchVel -= Math.abs(w.amp) * 0.14 * k;
      }
    }
  }
}
