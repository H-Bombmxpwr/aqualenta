// Ghost replays. Every Sprint, Grand Tour and Regatta run is recorded (where
// the boat was, ten times a second, and when it passed each gate). The best
// run on each course is kept, and "Race your ghost" sets up that same course
// again with your best run sailing beside you as a see-through boat, calling
// out how far ahead or behind you are at every gate.
//
// A course and its ghost also pack into a link (?ghost=...#seed): open it and
// you're on the same course in the same city, racing your friend's run.
import * as THREE from 'three';
import { PlayerBoat } from '../boats/player.js';
import { TIDE } from '../environment/tide.js';
import { deepFor } from '../boats/deepSubs.js';

const STORE = 'acqua-lenta-ghosts-v1';
const KEEP = 12; // courses remembered
const DT = 0.1; // s between samples

// ---- packing: deltas in decimetres as signed bytes, heading as a byte ----
function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64(str) {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
// a polyline (with optional heading) as: first point absolute in the JSON, then byte deltas
function packLine(pts, withHeading) {
  const bytes = [];
  let px = Math.round(pts[0][0] * 10), pz = Math.round(pts[0][1] * 10);
  for (let i = 1; i < pts.length; i++) {
    const x = Math.round(pts[i][0] * 10), z = Math.round(pts[i][1] * 10);
    // a big jump (rare) is clamped; the next deltas catch up
    const dx = Math.max(-127, Math.min(127, x - px)), dz = Math.max(-127, Math.min(127, z - pz));
    px += dx; pz += dz;
    bytes.push(dx & 255, dz & 255);
    if (withHeading) bytes.push(Math.round((((pts[i][2] % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * 255));
  }
  return { o: [+(pts[0][0]).toFixed(1), +(pts[0][1]).toFixed(1), withHeading ? +(pts[0][2]).toFixed(3) : 0], d: b64(bytes) };
}
function unpackLine(p, withHeading) {
  const bytes = unb64(p.d);
  const per = withHeading ? 3 : 2;
  const pts = [[p.o[0], p.o[1], p.o[2]]];
  let x = Math.round(p.o[0] * 10), z = Math.round(p.o[1] * 10);
  for (let i = 0; i + per - 1 < bytes.length; i += per) {
    x += (bytes[i] << 24) >> 24;
    z += (bytes[i + 1] << 24) >> 24;
    pts.push([x / 10, z / 10, withHeading ? (bytes[i + 2] / 255) * 2 * Math.PI : 0]);
  }
  return pts;
}

/** a course: { type, gates: [{x,z,dx,dz,w,dist,finish}], start: {x,z,h}, path?: [{x,z,s}] } */
export function courseId(seedHex, c) {
  let h = 2166136261;
  const str = seedHex + c.type + (c.under ? 'u' : '') + c.gates.map((g) => `${Math.round(g.x)},${Math.round(g.z)}`).join(';');
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

export function encodeChallenge(run) {
  const c = run.course;
  const o = {
    v: 1, t: c.type, b: run.boat, T: +run.time.toFixed(2), sp: run.splits.map((x) => +x.toFixed(2)),
    st: [+c.start.x.toFixed(1), +c.start.z.toFixed(1), +c.start.h.toFixed(3)],
    g: c.gates.map((g) => [+g.x.toFixed(1), +g.z.toFixed(1), +g.dx.toFixed(3), +g.dz.toFixed(3), +g.w.toFixed(1), Math.round(g.dist)]),
    s: packLine(run.samples, true),
  };
  if (c.path) o.p = packLine(c.path.filter((_, i) => i % 2 === 0).map((q) => [q.x, q.z]), false);
  if (c.under) o.u = 1; // (an underwater course: the gates' depths come from the world again)
  return b64(new TextEncoder().encode(JSON.stringify(o)));
}

export function decodeChallenge(str) {
  try {
    const o = JSON.parse(new TextDecoder().decode(unb64(str)));
    if (o.v !== 1) return null;
    const gates = o.g.map(([x, z, dx, dz, w, dist]) => ({ x, z, dx, dz, w, dist }));
    gates[gates.length - 1].finish = true;
    let path = null;
    if (o.p) {
      const pts = unpackLine(o.p, false);
      let s = 0;
      path = pts.map((q, i) => { if (i) s += Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]); return { x: q[0], z: q[1], s }; });
    }
    return {
      boat: o.b, time: o.T, splits: o.sp, samples: unpackLine(o.s, true),
      course: { type: o.t, gates, start: { x: o.st[0], z: o.st[1], h: o.st[2] }, path, under: !!o.u },
    };
  } catch { return null; }
}

export class Ghosts {
  constructor(scene, boatMat) {
    this.scene = scene;
    this.mat = boatMat.clone();
    this.mat.transparent = true;
    this.mat.opacity = 0.38;
    this.mat.depthWrite = false;
    this.mat.color = new THREE.Color(0.75, 0.9, 1.15);
    try { this.best = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { this.best = {}; }
    this.rec = null;
    this.ghost = null; // the run being raced
    this.boat = null; // its see-through boat
  }

  _save() {
    const keys = Object.keys(this.best).sort((a, b) => (this.best[b].at || 0) - (this.best[a].at || 0));
    for (const k of keys.slice(KEEP)) delete this.best[k];
    try { localStorage.setItem(STORE, JSON.stringify(this.best)); } catch { /* full: keep it in memory */ }
  }

  /** the best stored run on this course, unpacked, or null */
  bestFor(id) {
    const e = this.best[id];
    return e ? decodeChallenge(e.code) : null;
  }

  // ---- recording ----
  begin(course, boat) {
    this.rec = { course, boat, samples: [], splits: [], t: 0, next: 0 };
  }

  record(dt, time, player, gateIndex) {
    const r = this.rec;
    if (!r) return;
    while (time >= r.next) {
      r.samples.push([player.x, player.z, player.heading]);
      r.next += DT;
    }
    while (r.splits.length < gateIndex) r.splits.push(time);
  }

  /** a finished run: keep it if it's the best on this course. Returns { run, id, improved } */
  finish(seedHex, time) {
    const r = this.rec;
    this.rec = null;
    if (!r || r.samples.length < 5) return null;
    const run = { course: r.course, boat: r.boat, time, samples: r.samples, splits: r.splits };
    const id = courseId(seedHex, r.course);
    const prev = this.best[id];
    const improved = !prev || time < prev.time;
    if (improved) {
      this.best[id] = { time, at: Date.now(), code: encodeChallenge(run) };
      this._save();
    }
    return { run, id, improved };
  }

  abort() {
    this.rec = null;
  }

  // ---- racing a ghost ----
  race(run) {
    this.stop();
    this.ghost = run;
    const b = new PlayerBoat(this.scene, this.mat, run.boat);
    b.isPlayer = false;
    b.root.traverse((o) => {
      if (o.isSprite || o.isPoints) o.visible = false;
      else if (o.isMesh) {
        if (o.renderOrder === 1) o.visible = false; // the water mask
        else { o.material = this.mat; o.castShadow = false; }
      }
    });
    b.root.renderOrder = 2;
    this.boat = b;
    this._place(0);
  }

  stop() {
    if (this.boat) {
      this.scene.remove(this.boat.root);
      this.boat = null;
    }
    this.ghost = null;
  }

  _place(t) {
    const S = this.ghost.samples, f = Math.min(S.length - 1, Math.max(0, t / DT));
    const i = Math.floor(f), k = f - i;
    const a = S[i], b = S[Math.min(S.length - 1, i + 1)];
    let dh = b[2] - a[2];
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    const root = this.boat.root;
    const x = a[0] + (b[0] - a[0]) * k, z = a[1] + (b[1] - a[1]) * k;
    // (an underwater run's ghost sub is down at the depth a dived sub holds there)
    root.position.set(x, TIDE.h + (this.ghost.course.under ? -(deepFor(this.ghost.boat, x, z) || 0) : 0.02), z);
    root.rotation.set(0, a[2] + dh * k, 0);
  }

  /** move the ghost to time t of its run */
  update(t) {
    if (this.boat) this._place(t);
  }

  /** at gate i (0-based, just passed) at time t: seconds ahead (-) or behind (+) the ghost */
  split(i, t) {
    // (no ghost being raced: nothing to call out. `this.ghost && …` gave null there, which slipped past the check
    // below and called every gate "your whole time behind the ghost")
    const s = this.ghost ? this.ghost.splits[i] : undefined;
    return typeof s === 'number' ? t - s : null;
  }
}
