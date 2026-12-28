
// AI boats wandering the canals and lagoons around the player: the same boats
// the player can drive (see trafficSpecs.js). Each is driven by a Pilot (the
// same brain as the player's autopilot): it keeps right, rounds corners at a
// speed it can make, steers round and slows for boats, moored boats and
// poles, gives way to the player, pulls over for sirens and horns, and cruises
// the open lake freely. They are real bodies too: they have mass, they are
// shoved by collisions (physics/collide.js) and they bounce off the quays.
// Now and then one launches out of a shipyard's boatshed; they spawn and
// despawn out of sight.
import { EXTRA_OBSTACLES, SEAS, seaLift } from '../physics/extras.js';
import { TIDE } from '../environment/tide.js';
import * as THREE from 'three';
import { MeshBuilder } from '../world/meshbuilder.js';
import { modelGondolier, modelOar, maskGeometry, MASK_MAT } from './models.js';
import { TRAFFIC_SPECS, TRAFFIC_WEIGHTS, SHIPYARD_TYPES } from './trafficSpecs.js';
import { squeroSide } from '../world/cell/plan.js';
import { Pilot, yawCommand } from '../navigation/pilot.js';
import { S, toGrid, toWorld, edgeOn, edgeNodes, edgeMajor, edgeHW, edgeBetween, cellOpen, sdfWorld, edgeAdjCells, slab } from '../world/layout.js';
import { collideWalls } from '../physics/collide.js';
import { makeSternLight } from '../environment/nightLights.js';
import { Wake, wakeFor } from './wake.js';
import { windRel } from '../environment/wind.js';
import { regionAtPoint } from '../world/regions/index.js';
const BIG = ['barge', 'garbage', 'cruise'];

const isWide = (axis, i, j) => edgeMajor(axis, i, j) || edgeHW(axis, i, j) >= 7;

// open-water edge with room for a 104 m barge: every cell around both ends is
// water and nothing (islands, lighthouses) is close to the line
function lakeEdge(axis, i, j) {
  if (!edgeOn(axis, i, j)) return false;
  for (const [ni, nj] of edgeNodes(axis, i, j))
    for (let a = -1; a <= 0; a++) for (let b = -1; b <= 0; b++) if (!cellOpen(ni + a, nj + b)) return false;
  const [na, nb] = edgeNodes(axis, i, j);
  for (const t of [0, 0.5, 1]) {
    const [x, z] = toWorld((na[0] + (nb[0] - na[0]) * t) * S, (na[1] + (nb[1] - na[1]) * t) * S);
    if (sdfWorld(x, z) < 30) return false;
  }
  return true;
}

// a lake edge with room for a 190 m, 30 m-wide ship to turn
function roomyEdge(axis, i, j) {
  const [na, nb] = edgeNodes(axis, i, j);
  for (const t of [-0.5, 0, 0.5, 1, 1.5]) {
    const [x, z] = toWorld((na[0] + (nb[0] - na[0]) * t) * S, (na[1] + (nb[1] - na[1]) * t) * S);
    if (sdfWorld(x, z) < 55) return false; // (the distance field tops out at 60 m)
  }
  return true;
}

// open water: both cells beside the edge are lake
function openEdge(axis, i, j) {
  const [ca, cb] = edgeAdjCells(axis, i, j);
  return cellOpen(ca[0], ca[1]) && cellOpen(cb[0], cb[1]);
}

// mix: the hour's multipliers on the weights (life/schedule.js)
function pickType(wide, mix = {}) {
  const col = wide ? 0 : 1;
  const entries = Object.entries(TRAFFIC_WEIGHTS);
  const wt = (k, w) => w[col] * (mix[k] ?? 1);
  let r = Math.random() * entries.reduce((s, [k, w]) => s + wt(k, w), 0);
  for (const [k, w] of entries) {
    r -= wt(k, w);
    if (r <= 0) return k;
  }
  return 'gondola';
}

