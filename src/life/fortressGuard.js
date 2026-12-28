// The sea fortress's garrison on the move (fortressLife.js builds one with the fortress round you): a squad marching
// round the quay, sentries walking their beats, a patrol jeep, and the four corner watch towers' lights. Everyone's
// place comes from the wall clock, so in a shared world the squad is at the same spot for all.
//
// After dark the towers' lights wander over the inner harbour. Come in with a small boat and those that can see you
// (over the hangars and past the moored carrier) swing on to you and keep you lit, and the tower challenges you on the
// radio, once a visit. That's all it is: nobody comes after you. The big searchlights on the bastions' points,
// sweeping outside, are fortressLife.js's own.
import * as THREE from 'three';
import { MeshBuilder } from '../world/meshbuilder.js';
import { glowTexture } from '../environment/nightLights.js';
import { beamTexture } from '../boats/searchlight.js';
import { CARRIER, DECK_OUTLINE, inPoly } from '../boats/carrierModel.js';
import { modelMarcher, modelLeg, modelJeep } from '../world/regions/fortressYard.js';
import { TIDE } from '../environment/tide.js';

const SMALL = 26; // m: a boat up to this long is a small craft (the ships are left alone)
const WALK = 1.35, DRIVE = 7; // m/s: the squad and the sentries, and the jeep
const SWING = 60; // m/s: how fast a light's spot crosses the water after you
const LEFT = 45; // s outside before coming in again counts as a new visit
const BEAM_L = 100, BEAM_R = 5; // the beam's cone as built: its length and its radius at the far end

