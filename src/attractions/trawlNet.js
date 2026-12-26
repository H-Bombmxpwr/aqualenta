// The trawler's net as it's towed (trawler.js), yours and, in a shared world, the others'. Two warps run from the gallows
// over the stern to a pair of doors, which the water holds apart; from the doors, bridles to the wings of the net, a row
// of corks along its mouth, and the long bag of it tapering away to the cod end, swelling as it fills.
//
// Everything is in the net's own frame: its origin between the doors, on the water, +z toward the boat. The bag is bent
// afresh each frame, so it swings wide in a turn and straightens out behind.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { clamp } from './game.js';

export const TOW = 17; // m of warp, the net fully out
export const TAIL = 14; // m from the doors to the cod end
const DOOR = 3.1; // m: each door, out from the middle
const MOUTH = -2.4, WING = 2.8, BIGHT = 3.8; // the wings' tips, half their spread, how far back the mouth curves
// the bag, ring by ring: how far back, half its width, how much of the swelling it takes
const RINGS = [[-7.6, 1.9, 0.1], [-9.2, 1.45, 0.3], [-10.8, 1.1, 0.7], [-12.3, 0.85, 1], [-13.5, 0.6, 0.9], [-TAIL, 0.16, 0.2]];
const ACROSS = 12, CORKS = 17, WARP = 14, LINES = 5;
const UP = new THREE.Vector3(0, 1, 0), A = new THREE.Vector3(), B = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), M = new THREE.Matrix4();

let twine = null;
/** the netting: one diamond of it, over and over */
function mesh() {
  if (twine) return twine;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  x.strokeStyle = '#ffffff'; x.lineWidth = 9;
  for (const k of [-64, 0, 64]) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k + 64, 64); x.moveTo(k + 64, 0); x.lineTo(k, 64); x.stroke(); }
  twine = new THREE.CanvasTexture(c);
  twine.wrapS = twine.wrapT = THREE.RepeatWrapping;
  return twine;
}

function door(g, s) {
  const b = new MeshBuilder(false), T = col('#7a5636'), IR = col('#2f2e2c');
  for (let k = 0; k < 4; k++) b.box(-0.07, -0.45 + k * 0.27, -0.75, 0.07, -0.2 + k * 0.27, 0.75, k % 2 ? T : shade(T, 1.2), { bottom: true });
  for (const z of [-0.5, 0.45]) b.box(-0.1, -0.48, z - 0.05, 0.1, 0.66, z + 0.05, IR);
  b.rod([-s * 0.08, 0.1, 0.45], [-s * 0.4, 0.2, 0.2], 0.04, IR); b.rod([-s * 0.4, 0.2, 0.2], [-s * 0.08, 0.1, -0.5], 0.04, IR);
  const m = new THREE.Mesh(b.build(), g.boatMat);
  m.rotation.y = s * 0.42; // (set to sheer outward)
  return m;
}

