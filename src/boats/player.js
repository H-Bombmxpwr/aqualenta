// The player's boat: model, sporty-but-forgiving arcade physics, boost, and
// soft collisions against quay walls (layout distance field) and obstacles.
import { TIDE } from '../environment/tide.js';
import * as THREE from 'three';

let _probe = null;
const _ray = new THREE.Raycaster();
import { MeshBuilder, col } from '../world/meshbuilder.js';
import { modelOutboard, modelSeatedDriver, modelGondolier, modelOar, modelMainsail, modelJib, modelWindex, jibStayAxis, maskGeometry, MASK_MAT } from './models.js';
import { modelTopoCargo, modelSpinnaker } from './workboats.js';
import { wind, windRel, sailDrive, boomAngle, windStrength } from '../environment/wind.js';
import { partyCrew, danceCrew } from '../easter/yachtModel.js';
import { PLAYER_BOATS } from './playerBoats.js';
import { sdfWorld, sdfNormal } from '../world/layout.js';
import { makeNavLights } from '../environment/nightLights.js';
import { modelFanProp, modelFanRudder, FAN } from './fanboat.js';
import { applyPaint, buildDecor, buildFigurehead, buildLantern, paintable, paintFor } from './paint.js';
import { finishMat } from './cosmetics.js';
import { modelLion } from '../missions/lions/models.js';
import { SUBS } from './submarine.js';
import { settings } from '../core/settings.js';
import { SEAS, seaLift } from '../physics/extras.js';

const REVERSE = 0.45;
const BOOST_THRUST = 1.6; // thrust multiplier while boosting
const BOOST_DRAG = 0.82; // drag multiplier while boosting (raises top speed)
const BOOST_DRAIN = 0.1; // meter per second: ~10 s of continuous boost
const BOOST_RECHARGE = 0.16;
const BOOST_DELAY = 0.6; // seconds before the meter starts refilling


// Gentle swell: a few directional sine waves; amplitude scales with how open the water is.
const WAVES = [
  { kx: 0.55, kz: 0.42, a: 0.55 },
  { kx: -0.31, kz: 1.05, a: 0.3 },
  { kx: 1.6, kz: -0.9, a: 0.15 },
].map((w) => ({ ...w, w: Math.sqrt(9.8 * Math.hypot(w.kx, w.kz)) }));
export function swell(x, z, t) {
  let h = 0;
  for (const w of WAVES) h += w.a * Math.sin(w.kx * x + w.kz * z - w.w * t);
  return h;
}

/** the gradient of any distance field (for a boat with its own walls) */
function normalOf(f, x, z, e = 0.25) {
  const dx = f(x + e, z) - f(x - e, z), dz = f(x, z + e) - f(x, z - e);
  const l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
}

// a carried-over speed fades fast while far over this hull's top speed, then
// eases in: excess/CARRY_TAU m/s², at least CARRY_DECEL
const CARRY_DECEL = 2.2, CARRY_TAU = 2.2;
const GRAVITY = 9.8;
// per-step handling multipliers a boat's quirk can set (see abilities.js)
const NO_MODS = { thrust: 1, boost: 1, drag: 1, latDrag: 1, turn: 1, response: 1 };

export class PlayerBoat {
  constructor(scene, material, type = 'dinghy') {
    this.scene = scene;
    this.material = material;
    this.isPlayer = true;
    this.root = new THREE.Group();
    this.tilt = new THREE.Group();
    this.root.add(this.tilt);
    scene.add(this.root);

    this.x = 0; this.z = 0; this.heading = 0;
    this.vx = 0; this.vz = 0; this.yawRate = 0;
    this.throttle = 0; this.steer = 0; this.rpm = 0;
    this.pitch = 0; this.roll = 0; this.heave = 0;
    this.pitchVel = 0; this.rollVel = 0; this.accel = 0; this.prevVf = 0;
    this.sea = 0.2; // 0 sheltered canal .. 1 open lagoon (set by the game)
    this.chop = 0; // 0 calm .. 1 storm-tossed (set by the game from the weather)
    this.boostLatch = false;
    this.bump = 0; // last impact strength, consumed by audio/camera
    this.time = 0;
    this.boost = 1; // meter 0..1
    this.boosting = false;
    this.boostIdle = 0;
    this.mods = NO_MODS;
    this.air = 0; this.airVel = 0; // height of a hop off the water
    this.hitHeat = 0; // recent wall hits, fading: damps the next bounce so you can't ping-pong down a narrow canal
    this.tumble = 0; // 0..1 after a hard knock: the helm loses its grip and the hull spins, skids and rocks free
    this.setType(type);
  }

