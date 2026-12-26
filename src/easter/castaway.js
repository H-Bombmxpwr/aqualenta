// "Take the tour?": switch to the cinematic camera aboard the tour boat (boats/tourBoat.js) and you're asked. Say
// yes and, in about 20 s: the weather turns rough and the little boat is tossed; an island rises out of the sea
// ahead, palms and all; she's driven up on its beach and stove in, and there she stays. The sky clears; you're back
// in your own boat off the island (boatScene.js), public/easter/boat-minnow.mp3 from 21 s in over it all.
// The island and the wreck stay (CastawayIsle): solid, saved for this world in the browser until the scene is played
// again, and seen by everyone in a shared world (IsleView, net/fx.js key i).
import * as THREE from 'three';
import { MeshBuilder, col } from '../world/meshbuilder.js';
import { modelTourBoat, wreckGeometry, castawaysGeometry, castawayGeometry, CREW_AT } from '../boats/tourBoat.js';
import { TIDE } from '../environment/tide.js';
import { LOOKS } from '../environment/weather.js';
import { sdfWorld } from '../world/layout.js';
import { rngFrom } from '../core/rng.js';
import { EXTRA_OBSTACLES, MAP_MARKS, GROUNDS } from '../physics/extras.js';
import { BoatScene } from './boatScene.js';

const R = 34; // m: the island's beach, out to the waterline
const D = 150; // m: from where she starts to the island's middle
const END = 20;
const GROUND = 10.6; // s: up on the beach
const JUMP = 1.6; // s: the pair aboard, off her onto the sand
const WALK = 3.2; // s: then up the beach to their camp, to sit by the fire
const SEE = 900; // m: watching someone else's, as close as this you're in its weather too
const ease = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };

/** the island's lie of the land, seeded by where it is: h0(r, a) its height over the water r m out from the middle
 *  at bearing a (atan2 of x, z from it), and the seeded rnd it goes on to place its palms and rocks with */
function relief(x, z) {
  const rnd = rngFrom(Math.round(x), Math.round(z), 0x15e);
  const bump = [0, 1, 2, 3, 4].map(() => [rnd() * 6.28, 0.1 + rnd() * 0.2]);
  const h0 = (r, a) => {
    const n = 1 + bump.reduce((s, [p, k]) => s + Math.sin(a * 2 + p) * k * 0.5, 0);
    if (r < 20) return 2.2 + 4.6 * (1 - (r / 20) ** 2) * n;
    if (r < R) return 2.2 * (1 - (r - 20) / (R - 20));
    return -2 * (r - R) / 8;
  };
  return { rnd, h0 };
}

/** the island, seeded by where it is: a green hump of palms in a ring of sand, a few rocks on the beach (three of them
 *  against the wreck's bilge, h the way she comes in; sd the side of her the castaways are on, +1 her port (local
 *  +x), -1 starboard; the rocks go on the other) */
