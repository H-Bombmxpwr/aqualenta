
// AI boats wandering the canals and lagoons around the player: the same boats
// the player can drive (see trafficSpecs.js). They keep right, slow for boats
// ahead (including the player), pull over for sirens and horns, now and then
// launch out of a shipyard's boatsheds, and spawn/despawn out of sight.
import * as THREE from 'three';
import { MeshBuilder } from '../world/meshbuilder.js';
import { modelGondolier, modelOar } from './models.js';
import { TRAFFIC_SPECS, TRAFFIC_WEIGHTS, SHIPYARD_TYPES } from './trafficSpecs.js';
import { squeroSide } from '../world/cell.js';
import { PathFollower } from '../navigation/pathFollower.js';
import { S, toGrid, toWorld, edgeOn, edgeNodes, edgeMajor, edgeHW, edgeBetween, cellOpen, sdfWorld, edgeAdjCells, slab } from '../world/layout.js';
import { Wake } from './wake.js';
import { windRel } from '../environment/wind.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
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

// open water: both cells beside the edge are lake
function openEdge(axis, i, j) {
  const [ca, cb] = edgeAdjCells(axis, i, j);
  return cellOpen(ca[0], ca[1]) && cellOpen(cb[0], cb[1]);
}

function pickType(wide) {
  const col = wide ? 0 : 1;
  const entries = Object.entries(TRAFFIC_WEIGHTS);
  let r = Math.random() * entries.reduce((s, [, w]) => s + w[col], 0);
  for (const [k, w] of entries) {
    r -= w[col];
    if (r <= 0) return k;
  }
  return 'gondola';
}

export class Traffic {
  constructor(scene, material, spray) {
    this.scene = scene;
    this.material = material;
    this.spray = spray;
    this.boats = [];
    this.max = 12;
    this.geo = {};
    for (const [k, spec] of Object.entries(TRAFFIC_SPECS)) {
      const b = new MeshBuilder(false);
      spec.model(b);
      this.geo[k] = b.build();
      if (spec.scale) this.geo[k].scale(spec.scale, spec.scale, spec.scale);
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
    this.sailChance = 0.2; // lake sailboats, up to three at a time
  }

  setMax(n) {
    this.max = n;
  }

  clear() {
    for (const b of this.boats) this._remove(b);
    this.boats = [];
  }

  _remove(b) {
    this.scene.remove(b.root);
    if (this.spray) this.spray.acc.delete(b.id);
    if (b.wake) {
      this.scene.remove(b.wake.mesh);
      b.wake.mesh.geometry.dispose();
      b.wake.mesh.material.dispose();
    }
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
      if (dp < 70 || dp > 330) continue;
      const wide = isWide(axis, ci, cj);
      let type = pickType(wide);
      if (TRAFFIC_SPECS[type].wideOnly && !wide) type = 'gondola';
      const lake = lakeEdge(axis, ci, cj);
      if (lake && Math.random() < this.bargeChance && !this.boats.some((o) => o.type === 'barge')) {
        if (dp < 200) continue; // big ships appear far off
        type = 'barge';
      } else if (lake && Math.random() < this.sailChance && this.boats.filter((o) => o.type === 'sailboat').length < 4) {
        type = 'sailboat';
      } else if (TRAFFIC_SPECS[type].lakeOnly) continue;
      else if (TRAFFIC_SPECS[type].canalOnly && openEdge(axis, ci, cj)) {
        // no gondolas out on open water: a sailboat, or a motorboat
        if (lake && this.boats.filter((o) => o.type === 'sailboat').length < 4) type = 'sailboat';
        else {
          for (let k = 0; k < 12 && (TRAFFIC_SPECS[type].canalOnly || TRAFFIC_SPECS[type].lakeOnly); k++) type = pickType(true);
          if (TRAFFIC_SPECS[type].canalOnly || TRAFFIC_SPECS[type].lakeOnly) continue;
        }
      }
      // keep clear of every existing boat (their length plus ours, with room to spare)
      const L = TRAFFIC_SPECS[type].L;
      if (this.boats.some((o) => Math.hypot(o.x - x, o.z - z) < (o.spec.L + L) / 2 + 8)) continue;
      const fwd = Math.random() < 0.5;
      const [a, b] = fwd ? [na, nb] : [nb, na];
      this._create(type, a, b, fwd ? t : 1 - t, x, z);
      return;
    }
  }

