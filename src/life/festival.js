// Festival nights (a festa). Some nights, from nine o'clock, fireworks go up
// from a fireworks barge moored out on the nearest open water (or on a wide
// canal if there's no open water near), and a procession of gondolas strung
// with lanterns rows slowly round and round it in a wide circle (an oval along
// the canal, if it's moored in one). Join the circle, going its way at its
// pace, and keep with it: the crowd cheers you along, and there's a little
// something for it.
//
// Also on demand: "Festival tonight" in the Time menu.
import * as THREE from 'three';
import { glowTexture } from '../environment/nightLights.js';
import { sdfWorld, sdfNormal } from '../world/layout.js';
import { TIDE } from '../environment/tide.js';
import { MeshBuilder } from '../world/meshbuilder.js';
import { modelFireworksBarge, bargeTubes, BARGE } from './fireworksBarge.js';

const MAXP = 2400; // firework sparks
const COLORS = [0xff4a3a, 0xffd23b, 0x4fd07a, 0x4aa8ff, 0xd26bff, 0xffffff, 0xff8ad8];
const N_BOATS = 9, SPEED = 1.6; // the procession
const RING_R = 44; // m: the circle round the barge, room for all the gondolas with gaps to slip in
const JOIN_R = 9, JOIN_T = 45; // m off the circle, s to keep with it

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
    this.site = this._moor(player);
    this._showBarge();
    this._procession();
    if (this.h.onStart) this.h.onStart();
    this.h.ui.toast(why || '🎆 Festa tonight! Fireworks from the barge out on the water, and a lantern procession nearby: fall in behind it', 5000);
  }

  // Where the barge moors: open water with room round it (best a couple of
  // hundred metres off, a good distance to watch from); failing that, the
  // middle of a wide canal, lying along it; failing that, the widest water found.
  _moor(player) {
    let roomy = null, open = null, canal = null, any = null;
    for (const r of [180, 240, 300, 380, 470, 580, 700, 850]) {
      for (let k = 0; k < 32; k++) {
        const a = (k / 32) * Math.PI * 2;
        const x = player.x + Math.sin(a) * r, z = player.z + Math.cos(a) * r;
        const d = sdfWorld(x, z);
        if (!any || d > any.d) any = { x, z, d };
        const score = Math.abs(r - 260);
        // best: room all round for the procession's circle
        if (d >= RING_R + 10 && (!roomy || score < roomy.score)) roomy = { x, z, d, score };
        else if (d >= 15 && (!open || score < open.score)) open = { x, z, d, score };
        else if (d >= 5 && d < 15 && (!canal || score < canal.score)) canal = { x, z, d, score };
      }
      if (roomy) break;
    }
    if (roomy) open = roomy;
    const s = open || canal || any;
    s.inCanal = !open && !!canal;
    if (open || !canal) {
      // broadside on to you, so you see the whole deck
      s.h = Math.atan2(player.x - s.x, player.z - s.z) + Math.PI / 2;
    } else {
      // along the canal: across the direction to the nearest wall
      const [nx, nz] = sdfNormal(s.x, s.z);
      s.h = Math.atan2(-nz, nx);
    }
    return s;
  }

  _showBarge() {
    if (!this.barge) {
      const b = new MeshBuilder(false);
      modelFireworksBarge(b);
      const root = new THREE.Group();
      const m = new THREE.Mesh(b.build(), this.h.traffic.material);
      m.castShadow = m.receiveShadow = true;
      root.add(m);
      // strings of coloured lights from the bow post to the stern post, down each side
      for (const x of [-BARGE.W / 2 + 0.2, BARGE.W / 2 - 0.2])
        for (let k = 0; k <= 14; k++) {
          const t = k / 14, z = -BARGE.L / 2 + 0.6 + t * (BARGE.L - 1.2);
          const sp = new THREE.Sprite(this.lanternMats[k % this.lanternMats.length]);
          sp.position.set(x * (0.35 + 0.65 * Math.sin(t * Math.PI)), BARGE.deck + 4.1 - 2.4 * Math.sin(t * Math.PI), z);
          sp.scale.setScalar(0.8);
          root.add(sp);
        }
      // the muzzle flash at whichever tube just fired
      this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffd9a0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.flash.scale.setScalar(5);
      root.add(this.flash);
      this.tubes = bargeTubes();
      this.barge = root;
    }
    this.barge.position.set(this.site.x, TIDE.h, this.site.z);
    this.barge.rotation.y = this.site.h;
    this.scene.add(this.barge);
  }

  stop() {
    if (!this.on) return;
    this.on = false;
    if (this.barge) this.scene.remove(this.barge);
    this.pts.visible = false;
    this.sp = [];
    this.rockets = [];
    for (const b of this.boats || []) this.scene.remove(b.root);
    this.boats = [];
  }

  // The loop the procession rows round, counter-clockwise, as points with
  // distance along it: a circle round the barge on open water (shrunk if the
  // water's tighter than hoped), or an oval up and down the canal past it.
  _loop() {
    const S = this.site, pts = [];
    const clear = (x, z, m) => sdfWorld(x, z) > m;
    let shape = null;
    if (!S.inCanal) {
      for (let R = Math.min(RING_R, S.d - 6); R >= 18; R -= 4) {
        let ok = true;
        for (let k = 0; k < 48 && ok; k++) { const a = (k / 48) * Math.PI * 2; ok = clear(S.x + Math.sin(a) * R, S.z + Math.cos(a) * R, 3); }
        if (ok) { shape = { R }; break; }
      }
    }
    if (shape) {
      const n = 96;
      for (let k = 0; k <= n; k++) { const a = (k / n) * Math.PI * 2; pts.push([S.x + Math.sin(a) * shape.R, S.z + Math.cos(a) * shape.R]); }
    } else {
      // a racetrack along the barge's length: straights each side, half-circles round the ends
      const fx = Math.sin(S.h), fz = Math.cos(S.h), rx = fz, rz = -fx;
      let w = Math.max(BARGE.W / 2 + 2.2, Math.min(9, S.d - 2.2));
      const half = BARGE.L / 2 + 26;
      const P = (u, v) => [S.x + fx * u + rx * v, S.z + fz * u + rz * v];
      const n = 24;
      for (let k = 0; k <= n; k++) pts.push(P(-half + (2 * half * k) / n, -w));
      for (let k = 1; k <= n; k++) { const a = -Math.PI / 2 + (k / n) * Math.PI; pts.push(P(half + Math.cos(a) * w, Math.sin(a) * w)); }
      for (let k = 1; k <= n; k++) pts.push(P(half - (2 * half * k) / n, w));
      for (let k = 1; k <= n; k++) { const a = Math.PI / 2 + (k / n) * Math.PI; pts.push(P(-half + Math.cos(a) * w, Math.sin(a) * w)); }
    }
    let s = 0;
    const path = pts.map((p, i) => { if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); return { x: p[0], z: p[1], s }; });
    this.loopLen = s;
    return path;
  }

  // the lantern-strung gondolas, spaced evenly round the loop
  _procession() {
    this.boats = [];
    this.path = this._loop();
    const T = this.h.traffic, gap = this.loopLen / N_BOATS;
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
      this.boats.push({ root, s: i * gap, phase: Math.random() * 6, man });
    }
  }

  /** a point on the loop (s wraps round), with its heading */
  _at(s) {
    const P = this.path, L = this.loopLen;
    s = ((s % L) + L) % L;
    let lo = 0, hi = P.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m].s < s) lo = m; else hi = m; }
    const a = P[lo], b = P[hi], t = b.s > a.s ? Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s))) : 0;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, h: Math.atan2(b.x - a.x, b.z - a.z) };
  }

  /** how far (x, z) is from the loop, and the loop's direction there */
  _nearLoop(x, z) {
    let best = Infinity, h = 0;
    const P = this.path;
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2));
      const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
      if (d < best) { best = d; h = Math.atan2(dx, dz); }
    }
    return { d: best, h };
  }

  // a shell goes up from one of the barge's tubes, fanning out a little so the bursts spread over the sky
  /** a salute of fireworks over (x, z), outside any festa: the lions' finale */
  salute(x, z, shells = 30, secs = 18) {
    this.salvo = { x, z, left: shells, every: secs / shells, next: 0.3 };
    this.pts.visible = true;
  }

  _salvo(dt) {
    const v = this.salvo;
    if (v.left > 0 && (v.next -= dt) <= 0) {
      v.next = v.every * (0.4 + Math.random() * 1.2);
      v.left--;
      for (let k = Math.random() < 0.35 ? 2 : 1; k > 0; k--) {
        const a = Math.random() * Math.PI * 2, r = 25 + Math.random() * 40;
        this.rockets.push({ x: v.x + Math.sin(a) * r, y: TIDE.h + 1, z: v.z + Math.cos(a) * r, vx: (Math.random() - 0.5) * 6, vz: (Math.random() - 0.5) * 6, vy: 55 + Math.random() * 20, top: 60 + Math.random() * 50, c: new THREE.Color(COLORS[Math.floor(Math.random() * COLORS.length)]) });
      }
    }
    if (v.left <= 0 && !this.rockets.length && !this.sp.length) { this.salvo = null; if (!this.on) this.pts.visible = false; }
  }

  /** rockets climbing, bursting, and the sparks falling (festa or salute) */
  _sparks(dt, camera) {
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.y += r.vy * dt;
      r.x += r.vx * dt;
      r.z += r.vz * dt;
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
  }

  _shell() {
    const S = this.site, tb = this.tubes[Math.floor(Math.random() * this.tubes.length)];
    const c = Math.cos(S.h), s = Math.sin(S.h);
    const x = S.x + tb[0] * c + tb[2] * s, z = S.z - tb[0] * s + tb[2] * c, y = TIDE.h + tb[1];
    const a = Math.random() * Math.PI * 2, out = 3 + Math.random() * 7;
    this.rockets.push({ x, y, z, vx: Math.sin(a) * out, vz: Math.cos(a) * out, vy: 55 + Math.random() * 20, top: 70 + Math.random() * 60, c: new THREE.Color(COLORS[Math.floor(Math.random() * COLORS.length)]) });
    this.flash.position.set(tb[0], tb[1] + 0.4, tb[2]);
    this.flash.material.opacity = 1;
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
    if (this.salvo) this._salvo(dt);
    if (!this.on) { if (this.salvo) this._sparks(dt, camera); return null; }
    this.t += dt;
    if (this.t > 240 || night < 0.3) { this.stop(); return null; }

    // ---- fireworks ----
    if ((this.nextShell -= dt) <= 0) {
      const finale = this.t > 200;
      this.nextShell = finale ? 0.25 + Math.random() * 0.4 : 1.2 + Math.random() * 2.2;
      this._shell();
      if (Math.random() < 0.3) this._shell();
    }
    this._sparks(dt, camera);

    // ---- the barge: bobbing at its mooring, the flash dying away, and solid to you ----
    if (this.barge) {
      this.barge.position.y = TIDE.h + Math.sin(this.t * 0.8) * 0.05;
      this.flash.material.opacity = Math.max(0, this.flash.material.opacity - dt * 5);
      const S = this.site, fx = Math.sin(S.h), fz = Math.cos(S.h), half = BARGE.L / 2 - BARGE.W / 2;
      const u = Math.max(-half, Math.min(half, (player.x - S.x) * fx + (player.z - S.z) * fz));
      const cx = S.x + fx * u, cz = S.z + fz * u, dx = player.x - cx, dz = player.z - cz, d = Math.hypot(dx, dz) || 0.01;
      const R = BARGE.W / 2 + player.beam * 0.5;
      if (d < R) {
        const nx = dx / d, nz = dz / d, vn = player.vx * nx + player.vz * nz;
        player.x = cx + nx * R; player.z = cz + nz * R;
        if (vn < 0) { player.vx -= vn * nx * 1.3; player.vz -= vn * nz * 1.3; player.bump = Math.max(player.bump, -vn); }
      }
    }

    // ---- the procession ----
    if (!this.boats.length) return null;
    let nearest = Infinity;
    for (const b of this.boats) {
      b.s += SPEED * dt;
      const q = this._at(b.s);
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
    // joining the circle: on it, going its way, at about its pace
    const on = this._nearLoop(player.x, player.z);
    const along = player.vx * Math.sin(on.h) + player.vz * Math.cos(on.h);
    const with_ = on.d < JOIN_R && along > 0.5 && player.speed < 4.5;
    if (with_) {
      this.joinT += dt;
      if (!this.joined) { this.joined = true; this.h.ui.toast('🏮 You\'ve joined the circle: round the barge with the lanterns, nice and slow', 3000); }
    } else if (this.joined && (on.d > JOIN_R * 2 || along < -0.5)) {
      this.joined = false;
      this.joinT = Math.max(0, this.joinT - 10);
    }
    if (this.joinT > JOIN_T && !this.rewarded) {
      this.rewarded = true;
      this.h.jobs.earn(15);
      this.h.audio.fanfare(true);
      this.h.ui.toast('🏮 The crowd cheers the procession round the barge, and you with it! +€15', 4000);
      if (this.h.onJoined) this.h.onJoined();
    }
    if (this.joined && !this.rewarded) return `🏮 In the circle ${Math.min(JOIN_T, Math.round(this.joinT))}/${JOIN_T} s: keep with the lanterns`;
    if (!this.joined && !this.rewarded && nearest < 150) return '🏮 The lantern procession circles the barge: join the circle, going its way, slowly';
    return null;
  }
}
