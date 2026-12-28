// Unified input: keyboard, gamepad, touch joystick (nipplejs) and pointer drag
// for camera orbit. Exposes analog throttle/steer plus discrete actions.
import nipplejs from 'nipplejs';
import { IS_TOUCH, settings, saveSettings } from '../core/settings.js';

// Every key can be rebound (Controls panel → click a key). Each action has its
// main key, which you can change, and for driving a fixed second one (the arrows).
// Held: the driving controls, read every frame. The rest fire once when pressed.
export const BINDINGS = [
  // [action, default key, fixed second key, label, group]
  ['throttleUp', 'KeyW', 'ArrowUp', 'Throttle ahead', 'drive'],
  ['throttleDown', 'KeyS', 'ArrowDown', 'Throttle astern', 'drive'],
  ['steerLeft', 'KeyA', 'ArrowLeft', 'Steer left', 'drive'],
  ['steerRight', 'KeyD', 'ArrowRight', 'Steer right', 'drive'],
  ['cut', 'Space', null, 'Cut the throttle', 'drive'],
  ['boost', 'ShiftLeft', 'ShiftRight', 'Boost', 'drive'],
  ['autopilot', 'KeyP', null, 'Autopilot', 'drive'],
  ['ability', 'KeyE', null, 'Your boat’s own move', 'drive'],
  ['searchlight', 'KeyQ', null, 'Searchlight', 'drive'],
  ['sonar', 'KeyG', null, 'Submarine: sonar ping', 'drive'],
  ['chat', 'Enter', null, 'Chat (in a shared world)', 'do'],
  ['signal', 'KeyU', null, 'Signal: a set phrase over your boat (in a shared world)', 'do'],
  ['cycleBoat', 'KeyV', null, 'Next boat (in a big ship: back to yours)', 'drive'],
  ['favBoat', 'KeyR', null, 'Your saved boat', 'drive'],
  ['barge', 'KeyB', null, 'Big-ship picker: barge, garbage barge, cruise ship, military submarine, aircraft carrier', 'drive'],
  ['fish', 'KeyJ', null, 'Fish: cast, strike, reel', 'do'],
  ['trial', 'KeyT', null, 'Speed trial / cancel a job', 'do'],
  ['photo', 'KeyI', null, 'Photo mode', 'do'],
  ['accept', 'KeyY', null, 'Take the job you’re offered', 'do'],
  ['decline', 'KeyX', null, 'Turn the offered job down', 'do'],
  ['camera', 'KeyC', null, 'Change camera', 'screen'],
  ['map', 'KeyM', null, 'Map', 'screen'],
  ['minimap', 'KeyN', null, 'Minimap on/off', 'screen'],
  ['hud', 'KeyH', null, 'Hide the HUD', 'screen'],
  ['mute', 'KeyK', null, 'Mute', 'screen'],
  ['fullscreen', 'KeyF', null, 'Fullscreen', 'screen'],
  ['menu', 'Escape', null, 'Menu', 'screen'],
  ['windLeft', 'BracketLeft', null, 'Sailboat: wind round left', 'sail'],
  ['windRight', 'BracketRight', null, 'Sailboat: wind round right', 'sail'],
  ['windSlower', 'Minus', null, 'Sailboat: less wind', 'sail'],
  ['windFaster', 'Equal', null, 'Sailboat: more wind', 'sail'],
  ['party', 'KeyL', null, null, 'hidden'], // the easter eggs (a card of the hidden boats): not listed
];
const HELD = new Set(['throttleUp', 'throttleDown', 'steerLeft', 'steerRight', 'cut', 'boost']);
// actions that fire once (for game.js to listen to)
export const KEYMAP_ACTIONS = BINDINGS.map((b) => b[0]).filter((a) => !HELD.has(a));
// kept for anything that wants the old code -> action table (defaults)
export const KEYMAP = Object.fromEntries(BINDINGS.filter((b) => !HELD.has(b[0])).map((b) => [b[1], b[0]]));

/** the key an action is on now (your rebinding, or the default) */
export function keyFor(action) {
  const b = BINDINGS.find((x) => x[0] === action);
  const mine = settings.keys || {};
  return action in mine ? mine[action] : b && b[1];
}