function islandGeometry(x, z, h, sd) {
  const { rnd, h0 } = relief(x, z);
  const b = new MeshBuilder(false), grass = col('#5d8a3a'), sand = col('#e2cf9c'), wet = col('#b8a679'), trunk = col('#8a6a48');
  const frond = col('#3f7a2e'), rock = col('#7d7a72');
  const RS = [0, 4, 8, 12, 16, 20, 24, 28, R, R + 8], NA = 36;
  for (let i = 0; i < RS.length - 1; i++) for (let k = 0; k < NA; k++) {
    const a0 = (k / NA) * Math.PI * 2, a1 = ((k + 1) / NA) * Math.PI * 2, r0 = RS[i], r1 = RS[i + 1];
    const p = (r, a) => [Math.sin(a) * r, h0(r, a), Math.cos(a) * r];
    const c = r1 <= 20 ? grass : r1 <= R ? sand : wet;
    b.quad(p(r1, a0), p(r1, a1), p(r0, a1), p(r0, a0), c, [0, 1, 0]);
  }
  // the palms, leaning out, a crown of drooping fronds on each
  for (let n = 0; n < 11; n++) {
    const a = rnd() * 6.28, r = 5 + rnd() * 16, px = Math.sin(a) * r, pz = Math.cos(a) * r, y0 = h0(r, a) - 0.2;
    const lean = 0.25 + rnd() * 0.35, ht = 7 + rnd() * 4, la = a + (rnd() - 0.5);
    let q = [px, y0, pz];
    for (let s = 1; s <= 4; s++) {
      const f = s / 4, nx = px + Math.sin(la) * lean * ht * f * f, nz = pz + Math.cos(la) * lean * ht * f * f;
      const nq = [nx, y0 + ht * f, nz];
      b.rod(q, nq, 0.22 - f * 0.07, trunk);
      q = nq;
    }
    for (let k = 0; k < 7; k++) {
      const fa = (k / 7) * Math.PI * 2 + rnd(), L = 3.2 + rnd() * 0.8, ex = q[0] + Math.sin(fa) * L, ez = q[2] + Math.cos(fa) * L;
      const sx = Math.cos(fa) * 0.5, sz = -Math.sin(fa) * 0.5;
      b.quad([q[0] - sx, q[1], q[2] - sz], [q[0] + sx, q[1], q[2] + sz], [ex, q[1] - 1.6, ez], [ex, q[1] - 1.6, ez], frond, [0, 1, 0]);
      b.quad([q[0] + sx, q[1], q[2] + sz], [q[0] - sx, q[1], q[2] - sz], [ex, q[1] - 1.6, ez], [ex, q[1] - 1.6, ez], frond, [0, -1, 0]);
    }
  }
  // undergrowth on the hump, rocks on the beach
  for (let n = 0; n < 14; n++) { const a = rnd() * 6.28, r = rnd() * 18; b.dome(Math.sin(a) * r, Math.cos(a) * r, h0(r, a) - 0.3, 1.2 + rnd() * 1.4, col(rnd() < 0.5 ? '#4f7d34' : '#68924a'), 8, 3); }
  for (let n = 0; n < 6; n++) { const a = rnd() * 6.28, r = 22 + rnd() * 9, s = 0.6 + rnd() * 0.9; b.cyl(Math.sin(a) * r, Math.cos(a) * r, h0(r, a) - 0.3, h0(r, a) + s, s * 1.1, s * 0.5, 6, rock, { top: true }); }
  // and the rocks she fetched up on, against her side where she lies
  const wd = R - 7, wx = -Math.sin(h) * wd, wz = -Math.cos(h) * wd, sx = Math.cos(h), sz = -Math.sin(h);
  for (const [o, a, s] of [[2.3, 1.5, 0.75], [2.1, -1.2, 0.6], [2.9, -2.6, 0.5]]) {
    const px = wx - sd * sx * o + Math.sin(h) * a, pz = wz - sd * sz * o + Math.cos(h) * a, r = Math.hypot(px, pz), an = Math.atan2(px, pz);
    b.cyl(px, pz, h0(r, an) - 0.2, h0(r, an) + s * 1.3, s * 1.2, s * 0.55, 6, rock, { top: true });
  }
  return b.build();
}


/** the castaways, by the wreck: on the sand off her side sd (the camera's; the rocks are on the other), looking out to sea */
function placeCastaways(mesh, x, z, h, sd) {
  const d = R - 9, sx = Math.cos(h), sz = -Math.sin(h);
  const px = x - Math.sin(h) * d + sd * sx * 4.2, pz = z - Math.cos(h) * d + sd * sz * 4.2;
  const r = Math.hypot(px - x, pz - z);
  mesh.position.set(px, TIDE.h + 2.2 * Math.max(0, Math.min(1, 1 - (r - 20) / (R - 20))) - 0.05, pz);
  mesh.rotation.y = h + Math.PI; // (facing back the way she came, out to sea)
}