// steer round a closed loop of world points: aim 60 m ahead along it, and hold
// back (or stop) for anything in the way
function loopSteer(b, ctx, pts) {
  const N = pts.length;
  let i = b.loopI;
  for (let k = 0; k < 3; k++) { // move on to the next point once we're past this one
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % N];
    const t = ((b.x - ax) * (bx - ax) + (b.z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1);
    if (t < 1) break;
    i = (i + 1) % N;
  }
  b.loopI = i;
  let [tx, tz] = pts[(i + 1) % N], left = 60 - Math.hypot(tx - b.x, tz - b.z);
  for (let k = 2; left > 0 && k < N; k++) {
    const [px, pz] = pts[(i + k - 1) % N], [qx, qz] = pts[(i + k) % N], l = Math.hypot(qx - px, qz - pz);
    const u = Math.min(1, left / (l || 1));
    tx = px + (qx - px) * u; tz = pz + (qz - pz) * u; left -= l;
  }
  let speed = b.spec.speed * 0.6;
  const fx = Math.sin(b.heading), fz = Math.cos(b.heading);
  for (const o of ctx.bodies) {
    const dx = o.x - b.x, dz = o.z - b.z, ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
    if (ahead > 0 && side < b.spec.beam / 2 + (o.radius || 2) + 6) {
      const gap = ahead - b.spec.L / 2 - (o.radius || 2);
      speed = Math.min(speed, Math.max(0, (gap - 15) * 0.15));
    }
  }
  return { speed, heading: Math.atan2(tx - b.x, tz - b.z) };
}

export class Traffic {
  constructor(scene, material, spray) {
    this.scene = scene;
    this.material = material;
    this.spray = spray;
    this.boats = [];
    this.max = 12;
    this.density = 1;
    this.mix = {};
    this.geo = {};
    this.maskGeo = {};
    for (const [k, spec] of Object.entries(TRAFFIC_SPECS)) {
      const b = new MeshBuilder(false);
      spec.model(b);
      this.geo[k] = b.build();
      if (spec.scale) this.geo[k].scale(spec.scale, spec.scale, spec.scale);
      // keeps the water out of open hulls (see models.MASK_MAT)
      this.maskGeo[k] = maskGeometry(b, spec.scale || 1);
    }
    const gb = new MeshBuilder(false);
    modelGondolier(gb);
    this.geo.gondolier = gb.build();
    const ob = new MeshBuilder(false);
    modelOar(ob);
    this.geo.oar = ob.build();
    this.spawnTimer = 0;
    this.launched = new Map(); // boatshed side -> time of its last launch
    this.time = 0;
    this.bargeChance = 0.05; // per spawn on a suitable lake edge, and at most one about
    this.cruiseChance = 0.025; // the cruise ship: rarer, and needs a lot of room
    this.sailChance = 0.2; // lake sailboats, up to three at a time
  }

  /** stern lights on after dark */
  setNight(on) {
    if (on === this.night) return;
    this.night = on;
    for (const b of this.boats) b.stern.visible = on;
  }

  /** someone else's boat, in a shared world (net/sharedTraffic.js): drawn and bumped as any other, moved by what's heard of it */
  add(type, x, z, heading, speed) {
    const b = this._create(type, null, null, 0, x, z);
    Object.assign(b, { heading, speed, vf: speed, vx: Math.sin(heading) * speed, vz: Math.cos(heading) * speed });
    return b;
  }

  drop(b) {
    this._remove(b);
    this.boats.splice(this.boats.indexOf(b), 1);
  }

  setMax(n) {
    this.max = n;
  }

  /** the hour's traffic (life/schedule.js): density scales how many, mix which kinds */
  setSchedule(phase) {
    this.density = phase.density;
    this.mix = phase.mix;
  }

  clear() {
    for (const b of this.boats) this._remove(b);
    this.boats = [];
  }

  _remove(b) {
    if (this.scene) this.scene.remove(b.root);
    if (this.spray) this.spray.acc.delete(b.id);
    if (b.wake) b.wake.dispose();
  }

