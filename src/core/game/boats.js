// Choosing a boat: setting it up, the V rotation, whether it fits here, and the big ships.
// Methods of Game (core/game.js), mixed into its prototype.
import { settings, saveSettings } from '../settings.js';
import { sdfWorld } from '../../world/layout.js';
import { groundAt, duckSdf } from '../../boats/duckboat.js';
import { TIDE } from '../../environment/tide.js';
import { wakeFor } from '../../boats/wake.js';
import { PLAYER_BOATS, BIG_SHIPS } from '../../boats/playerBoats.js';
import { QUIRKS } from '../../boats/abilities.js';
import { IS_TOUCH } from '../settings.js';

// what to do with each big ship, said as you step aboard
const SHIP_TIPS = {
  barge: 'All aboard the barge: E for the foghorn',
  garbage: 'The garbage barge: stop by floating junk and press E to work the crane',
  cruise: 'The cruise ship: E for the helicopter',
  military: 'The military submarine: E to dive, G for the sonar',
  carrier: 'The aircraft carrier: E to launch its fighter',
};

export const boatsMethods = {
  setBoat(type) {
    if (!PLAYER_BOATS[type]) return;
    if (this.fishing) this.fishing.cancel(null);
    if (this.deliveries.job && type !== this.player.type) this.deliveries.cancel('Delivery cancelled: the crates stay with the old boat');
    if (!PLAYER_BOATS[type].openWaterOnly && !PLAYER_BOATS[type].hidden && !PLAYER_BOATS[type].loan) { // (a hidden boat, or an attraction's, is never your own boat)
      settings.boat = type;
      this.homeBoat = type;
      saveSettings();
    }
    // keep your speed when swapping boats, but not into or out of the barge / yacht
    const keep = !PLAYER_BOATS[type].openWaterOnly && !this.player.spec.openWaterOnly;
    this.player.setType(type, keep);
    this.abilities.onBoat(this.player);
    this.player.updateVisual(0);
    this.wake.configure(wakeFor(PLAYER_BOATS[type]));
    // the yacht's song (or the yellow sub's, the galleon's, the steamboat's) replaces whatever is playing, right away, and loops until you leave
    const song = { yacht: this.partyMusic, yellowsub: this.subMusic, galleon: this.pirateMusic, steamboat: this.steamMusic }[type];
    for (const m of [this.partyMusic, this.subMusic, this.pirateMusic, this.steamMusic]) if (m !== song) m.stop();
    if (song) { this.music.duck(0); this.score.duck(0); song.start(); song.setLevel(0.9); }
    else { this.music.duck(1); this.score.duck(1); }
    // a menu holds the camera still: put it straight where it goes for the new boat (much bigger or smaller), so
    // the view behind the menu is right, not left at the old boat's distance until the menu closes
    if (this.ui.menuOpen && !this._shared) this.rig.snap(this.player);
    this.ui.setBoatBlurb(type);
    this.ui.setSeg('m-boat', type);
    if (this.ui.openPanel === 'boats-menu') this.ui.renderPaint(type, this.lions.count);
    this.rowing.reset();
    if (type === 'gondola' && this.started) this.ui.toast(IS_TOUCH ? '🚣 Tap Row each time the oar comes forward (the marker in the green)' : '🚣 You row: tap W each time the oar comes forward (the marker in the green). S is a back stroke', 4500);
  },

  /** no changing boats in a trial, solo or shared (its time belongs to one boat), nor while waiting for a shared
   * race to start (you'll be put in the starter's boat), nor in an attraction's own boat or while you're off yours
   * playing. true (and says so) when locked */
  boatLocked() {
    const A = this.attractions;
    if (A.tied) { this.ui.toast(A.on.C.vehicle ? 'This one’s played in its own boat: T to leave it' : 'Finish here first: your boat’s waiting for you'); return true; }
    if (!this.trials.active && !this.race.pending) return false;
    this.ui.toast(this.trials.active ? 'No changing boats during a trial' : 'No changing boats: you’re waiting for a race');
    return true;
  },

  /** on land (the helicopter set down on the ground, the duck boat up on its wheels): the other of the two, the
   *  only boat that can take over there; null afloat or in the air */
  landPair() {
    const S = this.abilities.special, t = this.player.type;
    if (t === 'heli' && S && S.onLand) return 'duck';
    if (t === 'duck' && S && S.ashore) return 'heli';
    return null;
  },

  /** room on land here for the other land boat: the duck boat needs the ground itself under its hull (not a roof
   *  or a quay) clear of houses and steep slopes; the helicopter the same, out to its rotor's swing */
  landFits(type) {
    const p = this.player, ground = groundAt(p.x, p.z) - TIDE.h, S = this.abilities.special;
    if (type === 'duck' && !(S && Math.abs(S.alt - ground) < 1)) return false;
    if (!this._hullClear(PLAYER_BOATS[type].hull, duckSdf)) return false;
    if (type === 'heli') for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      if (duckSdf(p.x + Math.cos(a) * 6, p.z + Math.sin(a) * 6) < 0) return false;
    }
    return true;
  },

  /** swap the land boats over where they stand: the helicopter parked on the ground, the duck boat on its wheels */
  _landSwap(type) {
    const p = this.player, ground = Math.max(0, groundAt(p.x, p.z) - TIDE.h);
    this.setBoat(type);
    const S = this.abilities.special;
    if (type === 'heli') {
      S.onLand = true;
      S.alt = p.lift = ground;
      p.noWalls = p.fixedAttitude = true;
      p.vx = p.vz = 0;
    } else {
      S.ashore = S.told = true;
      p.lift = ground + 0.8; // (on its tyres)
    }
    this.ui.toast(type === 'heli' ? 'The helicopter, parked here: E to take off' : 'The duck boat, wheels down: drive on', 2400);
  },

  /** a player-chosen switch (menu, V, R): only if there's room */
  switchBoat(type) {
    if (type === this.player.type) return true;
    if (this.boatLocked()) { this.ui.setSeg('m-boat', this.player.type); return false; }
    if (this.player.type === 'milheli' && this.abilities.special.onLand) {
      this.ui.toast('Set it down on its pad at a sea fortress for your own boat. V: the sea helicopter');
      this.ui.setSeg('m-boat', this.player.type);
      return false;
    }
    const pair = this.landPair();
    if (pair) {
      const ok = type === pair && this.landFits(type);
      if (ok) this._landSwap(type);
      else {
        this.ui.toast(type === pair ? `No room for the ${PLAYER_BOATS[type].name.toLowerCase()} here` : 'On land you can only switch between the helicopter and the duck boat');
        this.ui.setSeg('m-boat', this.player.type);
      }
      return ok;
    }
    if (this.player.lift > 2 || this.player.submerged) {
      this.ui.toast(this.player.submerged ? 'Surface first' : 'Land first');
      this.ui.setSeg('m-boat', this.player.type);
      return false;
    }
    if (BIG_SHIPS.includes(type)) {
      // a big ship from the menu (what B does on a keyboard): it's put where there's open water to move in
      if (this._bigShip(type)) { this.ui.toast(SHIP_TIPS[type] || `${PLAYER_BOATS[type].name} · ${QUIRKS[type].name} (E)`, 3000, null, false); return true; }
      this.ui.toast(`No room for the ${PLAYER_BOATS[type].name.toLowerCase()} here: find wide open water`);
      this.ui.setSeg('m-boat', this.player.type);
      return false;
    }
    if (!this.boatFits(type)) {
      this.ui.toast(`No room for the ${PLAYER_BOATS[type].name.toLowerCase()} here`);
      this.ui.setSeg('m-boat', this.player.type);
      return false;
    }
    this.setBoat(type);
    return true;
  },

  /** would boat `type` fit where the player is now? Afloat, its hull clear of quay walls, moorings and other boats;
   *  on land, only the other land boat, where landFits says */
  boatFits(type) {
    const spec = PLAYER_BOATS[type];
    if (!spec) return false;
    if (spec.openWaterOnly) return false; // the barge / yacht have their own keys
    const pair = this.landPair();
    if (pair) return type === pair && this.landFits(type);
    return this._hullClear(spec.hull, sdfWorld);
  },

  /** a hull outline (plus the midpoints between its points, for long boats) set where the player is: clear of
   *  walls by `sdf`, of moorings and of other boats */
  _hullClear(hull, sdf) {
    const p = this.player;
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading), rx = fz, rz = -fx;
    const pts = [...hull];
    for (let i = 0; i < hull.length; i++) {
      const [ax, az] = hull[i], [bx, bz] = hull[(i + 1) % hull.length];
      pts.push([(ax + bx) / 2, (az + bz) / 2]);
    }
    const obs = [];
    this.world.near(p.x, p.z, 1, (d) => {
      for (const o of d.obstaclesW) obs.push(o);
      // moored boats as a row of circles along each hull
      for (const m of d.mooredBodies) {
        const n = Math.max(2, Math.round(m.L / 2.4)), fx = Math.sin(m.heading), fz = Math.cos(m.heading);
        for (let k = 0; k < n; k++) { const t = (k / (n - 1) - 0.5) * 2 * m.segHalf; obs.push({ x: m.x + fx * t, z: m.z + fz * t, r: m.radius }); }
      }
    });
    if (!(p.lift < -8)) this.traffic.obstacles(p.x, p.z, obs); // (deep down, the boats passing overhead aren't in the way)
    for (const [lx, lz] of pts) {
      const x = p.x + rx * lx + fx * lz, z = p.z + rz * lx + fz * lz;
      if (sdf(x, z) < 0.15) return false;
      for (const o of obs) if (Math.hypot(x - o.x, z - o.z) < o.r + 0.1) return false;
    }
    return true;
  },

  /**
   * Room for a big ship here? Not a matter of what region you're in, only of space: its hull must fit with a
   * margin all round and with a ship's length of clear water ahead to get going. Tries headings all the way
   * round, starting with yours, centred on you first and then on open water up to ~250 m away. Returns
   * { x, z, h } for the first that works, or null.
   */
  roomFor(type, here = false) {
    const spec = PLAYER_BOATS[type];
    if (!spec || this.player.lift > 2) return null;
    const p = this.player, hl = spec.length / 2, need = spec.halfBeam + 6, step = Math.min(15, Math.max(6, hl / 5));
    const fits = (x, z) => {
      if (sdfWorld(x, z) < need) return null;
      for (let k = 0; k < 16; k++) {
        const h = p.heading + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
        const fx = Math.sin(h), fz = Math.cos(h);
        let ok = true;
        for (let d = -hl; d <= hl + spec.length && ok; d += step) if (sdfWorld(x + fx * d, z + fz * d) < need) ok = false;
        // and the beam's width at the bow and stern
        for (const d of [-hl * 0.8, hl * 0.8]) for (const sg of [-1, 1]) if (ok && sdfWorld(x + fx * d + fz * sg * spec.halfBeam, z + fz * d - fx * sg * spec.halfBeam) < 6) ok = false;
        if (ok) return h;
      }
      return null;
    };
    let h = fits(p.x, p.z);
    if (h != null) return { x: p.x, z: p.z, h };
    if (here) return null;
    for (const r of [60, 120, 180, 250]) for (let a = 0; a < 12; a++) {
      const x = p.x + Math.sin(p.heading + (a * Math.PI) / 6) * r, z = p.z + Math.cos(p.heading + (a * Math.PI) / 6) * r;
      if ((h = fits(x, z)) != null) return { x, z, h };
    }
    return null;
  },

  /** become a big ship if there's room for it nearby: set where the room is, turned the way that has room */
  _bigShip(type) {
    const at = this.roomFor(type);
    if (!at) return false;
    this.setBoat(type);
    const moved = Math.hypot(at.x - this.player.x, at.z - this.player.z) > 1;
    this.player.place(at.x, at.z, at.h);
    this.player.updateVisual(0);
    if (moved) { this.world.buildAllNow(at.x, at.z); this.rig.snap(this.player); }
    return true;
  },

};