export class TrawlNet {
  constructor(g) {
    this.root = new THREE.Group();
    this.root.userData.net = this;
    this.t = 0;
    this.doors = [-1, 1].map((s) => door(g, s));
    const geo = new THREE.BufferGeometry(), n = (RINGS.length + 1) * (ACROSS + 1), uv = new Float32Array(n * 2), idx = [];
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    for (let j = 0; j <= RINGS.length; j++) for (let i = 0; i <= ACROSS; i++) {
      uv.set([i * 0.9, j * 4], (j * (ACROSS + 1) + i) * 2);
      if (j < RINGS.length && i < ACROSS) { const a = j * (ACROSS + 1) + i, b = a + ACROSS + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    this.bag = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: mesh(), color: 0x4c6b4a, alphaTest: 0.45, side: THREE.DoubleSide }));
    this.ropes = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 5), new THREE.MeshLambertMaterial({ color: 0xb79a63 }), 2 * WARP + 4 * LINES);
    this.corks = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 9, 6), new THREE.MeshLambertMaterial(), CORKS + 1);
    const orange = new THREE.Color(0xf0602a), white = new THREE.Color(0xf4ecd8);
    for (let k = 0; k <= CORKS; k++) this.corks.setColorAt(k, k % 2 || k === CORKS ? orange : white);
    this.fish = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0xc3d0d6, flatShading: true }));
    this.root.add(...this.doors, this.bag, this.ropes, this.corks, this.fish);
    for (const m of this.root.children) m.frustumCulled = false;
  }

  /** where a point of the net lies: gathered in as it's paid out or hauled, swung to one side, lifted by the ripples */
  _at(x, y, z, V = A) {
    const { out, swing } = this, k = clamp(-z / TAIL, 0, 1);
    return V.set(x * (0.35 + 0.65 * out) + swing * k ** 1.5, y + 0.05 * Math.sin(this.t * 2.1 + z * 0.9 + x), z * out);
  }

  _rope(p, q, n, sag, r) {
    let ax = p[0], ay = p[1], az = p[2];
    for (let k = 1; k <= n; k++) {
      const u = k / n, x = p[0] + (q[0] - p[0]) * u, y = p[1] + (q[1] - p[1]) * u - sag * 4 * u * (1 - u), z = p[2] + (q[2] - p[2]) * u;
      A.set(ax, ay, az); B.set(x, y, z);
      const l = A.distanceTo(B) || 0.001;
      S.copy(B).sub(A).divideScalar(l);
      this.ropes.setMatrixAt(this.rope++, M.compose(A.add(B).multiplyScalar(0.5), Q.setFromUnitVectors(UP, S), S.set(r, l + r, r)));
      ax = x; ay = y; az = z;
    }
  }

  /** ends: the two blocks on the gallows, in the net's frame; out: how much of the net is in the water (0..1); swing: m the
   *  cod end lies to one side; full: 0..1 of what it bears */
  set(dt, ends, out, swing, full) {
    this.t += dt; this.out = Math.max(0.04, out); this.swing = swing;
    const spread = DOOR * (0.35 + 0.65 * this.out);
    this.doors.forEach((m, i) => m.position.set((i ? 1 : -1) * spread, 0.05 + 0.07 * Math.sin(this.t * 2.6 + i * 2), 0));
    this.rope = 0;
    for (const [i, s] of [-1, 1].entries()) {
      const E = ends[i], l = Math.hypot(E[0] - s * spread, E[2]);
      this._rope(E, [s * spread, 0.35, 0.3], WARP, (0.075 - 0.045 * Math.min(1, full)) * l, 0.045); // (tauter as the net gets heavier)
      for (const y of [0.18, -0.3]) this._rope([s * spread, y + 0.12, -0.6], this._at(s * WING, y, MOUTH, new THREE.Vector3()).toArray(), LINES, 0.05, 0.025);
    }
    this.ropes.instanceMatrix.needsUpdate = true;
    // the corks along the mouth, and one on the cod end's line
    for (let k = 0; k < CORKS; k++) { const q = (k / (CORKS - 1)) * 2 - 1; this.corks.setMatrixAt(k, M.makeTranslation(this._at(q * WING, 0.12, MOUTH - BIGHT * (1 - q * q)))); }
    this.corks.setMatrixAt(CORKS, M.makeScale(2, 2, 2).setPosition(this._at(0, 0.15, -TAIL - 0.9)));
    this.corks.instanceMatrix.needsUpdate = true;
    // the bag: an arch of netting at each ring, just breaking the surface along its back
    const P = this.bag.geometry.attributes.position, swell = Math.min(1.1, full);
    for (let j = 0; j <= RINGS.length; j++) for (let i = 0; i <= ACROSS; i++) {
      const q = (i / ACROSS) * 2 - 1;
      if (!j) this._at(q * WING, 0.1, MOUTH - BIGHT * (1 - q * q));
      else { const [z, w, k] = RINGS[j - 1], W = w * (1 + swell * k * 0.75); this._at(q * W, 0.12 + (0.14 + swell * k * 0.5) * Math.sqrt(1 - q * q) - 0.3 * q * q, z); }
      P.setXYZ(j * (ACROSS + 1) + i, A.x, A.y, A.z);
    }
    P.needsUpdate = true;
    // what's in it, silver through the mesh
    this.fish.visible = full > 0.03;
    const f = Math.cbrt(Math.max(0.001, swell));
    this.fish.position.copy(this._at(0, 0.02, -12.4)); this.fish.scale.set(1.15 * f, 0.42 * f, 1.9 * f); this.fish.rotation.y = -swing * 0.1;
  }
}
