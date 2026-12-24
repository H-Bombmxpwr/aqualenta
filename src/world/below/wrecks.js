// What lies at the bottom of a deep trench (regions/deepTrench.js), drawn by the underwater view while the
// camera is below the surface near one: old wooden wrecks on the floor (a long galley with its stern
// broken open to the ribs, a tubby cog with its castle and mast still up, a cargo barge spilling amphorae),
// furred with algae that glows blue-green in the dark, cannons and ballast stones about them, the dive
// station's anchor at the foot of its chain, sea pens glowing on the mud, and jellyfish drifting through.
// The wreck sites come from the region (r.wrecks), so a seed always sinks the same ships in the same places.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBuilder, col, shade } from '../meshbuilder.js';
import { rngFrom } from '../../core/rng.js';
import { toGrid, toWorld } from '../layout.js';
import { regionsNear } from '../regions/index.js';
import { floorAt } from '../../environment/underwater.js';
import { glowTexture } from '../../environment/nightLights.js';

const WOOD = col('#6b5c48'), WOOD2 = col('#574a3a'), RIB = col('#7a6a52'), IRON = col('#26292a'), RUST = col('#5a3a28');
const CLAY = col('#7e5640'), STONE = col('#5a5d5c');
const ALGAE = [col('#2fe0c0'), col('#48f08a'), col('#3aa8ff'), col('#7cf5d8')];
const JELLY = [new THREE.Color('#7fd8ff'), new THREE.Color('#ff8fd8'), new THREE.Color('#a8ffcf')];
const KEEP = 3; // trenches kept built at once
const JELLIES = 26;

// the three hulls: length, half beam, depth of hold, how much of the stern has broken away to its ribs
const HULLS = {
  galley: { L: 26, B: 3.0, H: 2.4, broken: 0.42, mast: 5.5 },
  cog: { L: 15, B: 3.6, H: 3.4, broken: 0.18, mast: 11 },
  barge: { L: 12, B: 2.6, H: 1.5, broken: 0.25, mast: 0, flat: true },
};

/** a wreck in its own frame (bow at +z, keel at y = 0): its timbers, the glowing algae on them, and the
 *  spots where the algae grows thickest (for the glow's points of light) */
