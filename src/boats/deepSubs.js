// Other submarines: now and then one of the three (mini-sub, tourist sub, military sub) out cruising the deep water
// of a lake, and always at least two down in any deep trench near you. They live only down deep: never at
// periscope depth, never on the surface, so from a boat you never see them; from a dived sub you meet them in the
// murk, their bow lamps first. Each turns away from water too shallow for it ahead (and a trench's subs keep inside
// its rim). Each is a real boat body (player.js), so a dived sub that bumps one knocks it as any boat would.
import * as THREE from 'three';
import { PlayerBoat } from './player.js';
import { SUBS } from './submarine.js';
import { withLook } from '../net/remoteBoats.js';
import { seabedDepth, MAX as LAKE_MAX } from '../world/below/seabed.js';
import { sdfWorld, toGrid, toWorld } from '../world/layout.js';
import { regionsNear } from '../world/regions/index.js';
import { collidePair } from '../physics/collide.js';
import { glowTexture } from '../environment/nightLights.js';
import { TIDE } from '../environment/tide.js';

const TYPES = ['minisub', 'tourist', 'military'];
const SPEED = { minisub: 4.5, tourist: 3, military: 6 }; // m/s: a steady cruise
const TURN = { minisub: 0.35, tourist: 0.25, military: 0.1 }; // rad/s
const IN_TRENCH = 2; // always at least this many in a trench near you
const ROAMERS = 2, ROAM_EVERY = [40, 90], ROAM_P = 0.35; // out in the lakes: a chance of one every 40-90 s, at most two
const FAR = 750; // m: a roamer this far behind is gone
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** the depth a sub of this type holds at (x, z) (keeping its usual clearance), or 0 where it's too shallow to be
 *  down deep at all. In a trench (deeper than any lake) its usual limit gives way, as the player's does */
export function deepFor(type, x, z) {
  const c = SUBS[type], water = seabedDepth(x, z) + TIDE.h;
  if (sdfWorld(x, z) < 25) return 0;
  const room = water - c.keel - (c.clear || 2);
  if (room < c.peri + 5) return 0; // (well clear of periscope depth: they never come that high)
  return water > LAKE_MAX ? room : Math.min(c.maxDeep, room);
}

export class DeepSubs {
  constructor(scene, material) {
    this.scene = scene;
    this.material = material;
    this.list = []; // { B, type, depth, speed, trench, kick: [vx, vz], wander }
    this.scan = 0;
    this.roamT = ROAM_EVERY[0];
    this.lampMat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xfff1c4, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
  }

  _spawn(type, x, z, heading, trench) {
    // (their own plain paint: no skipper, no figurehead, none of your colours)
    const B = withLook({ type, paint: {}, fig: false }, () => new PlayerBoat(this.scene, this.material, type));
    B.isPlayer = false;
    B.driver.visible = false;
    if (B.passenger) B.passenger.visible = false;
    const lamp = new THREE.Sprite(this.lampMat);
    const L = B.spec.length || 8;
    lamp.position.set(0, SUBS[type].keel * 0.2, L * 0.5);
    lamp.scale.setScalar(Math.max(2.5, L * 0.08));
    B.tilt.add(lamp);
    const depth = deepFor(type, x, z);
    Object.assign(B, { x, z, heading, lift: -depth, vx: 0, vz: 0, yawRate: 0, rpm: 0.4, throttle: 0.4 });
    const s = { B, type, depth, speed: SPEED[type] * (0.8 + Math.random() * 0.4), trench, kick: [0, 0], want: heading, wander: Math.random() * 6.28 };
    this.list.push(s);
    return s;
  }

