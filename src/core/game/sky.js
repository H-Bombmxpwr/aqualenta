// The clock and all that follows it: the sky’s light, the weather, the tide, the lamps and how busy the city is.
// Methods of Game (core/game.js), mixed into its prototype.
import { settings, saveSettings } from '../settings.js';
import { PRESET_HOURS, fmtClock } from '../../environment/timeOfDay.js';
import { TIDE } from '../../environment/tide.js';
import { setNavNight, setLampNight, FOAM_LIGHT } from '../../environment/nightLights.js';
import { cityPhase } from '../../life/schedule.js';

const NIGHT_NEAR = 900; // m: as near another player's night-time cinematic scene as gives you its night too

export const skyMethods = {
  setTimeMode(m, silent = false) {
    settings.timeMode = m;
    if (PRESET_HOURS[m] !== undefined) this.clock = PRESET_HOURS[m];
    if (m === 'custom') settings.hour = this.clock;
    saveSettings();
    this.ui.setTime(m, this.clock);
    if (!silent) this.ui.toast({ cycle: 'Time passes: day, dusk and night', day: 'Midday', golden: 'Golden hour', night: 'Night', custom: `Time stopped at ${fmtClock(this.clock)}` }[m] || '');
  },

  /** game hours per real second (0 when the time is stopped) */
  _hourRate() {
    return settings.timeMode === 'cycle' ? 24 / (60 * (settings.dayMinutes || 30)) : 0;
  },

  /** the hour a cinematic scene set at night wants here: 'own' while you play one, another player's scene's hour
   *  when you're near it (NIGHT_NEAR), else null */
  _sceneNight() {
    if (this.scenes.some((s) => s.active && !s.watching && s.NIGHT != null)) return 'own';
    for (const r of this.mp.others.values()) {
      const S = r.fx && r.fx.scene;
      if (S && S.active && S.NIGHT != null && S.near(NIGHT_NEAR)) return S.NIGHT;
    }
    return null;
  },

  // the clock, and everything that follows it: sky, light, lamps, nav lights
  _timeOfDay(dt) {
    // a cinematic scene set at night: yours holds the hour it set (whoever's world it is); another player's, near
    // you, gives you its hour too, and your own back after. Otherwise: in someone else's world, their clock; or yours
    const sc = this._sceneNight();
    if (sc === 'own') { /* (the scene put the clock where it wants it, and puts it back after) */ } else if (sc != null) {
      if (!this._skyHeld) this._skyHeld = { clock: this.clock, at: performance.now() };
      this.clock = sc;
    } else {
      if (this._skyHeld) { // (theirs is over: your own clock again, as far on as it would have gone)
        const away = (performance.now() - this._skyHeld.at) / 1000;
        this.clock = (this._skyHeld.clock + away * this._hourRate()) % 24;
        this._skyHeld = null;
      }
      const theirs = this.mp.skyClock(dt, this.clock);
      if (theirs != null) this.clock = theirs;
      else if (settings.timeMode === 'cycle') this.clock = (this.clock + (dt * 24) / (60 * (settings.dayMinutes || 30))) % 24;
    }
    const a = this.atmosphere;
    a.setHour(this.clock);
    // weather on top of the hour's light
    const W = this.weather;
    W.rate = this._hourRate();
    const turned = W.update(dt, this.clock, this.camera);
    W.apply(a);
    if (turned && this.started) { this.ui.toast(turned); this.radio.weather(turned); }
    if (W.bolt) this.audio.thunder(W.bolt.delay, W.bolt.close);
    // the tide follows the moon, and storms pile water on top
    if (!this._tideInit) { this._tideInit = true; this.tide.snap(this.clock, W.lv); }
    const tev = this.tide.update(dt, this.clock, W.lv);
    if (tev && this.started) this.ui.toast(tev === 'alta' ? 'Acqua alta! The water is over the fondamenta, and the low bridges are too low for tall boats' : 'The acqua alta is going down', 4000);
    if (this.ui.menuOpen) this.ui.setTideLabel(this.tide.label());
    this.world.fleet.setTide(TIDE.h);
    this.world.setTide(TIDE.h);
    this.spray.points.position.y = TIDE.h;
    this.audio.setRain(W.lv.rain);
    this._crowdT = (this._crowdT || 0) - dt;
    if (this._crowdT <= 0 && this._walkers !== undefined) {
      this._crowdT = 2;
      // the city's day: who is out on the water, and how many people on the quays
      const ph = cityPhase(this.clock);
      if (ph !== this._phase) {
        const first = !this._phase;
        this._phase = ph;
        this.traffic.setSchedule(ph);
        if (!first && this.started && this.radio && settings.radio !== false) this.radio.say(`City desk: ${ph.line}.`);
        const el = document.getElementById('m-city');
        if (el) el.textContent = ph.line;
      }
      this.pedestrians.setMax(Math.round(this._walkers * (1 - 0.75 * W.lv.rain) * ph.people * (TIDE.h > 0.85 ? 0.45 : 1)));
    }
    const n = a.night;
    this.renderer.toneMappingExposure = a.exposure;
    this.world.setNight(n);
    this.world.city.sky(a.hemi.color, this.scene.fog.color); // (in the windows)
    this.lions.setNight(n);
    this.water.setNight(n);
    setLampNight(n);
    FOAM_LIGHT.value = 1 - 0.72 * n; // white wake and spray would glow in the dark
    const on = (this._navOn = setNavNight(n));
    this.player.setNight(on);
    this.traffic.setNight(on);
    this._lampT = (this._lampT || 0) - dt;
    if (this._lampT <= 0) {
      this._lampT = 0.4;
      this._lampList = [];
      if (n > 0.2) this.world.near(this.player.x, this.player.z, 2, (d) => { for (const l of d.lampsW || []) this._lampList.push(l); });
    }
    this.lamps.update(dt, this.player, this._lampList, this.lampCount ? n : 0);
    if (this.ui.menuOpen) this.ui.setClock(this.clock);
  },
};
