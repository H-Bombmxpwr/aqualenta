// The aircraft carrier's E, and the carrier while you're up in its fighter. E on the carrier flings a fighter off the bow
// catapult and puts you in it (jet.js); the carrier stays where it was, stopped, drawn here (game.carrierDeck.base).
// There's only ever one: E in the fighter (or a rocket plane far from any fortress) over water moves it ahead of
// you, lined up with its landing deck, to land on.
// A landing (caught by the wire) or a crash anywhere puts you back aboard it, driving the carrier again; one that's
// far away (or gone) is first moved to open water near where you came down.
import { PlayerBoat } from './player.js';
import { sdfWorld } from '../world/layout.js';
import { CARRIER, DECK_OUTLINE, carrierMovers, inPoly } from './carrierModel.js';
import { PLANES } from './jet.js';
import { CAT } from './catapult.js';

const FAR = 4000; // m: a carrier further than this from a crash is moved to you
const ROOM = 52; // m of water the carrier needs either side of its keel (the flight deck overhangs to 46)

/** open water for the whole carrier at (x, z) heading h? */
function fits(x, z, h) {
  const fx = Math.sin(h), fz = Math.cos(h);
  for (let d = -CARRIER.L / 2; d <= CARRIER.L / 2; d += 20) if (sdfWorld(x + fx * d, z + fz * d) < ROOM) return false;
  return true;
}

/** open water under the low end of the way in to the wire at (x, z), landing at heading h: the last 1.5 km of the
 *  glide slope come down below the city's towers, so none of it may be over the city */
function clearApproach(x, z, h) {
  const fx = Math.sin(h), fz = Math.cos(h);
  for (let d = 0; d <= 1500; d += 100) if (sdfWorld(x - fx * d, z - fz * d) < 8) return false;
  return true;
}

/** the parked carrier: a carrier model set where you left it, its radar turning (also the sea fortress's moored one:
 *  life/fortressLife.js) */
export class CarrierBase {
  constructor(g, x, z, h) {
    this.g = g;
    this.boat = new PlayerBoat(g.scene, g.boatMat, 'carrier');
    this.boat.isPlayer = false;
    this.movers = carrierMovers(this.boat.tilt, g.boatMat);
    this.deckY = CARRIER.deckY;
    this.moveTo(x, z, h);
  }

  moveTo(x, z, h) {
    Object.assign(this, { x, z, h });
    Object.assign(this.boat, { x, z, heading: h, vx: 0, vz: 0 });
  }

  /** local (deck) coordinates of a world point */
  local(x, z) {
    const dx = x - this.x, dz = z - this.z, c = Math.cos(this.h), s = Math.sin(this.h);
    return [dx * c - dz * s, dx * s + dz * c];
  }
  world(lx, lz) {
    const c = Math.cos(this.h), s = Math.sin(this.h);
    return [this.x + lx * c + lz * s, this.z - lx * s + lz * c];
  }

  /** where a landing jet meets the wire, and the way the landing deck points */
  touch() {
    const [x, z] = this.world(...CARRIER.touch);
    return { x, z, h: this.h + CARRIER.ang };
  }

  /** would a jet at (x, y, z) be flying into the ship: its hull, its island, or the aircraft parked on deck? */
  hits(x, y, z) {
    if (y > CARRIER.island.top + 2) return false;
    const [lx, lz] = this.local(x, z), I = CARRIER.island;
    if (lx > I.x0 - 2 && lx < I.x1 + 2 && lz > I.z0 - 2 && lz < I.z1 + 2) return true;
    if (!inPoly(lx, lz, DECK_OUTLINE)) return false;
    if (y < this.deckY - 0.5) return true;
    // parked aircraft: anywhere low over the deck but the landing strip and the catapult the jet goes off
    const [tx, tz] = CARRIER.touch, sa = Math.sin(CARRIER.ang), ca = Math.cos(CARRIER.ang);
    const off = Math.abs((lx - tx) * ca - (lz - tz) * sa);
    const cat = Math.abs(lx - CARRIER.cat.x) < 7 && lz > CARRIER.cat.z0 - 12;
    return y < this.deckY + 4 && off > 15 && !cat;
  }

  update(dt) {
    this.boat.time = (this.boat.time || 0) + dt;
    this.boat.throttle = 0; this.boat.rpm = 0.1;
    this.boat.updateVisual(dt);
    this.movers.update(dt);
  }

  dispose() {
    this.movers.dispose();
    this.g.scene.remove(this.boat.root);
    this.boat.root.traverse((o) => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); });
  }
}

/** the game's one carrier while you fly (game.carrierDeck): launching, calling it ahead, coming home */
export class CarrierDeck {
  constructor(g) {
    this.g = g;
    this.base = null;
    this.stroke = CARRIER.cat.z1 - CARRIER.cat.z0;
  }

  _put(x, z, h) {
    if (this.base) this.base.moveTo(x, z, h);
    else this.base = new CarrierBase(this.g, x, z, h);
  }

  _drop() {
    if (this.base) this.base.dispose();
    this.base = null;
  }

  /** E on the carrier: it stops where it is and you're in a jet on the bow catapult */
  launch(p) {
    const g = this.g, h = p.heading;
    this._put(p.x, p.z, h);
    g._jetLaunch = { deckY: CARRIER.deckY, heading: h };
    g.setBoat('jet');
    const [x, z] = this.base.world(CARRIER.cat.x, CARRIER.cat.z0 - CAT.BACK); // (it rolls up the last bit to the shuttle)
    p.place(x, z, h);
    p.lift = CARRIER.deckY;
    p.updateVisual(0);
    g.rig.snap(p);
    g.ui.toast('On to the catapult… E again launches at once', 2600);
  }

