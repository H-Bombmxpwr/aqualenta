// "Recreate the movie?": switch to the cinematic camera at the helm of the ocean liner and you're asked. Say yes
// and an iceberg rises ahead; the liner steams into it, scrapes down its side, settles by the head, breaks in two
// between the third and fourth funnels, the stern falls back, stands on end and slides under. Then you're back in
// your own boat (boatScene.js, which this shares with the other hidden boats' scenes), with
// public/easter/boat-crash.mp3 over it all.
import * as THREE from 'three';
import { MeshBuilder } from '../world/meshbuilder.js';
import { modelLiner, LINER, linerGlow } from '../boats/liner.js';
import { WINDOW_GLOW } from '../environment/nightLights.js';
import { BoatScene, splitGeo, openRun } from './boatScene.js';
import { vnoise } from '../core/rng.js';
import { EXTRA_OBSTACLES, MAP_MARKS } from '../physics/extras.js';

const L = LINER.L, HB = LINER.beam / 2;
const SPLIT = -L * 0.12; // the break: between the third and fourth funnels
const SPEED = 12.5; // m/s at the collision (~24 kn)
const BERG_AHEAD = L / 2 + 90; // from the ship's centre at the start (~6 s to the ice)
const BERG_SIDE = HB + 6; // the berg's centre, out to starboard: it scrapes along that side
const STORY = 46; // story seconds after the collision...
const TS = 20 / STORY; // ...played quick: the whole sinking takes about 20 s

// keyframes [t, y, pitch] after the collision (pitch > 0: bow down / stern up)
const BOW = [[0, 0, 0], [4, 0, 0], [15, -7, 0.08], [18, -10, 0.17], [22, -30, 0.45], [30, -90, 0.75], [STORY, -200, 0.8]];
const STERN = [[0, 0, 0], [4, 0, 0], [15, -7, 0.08], [18, -9, 0.22], [20.5, -6, 0.02], [26, -14, 1.0], [29, -16, 1.45], [33, -30, 1.5], [44, -150, 1.52], [STORY, -200, 1.52]];

const ease = (x) => x * x * (3 - 2 * x);
function key(frames, t) {
  if (t <= frames[0][0]) return frames[0];
  for (let i = 1; i < frames.length; i++) {
    const [t1, y1, p1] = frames[i];
    if (t <= t1) {
      const [t0, y0, p0] = frames[i - 1];
      const k = ease((t - t0) / (t1 - t0));
      return [t, y0 + (y1 - y0) * k, p0 + (p1 - p0) * k];
    }
  }
  return frames[frames.length - 1];
}

/** the liner's geometry cut in two at local z = SPLIT: [bow, stern]. A clean
 * cut: triangles that cross the break are clipped at it (so the long hull
 * sides, decks and the mast wire end there instead of trailing whole). */
function splitShip() {
  const b = new MeshBuilder(false);
  const info = modelLiner(b);
  const g = b.build();
  const hull = splitGeo(g, SPLIT);
  g.dispose();
  // the lit windows too (built from the model just made; that geometry is shared, so it's kept)
  return { hull, glow: splitGeo(linerGlow().geometry, SPLIT), funnels: info.funnels };
}

function iceberg() {
  const geo = new THREE.IcosahedronGeometry(1, 3);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = 1 + 0.35 * vnoise(x * 1.7 + 3, z * 1.7 + y * 1.3, 61) + 0.18 * vnoise(x * 4, y * 4 + z * 3, 62);
    // a peaked, lopsided top and a broad base under the water
    const yy = y > 0 ? y * (1.2 + 0.5 * Math.max(0, x)) : y * 0.8;
    p.setXYZ(i, x * r * 24, yy * r * 22 + 4, z * r * 18);
  }
  geo.computeVertexNormals();
  const berg = new THREE.Mesh(geo.toNonIndexed(), new THREE.MeshLambertMaterial({ color: 0xe9f4f8, flatShading: true }));
  berg.geometry.computeVertexNormals();
  berg.castShadow = true;
  return berg;
}


/** the iceberg left where she struck it (game.iceberg, a Keepsake: saved for this world until the scene plays
 *  again, solid, seen by others): at (x, z), turned by the scene's heading h as it was in the scene */
