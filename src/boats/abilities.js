// Every boat's quirk: one thing it does that no other boat does. Some ride on
// boost (skiff snap turn, runabout rooster tail, sailboat spinnaker, gondola
// hard rowing); most have an action on E. Quirks change handling only through
// player.mods (per-step multipliers) and act on the world through the game's
// traffic, jobs, audio, pedestrians and spray.
import { cityPhase } from '../life/schedule.js';
import * as THREE from 'three';
import { MeshBuilder } from '../world/meshbuilder.js';
import { modelWaterSkier } from './workboats.js';
import { windRel } from '../environment/wind.js';
import { sdfWorld } from '../world/layout.js';
import { onWake } from './wake.js';
import { Hydrofoil } from './hydrofoil.js';
import { Fireboat } from './fireboat.js';
import { Duck } from './duckboat.js';
import { Seaplane } from './seaplane.js';
import { SeaHeli, MilitaryHeli } from './seaHeli.js';
import { CruiseHeli } from './cruiseHeli.js';
import { Submarine } from './submarine.js';
import { GalleonFlip } from '../easter/galleon.js';
import { Tiger } from '../easter/lifeboat.js';
import { Whistles } from '../easter/steamboat.js';
import { CarrierLaunch } from './carrier.js';
import { Jet } from './jet.js';
import { OreDump } from './ironRunner.js';
import { BargeHold } from '../life/oreDockLife.js';
import { TIDE } from '../environment/tide.js';
import { SharkBait, makeShark } from './fishingBoat.js';
import { FlareFire } from './tourBoat.js';
import { Garbage, RubbishCrane } from './garbageBarge.js';

