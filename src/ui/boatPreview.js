// The Boats menu's model: your boat (or flier) on a turntable to the right of the panel, in its current paint, flag,
// name, skipper and figurehead, rebuilt the moment any of them changes. Drag it (or swipe it) to turn it round; on a
// phone or a narrow window there's a slider under it too.
// Its own small renderer and scene on a canvas over the menu: the game's canvas sits under the menu's blur.
import * as THREE from 'three';
import { settings } from '../core/settings.js';
import { PlayerBoat } from '../boats/player.js';
import { tryingOn, price } from '../boats/cosmetics.js';
import { modelStandingDriver } from '../boats/models.js';
import { PLAYER_BOATS } from '../boats/playerBoats.js';
import { MeshBuilder } from '../world/meshbuilder.js';

// three-quarter on: the bow toward you and to the left (the slider's starting place, in degrees)
const START = 315;

export class BoatPreview {
  /** el: #boat-preview (its view, and the slider under it that turns the boat), in the menu's overlay; material:
   *  the boats' material */
  constructor(el, material) {
    this.el = el;
    this.overlay = el.parentElement;
    this.panel = this.overlay.querySelector('.panel');
    this.wrap = el.querySelector('.bp-view');
    this.slider = el.querySelector('input');
    this.material = material;
    this.renderer = null; // (made the first time the menu opens: no second WebGL context for anyone who never looks)
    this.boat = null;
    this.key = '';
    this.open = false;
    this.slider.value = START;
    this.slider.addEventListener('input', () => this._draw());
    // drag across it to turn it: half a degree a pixel, the way the drag goes (the slider follows, wrapping round)
    let from = null;
    this.wrap.addEventListener('pointerdown', (e) => { from = e.clientX; this.wrap.setPointerCapture(e.pointerId); this.wrap.classList.add('turning'); });
    this.wrap.addEventListener('pointermove', (e) => {
      if (from == null) return;
      this.slider.value = (((Number(this.slider.value) + (e.clientX - from) * 0.5) % 360) + 360) % 360;
      from = e.clientX;
      this._draw();
    });
    const end = () => { from = null; this.wrap.classList.remove('turning'); };
    this.wrap.addEventListener('pointerup', end);
    this.wrap.addEventListener('pointercancel', end);
  }