  /** the carrier ahead of a jet, its landing deck lined up with the way it flies (a guided landing: dead ahead on
   *  your heading, so you fly straight on to it; an automatic one, which flies its own circuit, anywhere near and any way
   *  at all if nowhere ahead will do. timeTo(touchdown pose): s to be down there; the first place that takes `quick` s at
   *  most, or the quickest found): where it went ({ D: m to the wire, left: m to the left of your way,
   *  turn: rad its deck is turned from your heading }), or null with no open water for it */
  callAhead(p, timeTo = null, quick = 0) {
    const anyWay = !!timeTo;
    // (automatic: wider and further out too, if need be, since it flies itself there)
    const sides = anyWay ? [0, 300, -300, 600, -600, 1000, -1000, 1500, -1500, 2500, -2500, 3500, -3500] : [0];
    const dists = anyWay ? [1800, 2000, 2400, 2700, 3200, 3800, 4500, 2200, 5200, 6000, 7000, 8500, 10000] : [3200, 2700, 3800, 4500, 2200, 5200, 6000];
    const ways = [0];
    if (anyWay) for (let k = 1; k < 12; k++) ways.push((k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 6));
    // every place it might come up, the least flying first (automatic: a near one across your way beats one far
    // ahead; a turn costs about what flying round it does). Guided: in the order given, dead ahead
    const tries = ways.flatMap((turn) => dists.flatMap((D) => sides.map((o) => ({ turn, D, o, far: Math.hypot(D, o * 1.5) + 900 * Math.abs(turn) }))));
    if (anyWay) tries.sort((a, b) => a.far - b.far);
    let best = null, tried = 0;
    for (const { turn, D, o } of tries) {
      const h = p.heading + turn, hs = h - CARRIER.ang, fx = Math.sin(h), fz = Math.cos(h), rx = fz, rz = -fx;
      const [tx, tz] = CARRIER.touch, c = Math.cos(hs), s = Math.sin(hs);
      // the wire D m ahead (o m to port); the ship's middle set back from it
      const wx = p.x + fx * D + rx * o, wz = p.z + fz * D + rz * o;
      const cx = wx - (tx * c + tz * s), cz = wz - (-tx * s + tz * c);
      if (!fits(cx, cz, hs) || !clearApproach(wx, wz, h)) continue;
      const dx = wx - p.x, dz = wz - p.z, f0 = Math.sin(p.heading), g0 = Math.cos(p.heading);
      const at = { D: dx * f0 + dz * g0, left: dx * g0 - dz * f0, turn, put: [cx, cz, hs], t: anyWay ? timeTo({ x: wx, z: wz, h }) : 0 }; // (local +x is to port)
      if (!best || at.t < best.t) best = at;
      if (best.t <= quick || ++tried > 80) break;
    }
    if (best) this._put(...best.put);
    return best;
  }

  /** open water for the carrier somewhere near (x, z), facing as near `h` as it can */
  _spotNear(x, z, h) {
    for (let r = 0; r <= 3000; r += 150)
      for (let a = 0; a < (r ? 12 : 1); a++) {
        const cx = x + Math.sin((a * Math.PI) / 6) * r, cz = z + Math.cos((a * Math.PI) / 6) * r;
        if (sdfWorld(cx, cz) < ROOM) continue;
        for (let k = 0; k < 8; k++) { const hh = h + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 4); if (fits(cx, cz, hh)) return [cx, cz, hh]; }
      }
    return null;
  }

  /** back aboard: you're driving the carrier again, where it is (moved near first if it's far off or gone) */
  home(p, why) {
    const g = this.g;
    const far = !this.base || Math.hypot(this.base.x - p.x, this.base.z - p.z) > FAR;
    if (far) { const at = this._spotNear(p.x, p.z, p.heading); if (at) this._put(...at); }
    if (!this.base) { const at = [p.x, p.z, p.heading]; this._put(...at); } // (nowhere better: put it where you are)
    const { x, z, h } = this.base;
    this._drop();
    g.setBoat('carrier');
    p.place(x, z, h);
    p.updateVisual(0);
    g.wake.clear();
    g.world.buildAllNow(x, z);
    g.rig.snap(p);
    if (why === 'landed') g.ui.toast('Down and stopped. Back on the carrier: E to launch again', 3000);
  }

  /** flew into something: a bang, and back aboard */
  crash(p, msg) {
    const g = this.g;
    g.spray.burst(p.x, p.z, 0, 0, 3);
    g.audio.bump(3);
    g.audio.splash(8);
    g.rig.addShake(0.9);
    g.ui.toast(`${msg}. Back on the carrier`, 3500);
    this.home(p, 'crash');
  }

  /** each frame: the parked carrier, only while you're up in a plane (its fighter, or a rocket plane that called it) */
  update(dt) {
    if (!this.base) return;
    if (!PLANES.includes(this.g.player.type)) return this._drop();
    this.base.update(dt);
  }
}

/** the carrier's own behaviour (see abilities.js): the deck's moving parts, and E to launch */
export class CarrierLaunch {
  constructor(g, p) {
    this.g = g;
    this.movers = carrierMovers(p.tilt, g.boatMat);
    this.msg = 'E: launch the fighter';
  }

  trigger(p) {
    const g = this.g;
    if (g.boatLocked()) return;
    if (g.trials.active) return g.ui.toast('Not during a trial');
    g.carrierDeck.launch(p);
  }

  update(dt, p) { this.movers.update(dt, p.steer); }

  dispose() { this.movers.dispose(); }
}