// boats whose quirk lives in its own module: each a class with any of
// pre(dt, p, mods, ctrl), update(dt, p), trigger(p), dispose(p) and a .msg prompt
const SPECIAL = { hydrofoil: Hydrofoil, fireboat: Fireboat, duck: Duck, seaplane: Seaplane, heli: SeaHeli, garbage: Garbage, rubbish: RubbishCrane, cruise: CruiseHeli, minisub: Submarine, tourist: Submarine, military: Submarine, yellowsub: Submarine, galleon: GalleonFlip, carrier: CarrierLaunch, jet: Jet, rocket: Jet, milheli: MilitaryHeli, iron: OreDump, barge: BargeHold, sharkboat: SharkBait, tourboat: FlareFire, lifeboat: Tiger, steamboat: Whistles };
// the hidden boats with no cinematic scene: using their E wins their trophy
const E_TROPHY = { yellowsub: 'hidSub', galleon: 'hidGalleon', steamboat: 'hidSteam' };

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** name + one-line description of each boat's quirk (key: what E does, if anything) */
export const QUIRKS = {
  skiff: { name: 'Snap turn', key: 'snap', text: 'E at speed: flick round in a sliding 180°, the way you’re steering (left if you aren’t). Boost is just boost.' },
  dinghy: { name: 'Rubber fender', key: 'hop', text: 'Bounces off walls without losing speed and hops off other boats’ wakes. E: hop.' },
  runabout: { name: 'Rooster tail', text: 'Boost throws a huge plume of spray that rocks the boats around you. Hard knocks cost it more speed.' },
  fanboat: { name: 'Air rudder', text: 'Nothing under the water: it slides like it’s on ice. The rudders steer the propeller’s blast, so keep the throttle on to turn; let go and it glides on sideways. Hold a long drift for a score.' },
  speedboat: { name: 'Jump the shark', key: 'skier', text: 'E: the Fonz takes the tow line. Keep above 16 kn on open water and he jumps three sharks. E again: back aboard.' },
  taxi: { name: 'Radio dispatch', key: 'radio', text: 'E: radio for a fare from wherever you are. Fares pay 1.5×.' },
  topo: { name: 'Cargo hold', key: 'cargo', text: 'E: unload the hold to run light and quick. Stop by a quay and press E to load up: loaded, nothing knocks you about.' },
  rubbish: { name: 'Grab crane', key: 'crane', text: 'The city’s rubbish floats about the canals while you’re aboard (on the minimap): bags, crates, planks, tyres. Stop beside a piece and press E: the little crane swings out, grabs it and drops it on the skip. Paid by weight.' },
  market: { name: 'Market run', key: 'sell', text: 'E: the arrow and a gold route line take you to the nearest café terrace or market stand on the quays. Stop alongside and E sells the whole load at once (€5–12 a crate, more at cafés, half as much again at the morning market). Twelve crates; one more is packed every 20 s.' },
  police: { name: 'Siren', key: 'siren', text: 'E: blue lights and siren. Boats ahead pull over and wait.' },
  ambulance: { name: 'Emergency call', key: 'call', text: 'E: take an emergency call and race the patient to hospital; the siren clears the way.' },
  gondola: { name: 'Serenade', key: 'sing', text: 'E: your gondolier sings and people on the quays stop to listen. Fares pay double; boost rows hard.' },
  sailboat: { name: 'Spinnaker', key: 'tack', text: 'Boost hoists a spinnaker that pulls hard with the wind behind you. E: quick tack.' },
  vaporetto: { name: 'Water bus line', key: 'horn', text: 'You run a line: the panel up top names the next stop and the timetable. Pull up there and stop, and riders get on and off (€2 a ticket). On time pays a bonus, and the streak grows it. E: the horn; sound it as you come in and more riders come running.' },
  hydrofoil: { name: 'Foils', text: 'Boost (Shift) past 40 kn on open water and it rises onto its foils and flies: the drag all but vanishes and it gathers speed to about 115 kn. Another boat’s wake across the foils, or a knock, drops it back in.' },
  fireboat: { name: 'Water cannons', key: 'cannons', text: 'Fires break out about the city while you’re aboard: follow the smoke. E: both cannons on and off, the bow one ahead and the stern one astern, blue lights flashing; each swings onto a fire within 45 m (and they soak anyone else in the way).' },
  duck: { name: 'Amphibious', text: 'Drives straight up any island’s beach and on across the fields, round the houses (not up the mountains, or the city’s quays). Slow on land, wobbly afloat.' },
  seaplane: { name: 'Take off', key: 'fly', text: 'E at 30 kn with clear water ahead: take off and fly anywhere, over the city and the mountains. E again to come down: it only lands on open water. Needs wide water to taxi (the wings).' },
  heli: { name: 'Lift off', key: 'fly', text: 'E: straight up to cruising height from anywhere, and fly at up to 189 kn. E again to come straight down onto whatever is below: water, a quay, a square or a roof. On the water the rotor pushes it along slowly; on land it stays put until you lift off. V in the air: swap to the seaplane.' },
  minisub: { name: 'Dive', key: 'dive', text: 'E: down a level, surface → periscope depth → deep, and E again back up. Canals are periscope depth at most; only the open lagoon is deep enough to dive, and it comes up by itself when the bottom rises ahead or the tide goes out. Surface only in the river locks. Slower under water. G: a sonar ping shows the boats, fish and salvage round about on the minimap. V under water: swap to the tourist sub.' },
  tourist: { name: 'Dive', key: 'dive', text: 'E: down a level, surface → periscope depth → deep, and E again back up. It needs the wide canals for periscope depth, and the open lagoon to dive; it comes up by itself when the bottom rises ahead. Surface only in the river locks. G: sonar ping. V under water: swap to the mini-sub.' },
  military: { name: 'Dive', key: 'dive', text: 'E: down a level, surface → periscope depth → deep, and E again back up. Only the lakes are deep enough even for periscope depth; out in the deepest water it goes right down, under the cruise ship’s keel. G: sonar ping. B (surfaced): the big ships; V: back to your boat.' },
  garbage: { name: 'Crane', key: 'crane', text: 'Stop beside floating junk (on the minimap) and press E: the crane grabs it and drops it in the hold. Paid by weight. B: the next big ship; V: back to your boat.' },
  cruise: { name: 'Helicopter', key: 'heli', text: 'E: the helicopter on the foredeck lifts off, flies a lap round the ship and lands again. E while it’s up: the ship’s horn, and everything ahead gets out of the way. B: the next big ship; V: back to your boat.' },
  liner: { name: 'Ship’s whistle', key: 'foghorn', text: 'E: a long blast on the whistle and everything ahead gets out of the way. Switch to the cinematic camera for something special. L: the hidden boats, or back to your boat.' },
  iron: { name: 'Over the side', key: 'ore', text: 'E: a hold of iron ore goes over the side, and lighter, she rides higher and runs faster: about 14 kn laden, 18 empty. With all three holds empty, E loads her again. Switch to the cinematic camera for something special. L: the hidden boats, or back to your boat.' },
  sharkboat: { name: 'Chum and barrels', key: 'chum', text: 'Out on open water, E: chum over the side, and before long a fin comes up and circles the boat. E then: the harpoon, a yellow barrel on the line, and the barrel shows where it runs until the line parts. Switch to the cinematic camera for something special. L: the hidden boats, or back to your boat.' },
  tourboat: { name: 'Flare and signal fire', key: 'flare', text: 'E: a red flare up over the boat, hanging there burning, and a smoky signal fire lit in the cockpit for half a minute; E again for another flare. Others see them both. Switch to the cinematic camera for something else.' },
  lifeboat: { name: 'The tiger', key: 'tiger', text: 'E, in turn: the tiger roars and boats ahead scatter; the man throws it a fish; flying fish burst over the boat, a few euros’ worth landing aboard; and, going slowly, the tiger swims round you. Fed, it purrs, and in the end lies at his feet. Forgotten about, it’s grumpy again. Switch to the cinematic camera for something else.' },
  steamboat: { name: 'Whistles', key: 'toot', text: 'E: the three whistles, one after another, and boats ahead get out of the way; she squashes down and springs clean out of the water, over wakes and small boats; and the world turns into an old black and white film, until the next E brings the colour back. Her song plays while you are aboard.' },
  barge: { name: 'Foghorn', key: 'foghorn', text: 'E: sound the foghorn and boats ahead scatter. Anything small that won’t move is simply shoved aside: it weighs 8,000 tonnes. Alongside an ore dock, E loads a hold of ore to sell.' },
  yacht: { name: 'Party', text: 'The music and the dancers come with it. L: the hidden boats, or back to your boat.' },
  galleon: { name: 'Up is down', key: 'flip', text: 'It sails as the sailboat does, only faster: across the wind, not into it, boost pulling hard with the wind behind you, and G for a quick tack. E: it rolls right over and drives on upside down, whatever the wind, masts under the water and keel to the sky, the view rolling with it; E again rolls it back. Its song plays while you are aboard. L: the hidden boats, or back to your boat.' },
  carrier: { name: 'Launch the fighter', key: 'launch', text: 'E: the fighter on the bow catapult is flung off the deck and you fly it: W/S for speed, Shift for the afterburner. E over open water brings the carrier to you, lined up to land: 1 guided (it comes up dead ahead: hold your heading, it holds the glide slope) or 2 automatic. Crash, and you are back aboard. B: the next big ship; V: back to your boat.' },
  jet: { name: 'Carrier landing', key: 'land', text: 'Faster than the seaplane, and it turns tight: about 400 kn, 600 with Shift on the afterburner. It holds its height by itself. E: where to land. Within 6 km, your own carrier or a sea fortress’s runway (then you are back in your last small boat, at its berth); or call the carrier to you, for a guided landing (dead ahead, hold your heading) or an automatic one. Fly into anything and you are back on the carrier. V: the seaplane, still flying (one way: the carrier goes).' },
  rocket: { name: 'Fortress landing', key: 'land', text: 'The fastest thing in the sky: about 540 kn, 1111 with Shift on full burn. It holds its height by itself. E: where to land. Within 6 km of a sea fortress, its runway; or a carrier comes to you to land on (then you drive the carrier). Fly into anything and you are back in your boat at the flight line. V: the seaplane, still flying.' },
  milheli: { name: 'Lift off and land', key: 'fly', text: 'Like the sea helicopter, only faster (up to 230 kn) and quicker to turn. E: straight up, and E again to come down: on land only, a quay, a square, a roof or a deck. Over water it slides across to land close by, or stays up. Set it down on its pad at a sea fortress and you are back in your boat. V: the sea helicopter (one way).' },
  yellowsub: { name: 'Dive', key: 'dive', text: 'E: down a level, surface → periscope depth → deep, and E again back up, as the other subs do; its song plays while you are aboard. L: the hidden boats, or back to your boat.' },
};

