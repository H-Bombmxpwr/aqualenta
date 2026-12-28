// Photo mode: the world holds still while you fly a free camera round it,
// then dress the shot: focus and blur (depth of field), exposure, a vignette,
// a film look, and the time of day. Capture saves a full-size JPEG to your
// downloads and a smaller copy in the postcard album.
//
// Mouse: drag to look, click to focus on what's under the pointer, wheel to
// zoom. Keys: WASD to move, Q/E down/up, Shift faster, O or Esc to leave.
// Touch: drag to look, the sliders for the rest.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { wheelStep } from '../input/input.js';

const FILTERS = ['none', 'warm', 'cool', 'vivid', 'mono', 'sepia', 'noir'];

// exposure, film look and vignette, in linear light before the output pass tone-maps it
const LookShader = {
  uniforms: { tDiffuse: { value: null }, uMode: { value: 0 }, uExposure: { value: 1 }, uVignette: { value: 0.3 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform int uMode; uniform float uExposure, uVignette; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb * uExposure;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      if (uMode == 1) c *= vec3(1.08, 1.0, 0.86);
      else if (uMode == 2) c *= vec3(0.9, 0.98, 1.1);
      else if (uMode == 3) c = max(vec3(0.0), mix(vec3(l), c, 1.45));
      else if (uMode == 4) c = vec3(l);
      else if (uMode == 5) c = l * vec3(1.12, 0.96, 0.74);
      else if (uMode == 6) { float k = smoothstep(0.02, 0.6, l); c = vec3(k * k * 1.3); }
      vec2 d = vUv - 0.5;
      c *= 1.0 - uVignette * smoothstep(0.25, 0.75, length(d * vec2(1.25, 1.0)));
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export class PhotoMode {
  /** hooks: { onEnter(), onExit(), setHour(h), getHour(), onCapture(dataUrlSmall), toast(msg) } */
  constructor(renderer, scene, camera, hooks) {
    this.r = renderer;
    this.scene = scene;
    this.camera = camera;
    this.h = hooks;
    this.active = false;
    this.keys = new Set();
    this.yaw = 0;
    this.pitch = 0;
    this.el = document.getElementById('photo-mode');
    this._bindUi();
  }

  _build() {
    const size = this.r.getSize(new THREE.Vector2());
    this.composer = new EffectComposer(this.r);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bokeh = new BokehPass(this.scene, this.camera, { focus: 20, aperture: 0, maxblur: 0.012 });
    this.composer.addPass(this.bokeh);
    this.look = new ShaderPass(LookShader);
    this.composer.addPass(this.look);
    this.composer.addPass(new OutputPass());
    this.composer.setSize(size.x, size.y);
  }

  _bindUi() {
    const $ = (id) => document.getElementById(id);
    if (!this.el) return;
    this.ui = {
      hour: $('ph-hour'), focus: $('ph-focus'), blur: $('ph-blur'), exp: $('ph-exp'), vig: $('ph-vig'), fov: $('ph-fov'),
      focusL: $('ph-focus-l'),
    };
    this.ui.hour.addEventListener('input', () => this.h.setHour(Number(this.ui.hour.value)));
    this.ui.focus.addEventListener('input', () => this._setFocus(Math.pow(10, Number(this.ui.focus.value))));
    this.ui.fov.addEventListener('input', () => { this.camera.fov = Number(this.ui.fov.value); this.camera.updateProjectionMatrix(); });
    document.querySelectorAll('#ph-filter button').forEach((b) => b.addEventListener('click', () => {
      document.querySelectorAll('#ph-filter button').forEach((o) => o.classList.toggle('on', o === b));
      this.filter = FILTERS.indexOf(b.dataset.v);
    }));
    $('ph-capture').addEventListener('click', () => this.capture());
    $('ph-exit').addEventListener('click', () => this.exit());
    $('ph-hide').addEventListener('click', () => this.el.classList.toggle('min'));

    // looking about: drag (mouse or finger) on the picture; a click without a drag focuses
    const cv = this.r.domElement;
    let drag = null;
    cv.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      drag = { x: e.clientX, y: e.clientY, moved: 0 };
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', (e) => {
      if (!this.active || !drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      drag.x = e.clientX; drag.y = e.clientY;
      const k = 0.0035 * (this.camera.fov / 60);
      this.yaw -= dx * k;
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - dy * k));
    });
    cv.addEventListener('pointerup', (e) => {
      if (!this.active || !drag) return;
      if (drag.moved < 5) this._focusAt(e.clientX, e.clientY);
      drag = null;
    });
    cv.addEventListener('wheel', (e) => {
      if (!this.active) return;
      e.preventDefault();
      this.camera.fov = Math.max(12, Math.min(100, this.camera.fov * Math.exp(wheelStep(e) * 0.001)));
      this.camera.updateProjectionMatrix();
      this.ui.fov.value = this.camera.fov;
    }, { passive: false });
    window.addEventListener('keydown', (e) => { if (e.metaKey) this.keys.clear(); else if (this.active && !e.ctrlKey) this.keys.add(e.code); });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  _setFocus(d) {
    this.focus = Math.max(0.5, Math.min(1000, d));
    if (this.bokeh) this.bokeh.uniforms.focus.value = this.focus;
    this.ui.focus.value = Math.log10(this.focus);
    this.ui.focusL.textContent = this.focus < 10 ? `${this.focus.toFixed(1)} m` : `${Math.round(this.focus)} m`;
  }

  // focus on whatever is under the pointer
  _focusAt(cx, cy) {
    const rect = this.r.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    ray.far = 1200;
    const hits = ray.intersectObjects(this.scene.children, true).filter((h) => h.object.visible && !h.object.isSprite && !h.object.isPoints && !h.object.isLine && h.object.material && !h.object.material.transparent);
    if (hits.length) {
      // distance along the view axis (what the bokeh shader measures)
      const fwd = new THREE.Vector3();
      this.camera.getWorldDirection(fwd);
      this._setFocus(hits[0].point.clone().sub(this.camera.position).dot(fwd));
      this.h.toast(`Focus ${this.ui.focusL.textContent}`);
    }
  }

  enter(subject) {
    if (this.active) return;
    if (!this.composer) this._build();
    this.active = true;
    this.savedFov = this.camera.fov;
    this.savedHour = this.h.getHour();
    const e = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.yaw = e.y; this.pitch = e.x;
    this.ui.hour.value = this.savedHour;
    this.ui.fov.value = this.camera.fov;
    this.ui.blur.value = 0;
    this.ui.exp.value = 0;
    this.ui.vig.value = 0.3;
    this.filter = 0;
    document.querySelectorAll('#ph-filter button').forEach((o) => o.classList.toggle('on', o.dataset.v === 'none'));
    this._setFocus(subject ? Math.max(2, subject.distanceTo(this.camera.position)) : 20);
    this.el.classList.remove('hidden', 'min');
    document.body.classList.add('photo-mode');
    this.h.onEnter();
  }

  exit() {
    if (!this.active) return;
    this.active = false;
    this.keys.clear();
    this.camera.fov = this.savedFov;
    this.camera.updateProjectionMatrix();
    this.el.classList.add('hidden');
    document.body.classList.remove('photo-mode');
    this.h.onExit(this.savedHour);
  }

  /** fly the camera (the game is paused; dt is real time) */
  update(dt) {
    const k = this.keys;
    const sp = (k.has('ShiftLeft') || k.has('ShiftRight') ? 40 : 9) * dt;
    const fx = -Math.sin(this.yaw) * Math.cos(this.pitch), fy = Math.sin(this.pitch), fz = -Math.cos(this.yaw) * Math.cos(this.pitch);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    const c = this.camera.position;
    const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const s = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const u = (k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0);
    c.x += (fx * f + rx * s) * sp;
    c.y = Math.max(0.3, c.y + (fy * f + u) * sp);
    c.z += (fz * f + rz * s) * sp;
    this.camera.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    this.camera.updateMatrixWorld();
  }

  _apply() {
    const blur = Number(this.ui.blur.value);
    this.bokeh.uniforms.aperture.value = blur * blur * 0.0004;
    this.bokeh.uniforms.maxblur.value = 0.004 + blur * 0.014;
    this.bokeh.enabled = blur > 0.01;
    this.look.uniforms.uMode.value = Math.max(0, this.filter);
    this.look.uniforms.uExposure.value = Math.pow(2, Number(this.ui.exp.value));
    this.look.uniforms.uVignette.value = Number(this.ui.vig.value);
  }

  render() {
    this._apply();
    this.composer.render();
  }

  /** a shot at twice the screen's resolution (up to 4096 wide) */
  /** hooks.clean(): hide the game's markers while capturing; returns a restore function */
  capture() {
    const restore = this.h.clean ? this.h.clean() : null;
    const r = this.r, pr = r.getPixelRatio();
    const size = r.getSize(new THREE.Vector2());
    const scale = Math.min(2 * pr, 4096 / size.x);
    r.setPixelRatio(scale);
    this.composer.setPixelRatio(scale);
    this.composer.setSize(size.x, size.y);
    this.render();
    const src = r.domElement;
    const full = src.toDataURL('image/jpeg', 0.92);
    const w = 960, h = Math.round((w * src.height) / src.width);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(src, 0, 0, w, h);
    const small = c.toDataURL('image/jpeg', 0.85);
    r.setPixelRatio(pr);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(size.x, size.y);
    // the full-size file to your downloads, a copy in the album
    const a = document.createElement('a');
    a.href = full;
    a.download = `acqua-lenta-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.jpg`;
    a.click();
    if (restore) restore();
    this.h.onCapture(small);
    const fl = document.getElementById('flash');
    if (fl) { fl.classList.remove('on'); void fl.offsetWidth; fl.classList.add('on'); }
  }

  resize(w, h) {
    if (this.composer) this.composer.setSize(w, h);
  }
}
