// Lagoon wildlife, out on open water: grey herons wading in the shallows by
// the islands (they flap off when a boat comes close), lines of cormorants
// flying low over the water, and fish jumping now and then.
import * as THREE from 'three';
import { sdfWorld } from '../world/layout.js';
import { TIDE } from '../environment/tide.js';

const NHERON = 4;

function heronMesh() {
  const g = new THREE.Group();
  const grey = new THREE.MeshLambertMaterial({ color: 0x9aa2a8 }), white = new THREE.MeshLambertMaterial({ color: 0xe6e6e2 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x2d2f33 }), beak = new THREE.MeshLambertMaterial({ color: 0xd9a23a });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.6), grey);
  body.position.set(0, 0.95, 0);
  body.rotation.x = -0.35;
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.08), white);
  neck.position.set(0, 1.3, 0.26);
  neck.rotation.x = 0.35;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.16), white);
  head.position.set(0, 1.55, 0.36);
  const bill = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.22), beak);
  bill.position.set(0, 1.54, 0.54);
  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.18), dark);
  crest.position.set(0, 1.6, 0.24);
  const legs = [-0.06, 0.06].map((x) => {
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.85, 0.03), dark);
    l.position.set(x, 0.42, 0);
    return l;
  });
  const wings = [-1, 1].map((s) => {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.03, 0.4), grey);
    w.geometry.translate(s * 0.38, 0, 0);
    w.position.set(s * 0.1, 1.0, 0);
    w.visible = false;
    return w;
  });
  g.add(body, neck, head, bill, crest, ...legs, ...wings);
  g.userData = { wings, legs };
  return g;
}

function cormorantMesh() {
  const g = new THREE.Group();
  const black = new THREE.MeshLambertMaterial({ color: 0x1b1d1f });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.6), black);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.2), black);
  head.position.set(0, 0.03, 0.38);
  const wings = [-1, 1].map((s) => {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.02, 0.22), black);
    w.geometry.translate(s * 0.28, 0, 0);
    w.position.set(s * 0.07, 0.03, 0.02);
    return w;
  });
  g.add(body, head, ...wings);
  g.userData = { wings };
  return g;
}

export class Wildlife {
  constructor(scene, spray) {
    this.scene = scene;
    this.spray = spray;
    this.herons = [];
    for (let i = 0; i < NHERON; i++) {
      const m = heronMesh();
      m.visible = false;
      scene.add(m);
      this.herons.push({ m, state: 'none', t: 0 });
    }
    this.flock = [];
    for (let i = 0; i < 5; i++) {
      const m = cormorantMesh();
      m.visible = false;
      scene.add(m);
      this.flock.push(m);
    }
    this.flockT = 5;
    this.flight = null;
    this.fishT = 3;
    this.jumps = [];
    this.fishMat = new THREE.MeshLambertMaterial({ color: 0xb8c4cc, emissive: 0x222a30 });
    this.fishGeo = new THREE.BoxGeometry(0.1, 0.16, 0.42);
    this.t = 0;
  }

  // a wading spot: shallow water just off an island's shore, ahead-ish of the boat
  _heronSpot(p) {
    for (let k = 0; k < 20; k++) {
      const a = p.heading + (Math.random() - 0.5) * 2.4, r = 45 + Math.random() * 90;
      let x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r;
      const d = sdfWorld(x, z);
      if (d < 3 || d > 40) continue;
      // walk toward the shore until it's ankle-deep (0.6-1.4 m off the land)
      for (let i = 0; i < 30; i++) {
        const e = 0.5, gx = sdfWorld(x + e, z) - sdfWorld(x - e, z), gz = sdfWorld(x, z + e) - sdfWorld(x, z - e);
        const l = Math.hypot(gx, gz) || 1, dd = sdfWorld(x, z);
        if (dd < 1.4) break;
        x -= (gx / l) * (dd - 1); z -= (gz / l) * (dd - 1);
      }
      const dd = sdfWorld(x, z);
      if (dd < 0.5 || dd > 1.6) continue;
      if (this.herons.some((h) => h.state !== 'none' && Math.hypot(h.m.position.x - x, h.m.position.z - z) < 20)) continue;
      return [x, z];
    }
    return null;
  }