  _spawn(player) {
    if (Math.random() < 0.15 && this._launch(player)) return;
    const [gx, gz] = toGrid(player.x, player.z);
    const pci = Math.floor(gx / S), pcj = Math.floor(gz / S);
    for (let attempt = 0; attempt < 12; attempt++) {
      const ang = Math.random() * Math.PI * 2;
      const r = 1.5 + Math.random() * 2.5;
      const ci = pci + Math.round(Math.cos(ang) * r), cj = pcj + Math.round(Math.sin(ang) * r);
      const axis = Math.random() < 0.5 ? 0 : 1;
      if (!edgeOn(axis, ci, cj)) continue;
      const [na, nb] = edgeNodes(axis, ci, cj);
      const t = 0.2 + Math.random() * 0.6;
      const [x, z] = toWorld((na[0] + (nb[0] - na[0]) * t) * S, (na[1] + (nb[1] - na[1]) * t) * S);
      const dp = Math.hypot(x - player.x, z - player.z);
      // at speed, boats appear further off (not popping in just ahead of the bow)
      const fast = Math.max(0, player.speed || 0);
      const minD = Math.min(200, 70 + fast * 6);
      if (dp < minD || dp > 330) continue;
      if (this.shared?.others.some((r) => Math.hypot(r.x - x, r.z - z) < 90)) continue; // (nor beside another player)
      // and not right ahead in plain view when going fast: ahead, only far off
      if (fast > 8) {
        const ahead = ((x - player.x) * Math.sin(player.heading) + (z - player.z) * Math.cos(player.heading)) / dp;
        if (ahead > 0.5 && dp < 260) continue;
      }
      // not in the reeds, on a dike or against a quay: clear water all along
      // the edge (the regions' lagoons are full of land the canal graph can't see)
      let clear = true;
      for (const f of [0.1, 0.3, 0.5, 0.7, 0.9]) {
        const [qx, qz] = toWorld((na[0] + (nb[0] - na[0]) * f) * S, (na[1] + (nb[1] - na[1]) * f) * S);
        if (sdfWorld(qx, qz) < 7) { clear = false; break; }
      }
      if (!clear) continue;
      const wide = isWide(axis, ci, cj);
      let type = pickType(wide, this.mix);
      if (TRAFFIC_SPECS[type].wideOnly && !wide) type = 'gondola';
      const lake = lakeEdge(axis, ci, cj);
      // the big ships (barge, garbage barge, liner): only ever one about at a time
      // (the port's own loop barges aside)
      const bigOut = this.boats.some((o) => BIG.includes(o.type) && !o.loop);
      if (lake && !bigOut && Math.random() < this.cruiseChance && roomyEdge(axis, ci, cj)) {
        if (dp < 230) continue; // appears far off
        type = 'cruise';
      } else if (lake && !bigOut && Math.random() < this.bargeChance) {
        if (dp < 200) continue; // big ships appear far off
        type = Math.random() < 0.4 ? 'garbage' : 'barge';
      } else if (lake && Math.random() < this.sailChance && this.boats.filter((o) => o.type === 'sailboat').length < 4) {
        type = 'sailboat';
      } else if (TRAFFIC_SPECS[type].lakeOnly) continue;
      else if (TRAFFIC_SPECS[type].canalOnly && openEdge(axis, ci, cj)) {
        // no gondolas out on open water: a sailboat, or a motorboat
        if (lake && this.boats.filter((o) => o.type === 'sailboat').length < 4) type = 'sailboat';
        else {
          for (let k = 0; k < 12 && (TRAFFIC_SPECS[type].canalOnly || TRAFFIC_SPECS[type].lakeOnly); k++) type = pickType(true, this.mix);
          if (TRAFFIC_SPECS[type].canalOnly || TRAFFIC_SPECS[type].lakeOnly) continue;
        }
      }
      // vaporettos: at most two about, and only well out of the way
      if (type === 'vaporetto' && (dp < 150 || this.boats.filter((o) => o.type === 'vaporetto').length >= 2)) continue;
      // keep clear of every existing boat (their length plus ours, with room to spare)
      const L = TRAFFIC_SPECS[type].L;
      if (this.boats.some((o) => Math.hypot(o.x - x, o.z - z) < (o.spec.L + L) / 2 + 8)) continue;
      const fwd = Math.random() < 0.5;
      const [a, b] = fwd ? [na, nb] : [nb, na];
      this._create(type, a, b, fwd ? t : 1 - t, x, z);
      return;
    }
  }

  /** put a boat of `type` on the canal a->b at fraction t (world x, z); null if something's already there */
  spawnAt(type, a, b, t, x, z) {
    const L = TRAFFIC_SPECS[type].L;
    if (this.boats.some((o) => Math.hypot(o.x - x, o.z - z) < (o.spec.L + L) / 2 + 4)) return null;
    return this._create(type, a, b, t, x, z);
  }

