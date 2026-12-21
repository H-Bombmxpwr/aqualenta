// Life on the quays, close to the boat:
//  - fishermen at the fondamenta edge with a rod out over the water: the float
//    bobs, now and then a cast, and once in a while a little silver fish
//  - cats curled up on moored boats, tails flicking, heads turning to watch you
//    go by (and up on their feet if you come past fast and close)
//  - on warm, dry afternoons, kids jumping off the quay edge: a run, a leap, a
//    splash, a swim back and a scramble out to go again
// Where they are is a pure function of the seed (hash-picked quay sides and
// moored boats), so the same spots have the same people. Only those near you
// are built.
import * as THREE from 'three';
import { MeshBuilder, col } from '../world/meshbuilder.js';
import { S, slab, toWorld, toGrid, SLAB_TOP } from '../world/layout.js';
import { fondamenta, bridgeOnEdge, campoSide, squeroSide } from '../world/cell.js';
import { hash } from '../core/rng.js';
import { figureGeo } from './dockWorkers.js';
import { TIDE } from '../environment/tide.js';

const NRM = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const NEAR = 150, FAR = 180;
const SHIRTS = ['#3c5a7a', '#8a3b2e', '#e2d7bf', '#4f6b3a', '#c98a3a', '#2f2f36'].map(col);
const SKIN = ['#e9c4a3', '#d9a77f', '#b07a56', '#f0d2b8'].map(col);
const KID_SHIRTS = ['#e8c547', '#d8463a', '#3b6fb0', '#6fa86a', '#e78fae'].map(col);
const CAT_COATS = [['#2a2522', '#2a2522'], ['#c98a3a', '#e8c08a'], ['#8a8178', '#c9c1b6'], ['#f2efe8', '#2a2522'], ['#5a4a3a', '#8a7058']];
// how high a cat sits on each kind of moored boat (deck), and how far aft (m)
const CAT_SEAT = { gondola: [0.42, -2.6], skiff: [0.5, -1.2], topo: [1.0, -2.6] };

/** fishermen and kids' jumping spots on the quays of cell (ci, cj) */
export function quaySpots(ci, cj) {
  const sl = slab(ci, cj);
  if (!sl) return [];
  const out = [];
  const cs = campoSide(ci, cj);
  for (let s = 0; s < 4; s++) {
    const side = sl.sides[s];
    if (!side.canal || s === cs || squeroSide(ci, cj, s) || side.openBeyond) continue;
    const dF = fondamenta(ci, cj, s);
    if (dF < 2) continue;
    const hF = hash(ci * 5 + s, cj * 3, 9300), hK = hash(ci * 3 + s, cj * 5, 9301);
    const kind = hF < 0.2 ? 'fisher' : hK < 0.07 ? 'kids' : null;
    if (!kind) continue;
    const f = [0, 1, 2, 3].map((k) => fondamenta(ci, cj, k));
    const lo = s < 2 ? sl.z0 + f[2] + 5 : sl.x0 + f[0] + 5, hi = s < 2 ? sl.z1 - f[3] - 5 : sl.x1 - f[1] - 5;
    if (hi - lo < 6) continue;
    let u = lo + (hi - lo) * hash(ci, cj * 9 + s, 9302);
    const br = bridgeOnEdge(side.axis, side.i, side.j);
    if (br && Math.abs(u - br.along) < br.bw / 2 + 5) continue;
    const at = (d, du = 0) => {
      const g = s === 0 ? [sl.x0 + d, u + du] : s === 1 ? [sl.x1 - d, u + du] : s === 2 ? [u + du, sl.z0 + d] : [u + du, sl.z1 - d];
      return toWorld(g[0], g[1]);
    };
    const n = NRM[s];
    const [x, z] = at(0.55);
    const [x2, z2] = at(-0.45); // a metre further out: the water side
    const yaw = Math.atan2(x2 - x, z2 - z);
    // along the quay (for the kids' run-up)
    const [xa, za] = at(0.55, 1);
    out.push({ id: `${kind}${ci},${cj},${s}`, kind, x, z, yaw, ax: xa - x, az: za - z, n, seed: hash(ci, cj, s + 9303) });
  }
  return out;
}

