// The sea helicopter's company: when you lift off in it, two to four smaller
// helicopters in their own liveries come up from behind and hold loose places
// round you, slowly wheeling. They can hover, so they keep station however
// slowly you go. When you come down, they peel away, climbing off until they're
// out of sight. Each carries its lights: red, green, a white tail and a beacon.
import * as THREE from 'three';
import { MeshBuilder } from '../world/meshbuilder.js';
import { modelHeli, modelRotor, ROTOR, TAIL } from '../boats/cruiseHeli.js';
import { navLights } from '../boats/navLights.js';

const PALS = [
  { body: '#e8742a', trim: '#f2f0ea' }, // rescue orange and white
  { body: '#f2d23c', trim: '#22406a' }, // yellow and navy
  { body: '#eef0ee', trim: '#1f7a7a' }, // white and teal
  { body: '#c8282e', trim: '#f2f0ea' }, // red and white
  { body: '#2f6b4a', trim: '#e9dcc0' }, // green and cream
  { body: '#26282b', trim: '#e8742a' }, // black and orange
];
const COUNT = [2, 4];
const SCALE = 0.8; // (smaller than yours)

export class HeliEscorts {
  constructor(scene, material) {
    this.scene = scene;
    this.mat = material;
    this.geos = PALS.map((pal) => { const b = new MeshBuilder(false); modelHeli(b, pal); return b.build(); });
    const mb = new MeshBuilder(false); modelRotor(mb, 5.4, 0.16);
    const tb = new MeshBuilder(false); modelRotor(tb, 0.9, 0.07);
    this.mainGeo = mb.build();
    this.tailGeo = tb.build();
    this.list = [];
    this.want = null;
    this.t = 0;
  }

  _spawn(pal, x, y, z, heading) {
    const root = new THREE.Group();
    root.rotation.order = 'YXZ';
    const body = new THREE.Mesh(this.geos[pal], this.mat);
    body.castShadow = true;
    const main = new THREE.Mesh(this.mainGeo, this.mat);
    main.position.set(...ROTOR);
    const tail = new THREE.Mesh(this.tailGeo, this.mat);
    tail.position.set(...TAIL);
    tail.rotation.z = Math.PI / 2;
    const model = new THREE.Group();
    model.scale.setScalar(SCALE);
    model.add(body, main, tail);
    root.add(model);
    const lights = navLights(model, [
      { kind: 'red', at: [1.05, 1.45, 0.6] }, { kind: 'green', at: [-1.05, 1.45, 0.6] },
      { kind: 'white', at: [0, 2.3, -7.95] }, { kind: 'beacon', at: [0, 3.1, -1.0], size: 0.14 },
    ]);
    this.scene.add(root);
    const e = { root, main, tail, lights, pal, x, y, z, heading, speed: 40, bank: 0, pitch: 0, mode: 'join', life: 0 };
    this.list.push(e);
    return e;
  }

  _remove(e) {
    e.lights.dispose();
    this.scene.remove(e.root);
    this.list.splice(this.list.indexOf(e), 1);
  }

  clear() { while (this.list.length) this._remove(this.list[0]); }

