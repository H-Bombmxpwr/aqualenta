// Smooth, rounded, coloured shapes pressed together into one geometry, for what MeshBuilder's flat faces don't suit:
// the lifeboat's tiger and its man (easter/lifeboat.js), and the steamboat's cartoon captain and funnels
// (easter/steamboat.js). A colour is [r, g, b] (meshbuilder.js col), or a function of where on the shape: (x, y, z) in
// the finished frame, so stripes can run across a whole body.
// And the joints they move on: a Rig is a few named groups, eased towards a pose.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Clay {
  parts = [];

  /** any geometry, scaled, turned and put at a place (rot: radians, or a quaternion) */
  add(geo, color, at = [0, 0, 0], rot = null, scale = 1) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (rot?.isQuaternion) _q.copy(rot); else _q.setFromEuler(_e.set(...(rot || [0, 0, 0]), 'YXZ'));
    if (Array.isArray(scale)) _s.set(...scale); else _s.setScalar(scale);
    g.applyMatrix4(_m.compose(_a.set(...at), _q, _s));
    const P = g.attributes.position, c = new Float32Array(P.count * 3), f = typeof color === 'function';
    for (let i = 0; i < P.count; i++) c.set(f ? color(P.getX(i), P.getY(i), P.getZ(i)) : color, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    this.parts.push(g);
    return this;
  }

  /** a ball, or an egg: r one radius or three */
  ball(at, r, color, rot = null, seg = 16) { return this.add(new THREE.SphereGeometry(1, seg, Math.ceil(seg * 0.7)), color, at, rot, r); }

  /** a round limb from a to b, r0 thick at one end and r1 at the other, its ends rounded */
  limb(a, b, r0, r1, color, seg = 10) {
    _a.set(...a); _b.set(...b);
    const l = _a.distanceTo(_b), q = new THREE.Quaternion().setFromUnitVectors(UP, _b.clone().sub(_a).normalize());
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    this.add(new THREE.CylinderGeometry(r1, r0, l, seg, Math.max(1, Math.ceil(l / 0.05)), true), color, mid, q);
    return this.ball(a, r0, color, null, seg).ball(b, r1, color, null, seg);
  }

  /** a bendy tube through points */
  tube(pts, r, color, seg = 8) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), pts.length * 5, r, seg), color); }

  /** a cylinder standing at a place, r0 at its foot and r1 at its top */
  drum(at, r0, r1, h, color, seg = 24, rot = null) { return this.add(new THREE.CylinderGeometry(r1, r0, h, seg), color, at, rot); }

  cone(at, r, h, color, rot = null, seg = 10) { return this.add(new THREE.ConeGeometry(r, h, seg), color, at, rot); }

  ring(at, r, thick, color, rot = null, seg = 28) { return this.add(new THREE.TorusGeometry(r, thick, 8, seg), color, at, rot); }

  build() {
    const g = mergeGeometries(this.parts);
    for (const p of this.parts) p.dispose();
    g.computeBoundingSphere();
    return g;
  }
}

/** a mesh of shapes pressed by fn(clay) */
export function clay(mat, fn) {
  const c = new Clay();
  fn(c);
  const m = new THREE.Mesh(c.build(), mat);
  m.castShadow = true;
  return m;
}

/** named joints (groups), each turning about its own origin, eased toward poses: { joint: [x, y, z] radians, … , up: the
 *  root's height }. A joint a pose doesn't name goes back to rest */
export class Rig {
  constructor(root) { this.root = root; this.j = {}; this.up = 0; }

  /** a joint at a place on another (by name; none: the root), with a mesh on it */
  joint(name, on, at, mesh) {
    const g = new THREE.Group();
    g.position.set(...at);
    g.rotation.order = 'YXZ';
    if (mesh) g.add(mesh);
    (on ? this.j[on] : this.root).add(g);
    this.j[name] = g;
    return g;
  }

  /** k: how much of the way there this frame (1: at once) */
  pose(p, k = 1) {
    this.up += ((p.up || 0) - this.up) * k;
    for (const [n, g] of Object.entries(this.j)) {
      const [x, y, z] = p[n] || [0, 0, 0], r = g.rotation;
      r.set(r.x + (x - r.x) * k, r.y + (y - r.y) * k, r.z + (z - r.z) * k);
    }
  }
}