// the camp up the beach where the pair end up: a ring of stones round a driftwood fire, a log either side of it, and
// the two of them sitting on the logs facing it, warming their hands; the fire flickers and smokes (update(dt)).
// Placed off her bow quarter on the castaways' side, at the top of the sand; lit = false: no fire, nobody there yet
const CAMP = [8, -(R - 12.5)]; // (across, toward their side; along her way in, + inland) from the island's middle
let campGeo = null;
function campGeometry() {
  if (campGeo) return campGeo;
  const b = new MeshBuilder(false), stone = col('#6f6b64'), wood = col('#6b4a30'), ash = col('#2c2724'), log = col('#7a5a3a');
  for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2; b.box(Math.cos(a) * 0.7 - 0.13, 0, Math.sin(a) * 0.7 - 0.13, Math.cos(a) * 0.7 + 0.13, 0.2, Math.sin(a) * 0.7 + 0.13, stone); }
  b.cyl(0, 0, -0.05, 0.04, 0.6, 0.6, 10, ash, { top: true });
  for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI + 0.3; b.rod([Math.cos(a) * 0.5, 0.05, Math.sin(a) * 0.5], [-Math.cos(a) * 0.5, 0.25, -Math.sin(a) * 0.5], 0.06, wood); }
  for (const sg of [-1, 1]) b.rod([sg * 1.7, 0.2, -0.7], [sg * 1.7, 0.2, 0.7], 0.2, log); // the two logs they sit on
  return (campGeo = b.build());
}

/** where the camp is in the world: [x, y, z] of the fire (on the sand there), for an island centred (x, z), her heading h */
function campAt(x, z, h, sd) {
  const sx = Math.cos(h), sz = -Math.sin(h), fx = Math.sin(h), fz = Math.cos(h);
  const px = x + sd * sx * CAMP[0] + fx * CAMP[1], pz = z + sd * sz * CAMP[0] + fz * CAMP[1];
  const r = Math.hypot(px - x, pz - z);
  return [px, TIDE.h + 2.2 * Math.max(0, Math.min(1, 1 - (r - 20) / (R - 20))) - 0.05, pz];
}

class Camp {
  constructor(g, x, z, h, sd, mat) {
    this.g = g; this.t = Math.random() * 10;
    const grp = (this.grp = new THREE.Group());
    grp.position.set(...campAt(x, z, h, sd));
    grp.rotation.y = h;
    grp.add(new THREE.Mesh(campGeometry(), mat));
    // the pair on their logs, facing the fire across it
    this.sitters = [['mate', -1.7, Math.PI / 2], ['captain', 1.7, -Math.PI / 2]].map(([who, lx, ry]) => {
      const m = new THREE.Mesh(castawayGeometry(who, true), mat);
      m.position.set(lx, 0, 0); m.rotation.y = ry; m.castShadow = true;
      grp.add(m);
      return m;
    });
    this.flames = [0xff6a1a, 0xffb02e, 0xff3d12].map((c, i) => {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.3 - i * 0.06, 0.9 - i * 0.15, 7), new THREE.MeshBasicMaterial({ color: c }));
      f.position.set((i - 1) * 0.14, 0.5, (i % 2) * 0.12 - 0.06);
      grp.add(f);
      return f;
    });
    this.glow = new THREE.PointLight(0xff7a33, 6, 14, 1.6);
    this.glow.position.y = 0.8;
    grp.add(this.glow);
    g.scene.add(grp);
    this.lit = true;
  }

  /** the fire burning and the pair sitting there (or not yet) */
  set lit(v) {
    this._lit = v;
    for (const o of [...this.sitters, ...this.flames, this.glow]) o.visible = v;
  }
  get lit() { return this._lit; }

  /** where they stand to sit down: beside the fire, between it and the wreck */
  get standAt() { const p = this.grp.position, h = this.grp.rotation.y; return new THREE.Vector3(p.x - Math.sin(h) * 2.2, p.y, p.z - Math.cos(h) * 2.2); }

  update(dt) {
    if (!this._lit) return;
    this.t += dt;
    this.flames.forEach((f, i) => f.scale.set(1, 0.8 + 0.3 * Math.sin(this.t * (9 + i * 4) + i * 2), 1));
    this.glow.intensity = 5 + 1.5 * Math.sin(this.t * 13) * Math.sin(this.t * 7);
    this.grp.updateMatrixWorld(true);
    this.g.funnelSmoke.emit(this.grp, [[0, 1.2, 0]], 0.8, dt, 0, 0);
  }

  dispose() {
    this.grp.removeFromParent();
    this.flames.forEach((f) => { f.geometry.dispose(); f.material.dispose(); }); // (the camp's and the pair's are shared)
  }
}
/** the island and the wreck on its beach, as shown (yours, or another player's): centre (x, z), h her heading in,
 *  sd the side of her the castaways went (+1 port, -1 starboard: the scene camera's) */
