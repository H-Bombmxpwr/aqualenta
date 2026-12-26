// The brain shared by the player's autopilot and every AI boat.
//
// Each tick it answers: which heading to steer for, and how fast to go.
//  - Where to go: a CanalRoute through the city (smooth lanes, rounded
//    corners sized to the hull) or an OpenCourse on the lake, switching
//    between them at the shore.
//  - How fast: the boat's cruise speed, but never faster than lets it slow
//    down for the bends ahead given how hard it can turn and brake, nor than
//    the clear water ahead allows.
//  - What's in the way: a handful of candidate headings around the route's
//    are scored for wall clearance (rays through the distance field) and for
//    predicted contact with nearby boats, moored boats and poles over the
//    next few seconds; it takes the cheapest, and slows for anything it is
//    closing on and can't steer round.
//  - Rules of the road: keep right; meeting head on, both bear right; crossing,
//    give way to a boat on your right; AI boats always give way to the player.
//  - Stuck (pushing but going nowhere): back off toward open water, then
//    rejoin the route.
//
// A body here is {x, z, heading, yawRate, vf, vx, vz, radius, segHalf, L}.
import { CanalRoute } from './route.js';
import { OpenCourse, openAround } from './openWater.js';
import { sdfWorld } from '../world/layout.js';
import { closestSegSeg } from '../physics/collide.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

const CANAL_OFFS = [0, -0.14, 0.14, -0.3, 0.3, -0.5, 0.5, -0.75, 0.75, -1.05, 1.05];
const OPEN_OFFS = [...CANAL_OFFS, -1.4, 1.4, -1.9, 1.9, -2.5, 2.5];
const AVOID_EVERY = 3; // ticks between full avoidance passes (staggered per boat)

/**
 * Heading controller for a hull whose yaw rate follows the helm with a lag
 * (time constant 1/response) up to yawMax. Gain for a damping ratio of ~0.8,
 * and never faster than it can stop turning in time, so nothing overshoots.
 * Returns the yaw rate to ask for (rad/s, + = heading increasing).
 */
export function yawCommand(err, yawMax, response) {
  const k = Math.max(0.12, response / 2.56);
  const alpha = Math.max(0.05, yawMax * response); // yaw acceleration available
  const mag = Math.min(yawMax, k * Math.abs(err), Math.sqrt(1.4 * alpha * Math.abs(err)));
  return Math.sign(err) * mag;
}

function capsGap(ax, az, ah, ar, as, bx, bz, bh, br, bs) {
  const afx = Math.sin(ah) * as, afz = Math.cos(ah) * as;
  const bfx = Math.sin(bh) * bs, bfz = Math.cos(bh) * bs;
  const [x1, z1, x2, z2] = closestSegSeg(ax - afx, az - afz, ax + afx, az + afz, bx - bfx, bz - bfz, bx + bfx, bz + bfz);
  return Math.hypot(x1 - x2, z1 - z2) - ar - br;
}

