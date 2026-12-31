// Something to do at every place with a bronze lion: this finds the ones round you, marks each with a gold ring on the
// water and a column of light (and on the maps), offers it when you stop in the ring, and runs the one you're playing.
// The games themselves are a file each (LIST), over the shared base in game.js; the sea fortress's rocket plane and
// the ore dock's loading are their own (life/).
//
// While a game holds the boat it stays moored in the ring: the controls and the camera are the game's, E is its
// button, T or Esc leaves it. In a shared world the others see and hear yours (its moving part and its sounds, by
// net/fx.js), and play their own.
import * as THREE from 'three';
import { regionSpots } from '../world/regions/index.js';
import { beamTexture } from '../boats/searchlight.js';
import { TIDE } from '../environment/tide.js';
import { EXTRA_OBSTACLES } from '../physics/extras.js';
import { TROPHIES } from '../missions/achievements.js';
import { sdfWorld, toGrid, gold, free, kept } from './game.js';
import { DivingBell } from './divingBell.js';
import { HangGlider } from './hangGlider.js';
import { JetSki } from './jetSki.js';
import { Glassblowing } from './glassblowing.js';
import { Trawler } from './trawler.js';
import { HousePaint, paintOf } from './housePaint.js';
import { MarshPunt } from './marshPunt.js';
import { LiftNet } from './liftNet.js';
import { GhostLights } from './ghostLights.js';
import { Bungee } from './bungee.js';
import { BridgeKeeper } from './bridgeKeeper.js';
import { GiantGuns } from './giantGuns.js';
import { GantryCrane } from './gantryCrane.js';
import { LockKeeper } from './lockKeeper.js';

/** in the order the others' copies count them (net/fx.js): new ones on the end */
export const LIST = [DivingBell, HangGlider, JetSki, Glassblowing, Trawler, HousePaint, MarshPunt, LiftNet, GhostLights, Bungee, BridgeKeeper, GiantGuns, GantryCrane, LockKeeper];

const SEE = 900, DROP = 1200; // m: a place's ring and scenery come at SEE, and go past DROP
const RING = 9; // m: the ring's radius
const ASIDE = 16; // m: a teleport sets you down this far outside a ring, or off a stand

export class Attractions {
  constructor(g) {
    this.g = g;
    this.near = new Map(); // id -> { K, place, mark, ring, column, scenery }
    this.on = null; // the game being played
    this.card = false; // its how-to card's up, and the game waits for E: the first time you play each
    this.check = 0;
    g.world.paintOf = paintOf; // (the houses you've painted: housePaint.js)
    this.shown = new Map(); // the others' (net/fx.js): who -> { K, prop, n }
  }

  /** trophies earned but never given, by an older version: given now (on starting) */
  settle() { for (const K of LIST) if (K.owed?.()) this.g.achievements.unlock(K.id); }

  get markers() { return [...this.near.values()].map((A) => ({ x: A.place.x, z: A.place.z, kind: 'play' })); }

  /** where you are, if a game has taken you away from the boat: { x, z, vx, vz, lift } (the world's built round it) */
  get focus() { return (this.on && this.on.focus) || null; }

  /** the one whose ring p is stopped in (or nearly), if any */
  at(p) {
    if (p.lift > 1 || p.submerged || p.spec.openWaterOnly) return null;
    for (const A of this.near.values()) if (Math.hypot(p.x - A.place.x, p.z - A.place.z) < RING + 2) return A;
    return null;
  }

  /** in the middle of a job or a race: that comes first, and its own messages stay up */
  get busy() {
    const g = this.g;
    return !!(g.trials.active || g.jobs.taxi || g.jobs.cargoRun || g.deliveries.job || g.airJobs.job || g.townJobs.job || (g.fires.fire && !g.fires.fire.out));
  }

  prompt(p) {
    const A = this.at(p);
    if (!A || this.on || this.busy) return null;
    const why = A.K.closed?.(this.g, A.place);
    if (why) return { text: why, key: false };
    return p.speed > 1.5 ? { text: `Stop here: ${lower(A.K.verb)}`, key: false } : { text: A.K.verb, key: true };
  }

  trigger(p) {
    if (this.on) { this._press(); return true; }
    const A = this.at(p), g = this.g;
    if (!A || p.speed > 1.5 || A.K.closed?.(g, A.place)) return false;
    if (this.busy) return false;
    if (g.autopilot.enabled) { g.autopilot.disable(); g.ui.setAutopilot(false); }
    g.fishing.cancel(null);
    g.pursuit.end(null);
    g.input.resetLever();
    p.vx = p.vz = p.yawRate = 0;
    this.was = g.abilities.suspend();
    g.input.takeTaps();
    this.on = new A.K(g, A.place, A.scenery);
    this.card = !kept.get('how')?.[A.K.id];
    this.on.start();
    if (this.card) g.ui.howCard({ title: A.K.verb, ...A.K.how, trophy: g.achievements.got[A.K.id] ? null : TROPHIES.find((t) => t.id === A.K.id).text }, () => this._press());
    else g.ui.jobShow();
    return true;
  }