export class BergView {
  constructor(g, x, z, h) {
    this.g = g;
    this.mesh = iceberg();
    this.mesh.position.set(x, 0, z);
    this.mesh.rotation.y = h * 7;
    g.scene.add(this.mesh);
    this.obstacle = { x, z, r: 19 }; // (about its waterline)
    this.mark = { x, z, r: 20, kind: 'ice' }; // (and on the maps)
    MAP_MARKS.push(this.mark);
    EXTRA_OBSTACLES.push(this.obstacle);
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose(); this.mesh.material.dispose();
    const i = EXTRA_OBSTACLES.indexOf(this.obstacle);
    if (i >= 0) EXTRA_OBSTACLES.splice(i, 1);
    const m = MAP_MARKS.indexOf(this.mark);
    if (m >= 0) MAP_MARKS.splice(m, 1);
  }
}

export class MaidenVoyage extends BoatScene {
  type = 'liner';
  END = 20; // s after the collision (the story's 46, played quick)
  DONE = 'She was unsinkable, they said';
  cardHtml = '<div class="tut-t">Recreate the movie?</div><div class="tut-x">Full speed through the ice field… or just the usual cinematic camera.</div>'
    + '<div class="tut-b"><button data-v="yes" class="primary">Full speed ahead</button><button data-v="no">No, just watch</button></div>';
  get music() { return this.g.crashMusic; }
  // it happened at night: make it night for the scene (the clock is put back after)
  NIGHT = 23.2; // (the hour it plays at, for you and for players near it: core/game.js)
  get setting() { return { clock: (this.g.atmosphere.night || 0) < 0.6 ? this.NIGHT : null, weather: null }; }

  constructor(g, watching) {
    super(g, watching);
    this.T0 = -BERG_AHEAD / SPEED + (L / 2 + 6) / SPEED; // the bow meets the berg at t = 0
  }

  plan() {
    const p = this.g.player, run = openRun(p);
    if (!run) return null;
    this.g.iceberg.clear(); // (the old berg goes when she sets out again)
    return [p.x, p.z, run[0], run[1]];
  }

  build([x0, z0, bh, bs]) {
    const g = this.g;
    this.h = bh;
    this.x0 = x0; this.z0 = z0;
    const fx = Math.sin(bh), fz = Math.cos(bh), rx = fz * bs, rz = -fx * bs; // r: toward the berg's side
    this.f = [fx, fz]; this.r = [rx, rz];
    // the ship, in two halves that start as one
    const { hull, glow, funnels } = splitShip();
    this.fn = funnels.map(([fx0, fy, fz0]) => [fx0, fy, fz0 - SPLIT]);
    this.root = new THREE.Group();
    this.bow = new THREE.Group(); this.stern = new THREE.Group();
    this.mats = [g.player.material.clone(), g.player.material.clone()];
    // every light aboard burning, until she breaks
    this.lights = WINDOW_GLOW.clone();
    this.lights.opacity = 1; this.lights.visible = true;
    this.mats.push(this.lights);
    [this.bow, this.stern].forEach((h, i) => {
      const m = new THREE.Mesh(hull[i], this.mats[i]);
      m.castShadow = true;
      const w = new THREE.Mesh(glow[i], this.lights);
      w.renderOrder = 2;
      h.add(m, w);
      h.position.z = SPLIT;
      this.root.add(h);
    });
    this.berg = iceberg();
    const bx = x0 + fx * BERG_AHEAD + rx * BERG_SIDE, bz = z0 + fz * BERG_AHEAD + rz * BERG_SIDE;
    this.berg.position.set(bx, 0, bz);
    this.berg.rotation.y = bh * 7; // (the same turn of it for everyone watching)
    g.scene.add(this.root, this.berg);
    this.bergAt = [bx, bz];
    this.sfx('horn', true);
    this.hit = false; this.split = false; this.slam = false;
    this.at = [x0, z0, bh];
  }

  /** where she is at t (real s): under way until the collision, then losing way over a few seconds */
  along(t) {
    if (t <= 0) return SPEED * (t - this.T0);
    const stop = 6 * TS; // (the time she takes to stop)
    const k = Math.min(t, stop);
    return SPEED * -this.T0 + SPEED * (k - (k * k) / (2 * stop));
  }

