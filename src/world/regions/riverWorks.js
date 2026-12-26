// The working parts of the river regions (riverLocks.js): lock gates and swing
// bridges, built as moving meshes near the boat and run as little machines.
//
// A lock: both pairs of mitre gates shut. Come up to either end, slowly, and
// the keeper swings that pair open; go in and stop, and the gates shut behind
// you, the sluices roar while the chamber fills, and the far pair opens. Once
// you're through (or turn back) the gates shut again.
// A swing bridge: turns aside on its pivot as you come up the river, and
// swings back once you're well past.
// How open each one is goes into MOVING, which the region's distance field
// reads: a shut gate or bridge is a wall across the river.
import * as THREE from 'three';
import { toGrid, toWorld } from '../layout.js';
import { regionsNear } from './index.js';
import { MOVING, riverAt, riverCoords, LOCK_HL, LOCK_HW, RIVER_HW } from './riverLocks.js';
import { TIDE } from '../../environment/tide.js';

const NEAR = 450; // m: works further than this are left shut and unbuilt
const GATE_T = 2.6, FILL_T = 7; // s to swing a gate, s to fill a chamber

export class RiverWorks {
  constructor(scene, hooks) {
    this.scene = scene;
    this.h = hooks; // { ui, audio, spray }
    this.mat = new THREE.MeshLambertMaterial({ color: 0x5e4430 });
    this.iron = new THREE.MeshLambertMaterial({ color: 0x2b2b2b });
    this.deckMat = new THREE.MeshLambertMaterial({ color: 0x8a6a48 });
    this.rail = new THREE.MeshLambertMaterial({ color: 0x9b2a22 });
    this.leafGeo = new THREE.BoxGeometry(0.5, 3.6, LOCK_HW + 0.6);
    this.leafGeo.translate(0, 0.4, (LOCK_HW + 0.6) / 2); // hinged at its end
    this.works = new Map(); // id -> { kind, ... }
    this.t = 0;
    this.hand = null; // a lock worked by hand: { id, want: { '-1', 1 } (how open each end should be), mine }
  }

