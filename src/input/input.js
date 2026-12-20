// Unified input: keyboard, gamepad, touch joystick (nipplejs) and pointer drag
// for camera orbit. Exposes analog throttle/steer plus discrete actions.
import nipplejs from 'nipplejs';
import { IS_TOUCH } from '../core/settings.js';

export const KEYMAP = {
  KeyC: 'camera', KeyP: 'autopilot', KeyH: 'hud', KeyM: 'map', KeyK: 'mute', Escape: 'menu', KeyF: 'fullscreen',
  KeyT: 'trial', KeyN: 'minimap', KeyB: 'barge', KeyV: 'cycleBoat', KeyL: 'party', KeyE: 'ability', KeyR: 'favBoat', KeyO: 'photo', KeyJ: 'fish',
  BracketLeft: 'windLeft', BracketRight: 'windRight', Minus: 'windSlower', Equal: 'windFaster',
};

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.throttle = 0;
    this.steer = 0;
    this.manual = false; // true when the player is actively driving
    this.lastActivity = performance.now();
    this.listeners = {};
    this.touch = { x: 0, y: 0, active: false };
    this.pad = { throttle: 0, steer: 0, active: false, prev: {} };
    this.orbitDelta = [0, 0];
    this.enabled = true;
    this.lever = 0;
    this.boost = false;
    this.touchBoost = false;

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.target instanceof HTMLInputElement) return;
      this.keys.add(e.code);
      this.activity();
      const act = KEYMAP[e.code];
      if (act) {
        e.preventDefault();
        this.emit(act);
      }
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    // pointer drag to orbit the camera
    let drag = null;
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' && e.clientX < window.innerWidth * 0.45) return; // joystick side
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      this.activity();
    });
    window.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      this.orbitDelta[0] += (e.clientX - drag.x) * 0.006;
      this.orbitDelta[1] += (e.clientY - drag.y) * 0.004;
      drag.x = e.clientX; drag.y = e.clientY;
      this.activity();
    });
    const end = (e) => { if (drag && e.pointerId === drag.id) drag = null; };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);

    if (IS_TOUCH) { this._initTouch(); this._initLever(); }
    const tb = document.getElementById('touch-boost');
    if (tb) {
      tb.addEventListener('pointerdown', (e) => { e.preventDefault(); this.touchBoost = true; this.activity(); });
      for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) tb.addEventListener(ev, () => { this.touchBoost = false; });
    }
  }

  _initTouch() {
    const zone = document.getElementById('touch-joystick');
    if (!zone) return;
    zone.style.display = 'block';
    const mgr = nipplejs.create({
      zone, mode: 'dynamic', color: 'rgba(255,245,230,0.85)', size: 130, restOpacity: 0.6,
    });
    mgr.on('move', (evt, maybe) => {
      const d = (evt && evt.data) || maybe;
      if (!d || !d.vector) return;
      this.touch.x = Math.max(-1, Math.min(1, d.vector.x));
      this.touch.y = Math.max(-1, Math.min(1, d.vector.y));
      this.touch.active = true;
      this.activity();
    });
    mgr.on('end', () => {
      this.touch.x = 0; this.touch.y = 0; this.touch.active = false;
    });
  }

  // The throttle lever: drag up for ahead, down for astern; it stays where you
  // leave it, with a soft detent at neutral. While it's in use the joystick only steers.
  _initLever() {
    const el = document.getElementById('touch-lever');
    if (!el) return;
    const knob = el.querySelector('.knob'), notch = el.querySelector('.notch');
    const N = 1 / 3; // neutral sits a third of the way up (more travel ahead than astern)
    const draw = () => {
      const h = el.clientHeight, kh = 34;
      const f = this.lever >= 0 ? N + this.lever * (1 - N) : N + this.lever * N * 2;
      knob.style.top = `${(1 - f) * (h - kh)}px`;
      knob.textContent = Math.abs(this.lever) < 0.04 ? 'N' : this.lever > 0 ? `${Math.round(this.lever * 100)}` : 'R';
      notch.style.top = `${(1 - N) * (h - kh) + kh / 2}px`;
    };
    const set = (e) => {
      const r = el.getBoundingClientRect();
      const f = Math.max(0, Math.min(1, 1 - (e.clientY - r.top - 17) / (r.height - 34)));
      let v = f >= N ? (f - N) / (1 - N) : -(N - f) / N * 0.5;
      if (Math.abs(v) < 0.06) v = 0; // detent
      this.lever = v;
      this.leverUsed = true;
      this.activity();
      draw();
    };
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); this._leverDrag = true; set(e); });
    el.addEventListener('pointermove', (e) => { if (this._leverDrag) set(e); });
    for (const ev of ['pointerup', 'pointercancel']) el.addEventListener(ev, () => { this._leverDrag = false; });
    // double-tap: back to neutral
    el.addEventListener('dblclick', () => { this.lever = 0; draw(); });
    this._drawLever = draw;
    requestAnimationFrame(draw);
    window.addEventListener('resize', draw);
  }

  /** put the lever back to neutral (teleports, boat swaps) */
  resetLever() {
    this.lever = 0;
    if (this._drawLever) this._drawLever();
  }

  on(name, fn) {
    (this.listeners[name] ||= []).push(fn);
  }
  emit(name) {
    for (const fn of this.listeners[name] || []) fn();
  }
  activity() {
    this.lastActivity = performance.now();
  }
  get idleSeconds() {
    return (performance.now() - this.lastActivity) / 1000;
  }

  takeOrbit() {
    const d = this.orbitDelta;
    this.orbitDelta = [0, 0];
    return d;
  }

  _pollGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = [...pads].find((p) => p && p.connected);
    this.pad.active = false;
    if (!gp) return;
    const dz = (v) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);
    const rt = gp.buttons[7] ? gp.buttons[7].value : 0;
    const lt = gp.buttons[6] ? gp.buttons[6].value : 0;
    const ly = dz(gp.axes[1] || 0);
    this.pad.steer = dz(gp.axes[0] || 0);
    this.pad.throttle = rt - lt || -ly;
    const rx = dz(gp.axes[2] || 0), ry = dz(gp.axes[3] || 0);
    if (rx || ry) this.orbitDelta[0] += rx * 0.05, this.orbitDelta[1] += ry * 0.03;
    this.pad.active = Math.abs(this.pad.steer) > 0 || Math.abs(this.pad.throttle) > 0.05;
    const press = (i, act) => {
      const p = gp.buttons[i] && gp.buttons[i].pressed;
      if (p && !this.pad.prev[i]) this.emit(act);
      this.pad.prev[i] = p;
    };
    this.pad.boost = !!(gp.buttons[0] && gp.buttons[0].pressed); // A
    press(3, 'camera'); // Y
    press(2, 'autopilot'); // X
    press(9, 'menu'); // Start
    press(8, 'hud'); // Back/Select
    if (this.pad.active || rx || ry) this.activity();
  }

  update(dt) {
    this._pollGamepad();
    const k = this.keys;
    const kUp = k.has('KeyW') || k.has('ArrowUp');
    const kDown = k.has('KeyS') || k.has('ArrowDown');
    const kLeft = k.has('KeyA') || k.has('ArrowLeft');
    const kRight = k.has('KeyD') || k.has('ArrowRight');
    const kThrottle = (kUp ? 1 : 0) - (kDown ? 1 : 0);
    const kSteer = (kRight ? 1 : 0) - (kLeft ? 1 : 0);
    const keyActive = kUp || kDown || kLeft || kRight || k.has('Space');

    // throttle only while held: W forward, S reverse, release = idle
    let throttle = k.has('Space') ? 0 : kThrottle, steer = 0;
    if (keyActive) {
      // keyboard steering ramps in for finer control
      const target = kSteer;
      this._kSteer = (this._kSteer || 0) + (target - (this._kSteer || 0)) * Math.min(1, dt * 4);
      steer = this._kSteer;
    } else {
      this._kSteer = 0;
    }
    if (this.pad.active) { throttle = this.pad.throttle; steer = this.pad.steer; }
    if (this.leverUsed && !keyActive && !this.pad.active) throttle = this.lever; // the lever owns the throttle once you've touched it
    if (this.touch.active) { if (!this.leverUsed) throttle = this.touch.y; steer = this.touch.x; }
    this.throttle = throttle;
    this.steer = steer;
    this.boost = k.has('ShiftLeft') || k.has('ShiftRight') || !!this.pad.boost || this.touchBoost;
    this.manual = keyActive || this.pad.active || this.touch.active || (this.leverUsed && Math.abs(this.lever) > 0.05);
  }
}