  _create(type, a, b, t, x, z) {
    const spec = TRAFFIC_SPECS[type];
    const root = new THREE.Group();
    const hull = new THREE.Mesh(this.geo[type], this.material);
    hull.castShadow = true;
    root.add(hull);
    if (this.maskGeo[type]) {
      const mask = new THREE.Mesh(this.maskGeo[type], MASK_MAT);
      mask.renderOrder = 1;
      root.add(mask);
    }
    let gondolier = null, oar = null;
    if (type === 'gondola') {
      gondolier = new THREE.Mesh(this.geo.gondolier, this.material);
      gondolier.castShadow = true;
      gondolier.position.set(0, 0.56, -4.2);
      root.add(gondolier);
      oar = new THREE.Mesh(this.geo.oar, this.material);
      oar.position.set(-0.15, 1.3, -3.75);
      root.add(oar);
    }
    if (spec.glow) root.add(spec.glow()); // the liner's lit windows
    const stern = makeSternLight(spec.L);
    stern.visible = !!this.night;
    root.add(stern);
    if (this.scene) this.scene.add(root);
    const base = spec.base;
    const caps = {
      L: spec.L,
      halfBeam: spec.beam / 2,
      cruise: spec.speed,
      narrowSpeed: spec.narrowSpeed,
      yawCap: (v) => spec.turn * Math.min(1, 0.35 + v / 3) * 0.85,
      brake: () => Math.min(4, base.thrust * (base.reverse ?? 0.45) * 0.9 + 0.4),
    };
    const pilot = new Pilot(caps, {
      // keep right, but leave room for the boats moored along the quays
      lane: (hw, major, open) => (BIG.includes(type) ? 0 : open ? 3 + spec.beam : type === 'gondola' ? Math.min(hw * 0.25, Math.max(0, hw - 2.8)) : Math.min(hw * 0.35, Math.max(0, hw - spec.beam / 2 - 2.1))),
      straightBias: type === 'vaporetto' ? 3 : 1.4,
      allow: spec.lakeOnly ? (p, q) => lakeEdge(...edgeBetween(p, q))
        : spec.wideOnly ? (p, q) => isWide(...edgeBetween(p, q))
          : spec.canalOnly ? (p, q) => !openEdge(...edgeBetween(p, q)) : null,
      mode: spec.lakeOnly ? 'lake' : spec.canalOnly ? 'canal' : 'any',
      yieldPlayer: true,
      seekAfter: [15, 45],
    });
    const boat = {
      type, spec, root, hull, gondolier, oar, pilot, stern,
      x, z, heading: 0, vx: 0, vz: 0, vf: 0, yawRate: 0, speed: 0,
      // as a physics body
      mass: spec.mass, inertia: spec.inertia, radius: spec.beam / 2, segHalf: Math.max(0, spec.L / 2 - spec.beam / 2), L: spec.L,
      e: base.bounce ?? 0.25,
      caps: { accel: Math.min(3.5, base.thrust * 0.6), brake: caps.brake(), response: Math.min(5, base.response), latDrag: base.latDrag },
      phase: Math.random() * 10,
      wake: spec.wake && this.scene ? new Wake(this.scene, wakeFor({ ...base, length: spec.L, halfBeam: spec.beam / 2, sail: base.sail || type.startsWith('sail') })) : null,
      id: Math.random(), yieldT: 0, shiftMax: 0, rock: 0, ctx: { bodies: [], obstacles: [] }, ctxT: 0,
    };
    boat.self = boat;
    boat.onImpact = (nx, nz, dv) => { boat.rock = Math.min(1, boat.rock + dv * 0.4); };
    let laneDir = null;
    if (spec.lakeOnly || !a) pilot.start(boat); // (no canal edge: a lake boat, or a region's loop boat, which _loopBoats steers)
    else {
      pilot.startEdge(a, b, boat);
      // Spawn already in the lane, pointing along the canal. (Spawned on the
      // centreline, the first leg of the route cuts sideways to the lane, and a
      // long, slow-turning boat like the vaporetto starts out across the canal.)
      const ed = pilot.route._edge(a, b); // (route.edge is already the last edge it planned)
      if (ed) {
        const [gx, gz] = toGrid(x, z);
        const al = Math.max(0, Math.min(S, (gx - ed.ax) * ed.dx + (gz - ed.az) * ed.dz));
        const [lx, lz] = toWorld(ed.ax + ed.dx * al, ed.az + ed.dz * al);
        const [fx, fz] = toWorld(ed.ax + ed.dx * (al + 4), ed.az + ed.dz * (al + 4));
        if (sdfWorld(lx, lz) > spec.beam / 2 + 0.5) {
          boat.x = x = lx; boat.z = z = lz;
          pilot.startEdge(a, b, boat);
        }
        laneDir = Math.atan2(fx - lx, fz - lz);
      }
    }
    // face along the route, moving at a sensible pace already
    const p = pilot.mode === 'canal' ? pilot.route.at(pilot.route.sProj + 8) : pilot.course.pointAhead(boat, 10);
    boat.heading = laneDir ?? Math.atan2(p.x - x, p.z - z);
    boat.vf = boat.speed = spec.speed * 0.6;
    boat.vx = Math.sin(boat.heading) * boat.vf;
    boat.vz = Math.cos(boat.heading) * boat.vf;
    this.boats.push(boat);
    return boat;
  }