const RESTOCK = 20; // s: the fruit boat packs another crate
const SELL_D = 16; // m: as close to a buyer as the fruit boat sells from (and where its route there ends)
const STOP_NAMES = ['Molo Grande', 'Ponte dei Mercanti', 'Belle Arti', 'San Fosco', 'Ca’ Dorata', 'Cantieri', 'Giardinetti', 'San Tobia', 'Madonna del Porto', 'Riva delle Chiatte'];

// the speedboat's skier jumping the sharks: s of fins up ahead of him first, s in the air, m high, and about how many
// s from landing to the next fins
const FINS_T = 1.8, LEAP_T = 1.7, LEAP_H = 3.4, JUMP_EVERY = 14;

export class Abilities {
  constructor(game) {
    this.g = game;
    this.lightMats = [0x2f6bff, 0xff2a2a].map((c) => new THREE.SpriteMaterial({ color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    const sb = new MeshBuilder(false);
    modelWaterSkier(sb);
    this.skierMesh = new THREE.Mesh(sb.build(), game.boatMat);
    this.skierMesh.castShadow = true;
    this.rope = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 1), new THREE.MeshBasicMaterial({ color: 0xf2efe6 }));
    this.t = 0;
    this.reset();
  }

  reset() {
    this._sirenOff();
    if (this.singing) this.g.audio.serenade(false);
    this.singing = false;
    this._skierOff();
    this.snap = 0; this.snapCool = 0; this.prevBoost = false;
    this.tack = null;
    this.hopCool = 0;
    this.clearCool = 0;
    this.riders = 0;
    this.served = new Map(); // stand id -> time it was last served
    if (this.line) this.g.ui.jobHide();
    this.line = null; // the vaporetto's next stop: { st, name, t, horned, dwell }
    this.lineStreak = 0;
    this.lineLook = 0;
    this.spin = 0;
    this.drift = null;
    this.driftMsg = null;
    if (this.g.pedestrians) this.g.pedestrians.listen = null;
  }

  /** a game at an attraction starts: whatever E had going (the skier, a siren, a song) is put away; what it was, for resume */
  suspend() {
    const was = { type: this.g.player.type, skier: !!this.skier, siren: !!this.siren, singing: this.singing };
    this.reset();
    return was;
  }

  /** the game's over: what E had going comes back, if you're in the same boat */
  resume(was) {
    const p = this.g.player;
    if (!was || was.type !== p.type) return;
    if (was.skier) this._skierOn(p);
    if (was.siren) this._sirenOn(p);
    if (was.singing) { this.singing = true; this.g.audio.serenade(true); }
  }

  /** the fruit boat's hold panel, above the speedometer: crates aboard and the next one's countdown */
  _holdPanel(st) {
    const el = this._hold || (this._hold = {
      box: document.getElementById('hold'), crates: document.getElementById('hold-crates'),
      n: document.getElementById('hold-n'), bar: document.getElementById('hold-bar'), next: document.getElementById('hold-next'),
    });
    if (!el.box) return;
    if (!st) { el.box.classList.add('hidden'); this._holdKey = ''; return; }
    el.box.classList.remove('hidden');
    const left = Math.ceil(RESTOCK - st.t), key = st.crates + ':' + left;
    if (key === this._holdKey) return;
    this._holdKey = key;
    if (el.crates.children.length !== 12) el.crates.innerHTML = '<i></i>'.repeat(12);
    [...el.crates.children].forEach((c, i) => c.classList.toggle('on', i < st.crates));
    el.n.textContent = `${st.crates} / 12 crates`;
    el.bar.style.width = st.crates >= 12 ? '100%' : `${Math.round((st.t / RESTOCK) * 100)}%`;
    el.next.textContent = st.crates >= 12 ? 'Hold full' : `Next crate in ${left} s`;
  }

  /** a new boat: drop the old boat's quirk state */
  onBoat(p) {
    if (p.type !== 'market') this._holdPanel(null);
    this.reset();
    const prev = this.special;
    if (prev && prev.dispose) prev.dispose(p);
    const K = SPECIAL[p.type];
    // (the same boat rebuilt, say in new paint: it carries on where it was)
    // (one flier to the other in mid-air, V: the new one carries on flying)
    this.special = K ? new K(this.g, p, prev instanceof K || (K.flier && prev && prev.constructor.flier) ? prev : null) : null;
    this.g.jobs.cancelCargo(null);
    this.g.jobs.onCargoLoaded = () => this._load(this.g.player);
    if (p.cargo) { p.loaded = true; p.cargo.visible = true; }
  }

  get quirk() {
    return QUIRKS[this.g.player.type] || QUIRKS.dinghy;
  }

  // ---- E ----
  /** what the special boat wants to say on the prompt pill, if anything */
  get prompt() {
    const s = this.special;
    const play = this.g.attractions?.prompt(this.g.player); // (stopped in an attraction's ring: attractions/)
    if (play) return play;
    const berth = this.g.fortress?.prompt(this.g.player); // (stopped in a sea fortress's flight-line berth: life/fortressLife.js)
    if (berth) return berth;
    const ore = this.g.oreDock?.prompt(this.g.player); // (alongside an ore dock: life/oreDockLife.js)
    if (ore) return ore;
    if (s && s.msg) return { text: s.msg, key: !!s.msgKey };
    return this.g.player.type === 'market' ? this._sellPrompt(this.g.player) : null;
  }

  /** the fruit boat alongside a buyer: the E to sell (or why not yet). The buyer looked up a couple of times a second */
  _sellPrompt(p) {
    const now = performance.now();
    if (!this._buyerAt || now - this._buyerAt > 400) { this._buyerAt = now; this._buyer = this._nearBuyer(p); }
    const near = this._buyer;
    if (!near || Math.hypot(near.x - p.x, near.z - p.z) >= SELL_D) return null;
    const st = this.stall || (this.stall = { crates: 12, t: 0 });
    if (st.crates <= 0) return { text: `Sold out: the next crate is packed in ${Math.ceil(RESTOCK - st.t)} s`, key: false };
    if (p.speed > 1.5) return { text: `Slow down alongside the ${near.label} to sell`, key: false };
    return { text: `Sell ${st.crates} crate${st.crates > 1 ? 's' : ''} to the ${near.label}`, key: true };
  }

  trigger(p) {
    const g = this.g, ui = g.ui, q = QUIRKS[p.type];
    if (g.attractions?.trigger(p)) return; // (in an attraction's ring: play it, whatever else is near)
    if (g.fortress?.launch(p)) return; // (in a sea fortress's flight-line berth: the rocket plane)
    if (g.oreDock?.trigger(p)) return; // (under an ore dock's chutes: load, or sell)
    if (E_TROPHY[p.type]) g.achievements.unlock(E_TROPHY[p.type]); // (a hidden boat's E: missions/achievements.js)
    if (this.special && this.special.trigger) return this.special.trigger(p);
    switch (q && q.key) {
      case 'hop':
        if (p.speed > 3 && p.hop(2.4 + Math.min(1.5, p.speed * 0.08))) { g.audio.whoosh(); ui.toast('Hop!', 900); }
        else ui.toast(`${q.name}: ${q.text} (get moving to hop)`, 3600);
        return;
      case 'snap':
        if (p.forwardSpeed > 4 && this.snapCool <= 0) this.wantSnap = true;
        else if (p.forwardSpeed <= 4) ui.toast('Get moving to snap round', 1400);
        return;
      case 'skier':
        if (this.skier) { this._skierOff(); ui.toast('Skier back aboard'); } else this._skierOn(p);
        return;
      case 'radio':
        if (g.trials.active) return ui.toast('Not during a trial');
        if (!g.jobs.dispatch(p, 'taxi')) ui.toast(g.jobs.taxi ? 'You already have a fare' : 'No calls right now: try again in a moment');
        return;
      case 'cargo':
        if (p.loaded) {
          p.loaded = false; p.cargo.visible = false;
          // then off to the nearest loading dock for more (T cancels the run)
          if (!g.trials.active && g.jobs.startCargoRun(p, g.world)) ui.toast('Hold unloaded! Head to the loading dock for more cargo (T to cancel)', 3200);
          else ui.toast('Hold unloaded: running light and quick');
        } else if (p.speed < 1 && sdfWorld(p.x, p.z) < p.beam * 0.5 + 3) {
          this._load(p);
        } else ui.toast('Stop alongside a quay to load cargo');
        return;
      case 'sell': {
        const st = this.stall || (this.stall = { crates: 12, t: 0 });
        const near = this._nearBuyer(p);
        if (!near) return ui.toast('No café or market stand anywhere near: try the city canals', 3000);
        // alongside a café terrace or a market stand: the whole load goes at once
        if (near.d < SELL_D) {
          if (p.speed > 1.5) return ui.toast(`Stop alongside the ${near.label} to sell`, 2200);
          if (st.crates <= 0) return ui.toast(`Sold out! A crate is packed every ${RESTOCK} s (next in ${Math.ceil(RESTOCK - st.t)} s)`, 2600);
          const morning = cityPhase(g.clock).id === 'market';
          let eur = 0;
          for (let k = 0; k < st.crates; k++) eur += (near.kind === 'cafe' ? 6 : 5) + Math.random() * 6;
          eur = Math.round(eur * (morning ? 1.5 : 1));
          const n = st.crates;
          st.crates = 0; st.t = 0;
          g.jobs.earn(eur);
          g.audio.chime(3);
          g.marketLead = null;
          ui.toast(`Sold all ${n} crate${n > 1 ? 's' : ''} to the ${near.label}! +€${eur}${morning ? ' (market morning: half as much again)' : ''}. The hold restocks a crate every ${RESTOCK} s`, 4500);
          return;
        }
        // anywhere else: off to the nearest one, with the arrow and the route line
        g.marketLead = { x: near.x, z: near.z, label: near.label[0].toUpperCase() + near.label.slice(1) };
        ui.toast(`The nearest buyer is a ${near.label}, ${Math.round(near.d)} m away: follow the arrow and the gold line, then E to sell the lot`, 4000);
        return;
      }
      case 'siren':
        if (this.siren) { this._sirenOff(); ui.toast('Siren off'); } else { this._sirenOn(p); ui.toast('Siren on: boats ahead pull over'); }
        return;
      case 'call':
        if (g.jobs.taxi && g.jobs.taxi.kind === 'emergency') { if (this.siren) this._sirenOff(); else this._sirenOn(p); return; }
        if (g.trials.active) return ui.toast('Not during a trial');
        if (!g.jobs.dispatch(p, 'emergency')) ui.toast(g.jobs.taxi ? 'Finish this fare first' : 'All quiet: no emergencies right now');
        return;
      case 'sing':
        this.singing = !this.singing;
        g.audio.serenade(this.singing);
        ui.toast(this.singing ? 'Your gondolier starts to sing' : 'The song ends');
        if (!this.singing) g.pedestrians.listen = null;
        return;
      case 'tack':
        this.quickTack(p, 3);
        ui.toast('Ready about… tacking through the wind', 1800);
        return;
      case 'horn':
        g.audio.horn(false);
        g.mp.event('horn');
        g.traffic.clearWay(p, { radius: 70, hold: 3, shift: 1.5 });
        if (this.line && Math.hypot(this.line.st.water[0] - p.x, this.line.st.water[1] - p.z) < 180) { this.line.horned = true; ui.toast(`Toot! They’ve heard you at ${this.line.name}: more riders are coming down to the stop`, 2400); }
        else ui.toast('Toot!', 1200);
        return;
      case 'foghorn':
        if (this.clearCool > 0) return;
        this.clearCool = 2.5;
        g.audio.horn(true);
        g.mp.event('fog');
        g.traffic.clearWay(p, { radius: 330, cone: true, hold: 9, shift: 7 });
        ui.toast('BWAAAH');
        return;
      default:
        ui.toast(`${q ? q.name : 'Its own move'}: ${q ? q.text : ''}`, 3200);
    }
  }

  /** the fruit boat's nearest buyer: a market stand, or a café terrace on the quay (in the cells loaded round you);
   * { x, z (the water alongside), d, kind, label } */
  _nearBuyer(p) {
    const g = this.g;
    let best = null;
    const f = g.jobs.nearFruit(p.x, p.z);
    if (f) best = { x: f.water[0], z: f.water[1], d: f.d, kind: 'stand', label: `market stand at ${f.name}` };
    for (const c of g.world.cells.values()) {
      for (const cf of (c.data && c.data.cafesW) || []) {
        const d0 = Math.hypot(cf.x - p.x, cf.z - p.z);
        if (best && d0 > best.d + 20) continue;
        // the water alongside the terrace
        let w = null;
        for (let r = 2; r <= 16 && !w; r += 1) for (let a = 0; a < 8 && !w; a++) {
          const x = cf.x + Math.cos((a / 8) * Math.PI * 2) * r, z = cf.z + Math.sin((a / 8) * Math.PI * 2) * r;
          if (sdfWorld(x, z) > 1.6) w = [x, z];
        }
        if (!w) continue;
        const d = Math.hypot(w[0] - p.x, w[1] - p.z);
        if (!best || d < best.d) best = { x: w[0], z: w[1], d, kind: 'cafe', label: 'café terrace' };
      }
    }
    return best;
  }

  _load(p) {
    if (!p.cargo) return;
    p.loaded = true; p.cargo.visible = true;
    this.g.jobs.cancelCargo(null);
    this.g.audio.chime(2);
    this.g.ui.toast('Cargo loaded: heavy and steady');
  }

  /** round through the wind to the same angle on the other side, by itself, in t seconds at most (see preStep) */
  quickTack(p, t) { this.tack = { target: wrap(p.heading + 2 * windRel(p.heading)), t }; }

  // ---- before each physics step: handling mods and assisted steering ----
  preStep(dt, p, ctrl) {
    const m = { thrust: 1, boost: 1, drag: 1, latDrag: 1, turn: 1, response: 1 };
    this.prevBoost = !!ctrl.boost;
    this.snapCool -= dt;
    switch (p.type) {
      case 'skiff':
        // snap turn: E at speed (see trigger), the way you're steering, or to the left if you aren't
        if (this.wantSnap) {
          this.wantSnap = false;
          this.snaps = (this.snaps || 0) + 1; // (the guided voyage watches for one)
          if (p.forwardSpeed > 4 && this.snapCool <= 0) {
            this.snap = 0.62;
            this.snapCool = 1;
            p.yawRate = -(Math.abs(ctrl.steer) > 0.15 ? Math.sign(ctrl.steer) : -1) * 5;
            this.g.audio.whoosh();
          }
        }
        if (this.snap > 0) {
          this.snap -= dt;
          Object.assign(m, { thrust: 0.45, boost: 1 / 1.6, latDrag: 0.12, response: 0.06 });
        }
        break;
      case 'topo':
        if (!p.loaded) Object.assign(m, { thrust: 1.35, turn: 1.2, response: 1.25 });
        else Object.assign(m, { keep: 0.99, bounce: 0.08 });
        break;
      case 'galleon':
      case 'sailboat': {
        if (!p.sailing) { this.tack = null; break; } // (the galleon with its masts under)
        // the spinnaker only draws with the wind from astern; elsewhere boost does little
        const k = smooth(1.75, 2.6, Math.abs(windRel(p.heading)));
        m.boost = (1 + 1.5 * k) / 1.6;
        this.spin = k;
        if (this.tack) {
          // (allowing for the swing already on it: a long hull goes on turning a good while after the helm's put over)
          const err = wrap(this.tack.target - p.heading - p.yawRate / (p.spec.response * 2.5));
          this.tack.t -= dt;
          if ((Math.abs(err) < 0.08 && Math.abs(p.yawRate) < 0.15) || this.tack.t <= 0) this.tack = null;
          else {
            ctrl = { ...ctrl, steer: Math.max(-1, Math.min(1, -err * 2)) };
            Object.assign(m, { turn: 2.2, response: 2.5, drag: 0.4 });
          }
        }
        break;
      }
    }
    if (this.special && this.special.pre) ctrl = this.special.pre(dt, p, m, ctrl) || ctrl;
    p.mods = m;
    return ctrl;
  }

  // ---- every frame, after physics ----
  update(dt, p) {
    const g = this.g;
    this.t += dt;
    this.hopCool -= dt;
    this.clearCool -= dt;
    if (p.landed) { g.spray.burst(p.x, p.z, 0, 0, Math.max(0.8, Math.min(3, p.landed * 0.5))); p.landed = 0; }

    // spinnaker up while boosting downwind
    if (p.spinnaker) {
      const up = p.boosting && this.spin > 0.3;
      const s = p.spinnaker.scale.y + ((up ? 1 : 0.01) - p.spinnaker.scale.y) * Math.min(1, dt * 2.5);
      p.spinnaker.visible = s > 0.05;
      p.spinnaker.scale.set(-Math.sign(p.boom || 1) * s, s, s);
    }

    switch (p.type) {
      case 'dinghy': this._wakeHop(p); break;
      case 'runabout': if (p.boosting && p.speed > 7) this._roosterTail(dt, p); break;
      case 'speedboat': if (this.skier) this._skierUpdate(dt, p); break;
      case 'market': {
        const st = this.stall || (this.stall = { crates: 12, t: 0 });
        if (st.crates < 12 && (st.t += dt) >= RESTOCK) { st.t = 0; st.crates++; }
        this._holdPanel(st);
        break;
      }
      case 'gondola':
        if (this.singing) { g.audio.serenadeTick(); g.pedestrians.listen = { x: p.x, z: p.z }; }
        break;
      case 'ambulance': {
        const call = g.jobs.taxi && g.jobs.taxi.kind === 'emergency';
        if (call && !this.siren && !this._autoSiren) { this._sirenOn(p); this._autoSiren = true; }
        if (!call && this._autoSiren) { this._sirenOff(); this._autoSiren = false; }
        break;
      }
      case 'vaporetto': if (!g.attractions.on) this._line(dt, p); break;
      case 'fanboat': this._fan(dt, p); break;
    }
    if (this.special && this.special.update) this.special.update(dt, p);
    if (this.siren || this.beacons) {
      // alternate the two light pods
      const on = Math.floor(this.t * 6) % 2;
      this.lights.forEach((l, k) => { l.material.opacity = (k % 2) === on ? 1 : 0.1; });
    }
    // boats ahead keep pulling over
    if (this.siren) g.traffic.clearWay(p, { radius: 90, cone: true, hold: 1.2, shift: 1.8 });
  }

  // ---- fan boat: prop wash, and drifts (sliding sideways) scored as you hold them ----
  _fan(dt, p) {
    const g = this.g;
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading), rx = fz, rz = -fx;
    // the propeller blows a mist off the water behind it
    if (p.throttle > 0.35) {
      const n = Math.round(40 * p.throttle * dt + Math.random() * 0.6);
      for (let i = 0; i < n; i++) {
        const r = (Math.random() - 0.5) * 2.2;
        g.spray.spawn(p.x - fx * 3.2 + rx * r, 0.25, p.z - fz * 3.2 + rz * r,
          -fx * (4 + p.throttle * 6) + rx * r, 0.8 + Math.random() * 1.2, -fz * (4 + p.throttle * 6) + rz * r, 0.7 + Math.random() * 0.5, 0.5 + Math.random() * 0.3);
      }
    }
    const sideways = p.speed > 4.5 && (p.slip || 0) > 0.38;
    if (sideways) {
      const D = (this.drift ||= { t: 0, d: 0, max: 0, calm: 0 });
      D.t += dt; D.d += p.speed * dt; D.max = Math.max(D.max, p.slip); D.calm = 0;
      // a sheet of spray off the edge it's sliding into
      const sg = Math.sign(p.vl || 1);
      const n = Math.round(70 * dt * Math.min(1.5, p.speed / 10));
      for (let i = 0; i < n; i++) {
        const u = (Math.random() - 0.5) * 4.4;
        g.spray.spawn(p.x + rx * sg * 1.25 + fx * u, 0.2, p.z + rz * sg * 1.25 + fz * u,
          rx * sg * (2 + Math.random() * 3) + p.vx * 0.3, 1.8 + Math.random() * 2.2, rz * sg * (2 + Math.random() * 3) + p.vz * 0.3, 0.6 + Math.random() * 0.5, 0.45 + Math.random() * 0.3);
      }
      this.driftMsg = D.t > 0.6 ? `Drift ${Math.round(D.d)} m · ${Math.round((D.max * 180) / Math.PI)}°` : null;
    } else if (this.drift) {
      const D = this.drift;
      D.calm += dt;
      if (D.calm > 0.35) {
        this.drift = null;
        this.driftMsg = null;
        if (D.d > 14) {
          const deg = Math.round((D.max * 180) / Math.PI);
          const score = Math.round(D.d * (1 + D.max));
          let best = 0;
          try { best = Number(localStorage.getItem('acqua-lenta-drift-v1')) || 0; } catch { /* ignore */ }
          const record = score > best;
          if (record) try { localStorage.setItem('acqua-lenta-drift-v1', String(score)); } catch { /* ignore */ }
          g.audio.chime(record ? 3 : 1);
          g.ui.toast(`Drift! ${Math.round(D.d)} m sideways at up to ${deg}° · ${score} points${record ? ' · your best yet' : ` (best ${best})`}`, 2600);
          if (g.achievements) g.achievements.note('drift', { dist: D.d, score });
        }
      }
    }
  }