export class IsleView {
  constructor(g, x, z, h, sd = 1) {
    this.g = g; this.x = x; this.z = z; this.h = h;
    this.mat = g.boatMat;
    this.island = new THREE.Mesh(islandGeometry(x, z, h, sd), this.mat);
    this.island.receiveShadow = true;
    this.island.position.set(x, TIDE.h, z);
    this.wreck = new THREE.Mesh(wreckGeometry(), this.mat);
    this.wreck.castShadow = true;
    this.wreck.rotation.order = 'YXZ';
    const [wx, wy, wz] = wreckAt(x, z, h);
    this.wreck.position.set(wx, wy, wz);
    this.wreck.rotation.set(-0.1, h, 0.24); // (bow up the beach, heeled over on her bilge and the rocks)
    this.camp = new Camp(g, x, z, h, sd, this.mat); // (the pair by their fire)
    g.scene.add(this.island, this.wreck);
    this.obstacle = { x, z, r: R - 3, land: true }; // (solid: you run aground on it too; the duck boat drives up it)
    this.mark = { x, z, r: R, kind: 'isle' }; // (and on the maps)
    // ground for the duck boat's wheels and the helicopter's skids
    const { h0 } = relief(x, z);
    this.ground = (px, pz) => { const dx = px - x, dz = pz - z, r = Math.hypot(dx, dz); return r < R + 4 ? TIDE.h + h0(r, Math.atan2(dx, dz)) : -Infinity; };
    GROUNDS.push(this.ground);
    MAP_MARKS.push(this.mark);
    EXTRA_OBSTACLES.push(this.obstacle);
  }

  /** the fire flickering and smoking (each frame, while it's here) */
  update(dt) { this.camp.update(dt); }

  dispose() {
    this.island.removeFromParent(); this.wreck.removeFromParent(); this.camp.dispose();
    this.island.geometry.dispose(); // (the wreck's and the castaways' are shared)
    const i = EXTRA_OBSTACLES.indexOf(this.obstacle);
    if (i >= 0) EXTRA_OBSTACLES.splice(i, 1);
    const m = MAP_MARKS.indexOf(this.mark);
    const gi = GROUNDS.indexOf(this.ground);
    if (gi >= 0) GROUNDS.splice(gi, 1);
    if (m >= 0) MAP_MARKS.splice(m, 1);
  }
}

/** where she ends up: on the beach, R - 7 m short of the middle, coming in at h */
function wreckAt(x, z, h) {
  const d = R - 7;
  return [x - Math.sin(h) * d, TIDE.h + 1.35, z - Math.cos(h) * d];
}

export class CastawayScene extends BoatScene {
  type = 'tourboat';
  END = END;
  DONE = 'Stranded. It was only meant to be a three-hour tour';
  /** seen through to the end, not cut short with V: its trophy (missions/achievements.js) */
  done(played) { if (played) this.g.achievements.unlock('hidTour'); }
  cardHtml = '<div class="tut-t">Take the tour?</div><div class="tut-x">A pleasant little cruise, the weather fine… for now. Or just the usual cinematic camera.</div>'
    + '<div class="tut-b"><button data-v="yes" class="primary">Set sail</button><button data-v="no">No, just watch</button></div>';
  get music() { return this.g.minnowMusic; }
  // rough weather from the start (it clears once she's ashore)
  get setting() { return { clock: (this.g.atmosphere.night || 0) > 0.3 ? 15 : null, weather: 'storm', snap: true }; }