  /** what boat b can see: other boats, the player, moored boats and posts nearby */
  _perceive(b, player, world) {
    const bodies = [], obstacles = [];
    for (const o of this.boats) if (o !== b && Math.abs(o.x - b.x) + Math.abs(o.z - b.z) < 160) bodies.push(o);
    if (player && !player.submerged) bodies.push(player); // (a sub under water is no one's problem)
    for (const r of this.shared?.others || []) if (r.lift > -1.5 && r.lift < 2) bodies.push(r.boat); // (nor run the other players down)
    if (world) world.near(b.x, b.z, b.spec.L > 40 ? 2 : 1, (d) => {
      for (const o of d.obstaclesW) obstacles.push(o);
      for (const m of d.mooredBodies) bodies.push(m);
    });
    for (const o of EXTRA_OBSTACLES) if (Math.abs(o.x - b.x) + Math.abs(o.z - b.z) < 200) obstacles.push(o);
    b.ctx = { bodies, obstacles };
  }

  /**
   * Fixed-step physics + driving for every boat: the pilot decides, the hull
   * answers with its own acceleration, brakes, turn rate and grip, and the
   * quay walls push back.
   */
  step(dt, player, world) {
    for (const b of this.boats) {
      b.px = b.x; b.pz = b.z; b.ph = b.heading; // (drawn between steps: game._blend)
      if (b.owner != null) { this.shared.follow(b, dt); continue; }
      if (--b.ctxT <= 0) { b.ctxT = 3; this._perceive(b, player, world); }
      // pulled over for a siren or a horn: edge right and wait
      if (b.yieldT > 0) {
        b.yieldT -= dt;
        b.ctx.shift = b.shiftMax;
        b.ctx.speedCap = b.yieldSlow ?? 0.3;
      } else { b.ctx.shift = 0; b.ctx.speedCap = Infinity; b.shiftMax = 0; }
      const fx = Math.sin(b.heading), fz = Math.cos(b.heading);
      b.vf = b.vx * fx + b.vz * fz;
      let cmd = b.pilot.update(b, b.ctx, dt);
      if (b.chase && this.pursuit) cmd = this.pursuit.steer(b, { ...cmd }, player, dt);
      const c = b.caps;
      let vf = b.vf;
      let vl = b.vx * fz - b.vz * fx;
      const dv = cmd.speed - vf;
      vf += Math.max(-c.brake * dt, Math.min((cmd.speed < 0 ? c.brake : c.accel) * dt, dv));
      vl -= vl * Math.min(1, c.latDrag * dt);
      const yawMax = b.spec.turn * Math.min(1, 0.35 + Math.abs(vf) / 3);
      const err = Math.atan2(Math.sin(cmd.heading - b.heading), Math.cos(cmd.heading - b.heading));
      const yd = yawCommand(err, yawMax, c.response);
      b.yawRate += (yd - b.yawRate) * Math.min(1, c.response * dt);
      b.heading += b.yawRate * dt;
      const nfx = Math.sin(b.heading), nfz = Math.cos(b.heading);
      b.vx = nfx * vf + nfz * vl;
      b.vz = nfz * vf - nfx * vl;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.vf = b.speed = vf;
      collideWalls(b);
    }
  }

