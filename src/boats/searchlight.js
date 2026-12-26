// A searchlight on the bow for finding your way after dark (Q, LB, or the lamp
// button on touch screens): a spot that lights the water and the walls ahead,
// swinging a little with the helm, with a pale beam you can see in the haze,
// thicker in fog and rain. The light is always in the scene (dark when off) so
// switching it never makes the materials recompile.
import * as THREE from 'three';

const LEN = 34;

/** the pale beam's fade, wide end to lamp (the sea fortresses' searchlights too: life/fortressLife.js) */
export function beamTexture() {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 128;
  const g = c.getContext('2d');
  // the cone's v runs from its wide end (0) to its tip at the lamp (1), and v = 0 is the canvas's bottom row
  const gr = g.createLinearGradient(0, 128, 0, 0);
  gr.addColorStop(0, 'rgba(255,255,255,0)');
  gr.addColorStop(0.55, 'rgba(255,255,255,0.35)');
  gr.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 4, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// where the lamp goes: found by casting rays at the boat itself (its hull, decks, cabins, awnings, the
// figurehead, everything but the lamp), in the boat's own (model) space. A spot must have something solid under
// the lamp's base and its feet, nothing over it, and a clear throw for the beam (as it swings with the helm too).
// 'bow' boats take the spot furthest forward; 'roof' boats (a wheelhouse or a bridge) the highest. When the beam
// would clip the boat, a taller post lifts the lamp clear; any gap under its feet is filled by the post as well
const _rc = new THREE.Raycaster();
const _m = new THREE.Matrix4(), _mi = new THREE.Matrix4();
const _o = new THREE.Vector3(), _dv = new THREE.Vector3();

function placeLamp(tilt, fixture, size, mode, helmZ = null, strict = true, eyeY = null) {
  tilt.updateMatrixWorld(true);
  const own = [];
  tilt.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry) return;
    for (let a = o; a; a = a.parent) if (a === fixture) return;
    if (o.material && o.material.transparent && o.material.opacity < 0.5) return; // (glass, glows)
    own.push(o);
  });
  if (!own.length) return null;
  _m.copy(tilt.matrixWorld); _mi.copy(_m).invert();
  const sc = new THREE.Vector3().setFromMatrixScale(_m).x || 1;
  // a ray in model space; returns the hit's distance and point (model space), or null
  const cast = (o, d, far) => {
    _o.copy(o).applyMatrix4(_m);
    _dv.copy(d).transformDirection(_m);
    _rc.set(_o, _dv); _rc.far = far * sc; _rc.near = 0;
    const h = _rc.intersectObjects(own, false)[0];
    return h ? { dist: h.distance / sc, y: h.point.clone().applyMatrix4(_mi).y } : null;
  };
  // the boat's extent, model space
  const box = new THREE.Box3();
  for (const o of own) { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld).applyMatrix4(_mi); box.union(b); }
  const top = box.max.y + 1, L = box.max.z - box.min.z;
  const V = (x, y, z) => new THREE.Vector3(x, y, z), DOWN = V(0, -1, 0), UP = V(0, 1, 0);
  const foot = 0.11 * size, lensY = 0.54 * size, lensZ = 0.17 * size;
  // the beam's middle and its swing with the helm; a bow lamp checks the cone's lower edge too (a roof lamp
  // lighting its own foredeck below is fine: that's what it's for)
  const beams = mode === 'roof' ? [[0, -0.12], [0.3, -0.12], [-0.3, -0.12]] : [[0, -0.12], [0.3, -0.12], [-0.3, -0.12], [0, -0.22], [0.3, -0.22], [-0.3, -0.22]];
  const step = Math.max(0.08, L / 90);
  const found = [];
  // (a roof lamp stays over the wheelhouse, from the helm forward: not up on a funnel or a mast aft)
  const roof = mode === 'roof' && helmZ != null;
  const zEnd = roof ? helmZ - Math.max(0.6, L * 0.06) : box.max.z - L * 0.7; // (a bridge can be right aft)
  // a bow lamp with a figurehead on: just behind the lion (not sharing its spot), the lamp's front clear of its tail
  const fig = tilt.children.find((c) => c.userData.figurehead && c.visible);
  const bowFrom = fig ? Math.min(box.max.z - 0.25 * size, fig.userData.zBack - 0.3 * size) : box.max.z - 0.25 * size;
  const zStart = roof ? Math.min(box.max.z - 0.25 * size, helmZ + Math.max(1.5, L * 0.12)) : bowFrom; // (the wheelhouse round the helm: not a crane forward)
  // (the centre line first; if that's taken all along (a gondola's iron prow), a little to one side)
  const half = Math.max(box.max.x, -box.min.x);
  for (const x of [0, half * 0.32, half * 0.5]) {
  if (found.length && !roof) break; // (a roof tries every line: something may sit on its middle)
  for (let z = zStart; z > zEnd; z -= step) {
    // the first surface down that the lamp can stand on: past a wire, a stay or a rail too thin to take it
    let y = 0, low = 0, ok = false;
    for (let from = top, tries = 0; tries < 5 && !ok; tries++) {
      const c = cast(V(x, from, z), DOWN, from - box.min.y + 1);
      if (!c || c.y < 0.05) break;
      y = c.y; low = 0; ok = true;
      // its feet: all on something, none far below (not hanging off a narrow stem)
      for (const [dx, dz] of [[foot, 0], [-foot, 0], [0, foot], [0, -foot]]) {
        const f = cast(V(x + dx, y + 0.02 * size, z + dz), DOWN, size);
        if (!f) { ok = false; break; }
        const g = f.dist - 0.02 * size;
        if (g > 0.45 * size) { ok = false; break; }
        if (g < -0.05 * size) { ok = false; break; } // (a step up beside it: it'd be half buried)
        low = Math.max(low, g);
      }
      from = y - 0.05 * size;
    }
    if (!ok) continue;
    // the lamp's own room, and the beam's throw: the shortest post that gives both
    for (const lift of [0, 0.2, 0.45, 0.8].map((k) => k * Math.max(size, 0.7))) {
      const base = y + lift;
      let clear = true;
      for (const [dx, dz] of [[0, 0], [0.16 * size, 0], [-0.16 * size, 0], [0, 0.18 * size], [0, -0.15 * size]]) {
        if (cast(V(x + dx, base + 0.01, z + dz), UP, strict ? 0.75 * size : 0.62 * size)) { clear = false; break; }
      }
      if (!clear) continue;
      const lens = V(x, base + lensY, z + lensZ);
      for (const [yaw, dip] of strict ? beams : []) {
        const d = V(Math.sin(yaw), dip, Math.cos(yaw)).normalize();
        if (cast(lens.clone().addScaledVector(d, 0.05 * size), d, 60)) { clear = false; break; }
      }
      if (!clear) continue;
      found.push({ x, z, y, lift, low, base });
      break;
    }
  }
  }
  if (!found.length) return null;
  // a roof lamp: the wheelhouse roof just over the helm, so the lowest surface above the helmsman's eye (not a
  // funnel or a mast top that happens to be near); failing that, the highest
  const over = eyeY != null ? found.filter((c) => c.base > eyeY) : [];
  const pick = mode === 'roof' && over.length
    ? over.reduce((a, b) => (b.base < a.base - 0.05 * size || (Math.abs(b.base - a.base) <= 0.05 * size && b.z > a.z) ? b : a))
    : mode === 'roof'
    ? found.reduce((a, b) => (b.base > a.base + 0.05 * size || (Math.abs(b.base - a.base) <= 0.05 * size && b.z > a.z) ? b : a))
    : found.reduce((a, b) => (b.z > a.z ? b : a));
  return { pos: [pick.x, pick.base, pick.z], post: pick.lift + pick.low };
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
    // a post under the pedestal, as long as it needs to be (see placeLamp)
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.1, 1, 10), this.bodyMat);
    post.visible = false;
    g.add(post);
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.03, 12), this.bodyMat);
    plate.visible = false;
    g.add(plate);
    g.userData = { head, lens, post, plate };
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
      f.userData.size = Math.max(0.45, Math.min(2.6, (p.spec.length || 6) / 9)) / sc; // (a ship's is a big lamp, not a lighthouse)
      const { post, plate } = f.userData;
      post.visible = plate.visible = false;
      f.visible = false; // (not in its own way while it looks)
      const mode = p.spec.lampMode || info.lampMode || 'bow', helm = info.eye ? info.eye[2] : info.driver ? info.driver[2] : null, eyeY = info.eye ? info.eye[1] : null;
      // (a working ship's wheelhouse rarely has a clear throw past its own cranes, wires and cargo: it goes
      // on the roof anyway; failing that, the bow)
      const at = info.searchlight ? null : placeLamp(p.tilt, f, f.userData.size, mode, helm, true, eyeY)
        || (mode === 'roof' ? placeLamp(p.tilt, f, f.userData.size, mode, helm, false, eyeY) || placeLamp(p.tilt, f, f.userData.size, 'bow', helm) : null);
      if (info.searchlight) f.position.set(...info.searchlight);
      else if (at) {
        f.position.set(...at.pos);
        const h = at.post / f.userData.size; // (fixture units)
        if (h > 0.02) {
          post.visible = plate.visible = true;
          post.scale.y = h; post.position.y = -h / 2;
          plate.position.y = -h + 0.015;
        }
      } else f.position.set(0, info.deckY ?? info.gunwale ?? 0.7, L * 0.36);
      f.userData.where = at ? 'placed' : info.searchlight ? 'fixed' : 'fallback';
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
    // in the air (the sea helicopter, the seaplane) it points down ahead onto the ground, and reaches that far
    const up = Math.max(0, (p.lift || 0) - 2);
    this.light.intensity = 320 * k * (1 + up / 25);
    this.light.distance = 120 + up * 2.2;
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
    const ax = Math.sin(h), az = Math.cos(h), dip = 0.12 - (p.pitch || 0) + Math.min(1.4, up / 45);
    this._d.set(ax, -dip, az).normalize();
    this.target.position.set(this._o.x + this._d.x * 30, this._o.y + this._d.y * 30, this._o.z + this._d.z * 30);
    // the beam cone: tip at the lamp, opening along the light
    this.beam.position.copy(this._o);
    this._q.setFromUnitVectors(this._up, this._d);
    this.beam.quaternion.copy(this._q);
    this.beam.scale.set(1, Math.max(1, (up * 1.35) / LEN), 1);
    this.beamMat.opacity = k * (0.05 + 0.22 * haze);
  }
}