  _drop(s) {
    this.scene.remove(s.B.root);
    s.B.root.traverse((o) => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); });
    this.list.splice(this.list.indexOf(s), 1);
  }

  /** a world swapped or reset: none of them carry over */
  clear() {
    while (this.list.length) this._drop(this.list[0]);
  }

  /** a spot for a sub of this type: in deep water round (cx, cz), r0..r1 out; null if none found */
  _spot(type, cx, cz, r0, r1, inside = null) {
    for (let k = 0; k < 24; k++) {
      const a = Math.random() * 6.28, d = r0 + Math.random() * (r1 - r0), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (inside && !inside(x, z)) continue;
      if (deepFor(type, x, z) > 0 && this.list.every((s) => Math.hypot(s.B.x - x, s.B.z - z) > 60)) return [x, z];
    }
    return null;
  }

  /** a trench's own subs stay inside its floor, away from the rim's slope */
  _inside(t) {
    return (x, z) => { const [gx, gz] = toGrid(x, z); return Math.hypot(gx - t.cx, gz - t.cz) < t.R - 85; };
  }

  step(dt, p) {
    if ((this.scan -= dt) <= 0) this._census(p);
    for (const s of this.list) this._drive(s, dt);
    // a dived sub of yours knocks into them (and they into you); nothing at the surface ever reaches down here
    if (p.submerged) {
      for (const s of this.list) {
        const B = s.B;
        if (Math.abs((p.lift || 0) - B.lift) > Math.max(4, SUBS[s.type].keel + 3)) continue;
        const bvx = B.vx, bvz = B.vz;
        if (!collidePair(p, B)) continue;
        s.kick[0] += B.vx - bvx; s.kick[1] += B.vz - bvz; // (pushed apart already; the knock carries it on, easing off)
      }
    }
  }

  /** who should be out there: two in any trench you're near, now and then a roamer in the lakes, and the far-off
   *  ones gone */
  _census(p) {
    this.scan = 2;
    const [gx, gz] = toGrid(p.x, p.z);
    const trenches = regionsNear(gx, gz, 400).filter((r) => r.wrecks && Math.hypot(gx - r.cx, gz - r.cz) < r.R + 400);
    for (const s of this.list.slice()) {
      const far = s.trench ? !trenches.includes(s.trench) : Math.hypot(s.B.x - p.x, s.B.z - p.z) > FAR;
      if (far) this._drop(s);
    }
    for (const t of trenches) {
      for (let n = this.list.filter((s) => s.trench === t).length; n < IN_TRENCH; n++) {
        const type = TYPES[Math.floor(Math.random() * TYPES.length)];
        const [cx, cz] = toWorld(t.cx, t.cz), at = this._spot(type, cx, cz, 0, t.R - 90, this._inside(t));
        if (at) this._spawn(type, at[0], at[1], Math.random() * 6.28, t);
      }
    }
    if ((this.roamT -= 2) <= 0) {
      this.roamT = ROAM_EVERY[0] + Math.random() * (ROAM_EVERY[1] - ROAM_EVERY[0]);
      if (Math.random() < ROAM_P && this.list.filter((s) => !s.trench).length < ROAMERS) {
        const type = TYPES[Math.floor(Math.random() * TYPES.length)];
        const at = this._spot(type, p.x, p.z, 180, 450);
        if (at) this._spawn(type, at[0], at[1], Math.random() * 6.28, null);
      }
    }
  }

  /** cruise on, turning away from shallows ahead (and a trench's rim), holding its depth */
  _drive(s, dt) {
    const B = s.B, L = B.spec.length || 8, ok = (x, z) => deepFor(s.type, x, z) > 0 && (!s.trench || this._inside(s.trench)(x, z));
    const ahead = (h, d) => ok(B.x + Math.sin(h) * d, B.z + Math.cos(h) * d);
    const look = L / 2 + 30;
    if (!ahead(s.want, look) || !ahead(s.want, look * 0.5)) {
      // the first clear way round, nearest the way it was going
      for (const da of [0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, Math.PI]) if (ahead(B.heading + da, look) && ahead(B.heading + da, look * 0.5)) { s.want = B.heading + da; break; }
    } else {
      s.wander += dt * 0.05;
      s.want += Math.sin(s.wander * 3.1) * 0.08 * dt; // (an idle drift, so they don't run dead straight)
    }
    const turn = Math.max(-TURN[s.type] * dt, Math.min(TURN[s.type] * dt, wrap(s.want - B.heading)));
    B.heading += turn;
    B.yawRate = turn / dt;
    const fx = Math.sin(B.heading), fz = Math.cos(B.heading), k = Math.exp(-dt * 0.8);
    s.kick[0] *= k; s.kick[1] *= k;
    B.vx = fx * s.speed + s.kick[0]; B.vz = fz * s.speed + s.kick[1];
    B.x += B.vx * dt; B.z += B.vz * dt;
    // the depth it holds here (eased; where it's been knocked somewhere too shallow it keeps what it had until clear)
    const want = deepFor(s.type, B.x, B.z) || s.depth;
    s.depth += Math.max(-1.5 * dt, Math.min(1.5 * dt, want - s.depth));
    B.lift = -s.depth;
  }

  /** draw: each where its body is, a gentle pitch and roll, the prop turning */
  update(dt) {
    for (const s of this.list) {
      const B = s.B;
      B.rx = undefined;
      B.time += dt;
      B.pitch = Math.sin(B.time * 0.4 + s.wander) * 0.01;
      B.roll = Math.sin(B.time * 0.3 + s.wander * 2) * 0.01;
      B.heave = 0;
      B.steer = Math.max(-1, Math.min(1, B.yawRate * 4));
      B.updateVisual(dt);
    }
  }
}