  _init() {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }));
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.toneMapping = THREE.ACESFilmicToneMapping; // (as the game's, so the paint reads the same)
    r.toneMappingExposure = 0.95;
    r.outputColorSpace = THREE.SRGBColorSpace;
    this.wrap.appendChild(r.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#dce8e4');
    this.stage = new THREE.Group();
    this.scene.add(this.stage);
    this.stageMaterials = Object.fromEntries(Object.entries({ water: '#568e91', stone: '#d2c3a6', edge: '#e8ddc5', iron: '#414b48', ripple: '#83b1ad' }).map(([k, color]) => [k, new THREE.MeshLambertMaterial({ color })]));
    this.scene.add(new THREE.HemisphereLight(0xfff4e0, 0x6b5a48, 1.6));
    const sun = new THREE.DirectionalLight(0xfff0dc, 1.9);
    sun.position.set(-4, 7, 6);
    this.scene.add(sun);
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 2000);
  }

  /** what the model depends on: when this changes, it's built again */
  _look(type) {
    return JSON.stringify([type, this.skipper, settings.paint && settings.paint[type], settings.skipper, settings.figurehead, settings.lionLantern]);
  }

  show(type) {
    if (!this.renderer) this._init();
    this.open = true;
    this._place();
    this.el.classList.remove('hidden');
    this.update(type);
  }

  hide() {
    this.open = false;
    this.el.classList.add('hidden');
  }

  /** beside the panel when there's room for both; on a touch screen or a narrow window, at the top of the panel
   *  (under its title), where it stays in view as you scroll the paint options */
  _place() {
    const inline = this._inline();
    this.el.classList.toggle('inline', inline);
    if (inline && this.el.parentElement !== this.panel) this.panel.insertBefore(this.el, this.panel.querySelector('h2').nextSibling);
    else if (!inline && this.el.parentElement !== this.overlay) this.overlay.appendChild(this.el);
  }

  _inline() {
    return (document.body.classList.contains('touch') || window.innerWidth < 900) && !(window.innerWidth >= 700 && window.innerHeight < 550);
  }

  /** each frame while the menu is open: rebuild if the boat or its look changed, and keep the size right */
  update(type, trying = null, skipper = false) {
    if (!this.open) return;
    this.skipper = skipper;
    const cost = (trying || []).reduce((n, it) => n + price(it.part, it.v), 0);
    this.el.querySelector('#bp-name').textContent = skipper ? 'Your skipper' : settings.paint?.[type]?.name || PLAYER_BOATS[type].name;
    this.el.querySelector('#bp-price').textContent = cost ? `Trying on · €${cost.toLocaleString()}` : skipper ? 'Your outfit' : 'Boat · Free';
    if (trying?.length) return tryingOn(trying, () => this._update(type));
    this._update(type);
  }

  _update(type) {
    if (this._inline() !== this.el.classList.contains('inline')) this._place();
    const key = this._look(type);
    if (key !== this.key) { this.key = key; this._build(type); }
    const w = this.wrap.clientWidth, h = this.wrap.clientHeight;
    if (w && h && (w !== this._w || h !== this._h)) { this._w = w; this._h = h; this.renderer.setSize(w, h, false); this._frame(); }
  }

  _build(type) {
    if (this.boat) this._drop();
    let b;
    if (this.skipper) {
      const builder = new MeshBuilder(false);
      modelStandingDriver(builder, settings.skipper);
      const root = new THREE.Mesh(builder.build(), this.material);
      this.scene.add(root);
      b = this.boat = { root, type: 'skipper' };
    } else {
      b = this.boat = new PlayerBoat(this.scene, this.material, type);
      b.isPlayer = false;
      b.updateVisual(0);
    }
    b.root.position.set(0, 0, 0);
    this._scenery();
    this._frame();
  }

  _scenery() {
    for (const o of [...this.stage.children]) { o.geometry.dispose(); this.stage.remove(o); }
    const box = new THREE.Box3().setFromObject(this.boat.root), size = box.getSize(new THREE.Vector3());
    const r = this.skipper ? 1.2 : Math.max(size.x, size.z) * 0.6;
    const slab = (mat, x, y, z, w, h, d) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.stageMaterials[mat]);
      // Hull masks write depth before the water, as in the main scene, so it cannot fill open boats.
      if (mat === 'water' || mat === 'ripple') m.renderOrder = 2;
      m.position.set(x, y, z); this.stage.add(m);
    };
    slab('water', 0, -0.04 - r * 0.025, 0, r * 30, r * 0.05, r * 30);
    const quay = this.skipper ? -r * 0.9 : r * 2.7;
    slab('stone', quay, -r * 0.15, -r, r * 3, r * 0.3, r * 7);
    for (let i = -7; i <= 7; i++) slab('edge', quay - r * 1.45, r * 0.015, i * r * 0.5, r * 0.15, r * 0.03, r * 0.47);
    for (const z of [-r * 2, r * 1.6]) {
      slab('iron', quay - r * 1.2, r * 0.12, z, r * 0.09, r * 0.24, r * 0.09);
      slab('iron', quay - r * 1.2, r * 0.24, z, r * 0.18, r * 0.045, r * 0.08);
    }
    for (let i = 0; i < 18; i++) slab('ripple', -r * (0.7 + (i % 4) * 0.6), -0.035, (i - 9) * r * 0.5, r * (0.2 + (i % 3) * 0.12), 0.001, r * 0.016);
  }

  _drop() {
    const B = this.boat;
    this.scene.remove(B.root);
    B.root.traverse((o) => o.geometry && !o.userData.shared && o.geometry.dispose());
    this.boat = null;
  }

  /** fit the camera round the model, from a little above */
  _frame() {
    if (!this.boat || !this._w) return;
    this.boat.root.rotation.y = 0;
    this.boat.root.position.set(0, 0, 0);
    const box = new THREE.Box3().setFromObject(this.boat.root), sph = box.getBoundingSphere(new THREE.Sphere());
    this.centre = sph.center;
    const cam = this.camera;
    cam.aspect = this._w / this._h;
    const fit = Math.max(sph.radius / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2)), sph.radius / Math.sin(Math.atan(Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect)));
    const d = fit * 1.02;
    cam.position.set(0, sph.center.y + d * 0.34, d * 0.94);
    cam.near = d / 50; cam.far = d * 4;
    cam.updateProjectionMatrix();
    cam.lookAt(0, sph.center.y, 0);
    this._draw();
  }

  _draw() {
    if (!this.boat || !this.renderer) return;
    const c = this.centre || new THREE.Vector3();
    // turned about its own middle, so a long hull stays in the picture
    const a = THREE.MathUtils.degToRad(Number(this.slider.value));
    this.boat.root.rotation.y = a;
    this.boat.root.position.set(-(c.x * Math.cos(a) + c.z * Math.sin(a)), 0, -(-c.x * Math.sin(a) + c.z * Math.cos(a)));
    this.renderer.render(this.scene, this.camera);
  }
}
