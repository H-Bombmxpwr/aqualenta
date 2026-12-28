import { SHIRTS } from '../boats/models.js';
// DOM overlay: title screen, fading HUD, toasts, settings menu, speed-trial
// HUD and results, touch buttons.
import { settings, saveSettings, IS_TOUCH, CAMERA_NAMES } from '../core/settings.js';
import { PLAYER_BOATS, BOAT_ORDER, BOAT_GROUPS, BIG_SHIPS } from '../boats/playerBoats.js';
import { QUIRKS } from '../boats/abilities.js';
import { boatStats } from '../boats/boatStats.js';
import { fmtClock } from '../environment/timeOfDay.js';
import { PAINTS, FLAGS, paintFor, paintable, lionsNeeded } from '../boats/paint.js';
import { SILVER_FIGURE, GOLD_FIGURE } from '../missions/lions/index.js';
import { BINDINGS, keyFor, keyName } from '../input/input.js';
import { forTouch } from './touchText.js';

// the Controls table: [action or null, label, gamepad, touch] by group; keyboard keys come from the bindings
const PAD = { throttleUp: 'RT', throttleDown: 'LT', steerLeft: 'left stick', steerRight: 'left stick', boost: 'A', autopilot: 'X', ability: 'B', searchlight: 'LB',
  fish: 'RB', camera: 'Y', map: 'Back', hud: 'L3', photo: 'R3', trial: 'D-pad ↑', minimap: 'D-pad ↓', cycleBoat: 'D-pad ←', favBoat: 'D-pad →', menu: 'Start' };
const TOUCH = { throttleUp: 'stick up, or the lever (bottom right)', throttleDown: 'stick down, or the lever', cut: 'double-tap the lever', steerLeft: 'stick (bottom left)', steerRight: 'stick (bottom left)',
  sonar: 'the sonar button over boost (in a sub)', chat: 'the 💬 button (in a shared world)', boost: 'Boost button', autopilot: '<svg class="ic"><use href="#i-wheel"/></svg>', ability: '<svg class="ic"><use href="#i-spark"/></svg> over boost (glows when ready), or tap the prompt', searchlight: '<svg class="ic"><use href="#i-lamp"/></svg> over boost', cycleBoat: 'Menu › Boats', favBoat: 'Menu › Boats',
  barge: 'Menu › Boats › Big ships', garbage: 'tap the prompt (in the barge)', fish: 'tap the prompt / panel', trial: 'Menu › Trials', photo: 'Menu › Photo mode', camera: '<svg class="ic"><use href="#i-spyglass"/></svg>', map: '<svg class="ic"><use href="#i-map"/></svg> in the dock, or tap the minimap', menu: '<svg class="ic"><use href="#i-menu"/></svg> top left', hud: 'Menu › Hide the HUD', minimap: 'Menu › Minimap', fullscreen: 'Menu › Full screen', windLeft: 'wind panel', windRight: 'wind panel', windSlower: 'wind panel', windFaster: 'wind panel' };
const GROUPS = { drive: 'Driving', do: 'Things to do', screen: 'Camera & screen', sail: 'Sailing' };
const NOTES = {
  drive: ['Gondola: row a stroke in time with the oar with throttle ahead (tap), a back stroke with astern'],
  do: ['Taxi: stop by a yellow passenger, take them to the yellow beam', 'Deliveries: stop at a crate dock, take the load to the beam',
    'Bottles: drive through them. Postcards: stop in the orange ring. Lions: pass close by one (the badge by the map shows your collection)', 'Parking: stop inside a berth with blue poles and a P',
    'Acqua alta: people stranded on flooded campi wave from the edge; stop by them to ferry them to a dry quay'],
  screen: ['Look around: drag the mouse / right stick / drag on the right side'],
};