// Running straight along heading h at speed v, when (s) does our capsule first
// touch a stationary capsule o (within margin m)? null if never within T s, or if
// it is beside us rather than ahead (that's just passing close).
function staticHit(body, h, v, T, o, m) {
  const dx = Math.sin(h), dz = Math.cos(h), rx = -dz, rz = dx;
  const ofx = Math.sin(o.heading || 0) * (o.segHalf || 0), ofz = Math.cos(o.heading || 0) * (o.segHalf || 0);
  const ex1 = o.x - ofx - body.x, ez1 = o.z - ofz - body.z, ex2 = o.x + ofx - body.x, ez2 = o.z + ofz - body.z;
  const a1 = ex1 * dx + ez1 * dz, l1 = ex1 * rx + ez1 * rz, a2 = ex2 * dx + ez2 * dz, l2 = ex2 * rx + ez2 * rz;
  // while it turns, a long hull still lies along its current heading: its bow and
  // stern sweep wider than its beam
  const sk = Math.abs(Math.sin(body.heading - h));
  const rEff = body.radius + body.segHalf * sk;
  const W = rEff + o.radius + m;
  // part of their centreline inside our corridor |l| <= W
  let s0 = 0, s1 = 1;
  const dl = l2 - l1;
  if (Math.abs(dl) < 1e-6) { if (Math.abs(l1) > W) return null; }
  else {
    let ta = (-W - l1) / dl, tb = (W - l1) / dl;
    if (ta > tb) [ta, tb] = [tb, ta];
    s0 = Math.max(0, ta); s1 = Math.min(1, tb);
    if (s0 > s1) return null;
  }
  const aMin = Math.min(a1 + (a2 - a1) * s0, a1 + (a2 - a1) * s1);
  if (aMin < -body.segHalf - body.radius) return null; // behind us
  if (aMin < body.segHalf * 0.5 + body.radius) {
    // level with us: only a hit if the hull itself would touch it (not just the margin)
    const W0 = rEff + o.radius;
    const lMin = Math.min(Math.abs(l1), Math.abs(l2), (l1 > 0) !== (l2 > 0) ? 0 : Infinity);
    if (lMin > W0) return null;
  }
  const travel = aMin - body.segHalf - body.radius - o.radius;
  const t = Math.max(0, travel) / Math.max(v, 0.1);
  return t <= T ? t : null;
}

/** how far (m, up to far) along (dx, dz) from (x, z) before land comes within r of the line, looking every `step`. Where
 *  the nearest land is a good way off, the looks that couldn't find any are skipped (0.7: the distances are taken in
 *  the city's gently bent grid, so they aren't exact in the world) */
export function clearRun(x, z, dx, dz, step, far, r, sdf = sdfWorld) {
  for (let d = step; d <= far; d += step) {
    const s = sdf(x + dx * d, z + dz * d) - r;
    if (s < 0) return d - step * 0.5;
    d += Math.floor((s * 0.7) / step) * step;
  }
  return far;
}

let ids = 0;

export class Pilot {
  /**
   * @param {object} caps what the boat can do:
   *   L, halfBeam, cruise (m/s), yawCap(v) (rad/s it can turn at speed v),
   *   brake(v) (m/s² it can slow), narrowSpeed? (cap in narrow canals)
   * @param {object} o
   *   lane(hw, major, open) lane offset right of centre; straightBias; allow(a, b)
   *   mode: 'any' | 'canal' (never the open lake) | 'lake' (never the city)
   *   yieldPlayer: give way to the player (AI boats)
   *   seekAfter: [min, max] s of lake cruising before heading into the city
   */
  constructor(caps, o = {}) {
    this.caps = caps;
    this.o = o;
    this.id = ++ids;
    this.route = new CanalRoute({ lane: o.lane, halfBeam: caps.halfBeam, L: caps.L, straightBias: o.straightBias, allow: o.allow });
    this.course = new OpenCourse({ L: caps.L, stay: o.mode === 'lake', allow: o.allow, seekAfter: o.seekAfter });
    this.mode = null;
    this.tick = ids % AVOID_EVERY;
    this.avoid = { off: 0, wallLimit: Infinity, bodyLimit: Infinity, side: 1 };
    this.reverse = 0;
    this.trail = [];
    this.trailT = 0;
    this.trailN = 7 + Math.round(caps.L / 10); // half-second samples: 3 s, longer for big hulls
    this.blockedT = 0;
    this.cooldown = 0;
    this.stuckCount = 0;
  }

  /** pick canal or lake for where the boat is now; false if there's nowhere to go */
  start(body) {
    this.reverse = 0;
    this.trail = [];
    this.blockedT = 0;
    if (this.o.mode === 'lake' || (this.o.mode !== 'canal' && openAround(body.x, body.z) && sdfWorld(body.x, body.z) > 25)) {
      this._open(body);
      return true;
    }
    if (this.route.startNear(body.x, body.z, body.heading)) { this.mode = 'canal'; return true; }
    if (this.o.mode !== 'canal') { this._open(body); return true; }
    return false;
  }

