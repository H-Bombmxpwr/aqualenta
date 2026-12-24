// Choosing a boat: setting it up, the V rotation, whether it fits here, and the big ships.
// Methods of Game (core/game.js), mixed into its prototype.
import { settings, saveSettings } from '../settings.js';
import { sdfWorld } from '../../world/layout.js';
import { wakeFor } from '../../boats/player.js';
import { PLAYER_BOATS, BIG_SHIPS } from '../../boats/playerBoats.js';
import { QUIRKS } from '../../boats/abilities.js';
import { IS_TOUCH } from '../settings.js';

// what to do with each big ship, said as you step aboard
const SHIP_TIPS = {
  barge: 'All aboard the barge: E for the foghorn',
  garbage: 'The garbage barge: stop by floating junk and press E to work the crane',
  cruise: 'The cruise ship: E for the helicopter',
  military: 'The military submarine: E to dive, G for the sonar',
};

export const boatsMethods = {
  setBoat(type) {
    if (!PLAYER_BOATS[type]) return;
    if (this.fishing) this.fishing.cancel(null);
    if (this.deliveries.job && type !== this.player.type) this.deliveries.cancel('Delivery cancelled: the crates stay with the old boat');
    if (!PLAYER_BOATS[type].openWaterOnly) {
      settings.boat = type;
      this.homeBoat = type;
      saveSettings();
    }
    // keep your speed when swapping boats, but not into or out of the barge / yacht
    const keep = !PLAYER_BOATS[type].openWaterOnly && !this.player.spec.openWaterOnly;
    this.player.setType(type, keep);
    this.abilities.onBoat(this.player);
    this.player.updateVisual(0);
    this._configureWakes(PLAYER_BOATS[type]);
    // the yacht's song replaces whatever is playing, right away, and loops until you leave it
    if (type === 'yacht') { this.music.duck(0); this.score.duck(0); this.partyMusic.start(); this.partyMusic.setLevel(0.9); }
    else { this.partyMusic.stop(); this.music.duck(1); this.score.duck(1); }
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
   * race to start (you'll be put in the starter's boat). true (and says so) when locked */
  boatLocked() {
    if (!this.trials.active && !this.race.pending) return false;
    this.ui.toast(this.trials.active ? 'No changing boats during a trial' : 'No changing boats: you’re waiting for a race');
    return true;
  },

  /** a player-chosen switch (menu, V, R): only if there's room */
  switchBoat(type) {
    if (type === this.player.type) return true;
    if (this.boatLocked()) { this.ui.setSeg('m-boat', this.player.type); return false; }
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

  boatFits(type) {
    const spec = PLAYER_BOATS[type];
    if (!spec) return false;
    if (spec.openWaterOnly) return false; // the barge / yacht have their own keys
    const p = this.player;
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading), rx = fz, rz = -fx;
    const pts = [...spec.hull];
    for (let i = 0; i < spec.hull.length; i++) {
      const [ax, az] = spec.hull[i], [bx, bz] = spec.hull[(i + 1) % spec.hull.length];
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
    this.traffic.obstacles(p.x, p.z, obs);
    for (const [lx, lz] of pts) {
      const x = p.x + rx * lx + fx * lz, z = p.z + rz * lx + fz * lz;
      if (sdfWorld(x, z) < 0.15) return false;
      for (const o of obs) if (Math.hypot(x - o.x, z - o.z) < o.r + 0.1) return false;
    }
    return true;
  },

  /** would boat `type` fit where the player is now? Its hull outline (plus the
   *  midpoints between hull points, for long boats) must be clear of quay walls,
   *  moorings and other boats. */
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

  _configureWakes(spec) {
    const twin = !!spec.twinWake;
    this.wakes[0].configure(wakeFor(spec, twin ? -1 : 0));
    this.wakes[1].configure(wakeFor(spec, 1));
    this.wakes[1].mesh.visible = twin;
    if (!twin) this.wakes[1].clear();
  },
};