  // ---- dinghy: hop when crossing another boat's wake at speed ----
  _wakeHop(p) {
    if (this.hopCool > 0 || p.speed < 6.5 || p.air > 0) return;
    const crossing = this.g.traffic.boats.some((b) => Math.abs(Math.sin(p.heading - b.heading)) > 0.35 && onWake(b, p.x, p.z, 28));
    if (crossing && p.hop(1.4 + Math.min(1.6, p.speed * 0.07))) this.hopCool = 0.8;
  }

  // ---- runabout: rooster tail plume + rocking the neighbours ----
  _roosterTail(dt, p) {
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    const sx = p.x - fx * p.L * 0.55, sz = p.z - fz * p.L * 0.55;
    const n = Math.round(90 * dt);
    for (let i = 0; i < n; i++) {
      const r = (Math.random() - 0.5) * 1.4;
      this.g.spray.spawn(sx + fz * r * 0.3, 0.3, sz - fx * r * 0.3,
        -fx * p.speed * 0.35 + fz * r, 5 + Math.random() * 4, -fz * p.speed * 0.35 - fx * r, 1.1 + Math.random() * 0.5, 0.55 + Math.random() * 0.35);
    }
    for (const b of this.g.traffic.boats) {
      const dx = b.x - p.x, dz = b.z - p.z;
      if (dx * dx + dz * dz < 22 * 22) b.rock = Math.max(b.rock || 0, 1);
    }
  }

