// The prompt line over the helm and the tide panel.
// Methods of Game (core/game.js), mixed into its prototype.
import { settings } from '../settings.js';
import { PLAYER_BOATS, BIG_SHIPS } from '../../boats/playerBoats.js';
import { QUIRKS } from '../../boats/abilities.js';
import { IS_TOUCH } from '../settings.js';
import { fmtClock } from '../../environment/timeOfDay.js';
import { AIR_DRAFT } from '../../environment/tide.js';
import { LOOKS } from '../../environment/weather.js';
import { nextLine } from '../../ui/nextLine.js';

export const hudMethods = {
  /** the helicopter set down ashore, or the duck boat up on its wheels: no fishing from there */
  _onDryLand() {
    const s = this.abilities && this.abilities.special;
    return !!(s && (s.flying || s.onLand || s.ashore));
  },

  /** the "Next" line up top (ui/nextLine.js, `this.next`), and where the minimap's gold line goes (`this.leadTo`) */
  _updateNext() {
    const p = this.player, L = this.lions, M = this.marketLead, lead = L.lead;
    // (there, or out of the fruit boat: the prompt over the helm takes over, the E to sell)
    if (M && (p.type !== 'market' || Math.hypot(M.x - p.x, M.z - p.z) < 16)) this.marketLead = null;
    const busy = this._busy() || this.trials.active || this.pursuit.active || this.cutscene || p.type === 'yacht';
    const n = this.next = nextLine({
      market: this.marketLead,
      hidden: settings.nextLine === false,
      voyage: this.mp.want ? null : this.tutorial.line,
      busy,
      lion: L.current && { name: L.nameOf(L.current), at: lead, pin: lead?.pin, inside: lead && Math.hypot(lead.x - p.x, lead.z - p.z) < lead.r },
    });
    // (a chart's line is paid for: it stays on the map with the "Next" line put away)
    this.leadTo = n?.route ? n.at : !n && !busy && lead?.pin ? lead : null;
    const dx = n?.at ? n.at.x - p.x : 0, dz = n?.at ? n.at.z - p.z : 0;
    this.ui.leadUpdate(n, Math.hypot(dx, dz), Math.atan2(dx, dz) - p.heading);
  },

  /** the cross on the "Next" line: the fruit boat's café forgotten; else the line put away, and the first voyage over */
  _hideNext() {
    if (this.marketLead) { this.marketLead = null; return; }
    if (this.tutorial.active) this.tutorial.end();
    document.getElementById('m-next').click(); // (its switch in Settings)
    this.ui.toast('Put away. Settings brings the “Next” line back', 3000);
  },

  /** a chart bought, or a lion with one picked: the way to it is shown now, whatever was put away or pinned before */
  _showWay() {
    if (settings.nextLine === false) document.getElementById('m-next').click();
    if (this.mapPin) this._setPin(null); // (the line would go to that instead)
  },

  /** a job on, with a panel of its own */
  _busy() {
    return !!(this.jobs.taxi || this.jobs.cargoRun || this.deliveries.job || this.crew.job || this.airJobs.job || this.townJobs.job || this.attractions.on || (this.fires.fire && !this.fires.fire.out));
  },

  _prompts(dt) {
    const bumped = !!this._bumped;
    this._bumped = false;
    const parkMsg = this.parking.update(dt, this.player, this.world, bumped, !this.trials.active);
    const key = (k) => (IS_TOUCH ? '' : `<kbd>${k}</kbd> `);
    const jobMsg = this.jobs.update(dt, this.player, !this.trials.active && !this.deliveries.job && !this.crew.job);
    this._dockT = (this._dockT || 0) - dt;
    if (this._dockT <= 0) { this._dockT = 1; this.deliveries.refreshDocks(this.world, this.player); }
    const delMsg = this.deliveries.update(dt, this.player, !this.trials.active && !this.crew.job, bumped);
    // stopped out on open water: a line over the side
    // (never from the big ships: no line reaches the water from up on their decks)
    this._fishT = this._openWater && !this.fortress.inside(this.player.x, this.player.z) && !BIG_SHIPS.includes(this.player.type) && !this.player.spec.noFish && !this._onDryLand() && !(this.player.lift < -0.5) && this.player.speed < 0.6 && !this.jobs.taxi && !this.autopilot.enabled ? (this._fishT || 0) + dt : 0;
    this._canFish = this._fishT > 1.5;
    { // the top bar's live badges: a route set, a trial running, the quirk ready, today's daily still to do
      const q = QUIRKS[this.player.type], ap0 = this.abilities.prompt;
      this.ui.setBadges({
        pin: !!this.mapPin, trial: !!this.trials.active, daily: !(this.daily && this.daily.playedToday),
        quirk: !!(q && q.key) || !!(ap0 && ap0.key) || !!this.abilities.special, ready: !!(ap0 && ap0.key),
      });
    }
    if (IS_TOUCH) { // (the quirk button: its name, dim when there's nothing to press, glowing when there is)
      const q = QUIRKS[this.player.type], ap0 = this.abilities.prompt;
      this.ui.setQuirk(q ? q.name : '', !!(q && q.key) || !!(ap0 && ap0.key) || !!this.abilities.special, !!(ap0 && ap0.key));
      this.ui.setSonar(!!(this.abilities.special && this.abilities.special.ping));
      document.getElementById('touch-chat').classList.toggle('hidden', !this.mp.on);
    }
    if (this.attractions.on) return this.ui.setPrompt(...this.attractions.hint);
    if (this.abilities.driftMsg) return this.ui.setPrompt(this.abilities.driftMsg);
    if (this.trials.active) return this.ui.setPrompt(null);
    // in an attraction's gold ring, or by the ore dock's chutes: E is that's, whatever else is near
    const show = (q) => this.ui.setPrompt(`${q.key ? key('E') : q.act === 'barge' ? key('B') : ''}${q.text}`, q.act || (q.key ? 'ability' : null));
    const play = this.attractions.prompt(this.player), ore = play ? null : this.oreDock.prompt(this.player);
    if (play || ore) return show(play || ore);
    // first-run shortcut hints come before the rest: nothing else bumps them off the pill
    if (this.input.boost) this.hints.done('boost');
    if (Math.abs(this.input.throttle) > 0.3 && Math.abs(this.input.steer) > 0.3) this.hints.done('drive');
    const hint = this.autopilot.enabled || this.player.type === 'yacht' || this.tutorial.active ? null : this.hints.update(dt, () => this._markers(), this.player);
    if (hint && !this.abilities.prompt?.key) return this.ui.setPrompt(hint.text, hint.action); // (there's something to press E for: that first)
    if (jobMsg) return this.ui.setPrompt(jobMsg);
    if (delMsg) return this.ui.setPrompt(delMsg);
    this._tideMsgT = Math.max(0, (this._tideMsgT || 0) - dt);
    if (this._tideMsgT > 0) return this.ui.setPrompt('The tide is too high: this boat won\'t fit under the bridge');
    if (this._shallow && this.player.speed > 1) return this.ui.setPrompt('Low water: scraping the bottom in this narrow rio');
    if (parkMsg) return this.ui.setPrompt(parkMsg);
    if (this.player.type === 'yacht') return this.ui.setPrompt(null); // the hidden yacht: no prompts at all
    if (this.fishing.active) return this.ui.setPrompt(null);
    if (this._festMsg) return this.ui.setPrompt(this._festMsg);
    if (this._canFish) return this.ui.setPrompt(`${key('J')}Cast a line`, 'fish');
    const ap = this.abilities.prompt;
    if (ap) return show(ap);
    if (BIG_SHIPS.includes(this.player.type)) {
      return this.ui.setPrompt(`${key('B')}Big ships · ${key('V')}back to your ${PLAYER_BOATS[this.homeBoat].name.toLowerCase()}`, 'barge');
    }
    if (this.player.sailing && this.player.throttle > 0.4 && this.player.sailEff < 0.3) {
      return this.ui.setPrompt('In irons: turn across the wind to fill the sails');
    }
    if (this._inLake && !(this.player.lift > 2) && !this.tutorial.active) return this.ui.setPrompt(`${key('B')}Big ships`, 'barge');
    this.ui.setPrompt(null);
  },

  // ---- the tide planner: the next 24 hours of water, from the moon and the weather forecast ----
  _renderTides() {
    const rate = this._hourRate(), stopped = !rate, r = rate || 24 / (60 * (settings.dayMinutes || 30));
    const fc = this.weather.forecast(this.clock, r);
    const kindAt = (sec) => (fc.find((f) => sec >= f.from && sec < f.to) || fc[fc.length - 1]).kind;
    const pts = [];
    for (let k = 0; k <= 96; k++) {
      const t = k * 0.25, clock = (this.clock + t) % 24, kind = kindAt(t / r);
      const h = k === 0 ? this.tide.h : this.tide.target(clock, LOOKS[kind]);
      pts.push({ t, clock, h, kind });
    }
    // the water moves slowly: ease the forecast curve the way the real level follows its target
    for (let k = 1; k < pts.length; k++) {
      const step = 0.02 * (0.25 / r); // m it can move in a quarter hour
      pts[k].h = pts[k - 1].h + Math.max(-step, Math.min(step, pts[k].h - pts[k - 1].h));
    }
    const ALTA = 0.85, items = [];
    // high and low waters
    for (let k = 1; k < pts.length - 1; k++) {
      const a = pts[k - 1].h, b = pts[k].h, c = pts[k + 1].h;
      if (b > a && b >= c && b > 0.1) items.push(`High water at ${fmtClock(pts[k].clock)}: ${b >= 0 ? '+' : '−'}${Math.abs(b).toFixed(2)} m`);
      else if (b < a && b <= c && b < -0.1) items.push(`Low water at ${fmtClock(pts[k].clock)}: −${Math.abs(b).toFixed(2)} m${b < -0.2 ? ' (deep boats scrape in the narrow rii)' : ''}`);
    }
    // acqua alta spells
    let a0 = null;
    const spells = [];
    pts.forEach((p, k) => {
      if (p.h > ALTA && a0 == null) a0 = k;
      if ((p.h <= ALTA || k === pts.length - 1) && a0 != null) { spells.push([pts[a0], p]); a0 = null; }
    });
    for (const [s0, s1] of spells) items.unshift(`<b>Acqua alta</b> ${s0.t === 0 ? 'now' : `from ${fmtClock(s0.clock)}`} until about ${fmtClock(s1.clock)}${s0.kind === 'storm' || s1.kind === 'storm' ? ', with the storm forecast' : ''}: stranded people to ferry`);
    if (!spells.length) items.unshift(this.weather.mode === 'auto' ? 'No acqua alta expected in the next day' : 'No acqua alta with the weather fixed as it is');
    const storms = fc.filter((f) => f.kind === 'storm' && f.from > 0 && f.from * r < 24);
    if (storms.length && this.weather.mode === 'auto') items.push(`Storm forecast from about ${fmtClock((this.clock + storms[0].from * r) % 24)}: the surge comes with it`);
    // your boat and the low bridges (the lowest canal bridges clear about 3.15 m at mean water)
    const air = AIR_DRAFT[this.player.type];
    const block = air ? 3.15 - air : null;
    if (air && block < 1.4) items.push(`Your ${this.player.spec.name.toLowerCase()} stands ${air.toFixed(1)} m tall: the lowest bridges stop it above ${block >= 0 ? '+' : '−'}${Math.abs(block).toFixed(2)} m`);
    if (this.tide.mode !== 'auto') items.push('The tide is fixed in the Time menu: set it to Auto for the real thing');
    this.ui.renderTides({ pts, now: this.tide.label(), items, alta: ALTA, block: air && block < 1.4 ? block : null, stopped });
  },
};
