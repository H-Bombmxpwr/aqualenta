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
import { sdfWorld, toGrid } from '../world/layout.js';
import { regionAtPoint } from '../world/regions/index.js';
import { nearestLandmark, nearestLighthouse, nearestRegion, nearestBigIsland } from '../world/finder.js';
import { KINDS as REGION_KINDS } from '../world/regions/index.js';
import { getSeed, seedToHex } from '../core/rng.js';
import { TIDE } from '../environment/tide.js';
import { glowTexture } from '../environment/nightLights.js';
import { EXTRA_OBSTACLES, LANDING_PADS } from '../physics/extras.js';

const KIND_COL = { rescue: 0xff7a2a, taxi: 0x4fc3ff, race: 0xffcf4a, photo: 0xd98cff };
const NAMES = { rescue: 'Sea rescue', taxi: 'Air taxi', race: 'Ring race', photo: 'Aerial photos' };
const START_R = 75; // m: how close (on the map) to be offered one
const MAX_OFFERS = 2; // at most this many on offer at once (they're meant to be a find, not wallpaper)
const REFILL = [35, 70]; // s between new offers
const DESC = {
  rescue: 'A boat adrift needs everyone winched up and flown to the hospital.',
  taxi: 'A passenger on the landing stage wants a lift. Set down slowly right beside them.',
  race: 'Eight gold rings at cruising height, against the clock.',
  photo: 'Photograph three landmarks from the air for your album.',
};
const ICON = { rescue: '🚁', taxi: '🛩', race: '🏁', photo: '📷' };
const COLOUR_NAME = { rescue: 'orange', taxi: 'blue', race: 'gold', photo: 'violet' };
const BADGE_R = 450; // m: the beam's icon shows only this close (from further off, the coloured light alone)
const PICK_R = 26, PICK_V = 2.5; // m, m/s: right beside the stage, and all but stopped

const badgeTex = {};
/** a badge for an offer's beam, drawn in the game's own style rather than an emoji: a dark lacquer disc with a
 *  rim in the job's colour, and a brass line-art icon (a lifebuoy, a suitcase, a gold ring, a camera) */
