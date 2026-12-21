// Planes in the sky: other seaplanes, in their own colours. Now and then one
// crosses overhead, high over the city; and when you take off in yours, two or
// three come and fly with you, holding loose places round you that slowly wheel
// about, then peel away when you come down.
import * as THREE from 'three';
import { MeshBuilder } from '../world/meshbuilder.js';
import { modelSeaplane, modelPropeller } from '../boats/seaplane.js';

const PALS = [
  { body: '#f2d23c', trim: '#1f3f7a' }, // yellow and navy
  { body: '#eef0ee', trim: '#1f7a7a' }, // white and teal
  { body: '#7fb6e0', trim: '#f4f1ea' }, // sky blue and white
  { body: '#c8282e', trim: '#f4f1ea' }, // red and white
  { body: '#2f6b4a', trim: '#e9dcc0' }, // green and cream
  { body: '#e8742a', trim: '#26282b' }, // orange and black
];
const PROP = [0, 2.05, 3.55];
const PASS_EVERY = [22, 55]; // s between planes crossing overhead
const ESCORTS = 3;

export class AirTraffic {
  constructor(scene, material) {
    this.scene = scene;
    this.mat = material;
    this.geos = PALS.map((pal) => { const b = new MeshBuilder(false); modelSeaplane(b, pal); return b.build(); });
    const pb = new MeshBuilder(false);
    modelPropeller(pb);
    this.propGeo = pb.build();
    this.planes = [];
    this.nextPass = 8 + Math.random() * 14;
    this.t = 0;
  }

  _spawn(pal, x, y, z, heading, speed) {
    const root = new THREE.Group();
    const body = new THREE.Mesh(this.geos[pal], this.mat);
    body.castShadow = true;
    root.add(body);
    const prop = new THREE.Mesh(this.propGeo, this.mat);
    prop.position.set(...PROP);
    root.add(prop);
    root.rotation.order = 'YXZ';
    this.scene.add(root);
    const pl = { root, prop, x, y, z, heading, speed, bank: 0, pitch: 0, mode: 'pass', life: 0 };
    this.planes.push(pl);
    return pl;
  }

  _remove(pl) {
    this.scene.remove(pl.root);
    this.planes.splice(this.planes.indexOf(pl), 1);
  }

  clear() { while (this.planes.length) this._remove(this.planes[0]); }

