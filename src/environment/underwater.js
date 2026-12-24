// Under the water, for the submarines. While the camera is below the surface: blue-green murk instead of
// the sky (fog close in, darker the deeper and the later it gets), the surface seen from underneath as a
// bright rippling ceiling, a sandy seabed that follows the camera (world/below/seabed.js: down to the foot of
// the quay walls, up every beach and island's slope), weed and rocks on it, and shoals of fish; and down a deep
// trench, ink-blue water and what lies at its bottom (world/below/wrecks.js).
// Everything is hidden again, and the sky and fog given back, the moment the camera comes up.
import * as THREE from 'three';
import { TIDE } from './tide.js';
import { sdfWorld } from '../world/layout.js';
import { bedAt } from '../world/below/seabed.js';
import { hash } from '../core/rng.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TrenchDepths } from '../world/below/wrecks.js';

const SPAN = 320, SEG = 64; // the seabed patch round the camera: 320 m across, a vertex every 5 m
const RECENTER = 40; // m the camera moves before the patch is rebuilt round it
const SCATTER = 12, REACH = 132; // weed and rocks: one chance per 12 m square out to 132 m
const SHOALS = 3, FISH = 24;
const MURK = new THREE.Color('#2f7570'), MURK_DEEP = new THREE.Color('#0e3442'), MURK_NIGHT = new THREE.Color('#04121a');
const MURK_ABYSS = new THREE.Color('#03102e'); // a deep trench's bottom: clear, dark blue
const SAND = new THREE.Color('#c8b48a'), SILT = new THREE.Color('#6f7a5a'), MUD = new THREE.Color('#1b2632'); // (MUD: a trench's dark bottom)

/** the seabed's height (m, datum 0) under world point (x, z), with a gentle sandy ripple */
export function floorAt(x, z) {
  // (a hair under the bed itself: where a beach's own ground carries on under the water, that wins; and never
  // up out of the water, where the island itself is what you see)
  return Math.min(TIDE.h - 0.3, bedAt(x, z) - 0.15 + 0.12 * Math.sin(x * 0.21 + z * 0.07) * Math.sin(z * 0.17 - x * 0.05));
}

