// How much is drawn: the graphics level picked or eased to, what it sets, and the size of the window.
// Methods of Game (core/game.js), mixed into its prototype.
import { settings, saveSettings, preset, qualityLevel, session, QUALITY_PRESETS } from '../settings.js';
import { WAKE_DETAIL } from '../../boats/wake.js';


export const qualityMethods = {
  // ---- auto quality: a level down while the frame rate stays low, back up when
  // there's room again. Only for this visit: your own pick in Settings is kept.
  _autoQuality(rawDt, paused) {
    this._fpsGrace = Math.max(0, (this._fpsGrace || 0) - rawDt);
    if (settings.autoQuality === false || paused || !this.started || document.hidden || this._fpsGrace > 0 || rawDt > 0.5) {
      this._slowT = 0;
      this._fastT = 0;
      return;
    }
    this._fpsAvg = (this._fpsAvg || 60) + (1 / Math.max(1e-3, rawDt) - (this._fpsAvg || 60)) * Math.min(1, rawDt * 1.5);
    this._slowT = this._fpsAvg < 42 ? (this._slowT || 0) + rawDt : Math.max(0, (this._slowT || 0) - rawDt * 2);
    this._fastT = this._fpsAvg > 56 ? (this._fastT || 0) + rawDt : 0;
    const level = qualityLevel();
    if (this._slowT > 8 && level > 0) {
      session.qualityCap = level - 1;
      this._applyAutoLevel(`Graphics eased to ${QUALITY_PRESETS[level - 1].name} for now to keep things smooth (Settings → Auto quality)`);
    } else if (session.qualityCap != null && this._fastT > 25 && (this._autoUps || 0) < 2) {
      // plenty of headroom: back up a level (twice at most a visit, so it can't see-saw)
      this._autoUps = (this._autoUps || 0) + 1;
      session.qualityCap = level + 1 >= settings.quality ? null : level + 1;
      this._applyAutoLevel(`Graphics back up to ${preset().name}`);
    }
  },

  _applyAutoLevel(msg) {
    this.applyQuality();
    this.ui.setSeg('m-quality', String(qualityLevel()));
    this.ui.toast(msg, 4000);
    this._slowT = this._fastT = 0;
    this._fpsAvg = 60;
    this._fpsGrace = 8;
  },

  setQuality(q) {
    settings.quality = q;
    settings.qualityPicked = true;
    session.qualityCap = null; // your pick stands (auto quality may ease it again if it must)
    this._autoUps = 0;
    saveSettings();
    this.applyQuality();
    this.world.buildAllNow(this.player.x, this.player.z);
    this._fpsGrace = 5;
    this.ui.toast(`${preset().name} graphics`);
  },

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
    WAKE_DETAIL.value = [0, 1, 1, 2][qualityLevel()];
    // street-lamp light pools after dark (none on Low)
    this.lampCount = p.reflections ? (p.shadowSize >= 2048 ? 12 : 6) : 0;
    this.lamps.active = this.lampCount;
    this.lamps.lights.forEach((l, i) => { l.visible = i < this.lampCount; });
    this.water.setReflect(settings.reflect ?? 0.5);
    this.ui?.setReflectEnabled(p.reflections);
    this._walkers = p.walkers; // thinned out by rain and night (see _timeOfDay)
    this.pedestrians.setMax(p.walkers);
    if (shadowsChanged) this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
  },

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    if (this.photo) this.photo.resize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const pr = this.renderer.getPixelRatio();
    this.water.resize(w * pr, h * pr, preset());
    this.spray.setViewport(h * pr, this.camera.fov);
  },
};