function catGeo(coat, belly) {
  const body = new MeshBuilder(false), head = new MeshBuilder(false), tail = new MeshBuilder(false);
  const c = col(coat), b = col(belly);
  // curled up: a low loaf facing +z
  body.box(-0.13, 0, -0.2, 0.13, 0.17, 0.18, c);
  body.box(-0.1, 0.0, 0.1, 0.1, 0.06, 0.22, b); // paws tucked in front
  head.box(-0.09, -0.04, -0.06, 0.09, 0.11, 0.1, c);
  head.box(-0.05, -0.03, 0.09, 0.05, 0.03, 0.12, b); // muzzle
  head.tri([-0.09, 0.11, -0.03], [-0.02, 0.11, -0.03], [-0.065, 0.19, -0.02], c, [0, 0, 1]);
  head.tri([0.02, 0.11, -0.03], [0.09, 0.11, -0.03], [0.065, 0.19, -0.02], c, [0, 0, 1]);
  head.box(-0.06, 0.04, 0.1, -0.03, 0.065, 0.105, col('#d8c040'));
  head.box(0.03, 0.04, 0.1, 0.06, 0.065, 0.105, col('#d8c040'));
  tail.box(-0.025, -0.02, -0.34, 0.025, 0.03, 0, c);
  return { body: body.build(), head: head.build(), tail: tail.build() };
}

export class QuayLife {
  constructor(scene, hooks) {
    this.scene = scene;
    this.h = hooks; // { spray, audio }
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.lineMat = new THREE.LineBasicMaterial({ color: 0xdedede, transparent: true, opacity: 0.6 });
    this.figs = SHIRTS.map((sh, i) => figureGeo(sh, SKIN[i % SKIN.length], false));
    this.kidFigs = KID_SHIRTS.map((sh, i) => figureGeo(sh, SKIN[(i + 1) % SKIN.length], false));
    this.cats = CAT_COATS.map(([a, b]) => catGeo(a, b));
    const rb = new MeshBuilder(false);
    rb.box(-0.015, 0, -0.015, 0.015, 3.2, 0.015, col('#5a4026')); // the rod, along +y (tilted out)
    this.rodGeo = rb.build();
    const fb = new MeshBuilder(false);
    fb.box(-0.05, -0.05, -0.05, 0.05, 0.09, 0.05, col('#e04a2a'));
    fb.box(-0.03, 0.09, -0.03, 0.03, 0.14, 0.03, col('#f4f1ea'));
    this.floatGeo = fb.build();
    const fish = new MeshBuilder(false);
    fish.box(-0.03, -0.12, -0.015, 0.03, 0.12, 0.015, col('#c8d4dc'));
    this.fishGeo = fish.build();
    this.headGeo = new THREE.SphereGeometry(0.14, 8, 6);
    this.headMat = new THREE.MeshLambertMaterial({ color: 0xd9a77f });
    this.actors = new Map();
    this.t = 0;
    this.look = 0;
  }

  _figure(geo, scale = 1) {
    const m = new THREE.Mesh(geo, this.mat);
    m.castShadow = true;
    m.scale.setScalar(scale);
    return m;
  }

  _makeFisher(sp) {
    const g = new THREE.Group();
    const man = this._figure(this.figs[Math.floor(sp.seed * this.figs.length)]);
    g.add(man);
    // a folding stool behind him and a bucket
    const sb = new MeshBuilder(false);
    sb.box(-0.2, 0, -0.55, 0.2, 0.42, -0.2, col('#6b4a2a'));
    sb.box(0.3, 0, -0.3, 0.55, 0.3, -0.05, col('#8a9aa4'));
    g.add(new THREE.Mesh(sb.build(), this.mat));
    const rod = new THREE.Mesh(this.rodGeo, this.mat);
    rod.position.set(0.22, 1.05, 0.15);
    g.add(rod);
    const fl = new THREE.Mesh(this.floatGeo, this.mat);
    this.scene.add(fl);
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const line = new THREE.Line(geo, this.lineMat);
    line.frustumCulled = false;
    this.scene.add(line);
    const fish = new THREE.Mesh(this.fishGeo, this.mat);
    fish.visible = false;
    this.scene.add(fish);
    return { g, extra: [fl, line, fish], rod, fl, line, fish, castT: 8 + sp.seed * 20, cast: 0, catchT: 0 };
  }

