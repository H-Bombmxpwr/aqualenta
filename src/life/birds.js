// Pigeons pecking on the quays that scatter when the boat passes, plus gulls
// circling overhead. Instanced bodies + wings; wings flap by scaling.
import * as THREE from 'three';

const MAXP = 160;
const NGULL = 7;

function birdGeometries(bodyColor, wingColor, size) {
  const body = new THREE.BoxGeometry(0.12 * size, 0.12 * size, 0.28 * size);
  const head = new THREE.BoxGeometry(0.08 * size, 0.08 * size, 0.08 * size).translate(0, 0.08 * size, 0.15 * size);
  const tail = new THREE.BoxGeometry(0.1 * size, 0.02 * size, 0.12 * size).translate(0, 0.02 * size, -0.18 * size);
  const merged = mergeSimple([body, head, tail]);
  // wings: two flat triangles spanning x
  const s = size;
  const wing = new THREE.BufferGeometry();
  wing.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0.03 * s, 0.08 * s, 0.42 * s, 0.03 * s, -0.04 * s, 0, 0.03 * s, -0.1 * s,
    0, 0.03 * s, 0.08 * s, 0, 0.03 * s, -0.1 * s, -0.42 * s, 0.03 * s, -0.04 * s,
  ], 3));
  wing.computeVertexNormals();
  return {
    body: merged,
    wing,
    bodyMat: new THREE.MeshLambertMaterial({ color: bodyColor }),
    wingMat: new THREE.MeshLambertMaterial({ color: wingColor, side: THREE.DoubleSide }),
  };
}

