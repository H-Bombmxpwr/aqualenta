// DOM overlay: title screen, fading HUD, toasts, settings menu, touch buttons.
import { settings, saveSettings, IS_TOUCH, CAMERA_NAMES } from '../core/settings.js';

const $ = (id) => document.getElementById(id);
const UNIT = { kn: ['kn', 1.94384], kmh: ['km/h', 3.6], mph: ['mph', 2.23694] };

export class UI {
  constructor(handlers) {
    this.h = handlers;
    this.hudHidden = false;
    this.menuOpen = false;
    if (IS_TOUCH) document.body.classList.add('touch');

    $('start-btn').addEventListener('click', () => this.h.onStart());
    $('m-resume').addEventListener('click', () => this.closeMenu());
    $('m-auto').addEventListener('click', () => this.h.onAction('autopilot'));
    $('m-copy').addEventListener('click', () => this.h.onCopyLink());
    $('m-new').addEventListener('click', () => this.h.onNewSeed());

    this._seg('m-camera', settings.camera, (v) => this.h.onCamera(v));
    this._seg('m-quality', String(settings.quality), (v) => this.h.onQuality(Number(v)));
    this._seg('m-units', settings.units, (v) => { settings.units = v; saveSettings(); });

    for (const k of ['master', 'engine', 'ambience']) {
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
    $('menu').addEventListener('click', (e) => {
      if (e.target.id === 'menu') this.closeMenu();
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

  toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => t.classList.remove('show'), 1800);
  }

  toggleHud() {
    this.hudHidden = !this.hudHidden;
    $('hud').classList.toggle('hidden', this.hudHidden);
  }

  openMenu() {
    this.menuOpen = true;
    $('menu').classList.remove('hidden');
  }
  closeMenu() {
    this.menuOpen = false;
    $('menu').classList.add('hidden');
    this.h.onMenuClosed && this.h.onMenuClosed();
  }
  toggleMenu() {
    if (this.menuOpen) this.closeMenu();
    else this.openMenu();
  }

  setSeed(hex) {
    $('m-seed').textContent = hex;
  }

  setAutopilot(on) {
    $('hud-auto').classList.toggle('hidden', !on);
    const b = $('m-auto');
    b.textContent = on ? 'On' : 'Off';
    b.classList.toggle('on', on);
  }

  cameraToast(mode) {
    this.toast(`${CAMERA_NAMES[mode]} camera`);
  }

  updateHud(speed, distance, throttle, idle) {
    const [label, k] = UNIT[settings.units] || UNIT.kn;
    $('hud-speed').textContent = Math.round(speed * k);
    $('hud-unit').textContent = label;
    $('hud-dist').textContent = `${(distance / 1000).toFixed(2)} km`;
    // throttle bar: reverse to the left of neutral (33%), forward to the right
    const bar = $('hud-throttle');
    const n = 33.3;
    if (throttle >= 0) { bar.style.left = `${n}%`; bar.style.width = `${throttle * (100 - n)}%`; }
    else { bar.style.width = `${-throttle * n * 2}%`; bar.style.left = `${n + throttle * n * 2}%`; }
    $('hud').classList.toggle('idle', idle && !this.menuOpen);
  }
}