  // ---- speedboat: water-skier on a tow line ----
  _skierOn(p) {
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    this.skier = { x: p.x - fx * 9, z: p.z - fz * 9, heading: p.heading, swing: 0, y: TIDE.h - 0.6, down: 0, wait: 4, jump: null, out: 0, waterY: TIDE.h - 0.6, boatX: p.x, boatZ: p.z };
    this.g.scene.add(this.skierMesh, this.rope);
    this.skierSharks ||= Array.from({ length: 3 }, () => { const shark = makeShark(this.g.boatMat, true); shark.scale.setScalar(0.55); return shark; });
    for (const shark of this.skierSharks) { shark.visible = false; this.g.scene.add(shark); }
    p.camExtra = 9;
    p.camLookBack = 5;
    this.g.ui.toast('The Fonz is out! Above 16 kn on open water: jump the sharks');
  }

  _skierOff() {
    if (!this.skier) return;
    this.skier = null;
    this.g.player.camExtra = 0;
    this.g.player.camLookBack = 0;
    for (const shark of this.skierSharks) this.g.scene.remove(shark);
    this.g.scene.remove(this.skierMesh, this.rope);
  }

  _skierUpdate(dt, p) {
    const s = this.skier;
    // from the boat as it's drawn, between physics steps (game.js _blend): from where the physics has it, the skier
    // shook a third of a metre against the boat every frame on any screen that isn't 60 Hz, and looked blurred
    const { x: bx, z: bz, heading } = this.g._viewBody();
    const fx = Math.sin(heading), fz = Math.cos(heading);
    const sc = p.spec.scale || 1;
    const tow = p.info.tow || [0, 1.2, -p.L * 0.45];
    const tx = bx + fx * tow[2] * sc, tz = bz + fz * tow[2] * sc, ty = TIDE.h + tow[1] * sc + p.heave;
    // swing out wide on the turns (opposite the turn), easing back to straight behind
    s.swing += (Math.max(-1.1, Math.min(1.1, p.yawRate * 1.6)) - s.swing) * Math.min(1, dt * 1.3);
    // Carry the tow with the boat before easing the swing: otherwise speed adds metres of lag.
    s.x += bx - s.boatX; s.z += bz - s.boatZ;
    s.boatX = bx; s.boatZ = bz;
    const up = s.down <= 0 && p.speed > 6;
    const clear = sdfWorld(s.x, s.z) > 12 && sdfWorld(bx, bz) > 12, ready = clear && up && p.speed > 8;
    // on open water the line pays out and he cuts across to one side: clear of the black boat and its white wake, so
    // he and the sharks have blue sea behind them. In the canals he's on a short line straight behind
    s.out += ((ready ? 1 : 0) - s.out) * Math.min(1, dt * 0.9);
    const LEN = 4.5 + 4 * s.out;
    const cut = 0.32 * Math.min(1, this.g.camera.aspect) * s.out; // (less on an upright phone: he'd be off its edge)
    const a = heading + Math.PI + s.swing + cut;
    const wx = tx + Math.sin(a) * LEN, wz = tz + Math.cos(a) * LEN;
    s.x += (wx - s.x) * Math.min(1, dt * 4);
    s.z += (wz - s.z) * Math.min(1, dt * 4);
    s.heading = Math.atan2(tx - s.x, tz - s.z);
    const hop = this._sharkJump(dt, s, ready, clear, heading);
    s.waterY += ((TIDE.h + (up ? 0 : -0.95)) - s.waterY) * Math.min(1, dt * 2.5);
    s.y = s.waterY + hop;
    if (s.down > 0) s.down -= dt;
    // wipe out on a wall or a boat
    if (s.down <= 0 && s.y > -0.3 && sdfWorld(s.x, s.z) < 0.6) {
      s.down = 3;
      this.g.spray.burst(s.x, s.z, 0, 0, 2.2);
      this.g.audio.bump(2);
      this.g.ui.toast('Wipe out! The skier’s fine, just wet');
    }
    const lean = up ? -0.35 - Math.abs(s.swing) * 0.2 : 0;
    this.skierMesh.position.set(s.x, s.y, s.z);
    this.skierMesh.rotation.set(lean, s.heading, -s.swing * 0.5, 'YXZ');
    if (up && !hop && p.speed > 8) this.g.spray.emitBoat('skier', dt, { x: s.x, z: s.z, heading: s.heading, speed: p.speed, yawRate: 0, throttle: 0.4, L: 1.6, beam: 0.5 }, 0.4);
    // rope from the tow post to the handle
    const hx = s.x + Math.sin(s.heading) * 0.45, hz = s.z + Math.cos(s.heading) * 0.45, hy = s.y + 1.05;
    const dx = tx - hx, dy = ty - hy, dz = tz - hz;
    const len = Math.hypot(dx, dy, dz);
    this.rope.position.set((tx + hx) / 2, (ty + hy) / 2, (tz + hz) / 2);
    this.rope.scale.set(1, 1, len);
    this.rope.lookAt(tx, ty, tz);
  }