/** a closed walk through points [[u, v], ...]: at(s) is where someone s m along it is */
function loop(pts) {
  const L = [0];
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; L.push(L[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const T = L[pts.length];
  return (s) => {
    s = ((s % T) + T) % T;
    let i = 0;
    while (L[i + 1] < s) i++;
    const a = pts[i], b = pts[(i + 1) % pts.length], k = (s - L[i]) / Math.max(1e-6, L[i + 1] - L[i]);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  };
}

let GEO = null;
function geos() {
  if (GEO) return GEO;
  const part = (fn) => { const b = new MeshBuilder(false); fn(b); return b.build(); };
  return (GEO = {
    body: part(modelMarcher), leg: part(modelLeg), jeep: part((b) => modelJeep(b, 2)),
    beam: new THREE.ConeGeometry(BEAM_R, BEAM_L, 20, 1, true).rotateX(-Math.PI / 2).translate(0, 0, BEAM_L / 2),
    pool: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
  });
}
const _m = new THREE.Matrix4(), _o = new THREE.Object3D(), _to = new THREE.Vector3();

export class FortressGuard {
  /** P: fortressPlaces; carrier: the moored CarrierBase; root: the fortress's group */
  constructor(g, P, carrier, root) {
    this.g = g; this.P = P; this.carrier = carrier;
    const G = geos();
    // who walks where: the squad (three abreast) round the quay, and pairs of sentries on their beats
    const quay = loop([[-186, P.VQ + 10], [230, P.VQ + 10], [230, P.VQ + 22], [-186, P.VQ + 22]]); // (short of the helicopter's pad)
    const apron = loop([[-262, 71], [262, 71], [262, 74], [-262, 74]]), far = loop([[-265, 190], [265, 190], [265, 194], [-265, 194]]);
    this.men = [];
    for (let k = 0; k < 15; k++) this.men.push({ at: quay, s: -Math.floor(k / 3) * 1.7, side: ((k % 3) - 1) * 1.1, step: 0 });
    for (const [at, n] of [[apron, 4], [far, 4], [quay, 1]]) for (let k = 0; k < n; k++) for (const sg of [-1, 1]) this.men.push({ at, s: 260 + k * 263, side: sg * 0.5, step: k + sg });
    const inst = (geo) => { const m = new THREE.InstancedMesh(geo, g.boatMat, this.men.length); m.castShadow = true; m.frustumCulled = false; root.add(m); return m; };
    this.body = inst(G.body); this.legs = [inst(G.leg), inst(G.leg)];
    this.jeep = new THREE.Mesh(G.jeep, g.boatMat);
    this.jeep.castShadow = true;
    this.beat = loop([[-280, 180], [280, 180], [284, 186], [280, 198], [-280, 198], [-284, 186]]);
    root.add(this.jeep);
    // the towers' lights: a beam from the lamp, its pool on the water, and the lamp's own glare
    this.beamMat = new THREE.MeshBasicMaterial({ map: beamTexture(), color: 0xf4f6ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    this.lights = P.watch.map((L, k) => {
      const mat = (opacity) => ({ map: glowTexture(), color: 0xf4f6ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity });
      const beam = new THREE.Mesh(G.beam, this.beamMat), pool = new THREE.Mesh(G.pool, new THREE.MeshBasicMaterial(mat(0))), glare = new THREE.Sprite(new THREE.SpriteMaterial(mat(0)));
      beam.position.set(L.x, L.y, L.z); glare.position.set(L.x, L.y, L.z); glare.scale.setScalar(9);
      beam.frustumCulled = false;
      for (const m of [beam, pool, glare]) { m.renderOrder = 3; m.visible = false; root.add(m); }
      const [x, z] = P.local(-150 + k * 40, P.VQ - 130);
      return { L, k, beam, pool, glare, x, z, sees: false };
    });
    this.lookT = 0;
    this.away = Infinity; // s since you were last inside (one radio challenge a visit)
  }

  /** is p a small craft inside the walls, on the water? */
  _inside(p) {
    const P = this.P, [u, v] = P.uv(p.x, p.z);
    return Math.abs(u) < P.A && v > -P.B && v < P.VQ && (p.lift || 0) < 3 && !p.submerged && !p.spec.heavy && (p.spec.length || 6) <= SMALL;
  }

  /** a clear line from tower light L to (x, z) on the water, over the hangars and past the carrier? */
  _sees(L, x, z) {
    const y1 = TIDE.h + 1.5;
    for (let k = 1; k < 24; k++) {
      const t = k / 24, px = L.x + (x - L.x) * t, pz = L.z + (z - L.z) * t, y = L.y + (y1 - L.y) * t;
      const [lx, lz] = this.carrier.local(px, pz);
      if (y < CARRIER.deckY + TIDE.h && inPoly(lx, lz, DECK_OUTLINE)) return false;
      const [u, v] = this.P.uv(px, pz);
      if (y < 20 && this.P.hangars.some((h) => Math.abs(u - h.u) < h.hw && Math.abs(v - h.v) < h.hd)) return false;
    }
    return true;
  }

  update(dt, { player: p, night }) {
    this._people(p);
    this._watch(dt, p, Math.max(0, Math.min(1, (night - 0.35) / 0.3)));
  }

  _people(p) {
    const P = this.P, now = Date.now() / 1000, [cx, cz] = P.local(0, 0);
    // (too far off to make out a man: none drawn)
    const near = Math.hypot(p.x - cx, p.z - cz) < 1100;
    this.body.visible = this.legs[0].visible = this.legs[1].visible = near;
    const place = (at, s, side, ahead) => {
      const a = at(s - ahead), b = at(s + ahead), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = (a[0] + b[0]) / 2, v = (a[1] + b[1]) / 2;
      const du = (b[0] - a[0]) / L, dv = (b[1] - a[1]) / L, [x, z] = P.local(u - dv * side, v + du * side), [x1, z1] = P.local(u - dv * side + du, v + du * side + dv);
      return [x, z, Math.atan2(x1 - x, z1 - z), v];
    };
    if (near) {
      this.men.forEach((m, i) => {
        const s = now * WALK + m.s, [x, z, h, v] = place(m.at, s, m.side, 0.8), swing = Math.sin((s / 0.75) * Math.PI + m.step) * 0.5;
        _o.position.set(x, (v > 66 && v < P.RV ? P.pave : P.y) + 0.84, z);
        _o.rotation.set(0, h, 0);
        _o.updateMatrix();
        this.body.setMatrixAt(i, _o.matrix);
        for (const k of [0, 1]) this.legs[k].setMatrixAt(i, _m.makeRotationX(k ? -swing : swing).setPosition(k ? 0.1 : -0.1, 0, 0).premultiply(_o.matrix));
      });
      for (const m of [this.body, ...this.legs]) m.instanceMatrix.needsUpdate = true;
    }
    const [x, z, h] = place(this.beat, now * DRIVE, 0, 3);
    this.jeep.position.set(x, P.y, z);
    this.jeep.rotation.y = h;
  }

  _watch(dt, p, on) {
    const g = this.g, P = this.P, now = Date.now() / 1000;
    this.lit = 0;
    for (const L of this.lights) L.beam.visible = L.pool.visible = L.glare.visible = on > 0.01;
    const inside = this._inside(p);
    this.away = inside ? this.away : this.away + dt;
    if (on <= 0.01) return this._spot(p, 0);
    if ((this.lookT -= dt) <= 0) { this.lookT = 0.25; for (const L of this.lights) L.sees = inside && this._sees(L.L, p.x, p.z); }
    if (inside && on > 0.5) {
      if (this.away > LEFT && this.lights.some((L) => L.sees)) {
        g.audio.radioBlip(true);
        g.ui.toast(`${P.name} tower: small craft in the harbour, we have you in our lights. Mind the carrier, and keep the gate clear`, 4200);
        this.away = 0;
      } else if (this.away <= LEFT) this.away = 0;
    }
    this.beamMat.opacity = 0.32 * on;
    for (const L of this.lights) {
      // where its spot is making for: you, or (nobody in sight) a slow wander over the harbour
      const t = now * 0.05 + L.k * 1.9;
      const [tx, tz] = L.sees && inside ? [p.x, p.z] : P.local(-60 + Math.sin(t * 1.3) * 200, P.VQ - 135 + Math.sin(t * 2.1) * 50);
      const dx = tx - L.x, dz = tz - L.z, d = Math.hypot(dx, dz), step = Math.min(d, Math.min(L.sees ? SWING : 18, d * 3 + 1) * dt);
      if (d > 1e-3) { L.x += (dx / d) * step; L.z += (dz / d) * step; }
      _to.set(L.x, TIDE.h + 0.3, L.z);
      const D = Math.hypot(L.x - L.L.x, L.L.y - _to.y, L.z - L.L.z), w = 5 + D * 0.018;
      L.beam.lookAt(_to);
      L.beam.scale.set(w / BEAM_R, w / BEAM_R, D / BEAM_L);
      // (a long flat beam lays a long pool: stretched along its way in)
      L.pool.position.set(L.x, TIDE.h + 0.18, L.z);
      L.pool.rotation.y = Math.atan2(L.x - L.L.x, L.z - L.L.z);
      L.pool.scale.set(w * 3, 1, w * 5);
      L.pool.material.opacity = 0.22 * on;
      L.glare.material.opacity = (L.sees && d < 12 ? 1 : 0.55) * on;
      if (L.sees && d < 12) this.lit++;
    }
    this._spot(p, this.lit * on);
  }

  /** the towers' light on your boat itself: borrowed from the street lamps' pool of real lights (nightLights.js) */
  _spot(p, k) {
    this.g.lamps.spot = k > 0 ? { x: p.x, y: TIDE.h + 9, z: p.z, k: Math.min(1.6, 0.6 + k * 0.4) } : null;
  }

  dispose() {
    this.g.lamps.spot = null;
    for (const m of [this.body, ...this.legs]) m.dispose();
    this.beamMat.dispose();
    for (const L of this.lights) { L.pool.material.dispose(); L.glare.material.dispose(); }
  }
}