  _makeKids(sp) {
    const g = new THREE.Group();
    const kids = [];
    const n = 2 + Math.floor(sp.seed * 2);
    for (let i = 0; i < n; i++) {
      const fig = this._figure(this.kidFigs[(i + Math.floor(sp.seed * 9)) % this.kidFigs.length], 0.68);
      this.scene.add(fig);
      const head = new THREE.Mesh(this.headGeo, this.headMat);
      head.visible = false;
      this.scene.add(head);
      // stagger them: each starts at a different point of the cycle
      kids.push({ fig, head, state: 'wait', t: 1 + i * 2.6 + sp.seed * 3, side: (i - (n - 1) / 2) * 1.3 });
    }
    return { g, extra: kids.flatMap((k) => [k.fig, k.head]), kids };
  }

  _makeCat(b) {
    const geo = this.cats[Math.floor(hash(Math.round(b.rx * 10), Math.round(b.rz * 10), 9310) * this.cats.length)];
    const g = new THREE.Group();
    const body = new THREE.Mesh(geo.body, this.mat);
    const head = new THREE.Mesh(geo.head, this.mat);
    head.position.set(0, 0.17, 0.16);
    const tail = new THREE.Mesh(geo.tail, this.mat);
    tail.position.set(0.1, 0.05, -0.18);
    g.add(body, head, tail);
    body.castShadow = true;
    return { g, extra: [], head, tail, body, b, up: 0 };
  }