function hullModel(kind, seed) {
  const c = HULLS[kind], rng = rngFrom(seed, 71);
  const b = new MeshBuilder(false), g = new MeshBuilder(false), spots = [];
  const N = Math.round(c.L / 1.1), M = 6;
  // the hull's section: t along it (0 stern .. 1 bow), a from the keel (0) round to the gunwale (1)
  const half = (t) => c.B * (c.flat ? Math.min(1, Math.sin(Math.PI * t) * 2.4) : Math.pow(Math.sin(Math.PI * t), 0.55));
  const P = (t, a, s) => {
    const ph = (a * Math.PI) / 2, sheer = 0.35 * c.H * (2 * t - 1) ** 2;
    return [s * half(t) * Math.sin(ph), c.H * (1 - Math.cos(ph)) + sheer * a, (t - 0.5) * c.L];
  };
  const nrm = (a, s) => { const ph = (a * Math.PI) / 2; return [s * Math.sin(ph), -Math.cos(ph), 0]; };
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N, broken = t1 < c.broken;
    for (let k = 0; k < M; k++)
      for (const s of [-1, 1]) {
        // (the broken stern keeps only a few strakes; elsewhere a plank's missing here and there)
        if (broken ? rng() < 0.72 : rng() < 0.08) continue;
        const a0 = k / M, a1 = (k + 1) / M;
        const q = [P(t0, a0, s), P(t1, a0, s), P(t1, a1, s), P(t0, a1, s)], n = nrm((a0 + a1) / 2, s);
        b.quad(q[0], q[1], q[2], q[3], shade(rng() < 0.5 ? WOOD : WOOD2, 0.8 + rng() * 0.35), n);
        if (rng() < 0.2) {
          // a fur of algae on this plank, a hair proud of it, and a point of light in the middle
          const o = (p) => [p[0] + n[0] * 0.04, p[1] + n[1] * 0.04, p[2] + n[2] * 0.04];
          const glow = ALGAE[Math.floor(rng() * ALGAE.length)];
          g.quad(o(q[0]), o(q[1]), o(q[2]), o(q[3]), shade(glow, 0.35 + rng() * 0.25), n);
          const m = P((t0 + t1) / 2, (a0 + a1) / 2, s);
          spots.push([m[0] + n[0] * 0.15, m[1] + n[1] * 0.15, m[2], glow]);
        }
      }
    // the ribs, bare where the planking's gone
    if (broken || i % 3 === 0) for (const s of [-1, 1]) for (let k = 0; k < M; k++) b.rod(P(t0, k / M, s), P(t0, (k + 1) / M, s), 0.09, RIB);
    // deck beams across the unbroken part
    if (!broken && i % 2 === 0 && t0 > 0.1 && t0 < 0.9) b.rod(P(t0, 1, -1), P(t0, 1, 1), 0.1, RIB);
  }
  b.rod([0, 0, -c.L / 2], [0, 0, c.L / 2], 0.16, WOOD2); // the keel
  b.rod([0, 0, c.L / 2], [0, c.H + 1.3, c.L / 2 + 1.1], 0.14, WOOD2); // the stem, raking forward
  if (c.mast) {
    const h = kind === 'galley' ? c.mast * (0.6 + rng() * 0.3) : c.mast; // (the galley's mast snapped off)
    b.rod([0, 0.3, c.L * 0.08], [0, c.H + h, c.L * 0.08 + 0.3], 0.18, WOOD);
    if (kind === 'cog') b.rod([-3.4, c.H + h * 0.85, c.L * 0.08 + 0.25], [3.6, c.H + h * 0.8, c.L * 0.08 + 0.25], 0.1, WOOD); // its yard
    if (kind === 'galley') b.rod([c.B + 1.2, 0.2, -c.L * 0.25], [c.B + 2.6, 0.4, c.L * 0.3], 0.16, WOOD); // the rest of it, fallen alongside
  }
  if (kind === 'cog') {
    // the stern castle: a box of planks standing on the after deck
    const z0 = -c.L / 2 + 0.6, z1 = z0 + 3.6, y0 = c.H, y1 = y0 + 2.2, w = c.B * 0.7;
    b.box(-w, y0, z0, w, y1, z1, WOOD, { top: WOOD2 });
    spots.push([w + 0.1, y0 + 1.1, z0 + 1.8, ALGAE[0]], [-w - 0.1, y0 + 1.4, z0 + 2.4, ALGAE[2]]);
  }
  if (kind === 'galley') for (let k = 0; k < 4; k++) for (const s of [-1, 1]) { // guns run out of their ports
    const z = c.L * (0.55 + k * 0.1) - c.L / 2, p = P(z / c.L + 0.5, 0.82, s);
    b.rod([p[0] - s * 0.4, p[1], p[2]], [p[0] + s * 1.1, p[1] + 0.05, p[2]], 0.13, IRON);
  }
  if (kind === 'barge') for (let k = 0; k < 14; k++) { // its cargo, still stowed in rows
    const x = (rng() - 0.5) * c.B * 1.1, z = (rng() - 0.5) * c.L * 0.7;
    b.cyl(x, z, 0.3, 1.0, 0.22, 0.3, 6, CLAY); b.cyl(x, z, 1.0, 1.25, 0.3, 0.09, 6, CLAY);
  }
  return { geo: b.build(), glow: g.empty ? null : g.build(), spots };
}

