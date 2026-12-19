// Wires every module together and runs the main loop.
import * as THREE from 'three';
import { settings, saveSettings, preset, CAMERA_MODES } from './settings.js';
import { setSeed, getSeed, seedFromHash, seedToHex, randomSeed } from './rng.js';
import * as layout from '../world/layout.js';
import { findStart, resetLayoutCache, sdfWorld, toGrid, cellOpen, S } from '../world/layout.js';
import { World } from '../world/world.js';
import { Atmosphere } from '../environment/atmosphere.js';
import { Water } from '../environment/water.js';
import { PlayerBoat } from '../boats/player.js';
import { Wake } from '../boats/wake.js';
import { Traffic } from '../boats/traffic.js';
import { Pedestrians } from '../life/pedestrians.js';
import { Birds } from '../life/birds.js';
import { Autopilot } from '../navigation/autopilot.js';
import { CameraRig } from '../camera/cameraRig.js';
import { Input } from '../input/input.js';
import { AudioEngine } from '../audio/audio.js';
import { UI } from '../ui/ui.js';

const STEP = 1 / 60;

export class Game {
  constructor(container) {
    const p = preset();
    this.renderer = new THREE.WebGLRenderer({ antialias: settings.quality > 0, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(p.pixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = p.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.2, 3000);

    const initial = seedFromHash(location.hash);
    setSeed(initial ?? randomSeed());
    this._writeHash();

    this.atmosphere = new Atmosphere(this.scene);
    this.water = new Water(this.scene, this.renderer);
    this.world = new World(this.scene, this.renderer);
    this.boatMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.player = new PlayerBoat(this.scene, this.boatMat);
    this.wake = new Wake(this.scene);
    this.traffic = new Traffic(this.scene, this.boatMat);
    this.pedestrians = new Pedestrians(this.scene);
    this.birds = new Birds(this.scene);
    this.autopilot = new Autopilot();
    this.rig = new CameraRig(this.camera);
    this.input = new Input(this.renderer.domElement);
    this.audio = new AudioEngine();

    this.ui = new UI({
      onStart: () => this.start(),
      onAction: (a) => this.action(a),
      onCamera: (m) => this.setCamera(m),
      onQuality: (q) => this.setQuality(q),
      onVolume: () => this._applyVolumes(),
      onCopyLink: () => this.copyLink(),
      onNewSeed: () => this.newSeed(),
    });
    this.ui.setSeed(seedToHex(getSeed()));
    this.ui.setReady(false);

    for (const a of ['camera', 'autopilot', 'hud', 'mute', 'menu', 'fullscreen']) this.input.on(a, () => this.action(a));
    this.birds.onTakeoff = (d) => this.audio.flutter(d);

    this.started = false;
    this.distance = 0;
    this.obstacles = [];
    this.acc = 0;
    this.last = performance.now();

    this.applyQuality();
    this.spawn();
    this.rig.setMode('cinematic');
    this.rig.titleShots = true;

    window.addEventListener('resize', () => this.resize());
    window.addEventListener('hashchange', () => {
      const s = seedFromHash(location.hash);
      if (s !== null && s !== getSeed()) this.regenerate(s);
    });

    if (new URLSearchParams(location.search).has('autostart')) setTimeout(() => this.start(), 50);
    window.__game = this; // handy for debugging in the console
    this.layout = layout;
    this.renderer.setAnimationLoop(() => this.frame());
  }

  _writeHash() {
    history.replaceState(null, '', `#${seedToHex(getSeed())}`);
  }

  spawn() {
    const s = findStart();
    this.player.place(s.x, s.z, s.heading);
    this.player.updateVisual(0);
    this.player.root.updateMatrixWorld(true);
    this.wake.clear();
    this.world.buildAllNow(s.x, s.z);
    this.autopilot.enable(this.player);
    this.rig.snap(this.player);
    this.distance = 0;
  }

  regenerate(seed) {
    setSeed(seed);
    resetLayoutCache();
    this._writeHash();
    this.world.reset();
    this.traffic.clear();
    this.pedestrians.clear();
    this.birds.clear();
    this.spawn();
    if (this.started) this.autopilot.disable(), this.ui.setAutopilot(false);
    this.ui.setSeed(seedToHex(seed));
  }

  newSeed() {
    this.regenerate(randomSeed());
    this.ui.toast('A new Venice');
  }

  copyLink() {
    const url = location.href;
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject())
      .then(() => this.ui.toast('Link copied'))
      .catch(() => this.ui.toast(url));
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.audio.start();
    this._applyVolumes();
    this.ui.hideTitle();
    this.rig.titleShots = false;
    this.setCamera(settings.camera, true);
    // hand over gently: keep cruising on the throttle lever
    this.autopilot.disable();
    this.input.lever = Math.max(0.3, this.player.throttle);
    this.ui.setAutopilot(false);
    this.input.activity();
  }

  action(a) {
    if (!this.started && a !== 'fullscreen') return;
    switch (a) {
      case 'camera': {
        const i = (CAMERA_MODES.indexOf(this.rig.mode) + 1) % CAMERA_MODES.length;
        this.setCamera(CAMERA_MODES[i]);
        break;
      }
      case 'autopilot':
        if (this.autopilot.enabled) {
          this.autopilot.disable();
          this.input.lever = Math.max(0, this.player.throttle);
          this.ui.toast('Autopilot off');
        } else if (this.autopilot.enable(this.player)) {
          this.ui.toast('Autopilot on');
        }
        this.ui.setAutopilot(this.autopilot.enabled);
        break;
      case 'hud':
        this.ui.toggleHud();
        break;
      case 'mute':
        this.audio.setMuted(!this.audio.muted);
        this.ui.toast(this.audio.muted ? 'Muted' : 'Sound on');
        break;
      case 'menu':
        this.ui.toggleMenu();
        break;
      case 'fullscreen':
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen?.();
        break;
    }
  }

  setCamera(mode, silent = false) {
    settings.camera = mode;
    saveSettings();
    this.rig.setMode(mode);
    this.rig.snap(this.player);
    this.ui.setSeg('m-camera', mode);
    if (!silent) this.ui.cameraToast(mode);
  }

  setQuality(q) {
    settings.quality = q;
    saveSettings();
    this.applyQuality();
    this.world.buildAllNow(this.player.x, this.player.z);
    this.ui.toast(`${preset().name} graphics`);
  }

  applyQuality() {
    const p = preset();
    const r = this.renderer;
    r.setPixelRatio(p.pixelRatio);
    const shadowsChanged = r.shadowMap.enabled !== p.shadows;
    r.shadowMap.enabled = p.shadows;
    this.atmosphere.setQuality(p);
    const pr = r.getPixelRatio();
    this.water.setQuality(p, window.innerWidth * pr, window.innerHeight * pr);
    this.world.setQuality(p.detail, p.radius, p.shadows);
    this.traffic.setMax(p.traffic);
    this.pedestrians.setMax(p.walkers);
    if (shadowsChanged) this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
  }

  _applyVolumes() {
    this.audio.vol.master = settings.master;
    this.audio.vol.engine = settings.engine;
    this.audio.vol.ambience = settings.ambience;
    this.audio.applyVolumes();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const pr = this.renderer.getPixelRatio();
    this.water.resize(w * pr, h * pr, preset());
  }

  // 0 in open water, 1 squeezed between close walls (drives reverb)
  _enclosure() {
    const b = this.player;
    const rx = Math.cos(b.heading), rz = -Math.sin(b.heading);
    let total = 0;
    for (const sg of [-1, 1]) {
      let d = 16;
      for (let t = 1; t <= 16; t += 1.5) {
        if (sdfWorld(b.x + rx * t * sg, b.z + rz * t * sg) < 0.3) { d = t; break; }
      }
      total += d;
    }
    return Math.max(0, Math.min(1, 1 - (total - 6) / 22));
  }

  frame() {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const paused = this.ui.menuOpen;

    this.input.update(dt);
    if (this.started && this.autopilot.enabled && this.input.manual) {
      this.autopilot.disable();
      this.ui.setAutopilot(false);
      this.ui.toast('Autopilot off');
      if (!this.input.keys.has('KeyW') && !this.input.keys.has('KeyS')) this.input.lever = Math.max(0, this.player.throttle);
    }

    if (!paused) {
      this.acc += dt;
      while (this.acc >= STEP) {
        this.acc -= STEP;
        this.obstacles.length = 0;
        this.world.near(this.player.x, this.player.z, 1, (d) => {
          for (const o of d.obstaclesW) this.obstacles.push(o);
        });
        this.traffic.obstacles(this.player.x, this.player.z, this.obstacles);
        const ctrl = this.autopilot.enabled
          ? this.autopilot.drive(this.player, this.obstacles, STEP)
          : { throttle: this.input.throttle, steer: this.input.steer };
        this.player.step(STEP, ctrl, this.obstacles);
        this.distance += this.player.speed * STEP;
      }
      if (this.player.bump > 0.6) {
        this.audio.bump(this.player.bump);
        this.rig.addShake(Math.min(0.5, this.player.bump * 0.12));
      }
      this.player.bump = 0;
      this.player.updateVisual(dt);
      this.wake.update(dt, this.player);
      this.traffic.update(dt, this.player);
      this.pedestrians.update(dt, this.world, this.player);
      this.birds.update(dt, this.world, this.player);
    }

    this.world.update(this.player.x, this.player.z, this.started ? 5 : 12);
    if (!this.started) {
      const pct = this.world.loading;
      this.ui.setLoading(pct ? `Building the city… ${pct}` : '');
      this.ui.setReady(pct < 12);
    }

    const [ox, oy] = this.input.takeOrbit();
    if (ox || oy) this.rig.orbit(ox, oy);
    this.player.root.updateMatrixWorld(true);
    this.rig.update(dt, this.player, this.autopilot.enabled ? this.autopilot.path : null);
    this.atmosphere.update(dt, this.camera, this.player);
    this.water.update(dt, this.camera.position);

    const [gx, gz] = toGrid(this.player.x, this.player.z);
    const nearOpen = cellOpen(Math.floor(gx / S), Math.floor(gz / S));
    this.audio.update(dt, this.player, this._enclosure(), nearOpen);

    this.ui.updateHud(this.player.speed, this.distance, this.autopilot.enabled ? this.player.throttle : this.input.throttle, this.input.idleSeconds > 4);
    this.renderer.render(this.scene, this.camera);
  }
}
