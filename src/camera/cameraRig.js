// Camera modes: chase (with drag-to-orbit and wall avoidance), cockpit
// (driver's eyes, drag to look around) and cinematic (auto-cut shots).
import * as THREE from 'three';
import { sdfWorld } from '../world/layout.js';
import { TIDE } from '../environment/tide.js';
import { seabedDepth } from '../world/below/seabed.js';

const SHOTS = ['side', 'drone', 'fixed', 'front', 'low'];
const CHASE_HOLD = 2; // s a look round is held in the chase view, driving, before it swings back behind the boat
const UP = new THREE.Vector3(0, 1, 0), _axis = new THREE.Vector3(), _pivot = new THREE.Vector3(), _look = new THREE.Vector3();

// Camera framing scale for a boat: 1 for the dinghy, growing with hull length
// (a 104 m barge gets shots about 13x further out, the 228 m liner about 27x).
function shotScale(boat) {
  return Math.max(1, Math.min(28, 1 + ((boat.L || 4.2) / 4.2 - 1) * 0.5));
}

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'chase';
    this.pos = new THREE.Vector3(0, 3, -8);
    this.look = new THREE.Vector3();
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.orbitIdle = 0;
    this.dist = 7;
    this.shake = 0;
    this.shot = null;
    this.shotTime = 0;
    this._v = new THREE.Vector3();
    this._head = new THREE.Vector3();
  }

  setMode(m) {
    this.mode = m;
    this.orbitYaw = this.orbitPitch = 0;
    this.shot = null;
    this.camera.fov = m === 'cockpit' ? 72 : 60;
    this.camera.updateProjectionMatrix();
  }

  // drag input (radians); held: the pointer's still down, moving or not
  orbit(dx, dy, held = false) {
    if (!dx && !dy && !held) return;
    this.orbitYaw -= dx;
    this.orbitPitch = Math.max(-0.5, Math.min(0.9, this.orbitPitch + dy));
    this.orbitIdle = 0;
  }

  addShake(s) {
    this.shake = Math.min(0.6, this.shake + s);
  }

  snap(boat) {
    this.shot = null;
    this._from = null;
    this.update(0, boat, null, true);
  }

  update(dt, boat, path, snap = false) {
    this.orbitIdle += dt;
    // holdOrbit (set by the game while fishing): leave the view where it was put
    // chase view: a look round while you're stopped stays put; driving, it holds for a moment after you let go, then
    // swings back behind. Other views drift back after a few idle seconds
    const driving = Math.abs(boat.throttle || 0) > 0.05 || boat.speed > 1.2;
    const back = this.mode === 'chase' ? driving && this.orbitIdle > CHASE_HOLD : this.orbitIdle > 2.5;
    if (back && this.mode !== 'cockpit' && !this.holdOrbit) {
      const k = Math.min(1, dt * 1.5);
      this.orbitYaw -= this.orbitYaw * k;
      this.orbitPitch -= this.orbitPitch * k;
    }
    this.camera.up.copy(UP);
    if (this.mode === 'chase') this._chase(dt, boat, snap);
    else if (this.mode === 'cockpit') this._cockpit(dt, boat);
    else this._cinematic(dt, boat, path, snap);
    this._from = { x: boat.x, z: boat.z };
    if (boat.flip) this._rollOver(boat);

    // sense of speed: widen the view as you go faster / boost
    const baseFov = this.mode === 'cockpit' ? 72 : 60;
    const targetFov = baseFov + Math.min(10, boat.speed * 0.55) + (boat.boosting ? 7 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 3);
      this.camera.updateProjectionMatrix();
    }

    if (this.shake > 0.001) {
      const s = this.shake;
      this.camera.position.x += (Math.random() - 0.5) * s * 0.3;
      this.camera.position.y += (Math.random() - 0.5) * s * 0.3;
      this.shake *= Math.max(0, 1 - dt * 6);
    }
  }

  _chase(dt, boat, snap) {
    const yaw = boat.heading + Math.PI + this.orbitYaw;
    const speed = boat.speed;
    const spec = boat.spec || { camDist: 7, camHeight: 2.4 };
    let want = spec.camDist + Math.min(3, speed * 0.2) + (boat.boosting ? 1.2 : 0) + (boat.camExtra || 0);
    const lift = boat.lift || 0; // up on its foils, ashore, or flying
    let h = spec.camHeight + this.orbitPitch * 4 + Math.min(0.9, speed * 0.05) + (boat.camExtra || 0) * 0.25 + lift;
    if (boat.camUnder) {
      // a sub down deep: the camera goes under with it, closer in (the murk swallows a big sub at its usual
      // distance), never far above the hull and never back up through the surface
      want = Math.min(want, 12 + (boat.spec?.length || 8) * 0.4);
      h = Math.min(TIDE.h - 1.5, lift + Math.min(spec.camHeight, 3 + (boat.spec?.length || 8) * 0.12) + this.orbitPitch * 4);
    }
    // pull in if a building is between boat and camera (not when flying over them)
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const sdf = boat.wallSdf || sdfWorld;
    for (let k = 1; k <= 8 && !boat.noWalls; k++) {
      const t = (k / 8) * want;
      if (sdf(boat.x + dx * t, boat.z + dz * t) < 0.6) {
        want = Math.max(2.8, t - 0.8);
        break;
      }
    }
    this.dist += (want - this.dist) * Math.min(1, snap ? 1 : dt * (want < this.dist ? 6 : 1.5));
    const tx = boat.x + dx * this.dist, tz = boat.z + dz * this.dist;
    // (eased by the time gone by, so the camera moves the same at any frame rate and over a late frame)
    const k = snap ? 1 : 1 - Math.exp(-dt * 4);
    // carried along with the boat first, then eased onto the spot: at 200 kn a
    // pure ease would trail tens of metres and lurch in every turn
    if (!snap) this._carry(boat, dt, true);
    this.pos.x += (tx - this.pos.x) * k;
    this.pos.z += (tz - this.pos.z) * k;
    this.pos.y += (h - this.pos.y) * k;
    // following a sub down or up, the camera hops across the waterline rather than easing through it: right
    // at the surface it would see neither the water from above nor the murk from below, just a white glare
    if (lift < -0.5 && Math.abs(this.pos.y - TIDE.h) < 0.8) this.pos.y = TIDE.h + (h < TIDE.h ? -0.8 : 0.8);
    const fx = Math.sin(boat.heading), fz = Math.cos(boat.heading);
    const ahead = boat.camLookBack ? -boat.camLookBack : 3;
    const lx = boat.x + fx * ahead, lz = boat.z + fz * ahead;
    const kl = snap ? 1 : 1 - Math.exp(-dt * 6);
    this.look.x += (lx - this.look.x) * kl;
    this.look.z += (lz - this.look.z) * kl;
    this.look.y += (1.0 + lift - this.look.y) * kl;
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }

  /** the black galleon rolled over (boat.flip, radians): the view rolls with it about its keel line at the
   *  waterline, so the ship stays upright on screen under an upside-down sea. Chase and cinematic shots alike end
   *  up under the water on its masts' side (never down in the seabed); in the cockpit the eye is already carried
   *  over with the hull, and the view just turns with it */
  _rollOver(boat) {
    const a = boat.flip, cam = this.camera;
    if (this.mode === 'cockpit') { cam.rotateZ(-a); return; }
    _axis.set(Math.sin(boat.heading), 0, Math.cos(boat.heading));
    _pivot.set(boat.x, TIDE.h, boat.z);
    const x0 = cam.position.x, y0 = cam.position.y, z0 = cam.position.z;
    cam.position.sub(_pivot).applyAxisAngle(_axis, a).add(_pivot);
    // rolled over, a shot from one side ends up on the other, over a quay or the shallows maybe: then mirror it
    // straight down instead, under the water it was over, and keep it off the floor
    const p = cam.position, room = (x, z) => sdfWorld(x, z) > 1 && -seabedDepth(x, z) + 2 < TIDE.h - 1;
    if (a > 2.6 && !(room(p.x, p.z) && p.y > -seabedDepth(p.x, p.z) + 2)) {
      // (and in toward the ship until there's room under the water: off the floor of the shallows is out in the air)
      let x = x0, z = z0;
      for (let k = 1; k <= 12 && !room(x, z); k++) { x = x0 + (boat.x - x0) * k / 13; z = z0 + (boat.z - z0) * k / 13; }
      p.set(x, 2 * TIDE.h - y0, z);
      p.y = Math.min(TIDE.h - 1, Math.max(p.y, -seabedDepth(x, z) + 1.5));
    }
    p.y = Math.max(p.y, -seabedDepth(p.x, p.z) + 1.5);
    _look.copy(this.look).sub(_pivot).applyAxisAngle(_axis, a).add(_pivot);
    cam.up.copy(UP).applyAxisAngle(_axis, a);
    cam.lookAt(_look);
  }

  /** along with the boat, by exactly as far as it was drawn to move since the last frame (its speed times the frame's
   *  time isn't quite that: it's drawn between physics steps, and the difference shook the boat on the screen).
   *  look: the point looked at goes along too */
  _carry(boat, dt, look = false) {
    const f = this._from;
    let mx = f ? boat.x - f.x : 0, mz = f ? boat.z - f.z : 0;
    // (a jump, or another subject: not a move to follow. The rocket plane flat out really does go 28 m in a slow frame)
    if (Math.hypot(mx, mz) > 30 + (boat.speed || 0) * dt) { mx = (boat.vx || 0) * dt; mz = (boat.vz || 0) * dt; }
    this.pos.x += mx; this.pos.z += mz;
    if (look) { this.look.x += mx; this.look.z += mz; }
  }

  _cockpit(dt, boat) {
    boat.headWorld(this._head);
    this.camera.position.copy(this._head);
    const yaw = boat.heading + this.orbitYaw;
    const pitch = -0.06 + this.orbitPitch * 0.8 - boat.pitch;
    this._v.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).add(this._head);
    this.camera.lookAt(this._v);
    this.camera.rotateZ(-boat.roll * 0.8);
    this.pos.copy(this.camera.position);
  }

  _newShot(boat, path) {
    this._shotBoat = boat.type;
    this.shotCut = true; // (the game may move the boat on a cut: nobody sees the jump)
    const pool = this.titleShots ? ['drone'] : SHOTS;
    const type = pool[Math.floor(Math.random() * pool.length)];
    const shot = { type, side: Math.random() < 0.5 ? -1 : 1, t: 0, dur: 8 + Math.random() * 5 };
    if (type === 'fixed') {
      const m = shotScale(boat);
      // (far enough ahead for a fast boat, or the jet, to take a few seconds getting there; a flier passes it off to one side)
      const ahead = Math.max(45 * m, Math.abs(boat.forwardSpeed || 0) * 2), off = boat.noWalls ? shot.side * Math.max(12 * m, ahead * 0.08) : 0;
      const fx = Math.sin(boat.heading), fz = Math.cos(boat.heading);
      const p = path && !boat.noWalls ? path.pointAhead(boat.x, boat.z, ahead) : { x: boat.x + fx * ahead + fz * off, z: boat.z + fz * ahead - fx * off };
      shot.lim = Math.max(60 * m, ahead * 1.4);
      shot.x = p.x; shot.z = p.z; shot.y = (1.2 + Math.random() * 3) * m + (boat.lift || 0);
      if (sdfWorld(p.x, p.z) < 1 && !boat.noWalls) shot.type = 'drone';
    }
    this.shot = shot;
  }

  // The party yacht: every shot frames the dancers on the aft deck, coming in
  // from astern, the sides and above, never from below deck level or from the
  // bow looking back (the superstructure would block those).
  _partyShot(dt, boat, snap) {
    if (!this.shot || this.shot.t > this.shot.dur || this._shotBoat !== boat.type || !this.shot.party) {
      this._shotBoat = boat.type;
      const r = Math.random;
      const a = (r() * 2 - 1) * 2.0; // up to ~115° either side of dead astern
      this.shot = {
        party: true, t: 0, dur: 6 + r() * 5,
        a, spin: (r() < 0.5 ? -1 : 1) * (0.02 + r() * 0.05), // slow orbit
        e: 0.12 + r() * 0.85, // elevation, rad
        r0: 9 + r() * 18, dr: (r() - 0.5) * 1.6, // radius + dolly
        roof: !!boat.roofFocus && r() < 0.3, // (one shot in three or so: up on the roof with the mermaid and the sea god)
      };
    }
    const s = this.shot;
    s.t += dt;
    const roof = s.roof, [px, py, pz] = roof ? boat.roofFocus : boat.partyFocus;
    const a = Math.max(-2.0, Math.min(2.0, s.a + s.spin * s.t));
    const rad = roof ? Math.max(5, 5.5 + s.r0 * 0.15 + s.dr * s.t * 0.4) : Math.max(7, s.r0 + s.dr * s.t);
    // local offset from the party: astern is -z
    let lx = Math.sin(a) * Math.cos(s.e) * rad, lz = pz - Math.cos(a) * Math.cos(s.e) * rad;
    let ly = py + Math.sin(roof ? 0.2 + s.e * 0.35 : s.e) * rad;
    ly = Math.max(py + 1.2, ly); // never below deck level
    if (!roof && Math.abs(lx) < 7.2 && lz > -22) lz = -22; // stay aft of the superstructure
    const fx = Math.sin(boat.heading), fz = Math.cos(boat.heading), rx = fz, rz = -fx;
    const tx = boat.x + rx * lx + fx * lz, tz = boat.z + rz * lx + fz * lz;
    const k = snap || s.t < dt * 1.5 ? 1 : Math.min(1, dt * 3);
    this.pos.x += (tx - this.pos.x) * k;
    this.pos.y += (ly - this.pos.y) * k;
    this.pos.z += (tz - this.pos.z) * k;
    this.look.set(boat.x + rx * px + fx * pz, py, boat.z + rz * px + fz * pz);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }

  _cinematic(dt, boat, path, snap) {
    if (boat.partyFocus) return this._partyShot(dt, boat, snap);
    if (!this.shot || this.shot.t > this.shot.dur || this._shotBoat !== boat.type || this.shot.party) this._newShot(boat, path);
    const s = this.shot;
    s.t += dt;
    const fx = Math.sin(boat.heading), fz = Math.cos(boat.heading);
    const rx = fz, rz = -fx;
    // every shot's distances/heights grow with the boat, so big boats are framed from outside
    // (and a plane in the air from further off still, to see where it's going)
    const m = shotScale(boat) * (boat.noWalls ? 2.6 : 1);
    let tx, ty, tz, lx = boat.x, ly = 0.8 * m, lz = boat.z, k = Math.min(1, dt * 2);
    let sideOff = 7 * m;
    const dm = Math.min(m, 7 * (boat.noWalls ? 2.6 : 1));
    // flying, on its foils or up a beach: every shot is framed from where the
    // boat is, not from the water (or it'd be looking at an empty lagoon)
    const up = boat.lift || 0;
    if (s.type === 'side' && !boat.noWalls) {
      while (sideOff > 2 * m && sdfWorld(boat.x + rx * sideOff * s.side, boat.z + rz * sideOff * s.side) < 0.8) sideOff -= m;
      if (sideOff < 4.5 * m) s.type = 'low'; // canal too narrow for a side shot
    }
    switch (s.type) {
      case 'side': {
        const off = sideOff;
        tx = boat.x + rx * off * s.side + fx * 1.5 * m; tz = boat.z + rz * off * s.side + fz * 1.5 * m; ty = 1.3 * m;
        break;
      }
      case 'drone':
        // above the skyline (canal fronts reach ~32 m), looking down the canal to the horizon
        // (the distances stop growing past barge size: from further back the liner would sit in the haze)
        tx = boat.x - fx * (34 + s.t) * dm + rx * s.side * 6; tz = boat.z - fz * (34 + s.t) * dm + rz * s.side * 6; ty = 44 + s.t * 0.8 + 3 * (m - 1);
        lx = boat.x + fx * 70 * dm; lz = boat.z + fz * 70 * dm; ly = 4;
        k = Math.min(1, dt * 1.2);
        break;
      case 'fixed':
        tx = s.x; ty = s.y; tz = s.z; k = 1;
        if (Math.hypot(boat.x - s.x, boat.z - s.z) > (s.lim || 60 * m) || ((boat.x - s.x) * fx + (boat.z - s.z) * fz > 25 * m)) s.t = s.dur + 1;
        break;
      case 'front':
        tx = boat.x + fx * 9 * m; tz = boat.z + fz * 9 * m; ty = 1.6 * m;
        if (sdfWorld(tx, tz) < 0.8) { tx = boat.x + fx * 5 * m; tz = boat.z + fz * 5 * m; ty = 3 * m; }
        lx = boat.x; lz = boat.z; ly = 1.0 * m;
        break;
      default: { // low: water-level chase (raised for big boats so it clears the hull)
        // (out past the beam of a wide ship, not tucked in against its side)
        const lo = Math.max(0.8 * m, (boat.spec?.halfBeam || 0) * 2.4);
        // (and on whichever side has water: never inside a building on the shore)
        if (!boat.noWalls && sdfWorld(boat.x - fx * 4.5 * m + rx * s.side * lo, boat.z - fz * 4.5 * m + rz * s.side * lo) < 1) s.side = -s.side;
        tx = boat.x - fx * 4.5 * m + rx * s.side * lo; tz = boat.z - fz * 4.5 * m + rz * s.side * lo; ty = 0.55 * m;
        lx = boat.x + fx * 6 * m; lz = boat.z + fz * 6 * m; ly = 0.9 * m;
        k = Math.min(1, dt * 5);
      }
    }
    if (s.type !== 'fixed') { ty += up; ly += up; }
    else ly += up;
    if (snap || s.t < dt * 1.5) k = 1;
    else if (s.type !== 'fixed') this._carry(boat, dt);
    this.pos.x += (tx - this.pos.x) * k;
    this.pos.y += (ty - this.pos.y) * k;
    this.pos.z += (tz - this.pos.z) * k;
    this.look.set(lx, ly, lz);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }
}
