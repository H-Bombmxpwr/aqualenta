// DOM overlay: title screen, fading HUD, toasts, settings menu, speed-trial
// HUD and results, touch buttons.
import { settings, saveSettings, IS_TOUCH, CAMERA_NAMES } from '../core/settings.js';
import { fmtClock } from '../environment/timeOfDay.js';
import { boatsPanel } from './panels/boats.js';
import { cabinetPanel } from './panels/cabinet.js';
import { dailyPanel } from './panels/daily.js';
import { tidesPanel } from './panels/tides.js';
import { albumPanel } from './panels/album.js';
import { newsPanel } from './panels/news.js';
import { BINDINGS, keyFor, keyName } from '../input/input.js';
import { forTouch } from './touchText.js';

// the Controls table: [action or null, label, gamepad, touch] by group; keyboard keys come from the bindings
const PAD = { throttleUp: 'RT', throttleDown: 'LT', steerLeft: 'left stick', steerRight: 'left stick', boost: 'A', autopilot: 'X', ability: 'B', searchlight: 'LB',
  fish: 'RB', camera: 'Y', map: 'Back', hud: 'L3', photo: 'R3', trial: 'D-pad ↑', minimap: 'D-pad ↓', cycleBoat: 'D-pad ←', favBoat: 'D-pad →', menu: 'Start' };
const TOUCH = { throttleUp: 'stick up, or the lever (bottom right)', throttleDown: 'stick down, or the lever', cut: 'double-tap the lever', steerLeft: 'stick (bottom left)', steerRight: 'stick (bottom left)',
  sonar: 'the sonar button over boost (in a sub)', chat: 'the chat button (in a shared world)', boost: 'Boost button', autopilot: '<svg class="ic"><use href="#i-wheel"/></svg>', ability: '<svg class="ic"><use href="#i-spark"/></svg> over boost (glows when ready), or tap the prompt', searchlight: '<svg class="ic"><use href="#i-lamp"/></svg> over boost', cycleBoat: 'Menu › Boats', favBoat: 'Menu › Boats',
  barge: 'Menu › Boats › Big ships', garbage: 'tap the prompt (in the barge)', fish: 'tap the prompt / panel', trial: 'Menu › Trials', photo: 'Menu › Photo mode', camera: '<svg class="ic"><use href="#i-spyglass"/></svg>', map: '<svg class="ic"><use href="#i-map"/></svg> in the dock, or tap the minimap', menu: '<svg class="ic"><use href="#i-menu"/></svg> top left', hud: 'Menu › Hide the HUD', minimap: 'Menu › Minimap', fullscreen: 'Menu › Full screen', windLeft: 'wind panel', windRight: 'wind panel', windSlower: 'wind panel', windFaster: 'wind panel' };
const GROUPS = { drive: 'Driving', do: 'Things to do', screen: 'Camera & screen', sail: 'Sailing' };
const NOTES = {
  drive: ['Gondola: row a stroke in time with the oar with throttle ahead (tap), a back stroke with astern'],
  do: ['Taxi: stop by a yellow passenger, take them to the yellow beam', 'Deliveries: stop at a crate dock, take the load to the beam',
    'Bottles: drive through them. Postcards: stop in the orange ring. Lions: pass close by one (the badge by the map shows your collection)', 'Parking: stop inside a berth with blue poles and a P',
    'Acqua alta: people stranded on flooded campi wave from the edge; stop by them to ferry them to a dry quay'],
  screen: ['Look around: drag the mouse / right stick / drag on the right side'],
};

const $ = (id) => document.getElementById(id);
const UNIT = { kn: ['kn', 1.94384], kmh: ['km/h', 3.6], mph: ['mph', 2.23694] };
// the result card's medal: a struck coin with the lion on it in the tier's metal; no medal, a plain one with the flag
const medalHtml = (m) => `<span class="coin ${m ? m.toLowerCase() : 'none'}"><svg class="ic"><use href="#i-${m ? 'lion' : 'flag'}"/></svg></span>`;

