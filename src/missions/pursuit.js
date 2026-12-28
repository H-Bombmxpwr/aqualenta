// Police pursuit. Ram a police boat, or hit any other boat with a police boat
// close enough to see it, and that police boat lights up, sounds its siren and
// comes after you: through the canals toward wherever you are (re-planned as
// you move), straight at you once it's close or out on open water.
//
// Keep crashing while they're after you and the wanted level climbs (1-3
// stars): a second boat joins at two stars, a third at three, plus a roadblock
// waiting under a bridge on the way ahead. Get far enough from every chasing
// boat and you're clear, with a bounty for the stars you shook off; stop with
// one on your stern and you're pulled over and fined by the star.
import * as THREE from 'three';
import { glowTexture } from '../environment/nightLights.js';
import { sdfWorld, toGrid, toWorld, nearestEdge, nodeNeighbors, edgeBetween, S } from '../world/layout.js';
import { bridgeOnEdge } from '../world/cell/plan.js';

const WITNESS = 120; // m: how close a police boat must be to see a collision
const ESCAPE = 220; // m from the nearest police boat to lose them
const RAM_BACKUP = 3; // boats called in when you ram one of theirs
const MAX_COPS = 7;
const BOUNTY = [0, 8, 20, 45]; // € for getting away
const FINE = [0, 25, 45, 80]; // € when pulled over
const RAISE_GAP = 5; // s between star raises (one pile-up is one offence)
const CHASE_SPEED = 13.5; // m/s (~26 kn): fast boats can outrun it, slow ones can't
const NARROW_SPEED = 8;
const HIT_DV = 0.8; // m/s: a nudge isn't a crime
const CAUGHT_T = 3; // s alongside you while you're stopped

// Shortest-path distances (in canal edges) from the player out over the canal
// graph, so the cop takes the right turns even round the back of a block.
function flowField(px, pz, maxNodes = 2500) {
  const [gx, gz] = toGrid(px, pz);
  const e = nearestEdge(gx, gz);
  const dist = new Map();
  if (!e) return { dist, key: '', cost: () => Infinity };
  const k = (n) => n[0] * 100003 + n[1];
  const q = [[e.a, e.t], [e.b, 1 - e.t]];
  dist.set(k(e.a), e.t); dist.set(k(e.b), 1 - e.t);
  // edges all have the same length: a breadth-first flood will do (two seeds, fractional starts)
  q.sort((a, b) => a[1] - b[1]);
  for (let h = 0; h < q.length && dist.size < maxNodes; h++) {
    const [n, d] = q[h];
    if (d > dist.get(k(n))) continue;
    for (const m of nodeNeighbors(n[0], n[1])) {
      const km = k(m), dm = d + 1;
      if (dist.has(km) && dist.get(km) <= dm) continue;
      dist.set(km, dm);
      q.push([m, dm]);
    }
  }
  // where the player sits along that canal (world), for the last stretch
  const [ex, ez] = toWorld((e.a[0] + (e.b[0] - e.a[0]) * e.t) * S, (e.a[1] + (e.b[1] - e.a[1]) * e.t) * S);
  return { dist, key: `${e.a}|${e.b}`, edge: e, ex, ez, cost: (n) => dist.get(k(n)) ?? Infinity };
}

// a clear straight line between two points (sampled through the distance field)
function lineClear(ax, az, bx, bz, r) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 3);
  for (let i = 1; i < n; i++) if (sdfWorld(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n) < r) return false;
  return true;
}

