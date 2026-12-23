// A stream of bubbles: little silvery spheres let go at a point, wobbling up and swelling as they rise, gone
// at the surface or after a few seconds. The submarines trail them from the propeller while they're under.
import * as THREE from 'three';
import { TIDE } from '../environment/tide.js';

const MAX = 160, LIFE = 3.2; // bubbles alive at once; seconds each lasts

export class Bubbles {
  constructor(scene) {
    this.scene = scene;
    this.mesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 6, 4),
      new THREE.MeshBasicMaterial({ color: 0xdff4f2, transparent: true, opacity: 0.4, depthWrite: false }),
      MAX,
    );
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.b = [];
    this.acc = 0;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
  }

  /** let go `rate` bubbles a second at (x, y, z), each of about `size` m, then move them all on */
  update(dt, x, y, z, rate, size) {
    this.acc += rate * dt;
    while (this.acc >= 1 && this.b.length < MAX) {
      this.acc -= 1;
      const j = () => (Math.random() - 0.5) * size * 12; // (spread over the propeller's disc)
      this.b.push({ x: x + j(), y: y + j(), z: z + j(), t: 0, r: size * (0.5 + Math.random()), ph: Math.random() * 6.28 });
    }
    if (this.acc >= 1) this.acc = 0;
    const m = this._m, p = this._p, s = this._s;
    let n = 0;
    for (let i = this.b.length - 1; i >= 0; i--) {
      const o = this.b[i];
      o.t += dt;
      o.y += (0.7 + o.t * 0.25) * dt;
      if (o.t > LIFE || o.y > TIDE.h - 0.1) { this.b.splice(i, 1); continue; }
      const r = o.r * (1 + o.t * 0.2);
      p.set(o.x + Math.sin(o.ph + o.t * 5) * 0.08, o.y, o.z + Math.cos(o.ph + o.t * 4) * 0.08);
      m.compose(p, this._q, s.set(r, r, r));
      this.mesh.setMatrixAt(n++, m);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