/** everything at the bottom of one trench, as a group in world space */
function buildTrench(r, mats) {
  const group = new THREE.Group();
  const floor = new MeshBuilder(false), glowFloor = new MeshBuilder(false);
  const lights = []; // [x, y, z, colour] points of glow
  const rng = rngFrom(r.I, r.J, 9990);
  const m4 = new THREE.Matrix4(), v = new THREE.Vector3();
  for (const w of r.wrecks) {
    const [x, z] = toWorld(w.g[0], w.g[1]);
    const model = hullModel(w.kind, w.seed);
    const sink = w.kind === 'cog' ? 0.6 : 0.9; // (settled into the mud)
    const mesh = new THREE.Mesh(model.geo, mats.wood);
    mesh.position.set(x, floorAt(x, z) - sink, z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.set(0.04 * Math.sign(w.tilt), w.yaw, w.tilt);
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    if (model.glow) {
      const gm = new THREE.Mesh(model.glow, mats.algae);
      gm.matrix.copy(mesh.matrix); gm.matrixAutoUpdate = false;
      group.add(gm);
    }
    m4.copy(mesh.matrix);
    for (const s of model.spots) { v.set(s[0], s[1], s[2]).applyMatrix4(m4); lights.push([v.x, v.y, v.z, s[3]]); }
    // about the wreck: ballast stones, a cannon or two, amphorae spilled from its hold, a fallen chest
    const L = HULLS[w.kind].L;
    for (let k = 0; k < 18; k++) {
      const a = rng() * 6.28, d = 3 + rng() * L * 0.7, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, py = floorAt(px, pz);
      const pick = rng();
      if (pick < 0.4) floor.box(px - 0.4, py - 0.2, pz - 0.35, px + 0.4, py + 0.35, pz + 0.35, shade(STONE, 0.8 + rng() * 0.3));
      else if (pick < 0.75) { floor.cyl(px, pz, py - 0.1, py + 0.75, 0.2, 0.28, 6, shade(CLAY, 0.85 + rng() * 0.25)); floor.cyl(px, pz, py + 0.75, py + 0.95, 0.28, 0.08, 6, CLAY); }
      else if (pick < 0.9 && w.kind !== 'barge') { const yaw = rng() * 6.28; floor.rod([px, py + 0.25, pz], [px + Math.cos(yaw) * 2.2, py + 0.3, pz + Math.sin(yaw) * 2.2], 0.17, rng() < 0.5 ? IRON : RUST); }
      else {
        // sea pens: stalks glowing on the mud
        for (let n = 0; n < 5; n++) {
          const qx = px + (rng() - 0.5) * 3, qz = pz + (rng() - 0.5) * 3, qy = floorAt(qx, qz), h = 0.6 + rng() * 0.9, glow = ALGAE[Math.floor(rng() * 4)];
          glowFloor.cyl(qx, qz, qy - 0.1, qy + h, 0.05, 0.12, 4, shade(glow, 0.6));
          lights.push([qx, qy + h, qz, glow]);
        }
      }
    }
    if (w.kind === 'cog' || w.kind === 'galley') {
      // the captain's chest, burst open, a glint of gold inside
      const a = rng() * 6.28, px = x + Math.cos(a) * (HULLS[w.kind].B + 2.5), pz = z + Math.sin(a) * (HULLS[w.kind].B + 2.5), py = floorAt(px, pz);
      floor.box(px - 0.55, py - 0.1, pz - 0.35, px + 0.55, py + 0.55, pz + 0.35, RIB, { top: WOOD2 });
      glowFloor.box(px - 0.45, py + 0.5, pz - 0.27, px + 0.45, py + 0.6, pz + 0.27, col('#ffc94a'));
      lights.push([px, py + 0.8, pz, col('#ffd36a')]);
    }
  }
  // the dive station's anchor, flat on the floor at the foot of its chain, the last links trailing
  {
    const [x, z] = toWorld(r.chain[0], r.chain[1]), y = floorAt(x, z), a = rng() * 6.28, ca = Math.cos(a), sa = Math.sin(a);
    floor.rod([x, y + 0.2, z], [x + ca * 3.2, y + 0.25, z + sa * 3.2], 0.14, RUST); // the shank
    for (const s of [-1, 1]) floor.rod([x + ca * 3.2, y + 0.25, z + sa * 3.2], [x + ca * 2.3 - sa * s * 1.4, y + 0.3, z + sa * 2.3 + ca * s * 1.4], 0.13, RUST); // the arms
    floor.rod([x + sa * 1.4, y + 0.3, z - ca * 1.4], [x - sa * 1.4, y + 0.3, z + ca * 1.4], 0.1, WOOD2); // the stock
    for (let k = 0; k < 6; k++) floor.rod([x - ca * k * 0.4, y + 0.08, z - sa * k * 0.4], [x - ca * (k + 1) * 0.4, y + 0.08, z - sa * (k + 1) * 0.4], 0.05, IRON);
  }
  // a scatter of glowing algae tufts across the whole floor, thicker toward the middle
  for (let k = 0; k < 90; k++) {
    const a = rng() * 6.28, d = Math.sqrt(rng()) * (r.R - 70), [gx, gz] = [r.cx + Math.cos(a) * d, r.cz + Math.sin(a) * d];
    const [px, pz] = toWorld(gx, gz), py = floorAt(px, pz), glow = ALGAE[Math.floor(rng() * 4)], s = 0.25 + rng() * 0.5;
    // (a tuft: a few short glowing fronds from one root)
    for (let n = 0; n < 4; n++) {
      const a2 = n * 1.57 + rng(), qx = px + Math.cos(a2) * s * 0.5, qz = pz + Math.sin(a2) * s * 0.5;
      glowFloor.rod([px, py - 0.05, pz], [qx + Math.cos(a2) * s * 0.4, py + s * (0.8 + rng()), qz + Math.sin(a2) * s * 0.4], 0.035, shade(glow, 0.5));
    }
    if (k % 3 === 0) lights.push([px, py + 0.3, pz, glow]);
  }
  if (!floor.empty) { const m = new THREE.Mesh(floor.build(), mats.wood); m.matrixAutoUpdate = false; group.add(m); }
  if (!glowFloor.empty) { const m = new THREE.Mesh(glowFloor.build(), mats.algae); m.matrixAutoUpdate = false; group.add(m); }
  // the points of glow: soft halos that carry through the murk, so the wrecks show from the dark far off
  const pos = new Float32Array(lights.length * 3), cl = new Float32Array(lights.length * 3);
  lights.forEach(([x, y, z, c], i) => { pos.set([x, y, z], i * 3); cl.set(c, i * 3); });
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pg.setAttribute('color', new THREE.BufferAttribute(cl, 3));
  const pts = new THREE.Points(pg, mats.halo);
  pts.frustumCulled = false;
  group.add(pts);
  return group;
}

export class TrenchDepths {
  constructor(root) {
    this.root = root;
    this.built = new Map(); // region id -> { r, group }
    this.mats = {
      wood: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
      // (glowing: its own light, a little dimmed by the murk but brighter than anything lit by the sun up there)
      algae: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.2, 2.2, 2.2), side: THREE.DoubleSide }),
      halo: new THREE.PointsMaterial({ size: 2.6, map: glowTexture(), vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
    };
    // jellyfish: a bell and a skirt of tentacles, glowing faintly, drifting in the trench
    const bell = new THREE.SphereGeometry(0.45, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1);
    const tent = [0, 1, 2, 3, 4, 5].map((k) => new THREE.ConeGeometry(0.03, 1.4, 3).translate(Math.cos(k) * 0.28, -0.7, Math.sin(k) * 0.28));
    const geo = mergeGeometries([bell, ...tent]);
    this.jelly = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), JELLIES);
    this.jelly.frustumCulled = false;
    this.jelly.count = 0;
    for (let i = 0; i < JELLIES; i++) this.jelly.setColorAt(i, JELLY[i % JELLY.length]);
    root.add(this.jelly);
    this.jellies = [];
    this.scan = 0;
    this.here = null; // the trench the camera's in, if any
    this.t = 0;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3();
  }

  /** how far into the abyss the camera is: 0 (not in a trench, or near the top) .. 1 (well down in one) */
  get abyss() { return this._abyss || 0; }

  update(dt, camera) {
    this.t += dt;
    const cx = camera.position.x, cz = camera.position.z;
    if ((this.scan -= dt) <= 0) {
      this.scan = 0.5;
      const [gx, gz] = toGrid(cx, cz);
      this.here = null;
      for (const r of regionsNear(gx, gz, 200)) {
        if (!r.wrecks) continue;
        const d = Math.hypot(gx - r.cx, gz - r.cz);
        if (d > r.R + 150) continue;
        if (d < r.R) this.here = r;
        if (!this.built.has(r.id)) {
          const group = buildTrench(r, this.mats);
          this.root.add(group);
          this.built.set(r.id, { r, group, used: this.t });
        }
        this.built.get(r.id).used = this.t;
      }
      // (forget the ones long behind)
      while (this.built.size > KEEP) {
        let old = null;
        for (const [k, b] of this.built) if (!old || b.used < old[1].used) old = [k, b];
        this.root.remove(old[1].group);
        old[1].group.traverse((o) => o.geometry && o.geometry.dispose());
        this.built.delete(old[0]);
      }
    }
    const depth = -camera.position.y;
    this._abyss = this.here ? Math.min(1, Math.max(0, (depth - 35) / 20)) : 0;
    this._jellies(dt, camera);
  }

  /** jellyfish: in the trench, below the light, pulsing slowly along and drifting up and down */
  _jellies(dt, camera) {
    if (!this.here || -camera.position.y < 25) { this.jelly.count = 0; this.jellies.length = 0; return; }
    const m = this._m, q = this._q, v = this._v, s = this._s;
    const cx = camera.position.x, cz = camera.position.z;
    for (let i = 0; i < JELLIES; i++) {
      let j = this.jellies[i];
      if (!j || Math.hypot(j.x - cx, j.z - cz) > 70) {
        const a = Math.random() * 6.28, d = 12 + Math.random() * 45, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        const fl = floorAt(x, z);
        j = this.jellies[i] = { x, z, y: fl + 4 + Math.random() * Math.max(2, -fl - 30), ph: Math.random() * 6.28, sz: 0.6 + Math.random() * 1.1, head: Math.random() * 6.28 };
      }
      j.ph += dt * 1.3;
      const pulse = Math.max(0, Math.sin(j.ph));
      j.y += (0.08 + pulse * 0.25) * dt;
      j.x += Math.sin(j.head) * 0.15 * dt;
      j.z += Math.cos(j.head) * 0.15 * dt;
      q.identity();
      s.set(j.sz * (1 + 0.15 * pulse), j.sz * (1 - 0.12 * pulse), j.sz * (1 + 0.15 * pulse));
      m.compose(v.set(j.x, j.y, j.z), q, s);
      this.jelly.setMatrixAt(i, m);
    }
    this.jelly.count = JELLIES;
    this.jelly.instanceMatrix.needsUpdate = true;
  }
}