  update(dt, player) {
    this.time += dt;
    for (let i = this.boats.length - 1; i >= 0; i--) {
      const b = this.boats[i];
      const far = Math.hypot(b.x - player.x, b.z - player.z);
      // gone out of range, or hopelessly stuck somewhere out of sight
      if (b.owner != null) continue; // (someone else's, in a shared world: gone when they say so)
      if (far > (b.loop ? 760 : 380) || (!b.loop && !b.chase && b.pilot.stuckCount > 6 && far > 120)) { // (loop boats: seen from across their town)
        if (far > 380) this.shared?.give(b); // (still near another player: it's theirs to run now)
        this._remove(b);
        this.boats.splice(i, 1);
      }
    }
    this.spawnTimer -= dt;
    // open water feels crowded fast: fewer boats out there (60%)
    const [pgx, pgz] = toGrid(player.x, player.z);
    const max = Math.max(2, Math.round(this.max * (this.density ?? 1)));
    // and the regions are quiet places: a few boats in the towns, fewer still
    // out in the marshes, fish farms, ruins and the rest
    const reg = regionAtPoint(pgx, pgz);
    const lim = reg ? Math.max(1, Math.ceil(max * (reg.type === 'town' ? 0.45 : 0.25)))
      : cellOpen(Math.floor(pgx / S), Math.floor(pgz / S)) ? Math.ceil(max * 0.6) : max;
    if (reg && reg.K.trafficLoop) this._loopBoats(player, reg);
    this.lim = lim;
    if (this.boats.length < lim && this.spawnTimer <= 0) {
      this._spawn(player);
      this.spawnTimer = 0.4;
    }

    for (const b of this.boats) {
      b.phase += dt;
      const s = Math.max(0, b.speed);
      const pitch = b.spec.spray ? -Math.min(0.07, s * 0.007) : 0;
      const bl = b.rx !== undefined && Math.abs(b.rx - b.x) + Math.abs(b.rz - b.z) < 30;
      b.root.position.set(bl ? b.rx : b.x, TIDE.h + Math.sin(b.phase * 1.4) * 0.03 + (SEAS.length ? seaLift(b.x, b.z) : 0), bl ? b.rz : b.z); // (up over a big wave)
      let heel = 0;
      if (b.spec.sail) {
        // sail on the side away from the wind (the rig is baked to +x), heeled over
        const w = windRel(b.heading);
        b.hull.scale.x = w > 0 ? -1 : 1;
        heel = Math.sign(w) * 0.1 * Math.sin(Math.abs(w));
      }
      // rocked by a runabout's rooster tail or a barge's shove
      let rock = 0;
      if (b.rock > 0) { b.rock = Math.max(0, b.rock - dt * 0.6); rock = Math.sin(b.phase * 5) * 0.16 * b.rock; }
      const rough = 1 + 6 * (this.chop || 0); // storms toss them about
      b.root.rotation.set(pitch + Math.sin(b.phase * 0.9) * 0.01 * rough, bl ? b.rh : b.heading, heel + rock + Math.sin(b.phase * 1.1) * 0.015 * rough - b.yawRate * 0.08, 'YXZ');
      if (b.gondolier) {
        const stroke = Math.sin(b.phase * 1.6);
        b.gondolier.rotation.x = stroke * 0.12;
        b.oar.rotation.set(stroke * 0.25, stroke * 0.15, 0);
      }
      const state = { x: b.x, z: b.z, heading: b.heading, speed: s, yawRate: b.yawRate, throttle: 0.7, L: b.spec.L, beam: b.spec.beam };
      if (b.wake) b.wake.update(dt, b);
      if (b.spec.spray && this.spray && Math.hypot(b.x - player.x, b.z - player.z) < 150) this.spray.emitBoat(b.id, dt, state, 0.55);
    }
  }

