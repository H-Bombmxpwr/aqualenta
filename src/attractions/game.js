// What the attractions share (attractions.js runs them; each game is a file of its own): the base of a game, where
// its ring goes on the water, its best scores, and small things to draw with.
//
// A game is a class with, on the class itself:
//   id, kind (the kind of region it's at; or find(gx, gz), the nearest such place, with an id), verb (what E does, in the prompt), icon (its letter on the maps)
//   place(reg)    where its ring is: { x, z, h (heading of a boat moored there) } and whatever else the game needs
//   solids(place) optional: what of it a boat runs into, [{ x, z, r }] (deck() gives a raft's)
//   scenery(g, place)   optional: what stands there while you're near, { root, update(dt, near), dispose() }
//   prop(g)       optional: the thing it moves (the bell, the glider…), an Object3D: yours and, in a shared world, the
//                 others' (they send only its pose and a count of its sounds: net/fx.js `t`)
//   heard(g, n, at)     optional: the nth sound of it, from `at`
//   owed()        optional: does what's kept show its trophy was earned? (given on starting, to whoever an older version left without)
// Its trophy is won the moment what it asks for is done, never in over() alone: you can leave (T, a teleport, a refresh) before that.
// and on each go of it: start(), update(dt, keys), camera(cam, dt), press() (E), alt() (J, if it has one), panel, hint, pose, over(why).
import * as THREE from 'three';
import { sdfWorld, toGrid, toWorld } from '../world/layout.js';
import { bedAt } from '../world/below/seabed.js';
import { TIDE } from '../environment/tide.js';

const STORE = 'acqua-lenta-games-v1';
export const MEDALS = ['bronze', 'silver', 'gold'];

/** what's kept between visits: best scores, the glass you blew, the houses you painted… { game id: anything } */
export const kept = {
  all: null,
  get(id) { this._load(); return this.all[id]; },
  set(id, v) { this._load(); this.all[id] = v; try { localStorage.setItem(STORE, JSON.stringify(this.all)); } catch { /* ignore */ } },
  _load() { if (!this.all) { try { this.all = JSON.parse(localStorage.getItem(STORE)) || {}; } catch { this.all = {}; } } },
};

/** the medal for a score: at = [bronze, silver, gold], more is better (or, falling, less is): 0 none .. 3 gold */
export function medalFor(score, at) {
  const up = at[2] >= at[0];
  return at.filter((a) => (up ? score >= a : score <= a)).length;
}

/** a mooring by the region: from one of its teleport spots, in toward the land until `off` m from it */
export function mooring(reg, n = 0, off = 22) {
  const list = reg.K.spots(reg), s = list[n % list.length];
  let [x, z] = toWorld(...s.g);
  const [lx, lz] = toWorld(...s.look), l = Math.hypot(lx - x, lz - z) || 1, dx = (lx - x) / l, dz = (lz - z) / l;
  for (let k = 0; k < l - 4 && sdfWorld(x + dx, z + dz) > off; k += 1) { x += dx; z += dz; }
  return { x, z, h: Math.atan2(dx, dz) };
}

/** from (x, z), the nearest water at least `off` m from land (a few rings out); as it was if there's none */
export function openWater(x, z, off = 12) {
  for (let r = 0; r < 160; r += 6) for (let a = 0; a < 16; a++) {
    const X = x + Math.cos(a * 0.3927) * r, Z = z + Math.sin(a * 0.3927) * r;
    if (sdfWorld(X, Z) >= off) return { x: X, z: Z };
    if (!r) break;
  }
  return { x, z };
}

/** a raft len by wid (m) at (x, z), its length along its own x axis at yaw, as a row of round obstacles */
export function deck(x, z, yaw, len, wid) {
  const r = wid / 2, half = Math.max(0, len / 2 - r), n = Math.max(1, Math.ceil((half * 2) / r)), c = Math.cos(yaw), s = Math.sin(yaw);
  return Array.from({ length: n + 1 }, (_, k) => { const u = -half + (2 * half * k) / n; return { x: x + u * c, z: z - u * s, r }; });
}

export const floorY = (x, z) => bedAt(x, z);
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const ease = (a, b, k) => a + (b - a) * Math.min(1, k);
export { sdfWorld, toGrid, toWorld };

/** glowing gold, as the marks on the water are */
export const gold = (opacity, map = null) => new THREE.MeshBasicMaterial({ map, color: 0xffb52e, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });

/** free an object built for a game: its geometries, and its own materials (the boats' shared one stays) */
export function free(root, g) {
  root.removeFromParent();
  root.traverse((o) => {
    if (o.geometry && !o.userData.shared) o.geometry.dispose();
    if (o.material && o.material !== g.boatMat && !o.userData.shared && !o.userData.keepMat) o.material.dispose();
  });
}