export class Underwater {
  /** hide: objects that draw no fog (the sky, the sun, the clouds) and must go while under water */
  constructor(scene, waterNormals, hide) {
    this.scene = scene;
    this.hide = hide.filter(Boolean);
    this.under = false;
    this.root = new THREE.Group();
    this.root.visible = false;
    scene.add(this.root);

    // the seabed
    const geo = new THREE.PlaneGeometry(SPAN, SPAN, SEG, SEG).rotateX(-Math.PI / 2);
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3));
    this.floor = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.floor.frustumCulled = false;
    this.root.add(this.floor);
    this.center = null;

    // the surface from below: bright where the sun comes through, rippling with the water's own normals
    const tex = waterNormals.clone();
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(70, 70);
    tex.needsUpdate = true;
    this.ceilTex = tex;
    this.ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x9fdcd6, map: tex, side: THREE.BackSide, transparent: true, opacity: 0.92, depthWrite: false }),
    );
    this.ceiling.frustumCulled = false;
    this.root.add(this.ceiling);

    // weed (tall green fronds) and rocks, scattered by a hash of the world so the same spot always has the same
    const n = Math.ceil((REACH * 2) / SCATTER) ** 2;
    // (a tuft: three fronds leaning out from one root)
    const weedGeo = mergeGeometries([0, 1, 2].map((k) => new THREE.ConeGeometry(0.14, 2.4 - k * 0.4, 4).translate(0, 1.2 - k * 0.2, 0).rotateZ(0.25 * (k - 1)).rotateY(k * 2.1)));
    this.weed = new THREE.InstancedMesh(weedGeo, new THREE.MeshLambertMaterial({ color: 0x3f6f3a }), n);
    this.rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.9, 0), new THREE.MeshLambertMaterial({ color: 0x77766c }), n);
    for (const m of [this.weed, this.rocks]) { m.frustumCulled = false; m.count = 0; this.root.add(m); }

    // the fish: a few shoals milling about near the camera
    const fishGeo = new THREE.ConeGeometry(0.12, 0.55, 4).rotateX(Math.PI / 2).scale(0.6, 1, 1);
    this.fish = new THREE.InstancedMesh(fishGeo, new THREE.MeshLambertMaterial({ color: 0xa9bcc4 }), SHOALS * FISH);
    this.fish.frustumCulled = false;
    this.root.add(this.fish);
    this.shoals = [];
    this.t = 0;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._v = new THREE.Vector3();
    this._s = new THREE.Vector3(1, 1, 1);
    this._y = new THREE.Vector3(0, 1, 0);
    this._col = new THREE.Color();
    this.saved = null;
    this.depths = new TrenchDepths(this.root);
  }

  /** rebuild the seabed patch, the weed and the rocks round (cx, cz) */
  _build(cx, cz) {
    this.center = [cx, cz];
    const pos = this.floor.geometry.attributes.position, colr = this.floor.geometry.attributes.color;
    const c = this._col;
    for (let i = 0; i < pos.count; i++) {
      const x = cx + pos.getX(i), z = cz + pos.getZ(i);
      const y = floorAt(x, z);
      pos.setY(i, y);
      // pale sand in the shallows, greener silt down deep, speckled
      c.copy(SAND).lerp(SILT, Math.min(1, -y / 25) * 0.8 + hash(Math.round(x / 5), Math.round(z / 5), 91) * 0.15);
      if (y < -48) c.lerp(MUD, Math.min(1, (-y - 48) / 14) * 0.9); // (past any lake's floor: a trench, where no light reaches)
      colr.setXYZ(i, c.r, c.g, c.b);
    }
    this.floor.position.set(cx, 0, cz);
    pos.needsUpdate = true;
    colr.needsUpdate = true;
    this.floor.geometry.computeVertexNormals();
    let w = 0, r = 0;
    const m = this._m, q = this._q, v = this._v, s = this._s;
    const gi0 = Math.floor((cx - REACH) / SCATTER), gj0 = Math.floor((cz - REACH) / SCATTER), k = Math.ceil((REACH * 2) / SCATTER);
    for (let a = 0; a < k; a++)
      for (let b = 0; b < k; b++) {
        const gi = gi0 + a, gj = gj0 + b, h = hash(gi, gj, 401);
        if (h > 0.62) continue;
        const x = (gi + hash(gi, gj, 402)) * SCATTER, z = (gj + hash(gi, gj, 403)) * SCATTER;
        if (sdfWorld(x, z) < 1.5) continue;
        const y = floorAt(x, z);
        if (y < -50 && h < 0.45) continue; // (no weed down where the light never reaches)
        const sz = 0.6 + hash(gi, gj, 404) * 1.1;
        q.setFromAxisAngle(this._y, hash(gi, gj, 405) * 6.28);
        if (h < 0.45) { s.set(sz, sz * (0.7 + hash(gi, gj, 406)), sz); m.compose(v.set(x, y, z), q, s); this.weed.setMatrixAt(w++, m); }
        else { s.set(sz, sz * 0.6, sz * 0.9); m.compose(v.set(x, y + 0.2, z), q, s); this.rocks.setMatrixAt(r++, m); }
      }
    this.weed.count = w;
    this.rocks.count = r;
    this.weed.instanceMatrix.needsUpdate = this.rocks.instanceMatrix.needsUpdate = true;
  }

  _enter(atm, water) {
    this.under = true;
    this.root.visible = true;
    this.saved = {
      fog: this.scene.fog.color.clone(), near: this.scene.fog.near, far: this.scene.fog.far,
      bg: this.scene.background.clone(), vis: this.hide.map((o) => o.visible), water: water.mesh.visible,
    };
    this.center = null;
    this.shoals.length = 0;
    this._lastFog = null;
    this._lastFar = this.scene.fog.far;
  }

  _leave(water) {
    this.under = false;
    this.root.visible = false;
    const s = this.saved;
    if (!s) return;
    this.scene.fog.color.copy(s.fog);
    this.scene.fog.near = s.near;
    this.scene.fog.far = s.far;
    this.scene.background.copy(s.bg);
    this.hide.forEach((o, i) => { o.visible = s.vis[i]; });
    water.mesh.visible = s.water;
    this.saved = null;
  }

  update(dt, camera, focus, atm, water, night = 0) {
    const under = camera.position.y < TIDE.h - 0.05;
    if (under !== this.under) under ? this._enter(atm, water) : this._leave(water);
    if (!under) return;
    const s = this.saved;
    // (whatever the atmosphere sets while we're down here is what it gets back when we come up)
    if (!this.scene.fog.color.equals(this._lastFog || this.scene.fog.color)) s.fog.copy(this.scene.fog.color);
    this.hide.forEach((o, i) => { if (o.visible) { s.vis[i] = true; o.visible = false; } });
    if (this.scene.fog.far !== this._lastFar) { s.far = this.scene.fog.far; s.near = this.scene.fog.near; }
    water.mesh.visible = false;
    // the murk: greener near the top, darker and closer the deeper the camera, black-blue at night
    const deep = Math.min(1, (TIDE.h - camera.position.y) / 30);
    this.depths.update(dt, camera);
    const abyss = this.depths.abyss;
    const c = this._col.copy(MURK).lerp(MURK_DEEP, deep).lerp(MURK_ABYSS, abyss).lerp(MURK_NIGHT, night * 0.85 * (1 - abyss * 0.6));
    this.scene.fog.color.copy(c);
    this.scene.background.copy(c);
    this.scene.fog.near = 1;
    // (and always far enough to see the sub you're chasing: the big one is followed from 50 m back)
    const toSub = Math.hypot(camera.position.x - focus.x, camera.position.z - focus.z, camera.position.y - (focus.lift || 0));
    // (a trench's still bottom water is clearer than the lakes': you see the wrecks from a little further off)
    this.scene.fog.far = Math.max(70 - 35 * deep - 20 * night + 20 * abyss, toSub + 30);
    this._lastFog = this.scene.fog.color.clone();
    this._lastFar = this.scene.fog.far;
    // the seabed and the surface follow the camera
    const cx = camera.position.x, cz = camera.position.z;
    if (!this.center || Math.hypot(cx - this.center[0], cz - this.center[1]) > RECENTER)
      this._build(Math.round(cx / 5) * 5, Math.round(cz / 5) * 5);
    this.ceiling.position.set(cx, TIDE.h - 0.02, cz);
    this.ceiling.material.color.setHex(0x9fdcd6).lerp(c, 0.3 + night * 0.6);
    this.t += dt;
    this.ceilTex.offset.set(this.t * 0.01, this.t * 0.006);
    this._fish(dt, focus);
  }

  /** shoals wander round the sub, each fish circling its shoal's middle */
  _fish(dt, focus) {
    const m = this._m, q = this._q, v = this._v, s = this._s.set(1, 1, 1);
    let n = 0;
    for (let k = 0; k < SHOALS; k++) {
      let sh = this.shoals[k];
      const far = sh && Math.hypot(sh.x - focus.x, sh.z - focus.z) > 90;
      if (!sh || far) {
        // a new shoal somewhere round the sub, in water deep enough to swim in
        const a = Math.random() * 6.28, d = 20 + Math.random() * 30;
        const x = focus.x + Math.cos(a) * d, z = focus.z + Math.sin(a) * d, fl = floorAt(x, z);
        if (fl > -4) { this.shoals[k] = null; continue; }
        sh = this.shoals[k] = { x, z, y: fl * (0.3 + Math.random() * 0.4), head: Math.random() * 6.28, turn: (Math.random() - 0.5) * 0.3, r: 1.5 + Math.random() * 2 };
      }
      sh.head += sh.turn * dt;
      sh.x += Math.sin(sh.head) * 1.4 * dt;
      sh.z += Math.cos(sh.head) * 1.4 * dt;
      for (let i = 0; i < FISH; i++) {
        const ph = i * 2.39 + this.t * (0.6 + (i % 5) * 0.08), rr = sh.r * (0.4 + ((i * 7) % 10) / 12);
        const x = sh.x + Math.cos(ph) * rr, z = sh.z + Math.sin(ph) * rr, y = sh.y + Math.sin(ph * 1.7 + i) * 0.6;
        q.setFromAxisAngle(this._y, -ph + Math.PI); // (swimming round the circle)
        m.compose(v.set(x, y, z), q, s);
        this.fish.setMatrixAt(n++, m);
      }
    }
    this.fish.count = n;
    this.fish.instanceMatrix.needsUpdate = true;
  }
}
