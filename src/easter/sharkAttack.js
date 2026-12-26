// "Go after the shark?": switch to the cinematic camera aboard the fishing boat and you're asked. Say yes and, in
// about 20 s on a calm afternoon: a fin comes in from far off and circles the boat, closing; it goes under,
// comes round astern and rams her; then it heaves itself up out of the water onto the stern, jaws wide, the deck
// tipping under its weight, and the old hand who sat aft with his harpoon slides down into its jaws; it bites
// and thrashes, and tears the back of the boat away, dragging it under,
// barrels and all; and she goes down by the stern. Then you're back in your own boat (boatScene.js), its song
// (public/easter/boat-jaws.mp3) playing over it all.
import * as THREE from 'three';
import { MeshBuilder } from '../world/meshbuilder.js';
import { modelFishingBoat, FISHING, makeShark, makeHunter, HUNTER_AT, SHARK } from '../boats/fishingBoat.js';
import { TIDE } from '../environment/tide.js';
import { sdfWorld } from '../world/layout.js';

import { BoatScene, splitGeo } from './boatScene.js';

const L = FISHING.L, HB = FISHING.beam / 2;
const SPLIT = -L / 2 + 3.4; // what it tears away: the transom, the fighting chair, the barrels
const END = 20;
// up on the stern: its middle this far astern of the cut, nose up, so its head comes in over the transom
const PERCH = 4.75, NOSE_UP = 0.7;
const SLIDE0 = 9.0, SLIDE1 = 9.9; // s: the old hand sliding down the tipped deck into its mouth

const ease = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
const mix = (a, b, k) => a + (b - a) * ease(k);
// keyframes for the boat's front part [t, y, pitch] (pitch < 0: stern down, bow up)
const BOAT = [[0, 0, 0], [7.8, 0, 0], [8.1, -0.15, 0.05], [9, 0, -0.02], [10.5, -0.45, -0.16], [12, -0.6, -0.2], [13, -0.9, -0.3], [16, -2.5, -0.6], [END, -9, -0.85]];
function key(frames, t) {
  if (t <= frames[0][0]) return frames[0];
  for (let i = 1; i < frames.length; i++) {
    if (t <= frames[i][0]) {
      const a = frames[i - 1], b = frames[i], k = ease((t - a[0]) / (b[0] - a[0]));
      return a.map((v, j) => v + (b[j] - v) * k);
    }
  }
  return frames[frames.length - 1];
}

export class SharkAttack extends BoatScene {
  type = 'sharkboat';
  END = END;
  DONE = 'They needed a bigger boat';
  /** seen through to the end, not cut short with V: its trophy (missions/achievements.js) */
  done(played) { if (played) this.g.achievements.unlock('hidShark'); }
  cardHtml = '<div class="tut-t">Go after the shark?</div><div class="tut-x">Out after a big one, the barrels ready on deck… or just the usual cinematic camera.</div>'
    + '<div class="tut-b"><button data-v="yes" class="primary">Take her out</button><button data-v="no">No, just watch</button></div>';
  get music() { return this.g.jawsMusic; }
  // a calm, clear afternoon
  get setting() { return { clock: (this.g.atmosphere.night || 0) > 0.3 ? 16 : null, weather: 'clear', snap: true }; }

  plan() {
    const g = this.g, p = g.player;
    if (sdfWorld(p.x, p.z) < 25) return null;
    const sx = Math.cos(p.heading), sz = -Math.sin(p.heading);
    // the camera's side: the one with more open water
    const open = (sg) => [20, 40, 70].reduce((n, d) => n + (sdfWorld(p.x + sx * d * sg, p.z + sz * d * sg) > 8), 0);
    if (g.abilities.special && g.abilities.special.clear) g.abilities.special.clear(); // (its own chum and fin)
    return [p.x, p.z, p.heading, open(1) >= open(-1) ? 1 : -1];
  }