  update(dt, player) {
    this.t += dt;
    const flying = player.type === 'seaplane' && (player.lift || 0) > 15;
    const escorts = this.planes.filter((p) => p.mode === 'escort');
    // up you go: company joins you from behind, one after another
    if (flying && escorts.length < ESCORTS && (this._joinT = (this._joinT ?? 3) - dt) <= 0) {
      this._joinT = 4 + Math.random() * 5;
      const used = new Set(escorts.map((e) => e.pal));
      let pal = Math.floor(Math.random() * PALS.length);
      while (used.has(pal)) pal = (pal + 1) % PALS.length;
      const h = player.heading, back = 350 + Math.random() * 150, side = (Math.random() - 0.5) * 300;
      const pl = this._spawn(pal, player.x - Math.sin(h) * back + Math.cos(h) * side, (player.lift || 100) + (Math.random() - 0.5) * 30, player.z - Math.cos(h) * back - Math.sin(h) * side, h, 70);
      pl.pal = pal;
      pl.mode = 'escort';
      pl.slot = escorts.length; // a place round you: an angle and a distance, slowly turning
      pl.ang = [2.3, -2.3, Math.PI][pl.slot] ?? Math.random() * 6.28;
      pl.dist = 70 + pl.slot * 25 + Math.random() * 20;
      pl.dy = [12, -10, 20][pl.slot] ?? 0;
      pl.wheel = (Math.random() < 0.5 ? -1 : 1) * (0.05 + Math.random() * 0.04); // rad/s round you
    }
    // down you come: they peel away and fly on
    if (!flying) for (const e of escorts) { e.mode = 'pass'; e.life = 0; e.speed = 60; }
    // now and then one crosses high overhead
    if (!flying && (this.nextPass -= dt) <= 0) {
      this.nextPass = PASS_EVERY[0] + Math.random() * (PASS_EVERY[1] - PASS_EVERY[0]);
      const h = Math.random() * Math.PI * 2, off = (Math.random() - 0.5) * 500, D = 1600;
      const sx = player.x - Math.sin(h) * D + Math.cos(h) * off, sz = player.z - Math.cos(h) * D - Math.sin(h) * off;
      const pal = Math.floor(Math.random() * PALS.length), alt = 85 + Math.random() * 75, v = 52 + Math.random() * 12;
      this._spawn(pal, sx, alt, sz, h, v);
      // now and then a pair, the second a little behind, out to one side and above
      if (Math.random() < 0.3) {
        const sg = Math.random() < 0.5 ? -1 : 1;
        this._spawn((pal + 1 + Math.floor(Math.random() * (PALS.length - 1))) % PALS.length, sx - Math.sin(h) * 30 + Math.cos(h) * 45 * sg, alt + 12, sz - Math.cos(h) * 30 - Math.sin(h) * 45 * sg, h, v);
      }
    }
    for (const pl of this.planes.slice()) {
      pl.life += dt;
      let turn = 0;
      if (pl.mode === 'escort') {
        // the place it's after: round you, in your frame, wheeling slowly
        pl.ang += pl.wheel * dt;
        const h = player.heading + pl.ang, sw = Math.sin(this.t * 0.4 + pl.slot * 2) * 10;
        const tx = player.x + Math.sin(h) * (pl.dist + sw), tz = player.z + Math.cos(h) * (pl.dist + sw);
        const ty = Math.max(40, (player.lift || 100) + pl.dy + Math.sin(this.t * 0.3 + pl.slot) * 4);
        // plus where you'll be in a moment, so it flies alongside rather than chasing
        const lead = 1.2, vx = player.vx || 0, vz = player.vz || 0;
        let ax = tx + vx * lead, az = tz + vz * lead;
        // too close to you (crossing over to its place, say): it sheers off, outward and up
        const ox = pl.x - player.x, oz = pl.z - player.z, oy = pl.y - (player.lift || 0), od = Math.hypot(ox, oz, oy);
        if (od < 40) {
          const push = (40 - od) * 3;
          ax += (ox / (od || 1)) * push; az += (oz / (od || 1)) * push;
          pl.y += Math.sign(oy || 1) * (40 - od) * 0.4 * dt;
        }
        const dx = ax - pl.x, dz = az - pl.z, d = Math.hypot(dx, dz);
        const want = Math.atan2(dx, dz);
        const err = Math.atan2(Math.sin(want - pl.heading), Math.cos(want - pl.heading));
        turn = Math.max(-0.7, Math.min(0.7, err * 1.6));
        const vp = Math.hypot(vx, vz);
        pl.speed += (Math.max(35, Math.min(vp + d * 0.25, vp + 45)) - pl.speed) * Math.min(1, dt * 0.8);
        pl.y += (ty - pl.y) * Math.min(1, dt * 0.6);
        pl.pitch = Math.max(-0.25, Math.min(0.25, (ty - pl.y) * 0.02));
      } else {
        pl.y += Math.sin(pl.life * 0.3) * dt * 0.8;
        pl.pitch = 0;
        if (pl.life > 70 || Math.hypot(pl.x - player.x, pl.z - player.z) > 2600) { this._remove(pl); continue; }
      }
      pl.heading += turn * dt;
      pl.x += Math.sin(pl.heading) * pl.speed * dt;
      pl.z += Math.cos(pl.heading) * pl.speed * dt;
      pl.bank += (-turn * 0.9 - pl.bank) * Math.min(1, dt * 2);
      pl.root.position.set(pl.x, pl.y, pl.z);
      pl.root.rotation.set(-pl.pitch, pl.heading, pl.bank);
      pl.prop.rotation.z += dt * 60;
    }
  }
}