  /** start on a given canal edge (spawning traffic) */
  startEdge(a, b, body) {
    this.route.startEdge(a, b, body.x, body.z);
    this.mode = 'canal';
  }

  _open(body) {
    this.mode = 'open';
    this.course.reset(body);
    this.cooldown = 8;
  }

  /** for the cinematic camera: a point some way ahead on the course */
  get path() {
    return {
      pointAhead: (x, z, d) => (this.mode === 'canal' ? this.route.pointAhead(x, z, d) : this.course.pointAhead(this._body, d)),
    };
  }

  /**
   * @param body the boat
   * @param ctx  { bodies: [] other boats / moored boats / poles nearby, obstacles: [] anchored
   *              {x,z,r}, shift: m to edge right (pulling over), speedCap }
   * @returns {{heading:number, speed:number}} speed < 0 means back up
   */
  update(body, ctx, dt) {
    this._body = body;
    const c = this.caps;
    const v = body.vf;
    this.cooldown -= dt;
    // ---- where to: canal route or lake course ----
    if (!this.mode) this.start(body);
    let desired, routeLimit = Infinity, ld = 10;
    const F = this.follow && this.follow.length > 1 ? this._followPath(body, v) : null;
    if (F) {
      // going somewhere: steer along the given route (the guide's, to the map pin) instead of roaming
      desired = F.heading; ld = F.ld; routeLimit = F.limit;
    } else if (this.mode === 'canal') {
      if (this.o.mode !== 'canal' && this.cooldown <= 0 && (this.tick % 10) === 0 && openAround(body.x, body.z) && sdfWorld(body.x, body.z) > 30 + c.L * 0.2) {
        this._open(body);
      }
    } else if (this.o.mode !== 'lake' && (this.tick % 10) === 0 && !openAround(body.x, body.z) && sdfWorld(body.x, body.z) < 18) {
      // drifted into the city without meaning to: pick up the nearest canal
      if (this.route.startNear(body.x, body.z, body.heading)) { this.mode = 'canal'; this.cooldown = 12; }
    }
    if (F) { /* (following a given route: the roaming below doesn't steer) */ } else if (this.mode === 'canal') {
      const R = this.route;
      R.update(body.x, body.z);
      if (R.offDist > Math.max(R.hw * 1.8, 10 + c.L * 0.3)) R.startNear(body.x, body.z, body.heading); // knocked off the route
      ld = clamp(2.5 + Math.abs(v) * 0.55 + c.L * 0.3, 4.5, 32);
      const p = R.at(R.sProj + ld);
      let tx = p.x, tz = p.z;
      if (ctx.shift) { tx += -p.tz * ctx.shift; tz += p.tx * ctx.shift; } // pull over to the right
      desired = Math.atan2(tx - body.x, tz - body.z);
      ld = Math.hypot(tx - body.x, tz - body.z);
      routeLimit = R.speedLimit(c.yawCap, c.brake(Math.abs(v)), c.L, Math.abs(v));
      if (c.narrowSpeed && R.hw < 5.5) routeLimit = Math.min(routeLimit, c.narrowSpeed);
      // the less room either side of the hull, the more exactly it must hold its
      // line (poles and moored boats stand off the quays): slower in tight canals
      if (!R.open) routeLimit = Math.min(routeLimit, 2.5 + 2 * Math.max(0, R.hw - c.halfBeam - 0.5) ** 1.15);
    } else {
      const g = this.course.update(body, dt);
      desired = g.heading;
      ld = 60;
      if (this.course.enter) {
        this.route.startEdge(this.course.enter.from, this.course.enter.to, body.x, body.z);
        this.mode = 'canal';
        this.cooldown = 15;
      } else if (g.near < 80) routeLimit = 3 + g.near * 0.12; // ease in toward the canal mouth
    }

    // ---- stuck: pushing but going nowhere ----
    this.trailT += dt;
    if (this.trailT >= 0.5) {
      this.trailT = 0;
      this.trail.push([body.x, body.z, this.lastTarget || 0, Math.abs(v)]);
      if (this.trail.length > this.trailN) this.trail.shift();
    }
    if (this.reverse > 0) {
      this.reverse -= dt;
      if (this.reverse <= 0) {
        this.trail = [];
        if (this.mode === 'canal') this.route.startNear(body.x, body.z, body.heading);
      }
      return { heading: wrap(body.heading + this.reverseSide * 0.7), speed: -clamp(c.cruise * 0.3, 1, 2.5) };
    }
    if (this.trail.length === this.trailN) {
      // wanted to go the whole time, never got going, and hasn't moved
      const [ox, oz] = this.trail[0];
      const wanted = this.trail.every((t) => t[2] > 0.5 && t[3] < 0.35);
      if (wanted && Math.hypot(body.x - ox, body.z - oz) < 0.6 + c.L * 0.01) this._backOff(body);
    }

    // ---- avoidance ----
    if (++this.tick % AVOID_EVERY === 0 || this.avoid.stale) this._avoid(body, ctx, desired, ld);
    const A = this.avoid;
    const heading = wrap(desired + A.off);
    let target = Math.min(c.cruise, routeLimit, A.wallLimit, A.bodyLimit, ctx.speedCap ?? Infinity);
    // a big heading error: slow down and turn first
    const err = Math.abs(wrap(heading - body.heading));
    if (err > 0.5) target = Math.min(target, Math.max(1.2, c.cruise * clamp(1.4 - err, 0.15, 1)));
    // waiting on another boat for a long time: back off and try again
    const walled = A.wallLimit < 1.2;
    if ((A.bodyLimit < 0.4 || walled) && Math.abs(v) < 0.4) {
      this.blockedT += dt;
      // a wall, a pole or a moored boat won't move out of the way; another boat might
      const wait = A.staticBlock || walled ? 2 + c.L / 40 : 6 + (this.id % 4) * 1.5;
      if (this.blockedT > wait) { this._backOff(body); this.blockedT = 0; }
    } else this.blockedT = Math.max(0, this.blockedT - dt);
    target = Math.max(0, target);
    this.lastTarget = target;
    return { heading, speed: target };
  }

