// A searchlight on the bow for finding your way after dark (Q, LB, or the lamp
// button on touch screens): a spot that lights the water and the walls ahead,
// swinging a little with the helm, with a pale beam you can see in the haze,
// thicker in fog and rain. The light is always in the scene (dark when off) so
// switching it never makes the materials recompile.
import * as THREE from 'three';

const LEN = 34;

function beamTexture() {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 128);
  // the cone's v runs from its wide end (0) to its tip at the lamp (1)
  gr.addColorStop(0, 'rgba(255,255,255,0)');
  gr.addColorStop(0.55, 'rgba(255,255,255,0.35)');
  gr.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 4, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Searchlight {
  constructor(scene) {
    this.on = false;
    this.k = 0; // 0..1 fading on and off
    this.light = new THREE.SpotLight(0xfff1d6, 0, 120, 0.3, 0.55, 1.6);
    this.light.castShadow = false;
    this.target = new THREE.Object3D();
    this.light.target = this.target;
    scene.add(this.light);
    scene.add(this.target);
    const geo = new THREE.ConeGeometry(Math.tan(0.3) * LEN, LEN, 24, 1, true);
    geo.translate(0, -LEN / 2, 0); // tip at the origin, opening down -y
    this.beamMat = new THREE.MeshBasicMaterial({ map: beamTexture(), color: 0xfff0d0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    this.beam = new THREE.Mesh(geo, this.beamMat);
    this.beam.frustumCulled = false;
    this.beam.renderOrder = 3;
    scene.add(this.beam);
    // the lamp itself: a fixture bolted to the bow (see _fixture), sized to the boat
    this.fixture = null;
    this.lensMat = new THREE.MeshBasicMaterial({ color: 0xfff6e0 });
    this.bodyMat = new THREE.MeshLambertMaterial({ color: 0x2a2c2e });
    this.brassMat = new THREE.MeshLambertMaterial({ color: 0xb08a3a });
    this._lens = new THREE.Vector3();
    this._o = new THREE.Vector3();
    this._d = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._up = new THREE.Vector3(0, -1, 0);
  }

  /** a deck searchlight: a pedestal, a yoke, the drum with its lens facing +z (pivot at the yoke) */
  _build() {
    const g = new THREE.Group();
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.35, 10), this.bodyMat);
    ped.position.y = 0.175;
    g.add(ped);
    const head = new THREE.Group(); // swings with the helm
    head.position.y = 0.38;
    g.add(head);
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.08), this.bodyMat);
    head.add(yoke);
    for (const sg of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.24, 0.07), this.bodyMat);
      arm.position.set(sg * 0.155, 0.12, 0);
      head.add(arm);
    }
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.12, 0.3, 14), this.bodyMat);
    drum.rotation.x = Math.PI / 2;
    drum.position.set(0, 0.16, 0);
    head.add(drum);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.018, 6, 16), this.brassMat);
    rim.position.set(0, 0.16, 0.15);
    head.add(rim);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), this.lensMat);
    lens.position.set(0, 0.16, 0.152);
    head.add(lens);
    g.userData = { head, lens };
    return g;
  }

  /** bolt it to this boat's bow (again, after a change of boat) */
  _mount(p) {
    if (!this.fixture) this.fixture = this._build();
    const f = this.fixture;
    if (f.parent !== p.tilt) {
      if (f.parent) f.parent.remove(f);
      p.tilt.add(f);
      const sc = p.spec.scale || 1, L = (p.spec.length || 6) / sc, info = p.info || {};
      // a size for the boat: a little lamp on a dinghy, a big one on a ship (in the model's own units)
      f.userData.size = Math.max(0.8, Math.min(9, (p.spec.length || 6) / 7)) / sc;
      const bow = info.bowZ != null ? info.bowZ - 0.6 : L * 0.36;
      f.position.set(0, info.deckY ?? info.gunwale ?? 0.7, Math.min(bow, L * 0.42));
    }
    return f;
  }

  toggle() {
    this.on = !this.on;
    return this.on;
  }

  /** p: the player; haze 0..1 (fog, rain, night) for how visible the beam is */
  update(dt, p, haze, tideH) {
    this.k += ((this.on ? 1 : 0) - this.k) * Math.min(1, dt * 8);
    const k = this.k;
    this.light.intensity = 320 * k;
    this.beam.visible = k > 0.01;
    const f = p.tilt ? this._mount(p) : null;
    if (f) {
      // it pops up when switched on and folds away when off
      f.visible = k > 0.01;
      f.scale.setScalar(f.userData.size * Math.min(1, k * 1.4));
      f.userData.head.rotation.y = (p.steer || 0) * 0.32;
    }
    if (k <= 0.01) return;
    const h = p.heading + (p.steer || 0) * 0.32;
    if (f) {
      f.updateWorldMatrix(true, true);
      f.userData.lens.getWorldPosition(this._o);
    } else {
      const L = p.spec.length || 6, fx = Math.sin(p.heading), fz = Math.cos(p.heading);
      this._o.set(p.x + fx * L * 0.38, tideH + 1.6, p.z + fz * L * 0.38);
    }
    this.light.position.copy(this._o);
    // aim 30 m ahead, down onto the water, lifted with the bow
    const ax = Math.sin(h), az = Math.cos(h), dip = 0.12 - (p.pitch || 0);
    this._d.set(ax, -dip, az).normalize();
    this.target.position.set(this._o.x + this._d.x * 30, this._o.y + this._d.y * 30, this._o.z + this._d.z * 30);
    // the beam cone: tip at the lamp, opening along the light
    this.beam.position.copy(this._o);
    this._q.setFromUnitVectors(this._up, this._d);
    this.beam.quaternion.copy(this._q);
    this.beamMat.opacity = k * (0.05 + 0.22 * haze);
  }
}
