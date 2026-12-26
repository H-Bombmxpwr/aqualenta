// The deep trench: the diving station's bell, and you at the winch. W lowers it and S winds it up, A/D set it swinging
// on its cable, and it takes relics off the old ship lying under the station when it touches them, three to a trip.
// The air lasts a minute and a half or so, less the deeper you hang about: wind it up before it's gone and the relics
// are paid for; let it run out and the crew haul the bell up empty.
//
// Everything happens in one upright plane under the derrick, across the station's length: s metres along it from the
// cable, and a height. The camera looks at that plane from the open side.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { BELL } from '../world/regions/deepTrench.js';
import { Attraction, toWorld, floorY, clamp, free, seaY } from './game.js';

const AIR = 95; // s of it in the bell at the surface
const HOLD = 3; // relics to a trip
const DOWN = 3.4, FAST = 5.2; // m/s on the cable (Shift: the brake off)
const TOP = BELL.y; // the bell's rim over the water, at rest
const WOOD = col('#6a5136'), WOOD2 = col('#4f3d2a'), WEED = col('#3f7a62');

// what lies on the wreck: along the plane, up from the floor, what it is and what it fetches
const RELICS = [
  [-12.5, 0.9, 'a wine jar', 20], [-9, 11.6, 'the ship’s lantern', 45], [-4.4, 7.4, 'a sailor’s sword', 40], [2.4, 1, 'a chest of coins', 60],
  [4.2, 21.6, 'the masthead’s gilded star', 90], [9.4, 17.8, 'a silver whistle', 65], [10.8, 7.6, 'a brass astrolabe', 50], [14, 0.9, 'a bronze mask', 35],
];

export class DivingBell extends Attraction {
  static id = 'divingBell';
  static kind = 'deepTrench';
  static verb = 'Work the diving bell';
  static how = { goal: 'Bring the relics up off the wreck before the air runs out, three to a trip.', keys: [
    ['W', 'let the bell down'],
    ['S', 'wind it up'],
    ['A D', 'set it swinging, onto a relic to take it'],
    ['Shift', 'wind faster'],
  ] };

  static place(reg) {
    const S = reg.station, at = (u, v) => toWorld(...reg.f.grid(S.u + u, S.v + v));
    const [x, z] = at(BELL.u + 24, 2), [bx, bz] = at(BELL.u, BELL.v), [ax, az] = at(BELL.u + 10, BELL.v);
    const l = Math.hypot(ax - bx, az - bz), ux = (ax - bx) / l, uz = (az - bz) / l;
    return { x, z, h: Math.atan2(-ux, -uz), bx, bz, ux, uz, yaw: Math.atan2(ux, uz), floor: floorY(bx, bz) };
  }

  /** the bell at rest under the derrick, and the wreck below: there whether you play or not */
  static scenery(g, place) {
    const root = new THREE.Group(), bell = DivingBell.prop(g), W = wreck(place);
    bell.position.set(place.bx, TOP + seaY(), place.bz);
    bell.rotation.y = place.yaw;
    root.add(W);
    g.scene.add(root, bell);
    return {
      root, bell,
      update(dt, on) {
        if (!on) bell.position.y = TOP + seaY() + 0.04 * Math.sin(performance.now() / 900);
        if (!on) { bell.position.x = place.bx; bell.position.z = place.bz; bell.rotation.set(0, place.yaw, 0, 'YXZ'); }
        DivingBell.posed(bell);
        W.visible = !!on || g.camera.position.y < seaY();
      },
      dispose() { free(root, g); free(bell, g); },
    };
  }

