// Planes in the sky: other seaplanes, in their own colours. Now and then one
// crosses overhead, high over the city; and when you take off in yours, two or
// three come and fly with you, holding loose places round you that slowly wheel
// about. When you come down on open water, about a quarter of them land with you and potter about on the water
// near you; the rest fly off into the sunset. Anywhere else they peel away.
import * as THREE from 'three';
import { sdfWorld } from '../world/layout.js';
import { TIDE } from '../environment/tide.js';
import { MeshBuilder } from '../world/meshbuilder.js';
import { modelSeaplane, modelPropeller } from '../boats/seaplane.js';
import { navLights, SPOTS } from '../boats/navLights.js';

const PALS = [
  { body: '#f2d23c', trim: '#1f3f7a' }, // yellow and navy
  { body: '#eef0ee', trim: '#1f7a7a' }, // white and teal
  { body: '#7fb6e0', trim: '#f4f1ea' }, // sky blue and white
  { body: '#c8282e', trim: '#f4f1ea' }, // red and white
  { body: '#2f6b4a', trim: '#e9dcc0' }, // green and cream
  { body: '#e8742a', trim: '#26282b' }, // orange and black
  { body: '#5a3f8c', trim: '#f2d23c' }, // violet and gold
  { body: '#26282b', trim: '#c8282e' }, // black and red
  { body: '#e9dcc0', trim: '#8a4f2a' }, // cream and mahogany
];
const PROP = [0, 2.05, 3.55];
const PASS_EVERY = [22, 55]; // s between planes crossing overhead
const ESCORTS = [3, 8]; // each flight: this many planes join you, at random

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
    const pl = { root, prop, lights: navLights(root, SPOTS.seaplane), x, y, z, heading, speed, bank: 0, pitch: 0, mode: 'pass', life: 0 };
    this.planes.push(pl);
    return pl;
  }

  _remove(pl) {
    this.scene.remove(pl.root);
    pl.lights.dispose();
    this.planes.splice(this.planes.indexOf(pl), 1);
  }

  clear() { while (this.planes.length) this._remove(this.planes[0]); }

  update(dt, player, sunDir = null, night = 0) {
    this.t += dt;
    for (const pl of this.planes) pl.lights.update(dt, night);
    const flying = player.type === 'seaplane' && (player.lift || 0) > 15;
    // back up again: the ones on the water take off and rejoin you
    if (flying) for (const pl of this.planes) if (pl.mode === 'taxi' || pl.mode === 'land') { pl.mode = 'escort'; pl.slot = this.planes.filter((q) => q.mode === 'escort').length - 1; pl.ang = (pl.slot % 2 ? -1 : 1) * (1 + pl.slot * 0.4); pl.dist = 80 + pl.slot * 20; pl.dy = 10; pl.wheel = 0.06; }
    const escorts = this.planes.filter((p) => p.mode === 'escort');
    // just landed: on open water a quarter of them (at least one) come down with you; the rest head for the sun
    if (this._wasFlying && !flying && escorts.length) {
      const open = player.type === 'seaplane' && sdfWorld(player.x, player.z) >= 50; // (sdfWorld tops out at 60: open water)
      const sh = sunDir && (sunDir.x || sunDir.z) ? Math.atan2(sunDir.x, sunDir.z) : -Math.PI / 2; // (toward the sun; west if none)
      const k = open ? Math.max(1, Math.round(escorts.length * 0.25)) : 0;
      escorts.slice().sort(() => Math.random() - 0.5).forEach((e, i) => {
        if (i < k) {
          // a patch of open water off your beam to come down on
          let tx = player.x, tz = player.z;
          for (let n = 0; n < 20; n++) {
            const a = player.heading + (i % 2 ? -1 : 1) * (1.2 + Math.random() * 0.8), d = 70 + i * 35 + Math.random() * 40;
            const x = player.x + Math.sin(a) * d, z = player.z + Math.cos(a) * d;
            if (sdfWorld(x, z) > 35) { tx = x; tz = z; break; }
          }
          e.mode = 'land'; e.tx = tx; e.tz = tz; e.cx = tx; e.cz = tz; e.life = 0;
        } else if (open) {
          e.mode = 'sunset'; e.life = 0; e.sh = sh + (Math.random() - 0.5) * 0.5; e.speed = 62;
        } else { e.mode = 'pass'; e.life = 0; e.speed = 60; }
      });
    }
    this._wasFlying = flying;
    // up you go: company joins you from behind, one after another
    if (flying && this._want == null) this._want = ESCORTS[0] + Math.floor(Math.random() * (ESCORTS[1] - ESCORTS[0] + 1));
    if (!flying) this._want = null;
    if (flying && escorts.length < this._want && (this._joinT = (this._joinT ?? 3) - dt) <= 0) {
      this._joinT = 2.5 + Math.random() * 3.5;
      const used = new Set(escorts.map((e) => e.pal));
      let pal = Math.floor(Math.random() * PALS.length);
      for (let k = 0; k < PALS.length && used.has(pal); k++) pal = (pal + 1) % PALS.length;
      const h = player.heading, back = 350 + Math.random() * 150, side = (Math.random() - 0.5) * 300;
      const pl = this._spawn(pal, player.x - Math.sin(h) * back + Math.cos(h) * side, (player.lift || 100) + (Math.random() - 0.5) * 30, player.z - Math.cos(h) * back - Math.sin(h) * side, h, 70);
      pl.pal = pal;
      pl.mode = 'escort';
      pl.slot = escorts.length; // a place round you: an angle and a distance, slowly turning
      // the first three on the wings and astern, then the rest round the gaps, on an outer ring and stacked
      pl.ang = [2.3, -2.3, Math.PI, 1.3, -1.3, 2.75, -2.75, 0.6][pl.slot] ?? Math.random() * 6.28;
      pl.dist = 70 + (pl.slot % 3) * 25 + Math.floor(pl.slot / 3) * 35 + Math.random() * 20;
      pl.dy = [12, -10, 20, 28, -18, 4, 36, -24][pl.slot] ?? 0;
      pl.wheel = (Math.random() < 0.5 ? -1 : 1) * (0.05 + Math.random() * 0.04); // rad/s round you
    }
    // (down you come: the landing above sent each escort its way)
    // now and then one crosses high overhead
    if (!flying && !this.planes.some((p) => p.mode === 'sunset') && (this.nextPass -= dt) <= 0) {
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
      } else if (pl.mode === 'land') {
        // a long, flat approach: down toward its patch of water, slowing, then settling onto it
        const dx = pl.tx - pl.x, dz = pl.tz - pl.z, d = Math.hypot(dx, dz);
        const want = d > 25 ? Math.atan2(dx, dz) : pl.heading;
        const err = Math.atan2(Math.sin(want - pl.heading), Math.cos(want - pl.heading));
        turn = Math.max(-0.5, Math.min(0.5, err * 1.2));
        const gy = TIDE.h + Math.min(pl.y - TIDE.h, Math.max(0, (d - 40) * 0.18));
        pl.y += (gy - pl.y) * Math.min(1, dt * 0.7);
        pl.speed += (Math.max(9, Math.min(45, d * 0.35)) - pl.speed) * Math.min(1, dt * 0.6);
        pl.pitch = Math.max(-0.12, Math.min(0.1, (gy - pl.y) * 0.03)) + (pl.y - TIDE.h < 4 ? 0.06 : 0); // (nose up to flare)
        if (pl.y - TIDE.h < 0.4 && (d < 40 || pl.life > 40)) { pl.mode = 'taxi'; pl.y = TIDE.h; pl.cx = pl.x; pl.cz = pl.z; pl.turnT = 0; }
      } else if (pl.mode === 'taxi') {
        // on the water, on its own autopilot: a slow wander round where it came down, steering clear of the shore
        pl.y = TIDE.h + Math.sin(this.t * 1.1 + pl.life) * 0.05;
        pl.speed += (4.5 - pl.speed) * Math.min(1, dt * 0.5);
        pl.pitch = Math.sin(this.t * 0.9 + pl.life) * 0.012;
        if ((pl.turnT -= dt) <= 0) { pl.turnT = 6 + Math.random() * 8; pl.want = pl.heading + (Math.random() - 0.5) * 2; }
        const fx = pl.x + Math.sin(pl.heading) * 25, fz = pl.z + Math.cos(pl.heading) * 25;
        if (sdfWorld(fx, fz) < 20 || Math.hypot(fx - pl.cx, fz - pl.cz) > 160) pl.want = Math.atan2(pl.cx - pl.x, pl.cz - pl.z) + (Math.random() - 0.5) * 0.6;
        const err = Math.atan2(Math.sin(pl.want - pl.heading), Math.cos(pl.want - pl.heading));
        turn = Math.max(-0.25, Math.min(0.25, err * 0.6));
        if (Math.hypot(pl.x - player.x, pl.z - player.z) > 1100) { this._remove(pl); continue; } // (you've left them behind)
      } else if (pl.mode === 'sunset') {
        // off into the sunset: turning for the sun, climbing away, until it's a speck
        const err = Math.atan2(Math.sin(pl.sh - pl.heading), Math.cos(pl.sh - pl.heading));
        turn = Math.max(-0.4, Math.min(0.4, err * 1.0));
        pl.y += (Math.min(320, pl.y + 30) - pl.y) * Math.min(1, dt * 0.15);
        pl.pitch = 0.06;
        pl.speed += (70 - pl.speed) * Math.min(1, dt * 0.3);
        if (pl.life > 120 || Math.hypot(pl.x - player.x, pl.z - player.z) > 3200) { this._remove(pl); continue; }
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