export class Pursuit {
  /** hooks: { ui, audio, jobs } */
  constructor(scene, traffic, hooks) {
    this.scene = scene;
    this.traffic = traffic;
    this.h = hooks;
    this.cops = []; // { b, role: 'chase' | 'block', saved, lights, replan, fieldKey, since, best, stale, field }
    this.stars = 0;
    // one real light, flicking blue/red on the nearest boat, to wash the canal walls
    this.lamp = new THREE.PointLight(0x2f6bff, 0, 38, 1.6);
    scene.add(this.lamp); // always in the scene (dark when idle): adding lights later recompiles every material
    this.mats = [0x2f6bff, 0xff2a2a].map((c) => new THREE.SpriteMaterial({ map: glowTexture(), color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  }

  get active() {
    return this.stars > 0;
  }

  /** a collision between the player and boat `other` (dv: the player's change in speed) */
  hit(player, other, dv) {
    if (dv < HIT_DV || player.type === 'police') return;
    if (this.active) {
      // more trouble while they're after you: up a star (a pile-up counts once)
      if (this.t - this.raisedAt > RAISE_GAP) {
        if (other.type === 'police') this._backup(player, 'You rammed a police boat!');
        else if (this.stars < 3) this._raise(player, 'Another crash!');
      }
      return;
    }
    if (other.type === 'police' && this.traffic.boats.includes(other)) {
      this._begin(player, other, 'You rammed the police!');
      return this._backup(player, 'You rammed the police!');
    }
    let best = null, bd = WITNESS;
    for (const b of this.traffic.boats) {
      if (b.type !== 'police') continue;
      const d = Math.hypot(b.x - player.x, b.z - player.z);
      if (d < bd) { bd = d; best = b; }
    }
    if (best) this._begin(player, best, 'The police saw that!');
  }

  _begin(player, cop, why) {
    this.stars = 1;
    this.t = 0;
    this.raisedAt = 0;
    this.caught = 0;
    this.pending = []; // boats still to bring in (tried every second until there's a spot)
    this.spawnT = 0;
    this._enlist(cop, 'chase');
    this.siren = this.h.audio.siren('wail', cop);
    this.h.ui.setChase(true);
    this.h.ui.toast(`${why} Get ${ESCAPE} m from the nearest police boat to lose them`, 3500);
  }

  // ramming the police: a star up and several more boats called in to chase
  _backup(player, why) {
    this.stars = Math.min(3, this.stars + 1);
    this.raisedAt = this.t;
    this.h.audio.beep(660, 0.2);
    const room = MAX_COPS - this.cops.length - this.pending.length;
    for (let k = 0; k < Math.min(RAM_BACKUP, room); k++) this.pending.push('chase');
    if (this.stars === 3 && !this.cops.some((r) => r.role === 'block') && !this.pending.includes('block')) this.pending.push('block');
    this.h.ui.toast(`${why} ${'★'.repeat(this.stars)} Backup is on the way: get ${ESCAPE} m from every one of them`, 3500);
  }

  _raise(player, why) {
    this.stars++;
    this.raisedAt = this.t;
    this.h.audio.beep(660, 0.2);
    // another boat joins the chase; at three stars, a roadblock ahead as well
    if (this.cops.length + this.pending.length < MAX_COPS) this.pending.push('chase');
    if (this.stars === 3) this.pending.push('block');
    this.h.ui.toast(`${why} ${'★'.repeat(this.stars)} More police on the way`, 3000);
  }

  _enlist(b, role) {
    if (b.owner != null) this.traffic.shared.claim(b); // (run by another player's game: it's after you now)
    b.chase = true;
    const c = b.pilot.caps;
    const rec = {
      b, role, replan: 0, fieldKey: null, since: 0, best: Infinity, stale: 0, field: null,
      saved: { cruise: c.cruise, narrow: c.narrowSpeed, yieldPlayer: b.pilot.o.yieldPlayer },
    };
    b.chaseRec = rec;
    c.cruise = CHASE_SPEED;
    c.narrowSpeed = NARROW_SPEED;
    b.pilot.o.yieldPlayer = false;
    b.caps.accel = Math.max(b.caps.accel, 3);
    rec.lights = [[-0.28, 1.97, 0.55], [0.28, 1.97, 0.55]].map((pt, k) => {
      const sp = new THREE.Sprite(this.mats[k]);
      sp.position.set(...pt);
      sp.scale.setScalar(2.4);
      b.root.add(sp);
      return sp;
    });
    this.cops.push(rec);
    return rec;
  }

  _release(rec) {
    const b = rec.b;
    b.chase = false;
    b.chaseRec = null;
    const c = b.pilot.caps;
    c.cruise = rec.saved.cruise;
    c.narrowSpeed = rec.saved.narrow;
    b.pilot.o.yieldPlayer = rec.saved.yieldPlayer;
    b.pilot.route.goalCost = null;
    b.pilot.route.goalEdge = null;
    for (const l of rec.lights) b.root.remove(l);
    this.cops = this.cops.filter((r) => r !== rec);
  }

  /**
   * A police boat comes in from out of sight: a chaser 2-4 canals away, or
   * (role 'block') one waiting under a bridge on a canal ahead of you.
   */
  _spawnCop(player, role, tries = 0) {
    const f = flowField(player.x, player.z, 600);
    const far = 4.5 + Math.min(3, tries * 0.5); // look further out the longer it's taking
    const fx = Math.sin(player.heading), fz = Math.cos(player.heading);
    const cands = [];
    for (const [key, d] of f.dist) {
      if (d < 1.5 || d > far) continue;
      const n = [Math.round(key / 100003), 0];
      n[1] = key - n[0] * 100003;
      for (const m of nodeNeighbors(n[0], n[1])) {
        const dm = f.dist.get(m[0] * 100003 + m[1]);
        if (dm === undefined || dm >= d) continue; // edges leading toward you
        const [axis, i, j] = edgeBetween(n, m);
        let t = 0.5, x, z;
        if (role === 'block') {
          const br = bridgeOnEdge(axis, i, j);
          if (!br) continue;
          const [bx, bz] = axis === 0 ? [br.line, br.along] : [br.along, br.line];
          [x, z] = toWorld(bx, bz);
          const along = axis === 0 ? (br.along - n[1] * S) / ((m[1] - n[1]) * S) : (br.along - n[0] * S) / ((m[0] - n[0]) * S);
          t = Math.max(0.05, Math.min(0.95, along));
          if ((x - player.x) * fx + (z - player.z) * fz < 40) continue; // ahead of you
        } else {
          [x, z] = toWorld((n[0] + (m[0] - n[0]) * t) * S, (n[1] + (m[1] - n[1]) * t) * S);
        }
        const dp = Math.hypot(x - player.x, z - player.z);
        // close enough to matter (you have to get 220 m clear of every one), out of sight round a corner
        if (dp < (role === 'block' ? 90 : 110) || dp > (role === 'block' ? 300 : 200) + tries * 15) continue;
        if (sdfWorld(x, z) < 2.2) continue;
        cands.push({ n, m, t, x, z, dp });
      }
    }
    if (!cands.length) return null;
    const c = cands[Math.floor(Math.random() * cands.length)];
    const b = this.traffic.spawnAt('police', c.n, c.m, c.t, c.x, c.z);
    if (!b) return null;
    const rec = this._enlist(b, role);
    if (role === 'block') { rec.hold = { x: c.x, z: c.z }; b.vx = b.vz = 0; b.vf = b.speed = 0; }
    return rec;
  }

  _escaped(why) {
    this.lastEnd = 'escaped';
    if (this.h.onEscape) this.h.onEscape(this.stars);
    const bounty = BOUNTY[this.stars];
    this.h.jobs.earn(bounty);
    this.h.audio.chime(3);
    this.end(`${why} ${'★'.repeat(this.stars)} bounty +€${bounty}`);
  }

  end(msg) {
    if (!this.active) return;
    for (const rec of [...this.cops]) this._release(rec);
    this.stars = 0;
    this.pending = [];
    this.lamp.intensity = 0;
    if (this.siren) this.siren.stop();
    this.siren = null;
    this.h.ui.setChase(false);
    if (msg) this.h.ui.toast(msg, 3200);
  }

  /**
   * Called by Traffic.step for a police boat on the job after its pilot has
   * decided: steer the route toward the player, and go straight at them when that's clear.
   */
  steer(b, cmd, player, dt) {
    const rec = b.chaseRec;
    if (!rec) return cmd;
    const d = Math.hypot(player.x - b.x, player.z - b.z);
    // a roadblock waits under its bridge, facing your way, until you come close
    if (rec.role === 'block') {
      if (d > 45) {
        return { heading: Math.atan2(player.x - b.x, player.z - b.z), speed: Math.hypot(rec.hold.x - b.x, rec.hold.z - b.z) > 2 ? 1.5 : 0 };
      }
      rec.role = 'chase';
    }
    const R = b.pilot.route;
    rec.replan -= dt;
    // re-plan when you've moved onto another canal (or now and then), not while it's backing out of a jam
    if (rec.replan <= 0) {
      rec.replan = 0.5 + Math.random() * 0.1;
      const f = flowField(player.x, player.z);
      R.goalCost = f.cost;
      R.goalEdge = f.edge;
      rec.field = f;
      if ((f.key !== rec.fieldKey || (rec.since += 0.5) > 10) && b.pilot.mode === 'canal' && !(b.pilot.reverse > 0)) {
        rec.fieldKey = f.key;
        rec.since = 0;
        R.startNear(b.x, b.z, b.heading);
      }
    }
    // aim a little ahead of where you're going
    const lead = Math.min(1.2, d / 15);
    let tx = player.x + player.vx * lead, tz = player.z + player.vz * lead;
    // on your canal already: make for the spot abreast of you, not the far end
    const f = rec.field, E = f && f.edge;
    const same = E && b.pilot.mode === 'canal' && [R.prev, R.cur].every((n) => n && ((n[0] === E.a[0] && n[1] === E.a[1]) || (n[0] === E.b[0] && n[1] === E.b[1])));
    const direct = (d < 90 || b.pilot.mode !== 'canal') && lineClear(b.x, b.z, tx, tz, b.radius + 0.6);
    if (!direct && same && lineClear(b.x, b.z, f.ex, f.ez, b.radius + 0.6)) {
      if (Math.hypot(f.ex - b.x, f.ez - b.z) > 6) { tx = f.ex; tz = f.ez; }
      cmd.heading = Math.atan2(tx - b.x, tz - b.z);
      cmd.speed = Math.min(CHASE_SPEED, 2 + Math.hypot(tx - b.x, tz - b.z) * 0.4);
    } else if (direct) {
      cmd.heading = Math.atan2(tx - b.x, tz - b.z);
      // close in, then sit on your stern rather than ram it
      const pv = Math.hypot(player.vx, player.vz);
      cmd.speed = d < 14 ? Math.min(CHASE_SPEED, pv + (d - 7) * 0.6) : CHASE_SPEED;
    }
    return cmd;
  }

  update(dt, player) {
    if (!this.active) return;
    this.t += dt;
    // boats that have gone (despawned) or given up drop out
    for (const rec of [...this.cops]) {
      if (!this.traffic.boats.includes(rec.b)) { this.cops = this.cops.filter((r) => r !== rec); continue; }
      const d = Math.hypot(player.x - rec.b.x, player.z - rec.b.z);
      rec.d = d;
      if (rec.role !== 'chase') continue;
      // hopelessly boxed in somewhere: if it hasn't gained on you in 40 s it gives up
      if (d < rec.best - 3) { rec.best = d; rec.stale = 0; } else if ((rec.stale += dt) > 40) this._release(rec);
    }
    // reinforcements: bring the next one in once there's a spot for it
    if (this.pending.length && (this.spawnT -= dt) <= 0) {
      this.spawnT = 1;
      this.spawnTries = (this.spawnTries || 0) + 1;
      if (this._spawnCop(player, this.pending[0], this.spawnTries) || this.spawnTries > 12) { this.pending.shift(); this.spawnTries = 0; }
    }
    const chasers = this.cops.filter((r) => r.role === 'chase');
    if (!chasers.length && !this.pending.some((r) => r === 'chase')) return this._escaped('The police lost track of you!');
    if (!chasers.length) return;
    // the nearest police boat of any kind (a roadblock counts) is the one you have to shake off
    let near = chasers[0];
    for (const r of this.cops) if (r.d !== undefined && r.d < near.d) near = r;
    const d = near.d;
    // flashing lights (each boat out of step with the next), the siren louder the closer they are
    this.cops.forEach((r, k) => {
      const ph = Math.floor(this.t * 5 + k * 0.5) % 2;
      r.lights[0].visible = ph === 0;
      r.lights[1].visible = ph === 1;
    });
    const ph = Math.floor(this.t * 5) % 2;
    this.lamp.color.setHex(ph ? 0xff2a2a : 0x2f6bff);
    this.lamp.intensity = 40;
    this.lamp.position.set(near.b.x, 2.6, near.b.z);
    this.siren?.at(near.b);
    this.h.ui.chaseUpdate(d, ESCAPE, this.stars);
    if (d > ESCAPE && !this.pending.length) return this._escaped('You got away!');
    // pulled over: one's right on you and you've stopped
    const pv = Math.hypot(player.vx, player.vz);
    this.caught = d < 16 && pv < 1.5 ? this.caught + dt : Math.max(0, this.caught - dt * 0.5);
    if (this.caught > CAUGHT_T) {
      this.lastEnd = 'caught';
      const fine = Math.min(FINE[this.stars], Math.max(0, this.h.jobs.earned));
      if (fine > 0) this.h.jobs.earn(-fine);
      this.h.audio.fail();
      this.end(fine > 0 ? `Pulled over: fined €${fine.toFixed(2)}` : 'Pulled over: let off with a warning');
    }
  }
}
