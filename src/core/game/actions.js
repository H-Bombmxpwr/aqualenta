// Every key and button press: action(name) and the big switch behind it.
// Methods of Game (core/game.js), mixed into its prototype.
import * as THREE from 'three';
import { settings, saveSettings, CAMERA_MODES } from '../settings.js';
import { wind, windNow, turnWind, changeWind } from '../../environment/wind.js';
import { PLAYER_BOATS, BOAT_ORDER, BIG_SHIPS } from '../../boats/playerBoats.js';
import { QUIRKS } from '../../boats/abilities.js';
import { SUBS } from '../../boats/submarine.js';
import { PLANES } from '../../boats/jet.js';
import { seabedDepth } from '../../world/below/seabed.js';
import { TIDE } from '../../environment/tide.js';

export const actionsMethods = {
  action(a) {
    // the notices this press raises are 'button notices' (Settings can switch them off; see ui.toast)
    this.ui.pressing = true;
    try { return this._action(a); } finally { this.ui.pressing = false; }
  },

  _action(a) {
    this.hints.done(a);
    if (!this.started && a !== 'fullscreen') return;
    // a scene (the liner's, the Iron Runner's) owns the ship: V ends it, little else gets through
    if (this.cutscene) {
      if (a === 'cycleBoat') this.cutscene.finish();
      if (!['menu', 'pause', 'fullscreen', 'mute', 'cycleBoat'].includes(a)) return;
    }
    // (your boat's going down: you're put in another in a moment)
    if (this.gunfire.sinking && !['menu', 'pause', 'fullscreen', 'mute', 'hud', 'chat', 'minimap'].includes(a)) return;
    if (this.attractions.action(a)) return; // (a game at an attraction: E is its button, T or Esc leaves it)
    if (['cycleBoat', 'favBoat', 'barge', 'party'].includes(a) && this.boatLocked()) return;
    switch (a) {
      case 'accept':
      case 'decline':
        this.ui.answer(a === 'accept');
        break;
      case 'searchlight': {
        if (this.photo.active) break;
        const on = this.searchlight.toggle();
        this.audio.beep(on ? 880 : 520, 0.05);
        this.ui.toast(on ? 'Searchlight on' : 'Searchlight off', 1200);
        break;
      }
      case 'camera': {
        const i = (CAMERA_MODES.indexOf(this.rig.mode) + 1) % CAMERA_MODES.length;
        this.setCamera(CAMERA_MODES[i]);
        break;
      }
      case 'trial':
        if (this.race.cancel()) break; // (asking the others to race: call it off)
        if (this.trials.active) this.trials.cancel('Trial cancelled');
        else if (this.jobs.taxi) this.jobs.cancelTaxi('Fare cancelled', this.player);
        else if (this.jobs.cargoRun) this.jobs.cancelCargo('Cargo run cancelled');
        else if (this.deliveries.job) this.deliveries.cancel('Delivery cancelled: the crates go back');
        else if (this.crew.job) this.crew.cancel('You left them to it');
        else if (this.fires.fire && !this.fires.fire.out) this.fires.cancel('Fire call cancelled');
        else if (this.airJobs.job) this.airJobs.cancel('Air job cancelled');
        else if (this.townJobs.job) this.townJobs.cancel('Town job cancelled');
        // T only starts a trial when there's nothing on: never from under a job's
        // panel (whatever put it up), so a cancel can't turn into a sprint
        else if (!document.getElementById('job').classList.contains('hidden')) this.ui.jobHide();
        else if (!this.ui.menuOpen && !this.ui.resultOpen) this.startTrial('sprint');
        break;
      // wind controls only do anything with the sailboat out
      case 'windLeft':
      case 'windRight':
        if (this.player.sailing) turnWind(a === 'windLeft' ? -Math.PI / 12 : Math.PI / 12);
        break;
      case 'windSlower':
      case 'windFaster':
        if (this.bigMap) { this._zoomMap(a === 'windFaster' ? 0.5 : 2); break; } // - / = zoom the big map
        if (this.player.sailing) {
          changeWind(a === 'windFaster' ? 1 : -1);
          const L = windNow();
          this.ui.toast(wind.storm >= 0.35 ? `${L.name} · ${L.kn} kn: the storm sets the wind` : `${L.name} · ${L.kn} kn`);
        }
        break;
      case 'party': {
        // hidden: a card of the hidden boats (L again closes it): 1 the party yacht, 2 the ocean liner, 4 the black galleon, 5 the Iron Runner (each out
        // where it has room), 3 the yellow submarine, 6 the fishing boat, 7 the tour boat, 8 the lifeboat and 9 the steamboat (anywhere they fit); aboard one, 0 takes you back to your boat. Never announced.
        if (!this.started) break;
        if (this.ui.shipPickOpen) { this.ui.closeShipPick(); break; }
        const p = this.player, up = p.lift > 2, under = p.submerged, home = PLAYER_BOATS[this.homeBoat];
        const big = (t) => (up ? 'land first' : under ? 'surface first' : this.roomFor(t) ? '' : 'no room here');
        const sub = (t) => !!SUBS[t]; // (under water, only a submarine)
        const small = (t) => ['yellowsub', 'sharkboat', 'tourboat', 'lifeboat', 'steamboat'].includes(t); // (go anywhere they fit)
        const ships = ['yacht', 'liner', 'yellowsub', 'galleon', 'iron', 'sharkboat', 'tourboat', 'lifeboat', 'steamboat'].map((t) => {
          const why = t === p.type ? '' : small(t) ? (up ? 'land first' : under && !sub(t) ? 'surface first' : this.boatFits(t) ? '' : 'no room here') : big(t);
          return { type: t, name: PLAYER_BOATS[t].name, cur: t === p.type, ok: !why, why };
        });
        if (PLAYER_BOATS[p.type].hidden) ships.push({ type: this.homeBoat, name: `Back to the ${home.name.toLowerCase()}`, ok: !up && (!under || sub(this.homeBoat)), why: up ? 'land first' : under ? 'surface first' : '' });
        this.ui.openShipPick(ships, (t) => {
          if (t === this.homeBoat) { this.setBoat(t); return; }
          if (small(t)) { this.setBoat(t); this.ui.toast(`${PLAYER_BOATS[t].name} · ${QUIRKS[t].name} (E)`); if (t === 'sharkboat') this.jawsMusic.preload(); if (t === 'tourboat') this.minnowMusic.preload(); return; }
          if (this._bigShip(t) && t === 'liner') this.crashMusic.preload();
          else if (t === 'iron' && this._bigShip(t)) this.ironMusic.preload();
        }, { title: 'Hidden boats', key: 'L' });
        this.subMusic.preload(); this.pirateMusic.preload(); this.steamMusic.preload(); // (their songs load while you choose)
        break;
      }
      case 'cycleBoat': {
        const S = this.abilities.special;
        // in the fighter or the rocket plane, V trades it for the seaplane (the helicopter if the seaplane's off in
        // your V list), still flying, right where you are: one way, as the carrier goes too (carrier.js drops it once
        // you're out of the plane)
        if (PLANES.includes(this.player.type) && S) {
          if (S.phase !== 'fly' && S.phase !== 'land') { this.ui.toast(S.phase === 'wire' ? 'Wait until it stops' : 'Take off first'); break; }
          const from = this.player.type === 'jet' ? 'the fighter' : 'the rocket plane', gone = this.carrierDeck.base ? 'the carrier\'s gone, and ' : '';
          const next = (settings.skipBoats || []).includes('seaplane') && !(settings.skipBoats || []).includes('heli') ? 'heli' : 'seaplane';
          const p = this.player, v = Math.hypot(p.vx, p.vz), top = 100; // m/s: about the seaplane's best
          if (v > top) { p.vx *= top / v; p.vz *= top / v; }
          this.setBoat(next);
          this.ui.toast(`${PLAYER_BOATS[next].name} · ${gone}there's no going back to ${from}`, 3200);
          break;
        }
        // and from the military helicopter, the sea helicopter, as it is: flying, or set down where it stands
        if (this.player.type === 'milheli') {
          this.setBoat('heli');
          this.ui.toast(`${PLAYER_BOATS.heli.name} · there's no going back to the military one`, 3200);
          break;
        }
        // in the air, V swaps between the two fliers, still flying
        const flyer = this.player.type === 'seaplane' || this.player.type === 'heli';
        if (flyer && S && S.flying) {
          const next = this.player.type === 'seaplane' ? 'heli' : 'seaplane';
          this.setBoat(next);
          this.ui.toast(`${PLAYER_BOATS[next].name} · ${QUIRKS[next].name} (E)`);
          break;
        }
        if (this.player.submerged) {
          // (from the military or the yellow sub, V goes back to a small one, still under)
          const small = ['minisub', 'tourist'].includes(this.homeBoat) ? this.homeBoat : 'minisub';
          const next = { minisub: 'tourist', tourist: 'minisub', military: small, yellowsub: small }[this.player.type];
          if (!next || !this.boatFits(next)) { this.ui.toast('Surface first: under water you can only swap between the subs'); break; }
          this.setBoat(next);
          this.ui.toast(`${PLAYER_BOATS[next].name} · ${QUIRKS[next].name} (E)`);
          break;
        }
        // on land, V swaps the parked helicopter and the duck boat on its wheels (if both are in your V list)
        const pair = this.landPair();
        if (pair) {
          const name = PLAYER_BOATS[pair].name.toLowerCase();
          if ((settings.skipBoats || []).includes(pair)) this.ui.toast(`On land V only swaps to the ${name}, and it’s off in your V list`);
          else if (!this.landFits(pair)) this.ui.toast(`No room for the ${name} here`);
          else this._landSwap(pair);
          break;
        }
        if (this.player.lift > 2) { this.ui.toast('Land first'); break; }
        // in a big ship, V just takes you back to your own boat
        if (this.player.spec.openWaterOnly && this.player.type !== 'yacht') {
          this.setBoat(this.homeBoat);
          this.ui.toast(`Back in the ${PLAYER_BOATS[this.homeBoat].name.toLowerCase()}`);
          break;
        }
        // the next boat that fits here (skipping any that don't)
        const cur = BOAT_ORDER.indexOf(this.player.spec.openWaterOnly || this.player.spec.hidden ? this.homeBoat : this.player.type);
        let next = null;
        for (let k = 1; k <= BOAT_ORDER.length && !next; k++) {
          const t = BOAT_ORDER[(cur + k) % BOAT_ORDER.length];
          if (t !== this.player.type && !(settings.skipBoats || []).includes(t) && this.boatFits(t)) next = t;
        }
        if (!next) { this.ui.toast('No room to switch boats here'); break; }
        this.setBoat(next);
        this.ui.toast(`${PLAYER_BOATS[next].name} · ${QUIRKS[next].name}${QUIRKS[next].key ? ' (E)' : ''}`);
        break;
      }
      case 'favBoat': {
        if (this.player.lift > 2) { this.ui.toast('Land first'); break; }
        // R: straight to your saved boat (saved from the boat picker in the menu)
        const fav = PLAYER_BOATS[settings.favBoat] ? settings.favBoat : 'dinghy';
        if (this.player.type === fav) { this.ui.toast(`Already in your ${PLAYER_BOATS[fav].name.toLowerCase()}`); break; }
        if (!this.switchBoat(fav)) break;
        this.ui.toast(`${PLAYER_BOATS[fav].name} · ${QUIRKS[fav].name}${QUIRKS[fav].key ? ' (E)' : ''}`);
        break;
      }
      case 'ability':
        if (this.started) this.abilities.trigger(this.player);
        break;
      case 'signal':
        if (this.ui.shipPickOpen) this.ui.closeShipPick(); else this.signals.open();
        break;
      case 'chat':
        if (!this.chat.open()) this.ui.toast('Chat is for shared worlds: open yours or join one in the Worlds panel', 2600);
        break;
      case 'sonar': {
        const S = this.abilities.special;
        if (S && S.ping) S.ping(this.player);
        else if (S && S.tack) S.tack(this.player); // (the black galleon: its E is taken)
        else this.ui.toast('Sonar: only in a submarine');
        break;
      }
      case 'barge':
        // B: a card of the big ships to choose from (B again closes it); each one goes where it has room to move
        if (this.ui.shipPickOpen) { this.ui.closeShipPick(); break; }
        if (this.player.lift > 2) { this.ui.toast('Land first'); break; }
        if (this.player.submerged) {
          // under water, B takes a small sub into the military one (still dived), where there's room and depth for it
          if (this.player.type === 'military') { this.ui.toast('Surface first for the other big ships; V: back to a small sub'); break; }
          const at = this.roomFor('military');
          const S = this.abilities.special, need = SUBS.military.peri + SUBS.military.keel + 1;
          if (!at || seabedDepth(at.x, at.z) + TIDE.h < need) { this.ui.toast('No room for the military sub down here: it needs a deep lake'); break; }
          this._bigShip('military');
          this.ui.toast(`The military submarine, ${S && S.level === 2 ? 'still deep' : 'at periscope depth'} · V: back to a small sub`, 2600, false);
          break;
        }
        this.ui.openShipPick(BIG_SHIPS.map((t) => ({ type: t, name: PLAYER_BOATS[t].name, cur: t === this.player.type, ok: t === this.player.type || !!this.roomFor(t) })), (t) => this.switchBoat(t));
        break;
      case 'minimap':
        settings.minimap = !settings.minimap;
        saveSettings();
        this.minimap.setVisible(settings.minimap);
        this.ui.setMinimap(settings.minimap);
        document.body.classList.toggle('no-minimap', !settings.minimap);
        break;
      case 'autopilot':
        if (this.trials.active) {
          this.ui.toast('No autopilot during a trial');
          break;
        }
        if (this.autopilot.enabled) {
          this.autopilot.disable();
          this.ui.toast('Autopilot off');
        } else if (this.autopilot.enable(this.player)) {
          this.ui.toast('Autopilot on');
        }
        this.ui.setAutopilot(this.autopilot.enabled);
        break;
      case 'hud':
        this.ui.toggleHud();
        break;
      case 'mute':
        this.audio.setMuted(!this.audio.muted);
        this.ui.toast(this.audio.muted ? 'Muted' : 'Sound on');
        break;
      case 'fish': {
        if (this.fishing.active) { this.fishing.press(this.player); break; }
        if (this.player.lift < -0.5) { this.ui.toast('Surface first to fish'); break; }
        const p = this.player;
        if (this.trials.active) break;
        if (BIG_SHIPS.includes(p.type) || p.spec.noFish) this.ui.toast('No fishing from the big ships: take a smaller boat (V)');
        else if (this._onDryLand()) this.ui.toast('Not on dry land: fishing is from the water');
        else if (this.fortress.inside(p.x, p.z)) this.ui.toast('No fishing inside the fortress');
        else if (!this._openWater) this.ui.toast('Fishing is out on open water, away from the canals');
        else if (p.speed > 0.8) this.ui.toast('Stop the boat to cast a line');
        else if (this.jobs.taxi) this.ui.toast('Not with a passenger aboard');
        else { if (this.autopilot.enabled) { this.autopilot.disable(); this.ui.setAutopilot(false); } this.fishing.press(p); }
        break;
      }
      case 'row':
        this._rowPress = true;
        break;
      case 'photo':
        if (!this.started) break;
        if (this.photo.active) this.photo.exit();
        else this.photo.enter(new THREE.Vector3(this.player.x, 1, this.player.z));
        break;
      case 'menu':
        if (this.photo.active) { this.photo.exit(); break; }
        if (this.ui.shipPickOpen) { this.ui.closeShipPick(); break; } // (Esc shuts the big-ship card, not opens the menu)
        if (this.bigMap) this._toggleMap(false);
        else this.ui.toggleMenu();
        break;
      case 'map':
        this._toggleMap(!this.bigMap);
        break;
      case 'fullscreen':
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen?.();
        break;

    }
  },
};