  play(t0, dt) {
    const t = t0 > 0 ? t0 / TS : t0; // story time (the approach plays as is)
    const v = t0 > 0 ? Math.max(0, SPEED * (1 - t0 / (6 * TS))) : SPEED;
    const a = this.along(t0);
    const [fx, fz] = this.f, [rx, rz] = this.r, g = this.g;
    const x = this.x0 + fx * a, z = this.z0 + fz * a;
    this.root.position.set(x, 0, z);
    this.root.rotation.y = this.h;
    this.at = [x, z, this.h];
    if (t > 0 && !this.hit) {
      this.hit = true;
      this.shake(0.5); this.sfx('bump', 3); this.sfx('splash', 30);
    }
    // grinding down the starboard side: ice and spray along the waterline
    if (this.hit && t < 7) {
      const zl = BERG_AHEAD - a; // where on the hull the berg is (local z)
      for (let i = 0; i < 3; i++) {
        const lz = zl + (Math.random() - 0.5) * 10;
        g.spray.spawn(x + rx * HB + fx * lz, 1 + Math.random() * 4, z + rz * HB + fz * lz,
          rx * (2 + Math.random() * 4), 2 + Math.random() * 4, rz * (2 + Math.random() * 4), 1.2, 0.8 + Math.random());
      }
      if (Math.random() < dt * 4) this.shake(0.08);
    }
    // full ahead: the three working funnels pour smoke (the fourth was a dummy), less once she's struck
    if (!this.split) {
      this.root.updateMatrixWorld(true);
      g.funnelSmoke.emit(this.bow, this.fn, t < 0 ? 4 : 1.5, dt, fx * v, fz * v);
    }
    const [, by, bp] = key(BOW, t), [, sy, sp] = key(STERN, t);
    this.bow.position.y = by; this.bow.rotation.x = bp;
    this.stern.position.y = sy; this.stern.rotation.x = sp;
    // the lights flicker as she strains, and go out as she breaks
    if (!this.split) this.lights.opacity = t > 15 && Math.sin(t * 9) + Math.sin(t * 23) > 0.9 ? 0.15 : 1;
    if (t > 17 && !this.split) {
      this.split = true;
      this.lights.visible = false;
      this.shake(0.45); this.sfx('bump', 4);
      g.spray.burst(x + fx * SPLIT, z + fz * SPLIT, 0, 0, 6);
    }
    if (t > 20.5 && !this.slam) {
      this.slam = true;
      this.sfx('splash', 10); this.shake(0.3);
      for (let i = 0; i < 6; i++) g.spray.burst(x + fx * (SPLIT - i * 12) + rx * (Math.random() - 0.5) * 20, z + fz * (SPLIT - i * 12) + rz * (Math.random() - 0.5) * 20, 0, 0, 5);
    }
    // bubbles and foam where she goes under
    if (t > 12 && t < 44 && Math.random() < dt * 18) {
      const lz = SPLIT + (Math.random() - 0.3) * 40;
      g.spray.burst(x + fx * lz + rx * (Math.random() - 0.5) * HB * 2, z + fz * lz + rz * (Math.random() - 0.5) * HB * 2, 0, 0, 1.5);
    }
  }

  /** the camera (BoatScene.camera) */
  shot(t0) {
    const t = t0 > 0 ? t0 / TS : t0;
    const [fx, fz] = this.f, [rx, rz] = this.r, [x, z] = this.at;
    if (t < -2) {
      // from the ice: low, off the berg's far side, watching her come on
      const [bx, bz] = this.bergAt;
      return [bx + rx * 70 + fx * 40, 9, bz + rz * 70 + fz * 40, x + fx * L * 0.3, 14, z + fz * L * 0.3, 0];
    }
    if (t < 9) {
      // along the starboard side as she scrapes by
      return [x + rx * 110 + fx * 50, 24, z + rz * 110 + fz * 50, x + fx * 30, 10, z + fz * 30, 1];
    }
    if (t < 25) {
      // broadside and well back: the settling and the break
      const a = (t - 9) * 0.012;
      return [x + (rx * Math.cos(a) + fx * Math.sin(a)) * 210, 26, z + (rz * Math.cos(a) + fz * Math.sin(a)) * 210, x + fx * SPLIT, 0, z + fz * SPLIT, 2];
    }
    // the stern standing on end, and going
    const sx = x + fx * SPLIT, sz = z + fz * SPLIT;
    return [sx + rx * 170 - fx * 50, 16, sz + rz * 170 - fz * 50, sx - fx * 20, Math.max(-10, this.stern.position.y + 30), sz - fz * 20, 3];
  }

  /** seen through to the end, not cut short with V */
  done(played) { if (played) this.g.achievements.unlock('titanic'); }

  end() {
    this.g.scene.remove(this.root, this.berg);
    for (const h of [this.bow, this.stern]) h.children.forEach((m) => m.geometry.dispose());
    this.mats.forEach((m) => m.dispose());
    this.berg.geometry.dispose(); this.berg.material.dispose();
    if (!this.watching && this.hit) this.g.iceberg.set(this.bergAt[0], this.bergAt[1], this.h); // (it stays, once she's struck it)
    return this.at;
  }
}
