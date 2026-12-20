// Festival nights (a festa). Some nights, from nine o'clock, fireworks go up
// over the lagoon (or high over the rooftops, out toward the water), and a
// procession of gondolas strung with lanterns rows slowly along a canal near
// you. Fall in with it, slowly, and keep with it for a minute: the crowd on
// the quays cheers you along, and there's a little something for it.
//
// Also on demand: "Festival tonight" in the Time menu.
import * as THREE from 'three';
import { glowTexture } from '../environment/nightLights.js';
import { PathFollower } from '../navigation/pathFollower.js';
import { sdfWorld } from '../world/layout.js';
import { TIDE } from '../environment/tide.js';

const MAXP = 2400; // firework sparks
const COLORS = [0xff4a3a, 0xffd23b, 0x4fd07a, 0x4aa8ff, 0xd26bff, 0xffffff, 0xff8ad8];
const N_BOATS = 7, GAP = 15, SPEED = 1.5; // the procession
const JOIN_R = 22, JOIN_T = 60; // m from the line, s to stay with it

export class Festival {
  /** hooks: { ui, audio, jobs, traffic } */
  constructor(scene, hooks) {
    this.scene = scene;
    this.h = hooks;
    this.on = false;
    this.lastNight = -1;
    // sparks: one Points cloud, recycled
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAXP * 3);
    this.col = new Float32Array(MAXP * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.pts = new THREE.Points(g, new THREE.PointsMaterial({
      size: 2.4, map: glowTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    this.pts.frustumCulled = false;
    this.pts.visible = false;
    scene.add(this.pts);
    this.sp = []; // {x,y,z,vx,vy,vz,c:Color,life,max}
    this.rockets = [];
    this.lanternMats = [0xff5a3a, 0xffc23b, 0x6fe08a, 0xff8ad8].map((c) => new THREE.SpriteMaterial({ map: glowTexture(), color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  }

  /** start one now (the menu), or check whether tonight is a festa (called with the clock) */
  start(player, why) {
    if (this.on) return;
    this.on = true;
    this.t = 0;
    this.nextShell = 2;
    this.joinT = 0;
    this.joined = false;
    this.rewarded = false;
    this.pts.visible = true;
    // where the show goes up: out over the nearest open water, or 300 m off over the roofs
    let best = null;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2, r = 220 + (k % 3) * 80;
      const x = player.x + Math.sin(a) * r, z = player.z + Math.cos(a) * r;
      const d = sdfWorld(x, z);
      if (!best || d > best.d) best = { x, z, d };
    }
    this.site = best;
    this._procession(player);
    if (this.h.onStart) this.h.onStart();
    this.h.ui.toast(why || '🎆 Festa tonight! Fireworks over the water, and a lantern procession nearby: fall in behind it', 5000);
  }

  stop() {
    if (!this.on) return;
    this.on = false;
    this.pts.visible = false;
    this.sp = [];
    this.rockets = [];
    for (const b of this.boats || []) this.scene.remove(b.root);
    this.boats = [];
  }

  // a line of lantern-strung gondolas along a canal close by
  _procession(player) {
    this.boats = [];
    const P = new PathFollower({ lane: () => 0, straightBias: 2.5 });
    if (!P.startNear(player.x + Math.sin(player.heading) * 40, player.z + Math.cos(player.heading) * 40, player.heading)) return;
    // the path it rows along (with the start set back so the line enters from behind its leader)
    const path = [];
    let s = 0, last = null;
    for (let k = 0; k < 400 && s < 900; k++) {
      const w = P.shift();
      if (last) s += Math.hypot(w.x - last.x, w.z - last.z);
      path.push({ x: w.x, z: w.z, s });
      last = w;
    }
    this.path = path;
    this.lead = (N_BOATS - 1) * GAP; // the leader starts this far along; the rest behind
    const T = this.h.traffic;
    for (let i = 0; i < N_BOATS; i++) {
      const root = new THREE.Group();
      const hull = new THREE.Mesh(T.geo.gondola, T.material);
      root.add(hull);
      const man = new THREE.Mesh(T.geo.gondolier, T.material);
      man.position.set(0, 0.56, -4.2);
      root.add(man);
      // a string of lanterns from bow to stern on two little poles
      for (let k = 0; k < 7; k++) {
        const u = -4 + k * (8 / 6);
        const sag = 1.9 - 0.35 * Math.sin((k / 6) * Math.PI);
        const sp = new THREE.Sprite(this.lanternMats[(k + i) % this.lanternMats.length]);
        sp.position.set(0, sag, u);
        sp.scale.setScalar(0.75);
        root.add(sp);
      }
      this.scene.add(root);
      this.boats.push({ root, s: this.lead - i * GAP, phase: Math.random() * 6, man });
    }
  }

  _at(s) {
    const P = this.path;
    let lo = 0, hi = P.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m].s < s) lo = m; else hi = m; }
    const a = P[lo], b = P[hi], t = b.s > a.s ? Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s))) : 0;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, h: Math.atan2(b.x - a.x, b.z - a.z) };
  }

  _shell() {
    const S = this.site;
    const x = S.x + (Math.random() - 0.5) * 120, z = S.z + (Math.random() - 0.5) * 120;
    this.rockets.push({ x, y: TIDE.h + 2, z, vy: 55 + Math.random() * 20, top: 70 + Math.random() * 60, c: new THREE.Color(COLORS[Math.floor(Math.random() * COLORS.length)]) });
  }

  _burst(r, camPos) {
    const n = 90 + Math.floor(Math.random() * 90), sp = 14 + Math.random() * 10;
    const two = Math.random() < 0.3 ? new THREE.Color(COLORS[Math.floor(Math.random() * COLORS.length)]) : null;
    for (let i = 0; i < n && this.sp.length < MAXP; i++) {
      // even directions on a sphere
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, q = Math.sqrt(1 - u * u);
      const v = sp * (0.85 + Math.random() * 0.3);
      this.sp.push({ x: r.x, y: r.y, z: r.z, vx: q * Math.cos(a) * v, vy: u * v, vz: q * Math.sin(a) * v, c: two && i % 2 ? two : r.c, life: 0, max: 1.6 + Math.random() * 0.9 });
    }
    const d = Math.hypot(r.x - camPos.x, r.y - camPos.y, r.z - camPos.z);
    this.h.audio.firework(d / 343, 1);
  }

  /** returns a prompt line for the procession, or null */
  update(dt, hour, night, player, camera) {
    // a festa on some nights (one in three or so), from nine; decided once an evening
    if (this._lastHour !== undefined && hour < this._lastHour - 12) this._days = (this._days || 0) + 1;
    this._lastHour = hour;
    const day = this._days || 0;
    // decided in the early evening, so the radio can tell you it's on
    if (hour >= 19 && hour < 23 && this.decided !== day) {
      this.decided = day;
      this.tonight = Math.random() < 0.35;
      if (this.tonight && this.h.onTonight) this.h.onTonight();
    }
    if (!this.on && this.tonight && night > 0.6 && hour >= 21 && hour < 23 && this.lastNight !== day) {
      this.lastNight = day;
      this.tonight = false;
      this.start(player);
    }
    if (!this.on) return null;
    this.t += dt;
    if (this.t > 240 || night < 0.3) { this.stop(); return null; }

    // ---- fireworks ----
    if ((this.nextShell -= dt) <= 0) {
      const finale = this.t > 200;
      this.nextShell = finale ? 0.25 + Math.random() * 0.4 : 1.2 + Math.random() * 2.2;
      this._shell();
      if (Math.random() < 0.3) this._shell();
    }
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.y += r.vy * dt;
      r.vy -= 9.8 * dt;
      if (this.sp.length < MAXP) this.sp.push({ x: r.x, y: r.y, z: r.z, vx: 0, vy: -2, vz: 0, c: new THREE.Color(1, 0.8, 0.5), life: 0, max: 0.4 });
      if (r.y >= r.top || r.vy < 5) { this._burst(r, camera.position); this.rockets.splice(i, 1); }
    }
    let n = 0;
    for (let i = this.sp.length - 1; i >= 0; i--) {
      const p = this.sp[i];
      p.life += dt;
      if (p.life >= p.max) { this.sp[i] = this.sp[this.sp.length - 1]; this.sp.pop(); continue; }
      const drag = Math.exp(-1.6 * dt);
      p.vx *= drag; p.vy = p.vy * drag - 6 * dt; p.vz *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
    for (const p of this.sp) {
      const k = 1 - p.life / p.max, tw = k * (0.75 + 0.25 * Math.sin(p.life * 40 + p.x));
      this.pos[n * 3] = p.x; this.pos[n * 3 + 1] = p.y; this.pos[n * 3 + 2] = p.z;
      this.col[n * 3] = p.c.r * tw; this.col[n * 3 + 1] = p.c.g * tw; this.col[n * 3 + 2] = p.c.b * tw;
      n++;
    }
    const g = this.pts.geometry;
    g.setDrawRange(0, n);
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;

    // ---- the procession ----
    if (!this.boats.length) return null;
    this.lead += SPEED * dt;
    let nearest = Infinity;
    for (const b of this.boats) {
      b.s += SPEED * dt;
      const q = this._at(Math.max(0, b.s));
      b.phase += dt;
      b.root.position.set(q.x, TIDE.h + Math.sin(b.phase * 1.3) * 0.03, q.z);
      b.root.rotation.y = q.h;
      b.man.rotation.x = Math.sin(b.phase * 1.6) * 0.12;
      nearest = Math.min(nearest, Math.hypot(player.x - q.x, player.z - q.z));
      // solid to you: a gondola-sized capsule you're pushed out of (it rows on regardless)
      const fx = Math.sin(q.h), fz = Math.cos(q.h);
      const u = Math.max(-4.2, Math.min(4.2, (player.x - q.x) * fx + (player.z - q.z) * fz));
      const cx = q.x + fx * u, cz = q.z + fz * u, dx = player.x - cx, dz = player.z - cz, d = Math.hypot(dx, dz) || 0.01;
      const R = 0.75 + player.beam * 0.5;
      if (d < R) {
        const nx = dx / d, nz = dz / d, vn = player.vx * nx + player.vz * nz;
        player.x = cx + nx * R; player.z = cz + nz * R;
        if (vn < 0) { player.vx -= vn * nx * 1.3; player.vz -= vn * nz * 1.3; }
      }
    }
    if (this.lead > this.path[this.path.length - 1].s - 20) { for (const b of this.boats) this.scene.remove(b.root); this.boats = []; return null; }
    // falling in with it: close to the line, going its pace
    const with_ = nearest < JOIN_R && player.speed < 4;
    if (with_) {
      this.joinT += dt;
      if (!this.joined) { this.joined = true; this.h.ui.toast('🏮 You\'ve joined the procession: keep with it, nice and slow', 3000); }
    } else if (this.joined && nearest > JOIN_R * 2) {
      this.joined = false;
      this.joinT = Math.max(0, this.joinT - 10);
    }
    if (this.joinT > JOIN_T && !this.rewarded) {
      this.rewarded = true;
      this.h.jobs.earn(15);
      this.h.audio.fanfare(true);
      this.h.ui.toast('🏮 The quays cheer the procession, and you with it! +€15', 4000);
    }
    if (this.joined && !this.rewarded) return `🏮 In the procession ${Math.min(JOIN_T, Math.round(this.joinT))}/${JOIN_T} s: keep with the lanterns`;
    if (!this.joined && !this.rewarded && nearest < 120) return '🏮 A lantern procession: fall in with it, slowly';
    return null;
  }
}