  build([px, pz, h, sg]) {
    const g = this.g;
    this.h = h; this.x = px; this.z = pz;
    const fx = Math.sin(h), fz = Math.cos(h), sx = fz, sz = -fx;
    this.f = [fx, fz]; this.r = [sx * sg, sz * sg];
    // the boat, cut where the shark will bite
    const b = new MeshBuilder(false);
    modelFishingBoat(b);
    const geo = b.build(), [front, back] = splitGeo(geo, SPLIT);
    geo.dispose();
    this.mat = g.player.material.clone();
    this.root = new THREE.Group();
    this.bow = new THREE.Group(); this.stern = new THREE.Group();
    [[this.bow, front], [this.stern, back]].forEach(([hh, gm]) => { const m = new THREE.Mesh(gm, this.mat); m.castShadow = true; hh.add(m); hh.position.z = SPLIT; this.root.add(hh); });
    this.root.position.set(px, TIDE.h, pz);
    this.root.rotation.y = h;
    // the old hand aft, on the part that goes (its pivot is the cut)
    this.hunter = makeHunter(this.mat);
    this.hunter.position.set(HUNTER_AT[0], HUNTER_AT[1], HUNTER_AT[2] - SPLIT);
    this.hunter.rotation.y = -Math.PI / 2;
    this.stern.add(this.hunter);
    this.seat = this.hunter.position.clone();
    this.eaten = false;
    this.shark = makeShark(g.boatMat);
    this.shark.rotation.order = 'YXZ';
    this.a0 = Math.atan2(sz * sg, sx * sg) + 0.9; // (it comes in from the camera's side, ahead)
    this.ang = this.a0;
    this.sharkAt(0, 0);
    g.scene.add(this.root, this.shark);
    this.hit = this.lunged = this.ripped = false;
  }

  /** the boat's stern (in the world) d m further astern of the cut, y up */
  aft(d, y = 0) {
    const [fx, fz] = this.f;
    return [this.x + fx * (SPLIT - d), TIDE.h + y, this.z + fz * (SPLIT - d)];
  }

  // where the shark is at t, before it takes the stern: in from far off, circling closer, under, round astern, ram
  sharkAt(t, dt) {
    const s = this.shark;
    let x, y, z;
    if (t < 6) {
      const r = mix(70, 13, t / 6);
      this.ang += (9 / r) * dt; // (~9 m/s round the boat, whatever the distance)
      const a = this.ang;
      x = this.x + Math.cos(a) * r; z = this.z + Math.sin(a) * r; y = -0.5; // (its back under: only the dorsal up)
    } else if (t < 7.2) {
      // down, and round to come in astern
      const [ax, , az] = this.aft(16), k = (t - 6) / 1.2, o = this.last;
      x = mix(o[0], ax, k); z = mix(o[2], az, k); y = mix(-0.5, -2.6, k);
    } else {
      // the run in at the stern, underwater
      const [ax, , az] = this.aft(16), [bx, , bz] = this.aft(PERCH), k = (t - 7.2) / 0.6;
      x = mix(ax, bx, k); z = mix(az, bz, k); y = -2.6 + ease(k) * 0.8;
    }
    if (t < 6) this.last = [x, y, z]; // (where it went under from)
    const px = s.position.x, pz = s.position.z;
    s.position.set(x, TIDE.h + y, z);
    const dx = x - px, dz = z - pz;
    if (dx * dx + dz * dz > 1e-6) s.rotation.y = Math.atan2(dx, dz);
    s.rotation.x = 0; s.rotation.z = 0;
    s.userData.jaw.rotation.x = 0;
    if (y > -0.6 && Math.random() < 0.3) this.g.spray.burst(x, z, 0, 0, 0.35); // (the fin cutting the water)
  }