/** a key code as shown on a key cap */
export function keyName(code) {
  if (!code) return '';
  const named = { Space: 'Space', Escape: 'Esc', ShiftLeft: 'Shift', ShiftRight: 'R Shift', ControlLeft: 'Ctrl', ControlRight: 'R Ctrl', AltLeft: 'Alt', AltRight: 'R Alt',
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`', Tab: 'Tab', Enter: 'Enter', Backspace: '⌫' };
  if (named[code]) return named[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}

/** how far a wheel event scrolled. A trackpad's pinch comes as a wheel with ctrlKey set, in much smaller steps than a
 *  mouse wheel's notches (about 100 each), so it's scaled up to zoom as fast as the fingers move */
export const wheelStep = (e) => e.deltaY * (e.ctrlKey && Math.abs(e.deltaY) < 50 ? 8 : 1);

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
    this.side = 0; // the steering as it's pressed, with no easing in (the games at the attractions)
    this.taps = [0, 0]; // presses since they were last taken: [right less left, up less down]
    this._last = 0;

    this.rebind();
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.target instanceof HTMLInputElement) return;
      // the Controls panel is waiting for a key to bind
      if (this.capture && !e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        const fn = this.capture;
        this.capture = null;
        fn(e.code);
        return;
      }
      if (this._isShortcut(e)) { if (e.metaKey) this.keys.clear(); return; }
      this.keys.add(e.code);
      this.activity();
      const act = this.codeToAction.get(e.code);
      const tap = { steerRight: [0, 1], steerLeft: [0, -1], throttleUp: [1, 1], throttleDown: [1, -1] }[act];
      if (tap) { this.taps[tap[0]] += tap[1]; if (!tap[0]) this._last = tap[1]; }
      if (act && !HELD.has(act)) {
        e.preventDefault();
        this.emit(act);
      }
      if (act || e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    }, true);
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    // tab hidden: let go of everything (keys, the touch lever, the stick, boost)
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.releaseAll(); });

    // pointer drag to orbit the camera
    let drag = null;
    Object.defineProperty(this, 'dragging', { get: () => !!drag });
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' && e.target.closest && e.target.closest('#touch-joystick')) return; // (the stick's side)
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
      zone, mode: 'dynamic', color: 'rgba(255,245,230,0.85)', size: 118, restOpacity: 0.6, threshold: 0.05, fadeTime: 120,
    });
    mgr.on('move', (evt, maybe) => {
      const d = (evt && evt.data) || maybe;
      if (!d || !d.vector) return;
      this.touch.x = Math.max(-1, Math.min(1, d.vector.x));
      this.touch.y = Math.max(-1, Math.min(1, d.vector.y));
      this.touch.active = true;
      this.activity();
    });
    mgr.on('start', () => { zone.classList.add('active', 'used'); });
    mgr.on('end', () => {
      this.touch.x = 0; this.touch.y = 0; this.touch.active = false;
      zone.classList.remove('active');
    });
  }

  /** The browser's own shortcut (Cmd+R on a Mac, Ctrl+R on Windows), not a key for the boat. On a Mac a letter let go
   *  while Cmd is down is never reported, so whatever was held is let go too, or the throttle would stick on. Ctrl
   *  counts only while no control has been moved onto it. */
  _isShortcut(e) {
    return e.metaKey || (e.ctrlKey && !this.codeToAction.has('ControlLeft') && !this.codeToAction.has('ControlRight'));
  }

  /** let go of every control: nothing held, the lever back to stop */
  releaseAll() {
    this.keys.clear();
    this.throttle = 0;
    this.steer = 0;
    this.lever = 0;
    this.boost = false;
    this.touchBoost = false;
    this.touch.active = false;
    this.pad.throttle = 0;
    this.pad.steer = 0;
    this.pad.active = false;
    this._drawLever?.();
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
      if (!h) return; // (not shown yet: drawn when it is)
      const f = this.lever >= 0 ? N + this.lever * (1 - N) : N + this.lever * N * 2;
      knob.style.top = `${(1 - f) * (h - kh)}px`;
      knob.textContent = Math.abs(this.lever) < 0.04 ? 'N' : this.lever > 0 ? `${Math.round(this.lever * 100)}` : 'R';
      notch.style.top = `${(1 - N) * (h - kh) + kh / 2}px`;
    };
    this._drawLever = draw;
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
    if (window.ResizeObserver) new ResizeObserver(draw).observe(el); // (shown, resized, turned sideways)
    window.addEventListener('resize', draw);
  }

  /** the presses since last time, each counted however short: [right less left, up less down] */
  takeTaps() {
    const t = this.taps;
    this.taps = [0, 0];
    return t;
  }

  /** put the lever back to neutral (teleports, boat swaps) */
  resetLever() {
    this.lever = 0;
    if (this._drawLever) this._drawLever();
  }

  /** rebuild the key tables from the defaults and your rebindings ('' = left unbound) */
  rebind() {
    this.codeToAction = new Map();
    this.actionCodes = {};
    const mine = settings.keys || {};
    const taken = new Set(Object.values(mine).filter(Boolean));
    for (const [act, def, second] of BINDINGS) {
      const main = act in mine ? mine[act] : taken.has(def) ? null : def;
      const codes = [main, second && !taken.has(second) ? second : null].filter(Boolean);
      this.actionCodes[act] = codes;
      for (const c of codes) this.codeToAction.set(c, act);
    }
  }

  /** put action on key code (null: back to its default). Whatever had that key loses it. */
  bind(action, code) {
    const mine = { ...(settings.keys || {}) };
    if (code == null) delete mine[action];
    else {
      for (const [a, def] of BINDINGS) {
        if (a === action) continue;
        const cur = a in mine ? mine[a] : def;
        if (cur === code) mine[a] = '';
      }
      mine[action] = code;
    }
    settings.keys = mine;
    saveSettings();
    this.rebind();
  }

  resetBindings() {
    settings.keys = {};
    saveSettings();
    this.rebind();
  }

  /** is a held control down? */
  held(action) {
    const cs = this.actionCodes[action];
    for (const c of cs) if (this.keys.has(c)) return true;
    return false;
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
    press(1, 'ability'); // B
    press(3, 'camera'); // Y
    press(2, 'autopilot'); // X
    press(4, 'searchlight'); // LB
    press(5, 'fish'); // RB
    press(9, 'menu'); // Start
    press(8, 'map'); // Back/Select
    press(10, 'hud'); // left stick click
    press(11, 'photo'); // right stick click
    press(12, 'trial'); // d-pad up
    press(13, 'minimap'); // d-pad down
    press(14, 'cycleBoat'); // d-pad left
    press(15, 'favBoat'); // d-pad right
    this.gp = gp;
    if (this.pad.active || rx || ry) this.activity();
  }

  /**
   * shake the controller: strong (low motor) and weak (high motor) 0..1, for ms.
   * Settings → Controller rumble turns it off.
   */
  rumble(strong, weak, ms = 120) {
    if (settings.rumble === false) return;
    const a = this.gp && this.gp.vibrationActuator;
    if (!a || !a.playEffect) return;
    const now = performance.now();
    // a stronger shake can cut in; a weaker one waits for the last to finish
    if (now < (this._rumbleUntil || 0) && strong + weak <= (this._rumbleK || 0)) return;
    this._rumbleUntil = now + ms;
    this._rumbleK = strong + weak;
    a.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) }).catch(() => {});
  }

  update(dt) {
    this._pollGamepad();
    const kUp = this.held('throttleUp');
    const kDown = this.held('throttleDown');
    const kLeft = this.held('steerLeft');
    const kRight = this.held('steerRight');
    const kCut = this.held('cut');
    const kThrottle = (kUp ? 1 : 0) - (kDown ? 1 : 0);
    const kSteer = (kRight ? 1 : 0) - (kLeft ? 1 : 0);
    const keyActive = kUp || kDown || kLeft || kRight || kCut;

    // throttle only while held: W forward, S reverse, release = idle
    let throttle = kCut ? 0 : kThrottle, steer = 0;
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
    const was = this._stick || [0, 0], stick = this.pad.active || this.touch.active;
    this.side = stick ? steer : kLeft && kRight ? this._last : kSteer; // (both down, as in going quickly from one to the other: the last pressed)
    this._stick = [0, 0].map((_, i) => { const v = stick ? (i ? throttle : steer) : 0; return Math.abs(v) > 0.4 ? Math.sign(v) : 0; });
    this._stick.forEach((s, i) => { if (s && s !== was[i]) this.taps[i] += s; }); // (a stick pushed over is a press too)
    this.boost = this.held('boost') || !!this.pad.boost || this.touchBoost;
    this.manual = keyActive || this.pad.active || this.touch.active || (this.leverUsed && Math.abs(this.lever) > 0.05);
  }
}
