// On Ultra the wakes near you aren't only foam: their waves bend the water. Every wake's ribbons (boats/wake.js SWELL)
// are drawn from straight above into a small picture of slopes, which the water adds to its own ripples (water.js), so
// the sky, the houses and the sun's glitter break up in them.
import * as THREE from 'three';
import { SWELL } from '../boats/wake.js';

const PIXELS = 1024;

export class WakeSwell {
  constructor(water) {
    this.U = water.uniforms; // (tWake: the picture; uWake: its middle x, z, its width in m, and how strong it is)
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 100);
    this.cam.up.set(0, 0, -1); // (+x to the right, +z down the picture)
    this.black = new THREE.Color(0);
    this.was = new THREE.Color();
  }

  /** before the frame's drawn: round the boat b, wider for a bigger one; on: Ultra */
  update(renderer, b, on) {
    const W = this.U.uWake.value;
    W.w = on ? 1 : 0;
    if (!on) {
      if (this.map) { this.map.dispose(); this.map = null; this.U.tWake.value = null; }
      return;
    }
    if (!this.map) {
      this.map = new THREE.WebGLRenderTarget(PIXELS, PIXELS, { type: THREE.HalfFloatType, depthBuffer: false });
      this.U.tWake.value = this.map.texture;
    }
    const wide = 150 + b.L * 3, px = wide / PIXELS, c = this.cam;
    W.z = wide;
    W.x = Math.round(b.x / px) * px; W.y = Math.round(b.z / px) * px; // (whole pixels, or the waves shiver as you go)
    c.left = c.bottom = -wide / 2; c.right = c.top = wide / 2;
    c.position.set(W.x, 50, W.y);
    c.lookAt(W.x, 0, W.y);
    c.updateProjectionMatrix();
    const alpha = renderer.getClearAlpha(), target = renderer.getRenderTarget();
    renderer.getClearColor(this.was);
    renderer.setClearColor(this.black, 0);
    renderer.setRenderTarget(this.map);
    renderer.render(SWELL, c);
    renderer.setRenderTarget(target);
    renderer.setClearColor(this.was, alpha);
  }
}