  _press() {
    if (!this.card) return this.on.press();
    this.card = false;
    kept.set('how', { ...kept.get('how'), [this.on.C.id]: 1 });
    this.g.ui.howCard(null);
    this.g.ui.jobShow();
    this.g.input.resetLever();
    this.g.input.takeTaps();
  }

  /** it has the controls: the boat's held, or the card's up */
  get holding() { return !!this.on && (this.card || this.on.hold); }

  /** no changing boats: it's played in a boat of its own, or you're off yours. (Under way in your own, any boat will do) */
  get tied() { return this.holding || !!this.on?.C.vehicle; }

  /** for the prompt pill: what it says, and what tapping it does */
  get hint() { return this.card ? ['<kbd>E</kbd> begin  <kbd>T</kbd> leave', 'ability'] : [this.on.hint || null, this.on.hintAction || null]; }

  /** leave the game: why 'done' (it's over), 'leave' (T, Esc), 'teleport' (you're gone from there) */
  stop(why = 'leave') {
    const G = this.on;
    if (!G) return;
    this.on = null;
    if (this.card) { this.card = false; this.g.ui.howCard(null); }
    G.over(why);
    this.g.ui.jobHide();
    this.g.input.resetLever();
    if (why !== 'teleport') this.g.abilities.resume(this.was);
    if (why !== 'teleport' && G.hold) this.g.rig.snap(this.g.player);
  }

  /** a key while a game is on: true if it was the game's (core/game/actions.js) */
  action(a) {
    const G = this.on;
    if (!G) return false;
    if (a === 'ability') { this._press(); return true; }
    if (a === 'fish' && G.alt) { if (!this.card) G.alt(); return true; } // (J: a game's second button)
    if (a === 'trial' || (a === 'menu' && !this.g.photo.active && !this.g.ui.shipPickOpen && !this.g.ui.menuOpen)) { this.stop('leave'); return true; }
    // (while it holds the boat the rest of the helm is out of reach; changing boats has its own say: boatLocked)
    return this.holding ? !['pause', 'fullscreen', 'mute', 'menu', 'hud', 'chat', 'minimap', 'accept', 'decline'].includes(a) : ['autopilot', 'fish'].includes(a);
  }

  /** what the others are sent: [which, x, y, z, yaw, pitch, roll, sounds so far × 10 + which sound] */
  get fx() {
    const G = this.on, p = G && G.pose;
    return p ? [LIST.indexOf(G.C), ...p.map((v) => Math.round(v * 100) / 100), G.n * 10 + (G.kindOf || 0)] : null;
  }

  /** another player's go of one (f: their fx, null when they've stopped) */
  show(who, f, dt) {
    let V = this.shown.get(who);
    const K = Array.isArray(f) && f.length === 8 && LIST[f[0]];
    if (V && (!K || V.K !== K)) { if (V.prop) free(V.prop, this.g); this.shown.delete(who); V = null; }
    if (!K) return;
    if (!V) {
      V = { K, prop: K.prop ? K.prop(this.g) : null, n: Math.floor(f[7] / 10) };
      if (V.prop) { V.prop.position.set(f[1], f[2] + TIDE.h, f[3]); this.g.scene.add(V.prop); }
      this.shown.set(who, V);
    }
    if (V.prop) {
      const e = Math.min(1, dt * 7), q = V.prop;
      if (Math.hypot(q.position.x - f[1], q.position.z - f[3]) > 60) q.position.set(f[1], f[2] + TIDE.h, f[3]);
      q.position.x += (f[1] - q.position.x) * e; q.position.y += (f[2] + TIDE.h - q.position.y) * e; q.position.z += (f[3] - q.position.z) * e;
      q.rotation.set(f[5], f[4], f[6], 'YXZ');
      K.posed?.(q, this.g);
    }
    const n = Math.floor(f[7] / 10);
    if (n !== V.n) { V.n = n; K.heard?.(this.g, f[7] % 10, { x: f[1], y: f[2], z: f[3] }); }
  }