/** a medal: a ribbon in the Venetian colours and a disc of brass, silver or gold with its emblem */
export function medalSVG(a, won = true) {
  const icon = a.secret && !won ? '' : `<svg x="20" y="36" width="24" height="24" class="mi"><use href="#i-${a.icon}"/></svg>`;
  return `<svg viewBox="0 0 64 76" class="medal t-${a.tier}${won ? '' : ' locked'}" aria-hidden="true">
    <path d="M17 0h12l8 26H25z" class="rib r1"/><path d="M35 0h12l-8 26H27z" class="rib r2"/>
    <circle cx="32" cy="48" r="24" class="disc"/><circle cx="32" cy="48" r="19.5" class="ring"/>
    ${icon}${a.secret && !won ? '<text x="32" y="56" text-anchor="middle" class="q">?</text>' : ''}</svg>`;
}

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
/** no emoji in the notifications: strip pictographs (and their joiners and variation marks) from a message */
export const plain = (t) => String(t ?? '').replace(/(?:[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]|\u{FE0F}|\u{200D}|\u{20E3})+\s*/gu, '').replace(/\s{2,}/g, ' ').trim();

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
    // grouped (there are a lot of them), the fliers on their own
    // (each group's little V switch takes the whole group in or out of the V rotation)
    $('m-boat').innerHTML = BOAT_GROUPS.map(([label, ks], gi) => `<div class="boat-group"><div class="bg-head"><span class="bg-label">${label}</span><button class="bg-rot" data-g="${gi}" title="Whether V stops at the boats in this group"></button></div><div class="bg-row">${ks.map((k) => `<button data-v="${k}">${PLAYER_BOATS[k].name}</button>`).join('')}</div></div>`).join('')
      // and the big ships (B on a keyboard; here for a touch screen too): out on open water only, never in V's round
      + `<div class="boat-group big"><div class="bg-head"><span class="bg-label">Big ships</span><span class="bg-note">open water</span></div><div class="bg-row">${BIG_SHIPS.map((k) => `<button data-v="${k}">${PLAYER_BOATS[k].name}</button>`).join('')}</div></div>`;
    this._seg('m-boat', settings.boat, (v) => this.h.onBoat(v));
    $('m-boat').addEventListener('click', (e) => {
      const g = e.target.closest('button.bg-rot');
      if (!g) return;
      const ks = BOAT_GROUPS[Number(g.dataset.g)][1], L = new Set(settings.skipBoats || []);
      if (ks.some((k) => !L.has(k))) {
        // some of the group are in: take them all out (as long as something is left for V)
        if (BOAT_ORDER.every((k) => L.has(k) || ks.includes(k))) return this.toast('Keep at least one boat in the V rotation');
        ks.forEach((k) => L.add(k));
      } else ks.forEach((k) => L.delete(k));
      settings.skipBoats = [...L];
      saveSettings();
      this.markRotation();
      if (this._blurbType) this.setBoatBlurb(this._blurbType);
    });
    this.markRotation();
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
    this.setBoatBlurb(settings.boat);
    // the paint shop
    $('paint-flag').innerHTML = FLAGS.map(([v, n]) => `<button data-v="${v}">${n}</button>`).join('');
    $('paint-flag').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && !b.disabled) this.h.onFlag(b.dataset.v); });
    for (const b of document.querySelectorAll('#paint-lantern-seg button')) b.addEventListener('click', () => { if (!b.disabled) this.h.onLantern(b.dataset.v === 'on'); });
    for (const b of document.querySelectorAll('#paint-figure-seg button')) b.addEventListener('click', (e) => { if (!e.currentTarget.disabled) this.h.onFigurehead(b.dataset.v === 'bronze' ? true : b.dataset.v === 'off' ? false : b.dataset.v); });
    document.querySelectorAll('#paint-shop .swatches').forEach((el) => el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b && !b.disabled) this.h.onPaint(el.dataset.part, b.dataset.v);
    }));
    $('paint-name').addEventListener('change', () => this.h.onBoatName($('paint-name').value.trim().slice(0, 18)));
    // (a name still being typed is set first: pressing the button takes the focus, which sends 'change')
    $('paint-name-all').addEventListener('click', () => this.h.onBoatNameAll());
    $('paint-name').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') $('paint-name').blur(); });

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

  /** a themed tally plate: how many, and a bar to the figurehead they earn (done: it's yours already) */
  _tally(kind, n, need, noun, extra = '', done = n >= need) {
    const f = done ? 1 : n / need;
    return `<div class="tally ${kind}${done ? ' done' : ''}"><div class="tl-n"><b>${n}</b><span>${noun}${n === 1 ? '' : 's'}${extra ? ` <i>${extra}</i>` : ''}</span></div>`
      + `<div class="tl-bar"><div style="width:${(f * 100).toFixed(1)}%"></div></div>`
      + `<div class="tl-t">${done ? `The ${kind} lion figurehead is yours: set it in the Boats panel` : `${need - n} more for the ${kind} lion figurehead <em>${Math.min(n, need)} / ${need}</em>`}</div></div>`;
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

  /** boats V skips get a struck-through look in the boat list */
  markRotation() {
    const L = settings.skipBoats || [];
    $('m-boat').querySelectorAll('button[data-v]').forEach((b) => b.classList.toggle('no-rot', L.includes(b.dataset.v)));
    $('m-boat').querySelectorAll('button.bg-rot').forEach((g) => {
      const on = BOAT_GROUPS[Number(g.dataset.g)][1].some((k) => !L.includes(k));
      g.classList.toggle('on', on);
      g.innerHTML = on ? '<kbd>V</kbd> on' : '<kbd>V</kbd> off';
    });
  }

  /** Boats › Skipper: shirt swatches, man or woman, cap or not; onChange after each */
  renderSkipper(onChange) {
    const sk = settings.skipper || (settings.skipper = { shirt: SHIRTS[0], woman: false, hat: true });
    $('sk-shirt').innerHTML = SHIRTS.map((c) => `<button data-v="${c}" class="sw${sk.shirt === c ? ' on' : ''}" style="--c:${c}" title="${c}"></button>`).join('');
    $('sk-shirt').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; sk.shirt = b.dataset.v; saveSettings(); this.renderSkipper(onChange); onChange(); };
    for (const [id, cur, set] of [['sk-who', sk.woman ? 'woman' : 'man', (v) => { sk.woman = v === 'woman'; }], ['sk-hat', sk.hat === false ? 'off' : 'on', (v) => { sk.hat = v === 'on'; }]]) {
      $(id).querySelectorAll('button').forEach((b) => {
        b.classList.toggle('on', b.dataset.v === cur);
        b.onclick = () => { set(b.dataset.v); saveSettings(); this.renderSkipper(onChange); onChange(); };
      });
    }
  }

  /** dim the boat buttons for which ok(type) is false (still clickable: the switch says why it can't) */
  setBoatRoom(ok) {
    $('m-boat').querySelectorAll('button[data-v]').forEach((b) => {
      const fits = ok(b.dataset.v);
      b.classList.toggle('no-room', !fits);
      b.setAttribute('aria-disabled', String(!fits));
      b.title = fits ? '' : BIG_SHIPS.includes(b.dataset.v) ? 'Needs open water' : 'Not enough room here';
    });
  }

  setBoatBlurb(type) {
    this._blurbType = type;
    const b = PLAYER_BOATS[type];
    $('m-boat-blurb').textContent = b ? forTouch(`${b.name}: ${b.blurb}`) : '';
    const q = QUIRKS[type];
    if (!b || b.hidden || !q) { $('m-boat-card').innerHTML = ''; return; }
    const st = boatStats(type);
    const bar = (label, v, note) => `<div class="stat"><span>${label}</span><i><b style="width:${Math.round(v * 100)}%"></b></i><em>${note}</em></div>`;
    const fav = settings.favBoat === type, skip = (settings.skipBoats || []).includes(type);
    $('m-boat-card').innerHTML =
      `<div class="quirk"><strong>★ ${q.name}</strong> ${forTouch(q.text)}</div>` +
      bar('Speed', st.speed, `${st.kn} kn`) + bar('Acceleration', st.accel, '') +
      bar('Handling', st.handling, '') + bar('Size', st.size, `${st.m < 10 ? st.m.toFixed(1) : Math.round(st.m)} m · ${st.massLabel}`) +
      `<div class="card-btns"><button class="fav-btn${fav ? ' on' : ''}" id="m-fav">${fav ? `<kbd>R</kbd> Your saved boat` : `Save as my <kbd>R</kbd> boat`}</button>` +
      `<button class="fav-btn rot-btn${skip ? '' : ' on'}" id="m-rot" title="Whether V stops at this boat">${skip ? 'Skipped by <kbd>V</kbd>' : 'In the <kbd>V</kbd> rotation'}</button></div>`;
    $('m-rot').onclick = () => {
      const L = new Set(settings.skipBoats || []);
      if (L.has(type)) L.delete(type);
      else if (BOAT_ORDER.filter((k) => !L.has(k)).length <= 1) return this.toast('Keep at least one boat in the V rotation');
      else L.add(type);
      settings.skipBoats = [...L];
      saveSettings();
      this.setBoatBlurb(type);
      this.markRotation();
    };
    $('m-fav').onclick = () => {
      settings.favBoat = type;
      saveSettings();
      this.setBoatBlurb(type);
      this.toast(`${b.name} saved: press R to jump back into it`);
    };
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

  /** remember a message for the Recent panel (kind: 'msg', 'radio' or 'trophy') */
  note(kind, text, extra = '', action = null) {
    text = plain(text); extra = plain(extra);
    if (!text || (kind === 'msg' && text.length < 8)) return; // ("Hop!", "BWAAAH": not worth keeping)
    const L = (this.news = this.news || []);
    const last = L[0];
    if (last && last.text === text && Date.now() - last.at < 5000) return;
    L.unshift({ kind, text, extra, action, at: Date.now() });
    if (L.length > 80) L.length = 80;
    if (this.openPanel === 'news-menu') this.renderNews();
    else this._newsCount((this._unread || 0) + 1);
  }

  /** how many messages you haven't looked at yet: a number on the Log's bell (0 hides it) */
  _newsCount(n) {
    this._unread = n;
    for (const d of document.querySelectorAll('#tb-news .news-dot, #ts-news .news-dot')) {
      d.classList.toggle('hidden', !n);
      d.textContent = n > 9 ? '9+' : n ? String(n) : '';
    }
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

  /** a new world: forget what belonged to the old one (its messages, radio clues and their Follow buttons);
   *  trophies are your career, they stay */
  resetNews() {
    this.news = (this.news || []).filter((n) => n.kind === 'trophy');
    if (this.openPanel === 'news-menu') this.renderNews();
    this._newsCount(0);
  }

  /** the Recent panel */
  renderNews() {
    this._newsCount(0);
    const L = this.news || [];
    const ago = (t) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`; };
    const esc = (t) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
    $('news-list').innerHTML = L.length
      ? L.map((n, i) => `<div class="news-item ${n.kind}"><span class="news-k">${n.kind === 'trophy' ? '<svg class="ic"><use href="#i-trophy"/></svg>' : n.kind === 'radio' ? '<svg class="ic"><use href="#i-radio"/></svg>' : '<svg class="ic"><use href="#i-bell"/></svg>'}</span><div><b>${esc(n.text)}</b>${n.extra ? `<span>${esc(n.extra)}</span>` : ''}</div>${n.action ? `<button class="news-act" data-i="${i}">${esc(n.action.label)} →</button>` : ''}<em>${ago(n.at)}</em></div>`).join('')
      : '';
    // the newest slip types itself out, like the radio
    clearInterval(this._newsType);
    const first = $('news-list').querySelector('.news-item:first-child b');
    if (first && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const full = first.textContent;
      let k = 0;
      first.textContent = '';
      first.classList.add('nw-typing');
      this._newsType = setInterval(() => {
        k += 2;
        first.textContent = full.slice(0, k);
        if (k >= full.length) { clearInterval(this._newsType); first.classList.remove('nw-typing'); }
      }, 1000 / 30);
    }
    for (const b of $('news-list').querySelectorAll('.news-act')) b.onclick = () => { const n = L[+b.dataset.i]; if (n && n.action) { n.action.fn(); this.closeMenu(); } };
  }

  /** a message up top; with action ({ label, fn }) it's a button too: click it to act */
  toast(msg, ms = 1800, action = null, log = ms >= 3000 || !!action) {
    msg = forTouch(plain(msg));
    if (!msg) return;
    // answering a key or button press, with button notices off: say nothing (game.action sets `pressing`)
    if (this.pressing && settings.pressNotes === false && !action) return;
    // into Recent only the real announcements: not quick flashes (a boat's name, "Hop!", "Siren off")
    if (log) this.note('msg', msg, '', action);
    const t = $('toast');
    t.textContent = msg;
    t.classList.toggle('act', !!action);
    t.onclick = null;
    if (action) {
      const b = document.createElement('button');
      b.className = 'toast-act';
      b.textContent = `${action.label} →`;
      t.appendChild(b);
      t.onclick = () => { action.fn(); t.classList.remove('show', 'act'); t.onclick = null; };
    }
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

  /** the Teleport menu: the price on every card, and every card greyed out while the purse can't pay it */
  renderTeleportFees(fee, purse) {
    const short = purse < fee, have = `€${Math.floor(purse).toLocaleString()}`;
    $('tp-fee').innerHTML = short
      ? `Each teleport costs <b>€${fee}</b>. You have ${have}: earn the rest to teleport`
      : `Each teleport costs <b>€${fee}</b> from your purse (you have ${have})`;
    $('tp-fee').classList.toggle('short', short);
    document.querySelectorAll('#teleport-menu [data-tp]').forEach((b) => {
      b.disabled = short;
      let tag = b.querySelector('.tp-price');
      if (!tag) { tag = document.createElement('i'); tag.className = 'tp-price'; b.prepend(tag); }
      tag.textContent = `€${fee}`;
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

  /** the paint shop for this boat: swatches (some need lions), flag, name, figurehead */
  renderPaint(type, lions) {
    const lockText = (n) => ` (collect ${n} lions)`;
    const shop = $('paint-shop');
    const ok = paintable(type);
    shop.classList.toggle('off', !ok);
    $('paint-note').textContent = ok ? 'Each boat keeps its own colours, flag and name: Apply to all paints this name on every boat.' : 'This one can’t be repainted.';
    const p = paintFor(type);
    shop.querySelectorAll('.swatches').forEach((el) => {
      const part = el.dataset.part;
      el.innerHTML = PAINTS[part].map(([v, n, lock]) => {
        const locked = lions < lionsNeeded(lock);
        const on = (p[part] || '') === v;
        return `<button data-v="${v}" title="${n}${locked ? lockText(lionsNeeded(lock)) : ''}" class="sw${on ? ' on' : ''}${v ? '' : ' orig'}"${locked || !ok ? ' disabled' : ''} style="${v ? `--c:${v}` : ''}"></button>`;
      }).join('');
    });
    $('paint-flag').querySelectorAll('button').forEach((b) => {
      const lock = FLAGS.find(([v]) => v === b.dataset.v)[2];
      b.disabled = lions < lionsNeeded(lock);
      b.title = b.disabled ? `Collect ${lionsNeeded(lock)} lions` : '';
      b.classList.toggle('on', (p.flag || '') === b.dataset.v);
    });
    $('paint-name').value = paintFor(type).name || '';
    // the figurehead: bronze (all seventeen bronze lions; `true` in older saves), silver (five worlds' silver
    // lions) or gold (ten gold lions)
    const all = lions >= lionsNeeded('lions'), silverN = this.h.silverLions ? this.h.silverLions() : 0, goldN = this.h.goldLions ? this.h.goldLions() : 0;
    const figOk = { off: true, bronze: all, silver: silverN >= SILVER_FIGURE, gold: this.h.goldFigure() };
    const f = settings.figurehead, want = f === 'silver' || f === 'gold' ? f : f ? 'bronze' : 'off', figNow = figOk[want] ? want : 'off';
    const need = { bronze: `Collect all ${lionsNeeded('lions')} bronze lions`, silver: `Find ${SILVER_FIGURE} worlds' silver lions (${silverN} so far)`, gold: `Find ${GOLD_FIGURE} gold lions (${goldN} so far)` };
    for (const b of document.querySelectorAll('#paint-figure-seg button')) {
      const v = b.dataset.v;
      b.disabled = !figOk[v];
      b.title = figOk[v] ? '' : need[v];
      b.classList.toggle('on', v === figNow);
    }
    const N = lionsNeeded('lions');
    $('paint-figure-note').textContent = figNow !== 'off' ? `a ${figNow} lion on the bow`
      : `bronze: all ${N} lions${all ? ' ✓' : ''} · silver: ${Math.min(silverN, SILVER_FIGURE)}/${SILVER_FIGURE} · gold: ${Math.min(goldN, GOLD_FIGURE)}/${GOLD_FIGURE}`;
    const lit = lions >= lionsNeeded('lantern');
    for (const b of document.querySelectorAll('#paint-lantern-seg button')) {
      b.disabled = !lit && b.dataset.v === 'on';
      b.title = b.disabled ? `Collect ${lionsNeeded('lantern')} lions` : '';
      b.classList.toggle('on', (b.dataset.v === 'on') === !!(lit && settings.lionLantern));
    }
    $('paint-lantern-note').textContent = lit ? 'on the stern, lit after dark' : `at ${lionsNeeded('lantern')} bronze lions`;
    const next = [[3, 'rose marble hull'], [6, 'blown-glass trim'], [9, 'the lion standard flag'], [lionsNeeded('lantern'), 'the lion lantern'], [N, 'gold leaf, the winged lion flag and the bronze figurehead']].find(([n]) => lions < n);
    $('paint-unlocks').textContent = next ? `Lions: ${lions} of ${N}. At ${next[0]}: ${next[1]}.` : `All ${N} lions: everything unlocked.`;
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

  /**
   * the tide planner: pts [{t (h ahead), clock, h (m), kind}], marks (high/low/alta lines),
   * alta (m), block (m: the level at which your boat is stopped by the low bridges, or null)
   */
  renderTides({ pts, now, items, alta, block, stopped }) {
    const cv = $('td-chart'), g = cv.getContext('2d'), W = cv.width, H = cv.height;
    const L = 46, R = 12, T = 14, B = 40;
    const lo = -0.7, hi = 1.4;
    const X = (t) => L + (t / 24) * (W - L - R), Y = (h) => T + (1 - (h - lo) / (hi - lo)) * (H - T - B);
    g.clearRect(0, 0, W, H);
    g.font = '11px system-ui, sans-serif';
    // the weather forecast along the bottom
    const WX = { clear: '#8fb7c9', rain: '#5d6f7a', fog: '#a9a39a', storm: '#3d4650' };
    for (let i = 0; i < pts.length - 1; i++) { g.fillStyle = WX[pts[i].kind] || '#888'; g.fillRect(X(pts[i].t), H - B + 4, X(pts[i + 1].t) - X(pts[i].t) + 0.5, 8); }
    // levels
    g.strokeStyle = 'rgba(255,245,230,0.12)'; g.lineWidth = 1; g.fillStyle = 'rgba(255,245,230,0.55)'; g.textAlign = 'right'; g.textBaseline = 'middle';
    for (let h = -0.5; h <= 1.25; h += 0.25) { g.beginPath(); g.moveTo(L, Y(h)); g.lineTo(W - R, Y(h)); g.stroke(); if (Math.abs(h * 4 - Math.round(h * 4)) < 1e-6 && Math.round(h * 4) % 2 === 0) g.fillText(`${h >= 0 ? '+' : '−'}${Math.abs(h).toFixed(1)}`, L - 6, Y(h)); }
    // acqua alta band
    g.fillStyle = 'rgba(255,111,181,0.14)'; g.fillRect(L, T, W - L - R, Y(alta) - T);
    g.strokeStyle = 'rgba(255,111,181,0.7)'; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(L, Y(alta)); g.lineTo(W - R, Y(alta)); g.stroke();
    if (block != null && block < hi) { g.strokeStyle = '#e6c35c'; g.beginPath(); g.moveTo(L, Y(block)); g.lineTo(W - R, Y(block)); g.stroke(); }
    g.setLineDash([]);
    // the water
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(X(p.t), Y(p.h)) : g.moveTo(X(p.t), Y(p.h))));
    g.lineTo(X(24), Y(lo)); g.lineTo(X(0), Y(lo)); g.closePath();
    g.fillStyle = 'rgba(80,160,190,0.35)'; g.fill();
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(X(p.t), Y(p.h)) : g.moveTo(X(p.t), Y(p.h))));
    g.strokeStyle = '#9fd6e8'; g.lineWidth = 2.2; g.stroke();
    // flooded stretches drawn pink on the line
    g.strokeStyle = '#ff6fb5'; g.lineWidth = 3;
    for (let i = 0; i < pts.length - 1; i++) if (pts[i].h > alta && pts[i + 1].h > alta) { g.beginPath(); g.moveTo(X(pts[i].t), Y(pts[i].h)); g.lineTo(X(pts[i + 1].t), Y(pts[i + 1].h)); g.stroke(); }
    // hours along the bottom
    g.fillStyle = 'rgba(255,245,230,0.7)'; g.textAlign = 'center'; g.textBaseline = 'top';
    for (let t = 0; t <= 24; t += 3) g.fillText(t === 0 ? 'now' : fmtClock(pts[Math.min(pts.length - 1, Math.round(t * 4))].clock), X(t), H - B + 16);
    // now
    g.fillStyle = '#fbf3e6'; g.beginPath(); g.arc(X(0), Y(pts[0].h), 4, 0, Math.PI * 2); g.fill();
    $('td-now').textContent = now + (stopped ? ' · the clock is stopped (Time menu): this is how the next day would go' : '');
    $('td-list').innerHTML = items.map((x) => `<li>${x}</li>`).join('');
  }

  /** a trophy won: the medal and its name, for a few seconds */
  trophy(a) {
    this.note('trophy', `Trophy won: ${a.real || a.name}`, a.realText || a.text);
    const el = $('trophy-pop');
    el.innerHTML = `${medalSVG(a)}<div><small>Trophy won</small><b>${a.real || a.name}</b><span>${a.realText || a.text}</span></div>`;
    el.classList.remove('hidden');
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(this._trophyT);
    this._trophyT = setTimeout(() => el.classList.remove('show'), 5200);
  }

  /** the logbook: the lion you're after, the collection, and medals won and to win. onLion(id): go after that one;
   *  with no id, buy a chart to the current one */
  renderCabinet(list, lions, onLion) {
    const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    const hex = (k) => (parseInt(k, 16) >>> 0).toString(16).padStart(8, '0');
    const won = list.filter((a) => a.won).length;
    $('cab-sum').textContent = `${won} of ${list.length} medals`;
    $('cab-medals').innerHTML = list.map((a) => {
      const name = a.secret && !a.won ? a.name : a.real || a.name, text = a.secret && !a.won ? a.text : a.realText || a.text;
      return `<div class="medal-card${a.won ? ' won' : ''}">${medalSVG(a, a.won)}<b>${name}</b><span>${text}</span>${a.won ? `<em>${new Date(a.at).toLocaleDateString()}</em>` : ''}</div>`;
    }).join('');
    const icon = '<svg class="ic"><use href="#i-lion"/></svg>';
    // the lion you're after, what's known of it, and its chart
    const L = lions.looking;
    $('cab-looking').innerHTML = !L ? '<div class="looking"><b>Every lion in this world is home</b><span>Other worlds have a silver one each.</span></div>'
      : `<div class="looking"><small>Looking for</small><b>${esc(L.name)}</b><span>About ${L.far} to the ${L.dir}, ${esc(L.how)}.</span>`
        + `<em>${{ pin: 'It’s pinned on your maps: follow the gold line.', circle: 'It’s somewhere in the circle on your maps.' }[L.known] || 'No clue yet. Passengers, dock hands, bottles and the radio have them.'}</em></div>`
        + (L.known === 'pin' ? '' : `<button class="chart-buy" data-pick=""><b>Buy its chart · €${lions.price}</b><span>A pin on your maps, right on the lion. You have €${Math.floor(lions.money).toLocaleString()}</span></button>`);
    // the bronze ones, each named, with where it's found: click one to go after it instead
    const NEEDS = { seaplane: 'the seaplane', gondola: 'the gondola', minisub: 'a submarine', duck: 'the duck boat' };
    $('cab-lions').innerHTML = lions.collection.map((c) => {
      const open = !c.got && c.here, on = open && L && c.at === L.id, tag = open ? 'button' : 'div';
      return `<${tag} class="lt${c.got ? ' got' : ''}${on ? ' on' : ''}" title="${esc(c.how)}"${open ? ` data-pick="${esc(c.at)}"` : ''}><span class="lion${c.got ? ' got' : ''}">${icon}</span><b>${esc(c.name)}</b><em>${c.got ? 'Home' : !c.here ? 'Not in this world' : on ? 'Looking for it' : c.need ? `Needs ${NEEDS[c.need]}` : 'Still to find'}</em></${tag}>`;
    }).join('');
    // this world: its own silver lion, and the silver lions of every world you've found (once they're next, or you have one)
    document.querySelector('.cab-tabs [data-tab="silver"]').classList.toggle('hidden', !lions.silverKnown);
    $('cab-world-h').textContent = `This world · seed ${hex(lions.seed)}`;
    const others = lions.goldSeeds.filter((k) => k !== lions.seed);
    const where = lions.silverHow || 'on a raft by a quay';
    $('cab-n-bronze').textContent = `${lions.count}/${lions.total}`;
    $('cab-n-gold').textContent = `${lions.luck || 0}`;
    const ln = lions.luck || 0;
    $('cab-gold').innerHTML = `<div class="lt luck${ln ? ' got' : ''}"><span class="lion luck${ln ? ' got' : ''}">${icon}</span><b>Gold lions</b><em>The rarest, and on no chart. Now and then one drifts by on a bit of wreckage near a shore, glinting in the sun or glowing at night. Reach it before it drifts off: +€250.</em></div>`
      + this._tally('gold', ln, GOLD_FIGURE, 'gold lion', '', this.h.goldFigure());
    $('cab-n-silver').textContent = `${lions.goldCount}`;
    if (!this._cabTabs) {
      this._cabTabs = true;
      for (const b of document.querySelectorAll('.cab-tabs button')) b.addEventListener('click', () => {
        for (const o of document.querySelectorAll('.cab-tabs button')) o.classList.toggle('on', o === b);
        for (const t of document.querySelectorAll('.cab-tab')) t.classList.toggle('hidden', t.dataset.tab !== b.dataset.tab);
      });
    }
    const tag = lions.goldHere || !lions.silverAt ? 'div' : 'button';
    $('cab-world').innerHTML =
      `<${tag} class="lt gold${lions.goldHere ? ' got' : ''}"${tag === 'button' ? ` data-pick="${esc(lions.silverAt)}"` : ''}><span class="lion gold${lions.goldHere ? ' got' : ''}">${icon}</span><b>Silver lion</b><em>${lions.goldHere ? 'Found (+€100)' : `Still hidden: ${where}, somewhere in this world (it could be kilometres off). Click to go after it`}</em></${tag}>` +
      this._tally('silver', lions.goldCount, SILVER_FIGURE, 'silver lion', 'in all, one per world') +
      (others.length ? `<details class="cab-worlds"><summary><span>The other worlds you've found one in</span><b>${others.length}</b></summary><div class="cw-list">${others.map((k) => `<a class="cw" href="${location.pathname}?autostart#${hex(k)}" title="Sail to world #${hex(k)}">#${hex(k)}</a>`).join('')}</div><small>Tap one to sail there: it opens that world.</small></details>` : '');
    $('cab-lion-hint').textContent = lions.count >= lions.total
      ? `All ${lions.total} bronze lions are home: gold leaf, the winged lion flag and the bronze figurehead are yours.`
      : `The same ${lions.total} stand in every world, and one you’ve found is yours for good. Click one to go after it.`;
    for (const b of $('cabinet-menu').querySelectorAll('[data-pick]')) b.onclick = () => onLion(b.dataset.pick);
  }

  /** Trials panel: best per trial in this Venice ({ sprint: s, …, timeattack: gates }) */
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
  /** owner: who asked (only they can take it back); o: { icon, did, title, desc, accept, decline } */
  ask(owner, key, o) {
    if (this._ask && this._ask.key === key) return;
    this._ask = { owner, key, ...o };
    $('ask-did').textContent = o.did;
    $('ask-t').textContent = `${o.icon ? o.icon + ' ' : ''}${o.title}?`;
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
  setRadio(text, urgent = false, action = null) {
    const el = $('radio');
    clearInterval(this._radioType);
    if (!text) { el.classList.remove('show', 'act', 'on-air'); el.onclick = null; return; }
    text = plain(text);
    const t = $('radio-t');
    t.textContent = '';
    this.note('radio', text, '', action);
    el.classList.toggle('act', !!action);
    el.onclick = null;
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
        if (action) {
          const b = document.createElement('button');
          b.className = 'toast-act';
          b.textContent = `${action.label} →`;
          t.appendChild(b);
          el.onclick = () => { action.fn(); el.classList.remove('act'); el.onclick = null; b.remove(); };
        }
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

  // ---- the daily challenge panel ----
  renderDaily(d) {
    $('dl-day').innerHTML = `${d.today ? 'Today' : 'Challenge for'}: <b>${d.pretty}</b> · in the <b>${d.boat}</b>`;
    $('dl-streak').innerHTML = d.streak ? `<svg class="ic"><use href="#i-flame"/></svg> ${d.streak}-day streak${d.playedToday ? '' : ': play today to keep it'}` : 'Play today to start a streak'; // (only numbers in it)
    for (const ev of ['sprint', 'delivery']) {
      const b = d.best[ev], f = d.friend[ev];
      $(`dl-${ev}`).textContent = (b ? `best ${fmtTime(b)}` : 'not played yet') + (f ? ` · to beat ${fmtTime(f)}` : '');
    }
    const fr = Object.keys(d.friend).length;
    $('dl-friend').classList.toggle('hidden', !fr);
    $('dl-friend').textContent = fr ? '🔗 A friend sent you their times for this day: beat them!' : '';
    $('dl-today').classList.toggle('hidden', d.today);
    $('dl-link').disabled = !d.best.sprint && !d.best.delivery;
  }

  /** the day's shared boards: { sprint: [...], delivery: [...] }, or { error }, or null while loading */
  renderDailyBoards(b, myName) {
    const el = $('dl-boards');
    if (!b) { el.innerHTML = '<div class="none">Loading the day’s board…</div>'; return; }
    if (b.error) { el.innerHTML = `<div class="none">${b.error === 'offline' || b.error === 404 ? 'No shared board here (offline, or a server without one): your times stay on this device.' : 'The board isn’t answering just now.'}</div>`; return; }
    const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    el.innerHTML = [['sprint', '<svg class="ic"><use href="#i-watch"/></svg> Time trial'], ['delivery', '<svg class="ic"><use href="#i-crate"/></svg> Delivery run']].map(([ev, title]) => {
      const rows = (b[ev] || []).map((e) => `<li class="${myName && e.name === myName ? 'me' : ''}">${esc(e.name)}${e.ghost ? `<button class="race" data-race="${esc(e.id)}" title="Race their ghost" aria-label="Race ${esc(e.name)}'s ghost"><svg class="ic"><use href="#i-watch"/></svg></button>` : ''}<span class="t">${fmtTime(e.time)}</span></li>`).join('');
      return `<div><h4>${title}</h4>${rows ? `<ol>${rows}</ol>` : '<div class="none">Nobody yet: be the first</div>'}</div>`;
    }).join('');
  }

  // ---- free-roam jobs ----
  jobShow() { $('job').classList.remove('hidden'); }
  jobHide() { $('job').classList.add('hidden'); }

  /** the lion lead you're following: an arrow, how far, and what to do; null hides it */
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
    if (!n) { el.classList.add('hidden'); return; }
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
  /** the album panel: a grid of postcards; click one to see it big */
  renderCatch(entries) {
    const el = $('catch-log');
    if (!entries.length) return;
    el.innerHTML = '<table>' + entries.map((e) => `<tr><td>${e.boot ? '🥾' : '🐟'} ${e.name}</td><td>× ${e.n}</td><td>${e.boot ? '' : `best ${e.best} kg`}</td></tr>`).join('') + '</table>';
  }

  renderAlbum(cards, onDelete) {
    if (onDelete) this._albumDel = onDelete;
    const grid = $('album-grid');
    grid.innerHTML = '';
    $('album-empty').classList.toggle('hidden', cards.length > 0);
    $('album-view').classList.add('hidden');
    const label = (c) => `${c.name} · ${fmtClock(c.hour ?? 12)} · ${PLAYER_BOATS[c.boat]?.name || ''}${c.vessel ? ` “${c.vessel}”` : ''}`;
    for (const c of cards) {
      const b = document.createElement('button');
      b.className = 'card';
      b.title = label(c);
      const img = document.createElement('img');
      img.src = c.img;
      img.alt = c.name;
      const cap = document.createElement('span');
      cap.textContent = c.name;
      b.append(img, cap);
      b.addEventListener('click', () => {
        $('album-view-img').src = c.img;
        $('album-view-cap').textContent = `${label(c)} · ${new Date(c.at).toLocaleDateString()}`;
        $('album-view').classList.remove('hidden');
        $('album-del').onclick = () => this._albumDel && this._albumDel(c.at);
        $('album-view').scrollIntoView({ block: 'nearest' });
      });
      grid.append(b);
    }
  }

  /** the postcard just taken: the picture, where, and how many so far */
  showPhoto(img, name, n) {
    const el = $('photo');
    $('photo-img').src = img;
    $('photo-cap').textContent = name;
    $('photo-n').textContent = `Postcard ${n}`;
    el.classList.remove('show');
    void el.offsetWidth; // restart the animation
    el.classList.add('show');
    clearTimeout(this._photoT);
    this._photoT = setTimeout(() => el.classList.remove('show'), 5200);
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
