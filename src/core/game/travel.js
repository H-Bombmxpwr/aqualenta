// Teleports, and the region names on the way in.
// Methods of Game (core/game.js), mixed into its prototype.
import { sdfWorld, toGrid } from '../../world/layout.js';
import { nearestLake, nearestLighthouse, nearestBigIsland, nearestLandmark, nearestGrandCanal, nearestRegion } from '../../world/finder.js';
import { KINDS as REGION_KINDS, regionAtPoint } from '../../world/regions/index.js';
import { LENT } from '../../boats/jet.js';
import { PLAYER_BOATS } from '../../boats/playerBoats.js';

// what a teleport you choose costs (the Teleport menu, the jump towards what you're following); the
// game's own moves (a big ship sent to open water, an invited friend's arrival) are free
export const TELEPORT_FEE = 150;

export const travelMethods = {
  /** a fee to pay for a jump: false (and says so) if the purse can't cover it */
  _canPay(fee) {
    if (!fee || this.jobs.earned >= fee) return true;
    this.ui.toast(`Not enough money: a teleport costs €${fee} (you have €${Math.floor(this.jobs.earned)})`, 3000);
    return false;
  },
  /** what a teleport chosen in the menu costs. Home to the Lion Quay is free, but not with a lion aboard: sailing it home is
   *  the voyage */
  _teleportFee(kind) {
    return kind === 'lionQuay' && this.lions.quay.home.length >= this.lions.count ? 0 : TELEPORT_FEE;
  },
  /** the jump is made: take the fee, and add it to what the toast says */
  _paid(fee, msg, ms) {
    if (fee) this.jobs.spend(fee);
    return this.ui.toast(fee ? `${msg} · −€${fee}` : msg, ms);
  },

  teleport(kind, fee = 0) {
    if (!this.started || !this._canPay(fee)) return;
    this.attractions.stop('teleport');
    if (LENT.includes(this.player.type)) this.abilities.special.home.home(this.player, 'teleport'); // (out of the plane: you go with its carrier, or back in your boat)
    this._fpsGrace = 5;
    this.dailyRun = null;
    this.input.resetLever();
    this.pursuit.end(null);
    this.fishing.cancel(null);
    this.crew.cancel();
    this.festival.stop();
    this.deliveries.cancel(null);
    const p = this.player;
    // a different spot every time: skip the last few places this teleport used
    // (and where the boat is now); if everything nearby is used up, start over
    const hist = ((this._tpHistory ||= {})[kind] ||= []);
    const landmark = (k) => (px, pz, d, av) => nearestLandmark(k, px, pz, d, av);
    const finders = {
      lake: nearestLake, lighthouse: nearestLighthouse, island: nearestBigIsland, grand: nearestGrandCanal,
      cathedral: landmark('cathedral'), bridge: landmark('bridge'), shipyard: landmark('shipyard'), campo: landmark('campo'),
    };
    finders.lionQuay = () => this.lions.quay.berth(p.spec.openWaterOnly ? PLAYER_BOATS[this.homeBoat].length : p.spec.length);
    // the regions (world/regions/): one teleport each
    for (const k of Object.keys(REGION_KINDS)) finders[k] = (px, pz, d, av) => nearestRegion(k, px, pz, d, av);
    if (!finders[kind]) return;
    const find = (avoid) => finders[kind](p.x, p.z, 40, avoid);
    let spot = find([...hist, { x: p.x, z: p.z }]);
    if (!spot && hist.length) { hist.length = 0; spot = find([]); }
    this.lastTeleport = spot;
    if (spot) { hist.push(spot.center ? { x: spot.center[0], z: spot.center[1] } : { x: spot.x, z: spot.z }); if (hist.length > 6) hist.shift(); }
    if (!spot) {
      if (REGION_KINDS[kind]) return this.ui.toast(`No ${REGION_KINDS[kind].label.toLowerCase()} within reach of this world`);
      const none = { lionQuay: 'No Lion Quay in this world', lake: 'No big lake anywhere near this world', lighthouse: 'No lighthouse nearby', island: 'No big island nearby', cathedral: 'No cathedral nearby', bridge: 'No covered bridge nearby', shipyard: 'No shipyard nearby', campo: 'No campo nearby', grand: 'No grand canal nearby' };
      return this.ui.toast(none[kind] || 'Nowhere to go');
    }
    this.trials.cancel(null);
    this.jobs.cancelTaxi(null, p);
    this.crew.cancel();
    // a 104 m barge can't go up a canal: swap back to the usual boat for city spots
    if (p.spec.openWaterOnly && ['lionQuay', 'cathedral', 'bridge', 'shipyard', 'campo', 'grand', 'fishingTown', 'paintedVillage', 'glassworks', 'riverLocks', 'arsenale', 'fishFarms'].includes(kind)) this.setBoat(this.homeBoat);
    if (this.autopilot.enabled) { this.autopilot.disable(); this.ui.setAutopilot(false); }
    const [x, z] = this.attractions.clearOf(spot.x, spot.z, (p.spec.halfBeam || 1) + 9); // (not down in a game's ring)
    p.place(x, z, spot.heading);
    this._musicJump();
    this.abilities._skierOff();
    p.throttle = 0;
    p.updateVisual(0);
    this.wake.clear();
    this.spray.clear();
    this.world.buildAllNow(x, z);
    this.rig.snap(p);
    if (spot.name) { this._regionHere = spot.region && spot.region.id; return this._paid(fee, REGION_KINDS[kind].label, 2600); }
    this._paid(fee, { lionQuay: 'Home to the Lion Quay', lake: 'Out on the open water', lighthouse: 'Out on the open water, by a lighthouse', island: 'Off the coast of a big island', cathedral: 'Below the cathedral', bridge: 'Up to the covered bridge', shipyard: 'Beside the shipyard', campo: 'Beside a campo', grand: 'Out on the grand canal' }[kind]);
  },

  /** a long way from what you're following: jump to open water about 1.5 km short of it, facing it */
  /** after a jump: the music looks round at once, and a new place's style comes in at the next bar */
  _musicJump() {
    this._placeT = 0;
    this.score.jumped = true;
  },

  teleportNear(tx, tz, fee = 0) {
    if (!this.started || !this._canPay(fee)) return;
    const p = this.player;
    // room the boat needs (a big ship wants proper open water)
    const need = p.spec.openWaterOnly ? Math.max(30, p.spec.halfBeam * 2.5) : Math.max(3, (p.spec.halfBeam || 1) * 2 + 1.5);
    const d0 = Math.hypot(p.x - tx, p.z - tz) || 1;
    const bx = (p.x - tx) / d0, bz = (p.z - tz) / d0; // from the target back toward you
    let spot = null;
    // around the circle 1.5 km out, the side you're coming from first, and in a little if need be
    for (const R of [1500, 1300, 1100, 900, 1700]) {
      for (let k = 0; k <= 24 && !spot; k++) {
        const a = Math.atan2(bx, bz) + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 12);
        const cx = tx + Math.sin(a) * R, cz = tz + Math.cos(a) * R;
        // a short spiral round that point for water with room
        for (let r = 0; r <= 120 && !spot; r += 12)
          for (let b = 0; b < (r ? 8 : 1) && !spot; b++) {
            const x = cx + Math.cos(b * 0.785) * r, z = cz + Math.sin(b * 0.785) * r;
            if (sdfWorld(x, z) > need) spot = [x, z];
          }
      }
      if (spot) break;
    }
    if (!spot) return this.ui.toast('No open water near it to set you down: try another boat', 3000);
    this._jumpTo(spot[0], spot[1], Math.atan2(tx - spot[0], tz - spot[1]));
    this.guide.goal = null; // (route afresh from here)
    this._paid(fee, `Teleported: about ${(Math.hypot(tx - spot[0], tz - spot[1]) / 1000).toFixed(1)} km to go. Follow the arrow`, 3000);
  },

  /** multiplayer: jump to another player in your world, onto water with room just astern of them (or beside) */
  teleportToPlayer(id, fee = TELEPORT_FEE) {
    const r = this.mp.others.get(id);
    if (!this.started || !r || !r.snaps.length) return;
    if (this.boatLocked()) return this.ui.toast('Not during a race');
    if (!this._canPay(fee)) return;
    const p = this.player;
    const need = p.spec.openWaterOnly ? Math.max(30, p.spec.halfBeam * 2.5) : Math.max(3, (p.spec.halfBeam || 1) * 2 + 1.5);
    const back = (r.boat.spec.length || 8) * 0.5 + (p.spec.length || 6) * 0.5 + 8;
    let spot = null;
    // astern first, then round them, a little further out each time
    for (let R = back; R < back + 400 && !spot; R += 15)
      for (let k = 0; k <= 12 && !spot; k++) {
        const a = r.heading + Math.PI + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 6);
        const x = r.x + Math.sin(a) * R, z = r.z + Math.cos(a) * R;
        if (sdfWorld(x, z) > need) spot = [x, z];
      }
    if (!spot) return this.ui.toast(`No water with room for your boat near ${r.nick}`, 3000);
    this._jumpTo(spot[0], spot[1], r.heading);
    this._paid(fee, `Teleported to ${r.nick}`, 2600);
  },

  /** set the boat down at (x, z), facing `heading`: out of whatever it was doing (a chase, a trial, flying) */
  _jumpTo(x, z, heading) {
    this.attractions.stop('teleport');
    if (LENT.includes(this.player.type)) this.abilities.special.home.home(this.player, 'teleport');
    const p = this.player;
    this._fpsGrace = 5;
    this.input.resetLever();
    this.pursuit.end(null);
    this.fishing.cancel(null);
    this.crew.cancel();
    this.trials.cancel(null);
    if (this.autopilot.enabled) { this.autopilot.disable(); this.ui.setAutopilot(false); }
    const S = this.abilities.special;
    if (S && (S.flying || S.onLand)) { // (a flier: set down on the water, not left hanging in the sky or up on a roof)
      S.flying = S.landing = S.onLand = false; S.alt = S.climb = 0;
      p.lift = 0; p.noWalls = false; p.fixedAttitude = false; p.camExtra = 0; p.pitch = p.roll = 0;
    }
    [x, z] = this.attractions.clearOf(x, z, (p.spec.halfBeam || 1) + 3);
    p.place(x, z, heading);
    this._musicJump();
    this.abilities._skierOff();
    p.throttle = 0;
    p.updateVisual(0);
    this.wake.clear();
    this.spray.clear();
    this.world.buildAllNow(x, z);
    this.rig.snap(p);
  },

  // sailing into one of the regions (world/regions/): its name, once on the way in
  _regionToast(dt) {
    if ((this._regionT = (this._regionT || 0) - dt) > 0) return;
    this._regionT = 1;
    const [gx, gz] = toGrid(this.player.x, this.player.z);
    const r = regionAtPoint(gx, gz);
    const id = r ? r.id : null;
    if (id === this._regionHere) return;
    this._regionHere = id;
    if (r) this.ui.toast(r.K.label, 2200);
  },
};