  /**
   * Pure pursuit along this.follow (a polyline of [x, z] from the boat to the goal): the point a speed-scaled
   * distance ahead on it, slower into bends (how much the route turns over the next stretch) and for the end.
   */
  _followPath(body, v) {
    const P = this.follow, c = this.caps;
    // the closest point on the route, searching on from last time
    let best = Infinity, bi = 0, bt = 0;
    for (let i = Math.max(0, (this._fi || 0) - 2); i < P.length - 1; i++) {
      const [ax, az] = P[i], [bx, bz] = P[i + 1];
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
      const t = clamp(((body.x - ax) * dx + (body.z - az) * dz) / L2, 0, 1);
      const d = Math.hypot(ax + dx * t - body.x, az + dz * t - body.z);
      if (d < best) { best = d; bi = i; bt = t; }
      if (d > best + 80) break;
    }
    this._fi = bi;
    // walk the route from there: the aim point, the turn beyond it, and what's left
    const walk = (dist) => {
      let i = bi, t = bt, left = dist;
      while (i < P.length - 1) {
        const [ax, az] = P[i], [bx, bz] = P[i + 1], seg = Math.hypot(bx - ax, bz - az);
        const rest = seg * (1 - t);
        if (rest >= left) { const u = t + left / (seg || 1); return [ax + (bx - ax) * u, az + (bz - az) * u, Math.atan2(bx - ax, bz - az)]; }
        left -= rest; i++; t = 0;
      }
      const [ex, ez] = P[P.length - 1], [px, pz] = P[P.length - 2];
      return [ex, ez, Math.atan2(ex - px, ez - pz)];
    };
    let rem = 0;
    for (let i = bi; i < P.length - 1; i++) rem += Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) * (i === bi ? 1 - bt : 1);
    const ld = clamp(4 + Math.abs(v) * 0.9 + c.L * 0.3, 6, 40);
    const [tx, tz, h0] = walk(ld);
    const [, , h1] = walk(ld + 10 + Math.abs(v) * 2.5);
    const bend = Math.abs(wrap(h1 - h0));
    const limit = Math.min(c.cruise * clamp(1.25 - bend * 0.9, 0.3, 1), Math.sqrt(2 * Math.max(0.5, c.brake(Math.abs(v))) * Math.max(0, rem - 4)) + 0.5);
    return { heading: Math.atan2(tx - body.x, tz - body.z), ld: Math.hypot(tx - body.x, tz - body.z), limit, rem };
  }

  _backOff(body) {
    // reverse, swinging the bow toward whichever side has more water
    const ray = (h) => { for (let d = 2; d <= 14; d += 2) if (sdfWorld(body.x + Math.sin(h) * d, body.z + Math.cos(h) * d) < body.radius + 0.3) return d; return 16; };
    const left = ray(body.heading + 0.9), right = ray(body.heading - 0.9);
    this.reverseSide = left >= right ? 1 : -1;
    this.reverse = clamp(1.2 + this.caps.L / 25, 1.2, 4);
    this.trail = [];
    this.stuckCount++;
  }

  _avoid(body, ctx, desired, ld) {
    const c = this.caps;
    const open = this.mode === 'open';
    const v = Math.max(Math.abs(body.vf), 1.5);
    const brake = c.brake(v);
    const stop = (v * v) / (2 * brake);
    const Rw = open ? clamp(stop + c.L * 1.2 + 10, 40, 350) : clamp(stop + c.L * 0.6 + 6, 10, 45);
    const step = Math.max(1.2, Rw / 14);
    const need = open ? Rw : Math.min(Rw, Math.max(6, ld + 2));
    // long hulls swing their ends about: keep the centreline further off on open water
    const wallR = Math.min(52, body.radius + 0.45 + (open ? body.segHalf * 0.25 : 0));
    // nearby things that matter: not well behind us, not out of reach in the time window
    const fx = Math.sin(body.heading), fz = Math.cos(body.heading);
    const reach = v * 4.5 + 30;
    const near = [];
    for (const o of ctx.bodies) {
      if (o === body.self) continue;
      const px = o.x - body.x, pz = o.z - body.z;
      const ext = (o.segHalf || 0) + (o.radius || 0) + c.L / 2;
      if (px * px + pz * pz > (reach + ext) * (reach + ext)) continue;
      if (px * fx + pz * fz < -ext - 2) continue;
      const g0 = capsGap(body.x, body.z, body.heading, body.radius, body.segHalf, o.x, o.z, o.heading || 0, o.radius, o.segHalf || 0);
      near.push({ o, px, pz, g0, vx: o.vx || 0, vz: o.vz || 0 });
    }
    for (const o of ctx.obstacles || []) {
      const px = o.x - body.x, pz = o.z - body.z;
      if (px * px + pz * pz > (reach * 0.6 + c.L) ** 2 || px * fx + pz * fz < -c.L) continue;
      const g0 = capsGap(body.x, body.z, body.heading, body.radius, body.segHalf, o.x, o.z, 0, o.r, 0);
      near.push({ o: { x: o.x, z: o.z, heading: 0, radius: o.r, segHalf: 0, anchored: true }, px, pz, g0, vx: 0, vz: 0 });
    }
    let headOn = false;
    let best = null;
    for (const off of open ? OPEN_OFFS : CANAL_OFFS) {
      const h = wrap(desired + off);
      const dx = Math.sin(h), dz = Math.cos(h);
      // walls: how far can we run on this heading? Not at all if the bow would be on land once we'd swung to it (a long
      // hull near the shore)
      const grounds = c.L > 12 && sdfWorld(body.x + dx * body.segHalf, body.z + dz * body.segHalf) < body.radius + 0.3;
      const clear = grounds ? 0 : clearRun(body.x, body.z, dx, dz, step, Rw, wallR);
      const wd = clamp((need - clear) / need, 0, 1) ** 2;
      // boats and posts: predicted contact over the next few seconds
      let bd = 0, limit = Infinity, staticBlock = false;
      const ux = dx * v, uz = dz * v;
      for (const n of near) {
        const o = n.o;
        const m = 0.45 + 0.05 * v + (this.o.yieldPlayer && o.isPlayer ? 1.2 : 0);
        const oSpeed = Math.hypot(n.vx, n.vz);
        let hitT = null, g = 0;
        if (oSpeed < 0.3) {
          // standing still (moored boats, poles, a stopped boat): an exact sweep
          hitT = staticHit(body, h, v, 4.5, o, m);
          if (hitT !== null) g = Math.max(-1, n.g0 - v * hitT);
        } else {
          // moving: step through time finely enough not to skip past it
          const rvx = n.vx - ux, rvz = n.vz - uz;
          const dtS = clamp((body.radius + o.radius + 0.4) / Math.max(0.1, Math.hypot(rvx, rvz)), 0.06, 0.5);
          for (let t = dtS; t <= 4.5; t += dtS) {
            const gt = capsGap(body.x + ux * t, body.z + uz * t, h, body.radius, body.segHalf,
              o.x + n.vx * t, o.z + n.vz * t, o.heading || 0, o.radius, o.segHalf || 0);
            if (gt < m && gt < n.g0 - 0.05) { hitT = t; g = gt; break; }
          }
        }
        if (hitT === null) continue;
        const cosRel = o.anchored ? 1 : Math.cos(wrap((o.heading || 0) - h));
        if (cosRel < -0.6 && oSpeed > 0.5) headOn = true;
        bd = Math.max(bd, (1 - hitT / 5) * (1 + Math.min(1, (m - g) / 2)));
        // how fast we may close on it: match its speed along our way, plus some of the gap
        const along = n.vx * dx + n.vz * dz;
        let lim = Math.max(0, along) + Math.sqrt(2 * brake * Math.max(0, n.g0 - m)) * 0.7;
        // give way to a boat on our right when crossing; a boat on our left gives way to us
        const onRight = n.px * -dz + n.pz * dx > 0;
        const crossing = Math.abs(cosRel) < 0.7 && oSpeed > 0.5;
        if (crossing && !onRight && hitT > 1.5 && !o.isPlayer && !(o.moored || o.anchored)) lim = lim * 2 + 2;
        if (this.o.yieldPlayer && o.isPlayer) lim = Math.min(lim, Math.max(0, n.g0 - m) * 0.3);
        if (lim < limit) { limit = lim; staticBlock = oSpeed < 0.3; }
      }
      let cost = 1.0 * (1 - Math.cos(off)) + (0.25 * Math.abs(wrap(h - body.heading))) / Math.PI + 0.1 * Math.abs(off - this.avoid.off) + 3 * wd + 4 * bd;
      if (headOn && off > 0) cost += 0.6 * off; // meeting head on: bear right (heading decreasing)
      if (!best || cost < best.cost) best = { cost, off, clear, limit, staticBlock };
    }
    let wallLimit = best.clear < Rw ? Math.sqrt(2 * brake * Math.max(0, best.clear - c.L * 0.5 - 1)) + 0.8 : Infinity;
    // can it actually make the turn onto that heading before it runs out of
    // water on the one it's on? (a long hull at speed needs a huge circle)
    const turnBy = Math.abs(wrap(desired + best.off - body.heading));
    if (turnBy > 0.12) {
      const ahead = clearRun(body.x, body.z, Math.sin(body.heading), Math.cos(body.heading), step, Rw, wallR);
      const room = Math.max(1, ahead - c.L * 0.5);
      // arc length to turn by turnBy at speed u is u * turnBy / yawCap(u)
      let u = c.cruise;
      for (let k = 0; k < 3; k++) u = Math.min(c.cruise, (c.yawCap(Math.max(1, u)) * room) / turnBy);
      wallLimit = Math.min(wallLimit, Math.max(1.2, u));
    }
    this.avoid = { off: best.off, wallLimit, bodyLimit: best.limit, staticBlock: best.staticBlock, stale: false };
  }
}