function mergeSimple(geos) {
  const pos = [], nrm = [];
  for (const g of geos) {
    const ng = g.toNonIndexed();
    pos.push(...ng.attributes.position.array);
    nrm.push(...ng.attributes.normal.array);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return out;
}

export class Birds {
  constructor(scene) {
    const p = birdGeometries('#8a8f98', '#7a808a', 1);
    this.pBody = new THREE.InstancedMesh(p.body, p.bodyMat, MAXP);
    this.pWing = new THREE.InstancedMesh(p.wing, p.wingMat, MAXP);
    const g = birdGeometries('#f2f2ee', '#c9ccd0', 3.2);
    this.gBody = new THREE.InstancedMesh(g.body, g.bodyMat, NGULL);
    this.gWing = new THREE.InstancedMesh(g.wing, g.wingMat, NGULL);
    for (const m of [this.pBody, this.pWing, this.gBody, this.gWing]) {
      m.frustumCulled = false;
      m.count = 0;
      scene.add(m);
    }
    this.flocks = [];
    this.cooldown = new Map();
    this.scanTimer = 0;
    this.d = new THREE.Object3D();
    this.onTakeoff = null;
    this.gulls = Array.from({ length: NGULL }, (_, i) => ({
      a: Math.random() * Math.PI * 2, r: 25 + Math.random() * 40, h: 28 + Math.random() * 22,
      sp: (0.12 + Math.random() * 0.1) * (i % 2 ? 1 : -1), flap: 0, cx: 0, cz: 0,
    }));
    this.t = 0;
  }

  clear() {
    this.flocks = [];
    this.cooldown.clear();
  }

  update(dt, world, player) {
    this.t += dt;
    this.scanTimer -= dt;
    if (this.scanTimer <= 0) {
      this.scanTimer = 0.8;
      const spots = [];
      world.near(player.x, player.z, 1, (d) => spots.push(...d.pigeonSpotsW));
      const have = new Set(this.flocks.map((f) => f.key));
      for (const s of spots) {
        const key = `${Math.round(s.x)},${Math.round(s.z)}`;
        if (have.has(key)) continue;
        if ((this.cooldown.get(key) || 0) > this.t) continue;
        if (Math.hypot(s.x - player.x, s.z - player.z) < 25) continue; // don't pop in nearby
        const n = 4 + Math.floor(Math.random() * 6);
        const birds = [];
        for (let i = 0; i < n; i++) {
          birds.push({
            x: s.x + (Math.random() - 0.5) * 2.5, z: s.z + (Math.random() - 0.5) * 2.5, y: s.y,
            yaw: Math.random() * 6.28, vx: 0, vy: 0, vz: 0, peck: Math.random() * 6, flap: Math.random() * 6,
          });
        }
        this.flocks.push({ key, spot: s, birds, flying: false, timer: 0 });
      }
      this.flocks = this.flocks.filter((f) => Math.hypot(f.spot.x - player.x, f.spot.z - player.z) < 140);
    }

    let n = 0;
    const d = this.d;
    for (let fi = this.flocks.length - 1; fi >= 0; fi--) {
      const f = this.flocks[fi];
      const dp = Math.hypot(f.spot.x - player.x, f.spot.z - player.z);
      if (!f.flying && dp < 13 && player.speed > 0.5) {
        f.flying = true;
        if (this.onTakeoff) this.onTakeoff(f.spot);
        for (const b of f.birds) {
          const ax = b.x - player.x, az = b.z - player.z, l = Math.hypot(ax, az) || 1;
          const sp = 3 + Math.random() * 3;
          b.vx = (ax / l) * sp + (Math.random() - 0.5) * 2;
          b.vz = (az / l) * sp + (Math.random() - 0.5) * 2;
          b.vy = 3 + Math.random() * 2.5;
          b.yaw = Math.atan2(b.vx, b.vz);
        }
      }
      if (f.flying) {
        f.timer += dt;
        for (const b of f.birds) {
          b.vy += (1.2 - b.vy) * dt * 0.3;
          b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
          b.flap += dt * 22;
        }
        if (f.timer > 7) {
          this.cooldown.set(f.key, this.t + 50 + Math.random() * 40);
          this.flocks.splice(fi, 1);
          continue;
        }
      } else {
        for (const b of f.birds) {
          b.peck += dt * (2 + Math.random());
          if (Math.random() < dt * 0.3) b.yaw += (Math.random() - 0.5) * 2;
        }
      }
      for (const b of f.birds) {
        if (n >= MAXP) break;
        const peckDip = f.flying ? 0 : Math.max(0, Math.sin(b.peck * 2)) * 0.25;
        d.position.set(b.x, b.y + 0.07, b.z);
        d.rotation.set(peckDip, b.yaw, 0, 'YXZ');
        d.scale.setScalar(1);
        d.updateMatrix();
        this.pBody.setMatrixAt(n, d.matrix);
        const span = f.flying ? 0.35 + 0.65 * Math.abs(Math.sin(b.flap)) : 0.22;
        d.scale.set(span, 1, 1);
        d.position.y += f.flying ? Math.sin(b.flap) * 0.04 : 0;
        d.updateMatrix();
        this.pWing.setMatrixAt(n, d.matrix);
        n++;
      }
    }
    this.pBody.count = this.pWing.count = n;
    this.pBody.instanceMatrix.needsUpdate = this.pWing.instanceMatrix.needsUpdate = true;

    // gulls drift to follow the player loosely
    this.gulls.forEach((g, i) => {
      g.cx += (player.x - g.cx) * Math.min(1, dt * 0.08);
      g.cz += (player.z - g.cz) * Math.min(1, dt * 0.08);
      if (Math.hypot(player.x - g.cx, player.z - g.cz) > 300) { g.cx = player.x; g.cz = player.z; }
      g.a += g.sp * dt;
      const x = g.cx + Math.cos(g.a) * g.r, z = g.cz + Math.sin(g.a) * g.r;
      const y = g.h + Math.sin(this.t * 0.3 + i) * 3;
      const yaw = Math.atan2(-Math.sin(g.a) * Math.sign(g.sp), Math.cos(g.a) * Math.sign(g.sp));
      const flapping = Math.sin(this.t * 0.25 + i * 2) > 0.6;
      g.flap += dt * (flapping ? 9 : 0);
      d.position.set(x, y, z);
      d.rotation.set(0, yaw, -Math.sign(g.sp) * 0.25, 'YXZ');
      d.scale.setScalar(1);
      d.updateMatrix();
      this.gBody.setMatrixAt(i, d.matrix);
      d.scale.set(flapping ? 0.6 + 0.4 * Math.cos(g.flap) : 1, 1, 1);
      d.updateMatrix();
      this.gWing.setMatrixAt(i, d.matrix);
    });
    this.gBody.count = this.gWing.count = NGULL;
    this.gBody.instanceMatrix.needsUpdate = this.gWing.instanceMatrix.needsUpdate = true;
  }
}