  play(t, dt) {
    const g = this.g;
    // the boat: rocking gently, knocked by the ram, then dragged down by the stern
    const [, by, bp] = key(BOAT, t), roll = 0.03 * Math.sin(t * 1.3) + (t > 7.8 && t < 9.5 ? 0.12 * Math.sin((t - 7.8) * 9) * (9.5 - t) : 0);
    for (const h of [this.bow, ...(this.ripped ? [] : [this.stern])]) { h.position.y = by; h.rotation.x = bp; h.rotation.z = roll; }
    if (t < 7.8) this.sharkAt(t, dt);
    if (t >= 7.8 && !this.hit) {
      this.hit = true;
      this.shake(0.5); this.sfx('bump', 3); this.sfx('splash', 12);
      const [x, , z] = this.aft(0.5);
      g.spray.burst(x, z, 0, 0, 4);
    }
    const s = this.shark;
    if (t >= 8 && t < 12.2) {
      // up out of the water onto the stern, jaws wide; then the bite, thrashing
      const k = (t - 8) / 1.6, [x, , z] = this.aft(PERCH + 1.5 - ease(k) * 1.5);
      s.position.set(x, TIDE.h + mix(-1.8, by + 1.0, k), z); // (its back at the deck, the head up over it)
      s.rotation.y = this.h;
      const thrash = t > 9.8 ? Math.sin(t * 14) : 0;
      s.rotation.x = -mix(0, NOSE_UP, k) + thrash * 0.06; // (nose up)
      s.rotation.z = thrash * 0.18;
      s.userData.jaw.rotation.x = t < 9.8 ? mix(0, 0.75, k) : 0.35 + 0.35 * Math.abs(Math.sin(t * 7));
      if (!this.lunged) { this.lunged = true; this.sfx('splash', 20); g.spray.burst(x, z, 0, 0, 6); this.shake(0.3); }
      if (t > 9.8 && Math.random() < dt * 8) { g.spray.burst(x, z, 0, 0, 2); this.shake(0.06); }
    }
    // the old hand: easy on the gunwale until it comes up over the stern; then the deck tips and he slides,
    // grabbing at nothing, down into its open jaws, which close on him
    const H = this.hunter;
    if (t >= SLIDE0 && !this.eaten) {
      const k = ease((t - SLIDE0) / (SLIDE1 - SLIDE0));
      const m = this.stern.worldToLocal(s.localToWorld(this._v.set(0, -0.45, SHARK.L * 0.38))); // (its mouth)
      H.position.lerpVectors(this.seat, m, k);
      H.rotation.set(k * 1.2, -Math.PI / 2 + k * 0.8, k * 0.5);
      if (t >= SLIDE1) { this.eaten = true; s.updateMatrixWorld(true); s.attach(H); this.sfx('splash', 6); }
    }
    if (this.eaten && t > SLIDE1 + 0.5) H.visible = false;
    if (t >= 12.2 && !this.ripped) {
      // torn away: the stern goes with it
      this.ripped = true;
      s.updateMatrixWorld(true); this.root.updateMatrixWorld(true);
      s.attach(this.stern);
      this.shake(0.6); this.sfx('bump', 4); this.sfx('splash', 25);
      const [x, , z] = this.aft(0);
      for (let i = 0; i < 4; i++) g.spray.burst(x + (Math.random() - 0.5) * 4, z + (Math.random() - 0.5) * 4, 0, 0, 5);
    }
    if (this.ripped) {
      // back and down, taking it under
      const k = (t - 12.2) / 4;
      const [x, , z] = this.aft(PERCH + ease(k) * 8);
      s.position.set(x, TIDE.h + mix(by + 1.0, -10, k), z);
      s.rotation.x = mix(-NOSE_UP, 0.5, k);
      s.rotation.z = Math.sin(t * 10) * 0.2 * (1 - ease(k));
      s.userData.jaw.rotation.x = 0.4;
      if (Math.random() < dt * 10 && k < 1.2) g.spray.burst(x, z, 0, 0, 1.5);
    }
    // the sea coming in over the open stern, bubbles as she goes
    if (t > 12.2 && Math.random() < dt * 12) {
      const [x, , z] = this.aft(-1 - Math.random() * 3);
      g.spray.burst(x + (Math.random() - 0.5) * HB * 2, z + (Math.random() - 0.5) * HB * 2, 0, 0, 0.8);
    }
  }

  /** the camera (BoatScene.camera) */
  shot(t) {
    const [fx, fz] = this.f, [rx, rz] = this.r, x = this.x, z = this.z, s = this.shark.position;
    const phase = t < 5.5 ? 0 : t < 8 ? 1 : t < 12.2 ? 2 : 3;
    if (phase === 0) {
      // low on the water just behind the fin, following it in: the boat waiting beyond
      const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz) || 1;
      return [s.x - (dx / d) * 9, TIDE.h + 1.3, s.z - (dz / d) * 9, x, TIDE.h + 1.2, z, 0, true]; // (held on it: no easing behind)
    }
    const [ax, , az] = this.aft(0.5);
    if (phase === 1) {
      // close on the quarter: where it goes under, and the stern it's coming for
      return [x + rx * 10 - fx * 13, TIDE.h + 1.6, z + rz * 10 - fz * 13, ax, TIDE.h + 0.6, az, 1];
    }
    if (phase === 2) {
      // right alongside the stern: up it comes
      return [ax + rx * 8 + fx * 2, TIDE.h + 2.2, az + rz * 8 + fz * 2, ax - fx * 2.5, TIDE.h + 1.8, az - fz * 2.5, 2];
    }
    // further off: the stern torn away and taken, and her going down after it
    return [x + rx * 24 - fx * 6, TIDE.h + 4.5, z + rz * 24 - fz * 6, x - fx * 3, TIDE.h, z - fz * 3, 3];
  }

  /** over (BoatScene.finish): all of it gone; you're put back where she was */
  end() {
    this.hunter.removeFromParent(); // (his geometry is shared: not disposed with the boat's)
    this.g.scene.remove(this.root, this.shark);
    this.stern.removeFromParent();
    for (const h of [this.bow, this.stern]) h.children.forEach((m) => m.geometry.dispose());
    this.mat.dispose();
    return [this.x, this.z, this.h];
  }
}