  /** open water ahead for her run, the island's middle well clear of any land, room off one side for the camera */
  plan() {
    const p = this.g.player;
    for (let k = 0; k < 24; k++) {
      const h = p.heading + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 12), fx = Math.sin(h), fz = Math.cos(h);
      let ok = sdfWorld(p.x + fx * D, p.z + fz * D) > R + 25;
      for (let d = 10; ok && d < D - R; d += 15) ok = sdfWorld(p.x + fx * d, p.z + fz * d) > 14;
      if (!ok) continue;
      const side = (sg) => [20, 40].reduce((n, o) => n + (sdfWorld(p.x + fx * (D - R) + fz * o * sg, p.z + fz * (D - R) - fx * o * sg) > 10), 0);
      this.g.castaway.clear(); // (the old island goes when a new tour sets out)
      return [p.x, p.z, h, side(1) >= side(-1) ? 1 : -1];
    }
    return null;
  }

  build([x0, z0, h, bs]) {
    const g = this.g;
    this.x0 = x0; this.z0 = z0; this.h = h; this.bs = bs;
    const fx = Math.sin(h), fz = Math.cos(h);
    this.f = [fx, fz]; this.r = [fz * bs, -fx * bs]; this.sd = bs; // (the pair go ashore on the camera's side of her, where it can see them)
    this.cx = x0 + fx * D; this.cz = z0 + fz * D;
    this.mat = g.player.material.clone();
    const b = new MeshBuilder(false);
    modelTourBoat(b);
    this.boat = new THREE.Mesh(b.build(), this.mat);
    this.boat.castShadow = true;
    this.boat.rotation.order = 'YXZ';
    this.island = new THREE.Mesh(islandGeometry(this.cx, this.cz, h, this.sd), g.boatMat);
    this.island.position.set(this.cx, TIDE.h - 14, this.cz);
    g.scene.add(this.boat, this.island);
    this.wreckAt = wreckAt(this.cx, this.cz, h);
    this.grounded = false; this.rose = false;
    this.at = [x0, z0, h];
  }

  play(t, dt) {
    const g = this.g, [fx, fz] = this.f;
    // tossed about on her way in, faster than she'd like; then up the beach, and stopped dead
    const run = D - (R - 7);
    const along = t < 10 ? run * 0.9 * (t / 10) : run * (0.9 + 0.1 * ease((t - 10) / (GROUND - 10 + 0.6)));
    const x = this.x0 + fx * along, z = this.z0 + fz * along;
    const k = ease((t - 9.6) / (GROUND + 0.4 - 9.6)), toss = 1 - k;
    const [, wy] = this.wreckAt;
    const B = this.boat;
    B.position.set(x, TIDE.h + (0.45 * Math.sin(t * 1.4)) * toss + (wy - TIDE.h) * k, z);
    B.rotation.set(0.13 * Math.sin(t * 1.7) * toss - 0.1 * k, this.h, 0.2 * Math.sin(t * 1.1 + 1) * toss + 0.24 * k);
    this.at = [x, z, this.h];
    if (t < 9.6 && Math.random() < dt * 6) g.spray.burst(x + fx * 4, z + fz * 4, 0, 0, 1.5); // (spray over her bow)
    // the island, up out of the sea ahead
    const up = ease((t - 2.5) / 4.5);
    this.island.position.y = TIDE.h - 14 * (1 - up);
    if (t > 2.5 && t < 7.5) {
      if (!this.rose) { this.rose = true; this.sfx('splash', 30); this.shake(0.25); }
      if (Math.random() < dt * 14) { const a = Math.random() * 6.28; g.spray.burst(this.cx + Math.sin(a) * R, this.cz + Math.cos(a) * R, 0, 0, 4); }
      if (this.near(300) && Math.random() < dt * 3) this.shake(0.05);
    }
    // aground: a crunch, sand and spray, and she's stove in
    if (t > GROUND && !this.grounded) {
      this.grounded = true;
      // the pair aboard step off (from where they stood in her cockpit) and make for the sand
      this.crew = new THREE.Mesh(castawaysGeometry(), g.boatMat);
      B.updateMatrixWorld(true);
      this.crewFrom = B.localToWorld(new THREE.Vector3(...CREW_AT));
      placeCastaways(this.crew, this.cx, this.cz, this.h, this.sd);
      this.crewTo = this.crew.position.clone();
      this.crew.position.copy(this.crewFrom); this.crew.rotation.y = this.h;
      g.scene.add(this.crew);
      this.camp = new Camp(g, this.cx, this.cz, this.h, this.sd, g.boatMat); // (the fire they'll light up the beach: not yet)
      this.camp.lit = false;
      this.campTo = this.camp.standAt;
      B.geometry.dispose();
      B.geometry = wreckGeometry();
      this.shared = true; // (that geometry isn't hers to dispose)
      this.sfx('bump', 4); this.sfx('splash', 12); this.shake(0.6);
      for (let i = 0; i < 6; i++) g.spray.burst(x + (Math.random() - 0.5) * 6, z + (Math.random() - 0.5) * 6, 0, 0, 3);
    }
    // the pair aboard jump down off her side and wade up the beach to where they'll stay (a second and a half)
    if (this.crew && t < GROUND + JUMP + 0.1) {
      const k = ease((t - GROUND) / JUMP), [a, b] = [this.crewFrom, this.crewTo], C = this.crew;
      C.position.set(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k + 1.6 * Math.sin(Math.min(1, k * 1.8) * Math.PI) * (k < 0.56 ? 1 : 0), a.z + (b.z - a.z) * k);
      C.rotation.y = this.h + Math.PI * ease(k * 1.3 - 0.3);
    }
    // then up the sand together to the camp, where they get a fire going and sit down by it
    if (this.crew && t >= GROUND + JUMP && !this.camp.lit) {
      const k = Math.min(1, (t - GROUND - JUMP) / WALK), [a, b] = [this.crewTo, this.campTo], C = this.crew;
      C.position.set(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k + Math.abs(Math.sin(k * WALK * 7)) * 0.06, a.z + (b.z - a.z) * k);
      C.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
      if (k >= 1) { this.camp.lit = true; this.crew.visible = false; }
    }
    if (this.camp) this.camp.update(dt);
    // the weather, for everyone in it (your own scene, or near enough someone else's): a squall, rain pelting down,
    // lightning, until she's ashore; then it blows over and the sky clears
    if (this.near(SEE)) {
      const W = g.weather;
      if (t < 12.5) {
        const k = Math.min(1, dt * 1.5);
        for (const n of Object.keys(W.lv)) W.lv[n] += (LOOKS.storm[n] - W.lv[n]) * k;
        W.downpour = 1;
        if (W.nextBolt > 4) W.nextBolt = 1.5 + Math.random() * 2.5;
      } else {
        const c = Math.min(1, dt * 0.6);
        for (const n of Object.keys(W.lv)) W.lv[n] += (LOOKS.clear[n] - W.lv[n]) * c;
        W.downpour = Math.max(0, W.downpour - dt * 0.4);
      }
    }
  }

  shot(t) {
    const [fx, fz] = this.f, [rx, rz] = this.r, [x, z] = this.at, y = TIDE.h;
    if (t < 4.5) {
      // close off her bow quarter, low: the little boat pitching into it
      return [x + rx * 12 + fx * 10, y + 3, z + rz * 12 + fz * 10, x, y + 1.5, z, 0];
    }
    if (t < 9.5) {
      // behind and above her: the island coming up ahead
      return [x - fx * 26 + rx * 8, y + 8, z - fz * 26 + rz * 8, this.cx, y + 3, this.cz, 1];
    }
    // off the beach to one side: up she goes, and there she stays; drawing back as the sky clears
    const [wx, , wz] = this.wreckAt, k = ease((t - 12) / 8);
    return [wx + rx * (26 + 14 * k) - fx * (14 + 8 * k), y + 4 + 4 * k, wz + rz * (26 + 14 * k) - fz * (14 + 8 * k), wx + fx * 3, y + 2, wz + fz * 3, 2];
  }

  /** over: the island and the wreck stay (if she got that far); you're put back in the water off the beach */
  end() {
    const g = this.g;
    g.scene.remove(this.boat, this.island);
    if (this.crew) this.crew.removeFromParent();
    if (this.camp) this.camp.dispose(); // (the island's own takes over: Keepsake)
    if (this.near(SEE)) g.weather.downpour = 0;
    if (!this.shared) this.boat.geometry.dispose();
    this.island.geometry.dispose();
    this.mat.dispose();
    if (!this.watching && this.grounded) g.castaway.set(this.cx, this.cz, this.h, this.sd);
    const [fx, fz] = this.f, [rx, rz] = this.r, back = R + 25;
    return [this.cx - fx * back + rx * 12, this.cz - fz * back + rz * 12, this.h];
  }
}
