// The big map (M) and the "where am I" labels under both maps.
// Methods of Game (core/game.js), mixed into its prototype.
import { fmtXY } from '../../ui/ui.js';
import { fmtClock } from '../../environment/timeOfDay.js';
import { windNow, wind } from '../../environment/wind.js';
import { sdfWorld } from '../../world/layout.js';
import { whereAmI } from '../../world/whereAmI.js';
import { PLANES } from '../../boats/jet.js';
import { getSeed } from '../rng.js';
import { IS_TOUCH } from '../settings.js';

// what the map's markers are, for the legend and a tap on one
const MARKER_NAMES = {
  player: 'Other players', ping: 'Marked spots',
  taxi: 'Fares waiting', dest: 'Where to', dock: 'Cargo to collect', fire: 'Fires', debris: 'Floating junk', bottle: 'Message bottles',
  view: 'Viewpoints', sonar: 'Sonar contacts', lion: 'Lions', lionQuay: 'Lion Quay', fruit: 'Fruit stands', ferry: 'People stranded', raft: 'Rafts',
  'air-rescue': 'Sea rescue (helicopter)', 'air-taxi': 'Air taxi', 'air-race': 'Ring race', 'air-photo': 'Aerial photos', 'air-hospital': 'Hospital pad',
  'town-board': 'Town jobs', 'town-stop': 'Town job stops', berth: 'Flight line: the rocket plane', helipad: 'Flight line: the military helicopter',
};