  /** the jump: s.jump runs from -FINS_T (three fins come up ahead of him) through 0 (he leaves the water, and they
   *  lunge up under him, jaws open) to LEAP_T (he's down again, past them). Returns how high he is over the water */
  _sharkJump(dt, s, ready, clear, heading) {
    if (s.jump == null) {
      if (!ready || (s.wait -= dt) > 0) return 0;
      s.jump = -FINS_T;
    }
    const was = s.jump, off = was < 0 && was + dt >= 0; // off: the frame he takes off in
    s.jump += dt;
    if (s.jump < 0 && !ready) { s.jump = null; s.wait = 3; } // (slowed down, or into the shallows: they go down again)
    else if (s.jump >= LEAP_T) {
      s.jump = null; s.wait = JUMP_EVERY * (0.8 + Math.random() * 0.4);
      this.g.spray.burst(s.x, s.z, 0, 0, 1.2);
    }
    const on = s.jump != null, fins = on ? Math.min(1, 1 + s.jump / FINS_T) : 0, t = on ? Math.max(0, s.jump / LEAP_T) : 0;
    const fx = Math.sin(heading), fz = Math.cos(heading);
    if (off) this.g.audio.splash(6);
    for (let i = 0; i < 3; i++) {
      const shark = this.skierSharks[i];
      shark.visible = on && clear;
      if (!shark.visible) continue;
      // he comes up on them and goes over: from ahead of him to behind
      // (closer together on an upright phone, to fit its width)
      const side = (i - 1) * 1.7 * Math.max(0.6, Math.min(1, this.g.camera.aspect)), along = 5 - fins * 1.5 - t * 7, lunge = Math.sin(Math.PI * t);
      const x = s.x + fz * side + fx * along, z = s.z - fx * side + fz * along;
      // up from below till only the dorsal shows, then head and shoulders out, then under again behind him
      const y = -1.1 + 0.85 * Math.min(1, fins * 2.5) + 0.75 * lunge - 6 * Math.max(0, t - 0.8);
      shark.position.set(x, TIDE.h + y, z);
      // (cruising a little across him, or from astern a fin is a line edge-on; then round to face him)
      shark.rotation.set(-0.75 * lunge, heading + Math.PI - 0.7 * (1 - lunge), 0, 'YXZ');
      shark.userData.jaw.rotation.x = 0.75 * lunge;
      if (off) this.g.spray.burst(x, z, 0, 0, 1);
    }
    return LEAP_H * Math.sin(Math.PI * t);
  }