  update(dt, p, open, night) {
    this.t += dt;
    // ---- herons ----
    for (const h of this.herons) {
      const m = h.m;
      if (h.state === 'none') {
        if (!open || night || Math.random() > dt * 0.5) continue;
        const s = this._heronSpot(p);
        if (!s) continue;
        m.position.set(s[0], TIDE.h - 0.3, s[1]);
        m.rotation.set(0, Math.random() * Math.PI * 2, 0);
        m.visible = true;
        m.userData.wings.forEach((w) => { w.visible = false; });
        h.state = 'wade';
        h.t = 0;
        continue;
      }
      const d = Math.hypot(m.position.x - p.x, m.position.z - p.z);
      if (h.state === 'wade') {
        m.position.y = TIDE.h - 0.3;
        // now and then a slow step, a turn of the head
        if (Math.random() < dt * 0.15) m.rotation.y += (Math.random() - 0.5) * 0.8;
        if (d < 16 + p.speed) {
          h.state = 'fly';
          h.t = 0;
          h.dir = Math.atan2(m.position.x - p.x, m.position.z - p.z);
          m.rotation.y = h.dir;
          m.userData.wings.forEach((w) => { w.visible = true; });
        } else if (d > 260) { h.state = 'none'; m.visible = false; }
      } else {
        h.t += dt;
        const v = 5 + h.t * 2;
        m.position.x += Math.sin(h.dir) * v * dt;
        m.position.z += Math.cos(h.dir) * v * dt;
        m.position.y += (1.2 + h.t * 0.5) * dt;
        m.userData.wings.forEach((w, i) => { w.rotation.z = (i ? -1 : 1) * Math.sin(this.t * 7) * 0.6; });
        m.userData.legs.forEach((l) => { l.rotation.x = 1.2; });
        if (h.t > 12) { h.state = 'none'; m.visible = false; m.userData.legs.forEach((l) => { l.rotation.x = 0; }); }
      }
    }

    // ---- a line of cormorants, low over the water ----
    if (!this.flight && open && !night && (this.flockT -= dt) <= 0) {
      const a = Math.random() * Math.PI * 2, side = Math.random() < 0.5 ? -1 : 1;
      const cx = p.x + Math.sin(p.heading) * 60, cz = p.z + Math.cos(p.heading) * 60;
      const n = 3 + Math.floor(Math.random() * 3);
      this.flight = { x: cx - Math.sin(a) * 160, z: cz - Math.cos(a) * 160, dir: a, t: 0, n, side };
      this.flock.forEach((m, i) => { m.visible = i < n; });
    }
    if (this.flight) {
      const F = this.flight;
      F.t += dt;
      F.x += Math.sin(F.dir) * 13 * dt;
      F.z += Math.cos(F.dir) * 13 * dt;
      const rx = Math.cos(F.dir), rz = -Math.sin(F.dir);
      this.flock.forEach((m, i) => {
        if (i >= F.n) return;
        // in a ragged line, each a little behind and to the side of the one before
        const back = i * 2.2, off = i * 1.1 * F.side;
        m.position.set(F.x - Math.sin(F.dir) * back + rx * off, TIDE.h + 1.4 + Math.sin(F.t * 0.7 + i) * 0.3, F.z - Math.cos(F.dir) * back + rz * off);
        m.rotation.set(0, F.dir, 0);
        const flap = Math.sin(F.t * 9 + i * 1.3);
        m.userData.wings.forEach((w, k) => { w.rotation.z = (k ? -1 : 1) * flap * 0.5; });
      });
      if (F.t > 26) { this.flight = null; this.flock.forEach((m) => { m.visible = false; }); this.flockT = 25 + Math.random() * 35; }
    }

    // ---- a fish jumping ----
    if (open && (this.fishT -= dt) <= 0) {
      this.fishT = 3 + Math.random() * 7;
      const a = p.heading + (Math.random() - 0.5) * 2, r = 10 + Math.random() * 35;
      const x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r;
      if (sdfWorld(x, z) > 4) {
        const m = new THREE.Mesh(this.fishGeo, this.fishMat);
        const dir = Math.random() * Math.PI * 2;
        this.scene.add(m);
        this.jumps.push({ m, x, z, dir, t: 0, T: 0.7 + Math.random() * 0.3, len: 1 + Math.random() * 1.5 });
        this.spray.burst(x, z, Math.sin(dir), Math.cos(dir), 0.5);
      }
    }
    for (let i = this.jumps.length - 1; i >= 0; i--) {
      const j = this.jumps[i];
      j.t += dt;
      const k = j.t / j.T;
      j.m.position.set(j.x + Math.sin(j.dir) * j.len * k, TIDE.h + 4 * 0.6 * k * (1 - k), j.z + Math.cos(j.dir) * j.len * k);
      j.m.rotation.set(-(k - 0.5) * 2.4, j.dir, 0, 'YXZ');
      if (k >= 1) {
        this.spray.burst(j.m.position.x, j.m.position.z, Math.sin(j.dir), Math.cos(j.dir), 0.6);
        this.scene.remove(j.m);
        this.jumps.splice(i, 1);
      }
    }
  }
}