export function fmtTime(t) {
  t = Math.round(Math.max(0, t) * 10) / 10; // (to what's shown, first: or 9.96 s is "010.0", and 59.96 "60.0")
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

/** a world coordinate, in metres from 0, 0 (where every voyage starts) */
export const fmtXY = (x, z) => `${Math.round(x).toLocaleString()}, ${Math.round(z).toLocaleString()}`;

export class UI {
  constructor(handlers) {
    this.h = handlers;
    this.hudHidden = false;
    this.menuOpen = false;
    this.resultOpen = false;
    if (!this.menuOpen) document.body.classList.remove('menu-open');
    if (IS_TOUCH) document.body.classList.add('touch');

    $('start-btn').addEventListener('click', () => this.h.onStart());
    $('m-resume').addEventListener('click', () => this.closeMenu());
    $('m-auto').addEventListener('click', () => this.h.onAction('autopilot'));
    const musicBtn = $('m-music-on');
    const showMusic = () => { musicBtn.textContent = settings.musicOn ? 'On' : 'Off'; musicBtn.classList.toggle('on', settings.musicOn); };
    showMusic();
    musicBtn.addEventListener('click', () => { settings.musicOn = !settings.musicOn; saveSettings(); showMusic(); this.h.onVolume(); });
    $('m-copy').addEventListener('click', () => this.h.onCopyLink());
    $('m-new').addEventListener('click', () => this.h.onNewSeed());
    $('m-gen').addEventListener('click', () => this.h.onSeed($('m-seed-input').value));
    $('m-seed-input').addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') this.h.onSeed($('m-seed-input').value);
    });
    $('m-minimap').addEventListener('click', () => this.h.onAction('minimap'));
    document.querySelectorAll('#teleport-menu [data-tp]').forEach((b) => b.addEventListener('click', () => { this.closeMenu(); this.h.onTeleport(b.dataset.tp); }));

    this._seg('m-camera', settings.camera, (v) => this.h.onCamera(v));
    this._seg('m-quality', String(settings.quality), (v) => this.h.onQuality(Number(v)));
    this._seg('m-units', settings.units, (v) => { settings.units = v; saveSettings(); });
    this._buildBoats();
    this._seg('m-spray', String(settings.spray), (v) => this.h.onSpray(Number(v)));
    // water reflections
    const refl = $('m-reflect');
    refl.value = settings.reflect ?? 0.5;
    refl.addEventListener('input', () => this.h.onReflect(Number(refl.value)));
    // time of day
    this._seg('m-time', settings.timeMode, (v) => this.h.onTimeMode(v));
    this._seg('m-daylen', String(settings.dayMinutes || 30), (v) => this.h.onDayLength(Number(v)));
    $('m-hour').addEventListener('input', () => this.h.onHour(Number($('m-hour').value)));
    this._seg('m-weather', settings.weather || 'auto', (v) => this.h.onWeather(v));
    this._seg('m-tide', settings.tide || 'auto', (v) => this.h.onTide(v));
    // the toolbar and its panels
    document.querySelectorAll('#topbar button').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (b.dataset.action) return this.h.onAction(b.dataset.action);
      if (this.openPanel === b.dataset.panel) this.closeMenu();
      else this.openMenu(b.dataset.panel);
    }));
    document.querySelectorAll('.close-panel').forEach((b) => b.addEventListener('click', () => this.closeMenu()));
    document.querySelectorAll('.panel-nav [data-action]').forEach((b) => b.addEventListener('click', () => { this.closeMenu(); this.h.onAction(b.dataset.action); }));
    $('lion-badge').addEventListener('click', () => this.openMenu('cabinet-menu'));
    document.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => this.openMenu(b.dataset.goto)));
    document.querySelectorAll('.menu-panel').forEach((el) => el.addEventListener('click', (e) => { if (e.target === el) this.closeMenu(); }));
    $('rescue').addEventListener('click', (e) => { e.stopPropagation(); this.h.onRescue(); });

    document.querySelectorAll('[data-trial]').forEach((b) => {
      b.addEventListener('click', () => {
        this.closeMenu();
        this.h.onTrial(b.dataset.trial);
      });
    });
    $('res-again').addEventListener('click', () => {
      this.hideResult();
      this.h.onTrial(this._lastTrial);
    });
    $('res-close').addEventListener('click', () => this.hideResult());
    $('res-ghost').addEventListener('click', () => { this.hideResult(); this.h.onGhostRace(); });
    $('res-link').addEventListener('click', () => this.h.onChallenge());
    $('m-festa').addEventListener('click', () => this.h.onFestival());
    // on/off toggles kept in settings: [button id, setting, handler]
    for (const [id, key, fn] of [['m-radio', 'radio', 'onRadio'], ['m-autoq', 'autoQuality', 'onAutoQuality']]) {
      const b = $(id);
      const show = () => { const on = settings[key] !== false; b.textContent = on ? 'On' : 'Off'; b.classList.toggle('on', on); };
      show();
      b.addEventListener('click', () => { settings[key] = settings[key] === false; saveSettings(); show(); this.h[fn](settings[key]); });
    }
    this._seg('m-mstyle', settings.musicStyle || 'adaptive', (v) => this.h.onMusicStyle(v));
    for (const [id, key, def, fn] of [['m-captions', 'captions', false, 'onCaptions'], ['m-cvd', 'cvd', false, 'onCvd'], ['m-rumble', 'rumble', true, null], ['m-bigtext', 'bigText', false, null], ['m-pressnotes', 'pressNotes', true, null], ['m-next', 'nextLine', true, null]]) {
      const b = $(id);
      const val = () => (settings[key] === undefined ? def : !!settings[key]);
      const show = () => { const on = val(); b.textContent = on ? 'On' : 'Off'; b.classList.toggle('on', on); };
      show();
      b.addEventListener('click', () => { settings[key] = !val(); saveSettings(); show(); this._applyA11y(); if (fn && this.h[fn]) this.h[fn](settings[key]); });
    }
    this._applyA11y();
    $('ctl-table').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-bind]');
      if (!b) return;
      const act = b.dataset.bind;
      b.textContent = 'press a key…';
      b.classList.add('wait');
      this.h.onCaptureKey((code) => {
        if (code && code !== 'Escape') this.h.onBind(act, code);
        this.renderControls();
      });
    });
    $('ctl-reset').addEventListener('click', () => { this.h.onResetKeys(); this.renderControls(); });
    this.renderControls();
    $('m-tutorial').addEventListener('click', () => { this.closeMenu(); this.h.onTutorial(); });
    // the daily challenge
    document.querySelectorAll('[data-daily]').forEach((b) => b.addEventListener('click', () => this.h.onDaily(b.dataset.daily)));
    $('dl-link').addEventListener('click', () => this.h.onDailyLink());
    $('dl-today').addEventListener('click', () => this.h.onDailyToday());
    $('dl-boards').addEventListener('click', (e) => { const b = e.target.closest('[data-race]'); if (b) this.h.onDailyRace(b.dataset.race); });
    $('dl-nick').value = settings.nick || '';
    $('dl-nick').addEventListener('input', () => { settings.nick = $('dl-nick').value.slice(0, 16); saveSettings(); });
    $('dl-nick').addEventListener('keydown', (e) => e.stopPropagation()); // typing a name doesn't drive the boat
    $('dl-share').checked = settings.shareDaily !== false;
    $('dl-share').addEventListener('change', () => { settings.shareDaily = $('dl-share').checked; saveSettings(); });
    const row = $('touch-row');
    row.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.h.onAction('row'); });
    this._press($('fishing'), () => this.h.onAction('fish'));
    this._press($('job-cancel'), () => this.h.onAction('trial'));
    this._press($('trial-cancel'), () => this.h.onAction('trial'));
    // wind panel: buttons, and drag the dial to point the wind
    for (const [id, a] of [['wind-left', 'windLeft'], ['wind-right', 'windRight'], ['wind-slower', 'windSlower'], ['wind-faster', 'windFaster']]) {
      this._press($(id), () => this.h.onAction(a));
    }
    const dial = $('wind-dial');
    const aim = (e) => {
      const r = dial.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      if (Math.hypot(dx, dy) > 4) this.h.onWindAim(Math.atan2(dx, -dy)); // clockwise from the bow
    };
    dial.addEventListener('pointerdown', (e) => { e.stopPropagation(); dial.setPointerCapture(e.pointerId); aim(e); });
    dial.addEventListener('pointermove', (e) => { if (dial.hasPointerCapture(e.pointerId)) aim(e); });
    {
      const el = $('prompt'), go = () => { if (this._promptAction) this.h.onAction(this._promptAction); };
      el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' || !this._promptAction) return; e.preventDefault(); e.stopPropagation(); el._tapT = performance.now(); go(); });
      el.addEventListener('click', (e) => { e.stopPropagation(); if (performance.now() - (el._tapT || 0) < 800) return; go(); });
    }

    for (const k of ['master', 'engine', 'ambience', 'music']) {
      const el = $(`m-${k}`);
      el.value = settings[k];
      el.addEventListener('input', () => {
        settings[k] = Number(el.value);
        saveSettings();
        this.h.onVolume();
      });
    }
    // the touch buttons act the moment a finger lands (no wait for a click, which a browser won't send for a tap
    // while another finger is on the stick); a mouse still clicks
    const press = (el, fn) => this._press(el, fn);
    document.querySelectorAll('#touch-buttons button, #touch-pad button').forEach((b) => press(b, () => {
      if (b.hasAttribute('data-sheet')) return this.openSheet();
      this.h.onAction(b.dataset.action);
    }));
    if (IS_TOUCH) this._buildSheet();

  }

  /** a button that acts the moment a finger lands (a mouse still clicks) */
  _press(el, fn) {
    el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; e.preventDefault(); e.stopPropagation(); el._tapT = performance.now(); fn(); });
    el.addEventListener('click', (e) => { e.stopPropagation(); if (performance.now() - (el._tapT || 0) < 800) return; fn(); });
  }

  // ---- touch: the toolbar as a sheet of labelled tiles ----
  _buildSheet() {
    const sheet = $('touch-sheet'), body = sheet.querySelector('.ts-body');
    const tile = (icon, label, run, extra = '') => {
      const b = document.createElement('button');
      b.className = 'ts-tile';
      b.innerHTML = `${icon}<span>${label}</span>${extra}`;
      b.addEventListener('click', (e) => { e.stopPropagation(); this.closeSheet(); run(); });
      return b;
    };
    for (const g of document.querySelectorAll('#topbar .tb-group')) {
      const sec = document.createElement('section');
      sec.innerHTML = `<h4>${g.dataset.label}</h4><div class="ts-grid"></div>`;
      const grid = sec.querySelector('.ts-grid');
      for (const b of g.querySelectorAll('button')) {
        const label = (b.dataset.tip || '').split(' · ')[0].replace(/&amp;/g, '&');
        const t = tile(b.querySelector('svg').outerHTML, label, () => b.click(), b.id === 'tb-news' ? '<i class="news-dot hidden"></i>' : '');
        if (b.id === 'tb-news') t.id = 'ts-news';
        grid.appendChild(t);
      }
      body.appendChild(sec);
    }
    // and the screen: full screen (where the browser allows it), the HUD off, the minimap
    const sec = document.createElement('section');
    sec.innerHTML = '<h4>Screen</h4><div class="ts-grid"></div>';
    const grid = sec.querySelector('.ts-grid'), ic = (id) => `<svg class="ic"><use href="#${id}"/></svg>`;
    if (document.fullscreenEnabled || document.webkitFullscreenEnabled) grid.appendChild(tile(ic('i-expand'), 'Full screen', () => this.h.onAction('fullscreen')));
    grid.appendChild(tile(ic('i-eye'), 'Hide the HUD', () => this.h.onAction('hud')));
    grid.appendChild(tile(ic('i-map'), 'Minimap on/off', () => this.h.onAction('minimap')));
    grid.appendChild(tile(ic('i-lamp'), 'Searchlight', () => this.h.onAction('searchlight')));
    body.appendChild(sec);
    // every panel gets a close button that stays in reach while it scrolls
    for (const p of document.querySelectorAll('.menu-panel > .panel, #menu > .panel')) {
      const x = document.createElement('button');
      x.className = 't-x'; x.setAttribute('aria-label', 'Close'); x.textContent = '✕';
      x.addEventListener('click', (e) => { e.stopPropagation(); this.closeMenu(); });
      p.prepend(x);
    }
    sheet.querySelector('.ts-close').addEventListener('click', (e) => { e.stopPropagation(); this.closeSheet(); });
    sheet.addEventListener('click', (e) => { if (e.target === sheet) this.closeSheet(); });
  }

  openSheet() {
    const dot = document.querySelector('#tb-news .news-dot'), mine = document.querySelector('#ts-news .news-dot');
    if (dot && mine) mine.classList.toggle('hidden', dot.classList.contains('hidden'));
    $('touch-sheet').classList.remove('hidden');
    document.body.classList.add('sheet-open');
  }

  closeSheet() {
    $('touch-sheet').classList.add('hidden');
    document.body.classList.remove('sheet-open');
  }

  /** a card of boats to pick from (B: the big ships; L: the hidden ones). ships: [{ type, name, ok, cur, why }];
   *  pick(type) on its number key, a click or a tap. title and key: its heading, and the key that closes it */
  openShipPick(ships, pick, { title = 'Big ships · open water', key = 'B' } = {}) {
    const el = $('ship-pick'), row = el.querySelector('.sp-row');
    el.querySelector('small').textContent = title;
    el.querySelector('p').innerHTML = `<kbd>1</kbd>–<kbd>${ships.length % 10}</kbd> or click · <kbd>${key}</kbd> or <kbd>Esc</kbd> to close`;
    row.innerHTML = ships.map((s, i) => `<button data-v="${s.type}"${s.ok ? '' : ' disabled'} class="${s.cur ? 'on' : ''}"><kbd class="desktop-only">${(i + 1) % 10}</kbd> ${s.name}<em>${s.cur ? 'aboard' : s.ok ? '' : s.why || 'no room here'}</em></button>`).join('');
    const choose = (s) => { if (s && s.ok && !s.cur) { this.closeShipPick(); pick(s.type); } };
    row.querySelectorAll('button').forEach((b, i) => this._press(b, () => choose(ships[i])));
    // while it's up, 1-9 choose, and 0 a tenth (Esc, the menu key, closes it: game/actions.js)
    this._shipKeys = (e) => {
      const n = /^Digit([0-9])$/.exec(e.code);
      if (n) { e.preventDefault(); e.stopImmediatePropagation(); choose(ships[(Number(n[1]) + 9) % 10]); }
    };
    window.addEventListener('keydown', this._shipKeys, true);
    el.classList.remove('hidden');
  }

  get shipPickOpen() { return !$('ship-pick').classList.contains('hidden'); }

  closeShipPick() {
    $('ship-pick').classList.add('hidden');
    if (this._shipKeys) window.removeEventListener('keydown', this._shipKeys, true);
    this._shipKeys = null;
  }

  /** touch: the sonar button, there only in a submarine */
  setSonar(on) {
    if (on === this._sonarOn) return;
    this._sonarOn = on;
    const b = $('touch-sonar');
    if (b) b.classList.toggle('hidden', !on);
  }

  /** touch: the quirk button says what the boat's quirk is, and glows when there's something to do with it */
  setQuirk(name, has, ready) {
    const k = `${name}|${has}|${ready}`;
    if (k === this._quirkKey) return;
    this._quirkKey = k;
    const b = $('touch-quirk');
    if (!b) return;
    b.querySelector('span').textContent = name || '';
    b.classList.toggle('dim', !has);
    b.classList.toggle('ready', !!ready);
  }

  _seg(id, value, onChange) {
    const root = $(id);
    const set = (v) => root.querySelectorAll('button[data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    set(value);
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      set(b.dataset.v);
      onChange(b.dataset.v);
    });
    root._set = set;
  }

  setSeg(id, v) {
    $(id)._set(String(v));
  }

  // ---- seaplane flight panel ----
  setFlight(f) {
    const el = $('flight');
    el.classList.toggle('hidden', !f);
    if (!f) return;
    const set = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
    set('fl-kn', String(Math.round(f.kn)));
    set('fl-alt', String(Math.round(f.alt)));
    set('fl-vs', `${f.climb > 0.3 ? '↑' : f.climb < -0.3 ? '↓' : ''}${Math.abs(f.climb).toFixed(1)}`);
    set('fl-hdg', String(Math.round(f.heading) % 360).padStart(3, '0'));
    $('fl-altbar').style.width = `${Math.round(Math.min(1, f.alt / 120) * 100)}%`;
    set('fl-below', `Below: ${f.below}`);
    set('fl-status', f.status);
    $('fl-count').classList.toggle('hidden', f.downIn == null);
    if (f.downIn != null) set('fl-count-n', String(f.downIn));
    el.classList.toggle('warn', f.warn);
  }

  // ---- submarine dive panel ----
  setDive(d) {
    const el = $('dive');
    el.classList.toggle('hidden', !d);
    if (!d) return;
    const set = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
    set('dv-title', d.level);
    set('dv-kn', String(Math.round(d.kn)));
    set('dv-depth', d.depth.toFixed(1));
    set('dv-under', d.water > 0 ? d.under.toFixed(1) : '—');
    set('dv-hdg', String(Math.round(d.heading) % 360).padStart(3, '0'));
    // the gauge: the water column from the surface to the bottom, the hull's top to keel where it sits in it
    const W = Math.max(1, d.water);
    $('dv-hull').style.left = `${Math.min(100, (Math.max(0, d.depth - 0.5) / W) * 100)}%`;
    $('dv-hull').style.width = `${Math.max(3, Math.min(100, (d.keel / W) * 100))}%`;
    set('dv-water', `${Math.round(d.water)} m to the bottom`);
    $('dv-light').className = `dv-light ${d.light.on}`;
    set('dv-light-t', d.light.text);
    set('dv-where', `Here: ${d.where}`);
    set('dv-sonar', `Sonar ${d.sonar}`);
    set('dv-status', d.next);
    el.classList.toggle('warn', d.warn);
  }

  // ---- sailboat wind panel ----
  /** rel: wind direction relative to the bow (+ = from the right); power 0..1 */
  setWind(show, rel = 0, name = '', power = 0, irons = false) {
    const el = $('wind');
    el.classList.toggle('hidden', !show);
    if (!show) return;
    // the arrow points the way the wind blows: from `rel` (clockwise from the bow) across the dial
    $('wind-arrow').style.transform = `rotate(${(rel * 180) / Math.PI}deg)`;
    $('wind-arrow').classList.toggle('irons', irons);
    if (name !== this._windName) { $('wind-name').textContent = name; this._windName = name; }
    $('wind-power').style.width = `${Math.round(power * 100)}%`;
  }

  setLoading(text) {
    $('loading').textContent = text;
  }
  setReady(ready) {
    $('start-btn').disabled = !ready;
  }

  hideTitle() {
    $('title').classList.add('fade');
    setTimeout(() => $('title').classList.add('hidden'), 1300);
    $('hud').classList.remove('hidden');
    document.body.classList.add('playing');
  }

  setChase(on) {
    $('chase').classList.toggle('on', on);
  }

  chaseUpdate(d, escape, stars = 1) {
    $('chase-d').textContent = `${Math.round(d)} m`;
    $('chase-stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    $('chase-bar').style.width = `${Math.min(100, (d / escape) * 100)}%`;
  }

  /** the top bar shows what's going on: { pin, trial, daily, quirk, ready } */
  setBadges(b) {
    const k = `${b.pin}${b.trial}${b.daily}${b.quirk}${b.ready}`;
    if (k === this._badgeKey) return;
    this._badgeKey = k;
    const q = (sel) => document.querySelectorAll(`#topbar ${sel}`);
    q('[data-action="autopilot"]').forEach((x) => x.classList.toggle('pin', b.pin));
    q('[data-panel="trials-menu"]').forEach((x) => x.classList.toggle('live', b.trial));
    q('[data-panel="daily-menu"]').forEach((x) => x.classList.toggle('todo', b.daily));
    q('[data-action="ability"]').forEach((x) => { x.classList.toggle('dim', !b.quirk); x.classList.toggle('ready', b.ready); });
  }

  /** a message up top; log: kept in Recent too */
  toast(msg, ms = 1800, log = ms >= 3000) {
    msg = forTouch(String(msg ?? ''));
    if (!msg) return;
    // answering a key or button press, with button notices off: say nothing (game.action sets `pressing`)
    if (this.pressing && settings.pressNotes === false) return;
    // into Recent only the real announcements: not quick flashes (a boat's name, "Hop!", "Siren off")
    if (log) this.note('msg', msg);
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => t.classList.remove('show'), ms);
  }

  /** a district's name, shown at the side for a few seconds as you come into it */
  placeCard(name, kind, blurb) {
    const el = $('place-card');
    [name, kind, blurb].forEach((t, i) => { el.children[i].textContent = t; });
    el.classList.add('show');
    clearTimeout(this._placeT);
    this._placeT = setTimeout(() => el.classList.remove('show'), 5500);
  }

  toggleHud() {
    this.hudHidden = !this.hudHidden;
    $('hud').classList.toggle('hidden', this.hudHidden);
    // everything on screen goes, not just the speedometer: the top bar, the minimap and its badges, the job,
    // trial and guidance panels, the radio, toasts and the boats' own panels (menus and the big map still open)
    document.body.classList.toggle('hud-off', this.hudHidden);
    return this.hudHidden;
  }

  /** the Teleport menu: the price on every card, and every card greyed out while the purse can't pay it (homeFree: but the
   *  Lion Quay's, free as long as no lion's aboard) */
  renderTeleportFees(fee, purse, homeFree) {
    const short = purse < fee, have = `€${Math.floor(purse).toLocaleString()}`;
    $('tp-fee').innerHTML = short
      ? `Each teleport costs <b>€${fee}</b>. You have ${have}: earn the rest to teleport${homeFree ? '. The Lion Quay is free' : ''}`
      : `Each teleport costs <b>€${fee}</b> from your purse (you have ${have}). The Lion Quay is ${homeFree ? 'free' : 'free too, but not with a lion aboard'}`;
    $('tp-fee').classList.toggle('short', short);
    document.querySelectorAll('#teleport-menu [data-tp]').forEach((b) => {
      const free = homeFree && b.dataset.tp === 'lionQuay';
      b.disabled = short && !free;
      let tag = b.querySelector('.tp-price');
      if (!tag) { tag = document.createElement('i'); tag.className = 'tp-price'; b.prepend(tag); }
      tag.textContent = free ? 'Free' : `€${fee}`;
    });
  }

  /** open one of the panels: 'menu' (settings), 'boats-menu', 'teleport-menu', 'time-menu' */
  openMenu(id = 'menu') {
    if (this.openPanel && this.openPanel !== id) $(this.openPanel).classList.add('hidden');
    if (this.h.onMenuOpen) this.h.onMenuOpen(id);
    this.openPanel = id;
    this.menuOpen = true;
    $(id).classList.remove('hidden');
    document.body.classList.add('menu-open');
    document.querySelectorAll('#topbar button[data-panel]').forEach((b) => b.classList.toggle('on', b.dataset.panel === id));
  }
  closeMenu() {
    this.trying = null; // (whatever was tried on in the boat shop goes back: panels/boats.js)
    if (this.openPanel) $(this.openPanel).classList.add('hidden');
    this.openPanel = null;
    this.menuOpen = false;
    document.body.classList.remove('menu-open');
    document.querySelectorAll('#topbar button[data-panel]').forEach((b) => b.classList.remove('on'));
  }
  toggleMenu() {
    if (this.menuOpen) this.closeMenu();
    else this.openMenu();
  }

  /** in someone else's world: the time, weather, tide, day length and festa controls (and photo mode's hour)
   *  are greyed out, with a line saying why; the opener's sky is what everyone there sees. shared: any shared world,
   *  yours too, where photo mode's own hour is off (the clock runs on for everyone) */
  setSkyLocked(locked, shared) {
    for (const id of ['m-time', 'm-weather', 'm-tide', 'm-daylen']) $(id).querySelectorAll('button').forEach((b) => { b.disabled = locked; });
    for (const id of ['m-hour', 'm-festa']) $(id).disabled = locked;
    $('ph-hour').disabled = shared;
    $('ph-hour').title = shared ? 'The clock runs on for everyone in a shared world' : '';
    $('m-sky-lock').classList.toggle('hidden', !locked);
  }

  // ---- time of day ----
  setTime(mode, hour) {
    this.setSeg('m-time', mode);
    this.setClock(hour);
  }
  setTideLabel(s) {
    if (this._tideL !== s) { this._tideL = s; $('m-tide-l').textContent = s; }
  }

  setClock(h) {
    const c = fmtClock(h);
    if (c === this._clock) return;
    this._clock = c;
    $('m-clock').textContent = c;
    if (document.activeElement !== $('m-hour')) $('m-hour').value = h;
    $('tb-time-ic').setAttribute('href', h > 6.5 && h < 19.5 ? '#i-sun' : '#i-moon');
  }

  setReflectEnabled(on) {
    $('m-reflect').disabled = !on;
    $('m-reflect-row').classList.toggle('off', !on);
  }

  showRescue(on) {
    $('rescue').classList.toggle('hidden', !on);
  }

  setSeed(hex) {
    $('m-seed-input').value = hex;
  }

  setMinimap(on) {
    const b = $('m-minimap');
    b.textContent = on ? 'On' : 'Off';
    b.classList.toggle('on', on);
  }

  setAutopilot(on) {
    $('hud-auto').classList.toggle('hidden', !on);
    const b = $('m-auto');
    b.textContent = on ? 'On' : 'Off';
    b.classList.toggle('on', on);
    document.querySelectorAll('[data-action="autopilot"]').forEach((x) => x.classList.toggle('on', on));
  }

  _applyA11y() {
    document.documentElement.classList.toggle('big-text', !!settings.bigText);
  }

  /** the Controls table, with the keys as they're bound now */
  renderControls() {
    const rows = [];
    rows.push('<tr class="hd"><th></th><th>Keyboard</th><th>Gamepad</th><th>Touch</th></tr>');
    for (const [g, title] of Object.entries(GROUPS)) {
      rows.push(`<tr class="grp"><th colspan="4">${title}</th></tr>`);
      for (const [act, , second, label, grp] of BINDINGS) {
        if (grp !== g) continue;
        const k = keyFor(act);
        const keyBtn = `<button class="kbind${k ? '' : ' none'}" data-bind="${act}" title="Click, then press a key">${k ? keyName(k) : 'none'}</button>${second ? ` <kbd>${keyName(second)}</kbd>` : ''}`;
        rows.push(`<tr><td>${label}</td><td>${keyBtn}</td><td>${PAD[act] || ''}</td><td>${TOUCH[act] || ''}</td></tr>`);
      }
      for (const n of NOTES[g] || []) rows.push(`<tr><td colspan="4" class="note">${n}</td></tr>`);
    }
    $('ctl-table').innerHTML = rows.join('');
  }

  /** a caption for a sound: text, and where it is (-1 left .. 1 right, null: all round) */
  caption(text, pan = null) {
    if (!settings.captions) return;
    const el = $('captions');
    const line = document.createElement('div');
    const side = pan == null ? '' : pan < -0.35 ? '◀ ' : pan > 0.35 ? '' : '▲ ';
    line.textContent = `${side}${text}${pan != null && pan > 0.35 ? ' ▶' : ''}`;
    el.appendChild(line);
    while (el.children.length > 4) el.firstChild.remove();
    setTimeout(() => { line.classList.add('out'); setTimeout(() => line.remove(), 600); }, 3200);
  }

  /** Trials panel: best per trial in this world ({ sprint: s, …, timeattack: gates }) */
  renderTrials(bests) {
    for (const t of ['sprint', 'tour', 'timeattack', 'regatta']) {
      const el = $(`tr-${t}`), b = bests[t];
      el.textContent = b === undefined ? 'not run yet' : t === 'timeattack' ? `best ${b} gates` : `best ${fmtTime(b)}`;
      el.classList.toggle('has', b !== undefined);
    }
  }

  cameraToast(mode) {
    this.toast(`${CAMERA_NAMES[mode]} camera`);
  }

  updateHud(speed, distance, throttle, boost, boosting, idle) {
    const [label, k] = UNIT[settings.units] || UNIT.kn;
    $('hud-speed').textContent = Math.round(speed * k);
    $('hud-unit').textContent = label;
    $('hud-dist').textContent = `${(distance / 1000).toFixed(2)} km`;
    // throttle bar: reverse to the left of neutral (33%), forward to the right
    const bar = $('hud-throttle');
    const n = 33.3;
    if (throttle >= 0) { bar.style.left = `${n}%`; bar.style.width = `${throttle * (100 - n)}%`; }
    else { bar.style.width = `${-throttle * n * 2}%`; bar.style.left = `${n + throttle * n * 2}%`; }
    const bb = $('hud-boost');
    bb.style.width = `${boost * 100}%`;
    bb.classList.toggle('on', boosting);
    $('hud').classList.toggle('idle', idle && !this.menuOpen && !boosting && boost > 0.99);
  }

  // contextual hint at the bottom of the screen; with an action it is tappable
  setPrompt(text, action = null) {
    const key = `${text}|${action}`;
    if (key === this._promptKey) return;
    this._promptKey = key;
    this._promptAction = action;
    const el = $('prompt');
    el.classList.toggle('hidden', !text);
    el.classList.toggle('clickable', !!action);
    if (text) el.innerHTML = forTouch(text);
  }

  // ---- a job you came upon (a town's board, an air job's beam): take it (Y) or leave it (X) ----
  /** owner: who asked (only they can take it back); o: { icon (a symbol in index.html), did, title, desc, accept, decline } */
  ask(owner, key, o) {
    if (this._ask && this._ask.key === key) return;
    this._ask = { owner, key, ...o };
    $('ask-did').textContent = o.did;
    $('ask-t').innerHTML = o.icon ? `<svg class="ic"><use href="#i-${o.icon}"/></svg> ` : '';
    $('ask-t').append(`${o.title}?`); // (another player's name may be in it: as text)
    $('ask-d').textContent = o.desc || '';
    $('ask-ky').textContent = keyName(keyFor('accept'));
    $('ask-kn').textContent = keyName(keyFor('decline'));
    $('ask-y').onclick = () => this.answer(true);
    $('ask-n').onclick = () => this.answer(false);
    const el = $('ask');
    el.classList.remove('hidden');
    requestAnimationFrame(() => el.classList.add('show'));
  }

  /** take the question away (it was owner's, and, given a key, that one) */
  unask(owner, key = null) {
    const a = this._ask;
    if (!a || a.owner !== owner || (key && a.key !== key)) return;
    this._ask = null;
    const el = $('ask');
    el.classList.remove('show');
    setTimeout(() => { if (!this._ask) el.classList.add('hidden'); }, 300);
  }

  /** Y or X (or a click): true if there was a question to answer */
  answer(yes) {
    const a = this._ask;
    if (!a) return false;
    this.unask(a.owner);
    (yes ? a.accept : a.decline)?.();
    return true;
  }

  get asking() { return this._ask ? this._ask.key : null; }

  // ---- the radio: a little wireless set at the top left; its line types out as it's spoken ----
  setRadio(text, urgent = false) {
    const el = $('radio');
    clearInterval(this._radioType);
    if (!text) { el.classList.remove('show', 'on-air'); return; }
    const t = $('radio-t');
    t.textContent = '';
    this.note('radio', text);
    // the dial: a station for the kind of line (an urgent call comes in on the harbour channel)
    const freq = $('radio-f');
    if (freq) freq.textContent = urgent ? 'CH 16 · HARBOUR' : `RADIO LAGUNA · ${(96 + (text.length % 30) / 10).toFixed(1)}`;
    const needle = $('radio-needle');
    if (needle) needle.style.left = `${urgent ? 84 : 18 + (text.length * 7) % 56}%`;
    // the words come over the air a few at a time
    const cps = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 1e4 : 42;
    let i = 0;
    const tStart = performance.now();
    const step = () => {
      const n = Math.min(text.length, Math.ceil(((performance.now() - tStart) / 1000) * cps));
      if (n > i) { i = n; t.textContent = text.slice(0, i); }
      if (i >= text.length) {
        clearInterval(this._radioType);
        el.classList.remove('on-air');
      }
    };
    el.classList.add('on-air');
    this._radioType = setInterval(step, 30);
    step();
    el.classList.toggle('urgent', urgent);
    el.classList.remove('hidden');
    el.classList.add('show');
  }

  // ---- the gondola's rhythm bar: m = { phase, last, lastT, zone } or null ----
  setRowMeter(m) {
    const el = $('row-meter');
    el.classList.toggle('hidden', !m);
    $('touch-row').classList.toggle('hidden', !m);
    document.body.classList.toggle('rowing', !!m);
    if (!m) return;
    if (!this._zoneSet) {
      this._zoneSet = true;
      const z = el.querySelector('.rm-zone');
      z.style.left = `${(m.zone[0] / 1.3) * 100}%`;
      z.style.width = `${((m.zone[1] - m.zone[0]) / 1.3) * 100}%`;
    }
    el.querySelector('.rm-mk').style.left = `${(Math.min(1.3, m.phase) / 1.3) * 100}%`;
    el.classList.toggle('ready', m.phase >= m.zone[0] && m.phase <= m.zone[1]);
    const g = $('rm-g');
    const txt = m.last && m.lastT < 0.9 ? m.last + (m.combo > 2 && m.last !== 'Back stroke' ? ` ×${m.combo}` : '') : '';
    if (g.textContent !== txt) {
      g.textContent = txt;
      g.className = `rm-g ${m.last ? m.last.toLowerCase().replace(/\s/g, '-') : ''}`;
    }
  }

  // ---- free-roam jobs ----
  jobShow() { $('job').classList.remove('hidden'); }
  jobHide() { $('job').classList.add('hidden'); }

  /** where you're bound: its coordinate, under the arrow (the job panel and the lead panel) */
  _at(id, at) {
    const el = $(id);
    if (!el) return;
    el.classList.toggle('hidden', !at);
    if (at) el.textContent = '⌖ ' + fmtXY(at[0], at[1]);
  }
  /** the "Next" line (nextLine.js), with how far off it is and which way (relative to the heading); null: none */
  leadUpdate(n, dist = 0, bearing = 0) {
    const el = $('lead');
    const step = $('job-step');
    step.classList.toggle('hidden', !n?.folded);
    if (n?.folded) step.replaceChildren(Object.assign(document.createElement('b'), { textContent: n.step }), ` ${forTouch(n.sub)}`);
    if (!n || n.folded) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    $('lead-step').textContent = n.step || '';
    $('lead-title').textContent = n.title;
    $('lead-go').classList.toggle('hidden', !n.at);
    const b = Math.atan2(Math.sin(bearing), Math.cos(bearing));
    $('lead-arrow').style.transform = `rotate(${(-b * 180) / Math.PI}deg)`;
    $('lead-dist').textContent = dist >= 1500 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`;
    $('lead-sub').textContent = forTouch(n.sub);
    this._at('lead-xy', n.at && [n.at.x, n.at.z]);
    $('lead-tp').classList.toggle('hidden', !(n.at && dist > 10000));
    // under the job or trial panel when one's up (their height changes with what they say), else its own place
    let below = 0;
    for (const id of ['job', 'trial']) { const e = $(id); if (e && !e.classList.contains('hidden')) below = Math.max(below, e.getBoundingClientRect().bottom); }
    const top = below ? `${Math.round(below + 8)}px` : '';
    if (el.style.top !== top) el.style.top = top;
  }
  /** rows (optional): a list under it, [{ label, value, on (lit), dot (a colour), bar (0..1), low (red) }] */
  /** how a game's played: { title, goal, keys: [[keys, what they do]], trophy (what wins it; null: won) }, up till it's begun
   *  (E, or a tap: go); null takes it down */
  howCard(h, go) {
    const el = $('how');
    el.classList.toggle('hidden', !h);
    if (!h) return;
    $('how-title').textContent = h.title;
    $('how-goal').textContent = h.goal;
    $('how-keys').innerHTML = h.keys.map(([k, does]) => `<div><span>${forTouch(k.split(' ').map((q) => `<kbd>${q}</kbd>`).join(' '))}</span><span>${does}</span></div>`).join('');
    $('how-trophy').textContent = h.trophy ? `Trophy: ${h.trophy}` : '';
    $('how-go').innerHTML = forTouch('<kbd>E</kbd> begin');
    el.onclick = go;
  }

  jobUpdate(j) {
    const rows = j.rows || [], key = JSON.stringify(rows);
    if (key !== this._rowsKey) {
      if (this._rowsKey == null) new ResizeObserver(() => { const b = $('job').getBoundingClientRect().bottom; document.documentElement.style.setProperty('--job-end', $('job').classList.contains('list') && !document.body.classList.contains('touch') ? '3.9rem' : `${Math.round(b)}px`); }).observe($('job'));
      this._rowsKey = key;
      $('job').classList.toggle('list', !!rows.length);
      $('job-rows').replaceChildren(...rows.map((r) => {
        const el = document.createElement('div'), add = (cls, text) => { const s = document.createElement('span'); s.className = cls; s.textContent = text; el.append(s); return s; };
        el.className = `${r.on ? 'on' : ''}${r.bar == null ? '' : ' bar'}${r.low ? ' low' : ''}`;
        if (r.bar != null) add('fill', '').style.width = `${Math.round(Math.min(1, r.bar) * 100)}%`;
        add('', r.label); add('', r.value);
        if (r.dot) add('dot', '').style.background = r.dot;
        return el;
      }));
    }
    $('job-title').textContent = j.title;
    const t = $('job-time');
    t.style.display = j.time == null ? 'none' : ''; // untimed jobs (the cargo run)
    if (j.time != null) {
      t.textContent = fmtTime(Math.max(0, j.time));
      t.classList.toggle('low', !j.up && j.time < (j.low || 10)); // up: a stopwatch counting up
    } else if (j.big) { t.style.display = ''; t.textContent = j.big; t.classList.remove('low'); }
    // (nowhere to steer for: a game at an attraction)
    $('job').querySelector('.trial-row').style.display = j.dist == null ? 'none' : '';
    if (j.dist == null) { $('job-sub').textContent = forTouch(j.sub || ''); return this._at('job-xy', null); }
    const b = Math.atan2(Math.sin(j.bearing), Math.cos(j.bearing));
    $('job-arrow').style.transform = `rotate(${(-b * 180) / Math.PI}deg)`;
    $('job-dist').textContent = `${Math.round(j.dist)} m`;
    $('job-sub').textContent = forTouch(j.sub);
    this._at('job-xy', j.at);
  }
  flash() {
    const f = $('flash');
    f.classList.remove('on');
    void f.offsetWidth;
    f.classList.add('on');
  }
  setLog(s) {
    $('m-log').textContent = `€${s.earned} from ${s.fares} taxi fares and ${s.deliveries} deliveries · ${s.bottles} bottles · ${s.postcards} postcards · ${s.parked} parked`;
  }

  // ---- speed trials ----
  trialShow(name) {
    $('trial-name').textContent = name;
    $('trial').classList.remove('hidden');
  }
  trialHide() {
    $('trial').classList.add('hidden');
  }
  trialUpdate(s) {
    const t = $('trial-time');
    t.textContent = fmtTime(s.time);
    t.classList.toggle('low', s.timeAttack && s.time < 6);
    const g = s.total ? `Gate ${s.gate}/${s.total}` : `Gate ${s.gate}`;
    $('trial-gates').textContent = s.place ? `${g} · ${['1st', '2nd', '3rd', '4th'][s.place - 1]} place` : g;
    const bearing = Math.atan2(Math.sin(s.bearing), Math.cos(s.bearing));
    $('trial-arrow').style.transform = `rotate(${(-bearing * 180) / Math.PI}deg)`;
    $('trial-dist').textContent = `${Math.round(s.dist)} m`;
    $('trial-best').textContent = s.best === undefined ? '' : s.timeAttack ? `Best: ${s.best} gates` : `Best: ${fmtTime(s.best)}`;
  }
  countdown(text) {
    const el = $('countdown');
    el.textContent = text;
    el.classList.remove('pop');
    void el.offsetWidth; // restart the animation
    el.classList.add('pop');
  }
  trialResult(r) {
    this._lastTrial = r.type;
    this.resultOpen = true;
    document.body.classList.add('menu-open');
    $('res-medal').innerHTML = medalHtml(r.medal);
    $('res-title').textContent = r.medal ? `${r.name}: ${r.medal}` : `${r.name} complete`;
    $('res-time').textContent = r.gates !== undefined ? `${r.gates} gates` : fmtTime(r.time);
    $('res-detail').textContent = r.detail;
    $('res-best').textContent = r.record ? 'New personal best!' : r.gates !== undefined ? `Best: ${r.best} gates` : `Best: ${fmtTime(r.best)}`;
    $('res-targets').textContent = r.targets;
    $('res-ghost-row').style.display = r.type === 'timeattack' ? 'none' : '';
    $('res-board').classList.toggle('hidden', !this._board); // (a shared race's board, when there is one)
    $('trial-result').classList.remove('hidden');
  }
  /** a shared race's board in the result card (src/net/race.js): rows { nick, you, time (s; null out; undefined
   * still racing) } in place order. o: { open (show the card if it isn't up: you're out), going (s left for the
   * rest; -1 still racing, no cutoff yet; 0 all in), out, name } */
  raceBoard(rows, o) {
    const list = $('rb-list');
    list.replaceChildren(...rows.map((r, k) => {
      const li = document.createElement('li');
      li.className = (r.you ? 'you ' : '') + (r.time > 0 ? 'home' : r.time === null ? 'out' : 'going');
      const pl = document.createElement('b'), n = document.createElement('span'), t = document.createElement('span');
      pl.textContent = r.time > 0 ? `${k + 1}` : '–'; // (rows come in place order: those home first)
      n.textContent = r.you ? `${r.nick} (you)` : r.nick;
      t.textContent = r.time > 0 ? fmtTime(r.time) : r.time === null ? 'out' : 'racing…';
      li.append(pl, n, t);
      return li;
    }));
    $('rb-note').textContent = o.going > 0 ? `${Math.ceil(o.going)} s left for the rest to finish` : o.going < 0 ? 'Still racing' : 'Final results';
    this._board = true; // (until the card's closed)
    if (this.resultOpen || o.open) $('res-board').classList.remove('hidden');
    if (o.open && !this.resultOpen) {
      // out of it (quit, off course, or the time ran out): a card with just the board
      this.resultOpen = true;
      document.body.classList.add('menu-open');
      $('res-medal').innerHTML = medalHtml(null);
      $('res-title').textContent = `${o.name} race`;
      $('res-time').textContent = o.out ? 'Out' : '—';
      $('res-detail').textContent = o.out ? 'You’re out of this one' : '';
      $('res-best').textContent = '';
      $('res-targets').textContent = '';
      $('res-ghost-row').style.display = 'none';
      $('trial-result').classList.remove('hidden');
    }
  }

  hideResult() {
    $('res-board').classList.add('hidden');
    this._board = false;
    this.resultOpen = false;
    if (!this.menuOpen) document.body.classList.remove('menu-open');
    $('trial-result').classList.add('hidden');
  }
}

Object.assign(UI.prototype, boatsPanel, cabinetPanel, dailyPanel, tidesPanel, albumPanel, newsPanel);