  // ---- police / ambulance: lights + siren ----
  _sirenOn(p) {
    this.beaconsOn(p);
    this.siren = this.g.audio.siren(p.type === 'police' ? 'wail' : 'hilo');
    this.sirenBoat = p;
  }

  /** the flashing light pods alone (the fireboat's, while its cannons are on) */
  beaconsOn(p) {
    if (this.lights && this.lights.length) return;
    this.beacons = true;
    const pts = (p.info && p.info.lights) || [[0, 2, 0.5]];
    this.lights = pts.map((pt, k) => {
      const sp = new THREE.Sprite(this.lightMats[k % 2].clone());
      sp.scale.setScalar(0.9);
      sp.position.set(...pt);
      p.tilt.add(sp);
      return sp;
    });
  }

  beaconsOff() {
    this.beacons = false;
    for (const l of this.lights || []) { l.parent && l.parent.remove(l); l.material.dispose(); }
    this.lights = [];
  }

  _sirenOff() {
    if (this.siren) this.siren.stop();
    this.siren = null;
    this.beaconsOff();
  }

  // ---- vaporetto: a line, stop to stop on a timetable ----
  _stopName(st) { return STOP_NAMES[Math.abs(Math.round(st.quay[0] * 7 + st.quay[1] * 13)) % STOP_NAMES.length]; }

