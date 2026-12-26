// "Lift the tarpaulin?": switch to the cinematic camera aboard the lifeboat and you're asked. Say yes and, in about
// 45 s on a still evening: the man nods at the oars; something growls under the tarpaulin; the tiger comes out, roars,
// and goes for him. It has him down on the floor and shakes him by the lifejacket; he jams an oar in its jaws and it
// bites the oar in two; one swipe and he's over the side. Then the flying fish come, more than it can eat, and he
// climbs back in and holds one out to it. It takes it, very gently. He puts out a hand; it leans on it; and it goes
// to sleep with its head in his lap. No song, only the tiger. Then you row on, still aboard (boatScene.js).
import * as THREE from 'three';
import { MeshBuilder } from '../world/meshbuilder.js';
import { maskGeometry, MASK_MAT } from '../boats/models.js';
import { TIDE } from '../environment/tide.js';
import { sdfWorld } from '../world/layout.js';
import { BoatScene } from './boatScene.js';
import { modelLifeboat, Crew, Shoal, oar, fishGeometry, TIGER, MAN, FLOOR, DEN, BENCH, ease } from './lifeboat.js';
import { clay } from './clay.js';

const END = 46;
const OUT = 5, ROAR = 7.4, LEAP = 9.3, MAUL = 10, OAR = 13.2, SNAP = 14.8, SWIPE = 16, SPLASH = 16.9, SHOAL = 20.6, CLIMB = 24, OFFER = 26, TAKE = 30, PET = 32, SLEEP = 35.5;

const mix = (a, b, k) => a + (b - a) * ease(k);
/** what it does with its legs, walking: a pose with them swinging, `t` its stride */
const pace = (pose, t, k = 0.35) => {
  const s = Math.sin(t) * k, add = (n, v) => [(pose[n]?.[0] || 0) + v, 0, 0];
  return { ...pose, fl: add('fl', s), br: add('br', s), fr: add('fr', -s), bl: add('bl', -s) };
};

export class LifeboatScene extends BoatScene {
  type = 'lifeboat';
  END = END;
  staysAboard = true; // (nothing sank: you row on, the two of them friends)
  DONE = 'Friends, then. Row on: there’s room for the tiger';
  /** seen through to the end, not cut short with V: its trophy (missions/achievements.js), and the tiger stays at his feet */
  done(played) {
    if (!played) return;
    this.g.achievements.unlock('hidLife');
    const C = this.g.player.parts.userData.crew;
    C.love = 3; C.place(0, -1.25, Math.PI);
  }
  cardHtml = '<div class="tut-t">Lift the tarpaulin?</div><div class="tut-x">Something under there is breathing… or just the usual cinematic camera.</div>'
    + '<div class="tut-b"><button data-v="yes" class="primary">Have a look</button><button data-v="no">No, just watch</button></div>';
  get setting() { return { clock: 18.6, weather: 'clear', snap: true }; }

  plan() {
    const p = this.g.player;
    if (sdfWorld(p.x, p.z) < 14) return null;
    const sx = Math.cos(p.heading), sz = -Math.sin(p.heading);
    // the side he goes over, and the camera's: the one with more open water
    const open = (s) => [8, 16, 30].reduce((n, d) => n + (sdfWorld(p.x + sx * d * s, p.z + sz * d * s) > 5), 0);
    return [p.x, p.z, p.heading, open(1) >= open(-1) ? 1 : -1];
  }

  build([x, z, h, side]) {
    this.x = x; this.z = z; this.h = h; this.s = side;
    this.mat = this.g.player.material.clone();
    this.root = new THREE.Group(); this.root.position.set(x, TIDE.h, z); this.root.rotation.y = h;
    this.deck = new THREE.Group(); this.deck.rotation.order = 'YXZ'; this.root.add(this.deck);
    const b = new MeshBuilder(false);
    modelLifeboat(b);
    const boat = new THREE.Mesh(b.build(), this.mat); boat.castShadow = boat.receiveShadow = true;
    const mask = new THREE.Mesh(maskGeometry(b), MASK_MAT); mask.renderOrder = 1; // (no sea inside her)
    const C = (this.crew = new Crew(this.mat));
    C.byHand = true;
    this.deck.add(boat, mask, C.root);
    this.shoal = new Shoal(this.mat, this.deck, 70);
    this.gift = new THREE.Mesh(fishGeometry(), this.mat); this.gift.userData.shared = true; this.gift.visible = false; this.gift.scale.setScalar(1.3);
    // the oar he grabs, in two lengths that part where it's bitten: the handle's, and the blade's on the camera's side
    this.halves = [0, 1].map((i) => {
      const m = clay(this.mat, (c) => (i ? oar(c, side, 0, 1.75, false) : oar(c, -side, 0, 0.85, false, false)));
      m.visible = false;
      this.deck.add(m);
      return m;
    });
    this.deck.add(this.gift);
    this.g.scene.add(this.root);
    this.did = new Set();
    this.rock = 0; // (how hard she's rocking)
    C._pose(TIGER.nap, MAN.doze, 1);
    C.place(0, 2.0, Math.PI);
  }