  /** up: whether you're flying the sea helicopter (and not just sat on a roof) */
  update(dt, player, up, night = 0) {
    this.t += dt;
    const flying = player.type === 'heli' && !!up && (player.lift || 0) > 15;
    const company = this.list.filter((e) => e.mode !== 'leave');
    if (flying && this.want == null) this.want = COUNT[0] + Math.floor(Math.random() * (COUNT[1] - COUNT[0] + 1));
    if (!flying) {
      this.want = null;
      // down (or out of the helicopter): they peel away, climbing off
      for (const e of company) { e.mode = 'leave'; e.life = 0; e.away = e.heading + (e.ang > 0 ? 0.9 : -0.9); }
    }
    if (flying && company.length < this.want && (this.joinT = (this.joinT ?? 2) - dt) <= 0) {
      this.joinT = 2 + Math.random() * 3;
      const used = new Set(company.map((e) => e.pal));
      let pal = Math.floor(Math.random() * PALS.length);
      for (let k = 0; k < PALS.length && used.has(pal); k++) pal = (pal + 1) % PALS.length;
      const h = player.heading, back = 260 + Math.random() * 120, side = (Math.random() - 0.5) * 200;
      const e = this._spawn(pal, player.x - Math.sin(h) * back + Math.cos(h) * side, player.lift + (Math.random() - 0.5) * 20, player.z - Math.cos(h) * back - Math.sin(h) * side, h);
      e.slot = company.length;
      // off each quarter, then astern
      e.ang = [2.2, -2.2, 0.9, -0.9][e.slot] ?? Math.random() * 6.28;
      e.dist = 34 + (e.slot % 2) * 8 + Math.random() * 8;
      e.dy = [6, -4, 10, -8][e.slot] ?? 0;
      e.wheel = (Math.random() < 0.5 ? -1 : 1) * (0.03 + Math.random() * 0.03);
      e.mode = 'escort';
    }
    for (const e of this.list.slice()) {
      e.life += dt;
      let vx, vz, ty;
      if (e.mode === 'escort') {
        // the place it's after, in your frame, wheeling slowly; plus where you'll be in a moment
        e.ang += e.wheel * dt;
        // (kept out of the way ahead and dead astern: the slots wheel back and forth off your quarters and beam)
        if ((Math.abs(e.ang) < 0.8 && Math.sign(e.wheel) !== Math.sign(e.ang)) || (Math.abs(e.ang) > 2.7 && Math.sign(e.wheel) === Math.sign(e.ang))) e.wheel = -e.wheel;
        const h = player.heading + e.ang, sw = Math.sin(this.t * 0.5 + e.slot * 2) * 4;
        const tx = player.x + Math.sin(h) * (e.dist + sw) + (player.vx || 0) * 0.8;
        const tz = player.z + Math.cos(h) * (e.dist + sw) + (player.vz || 0) * 0.8;
        ty = Math.max(25, player.lift + e.dy + Math.sin(this.t * 0.4 + e.slot) * 2);
        const dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz);
        // a helicopter: it flies straight at its place and slows into it, hovering if you do
        const vp = Math.hypot(player.vx || 0, player.vz || 0);
        const sp = Math.min(vp + 35, d * 0.9 + vp * 0.6);
        e.speed += (sp - e.speed) * Math.min(1, dt * 1.2);
        vx = d > 0.5 ? (dx / d) * e.speed : 0;
        vz = d > 0.5 ? (dz / d) * e.speed : 0;
        // it faces your way when it's alongside, and where it's going when it's catching up
        const face = d > 25 ? Math.atan2(dx, dz) : player.heading;
        const err = Math.atan2(Math.sin(face - e.heading), Math.cos(face - e.heading));
        e.turn = Math.max(-1.2, Math.min(1.2, err * 2));
      } else {
        // leaving: away to one side, climbing, faster and faster
        e.speed += (60 - e.speed) * Math.min(1, dt * 0.4);
        const err = Math.atan2(Math.sin(e.away - e.heading), Math.cos(e.away - e.heading));
        e.turn = Math.max(-0.6, Math.min(0.6, err * 1.2));
        vx = Math.sin(e.heading) * e.speed;
        vz = Math.cos(e.heading) * e.speed;
        ty = e.y + 12;
        if (e.life > 45 || Math.hypot(e.x - player.x, e.z - player.z) > 2400) { this._remove(e); continue; }
      }
      e.heading += e.turn * dt;
      e.x += vx * dt;
      e.z += vz * dt;
      e.y += (ty - e.y) * Math.min(1, dt * 0.8);
      // nose down with speed along its heading, banked into turns
      const fwd = vx * Math.sin(e.heading) + vz * Math.cos(e.heading);
      e.pitch += (Math.max(-0.1, Math.min(0.22, fwd * 0.005)) - e.pitch) * Math.min(1, dt * 2);
      e.bank += (Math.max(-0.4, Math.min(0.4, -e.turn * 0.35)) - e.bank) * Math.min(1, dt * 2);
      e.root.position.set(e.x, e.y, e.z);
      e.root.rotation.set(e.pitch, e.heading, e.bank);
      e.main.rotation.y += dt * 28;
      e.tail.rotation.x += dt * 60;
      e.lights.update(dt, night);
    }
  }
}