  static prop(g) {
    const b = new MeshBuilder(false), gl = new MeshBuilder(false), BR = col('#8a6a3a'), BRASS = col('#b8913f');
    b.cyl(0, 0, 0, 1.1, 0.95, 0.72, 14, BR, { noTop: true });
    b.dome(0, 0, 1.1, 0.72, BR, 14, 3, 0.45);
    b.cyl(0, 0, -0.08, 0.06, 1, 1, 14, BRASS, { noTop: true });
    b.cyl(0, 0, 0.98, 1.06, 0.78, 0.78, 14, BRASS, { noTop: true });
    for (const s of [-1, 1]) b.rod([s * 0.5, 1.2, 0], [0, 1.75, 0], 0.03, col('#3a3632'));
    b.cyl(0, 0, -0.75, -0.35, 0.5, 0.62, 10, col('#5b4a30'), { noTop: true }); // the relics' basket, slung under it
    for (const [x, z] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) b.rod([x, -0.36, z], [x * 1.4, 0, z * 1.4], 0.02, col('#b59a6a'));
    for (let k = 0; k < 4; k++) { const a = (k / 4) * 6.283 + 0.4; gl.cyl(Math.cos(a) * 0.86, Math.sin(a) * 0.86, 0.42, 0.72, 0.14, 0.14, 6, col('#c8f2e4')); }
    const root = new THREE.Group(), cable = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1, 0.06).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0x4a4238 }));
    cable.position.y = 1.7;
    root.add(new THREE.Mesh(b.build(), g.boatMat), new THREE.Mesh(gl.build(), new THREE.MeshBasicMaterial({ vertexColors: true })), cable);
    root.userData.cable = cable;
    return root;
  }

  /** its cable, up to the derrick's block */
  static posed(prop) { prop.userData.cable.scale.y = Math.max(0.1, (BELL.block + seaY() - prop.position.y - 1.7) / Math.max(0.3, Math.cos(prop.rotation.x))); }

  static heard(g, n, at) { if (n === 1) g.audio.bump(1.2, at); else g.audio.splash(0, at); }

  constructor(g, place, scenery) {
    super(g, place);
    this.bell = scenery.bell;
    this.s = 0; this.vs = 0; // along the plane, and its swing
    this.y = TOP; this.vy = 0; // the rim's height over the water
    this.air = AIR;
    this.aboard = [];
    this.earned = 0;
    this.lost = false; // out of air: being hauled up
    this.hauled = false;
    this.left = RELICS.map(([s, h, name, eur]) => ({ s, y: place.floor + h - seaY(), name, eur, mesh: relic(eur) }));
    for (const r of this.left) { r.mesh.position.set(...this._at(r.s, r.y)); g.scene.add(r.mesh); }
  }

  _at(s, y, v = 0) { const P = this.place; return [P.bx + P.ux * s - P.uz * v, y + seaY(), P.bz + P.uz * s + P.ux * v]; }

  start() { this.say('You have the winch: W lowers the bell, S winds it up. Swing it onto the relics and bring them up before the air goes'); }

  get panel() {
    const depth = Math.max(0, Math.round(-this.y));
    return { title: 'The diving bell', time: this.air, low: 20, sub: this.lost ? 'Out of air: hauling her up' : `${depth} m down · ${this.aboard.length}/${HOLD} aboard${this.earned ? ` · €${this.earned}` : ''}` };
  }
  get hint() { return this.aboard.length >= HOLD ? '<kbd>S</kbd> Wind her up: the basket’s full' : '<kbd>W</kbd> <kbd>S</kbd> down and up  <kbd>A</kbd> <kbd>D</kbd> swing  <kbd>Shift</kbd> faster  <kbd>T</kbd> leave'; }
  get pose() { const [x, , z] = this._at(this.s, 0); return [x, this.y, z, this.place.yaw, -this.tilt, 0]; }
  /** the cable's lean */
  get tilt() { return Math.atan2(this.s, Math.max(4, BELL.block - this.y)); }

  update(dt, k) {
    const L = Math.max(4, BELL.block - this.y), under = this.y < -0.4, floor = this.place.floor - seaY() + 0.85;
    // the winch
    const want = this.lost ? 6 : -k.up * (k.shift ? FAST : DOWN), was = this.y;
    this.vy += clamp(want - this.vy, -5 * dt, 5 * dt);
    this.y += this.vy * dt;
    if (this.y > TOP) { this.y = TOP; this.vy = Math.min(0, this.vy); }
    if (this.y < floor) { if (this.vy < -1) this.sound(1); this.y = floor; this.vy = Math.max(0, this.vy); }
    if ((was > 0) !== (this.y > 0)) { this.sound(2); const [x, , z] = this._at(this.s, 0); this.g.spray.burst(x, z, 0, 0, 1.4); }
    // the swing: a pendulum in thick water, and the crew leaning on the tag line
    const push = this.lost || !under ? 0 : k.side * 2.1;
    this.vs += (push - (this.s / L) * (under ? 5 : 9.8) - this.vs * (under ? 0.32 : 0.9)) * dt;
    this.s += this.vs * dt;
    const far = Math.min(16.5, L * 0.7); // (the tag line's length)
    if (Math.abs(this.s) > far) { this.s = Math.sign(this.s) * far; this.vs = 0; }
    // the air: faster the deeper; fresh at the top
    if (under) this.air = Math.max(0, this.air - dt * (1 + 0.5 * Math.min(1, -this.y / 70)));
    else this.air = Math.min(AIR, this.air + dt * 45);
    if (this.air <= 0 && !this.lost) {
      this.lost = true;
      for (const r of this.aboard) r.mesh.removeFromParent();
      this.say(this.aboard.length ? 'The air’s gone. The relics went over the side to bring her up quicker' : 'The air’s gone: hauling her up');
      this.aboard = [];
      this.g.audio.fail();
    }
    // the relics: taken as it touches them, then riding in the basket
    for (const r of this.left) {
      if (this.lost || this.aboard.length >= HOLD) break;
      if (Math.hypot(r.s - this.s, r.y - (this.y - 0.4)) > 1.7) continue;
      this.aboard.push(r);
      this.left.splice(this.left.indexOf(r), 1);
      this.sound(1); this.g.audio.chime(this.aboard.length);
      this.say(`Got ${r.name}`, 1600);
      break;
    }
    this.left.forEach((r) => { r.mesh.rotation.y += dt * 1.4; });
    this.aboard.forEach((r, i) => { r.mesh.position.set(...this._at(this.s + (i - 1) * 0.35, this.y - 0.45)); });
    if (this.y >= TOP - 0.05 && this.t > 1) this._landed();
    const B = this.bell, p = this.pose;
    B.position.set(p[0], p[1] + seaY(), p[2]);
    B.rotation.set(p[4], p[3], 0, 'YXZ');
    this.sea = under;
  }

  /** up at the derrick again: what's aboard is paid for */
  _landed() {
    if (this.lost) return this.finish();
    if (!this.aboard.length) return;
    const eur = this.aboard.reduce((a, r) => a + r.eur, 0), n = this.aboard.length;
    for (const r of this.aboard) free(r.mesh, this.g);
    this.aboard = [];
    this.earned += eur;
    this.trophy();
    this.g.audio.fanfare(true);
    this.say(`${n} relic${n > 1 ? 's' : ''} up on deck:${this.pay(eur)}${this.left.length ? '. Down again for the rest?' : ''}`);
    if (!this.left.length) this.finish();
  }

  over(why) {
    for (const r of [...this.left, ...this.aboard]) free(r.mesh, this.g);
    if (this.earned && why !== 'teleport') {
      const [better, top] = this.best(this.earned);
      this.say(better ? `The bell’s up: €${this.earned}, your best haul` : `The bell’s up: €${this.earned} (your best: €${top})`);
    }
  }

  camera(cam, dt) {
    const y = clamp(this.y, this.place.floor - seaY() + 5, 4);
    this.aimCamera(cam, dt, this._at(this.s * 0.6, y + 2.5, 17), this._at(this.s * 0.75, y + (this.y > -3 ? 0.5 : -1.5)), 3);
  }
}