  /** a point of the boat's own frame, in the world */
  at3(x, y, z) { const c = Math.cos(this.h), s = Math.sin(this.h); return [this.x + x * c + z * s, TIDE.h + y, this.z - x * s + z * c]; }
  /** once, as the scene passes `at` (not for what a watcher joining late has missed) */
  once(at) { if (this.t < at || this.did.has(at)) return false; this.did.add(at); return this.t < at + 0.6; }
  cat(at, kind) { if (this.once(at)) this.sfx('tiger', kind); }
  spray(x, z, n) { const [wx, , wz] = this.at3(x, 0, z); this.g.spray.burst(wx, wz, 0, 0, n); }

  play(t, dt) {
    const C = this.crew, s = this.s, M = C.man.root;
    let tiger, m, rate = 6, at = [0, FLOOR, 2.0], yaw = Math.PI, him = [0, FLOOR, BENCH], turn = 0, rock = 0.02;
    const sway = Math.sin(t * 1.9) * 0.4, tail = { t2: [0, sway, 0], t4: [0.3, sway, 0] };
    this.gift.visible = false;
    if (t < OUT) {
      // two eyes under the tarpaulin, coming nearer
      at[2] = mix(2.0, DEN, (t - 1.6) / 1.6); tiger = t > 1.6 ? TIGER.watch : TIGER.nap;
      m = t < 3.9 ? MAN.doze : MAN.row;
      this.cat(1.5, 'growl'); this.cat(3.9, 'growl');
    } else if (t < LEAP) {
      at[2] = mix(DEN, 0.55, (t - OUT) / 2);
      tiger = t < ROAR ? pace(TIGER.stalk, t * 5) : { ...TIGER.roar, neck: [-0.4, 0.12 * Math.sin(t * 7), 0] };
      m = t < 5.8 ? MAN.jump : MAN.cower; rate = 9;
      this.cat(5.9, 'growl');
      if (this.once(ROAR)) { this.sfx('tiger', 'roar'); this.shake(0.15); }
    } else if (t < MAUL) {
      const k = (t - LEAP) / (MAUL - LEAP);
      at = [0, FLOOR + 3 * k * (1 - k), mix(0.55, -0.75, k)]; tiger = TIGER.leap; rate = 16;
      m = k < 0.5 ? MAN.jump : MAN.flat; him[2] = mix(BENCH, -1.45, k * 1.2);
      this.cat(LEAP, 'snarl');
    } else if (t < OAR) {
      // down on top of him: shaken by the lifejacket like a rag, claws going
      const a = Math.sin(t * 17), w = Math.sin(t * 9);
      at = [0.06 * a, FLOOR, -0.75]; him = [0.1 * a, FLOOR + 0.05 + 0.05 * Math.abs(w), -1.45]; turn = 0.18 * a; rate = 22; rock = 0.13;
      tiger = { ...TIGER.maul, neck: [0.7 + 0.12 * w, 0.42 * a, 0.35 * a], fl: [-0.8 - 0.8 * Math.max(0, w), 0, 0], fr: [-0.8 - 0.8 * Math.max(0, -w), 0, 0], jaw: [0.3 + 0.2 * w, 0, 0] };
      m = { ...MAN.flat, al: [-1.7 + 0.6 * a, 0, 0.5], ar: [-1.7 - 0.6 * a, 0, -0.5], ll: [-0.9 + 0.6 * w, 0, 0], lr: [-0.9 - 0.6 * w, 0, 0], head: [0.2, 0.4 * a, 0] };
      if (this.once(MAUL)) { this.sfx('bump', 3); this.shake(0.4); this.spray(s * 1.6, -1, 3); }
      for (const q of [10.4, 11.2, 12, 12.7]) { this.cat(q, 'snarl'); if (this.once(q + 0.1)) { this.shake(0.18); this.spray(s * (q % 1 > 0.3 ? 1.7 : -1.7), -1 + q % 1, 2.5); this.sfx('splash', 8); } }
    } else if (t < SNAP) {
      // the oar across its jaws, and both of them hauling on it
      const p = Math.sin(t * 8) * 0.12;
      at = [0, FLOOR, -0.6 + p]; him = [0, FLOOR, -1.45 + p * 0.5]; rate = 16; rock = 0.08;
      tiger = { ...TIGER.maul, neck: [0.42, 0.25 * Math.sin(t * 13), 0], jaw: [0.5, 0, 0] }; m = MAN.brace;
      this.cat(OAR, 'growl'); this.cat(14, 'snarl');
    } else if (t < SWIPE) {
      at = [0, FLOOR, -0.55]; him = [0, FLOOR, -1.6]; m = MAN.flat; rate = 11; rock = 0.07;
      tiger = { ...TIGER.rear, fr: [-1.7, 0, s * 0.5], fl: [-1.7, 0, s * 0.5] };
      if (this.once(SNAP)) { this.sfx('bump', 2.4); this.shake(0.2); }
      this.cat(SNAP + 0.25, 'roar');
    } else {
      // over the side he goes; he's left to the boat's tail end of the scene from here
      if (t < SHOAL) {
        at = [s * mix(0, 0.12, (t - SWIPE) * 1.5), FLOOR, -0.55]; yaw = s * Math.PI / 2; rate = 9; rock = t < 17.6 ? 0.12 : 0.05;
        tiger = t < 16.5 ? { ...TIGER.rear, fl: [-0.4, 0, -s * 0.7], fr: [-0.4, 0, -s * 0.7] } : { ...TIGER.stand, body: [-0.42, 0, 0], ...paws, neck: [t % 1.9 < 1.1 ? -0.1 : 0.25, 0, 0], jaw: [t % 1.9 < 1.1 ? 0.85 : 0.15, 0, 0] };
        this.cat(17.3, 'roar'); this.cat(19.1, 'roar');
        if (this.once(SWIPE)) { this.sfx('tiger', 'snarl'); this.shake(0.3); }
        if (this.once(SPLASH)) { this.spray(s * 3.7, -1.7, 5); this.sfx('splash', 4); }
      } else if (t < OFFER) {
        // fish! snapping at them left and right, and forgetting all about him
        at = [s * mix(0.12, 0, (t - SHOAL) * 1.4), FLOOR, mix(-0.55, 0.5, (t - SHOAL) / 1.4)]; rate = 11;
        const q = t < 24.6, hit = t > 21.7 && t < 22;
        tiger = q ? { ...pace(TIGER.stand, t * 7, 0.25), neck: [hit ? -0.9 : -0.5 + 0.4 * Math.sin(t * 6.1), hit ? 0.6 : 0.9 * Math.sin(t * 3.7), hit ? 0.5 : 0], jaw: [0.35 + 0.35 * Math.sin(t * 10), 0, 0] }
          : { ...TIGER.watch, up: 0.42, jaw: [0.15 + 0.15 * Math.sin(t * 14), 0, 0] };
        yaw = q ? Math.PI + 0.9 * Math.sin((t - SHOAL) * 1.7) : Math.PI;
        if (this.once(SHOAL)) { this.shoal.start(3, -s, 5); this.sfx('splash', 6); this.spray(s * 6, 1, 3); }
        for (const w of [21.2, 22.6, 23.5]) this.cat(w, 'snap');
        if (this.once(22)) this.sfx('splash', 9);
      } else if (t < PET) {
        // one step at a time toward the fish in his hand
        const near = mix(0.5, -0.98, (t - OFFER - 0.6) / 2.9), going = t > OFFER + 0.6 && t < TAKE - 0.6;
        at[2] = near; tiger = t < TAKE - 0.4 ? { ...(going ? pace(TIGER.stalk, t * 4, 0.22) : TIGER.stalk), neck: [0.05, 0, 0], jaw: [0, 0, 0] } : { ...TIGER.stand, up: 0.74, neck: [0.12, 0, 0], jaw: [t < TAKE ? 0.5 : 0.12 + 0.14 * Math.sin(t * 15), 0, 0] };
        this.cat(OFFER + 0.3, 'growl'); this.cat(TAKE, 'snap'); this.cat(TAKE + 0.9, 'purr');
      } else if (t < SLEEP) {
        // its head pushed up under his hand
        const n = Math.max(0, Math.sin((t - PET - 1.1) * 3.2));
        at[2] = mix(-0.98, -1.22, (t - PET - 0.6) / 1); tiger = { ...TIGER.stand, up: 0.72, neck: [0.18 - 0.2 * n, 0.1 * Math.sin(t * 2.2), 0.4 * Math.sin(t * 2.6)] }; rate = 5;
        this.cat(PET + 0.9, 'purr');
      } else {
        at[2] = mix(-1.22, -1.05, (t - SLEEP) / 1.5); tiger = { ...TIGER.nap, up: 0.27 + 0.012 * Math.sin(t * 1.6), neck: [0.22, 0, 0.12] }; rate = 2.6; rock = 0.025;
        for (const w of [SLEEP + 0.8, SLEEP + 4, SLEEP + 7.2]) this.cat(w, 'purr');
      }
      // him, meanwhile: through the air, in the water, round to the stern, aboard again, and holding out a fish
      if (t < SPLASH) {
        const k = (t - SWIPE) / (SPLASH - SWIPE);
        him = [s * 3.7 * k, FLOOR - (FLOOR + 0.9) * k + 5 * k * (1 - k), -1.6]; turn = k * 5; m = MAN.fly;
      } else if (t < CLIMB) {
        const k = ease((t - SHOAL) / 2.8), a = Math.sin(t * 9);
        him = [s * mix(3.7, 1.75, k), -0.28 + 0.1 * Math.sin(t * 3.4), mix(-1.6, -2.7, k)]; turn = -s * Math.PI / 2;
        m = { ...MAN.swim, al: [-2.5 + 0.7 * a, 0, 0.5], ar: [-2.5 - 0.7 * a, 0, -0.5] };
        if (Math.random() < dt * 5) this.spray(him[0], him[2], 0.7);
      } else if (t < CLIMB + 1.3) {
        const k = ease((t - CLIMB) / 1.3);
        him = [s * 1.75 * (1 - k), mix(-0.28, FLOOR, k * 1.4) + 1.9 * k * (1 - k), -2.5]; turn = -s * Math.PI / 2 * (1 - k); m = k < 0.7 ? MAN.cower : MAN.kneel;
        if (this.once(CLIMB)) { this.spray(s * 1.8, -2.6, 2); this.sfx('splash', 8); }
      } else if (t < SLEEP) {
        him = [0, FLOOR, -2.5];
        m = t < OFFER ? MAN.kneel : t < TAKE + 0.5 ? (t > TAKE - 0.9 && t < TAKE ? MAN.flinch : MAN.offer) : t < PET ? MAN.kneel : { ...MAN.offer, ar: [-1.35 - 0.12 * Math.sin(t * 2.6), 0, 0], head: [0.1, 0, 0] };
        if (t > OFFER - 0.3 && t < TAKE + 0.8) {
          // the fish: in his fingers, then in its teeth, then gone
          const taken = t > TAKE, g = this.gift, J = taken ? C.tiger.j.jaw : C.man.j.ar2;
          g.visible = true;
          this.root.updateMatrixWorld(true);
          g.position.copy(this.deck.worldToLocal(J.localToWorld(this._v.set(0, taken ? 0.03 : -0.33, taken ? 0.18 : 0.02))));
          g.rotation.set(0, Math.PI / 2, taken ? 0.15 * Math.sin(t * 20) : 0);
        }
      } else {
        him = [0, FLOOR, mix(-2.5, -2.55, (t - SLEEP) / 1)];
        m = { ...MAN.lap, ar: [-0.95, 0, 0.3 + 0.16 * Math.sin(t * 1.9)], head: [0.42, 0.06 * Math.sin(t * 0.5), 0] };
      }
    }
    // the oar: dropped in the bottom of the boat, then in his hands across its jaws, then in two: the handle's end falls
    // at his feet and stays there, the blade's goes over the side
    this.halves.forEach((o, i) => {
      const k = t - SNAP, Y = FLOOR + 0.74, over = 0.27; // (tipped up to clear her side)
      o.visible = t > LEAP && (i === 0 ? t < SLEEP + 3 : k < 1);
      if (t < OAR) { o.position.set(-s * 0.72, FLOOR + 0.05, -1.3); o.rotation.set(0, Math.PI / 2, 0); }
      else if (k < 0) { o.position.set(0, Y, -1.62 + Math.sin(t * 8) * 0.08); o.rotation.set(0, 0.05 * Math.sin(t * 6), s * over + 0.03 * Math.sin(t * 7)); }
      else if (i) { o.position.set(s * k * 2.2, Y + 1.9 * k - 4.6 * k * k, -1.62 - k * 0.5); o.rotation.set(0, s * k * 0.8, s * (over - k * 1.5)); }
      else { const f = Math.min(1, k / 0.45); o.position.set(-s * 0.15 * f, Y + (FLOOR + 0.04 - Y) * f * f, -1.62 - 0.9 * f); o.rotation.set(0, s * 0.5 * f, s * over * (1 - f)); }
    });
    if (this.once(SNAP + 0.85)) { this.spray(s * 2.3, -2, 1.5); this.sfx('splash', 9); }
    // (the one on the camera's side is the one he drops)
    this.crew.oars[s > 0 ? 1 : 0].visible = t < LEAP;
    C.pose({ ...tiger, ...(t > SLEEP ? {} : tail) }, m, dt, rate);
    const k = 1 - Math.exp(-dt * 14);
    C.place(at[0], at[2], this.yaw = this.yaw === undefined ? yaw : this.yaw + Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)) * (1 - Math.exp(-dt * 7)), at[1]);
    M.position.lerp(this._v.set(...him), t < 0.2 ? 1 : k);
    M.rotation.set(0, turn, 0);
    if (t < 5.6) C.hold(t < OUT ? 1 : 1 - (t - OUT) / 0.6); // (at the oars, till he sees what it is)
    this.shoal.update(dt);
    // she rocks as hard as they go at it
    this.rock += (rock - this.rock) * Math.min(1, dt * 3);
    this.deck.position.y = 0.03 * Math.sin(t * 1.3) - this.rock * 0.25 * Math.abs(Math.sin(t * 5));
    this.deck.rotation.set(this.rock * 0.5 * Math.sin(t * 4.3), 0, this.rock * Math.sin(t * 5.1 + 1) + (t > SWIPE && t < SHOAL ? -s * 0.07 : 0));
  }

  /** the camera (BoatScene.camera): places in the boat's own frame, a new phase a cut */
  shot(t) {
    const s = this.s, S = (e, l, phase, lock = false) => [...this.at3(...e), ...this.at3(...l), phase, lock];
    if (t < 2.6) return S([s * mix(9, 6.5, t / 2.6), 2.6, -7.5], [0, 0.9, 0], 0, true); // a small boat on a big calm sea
    if (t < OUT) return S([0.42, 1.72, BENCH - 0.55], [0, 0.95, DEN], 1); // over his shoulder: what's that?
    if (t < ROAR) return S([-s * 0.55, 1.05, -1.5], [0, 0.95, 1.0], 2); // low, as it comes out
    if (t < LEAP) return S([s * 0.3, 1.25, -1.45], [0, 1.18, -0.2], 3); // the roar, full in the face
    if (t < OAR) return S([s * mix(3.6, 2.5, (t - LEAP) / 3), 2.9, -3], [0, 0.7, -0.95], 4); // the two of them, from the side
    if (t < SWIPE) return S([s * 1.5, 1.75, -2.9], [0, 0.95, -1.1], 5); // over the gunwale, close
    if (t < SPLASH + 0.5) return S([s * 6.5, 1.5, -6], [s * 1.8, 0.8, -1.5], 6); // over he goes
    if (t < SHOAL) return S([s * 5.6, 0.55, -2.6], [s * 0.6, 1.15, -0.8], 7); // from the water, his side of it
    if (t < CLIMB + 1.2) return S([s * mix(6, 5, (t - SHOAL) / 4), 2.7, -5.4], [0, 1.3, 0], 8); // the fish
    if (t < TAKE - 0.8) return S([s * 2.9, 1.35, -1.9], [0, 0.95, -1.2], 9); // the two of them, and the fish
    if (t < SLEEP) return S([s * 1.75, 1.3, -2.25], [0, 0.98, -1.95], 10); // close: its nose, his hand
    const k = ease((t - SLEEP - 2) / 8);
    return S([s * (2.0 + k * 9), 1.5 + k * 5.5, -3.6 - k * 7], [0, 0.6, -1.8 + k * 1.5], 11, k > 0); // and away, into the evening
  }

  /** over (BoatScene.finish): all of it gone; you're put back where she was */
  end() {
    this.g.scene.remove(this.root);
    this.root.traverse((o) => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); });
    this.mat.dispose();
    this.yaw = undefined;
    return [this.x, this.z, this.h];
  }
}

// its forepaws up on the gunwale
const paws = { fl: [-0.75, 0, 0], fr: [-0.75, 0, 0], fl2: [-0.3, 0, 0], fr2: [-0.3, 0, 0], bl: [0.42, 0, 0], br: [0.42, 0, 0], bl2: [0.05, 0, 0], br2: [0.05, 0, 0] };
