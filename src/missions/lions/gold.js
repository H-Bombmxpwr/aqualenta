// Gold lions: the rarest, found only by luck. Now and then one washes up adrift on a bit of wreckage, near a shore a
// few hundred metres from you; it glints by day and glows by night, and if nobody comes for it it drifts off again.
// No clue or chart leads to one, though the radio may have heard something.
import * as THREE from 'three';
import { sdfWorld } from '../../world/layout.js';
import { TIDE } from '../../environment/tide.js';
import { RAFT_DECK, lionLights } from './models.js';

const EVERY = [360, 840], FIRST = [240, 480]; // s between them (6-14 min of play), and before the first
const LIFE = 420; // s it stays (7 min)
const between = ([a, b]) => a + Math.random() * (b - a);
// (clockwise from north as the big map draws it: +z is north, +x is west)
const DIRS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

export class GoldLions {
  /** lions: the collection they belong to (index.js), for its shapes and hooks; onFound(): one's been picked up */
  constructor(lions, onFound) {
    this.L = lions;
    this.onFound = onFound;
    this.haloMat = lions.haloMat.clone();
    this.haloMat.color.set(0xffd84a);
    this.list = []; // adrift right now (one at most)
    this.next = between(FIRST);
    this.t = 0;
  }

  clear() { for (const l of this.list.splice(0)) this.L.group.remove(l.root); }

  /** (they glow softer than the others: they're found by luck, not seen from miles off) */
  setNight(o) { this.haloMat.opacity = o * 0.4; }

  update(dt, player) {
    this.t += dt;
    if (!this.list.length && (this.next -= dt) <= 0) {
      this.next = between(EVERY);
      for (let k = 0; k < 60; k++) {
        const a = Math.random() * Math.PI * 2, d = 220 + Math.random() * 430;
        const x = player.x + Math.sin(a) * d, z = player.z + Math.cos(a) * d, s = sdfWorld(x, z);
        if (s < 3.5 || s > 40) continue; // in the water, near a shore: washed up
        this.spawn(x, z);
        this._rumour(player, x, z);
        break;
      }
    }
    for (const l of this.list.slice()) {
      l.life += dt;
      const d = Math.hypot(l.x - player.x, l.z - player.z);
      l.root.position.y = TIDE.h + Math.sin(this.t * 1.3 + l.phase) * 0.08;
      l.root.rotation.z = Math.sin(this.t * 0.9 + l.phase) * 0.05;
      l.root.rotation.y += dt * 0.05; // (turning slowly as it drifts)
      // a glint every couple of seconds, seen from far off; it's there to be spotted
      const g = Math.max(0, Math.sin(this.t * 2.6 + l.phase)) ** 8;
      l.glint.scale.setScalar(d < 420 ? 0.4 + g * 3.2 : 0.01);
      l.glint.material.opacity = Math.min(0.75, g * 1.1);
      if (d < 260 && !l.told) { l.told = true; this.L.h.ui.toast('Something gold is glinting out on the water, not far off', 4500); }
      const drifted = l.life > LIFE && d > 150, reached = d < 12 && (player.lift || 0) < 12;
      if (!drifted && !reached) continue;
      this.L.group.remove(l.root);
      this.list.splice(this.list.indexOf(l), 1);
      if (!drifted) this.onFound();
    }
  }

  spawn(x, z) {
    const { geos, mat, group, glintMat } = this.L;
    const root = new THREE.Group(), mesh = new THREE.Mesh(geos.gold, mat);
    root.position.set(x, TIDE.h, z);
    root.rotation.y = Math.random() * Math.PI * 2;
    mesh.position.y = RAFT_DECK;
    mesh.scale.setScalar(0.8);
    mesh.castShadow = true;
    root.add(new THREE.Mesh(geos.raft, mat), mesh);
    group.add(root);
    this.list.push({ x, z, root, ...lionLights(mesh, glintMat, this.haloMat, 8), life: 0, phase: Math.random() * 6, told: false });
  }

  /** now and then (one in five) the radio mentions it: only a rough direction, up to 40 degrees out, a wide stretch
   *  of water to search, no marker */
  _rumour(player, x, z) {
    const { radio } = this.L.h;
    if (!radio || Math.random() > 0.2) return;
    const a = Math.atan2(x - player.x, z - player.z) + (Math.random() - 0.5) * 1.4;
    const deg = ((Math.atan2(-Math.sin(a), Math.cos(a)) * 180) / Math.PI + 360) % 360, dir = DIRS[Math.round(deg / 45) % 8];
    const lines = [
      `A fisherman swears he saw something gold bobbing along a shore, somewhere off to the ${dir}. He wouldn’t say where.`,
      `Rumour on the quays: a glint of gold washed up somewhere ${dir} of here. Could be anything. Could be a lion.`,
      `Gulls making a fuss over something shiny along the shore, out to the ${dir}, they say. Worth a look, if you’ve the time.`,
    ];
    radio.say(lines[Math.floor(Math.random() * lines.length)]);
  }
}