  _lock(r, k) {
    const id = `${r.id}:L${k}`;
    let w = this.works.get(id);
    if (w) return w;
    const tk = r.locks[k];
    w = { id, kind: 'lock', r, k, tk, state: 'shut', side: 0, open: { '-1': 0, 1: 0 }, timer: 0, groups: [] };
    for (const end of [-1, 1]) {
      const p = riverAt(r, tk + end * LOCK_HL);
      const g = new THREE.Group();
      const [wx, wz] = toWorld(p.x, p.z);
      g.position.set(wx, 0, wz);
      g.rotation.y = Math.atan2(p.tx, p.tz);
      // two leaves, hinged on the chamber walls, meeting in a shallow V
      const leaves = [];
      for (const sg of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(sg * (LOCK_HW + 0.3), 0, 0);
        const leaf = new THREE.Mesh(this.leafGeo, this.mat);
        leaf.rotation.y = sg > 0 ? -Math.PI / 2 : Math.PI / 2;
        leaf.castShadow = true;
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 4.5), this.iron);
        beam.position.set(0, 2.4, -2.4);
        pivot.add(leaf, beam);
        g.add(pivot);
        leaves.push({ pivot, sg });
      }
      this.scene.add(g);
      w.groups.push({ g, end, leaves });
    }
    this.works.set(id, w);
    return w;
  }

  _bridge(r, k) {
    const id = `${r.id}:B${k}`;
    let w = this.works.get(id);
    if (w) return w;
    const tb = r.bridges[k];
    const p = riverAt(r, tb);
    // pivot on one bank; the deck spans across the river (local +x) when shut
    const g = new THREE.Group();
    const [px, pz] = toWorld(p.x - p.tz * (RIVER_HW + 1.5), p.z + p.tx * (RIVER_HW + 1.5));
    g.position.set(px, 0, pz);
    g.rotation.y = Math.atan2(p.tx, p.tz);
    const span = RIVER_HW * 2 + 3;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(span, 0.5, 5), this.deckMat);
    deck.position.set(span / 2, 2.9, 0);
    deck.castShadow = true;
    const rails = new THREE.Mesh(new THREE.BoxGeometry(span, 0.9, 0.15), this.rail);
    rails.position.set(span / 2, 3.6, 2.4);
    const rails2 = rails.clone();
    rails2.position.z = -2.4;
    const truss = new THREE.Mesh(new THREE.BoxGeometry(span, 0.6, 4.6), this.iron);
    truss.position.set(span / 2, 2.4, 0);
    const turntable = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.4, 3, 10), this.iron);
    turntable.position.y = 1.2;
    const arm = new THREE.Group();
    arm.add(deck, rails, rails2, truss);
    g.add(arm, turntable);
    this.scene.add(g);
    w = { id, kind: 'bridge', r, k, tb, open: 0, want: 0, arm, g, groups: [{ g }] };
    this.works.set(id, w);
    return w;
  }

  update(dt, player) {
    this.t += dt;
    const [gx, gz] = toGrid(player.x, player.z);
    const seen = new Set();
    for (const r of regionsNear(gx, gz, NEAR)) {
      if (r.kind !== 'riverLocks') continue;
      r.locks.forEach((tk, k) => {
        const p = riverAt(r, tk);
        if (Math.hypot(p.x - gx, p.z - gz) > NEAR) return;
        const w = this._lock(r, k);
        seen.add(w.id);
        this._runLock(dt, w, gx, gz, player);
      });
      r.bridges.forEach((tb, k) => {
        const p = riverAt(r, tb);
        if (Math.hypot(p.x - gx, p.z - gz) > NEAR) return;
        const w = this._bridge(r, k);
        seen.add(w.id);
        this._runBridge(dt, w, gx, gz, player);
      });
    }
    // out of range: take the meshes down and leave everything shut
    for (const [id, w] of this.works) {
      if (seen.has(id)) continue;
      for (const { g } of w.groups) this.scene.remove(g);
      if (w.kind === 'lock') { MOVING.delete(`${id}-1`); MOVING.delete(`${id}1`); } else MOVING.delete(id);
      this.works.delete(id);
    }
  }

  _runLock(dt, w, gx, gz, player) {
    const { t, across } = riverCoords(w.r, gx, gz);
    const rel = t - w.tk; // along the river from the chamber's middle
    // somebody's working this one by hand (attractions/lockKeeper.js): the gates go as they say, unless you're in among them
    const hand = this.hand?.id === w.id ? this.hand : null;
    if (hand && (hand.mine || Math.abs(across) > RIVER_HW + 6 || Math.abs(rel) > LOCK_HL + 48)) {
      w.state = 'shut';
      this._swing(dt, w, hand.want);
      return;
    }
    const onRiver = Math.abs(across) < RIVER_HW + 6;
    const inside = onRiver && Math.abs(rel) < LOCK_HL - 4 && Math.abs(across) < LOCK_HW + 1;
    const slow = player.speed < 4;
    const say = (s, ms = 3200) => this.h.ui.toast(s, ms);
    switch (w.state) {
      case 'shut': {
        // coming up to one end: that end opens
        const end = Math.sign(rel) || 1;
        if (onRiver && Math.abs(rel) > LOCK_HL && Math.abs(rel) < LOCK_HL + 45 && slow) {
          w.side = end; w.state = 'opening'; w.timer = GATE_T;
          this.h.audio.chime(2);
          say('🔔 The lock keeper swings the gates open: in you go, and stop inside');
        }
        break;
      }
      case 'opening': if ((w.timer -= dt) <= 0) w.state = 'waiting'; break;
      case 'waiting':
        if (inside && player.speed < 1.6) { w.state = 'closing'; w.timer = GATE_T; say('The gates shut behind you…', 2200); }
        else if (!onRiver || Math.abs(rel) > LOCK_HL + 90) { w.state = 'shutting'; w.timer = GATE_T; }
        break;
      case 'closing':
        if ((w.timer -= dt) <= 0) { w.state = 'filling'; w.timer = FILL_T; say('🌊 The sluices open and the chamber fills', 3000); }
        break;
      case 'filling': {
        w.timer -= dt;
        // white water boiling up at the far gate
        const p = riverAt(w.r, w.tk - w.side * (LOCK_HL - 3));
        const [x, z] = toWorld(p.x, p.z);
        if (Math.random() < dt * 14) this.h.spray.burst(x + (Math.random() - 0.5) * 6, z + (Math.random() - 0.5) * 6, w.side * p.tx, w.side * p.tz, 2.5);
        player.vx *= 1 - dt * 0.8; player.vz *= 1 - dt * 0.8; // held against the lines
        if (w.timer <= 0) { w.side = -w.side; w.state = 'opening2'; w.timer = GATE_T; this.h.audio.chime(3); say('The far gates open: away you go', 2600); }
        break;
      }
      case 'opening2': if ((w.timer -= dt) <= 0) w.state = 'leaving'; break;
      case 'leaving':
        if (!inside && (Math.abs(rel) > LOCK_HL + 25 || !onRiver)) { w.state = 'shutting'; w.timer = GATE_T + 2; }
        break;
      case 'shutting': if ((w.timer -= dt) <= 0) w.state = 'shut'; break;
    }
    // how open each end should be
    const want = { '-1': 0, 1: 0 };
    if (w.state === 'opening' || w.state === 'waiting') want[w.side] = 1;
    if (w.state === 'opening2' || w.state === 'leaving') want[w.side] = 1;
    this._swing(dt, w, want);
  }

  /** move a lock's gates toward how open each end should be */
  _swing(dt, w, want) {
    for (const end of [-1, 1]) {
      w.open[end] += Math.max(-dt / GATE_T, Math.min(dt / GATE_T, want[end] - w.open[end]));
      MOVING.set(`${w.id}${end}`, w.open[end]);
    }
    // swing the leaves: shut = straight across the chamber, open = folded back
    // into the chamber, flat against its walls
    for (const grp of w.groups) {
      grp.g.position.y = TIDE.h;
      const o = w.open[grp.end];
      for (const { pivot, sg } of grp.leaves) pivot.rotation.y = o * (-sg * grp.end * Math.PI / 2);
    }
  }

  _runBridge(dt, w, gx, gz, player) {
    const { t, across } = riverCoords(w.r, gx, gz);
    const d = t - w.tb, onRiver = Math.abs(across) < RIVER_HW + 8;
    const coming = onRiver && Math.abs(d) < 80;
    if (coming && w.want === 0) { w.want = 1; this.h.audio.chime(1); this.h.ui.toast('🔔 The bridge keeper swings the bridge aside', 2400); }
    if (w.want === 1 && (!onRiver || Math.abs(d) > 110)) w.want = 0;
    w.open += Math.max(-dt / 6, Math.min(dt / 6, w.want - w.open));
    MOVING.set(w.id, w.open);
    w.arm.rotation.y = -w.open * (Math.PI / 2);
  }

  clear() {
    for (const w of this.works.values()) for (const { g } of w.groups) this.scene.remove(g);
    this.works.clear();
    MOVING.clear();
  }
}