export const mapMethods = {
  // the large map (M, or tap the minimap): north-up, scroll / pinch / buttons to zoom
  _toggleMap(open) {
    const el = document.getElementById('bigmap');
    this.bigMap = open;
    el.classList.toggle('hidden', !open);
    document.body.classList.toggle('map-open', !!open); // (the minimap's remove-pin button steps aside)
    this.mapRange = this.mapRange || 600;
    this._mapT = 1;
    if (open) this.hints.done('map');
  },

  /** everything the maps should show: jobs, plus fires and floating junk */
  _markers() {
    const a = this.jobs.markers, f = this.fires.markers.concat(this.airJobs.markers, this.townJobs.markers), j = this.salvage.markers, l = this.lions.markers;
    // in the fruit boat: the fruit stands round about
    const fr = [];
    if (this.player.type === 'market') this.jobs._around(this.player.x, this.player.z, 5, (c) => { for (const st of c.fruit) fr.push({ x: st.water[0], z: st.water[1], kind: 'fruit' }); });
    const vm = this.abilities && this.abilities.lineMarker;
    if (vm) fr.push(vm);
    const so = this.abilities && this.abilities.special && this.abilities.special.contacts; // (a sub's sonar echoes)
    if (so) fr.push(...so);
    fr.push(...this.mp.markers(), ...this.signals.markers, ...this.crew.markers); // (the other players in a shared world, the spots they've marked, the quay you're bound for with one)
    const cb = PLANES.includes(this.player.type) && this.carrierDeck.base; // (flying a plane: the carrier you left)
    if (cb) fr.push({ x: cb.x, z: cb.z, kind: 'carrier' });
    fr.push(...this.fortress.markers); // (a sea fortress's flight-line berth, near one)
    fr.push(...this.oreDock.markers, ...this.attractions.markers); // (and an ore dock's berths, and the attractions' rings)
    return f.length || j.length || l.length || fr.length ? a.concat(f, j, l, fr) : a;
  },

  // the kind of place the boat is in, under the minimap and on the big map
  _updateWhere() {
    // your coordinates, on the minimap's lower edge
    const xy = fmtXY(this.player.x, this.player.z);
    if (xy !== this._miniXY) { this._miniXY = xy; document.querySelector('#mini-xy span').textContent = `⌖ ${xy}`; }
    const w = whereAmI(this.player.x, this.player.z);
    const key = `${w.label}|${w.name || ''}`;
    if (key === this._whereKey) return;
    this._whereKey = key;
    const esc = (t) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const html = esc(w.label) + (w.name ? `<small>${esc(w.name)}</small>` : '');
    document.getElementById('where').innerHTML = html;
    document.getElementById('bigmap-where').innerHTML = html;
    this._districtCard(w.district);
  },

  /** a district's card, the first time you come into it in this world (the one you start in goes without) */
  _districtCard(d) {
    if (this._districtSeed !== getSeed()) { this._districtSeed = getSeed(); this._districtsMet = null; }
    // (not over a trial, a scene or a flight: from the air they go by too quickly to matter, and it's still to come)
    if (!d || this._districtsMet?.has(d.name) || this.trials.active || this.cutscene || this.player.noWalls) return;
    const first = !this._districtsMet;
    (this._districtsMet ||= new Set()).add(d.name);
    if (!first) this.ui.placeCard(d.name, d.K.label, d.K.blurb);
  },

  _updateXY() {
    const el = document.getElementById('bigmap-xy');
    if (el) el.textContent = '⌖ You: ' + fmtXY(this.player.x, this.player.z);
  },

  _zoomMap(f) {
    this.mapRange = Math.max(120, Math.min(2500, (this.mapRange || 600) * f)); // fully out: 5 km across, at full detail
    this._mapT = 1;
  },

  _drawBigMap(dt) {
    this._mapT = (this._mapT || 0) + dt;
    if (this._mapT < 1 / 20) return; // a map needs only a few fps
    this._mapT = 0;
    this.minimap.drawBig(document.getElementById('bigmap-canvas'), {
      player: this.player, traffic: this.traffic, world: this.world, gates: this.trials.upcoming, parkingDone: this.parking.done, markers: this._markers(), guide: this.guide.path,
      pin: this.mapPin, fliers: this._fliers(), labels: true,
    }, this.mapRange);
    this._mapInfo();
  },

  /** the planes and helicopters about, for the big map */
  _fliers() {
    const out = [];
    for (const pl of this.air?.planes || []) out.push({ x: pl.x, z: pl.z, heading: pl.heading, kind: 'plane' });
    for (const e of this.heliEscorts?.list || []) out.push({ x: e.x, z: e.z, heading: e.heading, kind: 'heli' });
    return out;
  },

  /** big map screen point (CSS px in the canvas) -> world */
  _mapToWorld(sx, sy) {
    const c = document.getElementById('bigmap-canvas'), W = c.clientWidth, k = W / 2 / this.mapRange;
    return { x: this.player.x + (W / 2 - sx) / k, z: this.player.z + (W / 2 - sy) / k, k };
  },

  /**
   * A click or tap on the big map: on a marker, what it is and how far; on your pin, clears it; anywhere else,
   * drops the pin there (or moves it). The guide line leads to the pin, and the autopilot (P) steers there.
   */
  _mapClick(e) {
    if (performance.now() - (this._held || -1e9) < 900) return; // (the finger coming up after marking a spot)
    const c = document.getElementById('bigmap-canvas'), rect = c.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    const { x, z, k } = this._mapToWorld(sx, sy);
    const near = (px, pz, r = 14) => Math.hypot((px - x) * k, (pz - z) * k) < r;
    if (this.mapPin && near(this.mapPin.x, this.mapPin.z - 10 / k, 16)) return this._setPin(null);
    const m = this._markers().find((q) => q.kind !== 'lionArea' && near(q.x, q.z));
    if (m) {
      const name = m.label || MARKER_NAMES[m.kind] || 'Something to do';
      // a second tap on the same marker (a double click): the guide line, and the autopilot, take you there
      const now = performance.now(), last = this._mapTapM;
      this._mapTapM = { m, at: now };
      if (last && now - last.at < 450 && Math.hypot(last.m.x - m.x, last.m.z - m.z) < 1) {
        this._mapTapM = null;
        this._setPin({ x: m.x, z: m.z, name });
        return this._mapTip(e.clientX, e.clientY, `Heading for: ${name} · ${this._dist(m.x, m.z)}`);
      }
      return this._mapTip(e.clientX, e.clientY, `${name}${m.open === false ? ' · closed now' : ''} · ${this._dist(m.x, m.z)} · double-click to go there`);
    }
    this._setPin({ x, z });
  },

  /** in a shared world: a right click on the big map, or a finger held on it, marks the spot for everyone */
  _mapPings(c) {
    const ping = (e) => {
      const r = c.getBoundingClientRect(), { x, z } = this._mapToWorld(e.clientX - r.left, e.clientY - r.top);
      this.signals.ping(x, z);
    };
    let hold = 0;
    c.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!IS_TOUCH) ping(e); });
    c.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || !this.mp.on) return;
      clearTimeout(hold);
      hold = setTimeout(() => { hold = 0; this._held = performance.now(); ping(e); }, 550);
    });
    for (const t of ['pointerup', 'pointercancel', 'pointermove']) c.addEventListener(t, (e) => { if (t !== 'pointermove' || Math.hypot(e.movementX, e.movementY) > 6) clearTimeout(hold); });
  },

  _setPin(pin) {
    this.mapPin = pin;
    this._pinArrive = false;
    this._pinButtons();
    if (!pin) { this.autopilot.setRoute(null); this.ui.toast('Pin cleared', 1400, false); return; }
    const wet = sdfWorld(pin.x, pin.z) > 0;
    this.ui.toast(`${pin.name ? `Route set to ${pin.name}` : 'Pin dropped'} · ${this._dist(pin.x, pin.z)}${wet ? '' : ' (on land: the line leads to the nearest water)'} · the line on the map leads there${this.autopilot.enabled ? ', and the autopilot is on its way' : ' · P to let the autopilot take you'}`, 3200, false);
  },

  /** each frame: feed the route to the autopilot, and arrive */
  _pinUpdate(path) {
    const pin = this.mapPin;
    if (pin && this.autopilot.enabled && !path) {
      // (the route is still being worked out: straight there if the water between is clear, else wait for it,
      // rather than let the autopilot cruise off the other way)
      const p = this.player, L = Math.hypot(pin.x - p.x, pin.z - p.z);
      let clear = true;
      for (let t = 8; t < L && clear; t += 8) clear = sdfWorld(p.x + ((pin.x - p.x) * t) / L, p.z + ((pin.z - p.z) * t) / L) > 4;
      path = clear ? [[p.x, p.z], [pin.x, pin.z]] : [[p.x, p.z], [p.x + Math.sin(p.heading) * 0.5, p.z + Math.cos(p.heading) * 0.5]];
    }
    this.autopilot.setRoute(pin && this.autopilot.enabled ? path : null);
    if (!pin) return;
    const d = Math.hypot(pin.x - this.player.x, pin.z - this.player.z);
    if (d < (this.player.lift > 2 ? 60 : 22)) {
      this.mapPin = null;
      this._pinButtons();
      this.autopilot.setRoute(null);
      if (this.autopilot.enabled) { this.autopilot.disable(); this.ui.setAutopilot(false); }
      this.ui.toast('You’re there', 2200);
      this.pinArrivals = (this.pinArrivals || 0) + 1;
    }
  },

  /** the remove-pin buttons (by the minimap, and on the big map) show while there's a pin */
  _pinButtons() {
    for (const id of ['pin-clear', 'bigmap-pin-clear']) document.getElementById(id)?.classList.toggle('hidden', !this.mapPin);
  },

  _dist(x, z) {
    const d = Math.hypot(x - this.player.x, z - this.player.z);
    return d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d / 10) * 10} m`;
  },

  _mapTip(sx, sy, text) {
    const t = document.getElementById('bigmap-tip');
    t.textContent = text;
    t.style.left = `${sx}px`; t.style.top = `${sy}px`;
    t.classList.remove('hidden');
    clearTimeout(this._tipT);
    this._tipT = setTimeout(() => t.classList.add('hidden'), 2500);
  },

  /** the strip along the top (time, weather, wind, tide) and the legend (what's on the map, and how many) */
  _mapInfo() {
    const now = performance.now();
    if (now < (this._infoT || 0)) return;
    this._infoT = now + 250;
    const w = windNow(), from = Math.round((((wind.from * 180) / Math.PI) % 360 + 360) % 360);
    const tideNext = this.tide.target((this.clock + 0.5) % 24, this.weather.lv);
    const tideDir = tideNext > this.tide.h + 0.01 ? '↑ rising' : tideNext < this.tide.h - 0.01 ? '↓ falling' : 'slack';
    const strip = document.getElementById('bigmap-strip');
    strip.innerHTML = `<span>${fmtClock(this.clock)}</span><span>${this.weather.label()}</span>`
      + `<span><i class="wind-dot" style="transform:rotate(${from + 180}deg)">↑</i> ${w.name} · ${w.kn} kn</span>`
      + `<span>Tide ${this.tide.h >= 0 ? '+' : ''}${this.tide.h.toFixed(2)} m ${tideDir}</span>`
      + (this.mapPin ? `<span class="pin">Your pin: ${this._dist(this.mapPin.x, this.mapPin.z)}</span>` : '');
    const counts = {};
    for (const m of this._markers()) { const k = m.kind === 'lionArea' || m.kind === 'lionArrow' ? 'lion' : m.kind; if (MARKER_NAMES[k]) counts[k] = (counts[k] || 0) + 1; }
    const boats = this.traffic.boats.length, fl = this._fliers().length;
    const rows = Object.entries(counts).map(([k, n]) => `<li><b class="lg lg-${k}"></b>${MARKER_NAMES[k]} <em>${n}</em></li>`);
    if (this.minimap.stopsShown) rows.push(`<li><b class="lg lg-stop"></b>Vaporetto stops <em>${this.minimap.stopsShown}</em></li>`);
    rows.push(`<li><b class="lg lg-boat"></b>Boats about <em>${boats}</em></li>`);
    if (fl) rows.push(`<li><b class="lg lg-plane"></b>In the air <em>${fl}</em></li>`);
    rows.push(`<li class="hint">Tap the map to drop a pin · double-tap a marker to go there${this.mp.on ? (IS_TOUCH ? ' · hold to mark a spot for everyone' : ' · right-click to mark a spot for everyone') : ''}${this.mapPin ? ' · tap the pin to clear it' : ''}</li>`);
    document.getElementById('bigmap-legend').innerHTML = `<ul>${rows.join('')}</ul>`;
  },
};