  _line(dt, p) {
    const g = this.g;
    if (!this.line) {
      if ((this.lineLook -= dt) > 0) return;
      this.lineLook = 3;
      // the next stop: a taxi stand 250-750 m off that hasn't been called at lately
      const c = [];
      g.jobs._around(p.x, p.z, 10, (cell) => { for (const st of cell.stands) {
        const d = Math.hypot(st.water[0] - p.x, st.water[1] - p.z), last = this.served.get(st.id);
        if (d > 250 && d < 750 && !(last !== undefined && this.t - last < 240)) c.push([st, d]);
      } });
      if (!c.length) return;
      const [st, d] = c[Math.floor(Math.random() * c.length)];
      // the timetable: the run at ~16 kn plus some slack
      this.line = { st, name: this._stopName(st), t: d / 8 + 28, horned: false, dwell: 0 };
      g.ui.jobShow();
      g.ui.toast(`Line ${1 + (Math.abs(st.id.length * 7) % 9)}: next stop ${this.line.name}, ${Math.round(d)} m`, 3200);
    }
    const L = this.line, dx = L.st.water[0] - p.x, dz = L.st.water[1] - p.z, d = Math.hypot(dx, dz);
    L.t -= dt;
    const bonus = 6 + 2 * Math.min(10, this.lineStreak);
    g.ui.jobUpdate({ title: `Next stop: ${L.name}`, time: L.t, dist: d, bearing: Math.atan2(dx, dz) - p.heading, at: L.st.water,
      sub: `${this.riders} aboard · ${L.t > 0 ? `on time: +€${bonus} bonus` : 'running late'}${this.lineStreak ? ` · streak ${this.lineStreak}` : ''}` });
    // alongside and stopped: the doors open
    if (d < 10 + p.beam * 0.5 && p.speed < 0.9) {
      if ((L.dwell += dt) < 1.2) return;
      const onTime = L.t > 0;
      const off = Math.min(this.riders, Math.ceil(this.riders * (0.3 + Math.random() * 0.5)));
      const on = Math.min(60 - (this.riders - off), 4 + Math.floor(Math.random() * 10) + (L.horned ? 4 : 0) + (onTime ? 2 : 0));
      this.riders += on - off;
      let pay = on * 2;
      if (onTime) { this.lineStreak++; pay += bonus; } else this.lineStreak = 0;
      g.jobs.earn(pay);
      g.audio.chime(onTime ? 2 : 1);
      this.served.set(L.st.id, this.t);
      g.ui.toast(`${L.name}: ${on} on, ${off} off · ${this.riders} aboard · +€${pay}${onTime ? ` (on time, streak ${this.lineStreak})` : ' (late: no bonus)'}`, 3500);
      this.line = null;
      this.lineLook = 1.5;
      g.ui.jobHide();
    } else L.dwell = 0;
  }

  /** the vaporetto's next stop, for the maps */
  get lineMarker() { return this.line ? { x: this.line.st.water[0], z: this.line.st.water[1], kind: 'dest' } : null; }

  _busStop(p) {
    if (p.speed > 0.8) return;
    const st = this.g.jobs.nearStand(p.x, p.z, 8 + p.beam * 0.5);
    if (!st) return;
    const last = this.served.get(st.id);
    if (last !== undefined && this.t - last < 90) return;
    this.served.set(st.id, this.t);
    const off = Math.min(this.riders, Math.floor(Math.random() * 6));
    const on = 2 + Math.floor(Math.random() * 8);
    this.riders += on - off;
    const fare = Math.round(on * 1.5 * 10) / 10;
    this.g.jobs.earn(fare);
    this.g.audio.chime(1);
    const name = STOP_NAMES[Math.abs(Math.round(st.quay[0] * 7 + st.quay[1] * 13)) % STOP_NAMES.length];
    this.g.ui.toast(`${name}: ${on} on, ${off} off · ${this.riders} aboard · +€${fare.toFixed(2)}`, 3000);
  }
}
