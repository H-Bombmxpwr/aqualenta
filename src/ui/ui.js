// DOM overlay: title screen, fading HUD, toasts, settings menu, speed-trial
// HUD and results, touch buttons.
import { settings, saveSettings, IS_TOUCH, CAMERA_NAMES } from '../core/settings.js';
import { PLAYER_BOATS, BOAT_ORDER } from '../boats/playerBoats.js';
import { QUIRKS } from '../boats/abilities.js';
import { boatStats } from '../boats/boatStats.js';
import { fmtClock } from '../environment/timeOfDay.js';
import { PAINTS, FLAGS, paintFor, paintable } from '../boats/paint.js';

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
const MEDAL_ICON = { Gold: '🥇', Silver: '🥈', Bronze: '🥉' };

export function fmtTime(t) {
  t = Math.max(0, t);
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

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
    $('m-tp-lake').addEventListener('click', () => { this.closeMenu(); this.h.onTeleport('lake'); });
    $('m-tp-lighthouse').addEventListener('click', () => { this.closeMenu(); this.h.onTeleport('lighthouse'); });
    $('m-tp-island').addEventListener('click', () => { this.closeMenu(); this.h.onTeleport('island'); });
    for (const k of ['cathedral', 'bridge', 'shipyard', 'campo', 'grand']) $(`m-tp-${k}`).addEventListener('click', () => { this.closeMenu(); this.h.onTeleport(k); });

    this._seg('m-camera', settings.camera, (v) => this.h.onCamera(v));
    this._seg('m-quality', String(settings.quality), (v) => this.h.onQuality(Number(v)));
    this._seg('m-units', settings.units, (v) => { settings.units = v; saveSettings(); });
    $('m-boat').innerHTML = BOAT_ORDER.map((k) => `<button data-v="${k}">${PLAYER_BOATS[k].name}</button>`).join('');
    this._seg('m-boat', settings.boat, (v) => this.h.onBoat(v));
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
    document.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => this.openMenu(b.dataset.goto)));
    document.querySelectorAll('.menu-panel').forEach((el) => el.addEventListener('click', (e) => { if (e.target === el) this.closeMenu(); }));
    $('rescue').addEventListener('click', (e) => { e.stopPropagation(); this.h.onRescue(); });
    this.setBoatBlurb(settings.boat);
    // the paint shop
    $('paint-flag').innerHTML = FLAGS.map(([v, n]) => `<button data-v="${v}">${n}</button>`).join('');
    $('paint-flag').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && !b.disabled) this.h.onFlag(b.dataset.v); });
    document.querySelectorAll('#paint-shop .swatches').forEach((el) => el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b && !b.disabled) this.h.onPaint(el.dataset.part, b.dataset.v);
    }));
    $('paint-name').value = settings.boatName || '';
    $('paint-name').addEventListener('change', () => this.h.onBoatName($('paint-name').value.trim().slice(0, 18)));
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
    $('m-tutorial').addEventListener('click', () => { this.closeMenu(); this.h.onTutorial(); });
    // the daily challenge
    document.querySelectorAll('[data-daily]').forEach((b) => b.addEventListener('click', () => this.h.onDaily(b.dataset.daily)));
    $('dl-link').addEventListener('click', () => this.h.onDailyLink());
    $('dl-today').addEventListener('click', () => this.h.onDailyToday());
    const row = $('touch-row');
    row.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.h.onAction('row'); });
    $('fishing').addEventListener('click', (e) => { e.stopPropagation(); this.h.onAction('fish'); });
    $('job-cancel').addEventListener('click', (e) => { e.stopPropagation(); this.h.onAction('trial'); });
    $('trial-cancel').addEventListener('click', (e) => { e.stopPropagation(); this.h.onAction('trial'); });
    // wind panel: buttons, and drag the dial to point the wind
    for (const [id, a] of [['wind-left', 'windLeft'], ['wind-right', 'windRight'], ['wind-slower', 'windSlower'], ['wind-faster', 'windFaster']]) {
      $(id).addEventListener('click', (e) => { e.stopPropagation(); this.h.onAction(a); });
    }
    const dial = $('wind-dial');
    const aim = (e) => {
      const r = dial.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      if (Math.hypot(dx, dy) > 4) this.h.onWindAim(Math.atan2(dx, -dy)); // clockwise from the bow
    };
    dial.addEventListener('pointerdown', (e) => { e.stopPropagation(); dial.setPointerCapture(e.pointerId); aim(e); });
    dial.addEventListener('pointermove', (e) => { if (dial.hasPointerCapture(e.pointerId)) aim(e); });
    $('prompt').addEventListener('click', (e) => {
      e.stopPropagation();
      if (this._promptAction) this.h.onAction(this._promptAction);
    });

    for (const k of ['master', 'engine', 'ambience', 'music']) {
      const el = $(`m-${k}`);
      el.value = settings[k];
      el.addEventListener('input', () => {
        settings[k] = Number(el.value);
        saveSettings();
        this.h.onVolume();
      });
    }
    document.querySelectorAll('#touch-buttons button').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.h.onAction(b.dataset.action);
      });
    });

  }

  _seg(id, value, onChange) {
    const root = $(id);
    const set = (v) => root.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    set(value);
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      set(b.dataset.v);
      onChange(b.dataset.v);
    });
    root._set = set;
  }

  setSeg(id, v) {
    $(id)._set(String(v));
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

  /** dim and disable boat buttons for which ok(type) is false */
  setBoatRoom(ok) {
    $('m-boat').querySelectorAll('button').forEach((b) => {
      const fits = ok(b.dataset.v);
      b.disabled = !fits;
      b.title = fits ? '' : 'Not enough room here';
    });
  }

  setBoatBlurb(type) {
    const b = PLAYER_BOATS[type];
    $('m-boat-blurb').textContent = b ? `${b.name}: ${b.blurb}` : '';
    const q = QUIRKS[type];
    if (!b || b.hidden || !q) { $('m-boat-card').innerHTML = ''; return; }
    const st = boatStats(type);
    const bar = (label, v, note) => `<div class="stat"><span>${label}</span><i><b style="width:${Math.round(v * 100)}%"></b></i><em>${note}</em></div>`;
    const fav = settings.favBoat === type;
    $('m-boat-card').innerHTML =
      `<div class="quirk"><strong>★ ${q.name}</strong> ${q.text}</div>` +
      bar('Speed', st.speed, `${st.kn} kn`) + bar('Acceleration', st.accel, '') +
      bar('Handling', st.handling, '') + bar('Size', st.size, `${st.m < 10 ? st.m.toFixed(1) : Math.round(st.m)} m · ${st.massLabel}`) +
      `<button class="fav-btn${fav ? ' on' : ''}" id="m-fav">${fav ? `<kbd>R</kbd> Your saved boat` : `Save as my <kbd>R</kbd> boat`}</button>`;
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

  toast(msg, ms = 1800) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => t.classList.remove('show'), ms);
  }

  toggleHud() {
    this.hudHidden = !this.hudHidden;
    $('hud').classList.toggle('hidden', this.hudHidden);
    return this.hudHidden;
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

  /** the paint shop for this boat: swatches (locked ones need all the lions), flag, name */
  renderPaint(type, lionsDone) {
    const shop = $('paint-shop');
    const ok = paintable(type);
    shop.classList.toggle('off', !ok);
    $('paint-note').textContent = ok ? 'Colours are kept for each boat; the flag and the name go on all of them.' : 'This one can’t be repainted.';
    const p = paintFor(type);
    shop.querySelectorAll('.swatches').forEach((el) => {
      const part = el.dataset.part;
      el.innerHTML = PAINTS[part].map(([v, n, lock]) => {
        const locked = lock === 'lions' && !lionsDone;
        const on = (p[part] || '') === v;
        return `<button data-v="${v}" title="${n}${locked ? ' (find all twelve lions of St Mark)' : ''}" class="sw${on ? ' on' : ''}${v ? '' : ' orig'}"${locked || !ok ? ' disabled' : ''} style="${v ? `--c:${v}` : ''}"></button>`;
      }).join('');
    });
    $('paint-flag').querySelectorAll('button').forEach((b) => {
      const lock = FLAGS.find(([v]) => v === b.dataset.v)[2];
      b.disabled = lock === 'lions' && !lionsDone;
      b.title = b.disabled ? 'Find all twelve lions of St Mark' : '';
      b.classList.toggle('on', (settings.flag || '') === b.dataset.v);
    });
    $('paint-name').value = settings.boatName || '';
  }

  /** a trophy won: the medal and its name, for a few seconds */
  trophy(a) {
    const el = $('trophy-pop');
    el.innerHTML = `${medalSVG(a)}<div><small>Trophy won</small><b>${a.real || a.name}</b><span>${a.realText || a.text}</span></div>`;
    el.classList.remove('hidden');
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(this._trophyT);
    this._trophyT = setTimeout(() => el.classList.remove('show'), 5200);
  }

  /** the trophy cabinet: medals won and to win, and the lions */
  renderCabinet(list, lions) {
    const won = list.filter((a) => a.won).length;
    $('cab-sum').textContent = `${won} of ${list.length} medals`;
    $('cab-medals').innerHTML = list.map((a) => {
      const name = a.secret && !a.won ? a.name : a.real || a.name, text = a.secret && !a.won ? a.text : a.realText || a.text;
      return `<div class="medal-card${a.won ? ' won' : ''}">${medalSVG(a, a.won)}<b>${name}</b><span>${text}</span>${a.won ? `<em>${new Date(a.at).toLocaleDateString()}</em>` : ''}</div>`;
    }).join('');
    $('cab-lions').innerHTML = Array.from({ length: lions.total }, (_, i) => `<span class="lion${i < lions.count ? ' got' : ''}"><svg class="ic"><use href="#i-lion"/></svg></span>`).join('');
    $('cab-lion-hint').textContent = lions.count >= lions.total
      ? 'All twelve found in this Venice. Gold leaf and the golden lion flag are in the paint shop.'
      : `${lions.count} of ${lions.total} found in this Venice. Winged bronze lions on stone plinths, on the fondamenta within a kilometre or so of the start; they catch the light as you pass.` +
        (lions.hint ? ` The nearest one you haven’t found is about ${Math.round(lions.hint.d / 50) * 50} m to the ${lions.hint.dir}.` : '');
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
    if (text) el.innerHTML = text;
  }

  // ---- Radio Venezia: one line at the top left ----
  setRadio(text, urgent = false) {
    const el = $('radio');
    if (!text) { el.classList.remove('show'); return; }
    $('radio-t').textContent = text;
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
    $('dl-streak').textContent = d.streak ? `🔥 ${d.streak}-day streak${d.playedToday ? '' : ': play today to keep it'}` : 'Play today to start a streak';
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

  // ---- free-roam jobs ----
  jobShow() { $('job').classList.remove('hidden'); }
  jobHide() { $('job').classList.add('hidden'); }
  jobUpdate(j) {
    $('job-title').textContent = j.title;
    const t = $('job-time');
    t.style.display = j.time == null ? 'none' : ''; // untimed jobs (the cargo run)
    if (j.time != null) {
      t.textContent = fmtTime(Math.max(0, j.time));
      t.classList.toggle('low', !j.up && j.time < 10); // up: a stopwatch counting up
    }
    const b = Math.atan2(Math.sin(j.bearing), Math.cos(j.bearing));
    $('job-arrow').style.transform = `rotate(${(-b * 180) / Math.PI}deg)`;
    $('job-dist').textContent = `${Math.round(j.dist)} m`;
    $('job-sub').textContent = j.sub;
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
    $('res-medal').textContent = r.medal ? MEDAL_ICON[r.medal] : '🚤';
    $('res-title').textContent = r.medal ? `${r.name}: ${r.medal}` : `${r.name} complete`;
    $('res-time').textContent = r.gates !== undefined ? `${r.gates} gates` : fmtTime(r.time);
    $('res-detail').textContent = r.detail;
    $('res-best').textContent = r.record ? 'New personal best!' : r.gates !== undefined ? `Best: ${r.best} gates` : `Best: ${fmtTime(r.best)}`;
    $('res-targets').textContent = r.targets;
    $('res-ghost-row').style.display = r.type === 'timeattack' ? 'none' : '';
    $('trial-result').classList.remove('hidden');
  }
  hideResult() {
    this.resultOpen = false;
    if (!this.menuOpen) document.body.classList.remove('menu-open');
    $('trial-result').classList.add('hidden');
  }
}