export class Attraction {
  hold = true; // the boat waits at its mooring while you play (false: you're driving it, or something else)
  t = 0;
  n = 0; // sounds made so far (the others hear them)
  constructor(g, place) {
    this.g = g; this.place = place;
    this.look = null; // the camera, easing: { eye, at }
  }
  get C() { return this.constructor; }
  start() {}
  update() {}
  press() {}
  over() {}
  /** the panel: { title, time or big, up, sub, rows (ui.jobUpdate) } */
  get panel() { return null; }
  /** steps through a list with a pair of keys: one for every press, however quick, then one after another while it's held.
   *  i: 0 A and D, 1 W and S; k: the controls (update). Gives how many, and which way */
  steps(dt, i, k) {
    const v = i ? k.up : k.side, s = Math.abs(v) > 0.4 ? Math.sign(v) : 0, H = (this.held ||= [{ s: 0, t: 0 }, { s: 0, t: 0 }])[i];
    const n = k.taps ? k.taps[i] : s !== H.s ? s : 0;
    if (n || s !== H.s) { H.s = s; H.t = 0.32; return n; }
    if (!s || (H.t -= dt) > 0) return 0;
    H.t = 0.11;
    return s;
  }

  /** the keys, on the prompt pill */
  get hint() { return ''; }
  /** the moved thing's pose: [x, y (m over the water), z, yaw, pitch, roll], or null */
  get pose() { return null; }

  /** a sound the others hear too */
  sound(n = 1) { this.n = (this.n + 1) % 1000; this.kindOf = n; const p = this.pose; if (p) this.C.heard?.(this.g, n, { x: p[0], y: p[1], z: p[2] }); }

  /** ease the camera to eye, looking at `at` (both [x, y, z]); k: how quickly (1/s) */
  aimCamera(cam, dt, eye, at, k = 3) {
    if (!this.look) this.look = { eye: cam.position.clone(), at: cam.position.clone().add(cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(10)) };
    const L = this.look, e = 1 - Math.exp(-dt * k);
    L.eye.lerp(V1.set(...eye), e); L.at.lerp(V2.set(...at), e);
    cam.position.copy(L.eye);
    cam.lookAt(L.at);
  }

  /** its best score, kept if this beats it: [is it a new best, the best]. fewer: less is better */
  best(score, fewer = false) {
    const id = this.C.id, was = kept.get(id)?.best, better = was == null || (fewer ? score < was : score > was);
    if (better) kept.set(id, { ...kept.get(id), best: score });
    return [better, better ? score : was];
  }

  pay(eur) { if (eur > 0) this.g.jobs.earn(eur); return eur > 0 ? ` +€${eur}` : ''; }
  /** a message, up for long enough to read whatever's asked; said even with the button notices off (E starts a game, and
   *  half of what it says answers a key); not over the how-to card, which says it better */
  say(text, ms = 0) {
    const ui = this.g.ui, was = ui.pressing;
    if (this.g.attractions.card) return;
    ui.pressing = false;
    ui.toast(text, Math.max(ms, 1000 + text.length * 60), false);
    ui.pressing = was;
  }
  trophy() { this.g.achievements.unlock(this.C.id); }
  /** a game of points: its trophy is won the moment they come to a bronze (at[0]), however it ends after that */
  reached(points, at) { if (points >= at[0]) this.trophy(); }
  /** the panel's row for them: what you have, and the next medal */
  medals(points, at) {
    const n = medalFor(points, at), to = at[Math.min(n, 2)];
    return { label: 'Points', value: n > 2 ? `${points} · gold` : `${points} · ${MEDALS[n]}${n ? '' : ' and the trophy'} at ${to}`, bar: points / to };
  }
  /** the game's over, by itself */
  finish() { this.g.attractions.stop('done'); }
}
const V1 = new THREE.Vector3(), V2 = new THREE.Vector3();

// ---------- birds on the wing, wheeling over something worth finding ----------
export function flock(n, color = 0x2b2622) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.35, 1.25, 0.22, -0.1, 0, 0, -0.3, 0, 0, 0.35, 0, 0, -0.3, -1.25, 0.22, -0.1, 0, 0, -0.2, 0.2, 0, -0.75, -0.2, 0, -0.75], 3));
  const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }), n);
  m.frustumCulled = false;
  return m;
}
const D = new THREE.Object3D();
/** five birds to a place, wheeling round and round with their wings held out: at = [{ x, y (the lowest), z, r (the tightest
 *  turn, m), up (m between one and the next) }], size: how many times life size */
export function wheel(m, at, t, size = 1, pace = 0.42) {
  at.forEach((A, i) => {
    for (let k = 0; k < 5; k++) {
      const a = t * (pace + k * 0.03) + k * 1.3 + i;
      D.position.set(A.x + Math.cos(a) * (A.r + k * A.r * 0.35), A.y + k * A.up, A.z + Math.sin(a) * (A.r + k * A.r * 0.35));
      D.rotation.set(0, Math.atan2(-Math.sin(a), Math.cos(a)), 0.35, 'YXZ');
      D.scale.setScalar(size);
      D.updateMatrix();
      m.setMatrixAt(i * 5 + k, D.matrix);
    }
  });
  m.count = at.length * 5;
  m.instanceMatrix.needsUpdate = true;
}

/** the tide's level, for what floats */
export const seaY = () => TIDE.h;