  /** keepMomentum: carry the current speed over (drag then settles it to the new boat's pace) */
  setType(type, keepMomentum = false) {
    this.type = PLAYER_BOATS[type] ? type : 'dinghy';
    this.spec = PLAYER_BOATS[this.type];
    for (const m of [...this.tilt.children]) {
      this.tilt.remove(m);
      m.traverse((o) => o.geometry && !o.userData.shared && o.geometry.dispose()); // parts may be groups (sail pivots)
    }
    const hb = new MeshBuilder(false);
    applyPaint(hb, this.type);
    const info = this.spec.model(hb);
    if (this.spec.hidden) info.hideDriver = true; // (the hidden boats bring their own people: no customisable driver)
    hb.remap = null;
    const sc = this.spec.scale || 1;
    this.tilt.scale.setScalar(sc);
    if (!keepMomentum) {
      this.throttle = 0;
      this.vx = this.vz = this.yawRate = 0;
    }
    // speed carried over from a faster boat bleeds off gently (see step)
    this.carry = keepMomentum;
    this.mods = NO_MODS;
    this.air = this.airVel = 0;
    this.tumble = 0;
    this.hitHeat = 0;
    // the special boats (see hydrofoil.js, duckboat.js, seaplane.js): height above
    // the water (foils, dry land, flight), their own walls, or none at all
    this.lift = 0;
    this.wallSdf = null;
    this.noWalls = false;
    this.fixedAttitude = false;
    const { thrust: T, quadDrag: q, linDrag: l } = this.spec;
    this.vTop = (-l + Math.sqrt(l * l + 4 * q * T)) / (2 * q);
    this.pitch = this.roll = this.pitchVel = this.rollVel = 0;
    const hull = new THREE.Mesh(hb.build(), paintable(this.type) ? finishMat(paintFor(this.type).finish, this.material) : this.material);
    this.hullGeo = hull.geometry; // (the searchlight finds the stem head on it)
    hull.castShadow = hull.receiveShadow = true;
    this.tilt.add(hull);
    // water mask: an invisible cap inside the hull so the water plane never
    // shows through the bottom of the boat (whatever the pitch/heave)
    const mg = maskGeometry(hb);
    if (mg) { const m = new THREE.Mesh(mg, MASK_MAT); m.renderOrder = 1; this.tilt.add(m); }

    const mb = new MeshBuilder(false);
    modelOutboard(mb);
    this.motor = new THREE.Mesh(mb.build(), this.material);
    this.motor.castShadow = true;
    this.motor.scale.setScalar(info.motorScale || 1);
    this.motor.position.set(0, info.gunwale - 0.12, info.sternZ);
    this.motor.visible = !info.noOutboard;
    this.tilt.add(this.motor);
    // twin outboards on the fastest boats
    this.motor2 = null;
    if (info.twin) {
      this.motor.position.x = -info.twin;
      this.motor2 = this.motor.clone();
      this.motor2.position.x = info.twin;
      this.tilt.add(this.motor2);
    }

    const db = new MeshBuilder(false);
    if (info.gondolier) modelGondolier(db);
    else modelSeatedDriver(db, settings.skipper);
    this.driver = new THREE.Mesh(db.build(), this.material);
    this.oar = null;
    if (info.gondolier) {
      const ob = new MeshBuilder(false);
      modelOar(ob);
      this.oar = new THREE.Mesh(ob.build(), this.material);
      this.oar.position.set(-0.15, 1.3, -3.75);
      this.tilt.add(this.oar);
      this.stroke = 0;
    }
    // the yacht's party: performers and guests dancing on deck
    this.crew = info.partyCrew ? partyCrew(this.material) : null;
    this.partyFocus = info.partyFocus || null;
    this.roofFocus = info.roofFocus || null;
    if (this.crew) this.tilt.add(this.crew);
    // what moves aboard, with a mind of its own (the lifeboat's tiger, the steamboat's captain and wheels: easter/)
    this.parts = info.parts ? info.parts(this.material) : null;
    if (this.parts) this.tilt.add(this.parts);
    // sail rig: boom + mainsail and jib on their own pivots, plus a masthead pennant
    this.main = this.jib = this.windex = null;
    if (info.sail) {
      const part = (fn) => { const g = new MeshBuilder(false); fn(g); const m = new THREE.Mesh(g.build(), this.material); m.castShadow = true; return m; };
      const pivot = (m, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); g.add(m); this.tilt.add(g); return g; };
      this.main = pivot(part(modelMainsail), 0, info.deckY, info.mastZ);
      const stayLen = info.bowZ - info.mastZ, stayH = info.deckY + 7.25 - info.bowY;
      this.jib = pivot(part((g) => modelJib(g, stayLen, stayH)), 0, info.bowY, info.bowZ);
      this.jibAxis = new THREE.Vector3(...jibStayAxis(stayLen, stayH));
      this.windex = pivot(part(modelWindex), 0, info.deckY + 9.25, info.mastZ);
      this.boom = 0.5;
      this.sailEff = 1;
      // spinnaker (the sailboat's boost): flies forward of the mast, hidden until hoisted
      this.spinnaker = pivot(part((g) => modelSpinnaker(g, info.bowZ - info.mastZ, 1)), 0, info.deckY, info.mastZ);
      this.spinnaker.visible = false;
      this.spinnaker.scale.setScalar(0.01);
    } else this.spinnaker = null;
    // the topo's hold: cargo is its own part so it can be unloaded and loaded again
    this.cargo = null;
    if (this.spec.cargo) {
      const cb = new MeshBuilder(false);
      modelTopoCargo(cb);
      this.cargo = new THREE.Mesh(cb.build(), this.material);
      this.cargo.castShadow = true;
      this.tilt.add(this.cargo);
    }
    // the fan boat's propeller (with a blur disc at speed) and its three air rudders
    this.prop = this.propDisc = null;
    this.rudders = [];
    if (info.fan) {
      const pb = new MeshBuilder(false);
      modelFanProp(pb);
      this.prop = new THREE.Mesh(pb.build(), this.material);
      this.prop.castShadow = true;
      this.prop.position.set(...FAN.hub);
      this.tilt.add(this.prop);
      this.propDisc = new THREE.Mesh(new THREE.CircleGeometry(FAN.R, 28), new THREE.MeshBasicMaterial({ color: 0xcfc6b0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
      this.propDisc.position.set(FAN.hub[0], FAN.hub[1], FAN.hub[2] + 0.01);
      this.tilt.add(this.propDisc);
      const rb = new MeshBuilder(false);
      modelFanRudder(rb);
      const rg = rb.build();
      for (const x of FAN.rudderX) {
        const r = new THREE.Mesh(rg, this.material);
        r.castShadow = true;
        r.position.set(x, FAN.hub[1], FAN.rudderZ);
        this.tilt.add(r);
        this.rudders.push(r);
      }
      this.propSpin = 0;
    }
    // your flag, your boat's name, an awning, a lantern (the boat shop)
    this.decor = buildDecor(this.type, info, this.spec.halfBeam / sc, hull.geometry, this.material, Math.max(1, Math.min(4, this.spec.length / 9)) / sc);
    if (this.decor) this.tilt.add(this.decor);
    // the gilt lion figurehead (all ten lions; toggled in the Boats panel)
    if (settings.figurehead && !this.spec.noFigurehead && !this.spec.hidden) { // (never on a hidden boat: they're somebody else's)
      const fig = buildFigurehead(hull.geometry, this.spec.halfBeam / sc, this.material, modelLion, settings.figurehead === 'silver' || settings.figurehead === 'gold' ? settings.figurehead : 'bronze');
      const at = this.spec.figurehead && this.spec.figurehead.at;
      if (at) {
        // (a boat with no stem says where its lion goes, in model units)
        const s = this.spec.figurehead.s, bb = fig.geometry.boundingBox;
        fig.scale.setScalar(s);
        fig.position.set(at[0], at[1] - bb.min.y * s, at[2]);
        fig.userData.zBack = fig.position.z + bb.min.z * s;
        fig.userData.yTop = fig.position.y + bb.max.y * s;
      }
      this.tilt.add(fig);
    }
    this.info = info;
    if (this.spec.glow) this.tilt.add(this.spec.glow()); // the liner's lit windows
    // navigation lights, shown from dusk (see setNight)
    this.nav = makeNavLights({ length: this.spec.length, halfBeam: this.spec.halfBeam, scale: sc, deckY: info.deckY ?? info.gunwale ?? 0.6, sternLight: info.sternLight, sideLights: info.sideLights });
    this.setNight(!!this.navOn);
    this.tilt.add(this.nav);
    // the lion lantern in place of the white stern light, if you've earned it (not on the fliers, the subs or a hidden boat)
    if (settings.lionLantern && paintable(this.type) && !this.spec.hidden && !this.spec.noFigurehead && !info.noNavLights && !SUBS[this.type]) {
      const { at, deck, light } = this.nav.userData.stern;
      for (const l of light) l.visible = false;
      this.tilt.add(buildLantern(at, deck, Math.max(1, Math.min(4, this.spec.length / 9)) / sc, this.material, modelLion));
    }
    // people stay life-size on slightly scaled small boats (not on the 8x barge)
    const people = sc > 0.6 && sc < 1.6 ? 1 / sc : 1;
    this.driver.scale.setScalar(people);
    this.driver.castShadow = true;
    this.driver.position.set(info.driver[0], info.driver[1] + (info.standing ? 0.45 : 0), info.driver[2]);
    this.driver.visible = !info.hideDriver; // helms inside a cabin
    this.tilt.add(this.driver);
    // a taxi passenger seat: opposite side from the driver, a little forward
    const pb = new MeshBuilder(false);
    modelSeatedDriver(pb, { shirt: '#f2c230', hat: false }); // (the fare: the same yellow as on the quay)
    this.passenger = new THREE.Mesh(pb.build(), this.material);
    this.passenger.castShadow = true;
    this.passenger.scale.setScalar(people);
    const pp = info.passenger || [-info.driver[0] * 0.9 || 0.25, info.driver[1], info.driver[2] + Math.max(0.9, this.spec.length * 0.22 / sc)];
    this.passenger.position.set(...pp);
    this.passenger.visible = !!this.hasPassenger;
    this.tilt.add(this.passenger);
    // nobody hovers: whoever sits gets a seat down to the deck under them, and
    // whoever stands is lowered onto it (the models' own seats don't always line up)
    if (!info.gondolier && !info.hideDriver) this._settle(this.driver, hull.geometry, !!info.standing, people);
    this.passengerSeat = null;
    this._settle(this.passenger, hull.geometry, false, people);
    // cockpit eye point (model space; tilt's scale is applied by headWorld)
    this.headLocal = info.eye
      ? new THREE.Vector3(...info.eye)
      : new THREE.Vector3(info.driver[0], this.driver.position.y + 0.98, info.driver[2] + 0.12);
  }

  /** nav lights on (dusk and night) or off */
  setNight(on) {
    this.navOn = on;
    if (this.nav) this.nav.visible = on && !this.info.noNavLights; // (the helicopter carries its own aircraft lights: seaHeli.js)
  }

  setPassenger(on) {
    this.hasPassenger = on;
    if (this.passenger) this.passenger.visible = on;
    if (this.passengerSeat) this.passengerSeat.visible = on;
  }

  /** rebuild your skipper after a change of look (Boats › Skipper) */
  restyleDriver() {
    if (this.info.gondolier || !this.driver) return;
    const db = new MeshBuilder(false);
    modelSeatedDriver(db, settings.skipper);
    this.driver.geometry.dispose();
    this.driver.geometry = db.build();
  }

  /** what's below (x, y, z) in the hull, in model space: the distance down, or null */
  _below(geo, x, y, z) {
    const m = _probe || (_probe = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
    m.geometry = geo;
    _ray.set(new THREE.Vector3(x, y, z), new THREE.Vector3(0, -1, 0));
    _ray.far = 4;
    const h = _ray.intersectObject(m, false);
    return h.length ? h[0].distance : null;
  }

  _settle(who, geo, standing, k) {
    const P = who.position;
    const gap = this._below(geo, P.x, P.y + 0.05, P.z);
    if (gap == null) return;
    const drop = gap - 0.05;
    if (standing) {
      // the feet (0.38 below the hips) onto the deck
      const off = drop - 0.38 * k;
      if (off > 0.05) P.y -= off;
      return;
    }
    if (drop < 0.08) return; // already sat on something
    const b = new MeshBuilder(false);
    const up = col('#3a2f28'), cushion = col('#8e1f24');
    b.box(-0.12, -drop, -0.12, 0.12, -0.08, 0.1, up); // the pedestal
    b.box(-0.22, -0.08, -0.2, 0.22, 0, 0.16, cushion); // the seat
    const seat = new THREE.Mesh(b.build(), this.material);
    seat.castShadow = true;
    seat.scale.setScalar(k);
    seat.position.copy(P);
    // (an empty seat stays: it's part of the boat)
    this.tilt.add(seat);
    if (who === this.passenger) { this.passengerSeat = seat; seat.visible = !!this.hasPassenger; } // (only with someone in it)
  }

  place(x, z, heading) {
    this.x = x; this.z = z; this.heading = heading;
    this.vx = this.vz = this.yawRate = 0;
  }

  get speed() {
    return Math.hypot(this.vx, this.vz);
  }
  get forwardSpeed() {
    return this.vx * Math.sin(this.heading) + this.vz * Math.cos(this.heading);
  }
  get L() {
    return this.spec.length;
  }
  get beam() {
    return this.spec.halfBeam * 2;
  }

  // ---- as a physics body (see physics/collide.js) ----
  /** kg: the topo's full hold nearly doubles it */
  get mass() {
    return this.spec.mass * (this.loaded ? 1.8 : 1);
  }
  get inertia() {
    return this.spec.inertia * (this.loaded ? 1.8 : 1);
  }
  get radius() {
    return this.spec.halfBeam;
  }
  get segHalf() {
    return Math.max(0, this.spec.length / 2 - this.spec.halfBeam);
  }
  get e() {
    return this.mods.bounce ?? this.spec.bounce ?? 0.25;
  }

  /** knocked by another boat or a pole: dv = our change of speed (m/s) */
  onImpact(nx, nz, dv, along, other, closing) {
    this._knock(nx, nz, dv, along, 0);
    // what you hear and feel: our own jolt, plus some of the crunch when we hit something lighter
    const mo = other.mass < Infinity ? other.mass : this.mass;
    const hit = dv * 0.7 + closing * 0.3 * Math.min(1, mo / this.mass) ** 0.25;
    if (hit > this.bump) {
      this.bump = hit;
      this.bumpNormal = [nx, nz];
    }
  }

  /** driven by the wind: a sailing boat, with its masts in the air (the black galleon can roll them under) */
  get sailing() { return !!this.spec.sail && (this.flip || 0) < Math.PI / 2; }

  /** rad/s it turns at with the helm hard over, going vf m/s */
  helm(vf = this.forwardSpeed) {
    const sp = this.spec;
    // an outboard works with thrust even at low speed; air rudders (the fan boat) only work in the propeller's blast:
    // the throttle steers, and with it closed there's next to nothing to turn with
    const authority = sp.airRudder
      ? 0.22 + 1.05 * Math.min(1, Math.abs(this.throttle) * 1.15 + (this.boosting ? 0.25 : 0)) + 0.18 * Math.min(1, Math.abs(vf) / 8)
      : 0.35 + 0.85 * Math.min(1, Math.abs(vf) / 3.5) + 0.35 * Math.abs(this.throttle);
    return authority * (1 - (sp.speedDamp ?? 0.35) * Math.min(1, Math.max(0, vf - 6) / 10)) * sp.turn;
  }

  step(dt, input) {
    const sp = this.spec;
    this.time += dt;
    // spool up quickly when pushed, drop back to idle as soon as it's released
    const tRate = (Math.abs(input.throttle) > Math.abs(this.throttle) ? 4 : 7) * (sp.spool || 1);
    this.throttle += (input.throttle - this.throttle) * Math.min(1, dt * tRate);
    this.steer += (input.steer - this.steer) * Math.min(1, dt * 6);

    // boost meter
    // boost runs continuously while held; once the meter empties it stays off
    // until the button is released (no on/off pulsing)
    const held = !!input.boost;
    if (!held) this.boostLatch = false;
    const wantBoost = held && this.throttle > 0.1 && !this.boostLatch;
    if (wantBoost && this.boost > (this.boosting ? 0 : 0.06)) {
      this.boosting = true;
      if (!this.unlimitedBoost) this.boost = Math.max(0, this.boost - BOOST_DRAIN * dt); // only trials ration boost
      this.boostIdle = 0;
      if (this.boost <= 0) this.boostLatch = true;
    } else {
      this.boosting = false;
      this.boostIdle += dt;
      if (this.boostIdle > BOOST_DELAY) this.boost = Math.min(1, this.boost + BOOST_RECHARGE * dt);
    }
    const md = this.mods;
    // boost's extra push fades while you keep hitting walls, so it can't fire you from one side of a narrow canal to the other
    const bt = (this.boosting ? 1 + (BOOST_THRUST * md.boost - 1) / (1 + 2 * this.hitHeat) : 1) * md.thrust;
    const bd = (this.boosting ? BOOST_DRAG : 1) * md.drag;

    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const rx = fz, rz = -fx; // local +x
    let vf = this.vx * fx + this.vz * fz;
    let vl = this.vx * rx + this.vz * rz;

    // sails only drive across the wind; head to wind ("in irons") you barely move
    // ...and stronger wind drives harder (a gale roughly doubles the top speed of a calm)
    const sailing = this.sailing;
    const drive = sailing ? (this.sailEff = sailDrive(this.heading)) * windStrength() ** 1.3 * (sp.sailCatch || 1) : 1;
    const thrust = this.throttle >= 0 ? this.throttle * sp.thrust * bt * drive : this.throttle * sp.thrust * (sp.reverse || REVERSE);
    const vf0 = vf;
    vf += (thrust - sp.quadDrag * bd * vf * Math.abs(vf) - sp.linDrag * vf) * dt;
    // switched from a faster boat: shed the extra speed over a few seconds
    // instead of this hull's drag killing it at once (reverse still brakes hard)
    if (this.carry) {
      const excess = vf0 - this.vTop;
      if (excess > 0.1 && this.throttle >= 0) vf = Math.max(vf, vf0 - Math.max(CARRY_DECEL, excess / CARRY_TAU) * dt);
      else this.carry = false;
    }
    // the wind pushes a sailboat downwind, sheet in or out, and makes it slip sideways
    if (sailing) {
      const k = windStrength(), push = k * k * (sp.windage ?? 1);
      const tx = -Math.sin(wind.from), tz = -Math.cos(wind.from); // direction the wind blows toward
      vf += (tx * fx + tz * fz) * 0.3 * push * dt;
      vl += (tx * rx + tz * rz) * 0.9 * push * dt;
    }
    vl -= vl * Math.min(1, sp.latDrag * md.latDrag * (1 - 0.75 * this.tumble / (1 + 2 * this.hitHeat)) * dt); // (a knocked hull skids, unless it keeps hitting things)
    // rough water (storms): gusts and cross-seas shove you about, and each wave
    // you pound into takes speed off; small boats get the worst of it
    const riding = (this.lift || 0) > 0.6; // (up on foils, or flying: clear of the waves)
    if (this.chop > 0.02) {
      const k = this.chop * Math.min(1.3, 6 / sp.length) * (sp.heavy ? 0.1 : 1) * (riding ? 0.25 : 1);
      const t = this.time;
      this.yawRate += Math.sin(t * 0.9 + 1.3) * Math.sin(t * 0.37) * 0.55 * k * dt;
      vl += Math.sin(t * 1.3 + 4) * Math.sin(t * 0.53 + 2) * 1.3 * k * dt;
      vf -= vf * 0.07 * k * Math.min(1, Math.abs(vf) / 8) * dt;
    }
    if (this.slamLoss) { vf *= 1 - this.slamLoss; this.slamLoss = 0; } // (the last wave's knock: see the slam below)
    // heavy hulls slow down when you come off the throttle
    if (sp.coastDrag && this.throttle < 0.1) vf -= vf * sp.coastDrag * (1 - Math.max(0, this.throttle) * 10) * dt;

    // right input = turn right
    // backing up, the stern leads, so the helm turns the other way (as a car's does), but only when you mean
    // to: knocked backwards off a wall with the throttle still open, left stays left. And it eases over rather
    // than snapping, so the helm never jerks the other way mid-turn
    const backing = !sp.airRudder && vf < -0.3 && this.throttle < -0.05;
    this.revBlend = (this.revBlend ?? 1) + ((backing ? -1 : 1) - (this.revBlend ?? 1)) * Math.min(1, dt * 4);
    const dir = this.revBlend;
    const targetYaw = -this.steer * this.helm(vf) * dir * md.turn;
    this.hitHeat = Math.max(0, this.hitHeat - dt * 0.45); // (fades over ~2 s: long enough that a boosted boat crossing a canal is still "back to back")
    // knocked silly: the helm barely holds the spin, which the water slows down by itself
    const tum = this.tumble;
    // ...but not while you keep hitting things: then the helm comes back, so you can steer out of a narrow canal's ping-pong
    this.yawRate += (targetYaw - this.yawRate) * Math.min(1, dt * sp.response * md.response * (1 - (0.92 * tum) / (1 + 2 * this.hitHeat)));
    if (tum > 0) {
      this.yawRate -= this.yawRate * Math.min(1, dt * 0.7);
      this.tumble = Math.max(0, tum - dt * 0.75);
    }
    this.yawRate = Math.max(-3.2, Math.min(3.2, this.yawRate));
    this.heading += this.yawRate * dt;

    const nfx = Math.sin(this.heading), nfz = Math.cos(this.heading);
    const nrx = nfz, nrz = -nfx;
    if (sp.slide) {
      // nothing under the water: the hull swings but the boat keeps going where
      // it was going (the speed is kept in the world, not turned with the hull)
      const wx = fx * vf + rx * vl, wz = fz * vf + rz * vl;
      vf = wx * nfx + wz * nfz;
      vl = wx * nrx + wz * nrz;
      // ...then glides round: some of the sideways speed bends into the new heading
      const g = vl * Math.min(1, sp.slide.glide * dt);
      vl -= g;
      if (vf > 0) vf += Math.abs(g) * sp.slide.keep;
      // the flat bottom digs in the more it goes sideways, so a spin dies away
      const slip = Math.abs(vl) / (Math.abs(vf) + Math.abs(vl) + 0.5);
      vl -= vl * Math.min(1, sp.slide.grip * slip * slip * dt);
    } else {
      // carving: some forward speed slides sideways in hard turns
      vl += this.yawRate * vf * (sp.carve ?? 0.1) * dt;
    }
    this.vl = vl;
    this.slip = Math.atan2(Math.abs(vl), Math.max(0.5, Math.abs(vf)));
    this.vx = nfx * vf + nrx * vl;
    this.vz = nfz * vf + nrz * vl;
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    this._collide();

    // engine rpm for audio: idle .15, rises with throttle, load and boost
    const targetRpm = 0.15 + 0.62 * Math.abs(this.throttle) + 0.13 * Math.min(1, Math.abs(vf) / 12) + (this.boosting ? 0.18 : 0);
    this.rpm += (targetRpm - this.rpm) * Math.min(1, dt * 2.8);

    this._attitude(dt, vf, vl);
    // airborne after a hop: fall back and land with a splash of pitch
    if (this.air > 0 || this.airVel > 0) {
      // (the dinghy's rubber hull hangs in the air: two-thirds gravity, so the same launch goes 50% higher and stays
      // up 50% longer)
      this.airVel -= GRAVITY * (this.type === 'dinghy' ? 2 / 3 : 1) * dt;
      this.air += this.airVel * dt;
      if (this.air <= 0) {
        this.pitchVel += Math.min(0.6, -this.airVel * 0.12);
        this.landed = -this.airVel;
        this.air = this.airVel = 0;
      }
    }
  }

  /** launch off the water at v m/s (no double jumps) */
  hop(v) {
    if (this.air > 0.05) return false;
    this.airVel = v;
    this.air = 0.001;
    this.pitchVel -= v * 0.12;
    return true;
  }

  // Hull attitude as two damped springs (pitch, roll) plus heave:
  // - bow rises through the planing hump, then settles to a running trim
  // - accelerating squats the stern (bow up), backing off/braking dips the bow
  // - planing hulls bank into turns; at low speed they lean out slightly
  // - swell sampled at bow/stern/sides rocks the boat, more in open water
  // - impacts kick the springs (see _resolve)
  _attitude(dt, vf, vl) {
    const sp = this.spec;
    // a special boat setting its own attitude (the seaplane in the air): leave it be
    if (this.fixedAttitude) { this.prevVf = vf; this.pitchVel = this.rollVel = 0; this.heave = 0; return; }
    const s = Math.abs(vf);
    const t = this.time;
    // filtered longitudinal acceleration
    const a = (vf - this.prevVf) / Math.max(1e-4, dt);
    this.prevVf = vf;
    this.accel += (a - this.accel) * Math.min(1, dt * 4);

    const plane = Math.min(1, Math.max(0, (s - 3) / 5)); // 0 displacement .. 1 planing
    const hump = Math.exp(-((s - 5.5) ** 2) / 6) * 0.075;
    const run = 0.03 * plane;
    let pitchT = -sp.trim * (hump + run + (this.boosting ? 0.035 : 0));
    pitchT -= sp.trim * Math.max(-0.07, Math.min(0.09, this.accel * 0.014));
    // swell (rougher in a storm), and at speed in a storm the bow slams into the waves
    const amp = (0.035 + 0.26 * this.sea) * (1 + 2.4 * (this.chop || 0));
    this._slamT = (this._slamT || 0) - dt;
    const riding = (this.lift || 0) > 0.6; // (up on foils or flying: no waves to slam into)
    if (this.chop > 0.2 && s > 6 && this._slamT <= 0 && !sp.heavy && !riding) {
      // every 1-3 s or so in a full storm (sparser in a lighter one), a touch more often the faster you go
      this._slamT = (1.3 + Math.random() * 1.6) / (0.7 + 0.3 * Math.min(1, this.chop)) - Math.min(0.4, s * 0.012);
      const k = this.chop * Math.min(1.3, 6 / sp.length);
      // the wave's face throws the bow up (pitch is bow-down positive) and knocks speed off at once; the bow
      // then drops back down the far side on the pitch spring. (It used to kick bow-down with no loss of
      // speed: the boat seemed to lurch forward into every wave.)
      this.pitchVel -= 0.3 + k * Math.min(1.2, s * 0.07);
      this.slamLoss = Math.min(0.05, 0.012 + k * 0.025 * Math.min(1, s / 12)); // (applied to the speed below)
      this.rollVel += (Math.random() - 0.5) * k * 1.2;
      this.slam = k * Math.min(1, s / 12); // for the spray and the camera
    }
    const hl = sp.length * 0.42, hb = sp.halfBeam;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading), rx = fz, rz = -fx;
    const hBow = swell(this.x + fx * hl, this.z + fz * hl, t) * amp;
    const hSt = swell(this.x - fx * hl, this.z - fz * hl, t) * amp;
    const hL = swell(this.x + rx * hb, this.z + rz * hb, t) * amp;
    const hR = swell(this.x - rx * hb, this.z - rz * hb, t) * amp;
    // a raised sea (a big wave rolling through: physics/extras.js), ridden in full by every hull, however heavy
    let lift = 0, liftRoll = 0;
    if (SEAS.length) {
      const eB = seaLift(this.x + fx * hl, this.z + fz * hl), eS = seaLift(this.x - fx * hl, this.z - fz * hl);
      const eL = seaLift(this.x + rx * hb, this.z + rz * hb), eR = seaLift(this.x - rx * hb, this.z - rz * hb);
      pitchT -= Math.atan2(eB - eS, hl * 2);
      liftRoll = Math.atan2(eL - eR, hb * 2);
      lift = (eB + eS + eL + eR) * 0.25;
    }
    pitchT -= Math.atan2(hBow - hSt, hl * 2) * (1 - 0.5 * plane); // planing skims over the chop
    // turns: centripetal acceleration, inward when planing, slightly outward when slow
    const aLat = this.yawRate * vf;
    const lean = -0.3 + 1.3 * plane;
    let rollT = -sp.bank * Math.max(-0.32, Math.min(0.32, aLat * 0.021 * lean));
    rollT += Math.max(-0.06, Math.min(0.06, vl * 0.03)); // side-slip trips the chine
    rollT -= 0.012 * this.throttle * (1 - plane); // prop torque at low speed
    rollT += Math.atan2(hL - hR, hb * 2) * 0.8 + liftRoll;
    // the wind heels a sailboat away from it, hardest close-hauled with the sheet in
    let heel = 0;
    if (this.sailing) {
      const w = windRel(this.heading);
      heel = Math.sign(w) * 0.26 * windStrength() * Math.max(0, this.throttle) * Math.sin(Math.abs(w)) * Math.min(1, this.sailEff + 0.35);
      if (!sp.heavy) rollT += heel;
    }

    // some hulls barely answer the swell and the helm (the duck boat)
    if (sp.calm) { pitchT *= sp.calm; rollT *= sp.calm; }
    if (sp.heavy) {
      // a 104 m steel hull: no springing or bouncing, it just eases slowly into a
      // slight squat, list or swell angle and stays there
      const k = Math.min(1, dt * 0.5);
      this.pitch += (pitchT * 0.25 - this.pitch) * k;
      this.roll += (rollT * 0.25 + heel * (sp.heel || 0) - this.roll) * k; // (heel: tall masts lean a big ship too)
      this.pitchVel = this.rollVel = 0;
      this.heave += ((hBow + hSt + hL + hR) * 0.25 * 0.3 + lift - this.heave) * Math.min(1, dt * (lift ? 3 : 0.8));
      this.buzz = 0;
      return;
    }
    const wp = 2 * Math.PI * sp.pitchHz, wr = 2 * Math.PI * sp.rollHz, z = sp.damp * (1 - 0.45 * this.tumble);
    this.pitchVel += (wp * wp * (pitchT - this.pitch) - 2 * z * wp * this.pitchVel) * dt;
    this.rollVel += (wr * wr * (rollT - this.roll) - 2 * z * wr * this.rollVel) * dt;
    this.pitch += this.pitchVel * dt;
    this.roll += this.rollVel * dt;
    this.pitch = Math.max(-0.3, Math.min(0.2, this.pitch));
    const rl = 0.4 + 0.25 * this.tumble;
    this.roll = Math.max(-rl, Math.min(rl, this.roll));

    // heave: ride the swell, lift a little when planing, buzz at speed
    const heaveT = (hBow + hSt + hL + hR) * 0.25 + lift + 0.05 * plane * sp.trim;
    this.heave += (heaveT - this.heave) * Math.min(1, dt * 5);
    this.buzz = s > 7 ? Math.sin(t * 23) * 0.003 * Math.min(2, s / 10) : 0;
  }

  // quay walls and island shores (boats and poles: physics/collide.js)
  _collide() {
    if (this.noWalls) { this.wallPen = 0; return; }
    const sdf = this.wallSdf || sdfWorld;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const rx = fz, rz = -fx;
    const margin = 0.05;
    this.wallPen = 0; // deepest a hull point sat in a wall this step (stuck detection)
    this._kHit = null; // the hardest contact this step: the hull reacts to that one, once
    for (let iter = 0; iter < 2; iter++) {
      for (const [lx, lz] of this.spec.hull) {
        const px = this.x + rx * lx + fx * lz, pz = this.z + rz * lx + fz * lz;
        const d = sdf(px, pz);
        if (d < margin) {
          const [nx, nz] = this.wallSdf ? normalOf(sdf, px, pz) : sdfNormal(px, pz);
          if (iter === 0) this.wallPen = Math.max(this.wallPen, margin - d);
          this._resolve(nx, nz, margin - d, lx, lz);
        }
      }
    }
    if (this._kHit) {
      this._knock(...this._kHit);
      if (this._kHit[2] > 1) this.hitHeat = Math.min(2, this.hitHeat + 0.4 + 0.12 * this._kHit[2]); // (a hard hit counts for more)
    }
    this.yawRate = Math.max(-3.2, Math.min(3.2, this.yawRate));
  }

  // A wall is an immovable body: the hit is an impulse at the hull point that touched, so a bow clipping a
  // quay swings the boat round about its middle, a square hit stops it dead, and a glancing one scrapes along
  // and keeps most of its speed. Hard, fast hits go a little rag-doll (see _knock).
  _resolve(nx, nz, pen, lx, lz) {
    this.x += nx * pen;
    this.z += nz * pen;
    const sp = this.spec;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading), rx = fz, rz = -fx;
    const cx = rx * lx + fx * lz, cz = rz * lx + fz * lz; // the contact, from the centre
    const pvx = this.vx + this.yawRate * cz, pvz = this.vz - this.yawRate * cx; // how fast that point moves
    const vn = pvx * nx + pvz * nz;
    if (vn >= 0) return;
    const hit = -vn, m = this.mass, I = this.inertia;
    // quirks: rubber fenders bounce back; faster hits bounce a touch more than gentle ones; a slow push just stops
    const e0 = this.mods.bounce ?? sp.bounce ?? 0.25;
    // ...and a hit straight after another hardly bounces at all, so the walls of a narrow canal can't bat you back and forth
    const e = hit < 0.5 ? 0 : Math.min(0.8, e0 + 0.15 * Math.max(0, Math.min(1, (hit - 4) / 8))) / (1 + 2.5 * this.hitHeat);
    const cn = cz * nx - cx * nz;
    const j = ((1 + e) * hit) / (1 / m + (cn * cn) / I);
    // a hit soon after another swings the boat round far less: that swing is what aims it at the far wall
    const spinK = 1 / (1 + 1.5 * this.hitHeat);
    this.vx += (j * nx) / m;
    this.vz += (j * nz) / m;
    this.yawRate += ((cn * j) / I) * spinK;
    // friction along the wall: a scrape slows the contact point, never reverses it
    let tx = pvx + hit * nx, tz = pvz + hit * nz;
    const tl = Math.hypot(tx, tz);
    if (tl > 1e-3) {
      tx /= tl; tz /= tl;
      const ct = cz * tx - cx * tz;
      const jt = Math.min(0.22 * j, tl / (1 / m + (ct * ct) / I));
      this.vx -= (jt * tx) / m;
      this.vz -= (jt * tz) / m;
      this.yawRate -= ((ct * jt) / I) * spinK;
    }
    // what a hard hit costs on top (the runabout's quirk), scaled down for little knocks
    const keep = this.mods.keep ?? sp.bumpKeep ?? 0.94, lose = Math.pow(keep, Math.min(1, hit / 3));
    this.vx *= lose;
    this.vz *= lose;
    if (!this._kHit || hit > this._kHit[2]) this._kHit = [nx, nz, hit, lz, cn / Math.max(1, this.spec.length * 0.25)];
    if (hit > this.bump) {
      this.bump = hit;
      this.bumpNormal = [nx, nz];
    }
  }

  // the hull's reaction to a knock of `hit` m/s: rock away from it, and past ~5 m/s go rag-doll: the
  // helm lets go for a moment, the boat spins and skids on, rolls hard and, on a big one, hops clear
  _knock(nx, nz, hit, along, spin) {
    if (this.spec.heavy) return;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const lat = nx * fz - nz * fx; // normal in the boat's local x
    const rag = Math.max(0, Math.min(1, (hit - 5) / 9));
    this.rollVel += -lat * Math.min(1.6 + 2.2 * rag, hit * 0.35);
    this.pitchVel += Math.sign(along) * Math.min(0.8 + 1.2 * rag, hit * 0.15);
    if (rag > 0 && this.hitHeat < 0.5) {
      this.tumble = Math.max(this.tumble, 0.35 + 0.65 * rag);
      // a little more swing than the impulse alone (it reads), for an off-centre hit; a square one just stops
      this.yawRate += Math.max(-1, Math.min(1, spin)) * rag * 0.9;
      if (rag > 0.25 && this.air <= 0 && this.airVel <= 0 && !this.lift) this.hop(0.8 + 2.6 * rag);
    }
  }

  updateVisual(dt) {
    // the blended pose between physics steps, when there is one (game._blend)
    const sync = this.rx !== undefined && Math.abs(this.rx - this.x) + Math.abs(this.rz - this.z) < 30;
    this.root.position.set(sync ? this.rx : this.x, TIDE.h + this.lift, sync ? this.rz : this.z);
    this.root.rotation.y = sync ? this.rh : this.heading;
    this.tilt.position.y = this.heave + 0.02 + this.air;
    this.tilt.rotation.set(this.pitch + (this.buzz || 0), 0, this.roll + (this.flip || 0), 'YXZ'); // (flip: the black galleon rolled right over)
    if (this.foundering) { // (0 .. 1: holed by the shipyard's gun, down by the stern and under: net/gunfire.js)
      const k = this.foundering, L = this.spec.length;
      this.tilt.position.y -= k * k * (2.5 + L * 0.3);
      this.tilt.rotation.x -= k * 0.5 * Math.min(1, 12 / L); this.tilt.rotation.z += k * 0.35;
    }
    if (this.crew) danceCrew(this.crew, this.time);
    if (this.parts) this.parts.userData.update(dt, this);
    if (this.decor) this.decor.userData.update(dt, this.speed);
    if (this.prop) {
      // the propeller spins up with the engine; past a point it's just a blur
      this.propSpin += dt * (6 + this.rpm * 75);
      this.prop.rotation.z = this.propSpin;
      this.propDisc.material.opacity = Math.max(0, Math.min(0.32, (this.rpm - 0.25) * 0.55));
      for (const r of this.rudders) r.rotation.y += (this.steer * 0.6 - r.rotation.y) * Math.min(1, dt * 8);
      this.driver.rotation.y = -this.steer * 0.15;
      return;
    }
    if (this.main) {
      // the boom swings out to the side away from the wind (gybing across smoothly)
      const w = windRel(this.heading);
      const target = Math.sign(w || 1) * boomAngle(this.heading, 1 - Math.max(0, this.throttle));
      this.boom += (target - this.boom) * Math.min(1, dt * 1.6);
      this.main.rotation.y = this.boom;
      // sails belly toward leeward; the jib turns about its forestay
      const side = this.boom >= 0 ? -1 : 1;
      this.main.children[0].scale.x = side;
      const jm = this.jib.children[0];
      jm.scale.x = side;
      jm.setRotationFromAxisAngle(this.jibAxis, this.boom * 0.8);
      this.windex.rotation.y = w;
    }
    if (this.oar) {
      // the gondolier leans into slow strokes; faster with throttle, a lazy drift when idle
      this.stroke += dt * (0.7 + 1.6 * Math.abs(this.throttle) + (this.boosting ? 0.8 : 0));
      let st = Math.sin(this.stroke * 2);
      // rowed by you (see rowing.js): the oar follows your strokes, a quick drive then a slow recovery
      if (this.rowAnim != null) {
        const a = this.rowAnim, shape = a < 0.3 ? a / 0.3 : 1 - (a - 0.3) / 0.7;
        st = Math.cos(Math.PI * shape);
      }
      this.driver.rotation.set(st * 0.12, -this.steer * 0.25, 0);
      this.oar.rotation.set(st * 0.25, st * 0.15 - this.steer * 0.3, 0);
      return;
    }
    // tiller swings opposite to the turn
    this.motor.rotation.y += (this.steer * 0.5 - this.motor.rotation.y) * Math.min(1, dt * 6);
    this.driver.rotation.y = this.motor.rotation.y * 0.25;
    if (this.motor2) this.motor2.rotation.y = this.motor.rotation.y;
  }

  headWorld(target) {
    return target.copy(this.headLocal).applyMatrix4(this.tilt.matrixWorld);
  }
}