  _create(type, a, b, t, x, z) {
    const spec = TRAFFIC_SPECS[type];
    const root = new THREE.Group();
    const hull = new THREE.Mesh(this.geo[type], this.material);
    hull.castShadow = true;
    root.add(hull);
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
    this.scene.add(root);
    const path = new PathFollower({
      lane: (hw) => (type === 'barge' ? 0 : type === 'gondola' ? hw * 0.25 : Math.min(hw * 0.42, hw - spec.beam * 0.6 - 0.4)),
      straightBias: type === 'vaporetto' ? 3 : 1.4,
      allow: spec.lakeOnly ? (p, q) => lakeEdge(...edgeBetween(p, q))
        : spec.wideOnly ? (p, q) => isWide(...edgeBetween(p, q))
          : spec.canalOnly ? (p, q) => !openEdge(...edgeBetween(p, q)) : null,
    });
    path.startEdge(a, b, t);
    const wp = path.wps[0];
    this.boats.push({
      type, spec, root, hull, gondolier, oar, path,
      x, z, heading: Math.atan2(wp.x - x, wp.z - z),
      speed: spec.speed * 0.7, phase: Math.random() * 10, yawRate: 0,
      wake: spec.wake ? new Wake(this.scene, { halfBeam: spec.beam * 0.45, sternOffset: -spec.L * 0.45, life: type === 'vaporetto' ? 7 : 5, spread: 0.45, ...(typeof spec.wake === 'object' ? spec.wake : {}) }) : null,
      id: Math.random(), yieldT: 0, shifted: 0, shiftMax: 0, rock: 0,
    });
    return this.boats[this.boats.length - 1];
  }

  update(dt, player) {
    this.time += dt;
    for (let i = this.boats.length - 1; i >= 0; i--) {
      const b = this.boats[i];
      if (Math.hypot(b.x - player.x, b.z - player.z) > 380) {
        this._remove(b);
        this.boats.splice(i, 1);
      }
    }
    this.spawnTimer -= dt;
    // open water feels crowded fast: half as many boats out there
    const [pgx, pgz] = toGrid(player.x, player.z);
    const lim = cellOpen(Math.floor(pgx / S), Math.floor(pgz / S)) ? Math.ceil(this.max / 2) : this.max;
    if (this.boats.length < lim && this.spawnTimer <= 0) {
      this._spawn(player);
      this.spawnTimer = 0.4;
    }

    for (const b of this.boats) {
      const wp = b.path.update(b.x, b.z);
      const desired = Math.atan2(wp.x - b.x, wp.z - b.z);
      const err = wrap(desired - b.heading);
      const turnRate = b.spec.turn;
      const dh = Math.max(-turnRate * dt, Math.min(turnRate * dt, err * 1.6 * dt));
      b.heading += dh;
      b.yawRate = dh / Math.max(dt, 1e-4);

      // cruise speed, slower in narrow canals and corners
      let target = b.spec.speed;
      if (wp.hw < 5.5 && b.spec.narrowSpeed) target = Math.min(target, b.spec.narrowSpeed);
      const up = b.path.upcoming(b.x, b.z, 25);
      if (up.turn > 0.5) target = Math.min(target, Math.max(2, b.spec.speed * 0.45));
      if (Math.abs(err) > 0.5) target *= 0.5;
      // pulled over for a siren or a horn: ease toward the right-hand side and wait
      if (b.yieldT > 0) {
        b.yieldT -= dt;
        target = Math.min(target, b.yieldSlow ?? 0.3);
        if (b.shifted < b.shiftMax) {
          const rx = Math.cos(b.heading), rz = -Math.sin(b.heading), step = Math.min(b.shiftMax - b.shifted, 1.6 * dt);
          if (sdfWorld(b.x + rx * (step + b.spec.beam * 0.5 + 0.6), b.z + rz * (step + b.spec.beam * 0.5 + 0.6)) > 0) {
            b.x += rx * step; b.z += rz * step; b.shifted += step;
          }
        }
      } else if (b.shifted > 0) {
        // back into the lane
        const rx = Math.cos(b.heading), rz = -Math.sin(b.heading), step = Math.min(b.shifted, 0.8 * dt);
        b.x -= rx * step; b.z -= rz * step; b.shifted -= step;
      }

      // give way to anything ahead
      const fx = Math.sin(b.heading), fz = Math.cos(b.heading);
      const check = (ox, oz, rad) => {
        const dx = ox - b.x, dz = oz - b.z;
        const ahead = dx * fx + dz * fz;
        const lat = Math.abs(dx * fz - dz * fx);
        if (ahead > 0 && ahead < b.spec.L * 0.5 + 10 + b.speed && lat < rad + b.spec.beam) {
          target = Math.min(target, Math.max(0, (ahead - b.spec.L * 0.5 - 3) * 0.3));
        }
      };
      check(player.x, player.z, 1.2);
      // other boats: check their bow, middle and stern, not just the centre, so long
      // hulls are respected. When two boats each wait for the other (crossing at a
      // junction) the lower id goes first, so they never deadlock.
      const blocker = b.blocker;
      b.blocker = null;
      for (const o of this.boats) {
        if (o === b || Math.abs(o.x - b.x) + Math.abs(o.z - b.z) > 80) continue;
        if (o.blockerPrev === b && b.id < o.id) continue;
        const before = target;
        const ofx = Math.sin(o.heading) * o.spec.L * 0.45, ofz = Math.cos(o.heading) * o.spec.L * 0.45;
        for (const k of [-1, 0, 1]) check(o.x + ofx * k, o.z + ofz * k, o.spec.beam * 0.6);
        if (target < before) b.blocker = o;
      }
      b.blockerPrev = blocker;
      b.speed += (target - b.speed) * Math.min(1, dt * (target < b.speed ? 1.2 : 0.6));
      b.x += fx * b.speed * dt;
      b.z += fz * b.speed * dt;

      b.phase += dt;
      const s = b.speed;
      const pitch = b.spec.spray ? -Math.min(0.07, s * 0.007) : 0;
      b.root.position.set(b.x, Math.sin(b.phase * 1.4) * 0.03, b.z);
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
      b.root.rotation.set(pitch + Math.sin(b.phase * 0.9) * 0.01, b.heading, heel + rock + Math.sin(b.phase * 1.1) * 0.015 - b.yawRate * 0.08, 'YXZ');
      if (b.gondolier) {
        const stroke = Math.sin(b.phase * 1.6);
        b.gondolier.rotation.x = stroke * 0.12;
        b.oar.rotation.set(stroke * 0.25, stroke * 0.15, 0);
      }
      const state = { x: b.x, z: b.z, heading: b.heading, speed: s, yawRate: b.yawRate, throttle: 0.7, L: b.spec.L, beam: b.spec.beam };
      if (b.wake) b.wake.update(dt, state);
      if (b.spec.spray && this.spray && Math.hypot(b.x - player.x, b.z - player.z) < 150) this.spray.emitBoat(b.id, dt, state, 0.55);
    }
    this._separate(dt);
  }