  /**
   * Boats that keep to a region's own loop (its trafficLoop), spawned out of sight at points on it: the port's
   * two working barges round its basin, the fishing town's bragozzi sailing round the town. The region says
   * which boats (loopBoats) and how many (loopCount).
   */
  _loopBoats(player, reg) {
    if ((this.loopT = (this.loopT ?? 0) - 1) > 0) return;
    this.loopT = 30; // (a frame count: try again in half a second)
    const pts = this._loopPts(reg);
    if (!pts) return;
    // (only this loop's boats: one left over from another region's loop has an index into that loop's points)
    const mine = this.boats.filter((b) => b.loop === pts);
    if (mine.length + this.boats.filter((b) => b.loop === 'theirs').length >= (reg.K.loopCount || 2)) return;
    // spread out round the loop: each new one at least an even share of the loop's length (along it) from
    // every other, measured in metres (the points bunch up on the corners, so counting points let them queue
    // nose to tail)
    const cum = [0];
    for (let i = 1; i <= pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i % pts.length]; cum.push(cum[i - 1] + Math.hypot(bx - ax, bz - az)); }
    const per = cum[pts.length], gap = per / ((reg.K.loopCount || 2) + 1);
    const along = (b) => { const [ax, az] = pts[b.loopI], [bx, bz] = pts[(b.loopI + 1) % pts.length]; return cum[b.loopI] + Math.min(Math.hypot(bx - ax, bz - az), Math.hypot(b.x - ax, b.z - az)); };
    const taken = mine.map(along);
    const order = pts.map((_, i) => i).sort(() => Math.random() - 0.5);
    for (const i of order) {
      const [x, z] = pts[i];
      const d = Math.hypot(x - player.x, z - player.z);
      if (d < 150 || d > (reg.K.loopFar || 340)) continue; // out of sight, but not so far it's culled at once
      if (taken.some((s) => { const dd = Math.abs(s - cum[i]); return Math.min(dd, per - dd) < gap; })) continue;
      if (this.boats.some((o) => Math.hypot(o.x - x, o.z - z) < o.spec.L / 2 + 80)) continue; // (nor on top of other traffic)
      const kinds = reg.K.loopBoats || ['barge'];
      const b = this._create(kinds[Math.floor(Math.random() * kinds.length)], null, null, 0, x, z);
      b.loop = pts; b.loopI = i;
      const [nx, nz] = pts[(i + 1) % pts.length];
      b.heading = Math.atan2(nx - x, nz - z);
      b.vx = Math.sin(b.heading) * b.vf; b.vz = Math.cos(b.heading) * b.vf;
      b.pilot.update = (body, ctx) => loopSteer(body, ctx, pts);
      return;
    }
  }

  /** a region's loop in world space, each point eased out from the region's middle until it's in open water
   *  (null if some point can't be: then no boats on it rather than boats run aground) */
  _loopPts(reg) {
    const key = `${reg.kind}${reg.cx | 0},${reg.cz | 0}`;
    if (this._loops?.key === key) return this._loops.pts;
    const [cx, cz] = toWorld(reg.cx, reg.cz);
    let pts = reg.K.trafficLoop(reg).map(([gx, gz]) => toWorld(gx, gz));
    if (reg.K.loopClear) {
      pts = pts.map(([x, z]) => {
        const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1;
        for (let k = 0; k < 16; k++) { const px = x + (dx / l) * k * 20, pz = z + (dz / l) * k * 20; if (sdfWorld(px, pz) > reg.K.loopClear) return [px, pz]; }
        return null;
      });
      // (a point with land all the way out is left out, the loop going round it; too many and there's no loop)
      if (pts.filter((p) => !p).length > pts.length / 4) pts = null;
      else pts = pts.filter((p) => p);
      // and every leg in clear water, or no loop at all
      if (pts) for (let i = 0; pts && i < pts.length; i++) { // (pts goes null mid-loop when a leg crosses land)
        const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length], L = Math.hypot(bx - ax, bz - az);
        for (let t = 0; t <= L; t += 10) if (sdfWorld(ax + ((bx - ax) * t) / L, az + ((bz - az) * t) / L) < reg.K.loopClear * 0.5) { pts = null; break; }
      }
    }
    this._loops = { key, pts };
    return pts;
  }

  /** Boats near the player pull over: radius m, cone = only ahead, hold s, shift m to the side. */
  clearWay(p, { radius, cone = false, hold = 2, shift = 2 }) {
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    for (const b of this.boats) {
      const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz);
      if (d > radius || (cone && dx * fx + dz * fz < Math.abs(dx * fz - dz * fx) * 0.3 - 10)) continue;
      if (BIG.includes(b.type)) continue;
      b.yieldT = Math.max(b.yieldT, hold);
      b.shiftMax = Math.max(b.shiftMax, Math.min(shift, b.spec.L < 12 ? shift : shift * 0.5));
    }
  }

  // Now and then a small boat noses out of a shipyard's boatshed: it starts at the
  // shed door facing across the canal and turns into the lane (small boats only:
  // nothing longer makes that turn).
  _launch(player) {
    const [gx, gz] = toGrid(player.x, player.z);
    const pci = Math.floor(gx / S), pcj = Math.floor(gz / S);
    const sheds = [];
    for (let di = -3; di <= 3; di++) for (let dj = -3; dj <= 3; dj++) for (let s = 0; s < 4; s++) {
      const ci = pci + di, cj = pcj + dj, key = `${ci},${cj},${s}`;
      if ((this.launched.get(key) ?? -1e9) > this.time - 40) continue;
      if (squeroSide(ci, cj, s)) sheds.push([ci, cj, s, key]);
    }
    if (!sheds.length) return false;
    const [ci, cj, s, key] = sheds[Math.floor(Math.random() * sheds.length)];
    const sl = slab(ci, cj);
    const vertical = s < 2;
    const line = s === 0 ? ci * S : s === 1 ? (ci + 1) * S : s === 2 ? cj * S : (cj + 1) * S;
    const face = s === 0 ? sl.x0 : s === 1 ? sl.x1 : s === 2 ? sl.z0 : sl.z1;
    const lo = vertical ? sl.z0 : sl.x0, hi = vertical ? sl.z1 : sl.x1;
    if (hi - lo < 14) return false;
    const along = lo + 6 + Math.random() * (hi - lo - 12);
    const out = Math.sign(line - face) * 1.6; // just outside the shed door
    const g0 = vertical ? [face + out, along] : [along, face + out];
    const [x, z] = toWorld(...g0);
    const dp = Math.hypot(x - player.x, z - player.z);
    if (dp < 25 || dp > 260 || sdfWorld(x, z) < 0.6) return false;
    const a = vertical ? [ci + (s === 1 ? 1 : 0), cj] : [ci, cj + (s === 3 ? 1 : 0)];
    const bN = vertical ? [a[0], a[1] + 1] : [a[0] + 1, a[1]];
    if (!edgeOn(...edgeBetween(a, bN))) return false;
    const t = Math.max(0.05, Math.min(0.95, (along - (vertical ? a[1] : a[0]) * S) / S));
    const type = SHIPYARD_TYPES[Math.floor(Math.random() * SHIPYARD_TYPES.length)];
    if (this.boats.some((o) => Math.hypot(o.x - x, o.z - z) < (o.spec.L + 4) / 2 + 4)) return false;
    const fwd = Math.random() < 0.5;
    const b = this._create(type, fwd ? a : bN, fwd ? bN : a, fwd ? t : 1 - t, x, z);
    const [cx, cz] = toWorld(...(vertical ? [line, along] : [along, line]));
    b.heading = Math.atan2(cx - x, cz - z); // nose out across the canal
    b.vf = b.speed = 0.6;
    b.vx = Math.sin(b.heading) * 0.6;
    b.vz = Math.cos(b.heading) * 0.6;
    this.launched.set(key, this.time);
    return true;
  }

  // Collision circles along each hull (does a boat fit here?)
  obstacles(px, pz, out) {
    for (const b of this.boats) {
      if (Math.hypot(b.x - px, b.z - pz) > b.spec.L / 2 + 26) continue;
      const fx = Math.sin(b.heading), fz = Math.cos(b.heading);
      const n = Math.max(2, Math.round(b.spec.L / 2.4));
      for (let k = 0; k < n; k++) {
        const t = (k / (n - 1) - 0.5) * (b.spec.L - b.spec.beam);
        out.push({ x: b.x + fx * t, z: b.z + fz * t, r: b.spec.beam * 0.5 });
      }
    }
    return out;
  }
}
