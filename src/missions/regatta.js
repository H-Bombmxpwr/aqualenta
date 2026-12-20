// The regatta: a gate race against three rival crews in boats like yours.
// Each rival is a full player-type boat (same hull, same physics) driven along
// the course's centreline in its own lane: looking ahead along the path,
// easing off for bends, backing out if it gets stuck. Their skill is a little
// uneven and they ease up or push on a bit depending on where you are, so the
// race stays a race.
import * as THREE from 'three';
import { PlayerBoat } from '../boats/player.js';
import { sdfWorld } from '../world/layout.js';

const NAMES = ['Rossi', 'Verde', 'Viola']; // the rival crews
const COLORS = [0xd8342c, 0x2e9b45, 0x8e3bbf]; // ...and the pennants they fly

// a crew's pennant on a short mast at the stern, so you can tell the boats apart
function pennant(color, length) {
  const g = new THREE.Group();
  const h = Math.max(1.4, Math.min(5, length * 0.3));
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, h, 5), new THREE.MeshLambertMaterial({ color: 0xdddddd }));
  mast.position.y = h / 2;
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.32, 0.7), new THREE.MeshBasicMaterial({ color }));
  flag.position.set(0, h - 0.2, -0.35);
  g.add(mast, flag);
  g.position.set(0, 0.5, -length * 0.36);
  return g;
}

export class Regatta {
  constructor(scene, material) {
    this.scene = scene;
    this.material = material;
    this.rivals = [];
  }

  get active() {
    return this.rivals.length > 0;
  }

  /** line up n rivals around the player's start; path: [{x, z, s}] along the course */
  start(type, path, startPos, finishS, player) {
    this.clear();
    this.path = path;
    this.finishS = finishS;
    this.finished = [];
    const h = startPos.h, fx = Math.sin(h), fz = Math.cos(h), rx = fz, rz = -fx;
    const L = player.spec.length, B = player.beam;
    // a staggered grid: beside the player if there's room, then behind
    const slots = [[1, 0], [-1, 0], [0, -1], [1, -1], [-1, -1], [0, -2], [1, -2], [-1, -2], [0, -3]];
    let k = 0;
    for (const [side, row] of slots) {
      if (this.rivals.length >= 3) break;
      const x = startPos.x + rx * side * (B + 1.4) + fx * row * (L + 3);
      const z = startPos.z + rz * side * (B + 1.4) + fz * row * (L + 3);
      if (sdfWorld(x, z) < B * 0.5 + 0.6) continue;
      if (Math.hypot(x - startPos.x, z - startPos.z) < B) continue;
      const b = new PlayerBoat(this.scene, this.material, type);
      b.isPlayer = false;
      b.root.add(pennant(COLORS[k], player.spec.length));
      b.place(x, z, h);
      b.updateVisual(0);
      const lane = side * Math.min(1.6, B * 0.6);
      this.rivals.push({
        b, lane, grid: { x, z }, name: NAMES[k],
        skill: 0.86 + 0.1 * Math.random(), s: 0, i: 0, stuck: 0, back: 0, done: false,
      });
      k++;
    }
  }

  clear() {
    for (const r of this.rivals) {
      this.scene.remove(r.b.root);
      r.b.root.traverse((o) => o.geometry && o.geometry.dispose());
    }
    this.rivals = [];
  }

  /** nearest point on the path to (x, z), searching from index i; returns { i, s } */
  progress(x, z, i0 = 0) {
    const P = this.path;
    let best = i0, bd = Infinity;
    for (let i = Math.max(0, i0 - 5); i < Math.min(P.length, i0 + 60); i++) {
      const d = (P[i].x - x) ** 2 + (P[i].z - z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return { i: best, s: P[best].s };
  }

  _at(s, i0) {
    const P = this.path;
    let i = i0;
    while (i < P.length - 1 && P[i + 1].s < s) i++;
    const a = P[i], b = P[Math.min(P.length - 1, i + 1)];
    const t = b.s > a.s ? Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s))) : 0;
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    return { x: a.x + dx * t, z: a.z + dz * t, dx: dx / l, dz: dz / l, i };
  }

  /** hold the grid until the start (waiting), then race; playerS: the player's progress */
  step(dt, waiting, playerS, time) {
    for (const r of this.rivals) {
      const b = r.b;
      if (waiting) {
        b.place(r.grid.x, r.grid.z, b.heading);
        b.step(dt, { throttle: 0, steer: 0, boost: false });
        continue;
      }
      const pr = this.progress(b.x, b.z, r.i);
      r.i = pr.i; r.s = pr.s;
      if (!r.done && r.s >= this.finishS - 2) { r.done = true; r.time = time; this.finished.push(r); }
      if (r.done) { b.step(dt, { throttle: 0, steer: 0, boost: false }); continue; }
      const v = b.speed;
      // keep it close: ease off well ahead of you, push on well behind
      const gap = r.s - playerS;
      const push = gap > 60 ? -0.08 : gap < -60 ? 0.07 : 0;
      // look ahead along the course, in this rival's lane (narrowed where the canal is)
      const look = Math.max(8, Math.min(30, 6 + v * 0.9));
      const a = this._at(r.s + look, r.i);
      let lane = r.lane;
      if (sdfWorld(a.x + a.dz * lane, a.z - a.dx * lane) < b.beam * 0.5 + 0.8) lane *= 0.2;
      const tx = a.x + a.dz * lane, tz = a.z - a.dx * lane;
      const want = Math.atan2(tx - b.x, tz - b.z);
      let err = want - b.heading;
      err = Math.atan2(Math.sin(err), Math.cos(err));
      // the bend ahead sets the pace
      const p1 = this._at(r.s + 6, r.i), p2 = this._at(r.s + 6 + Math.max(18, v * 2), r.i);
      const bend = Math.acos(Math.max(-1, Math.min(1, p1.dx * p2.dx + p1.dz * p2.dz)));
      const vT = (b.vTop || 10) * (r.skill + push) * Math.max(0.35, 1 - bend * 0.6) * (Math.abs(err) > 0.7 ? 0.5 : 1);
      let throttle = vT > v + 0.3 ? 1 : v > vT + 1 ? -0.5 : 0.35;
      let steer = Math.max(-1, Math.min(1, -err * 2.4));
      // wedged: back out with the wheel the other way, then carry on
      r.stuck = throttle > 0.5 && v < 0.5 ? r.stuck + dt : Math.max(0, r.stuck - dt);
      if (r.stuck > 2) { r.back = 1.3; r.stuck = 0; }
      if (r.back > 0) { r.back -= dt; throttle = -0.8; steer = -steer; }
      b.step(dt, { throttle, steer, boost: false });
    }
  }

  /** the player's place (1 = leading) given their progress along the course */
  place(playerS) {
    let ahead = 0;
    for (const r of this.rivals) if (r.done || r.s > playerS) ahead++;
    return ahead + 1;
  }

  updateVisual(dt, night) {
    for (const r of this.rivals) { r.b.setNight(night); r.b.updateVisual(dt); }
  }
}