  update(dt) {
    const g = this.g, p = g.player;
    if ((this.check -= dt) <= 0) { this.check = 0.7; this._look(p); }
    const now = performance.now() / 1000, G = this.on;
    const boat = !(p.lift > 3) && !p.submerged && !g.photo.active;
    for (const A of this.near.values()) {
      const d = Math.hypot(p.x - A.place.x, p.z - A.place.z);
      A.mark.visible = boat && !G;
      if (A.mark.visible) {
        A.mark.position.y = TIDE.h + 0.12;
        A.ring.scale.setScalar(1 + 0.05 * Math.sin(now * 2.4));
        A.column.material.opacity = 0.5 * Math.max(0, Math.min(1, (d - 20) / 60));
      }
      A.scenery?.update(dt, G && G.place === A.place ? G : null);
    }
    if (!G) return;
    if (this.card) return G.update(0, { up: 0, side: 0, shift: false, taps: [0, 0] }); // (everything in its place, no time going by)
    G.t += dt;
    const i = g.input;
    // (at the helm of a boat the steering eases in; the games' own controls answer at once)
    G.update(dt, { up: i.throttle, side: G.hold ? i.side : i.steer, shift: i.boost, taps: i.takeTaps() });
    if (this.on !== G) return;
    const P = G.panel;
    if (P) g.ui.jobUpdate({ bearing: 0, dist: null, ...P });
  }

  /** the boat, while a game holds it: no helm, and swung gently to its mooring */
  moor(p, dt) {
    const a = this.on.berth || this.on.place, k = Math.min(1, dt * 1.2);
    p.x += (a.x - p.x) * k; p.z += (a.z - p.z) * k;
    p.vx = p.vz = 0; p.yawRate = 0;
    p.heading += Math.atan2(Math.sin(a.h - p.heading), Math.cos(a.h - p.heading)) * k;
  }

  /** the game at its nearest place to (x, z), for each kind of them: [K, id, place] */
  *_around(x, z) {
    const [gx, gz] = toGrid(x, z);
    for (const K of LIST) {
      const reg = K.kind ? regionSpots(K.kind, gx, gz, 1)[0] : K.find(gx, gz);
      if (reg) yield [K, K.id + reg.id, ((reg._play ||= {})[K.id] ||= { ...K.place(reg), reg })];
    }
  }

  _look(p) {
    const here = new Set();
    for (const [K, id, place] of this._around(p.x, p.z)) {
      const d = Math.hypot(place.x - p.x, place.z - p.z);
      if (d < (K.see || SEE) || (d < (K.see || SEE) + DROP - SEE && this.near.has(id))) {
        here.add(id);
        if (!this.near.has(id)) this._build(id, K, place);
      }
    }
    for (const [id, A] of this.near) if (!here.has(id) && !(this.on && this.on.place === A.place)) { this._drop(A); this.near.delete(id); }
  }

  /** somewhere to set a boat down (a teleport) near (x, z), but clear of every ring and stand: there, or the nearest
   *  such water with as much room (or all but, up to `room` m) */
  clearOf(x, z, room = 12) {
    const rings = [...this._around(x, z)].map(([K, , P]) => [[P.x, P.z, RING], ...(K.solids?.(P) || []).map((o) => [o.x, o.z, o.r])]).flat();
    const ok = (X, Z) => rings.every(([a, b, r]) => Math.hypot(X - a, Z - b) > r + ASIDE);
    if (ok(x, z)) return [x, z];
    const need = Math.min(room, sdfWorld(x, z) * 0.7);
    for (let r = 6; r < 200; r += 6) for (let k = 0; k < 24; k++) {
      const X = x + Math.cos(k * 0.2618) * r, Z = z + Math.sin(k * 0.2618) * r;
      if (sdfWorld(X, Z) >= need && ok(X, Z)) return [X, Z];
    }
    return [x, z];
  }

  _build(id, K, place) {
    const g = this.g, mark = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(RING - 1.2, RING, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffa51e, transparent: true, opacity: 0.9, depthWrite: false, fog: false })); // (not additive: on bright water that goes white)
    const column = new THREE.Mesh(new THREE.CylinderGeometry(3, 2.2, 90, 14, 1, true).rotateX(Math.PI).translate(0, 45, 0), gold(0.5, beamTexture()));
    mark.add(ring, column);
    mark.position.set(place.x, 0, place.z);
    g.scene.add(mark);
    const solids = (K.solids?.(place) || []).map((o) => ({ ...o, play: true })); // (its stand's as solid as it looks)
    EXTRA_OBSTACLES.push(...solids);
    this.near.set(id, { K, place, mark, ring, column, scenery: K.scenery ? K.scenery(g, place) : null, solids });
  }

  _drop(A) {
    for (const o of A.solids) EXTRA_OBSTACLES.splice(EXTRA_OBSTACLES.indexOf(o), 1);
    A.column.material.map.dispose();
    free(A.mark, this.g);
    A.scenery?.dispose();
  }

  /** another world: everything here goes with the old one */
  clear() {
    this.stop('teleport');
    for (const A of this.near.values()) this._drop(A);
    this.near.clear();
    this.check = 0;
  }
}

const lower = (s) => s[0].toLowerCase() + s.slice(1);