  /** ctx: { world, player, hour, lv (weather), night } */
  update(dt, { world, player, hour, lv, night }) {
    this.t += dt;
    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.6;
      const want = new Map();
      const [gx, gz] = toGrid(player.x, player.z);
      const c0 = Math.floor(gx / S), c1 = Math.floor(gz / S);
      for (let a = -3; a <= 3; a++)
        for (let b = -3; b <= 3; b++)
          for (const sp of quaySpots(c0 + a, c1 + b)) {
            if (Math.hypot(sp.x - player.x, sp.z - player.z) < (this.actors.has(sp.id) ? FAR : NEAR)) want.set(sp.id, sp);
          }
      // cats: one moored boat in eight or so has one aboard
      for (const c of world.cells.values())
        for (const mb of c.data.mooredBodies || []) {
          if (!CAT_SEAT[mb.type] || mb.slot < 0) continue;
          if (hash(Math.round(mb.rx * 10), Math.round(mb.rz * 10), 9311) > 0.13) continue;
          const id = `cat${Math.round(mb.rx * 10)},${Math.round(mb.rz * 10)}`;
          if (Math.hypot(mb.x - player.x, mb.z - player.z) < (this.actors.has(id) ? FAR - 40 : NEAR - 40)) want.set(id, { id, kind: 'cat', b: mb });
        }
      for (const [id, a] of this.actors) if (!want.has(id)) this._remove(id, a);
      for (const [id, sp] of want) {
        if (this.actors.has(id)) continue;
        const a = sp.kind === 'fisher' ? this._makeFisher(sp) : sp.kind === 'kids' ? this._makeKids(sp) : this._makeCat(sp.b);
        a.sp = sp;
        if (sp.kind !== 'cat') { a.g.position.set(sp.x, SLAB_TOP, sp.z); a.g.rotation.y = sp.yaw; }
        this.scene.add(a.g);
        this.actors.set(id, a);
      }
    }
    // the fishermen go home after dark and in the rain; the kids only swim on warm, dry afternoons
    const fishing = night < 0.7 && lv.rain < 0.3 && lv.storm < 0.1;
    const swimming = hour > 11 && hour < 19 && night < 0.2 && lv.rain < 0.05 && lv.storm < 0.05 && lv.fog < 0.4 && TIDE.h < 0.6;
    for (const a of this.actors.values()) {
      if (a.sp.kind === 'fisher') this._fisher(dt, a, fishing);
      else if (a.sp.kind === 'kids') this._kids(dt, a, swimming, player);
      else this._cat(dt, a, player);
    }
  }

  _remove(id, a) {
    this.scene.remove(a.g);
    for (const o of a.extra) this.scene.remove(o);
    this.actors.delete(id);
  }

  _fisher(dt, a, on) {
    a.g.visible = on;
    for (const o of a.extra) o.visible = on && o !== a.fish;
    if (!on) return;
    const sp = a.sp, t = this.t;
    // the cast: the rod swings back and flicks forward
    a.castT -= dt;
    if (a.castT <= 0) { a.cast = 1.4; a.castT = 25 + Math.random() * 35; }
    let tilt = 0.95; // rod angle out from upright, towards the water
    if (a.cast > 0) { a.cast -= dt; const k = a.cast / 1.4; tilt = k > 0.5 ? 0.95 - (1 - (k - 0.5) * 2) * 1.2 : -0.25 + (1 - k * 2) * 1.2; }
    // a bite: the rod dips, and up comes a fish
    a.catchT -= dt;
    if (a.catchT < -40 - sp.seed * 60) { a.catchT = 3; }
    const lifting = a.catchT > 0;
    if (lifting) tilt = 0.95 - (1 - a.catchT / 3) * 0.7;
    a.rod.rotation.x = tilt + Math.sin(t * 0.9 + sp.seed * 9) * 0.03;
    a.rod.updateMatrixWorld(true);
    const tip = new THREE.Vector3(0, 3.2, 0).applyMatrix4(a.rod.matrixWorld);
    const out = 4.2 + sp.seed * 1.5;
    const fx = Math.sin(sp.yaw), fz = Math.cos(sp.yaw);
    const fy = TIDE.h + 0.02 + Math.sin(t * 1.7 + sp.seed * 5) * 0.03 - (Math.sin(t * 0.37 + sp.seed) > 0.97 ? 0.08 : 0);
    const end = lifting ? tip.clone().add(new THREE.Vector3(0, -0.6 - a.catchT * 0.3, 0)) : new THREE.Vector3(sp.x + fx * out, fy, sp.z + fz * out);
    a.fl.position.copy(end);
    a.fl.visible = !lifting;
    a.fish.visible = lifting;
    if (lifting) { a.fish.position.copy(end); a.fish.rotation.z = Math.sin(t * 14) * 0.5; }
    const p = a.line.geometry.attributes.position;
    p.setXYZ(0, tip.x, tip.y, tip.z); p.setXYZ(1, end.x, end.y, end.z); p.needsUpdate = true;
  }

  _kids(dt, a, on, player) {
    const sp = a.sp;
    const fx = Math.sin(sp.yaw), fz = Math.cos(sp.yaw), al = Math.hypot(sp.ax, sp.az) || 1, ax = sp.ax / al, az = sp.az / al;
    for (const k of a.kids) {
      const home = [sp.x + ax * k.side - fx * 2.6, sp.z + az * k.side - fz * 2.6];
      if (!on) {
        // dry days only: back to standing about (or gone in the rain)
        k.state = 'wait'; k.t = 2 + Math.random() * 4;
        k.fig.visible = false; k.head.visible = false;
        continue;
      }
      const gy = SLAB_TOP;
      if (k.state === 'wait' || k.state === 'run') { k.fig.visible = true; k.t -= dt; }
      if (k.state === 'wait') {
        k.fig.position.set(home[0], gy, home[1]);
        k.fig.rotation.set(0, sp.yaw + Math.sin(this.t + k.side) * 0.3, 0);
        k.head.visible = false;
        if (k.t <= 0) { k.state = 'run'; k.t = 0.9; }
      } else if (k.state === 'run') {
        const u = 1 - k.t / 0.9;
        k.fig.position.set(home[0] + fx * 2.6 * u, gy + Math.abs(Math.sin(u * 12)) * 0.06, home[1] + fz * 2.6 * u);
        k.fig.rotation.set(0.15, sp.yaw, 0);
        if (k.t <= 0) { k.state = 'air'; k.t = 0; k.vx = fx * 3.2; k.vz = fz * 3.2; k.vy = 3.4; k.px = home[0] + fx * 2.6; k.pz = home[1] + fz * 2.6; k.py = gy; k.flip = Math.random() < 0.35; }
      } else if (k.state === 'air') {
        k.t += dt;
        k.vy -= 9.8 * dt;
        k.px += k.vx * dt; k.pz += k.vz * dt; k.py += k.vy * dt;
        k.fig.position.set(k.px, k.py, k.pz);
        // a tuck, a pencil, or (for the brave) a flip
        k.fig.rotation.set(k.flip ? k.t * 6 : 0.3 + k.t * 0.6, sp.yaw, 0);
        if (k.py <= TIDE.h - 0.3) {
          k.state = 'swim'; k.t = 0;
          this.h.spray.burst(k.px, k.pz, fx, fz, 3.2);
          this.h.spray.burst(k.px, k.pz, -fx, -fz, 2.2);
          if (Math.hypot(k.px - player.x, k.pz - player.z) < 70) this.h.audio.splash(Math.hypot(k.px - player.x, k.pz - player.z));
        }
      } else if (k.state === 'swim') {
        // under, then the head pops up and swims back to the steps
        k.t += dt;
        k.fig.visible = false;
        k.head.visible = k.t > 0.6;
        const back = Math.min(1, Math.max(0, (k.t - 0.6) / 5));
        const x = k.px + (home[0] + fx * 2.9 - k.px) * back, z = k.pz + (home[1] + fz * 2.9 - k.pz) * back;
        k.head.position.set(x, TIDE.h + 0.05 + Math.sin(k.t * 4) * 0.04, z);
        if (back >= 1) { k.state = 'climb'; k.t = 0.8; }
      } else if (k.state === 'climb') {
        k.head.visible = false;
        k.fig.visible = true;
        const u = 1 - k.t / 0.8;
        k.fig.position.set(home[0] + fx * 2.7, TIDE.h - 1 + (gy - TIDE.h + 1) * u, home[1] + fz * 2.7);
        k.fig.rotation.set(0, sp.yaw + Math.PI, 0);
        k.t -= dt;
        if (k.t <= 0) { k.state = 'wait'; k.t = 3 + Math.random() * 5; }
      }
    }
  }

  _cat(dt, a, player) {
    const b = a.b, seat = CAT_SEAT[b.type];
    const fx = Math.sin(b.heading), fz = Math.cos(b.heading);
    a.g.position.set(b.x + fx * seat[1], TIDE.h + seat[0] + (b.heave || 0), b.z + fz * seat[1]);
    a.g.rotation.set(0, b.heading + 0.8, b.roll || 0);
    const dx = player.x - a.g.position.x, dz = player.z - a.g.position.z, d = Math.hypot(dx, dz);
    // watches you go by: the head turns your way when you're close
    let look = 0;
    if (d < 30) {
      look = Math.atan2(dx, dz) - a.g.rotation.y;
      look = Math.max(-1.2, Math.min(1.2, Math.atan2(Math.sin(look), Math.cos(look))));
    }
    a.head.rotation.y += (look - a.head.rotation.y) * Math.min(1, dt * 3);
    // up on its feet when you come past fast and close
    const alarmed = d < 9 && player.speed > 3;
    a.up += ((alarmed ? 1 : 0) - a.up) * Math.min(1, dt * (alarmed ? 8 : 0.6));
    a.body.scale.y = 1 + a.up * 0.6;
    a.head.position.y = 0.17 + a.up * 0.1;
    a.tail.rotation.y = Math.sin(this.t * (1.5 + a.up * 6) + b.rx) * (0.5 + a.up * 0.4);
    a.tail.rotation.x = -a.up * 0.8;
  }
}