function relic(eur) {
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.32 + eur / 260, 0), new THREE.MeshBasicMaterial({ color: 0xffc23e }));
  const halo = new THREE.Mesh(new THREE.OctahedronGeometry(0.62 + eur / 200, 0), new THREE.MeshBasicMaterial({ color: 0xffa52a, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending }));
  m.add(halo);
  return m;
}

// the old ship under the station, broken open along the plane the bell swings in: her keel and ribs just behind it,
// a mast still up with its yard, the stump of another. Lit by itself, dimly: nothing from above reaches down here
function wreck(P) {
  const b = new MeshBuilder(false), v0 = -2.6; // (behind the plane, from the camera)
  b.box(v0 - 0.4, -0.6, -17, v0 + 0.4, 0.5, 17, WOOD2);
  for (let k = 0; k <= 16; k++) {
    const u = -16 + k * 2, broken = (k * 7) % 5 === 0, H = (6.6 + 1.6 * Math.cos((u / 16) * 1.3)) * (broken ? 0.55 : 1), c = k % 3 ? WOOD : shade(WEED, 0.9);
    let last = [v0, 0.3, u];
    for (let j = 1; j <= 5; j++) { const q = j / 5, p = [v0 - 3.4 * Math.sin(q * 1.5), H * q, u]; b.rod(last, p, 0.2 - q * 0.06, c); last = p; }
  }
  for (const h of [2.4, 4.6, 6.2]) for (let k = 0; k < 7; k++) if ((k * 3 + Math.round(h)) % 4) { const u = -15 + k * 4.3, d = v0 - 3.4 * Math.sin((h / 7.6) * 1.5) + 0.2; b.box(d - 0.08, h - 0.3, u, d + 0.08, h + 0.3, u + 4, shade(WOOD, 0.8 + (k % 3) * 0.12)); }
  // the mainmast and its yard; the mizzen's stump; beams standing out to where things have caught on them
  b.rod([v0, 0, 3.2], [-0.5, 21.2, 4.2], 0.34, WOOD); b.rod([-0.6, 17, -2.5], [-0.5, 17.3, 10.2], 0.18, WOOD2);
  b.cyl(-0.6, 4, 13.6, 14.6, 0.9, 1.1, 8, WOOD2);
  b.rod([v0, 0, -9.6], [-0.4, 11, -9], 0.3, WOOD);
  for (const [u, h] of [[-4.4, 6.9], [10.8, 7.1]]) b.rod([v0 - 2.6, h - 0.6, u], [0.3, h, u], 0.18, WOOD);
  for (const u of [-12.5, 14, 2.4]) b.box(-0.9, -0.3, u - 1, 0.9, 0.35, u + 1, shade(WOOD2, 1.1)); // stones and planks on the floor
  for (let k = 0; k < 9; k++) b.rod([v0 + 0.3, 0, -14 + k * 3.4], [v0 + 0.8 * Math.sin(k), 1.3 + (k % 3) * 0.7, -14 + k * 3.4], 0.05, WEED);
  const m = new THREE.Mesh(b.build(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, color: new THREE.Color(0.62, 0.78, 0.8) }));
  m.scale.x = -1; // (built with "behind" as -x; the plane's open side, where the camera is, is a boat's starboard)
  m.position.set(P.bx, P.floor, P.bz);
  m.rotation.y = P.yaw;
  return m;
}
