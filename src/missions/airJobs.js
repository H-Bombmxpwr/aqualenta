// Air jobs, for the seaplane and the sea helicopter. Markers on the map (and tall coloured beams in the sky)
// show where each is offered, only while you're in a flier; fly to one to start it.
//  - Sea rescue (helicopter only): a boat adrift with an orange flare. Hover low over it until the winch
//    has everyone up, then fly them to a hospital pad in the city and land on it.
//  - Air taxi: land beside the passenger, fly them where they're going, and land there.
//  - Ring race: a course of eight gold rings at cruising height; through them all against the clock. Your
//    best time on each course is kept per world.
//  - Aerial photos: a tour of three landmarks; hold each in front of you, from the air, for its picture
//    (it goes in your album).
import * as THREE from 'three';
import { sdfWorld } from '../world/layout.js';
import { nearestLandmark, nearestLighthouse, nearestRegion, nearestBigIsland } from '../world/finder.js';
import { KINDS as REGION_KINDS } from '../world/regions/index.js';
import { surfaceAt } from '../boats/seaHeli.js';
import { getSeed, seedToHex } from '../core/rng.js';
import { TIDE } from '../environment/tide.js';
import { glowTexture } from '../environment/nightLights.js';

const KIND_COL = { rescue: 0xff7a2a, taxi: 0x4fc3ff, race: 0xffcf4a, photo: 0xd98cff };
const NAMES = { rescue: 'Sea rescue', taxi: 'Air taxi', race: 'Ring race', photo: 'Aerial photos' };
const START_R = 75; // m: how close (on the map) to start one
const RING_R = 17, RING_Y = 95, RINGS = 8;
const BEST_KEY = 'acqua-lenta-air-best';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rnd = (a, b) => a + Math.random() * (b - a);
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class AirJobs {
  constructor(scene, h) {
    this.scene = scene;
    this.h = h; // { ui, audio, jobs, world, snap, onPhoto }
    this.offers = []; // { kind, x, z, id, beam }
    this.job = null;
    this.t = 0;
    this.panel = false;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.beamGeo = new THREE.CylinderGeometry(2.6, 2.6, 220, 10, 1, true);
    this.beamGeo.translate(0, 110, 0);
    this.ringGeo = new THREE.TorusGeometry(RING_R, 1.3, 8, 40);
    this.best = (() => { try { return JSON.parse(localStorage.getItem(BEST_KEY) || '{}'); } catch { return {}; } })();
  }

  /** the map's markers: offers (only in a flier) and the current job's target */
  get markers() {
    const out = [];
    if (this._flier) for (const o of this.offers) out.push({ x: o.x, z: o.z, kind: 'air-' + o.kind });
    const j = this.job;
    if (j && j.target) out.push({ x: j.target.x, z: j.target.z, kind: j.kind === 'rescue' && j.stage === 'deliver' ? 'air-hospital' : 'air-' + j.kind });
    return out;
  }

  /** where the guide line should lead (or null) */
  get goal() {
    if (this.job && this.job.target) return this.job.target;
    return null;
  }

  // ---- offers ----

  _spot(player, kind) {
    for (let k = 0; k < 40; k++) {
      const a = Math.random() * Math.PI * 2, d = rnd(700, 2200);
      const x = player.x + Math.sin(a) * d, z = player.z + Math.cos(a) * d;
      const s = sdfWorld(x, z);
      if (kind === 'rescue' && s > 40) return { x, z };
      if (kind === 'taxi' && s > 22) return { x, z };
      if (kind === 'race' && s > 0) return { x, z };
    }
    return null;
  }

  _landmark(x, z, minDist = 0, avoid = []) {
    // a cathedral, a lighthouse, a region or a big island: whichever is closest of a random pick of kinds
    const kinds = ['cathedral', 'lighthouse', 'island', ...Object.keys(REGION_KINDS)].sort(() => Math.random() - 0.5).slice(0, 4);
    let best = null;
    for (const k of kinds) {
      let s = null;
      if (k === 'cathedral') { s = nearestLandmark('cathedral', x, z, minDist, avoid); if (s) s.name = 'the cathedral'; }
      else if (k === 'lighthouse') { s = nearestLighthouse(x, z, minDist, avoid); if (s) s.name = 'the lighthouse'; }
      else if (k === 'island') { s = nearestBigIsland(x, z, minDist, avoid); if (s) s.name = 'the great island'; }
      else { s = nearestRegion(k, x, z, minDist, avoid); if (s) s.name = s.name || REGION_KINDS[k].label.toLowerCase(); }
      if (!s) continue;
      // the thing itself is a little way ahead of the spot that looks at it
      const t = { x: s.x + Math.sin(s.heading) * 60, z: s.z + Math.cos(s.heading) * 60, name: s.name };
      const d = Math.hypot(t.x - x, t.z - z);
      if (d < 4000 && (!best || d < best.d)) best = { ...t, d };
    }
    return best;
  }

  _offer(player, kind) {
    let at = kind === 'photo' ? this._landmark(player.x, player.z, 500) : this._spot(player, kind);
    if (!at) return;
    const beam = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ color: KIND_COL[kind], transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    beam.position.set(at.x, TIDE.h, at.z);
    this.root.add(beam);
    this.offers.push({ kind, x: at.x, z: at.z, name: at.name, id: `${kind}${Math.round(at.x)},${Math.round(at.z)}`, beam });
  }

  _drop(o) {
    this.root.remove(o.beam);
    o.beam.material.dispose();
    this.offers.splice(this.offers.indexOf(o), 1);
  }

  // ---- each frame ----

  update(dt, player, special) {
    const flier = player.type === 'seaplane' || player.type === 'heli';
    const flying = !!(special && special.flying);
    this._flier = flier;
    this.root.visible = flier;
    this.t -= dt;
    if (flier && !this.job && this.t <= 0) {
      this.t = 3;
      // keep one of each on offer, and move any that are now far behind
      for (const o of this.offers.slice()) if (Math.hypot(o.x - player.x, o.z - player.z) > 3800) this._drop(o);
      for (const k of ['rescue', 'taxi', 'race', 'photo']) if (!this.offers.some((o) => o.kind === k)) this._offer(player, k);
    }
    for (const o of this.offers) o.beam.material.opacity = 0.16 + 0.08 * Math.sin(performance.now() / 400 + o.x);
    if (!this.job && flier) {
      for (const o of this.offers) {
        if (Math.hypot(o.x - player.x, o.z - player.z) > START_R) continue;
        if (o.kind === 'rescue' && player.type !== 'heli') {
          if (!(o.warned > performance.now())) { o.warned = performance.now() + 8000; this.h.ui.toast('🚁 A rescue needs the helicopter: V swaps to it in the air'); }
          continue;
        }
        this._start(o, player, flying);
        break;
      }
    }
    if (this.job) this._step(dt, player, special, flying);
    this._animStops(dt, player);
  }

  _start(o, player, flying) {
    const ui = this.h.ui;
    this._drop(o);
    if (o.kind === 'rescue') {
      const boat = this._wreck(o.x, o.z);
      this.job = { kind: 'rescue', stage: 'winch', target: { x: o.x, z: o.z }, boat, prog: 0, left: 300, t: 0 };
      ui.toast('🚁 Mayday! Come down (E) over the boat, or beside it on the water, and hold still for the winch', 3600);
    } else if (o.kind === 'taxi') {
      this.job = { kind: 'taxi', stage: 'pickup', target: { x: o.x, z: o.z }, left: 240, t: 0 };
      this.job.stop = this._taxiStop(o.x, o.z, 0x2f6fa8); // a landing stage with the passenger waving on it
      ui.toast('🛩 A passenger is waiting: come down beside the beam to pick them up', 3200);
    } else if (o.kind === 'race') {
      const rings = this._course(o.x, o.z, player.heading);
      this.job = { kind: 'race', stage: 'race', rings, i: 0, t: 0, id: o.id, target: { x: rings[0].x, z: rings[0].z } };
      ui.toast('🏁 Ring race: through all eight gold rings. The clock starts now!', 3200);
    } else if (o.kind === 'photo') {
      const stops = [{ x: o.x, z: o.z, name: o.name }];
      for (let k = 0; k < 2; k++) {
        const last = stops[stops.length - 1];
        const n = this._landmark(last.x, last.z, 400, stops.map((s) => [s.x, s.z]));
        if (n) stops.push(n);
      }
      this.job = { kind: 'photo', stage: 'frame', stops, i: 0, hold: 0, left: 120 + stops.length * 110, t: 0, target: stops[0], shots: 0 };
      ui.toast(`📷 Aerial photos: ${stops.length} landmarks. Fly toward each and hold it ahead of you for its picture`, 4000);
    }
    this.h.audio.radioBlip(true);
    if (!flying && o.kind !== 'taxi') ui.toast('Get airborne first (E)');
  }

  _step(dt, player, special, flying) {
    const j = this.job, ui = this.h.ui;
    j.t += dt;
    if (j.left != null) { j.left -= dt; if (j.left <= 0) return this.cancel('⌛ Out of time: the job’s gone to someone else'); }
    if (player.type !== 'seaplane' && player.type !== 'heli') return this.cancel('The air job’s off: you left your aircraft');
    const dx = j.target.x - player.x, dz = j.target.z - player.z, d = Math.hypot(dx, dz);
    let sub = '';
    const landed = !flying;
    if (j.kind === 'rescue') {
      if (j.stage === 'winch') {
        // low over the boat (coming down with E), or set down on the water right beside it
        const low = player.lift < 32, slow = Math.abs(player.forwardSpeed) < 6, over = d < 24;
        if (low && slow && over) j.prog = Math.min(1, j.prog + dt / 5);
        this._rope(j, player, low && over && player.lift > 2);
        sub = j.prog > 0 ? `Winching… ${Math.round(j.prog * 100)}%` : !over ? 'Fly over the boat' : !low ? 'Come down (E) over the boat' : 'Ease off: hold still';
        if (j.prog >= 1) {
          this._rope(j, player, false);
          const pad = this._pad(player);
          j.stage = 'deliver';
          j.target = pad;
          j.left = Math.max(j.left, 90 + Math.hypot(pad.x - player.x, pad.z - player.z) / 40);
          this._padMesh(pad);
          ui.toast('🚑 Everyone’s aboard! Fly them to the hospital pad and land on it', 3200);
          this.h.audio.radioBlip(true);
          setTimeout(() => this._removeWreck(j), 1500);
        }
      } else {
        sub = landed ? 'Land on the pad (E)' : 'Land on the hospital pad (E)';
        this._placePad(j);
        if (landed && d < 45) return this._done(`🏥 Delivered safe and sound · €${this._pay(220, j)}`, 220, j);
      }
    } else if (j.kind === 'taxi') {
      if (j.stage === 'pickup') {
        sub = landed ? (d < 70 ? 'Boarding: the launch is bringing them out' : 'Closer to the beam') : 'Come down (E) beside the beam';
        if (landed && d < 70) {
          // the launch brings them out from the stage to you
          if (!j.ferry) j.ferry = this._launch(j.stop, player, true);
          if (this._ferry(j.ferry, dt, player)) {
            this._removeLaunch(j.ferry);
            j.ferry = null;
            this._fadeStop(j.stop);
            const dest = this._spot(player, 'taxi') || { x: player.x + 1500, z: player.z };
            j.stage = 'fly';
            j.target = dest;
            j.dist = Math.hypot(dest.x - player.x, dest.z - player.z);
            j.left = 80 + j.dist / 35;
            j.stop = this._taxiStop(dest.x, dest.z, 0x8a5a2b, false); // someone waiting to meet them
            ui.toast(`🛩 Aboard! ${(j.dist / 1000).toFixed(1)} km to go: land by the beam`, 3000);
          }
        } else if (j.ferry && !landed) { this._removeLaunch(j.ferry); j.ferry = null; j.stop.who.visible = true; } // (took off before they were aboard: back on the stage)
      } else {
        sub = landed ? (d < 80 ? '' : 'Not here: by the beam') : 'Land (E) by the beam';
        if (landed && d < 80) {
          // the launch takes them across to the stage (it stays a few seconds after the job's done)
          this._fadeStop(j.stop, this._launch(j.stop, player, false));
          j.stop = null;
          const pay = Math.round(80 + j.dist * 0.08);
          return this._done(`🛩 Fare paid · €${this._pay(pay, j)}`, pay, j);
        }
      }
    } else if (j.kind === 'race') {
      const r = j.rings[j.i];
      const alt = player.lift || 0;
      sub = `Ring ${j.i + 1} of ${j.rings.length} · ${fmt(j.t)}`;
      if (d < RING_R + 2 && Math.abs(alt - r.y) < 45 && flying) {
        this.h.audio.radioBlip(false);
        r.mesh.visible = false;
        j.i++;
        if (j.i >= j.rings.length) {
          const prev = this.best[this._bestKey(j)];
          const isBest = !prev || j.t < prev;
          if (isBest) { this.best[this._bestKey(j)] = j.t; try { localStorage.setItem(BEST_KEY, JSON.stringify(this.best)); } catch { /* full */ } }
          const pay = 120 + (isBest && prev ? 60 : 0);
          return this._done(`🏁 ${fmt(j.t)}${isBest ? (prev ? ' · a new best!' : ' · your first time on this course') : ` · best ${fmt(prev)}`} · €${pay}`, pay, j);
        }
        j.target = { x: j.rings[j.i].x, z: j.rings[j.i].z };
        this._ringLook(j);
      }
    } else if (j.kind === 'photo') {
      const st = j.stops[j.i];
      const bearing = wrap(Math.atan2(dx, dz) - player.heading);
      const framed = flying && d > 60 && d < 480 && Math.abs(bearing) < 0.5;
      j.hold = framed ? j.hold + dt : Math.max(0, j.hold - dt * 2);
      sub = !flying ? 'Get airborne (E)' : d >= 480 ? `Fly toward ${st.name}` : d <= 60 ? 'Too close: back off a little' : framed ? 'Hold it…' : 'Turn to face it';
      if (j.hold > 1.1) {
        j.hold = 0;
        j.shots++;
        this._shoot(st.name);
        j.i++;
        if (j.i >= j.stops.length) { const pay = 60 * j.shots + 80; return this._done(`📷 All ${j.shots} photographed · €${pay} (they’re in your album)`, pay, j); }
        j.target = j.stops[j.i];
        ui.toast(`📷 Got it! Next: ${j.target.name}`, 2200);
      }
    }
    if (!this.panel) { ui.jobShow(); this.panel = true; }
    ui.jobUpdate({
      title: `${{ rescue: '🚁', taxi: '🛩', race: '🏁', photo: '📷' }[j.kind]} ${NAMES[j.kind]}`,
      at: [j.target.x, j.target.z], time: j.kind === 'race' ? j.t : j.left, up: j.kind === 'race', dist: d, bearing: Math.atan2(dx, dz) - player.heading, sub,
    });
  }

  _pay(base, j) {
    // a bonus for time to spare
    return Math.round(base + (j.left != null ? Math.max(0, j.left) * 0.4 : 0));
  }

  _done(msg, base, j) {
    const pay = j.kind === 'race' || j.kind === 'photo' ? base : this._pay(base, j);
    this.h.jobs.earn(pay);
    this.h.ui.toast(msg, 3800);
    this.h.audio.radioBlip(true);
    this._clear();
  }

  cancel(msg) {
    if (!this.job) return;
    if (msg) this.h.ui.toast(msg, 3000);
    this._clear();
  }

  _clear() {
    const j = this.job;
    if (j) {
      this._removeWreck(j);
      if (j.rope) { this.root.remove(j.rope); j.rope.geometry.dispose(); }
      if (j.rings) for (const r of j.rings) { this.root.remove(r.mesh); r.mesh.material.dispose(); }
      if (j.pad) { this.root.remove(j.pad); j.pad.traverse((o) => o.material && o.material.dispose()); }
      if (j.ferry) this._removeLaunch(j.ferry);
      if (j.stop) this._fadeStop(j.stop, null, 0);
    }
    this.job = null;
    this.t = 4;
    if (this.panel) this.h.ui.jobHide();
    this.panel = false;
  }

  // ---- pieces ----

  /** a small person, standing (feet at 0), facing +z; their arm (userData.arm) can wave */
  _person(coat, bag = false) {
    const g = new THREE.Group();
    const mat = (c) => this._mat(c);
    const legs = new THREE.Mesh(this._box(0.42, 0.85, 0.26), mat(0x2b2b33)); legs.position.y = 0.43;
    const body = new THREE.Mesh(this._box(0.52, 0.7, 0.32), mat(coat)); body.position.y = 1.2;
    const head = new THREE.Mesh(this._ball(), mat(0xe2b48c)); head.position.y = 1.72;
    const hair = new THREE.Mesh(this._box(0.3, 0.12, 0.3), mat(0x3a2a1e)); hair.position.y = 1.88;
    const arm = new THREE.Group(); arm.position.set(0.3, 1.5, 0);
    const a = new THREE.Mesh(this._box(0.14, 0.62, 0.14), mat(coat)); a.position.y = -0.28; arm.add(a);
    const arm2 = new THREE.Mesh(this._box(0.14, 0.62, 0.14), mat(coat)); arm2.position.set(-0.3, 1.2, 0);
    g.add(legs, body, head, hair, arm, arm2);
    if (bag) { const s = new THREE.Mesh(this._box(0.5, 0.36, 0.18), mat(0x7a3b22)); s.position.set(-0.55, 0.2, 0.1); g.add(s); }
    g.userData.arm = arm;
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return g;
  }
  _mat(c) { return new THREE.MeshLambertMaterial({ color: c }); }
  _box(x, y, z) { return (this._boxes ||= {})[`${x},${y},${z}`] ||= new THREE.BoxGeometry(x, y, z); }
  _ball() { return (this._head ||= new THREE.SphereGeometry(0.17, 8, 6)); }

  /** an air-taxi stop on the water: a floating stage, a beam, and a person on it (the passenger, waving
   *  and with a suitcase; or, at the far end, someone waiting to meet them) */
  _taxiStop(x, z, coat, passenger = true) {
    const g = new THREE.Group();
    const deck = new THREE.Mesh(this._box(5, 0.35, 5), this._mat(0x8a6a44)); deck.position.y = 0.15;
    const pole = new THREE.Mesh(this._box(0.15, 3.2, 0.15), this._mat(0x5a4030)); pole.position.set(2.1, 1.75, 2.1);
    const sign = new THREE.Mesh(this._box(1.1, 0.8, 0.08), this._mat(0x4fc3ff)); sign.position.set(2.1, 3.2, 2.1);
    const lamp = new THREE.Mesh(this._ball(), new THREE.MeshBasicMaterial({ color: 0xfff1c4 })); lamp.position.set(2.1, 3.75, 2.1);
    g.add(deck, pole, sign, lamp);
    const who = this._person(passenger ? coat : 0x8a5a2b, passenger);
    who.position.set(-0.6, 0.33, 0);
    g.add(who);
    const beam = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ color: KIND_COL.taxi, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    g.add(beam);
    g.position.set(x, TIDE.h, z);
    this.root.add(g);
    const st = { g, who, beam, x, z, wave: passenger, life: Infinity, launch: null };
    (this.stops ||= []).push(st);
    return st;
  }

  /** a little launch between a stop and the aircraft; out: from the stop to it (else back) */
  _launch(stop, player, out) {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(this._box(1.5, 0.5, 3.6), this._mat(0xe8e2d4)); hull.position.y = 0.15;
    const trim = new THREE.Mesh(this._box(1.56, 0.12, 3.66), this._mat(0x2f6fa8)); trim.position.y = 0.42;
    g.add(hull, trim);
    const who = this._person(0x2f6fa8, true); // (the passenger, in the same blue coat)
    who.position.set(0, 0.4, -0.4);
    g.add(who);
    // from beside the stage to beside the aircraft (or back)
    const side = (x, z, tx, tz, off) => { const d = Math.hypot(tx - x, tz - z) || 1; return [x + ((tx - x) / d) * off, z + ((tz - z) / d) * off]; };
    const a = side(stop.x, stop.z, player.x, player.z, 4), b = side(player.x, player.z, stop.x, stop.z, 5);
    const from = out ? a : b, to = out ? b : a;
    if (out) stop.who.visible = false; // (they've stepped down into it)
    g.position.set(from[0], TIDE.h, from[1]);
    this.root.add(g);
    return { g, from, to, t: 0, T: Math.max(1.5, Math.hypot(to[0] - from[0], to[1] - from[1]) / 9), out, stop };
  }

  /** move the launch along; true when it's there */
  _ferry(f, dt) {
    f.t += dt;
    const k = Math.min(1, f.t / f.T), e = k * k * (3 - 2 * k);
    const x = f.from[0] + (f.to[0] - f.from[0]) * e, z = f.from[1] + (f.to[1] - f.from[1]) * e;
    f.g.position.set(x, TIDE.h + Math.sin(f.t * 5) * 0.05, z);
    f.g.rotation.y = Math.atan2(f.to[0] - f.from[0], f.to[1] - f.from[1]);
    return k >= 1;
  }

  _removeLaunch(f) {
    this.root.remove(f.g);
    f.g.traverse((o) => { if (o.isMesh) o.material.dispose(); });
  }

  /** a stop that's done with: it stays a few seconds (with a launch still going, until that's in), then goes */
  _fadeStop(st, launch = null, life = 6) {
    if (!st) return;
    st.beam.visible = false;
    st.wave = false;
    st.launch = launch;
    st.life = launch ? Math.max(life, launch.T + 4) : life;
  }

  _animStops(dt, player) {
    if (!this.stops) return;
    for (const st of this.stops.slice()) {
      st.g.position.y = TIDE.h + Math.sin(performance.now() * 0.0013 + st.x) * 0.04;
      const arm = st.who.userData.arm;
      if (st.wave && st.who.visible) {
        // waving both ways as you come in, and turned to face you
        arm.rotation.z = Math.PI * 0.85 + Math.sin(performance.now() * 0.012) * 0.45;
        st.who.rotation.y = Math.atan2(player.x - st.x, player.z - st.z);
      } else arm.rotation.z = 0;
      if (st.launch && this._ferry(st.launch, dt)) {
        // across: they step up onto the stage, and the two of them turn to each other
        this._removeLaunch(st.launch);
        st.launch = null;
        const p = this._person(0x2f6fa8, true);
        p.position.set(0.6, 0.33, 0);
        p.rotation.y = -Math.PI / 2;
        st.who.rotation.y = Math.PI / 2;
        st.g.add(p);
      }
      if ((st.life -= dt) <= 0) {
        if (st.launch) this._removeLaunch(st.launch);
        this.root.remove(st.g);
        st.g.traverse((o) => { if (o.isMesh) o.material.dispose(); });
        this.stops.splice(this.stops.indexOf(st), 1);
      }
    }
  }

  _wreck(x, z) {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 5), new THREE.MeshLambertMaterial({ color: 0xb8402c }));
    hull.position.y = 0.2;
    hull.rotation.z = 0.25;
    g.add(hull);
    for (const sx of [-0.5, 0.5]) {
      const man = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.4, 0.4), new THREE.MeshLambertMaterial({ color: 0xffa531 }));
      man.position.set(sx, 1.1, sx * 1.5);
      g.add(man);
    }
    const tex = glowTexture();
    if (tex) {
      const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xff6a20, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      flare.scale.setScalar(14);
      flare.position.y = 4;
      g.add(flare);
      g.userData.flare = flare;
    }
    g.position.set(x, TIDE.h, z);
    this.root.add(g);
    return g;
  }

  _removeWreck(j) {
    if (!j || !j.boat) return;
    this.root.remove(j.boat);
    j.boat.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    j.boat = null;
  }

  _rope(j, player, on) {
    if (!j.rope) {
      j.rope = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x222222 }));
      this.root.add(j.rope);
    }
    j.rope.visible = on;
    if (j.boat && j.boat.userData.flare) j.boat.userData.flare.scale.setScalar(12 + 4 * Math.sin(performance.now() / 120));
    if (!on || !j.boat) return;
    // the line hangs from the helicopter down to the boat
    const p = j.rope.geometry.attributes.position;
    p.setXYZ(0, player.x, TIDE.h + player.lift + 0.5, player.z);
    p.setXYZ(1, j.boat.position.x, TIDE.h + 1.2, j.boat.position.z);
    p.needsUpdate = true;
    j.rope.geometry.computeBoundingSphere();
  }

  /** a hospital pad on land in the city, some way off */
  _pad(player) {
    for (let k = 0; k < 60; k++) {
      const a = Math.random() * Math.PI * 2, d = rnd(600, 1600);
      const x = player.x + Math.sin(a) * d, z = player.z + Math.cos(a) * d;
      if (sdfWorld(x, z) < -6) return { x, z };
    }
    return { x: player.x + 900, z: player.z };
  }

  _padMesh(pad) {
    const g = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CircleGeometry(9, 28), new THREE.MeshBasicMaterial({ color: 0xf4f1ea }));
    disc.rotation.x = -Math.PI / 2;
    g.add(disc);
    for (const [w, l] of [[2.6, 10], [10, 2.6]]) {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(w, l), new THREE.MeshBasicMaterial({ color: 0xd8282e }));
      bar.rotation.x = -Math.PI / 2;
      bar.position.y = 0.05;
      g.add(bar);
    }
    const beam = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ color: 0xff4a4a, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    g.add(beam);
    g.position.set(pad.x, TIDE.h + 30, pad.z);
    this.root.add(g);
    this.job.pad = g;
    pad.placed = false;
  }

  /** the pad sits on whatever is there (a roof, a square), once that part of the city is built */
  _placePad(j) {
    if (!j.pad || j.target.placed) return;
    const s = surfaceAt(this.h.world, j.target.x, j.target.z);
    if (this.h.world.cells.size && s.h > 0) { j.pad.position.y = TIDE.h + s.h + 0.3; j.target.placed = true; }
  }

  _course(x, z, heading) {
    const rings = [];
    let h = heading, px = x, pz = z;
    for (let i = 0; i < RINGS; i++) {
      if (i) {
        let ok = null;
        for (let k = 0; k < 12 && !ok; k++) {
          const nh = h + rnd(-0.9, 0.9), d = rnd(300, 450);
          const nx = px + Math.sin(nh) * d, nz = pz + Math.cos(nh) * d;
          if (sdfWorld(nx, nz) > 0 || k === 11) ok = [nx, nz, nh];
        }
        [px, pz, h] = ok;
      }
      const mesh = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: 0xffcf4a, transparent: true, opacity: i ? 0.45 : 1, fog: false }));
      mesh.position.set(px, TIDE.h + RING_Y, pz);
      mesh.rotation.y = h; // (the ring's hole faces along the course)
      this.root.add(mesh);
      rings.push({ x: px, z: pz, y: RING_Y, mesh });
    }
    return rings;
  }

  _ringLook(j) {
    j.rings.forEach((r, i) => { r.mesh.material.opacity = i === j.i ? 1 : 0.45; r.mesh.material.color.set(i === j.i ? 0xffe27a : 0xffcf4a); });
  }

  _bestKey(j) {
    return `${seedToHex(getSeed())}:${j.id}`;
  }

  _shoot(name) {
    this.h.ui.flash && this.h.ui.flash();
    if (this.h.snap) this.h.snap((img) => { if (this.h.onPhoto) this.h.onPhoto(img, `From the air: ${name}`); });
  }

  dispose() {
    this._clear();
    for (const st of (this.stops || []).slice()) { st.life = 0; }
    this._animStops(0, { x: 0, z: 0 });
    for (const o of this.offers.slice()) this._drop(o);
  }
}

export { NAMES as AIR_JOB_NAMES };