  // Gently push apart any boats whose hulls overlap (sampled bow / middle / stern).
  _separate(dt) {
    const pts = (b) => {
      const fx = Math.sin(b.heading) * (b.spec.L - b.spec.beam) * 0.5, fz = Math.cos(b.heading) * (b.spec.L - b.spec.beam) * 0.5;
      return [[b.x - fx, b.z - fz], [b.x, b.z], [b.x + fx, b.z + fz]];
    };
    const bs = this.boats;
    for (let i = 0; i < bs.length; i++)
      for (let j = i + 1; j < bs.length; j++) {
        const A = bs[i], B = bs[j];
        if (Math.hypot(A.x - B.x, A.z - B.z) > (A.spec.L + B.spec.L) / 2 + 2) continue;
        const minD = (A.spec.beam + B.spec.beam) * 0.5 + 0.3;
        let best = null;
        for (const p of pts(A)) for (const q of pts(B)) {
          const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
          if (d < minD && (!best || d < best.d)) best = { d, dx: p[0] - q[0], dz: p[1] - q[1] };
        }
        if (!best) continue;
        const len = best.d || 1e-3;
        const ux = best.d ? best.dx / len : 1, uz = best.d ? best.dz / len : 0;
        const push = Math.min(minD - best.d, 3 * dt + (minD - best.d) * 0.3);
        A.x += ux * push * 0.5; A.z += uz * push * 0.5;
        B.x -= ux * push * 0.5; B.z -= uz * push * 0.5;
        // the one behind slows down
        const behind = (Math.sin(A.heading) * (B.x - A.x) + Math.cos(A.heading) * (B.z - A.z)) > 0 ? A : B;
        behind.speed *= 0.9;
      }
  }

  /** Boats near the player pull over: radius m, cone = only ahead, hold s, shift m to the side. */
  clearWay(p, { radius, cone = false, hold = 2, shift = 2 }) {
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    for (const b of this.boats) {
      const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz);
      if (d > radius || (cone && dx * fx + dz * fz < Math.abs(dx * fz - dz * fx) * 0.3 - 10)) continue;
      if (b.type === 'barge') continue;
      b.yieldT = Math.max(b.yieldT, hold);
      b.shiftMax = Math.max(b.shiftMax, Math.min(shift, b.spec.L < 12 ? shift : shift * 0.5));
    }
  }

  /** The barge's momentum: small boats overlapping its hull are pushed out to the side. */
  shove(p) {
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading), rx = fz, rz = -fx;
    const hl = p.L * 0.5, hb = p.beam * 0.5;
    for (const b of this.boats) {
      if (b.type === 'barge') continue;
      const dx = b.x - p.x, dz = b.z - p.z;
      const lz = dx * fx + dz * fz, lx = dx * rx + dz * rz;
      const r = b.spec.beam * 0.5 + 0.5;
      if (Math.abs(lz) > hl + b.spec.L * 0.4 || Math.abs(lx) > hb + r) continue;
      const out = (hb + r - Math.abs(lx)) * Math.sign(lx || 1);
      b.x += rx * out; b.z += rz * out;
      b.speed *= 0.6;
      b.rock = 1;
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
    b.speed = 0.6;
    this.launched.set(key, this.time);
    return true;
  }

  // Collision circles along each hull, for the player.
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