function badge(kind) {
  if (badgeTex[kind] || typeof document === 'undefined') return badgeTex[kind] || null;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const col = '#' + KIND_COL[kind].toString(16).padStart(6, '0');
  const disc = g.createRadialGradient(64, 52, 6, 64, 64, 58);
  disc.addColorStop(0, '#3a2c20'); disc.addColorStop(1, '#17110c');
  g.beginPath(); g.arc(64, 64, 56, 0, Math.PI * 2); g.fillStyle = disc; g.fill();
  g.lineWidth = 7; g.strokeStyle = col; g.stroke();
  g.beginPath(); g.arc(64, 64, 47, 0, Math.PI * 2); g.lineWidth = 1.5; g.strokeStyle = 'rgba(230,201,142,0.55)'; g.stroke();
  const brass = g.createLinearGradient(0, 30, 0, 98);
  brass.addColorStop(0, '#f6dfa6'); brass.addColorStop(1, '#b8904a');
  g.strokeStyle = brass; g.fillStyle = brass; g.lineWidth = 6; g.lineCap = g.lineJoin = 'round';
  g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowOffsetY = 2; g.shadowBlur = 2;
  const P = new Path2D();
  if (kind === 'rescue') {
    // a lifebuoy: a ring with four bands and a rope loop
    g.beginPath(); g.arc(64, 64, 24, 0, Math.PI * 2); g.lineWidth = 11; g.stroke();
    g.strokeStyle = col; g.lineWidth = 12;
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; g.beginPath(); g.arc(64, 64, 24, a - 0.22, a + 0.22); g.stroke(); }
    g.strokeStyle = brass; g.lineWidth = 2.5; g.beginPath(); g.arc(64, 64, 33, 0, Math.PI * 2); g.stroke();
  } else if (kind === 'taxi') {
    // a suitcase with a handle and straps
    P.roundRect(38, 50, 52, 36, 6); g.stroke(P);
    g.beginPath(); g.moveTo(54, 50); g.lineTo(54, 40); g.lineTo(74, 40); g.lineTo(74, 50); g.stroke();
    g.lineWidth = 4; g.beginPath(); g.moveTo(50, 52); g.lineTo(50, 84); g.moveTo(78, 52); g.lineTo(78, 84); g.stroke();
  } else if (kind === 'race') {
    // a gold ring seen at an angle, with a pennant flying through it
    g.beginPath(); g.ellipse(64, 66, 26, 20, -0.35, 0, Math.PI * 2); g.lineWidth = 7; g.stroke();
    g.lineWidth = 4; g.beginPath(); g.moveTo(44, 92); g.lineTo(80, 38); g.stroke();
    g.beginPath(); g.moveTo(80, 38); g.lineTo(96, 44); g.lineTo(76, 54); g.closePath(); g.fill();
  } else {
    // a bellows camera: a body, a lens, a flash
    P.roundRect(36, 50, 56, 36, 6); g.stroke(P);
    g.beginPath(); g.moveTo(48, 50); g.lineTo(54, 42); g.lineTo(70, 42); g.lineTo(76, 50); g.stroke();
    g.beginPath(); g.arc(64, 68, 11, 0, Math.PI * 2); g.lineWidth = 5; g.stroke();
    g.beginPath(); g.arc(84, 58, 2.5, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return (badgeTex[kind] = t);
}



const RING_R = 17, RING_Y = 95, RINGS = 8;
const HOSP_R = 6.5, HOSP_H = 13; // m: the hospital tower's radius and height (the pad is its roof)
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
    this.root = new THREE.Group(); // (beams and markers: only seen from a flier)
    scene.add(this.root);
    this.always = new THREE.Group(); // (boats adrift, the hospital: there whatever you're in)
    scene.add(this.always);
    this.t = 6;
    this.beamGeo = new THREE.CylinderGeometry(2.6, 2.6, 220, 10, 1, true);
    this.beamGeo.translate(0, 110, 0);
    this.beamGeo.userData.shared = true;
    this.ringGeo = new THREE.TorusGeometry(RING_R, 1.3, 8, 40);
    this.best = (() => { try { return JSON.parse(localStorage.getItem(BEST_KEY) || '{}'); } catch { return {}; } })();
  }

  /** the map's markers: offers (only in a flier) and the current job's target */
  get markers() {
    const out = [];
    if (this._flier) for (const o of this.offers) out.push({ x: o.x, z: o.z, kind: 'air-' + o.kind, label: `${NAMES[o.kind]}${o.kind === 'photo' && o.name ? ` (${o.name})` : ''}` });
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
      const a = Math.random() * Math.PI * 2, d = rnd(900, 2600);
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
      let s;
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
    const beam = this._beam(KIND_COL[kind], kind);
    beam.position.set(at.x, TIDE.h, at.z);
    this.root.add(beam);
    const o = { kind, x: at.x, z: at.z, name: at.name, id: `${kind}${Math.round(at.x)},${Math.round(at.z)}`, beam };
    // a boat adrift is out there for anyone to see, with its flare going, not just from the helicopter
    if (kind === 'rescue') o.wreck = this._wreck(at.x, at.z);
    this.offers.push(o);
  }

  /** a tall column of coloured light, wide enough to see from kilometres off, with the job's badge on top */
  _beam(col, kind = null) {
    const g = new THREE.Group();
    const m = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.3, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    m.renderOrder = 2;
    g.add(m);
    g.userData.col = m;
    const tex = kind && badge(kind);
    if (tex) {
      const b = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, sizeAttenuation: false }));
      b.scale.setScalar(0.065);
      b.position.y = 60;
      b.renderOrder = 3;
      g.add(b);
      g.userData.badge = b;
    }
    return g;
  }

  /** keep a beam readable at any range: wider the further off it is (so it's a few pixels at least) */
  _fitBeam(beam, player, k = 1) {
    const d = Math.hypot(beam.position.x - player.x, beam.position.z - player.z);
    const w = Math.max(1, d / 420);
    beam.userData.col.scale.set(w, 1, w);
    beam.userData.col.material.opacity = (0.22 + 0.08 * Math.sin(performance.now() / 400 + beam.position.x)) * k * (d < 60 ? 0.5 : 1);
    if (beam.userData.badge) beam.userData.badge.visible = d > 60 && d < BADGE_R;
  }

  /** the same, for a beam inside something else (a taxi stop, the hospital) at world (x, z) */
  _fitBeamAt(beam, x, z, player) {
    const d = Math.hypot(x - player.x, z - player.z), w = Math.max(1, d / 420);
    beam.userData.col.scale.set(w, 1, w);
    beam.userData.col.material.opacity = d < 60 ? 0.14 : 0.3;
    if (beam.userData.badge) beam.userData.badge.visible = d > 60 && d < BADGE_R;
  }

  _disposeBeam(b) {
    this.root.remove(b);
    b.traverse((o) => { if (o.material) o.material.dispose(); });
  }

  _drop(o, keepWreck = false) {
    this._disposeBeam(o.beam);
    if (o.wreck && !keepWreck) this._removeWreck(o);
    this.offers.splice(this.offers.indexOf(o), 1);
    if (this.h.ui.asking === 'air' + o.id) this.h.ui.unask('air');
  }

  // ---- each frame ----

  update(dt, player, special) {
    const flier = player.type === 'seaplane' || player.type === 'heli';
    const flying = !!(special && special.flying);
    this._flier = flier;
    this._player = player;
    this._flying = flying;
    this.root.visible = flier;
    this.t -= dt;
    // drop any that are now far behind
    for (const o of this.offers.slice()) if (Math.hypot(o.x - player.x, o.z - player.z) > 3600) this._drop(o);
    if (!this.job && this.t <= 0) {
      // now and then a new one, a different kind from what's out there, up to a couple at a time
      this.t = rnd(REFILL[0], REFILL[1]);
      if (this.offers.length < MAX_OFFERS) {
        const kinds = ['rescue', 'taxi', 'race', 'photo'].filter((k) => !this.offers.some((o) => o.kind === k));
        if (kinds.length) this._offer(player, kinds[Math.floor(Math.random() * kinds.length)]);
      }
    }
    for (const o of this.offers) this._fitBeam(o.beam, player);
    for (const o of this.offers) if (o.wreck) this._flare(o.wreck);
    if (!this.job) this._askNear(player, flier);
    if (this.job) this._step(dt, player, special, flying);
    this._animStops(dt, player);
    this._hospitalTick(player);
  }

  /** over an offer's beam: ask whether you'd like it (a job never just starts because you flew through it) */
  _askNear(player, flier) {
    const ui = this.h.ui;
    let near = null;
    for (const o of this.offers) {
      const d = Math.hypot(o.x - player.x, o.z - player.z);
      if (o.declined && d > START_R * 3) o.declined = false; // (left and came back: ask again)
      if (d > START_R || o.declined) continue;
      if (!flier) {
        // a boat comes upon the wreck: someone's in trouble, but it's a job for the helicopter
        if (o.kind === 'rescue' && d < 60 && !(o.warned > performance.now())) { o.warned = performance.now() + 20000; ui.toast('🛟 A boat adrift, waving a flare: they need a helicopter’s winch. Switch to it (Boats → Flying) to take the job'); }
        continue;
      }
      if (o.kind === 'rescue' && player.type !== 'heli') {
        if (!(o.warned > performance.now())) { o.warned = performance.now() + 8000; ui.toast('🚁 A rescue needs the helicopter: V swaps to it in the air'); }
        continue;
      }
      near = o;
      break;
    }
    if (!near) { ui.unask('air'); return; }
    ui.ask('air', 'air' + near.id, {
      icon: ICON[near.kind], title: NAMES[near.kind] + (near.kind === 'photo' && near.name ? `: starting at ${near.name}` : ''), desc: DESC[near.kind],
      did: `You flew into the ${COLOUR_NAME[near.kind]} beam.`,
      accept: () => { if (this.offers.includes(near) && !this.job) this._start(near, this._player, this._flying); },
      decline: () => { near.declined = true; },
    });
  }

  _start(o, player, flying) {
    const ui = this.h.ui;
    this._drop(o, true);
    if (o.kind === 'rescue') {
      const boat = o.wreck || this._wreck(o.x, o.z);
      this.job = { kind: 'rescue', stage: 'winch', target: { x: o.x, z: o.z }, boat, prog: 0, left: 480, t: 0 };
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
          j.left = Math.max(j.left, 180 + Math.hypot(pad.x - player.x, pad.z - player.z) / 25);
          this._padMesh(pad);
          ui.toast('🚑 Everyone’s aboard! Fly them to the hospital pad and land on it', 3200);
          this.h.audio.radioBlip(true);
          setTimeout(() => this._removeWreck(j), 1500);
        }
      } else {
        sub = landed ? (d < 45 ? 'Up on the roof: lift off (E) and set down on the pad' : 'Land on the hospital’s roof pad (E)') : 'Land on the hospital’s roof pad (E)';
        this._placePad(j);
        if (landed && d < HOSP_R + 1.5) return this._done(`🏥 Delivered safe and sound · €${this._pay(220, j)}`, 220, j);
      }
    } else if (j.kind === 'taxi') {
      if (j.stage === 'pickup') {
        const slow = Math.abs(player.forwardSpeed ?? player.speed ?? 0) < PICK_V;
        const here = landed && d < PICK_R && (slow || j.ferry);
        sub = !landed ? 'Come down (E) beside the beam' : d >= PICK_R ? 'Closer: right up beside the stage' : !here ? 'Slow right down so they can board' : 'Boarding: the launch is bringing them out';
        if (here) {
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
        const slow = Math.abs(player.forwardSpeed ?? player.speed ?? 0) < PICK_V;
        sub = !landed ? 'Land (E) by the beam' : d >= PICK_R + 6 ? 'Not here: right beside the stage' : !slow ? 'Slow right down to let them off' : '';
        if (landed && d < PICK_R + 6 && slow) {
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
    // a bonus for time to spare (a rescue's clock is a generous one, so each second left is worth less)
    return Math.round(base + (j.left != null ? Math.max(0, j.left) * (j.kind === 'rescue' ? 0.25 : 0.4) : 0));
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
      if (j.rope) { this.root.remove(j.rope); j.rope.geometry.dispose(); j.rope.material.dispose(); }
      if (j.rings) for (const r of j.rings) { this.root.remove(r.mesh); r.mesh.material.dispose(); }
      if (j.pad) {
        // (the hospital stays a little while after you've landed, rather than vanish from under you)
        const keep = { ...j };
        keep.timer = setTimeout(() => { this.pads.delete(keep); this._removePad(keep); }, 8000);
        (this.pads ||= new Set()).add(keep);
        j.pad = null;
      }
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
    const beam = this._beam(KIND_COL.taxi, 'taxi');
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
      if (st.beam.visible) { st.beam.position.set(0, 0, 0); this._fitBeamAt(st.beam, st.x, st.z, player); }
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
    this.always.add(g);
    return g;
  }

  _flare(g) {
    if (g.userData.flare) g.userData.flare.scale.setScalar(12 + 4 * Math.sin(performance.now() / 120 + g.position.x));
    g.position.y = TIDE.h + Math.sin(performance.now() * 0.0011 + g.position.z) * 0.12;
  }

  /** take away the boat adrift (a job's, or an offer's) */
  _removeWreck(j) {
    const key = j && (j.boat ? 'boat' : j.wreck ? 'wreck' : null);
    if (!key) return;
    this.always.remove(j[key]);
    j[key].traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    j[key] = null;
  }

  _rope(j, player, on) {
    if (!j.rope) {
      j.rope = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x222222 }));
      this.root.add(j.rope);
    }
    j.rope.visible = on;
    if (j.boat) this._flare(j.boat);
    if (!on || !j.boat) return;
    // the line hangs from the helicopter down to the boat
    const p = j.rope.geometry.attributes.position;
    p.setXYZ(0, player.x, TIDE.h + player.lift + 0.5, player.z);
    p.setXYZ(1, j.boat.position.x, TIDE.h + 1.2, j.boat.position.z);
    p.needsUpdate = true;
    j.rope.geometry.computeBoundingSphere();
  }

  /** the hospital: its own building, out on the water at the city's edge (a quay-side tower with a pad on
   *  the roof), so the pad is always solid and clear whatever the city happens to have built there */
  _pad(player) {
    let best = null;
    for (let k = 0; k < 160; k++) {
      const a = Math.random() * Math.PI * 2, d = rnd(600, 1600);
      const x = player.x + Math.sin(a) * d, z = player.z + Math.cos(a) * d;
      const s = sdfWorld(x, z);
      // clear water all round the tower (it's 13 m across), but close by the city's quays (not out at a
      // region: the marshes, the farms or a town of its own)
      if (!(s > HOSP_R + 6 && s < 70)) continue;
      const city = !regionAtPoint(...toGrid(x, z));
      if (city && s < 40) return { x, z };
      if (!best || (city && !best.city)) best = { x, z, city };
    }
    return best ? { x: best.x, z: best.z } : { x: player.x + 900, z: player.z };
  }

  _padMesh(pad) {
    const g = new THREE.Group();
    const M = (c) => new THREE.MeshLambertMaterial({ color: c });
    const H = HOSP_H;
    // a stone footing in the water, then a pale plaster tower with a terracotta band, rows of windows and
    // a red cross on each side
    const base = new THREE.Mesh(new THREE.CylinderGeometry(HOSP_R + 1.4, HOSP_R + 2, 2.4, 10), M(0x9a8f80));
    base.position.y = 0.4;
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(HOSP_R, HOSP_R, H - 1.6, 10), M(0xeee6d6));
    tower.position.y = 1.6 + (H - 1.6) / 2;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(HOSP_R + 0.15, HOSP_R + 0.15, 0.6, 10), M(0xb8573a));
    band.position.y = 5.2;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(HOSP_R + 0.5, HOSP_R + 0.3, 0.8, 10), M(0xcfc6b4));
    cap.position.y = H - 0.4;
    g.add(base, tower, band, cap);
    const win = M(0x3b4a58), red = new THREE.MeshBasicMaterial({ color: 0xd8282e }), wg = new THREE.BoxGeometry(1.1, 1.5, 0.2);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 10, nx = Math.sin(a), nz = Math.cos(a);
      if (i % 5 === 0) {
        // the cross
        for (const [w, h] of [[2.6, 0.8], [0.8, 2.6]]) {
          const c = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.2), red);
          c.position.set(nx * (HOSP_R * 0.96), H - 3.2, nz * (HOSP_R * 0.96));
          c.rotation.y = a;
          g.add(c);
        }
        continue;
      }
      for (const y of [3.4, 7.6, 10.6]) {
        if (y > H - 2) continue;
        const w = new THREE.Mesh(wg, win);
        w.position.set(nx * (HOSP_R * 0.96), y, nz * (HOSP_R * 0.96));
        w.rotation.y = a;
        g.add(w);
      }
    }
    // a little landing stage for boats, and a lamp
    const jetty = new THREE.Mesh(new THREE.BoxGeometry(3, 0.4, 6), M(0x7a5a3a));
    jetty.position.set(0, 0.3, HOSP_R + 4.5);
    g.add(jetty);
    // the pad on the roof: a white disc with a red H in a ring, and lights round its edge
    const top = new THREE.Group();
    top.position.y = H + 0.02;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(HOSP_R - 0.6, 28), new THREE.MeshLambertMaterial({ color: 0x3a3d40 }));
    disc.rotation.x = -Math.PI / 2;
    const ring = new THREE.Mesh(new THREE.RingGeometry(HOSP_R - 2.2, HOSP_R - 1.6, 28), new THREE.MeshBasicMaterial({ color: 0xf4f1ea }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02;
    top.add(disc, ring);
    for (const [w, l, x] of [[0.9, 5, -1.4], [0.9, 5, 1.4], [2, 0.9, 0]]) {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(w, l), new THREE.MeshBasicMaterial({ color: 0xd8282e }));
      bar.rotation.x = -Math.PI / 2;
      bar.position.set(x, 0.04, 0);
      top.add(bar);
    }
    const lampM = new THREE.MeshBasicMaterial({ color: 0x9cff9c }), lg = new THREE.SphereGeometry(0.18, 6, 4);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, l = new THREE.Mesh(lg, lampM);
      l.position.set(Math.sin(a) * (HOSP_R - 0.4), 0.15, Math.cos(a) * (HOSP_R - 0.4));
      top.add(l);
    }
    g.add(top);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const beam = this._beam(0xff4a4a);
    beam.position.y = H;
    g.add(beam);
    g.userData.beam = beam;
    g.position.set(pad.x, TIDE.h, pad.z);
    this.always.add(g);
    this.job.pad = g;
    // solid for boats, and somewhere to land for the helicopter
    this.job.padObs = [{ x: pad.x, z: pad.z, r: HOSP_R + 1.6, m: Infinity }];
    EXTRA_OBSTACLES.push(...this.job.padObs);
    this.job.padLand = { x: pad.x, z: pad.z, r: HOSP_R + 1.2, h: H + 0.05 };
    LANDING_PADS.push(this.job.padLand);
    pad.placed = true;
  }

  /** (the roof is HOSP_H up: on it counts as landed on the pad) */
  _placePad() {}

  _hospitalTick(player) {
    const j = this.job;
    if (j && j.pad) this._fitBeamAt(j.pad.userData.beam, j.target.x, j.target.z, player);
  }

  _removePad(j) {
    if (!j.pad) return;
    this.always.remove(j.pad);
    j.pad.traverse((o) => { if (o.material) o.material.dispose(); if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); });
    j.pad = null;
    const drop = (arr, o) => { const i = arr.indexOf(o); if (i >= 0) arr.splice(i, 1); }; // (never splice(-1): someone else's)
    for (const o of j.padObs || []) drop(EXTRA_OBSTACLES, o);
    if (j.padLand) drop(LANDING_PADS, j.padLand);
    j.padObs = null; j.padLand = null;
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
    // (a new world: the hospital goes now, not 8 s later at the old world's coordinates)
    for (const keep of this.pads || []) { clearTimeout(keep.timer); this._removePad(keep); }
    this.pads?.clear();
    for (const st of (this.stops || []).slice()) { st.life = 0; }
    this._animStops(0, { x: 0, z: 0 });
    for (const o of this.offers.slice()) this._drop(o);
  }
}

export { NAMES as AIR_JOB_NAMES };
