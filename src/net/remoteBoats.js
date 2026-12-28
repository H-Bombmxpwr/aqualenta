// The other players in your world: each drawn as the boat they're really in, in their own paint, skipper and
// figurehead, with their name floating over it. Their positions arrive about ten times a second; each boat is
// drawn a little in the past (DELAY) and slid between the last two it heard, so it moves smoothly rather than
// hopping, and runs on along its last heading for a moment if a packet is late.
import * as THREE from 'three';
import { PlayerBoat } from '../boats/player.js';
import { Wake, wakeFor } from '../boats/wake.js';
import { settings } from '../core/settings.js';
import { seaLift } from '../physics/extras.js';
import { sunkBy } from './gunfire.js';

const DELAY = 0.15; // s behind the newest position: two packets' worth, to slide between
const KEEP = 1.2; // s of history kept
const NAME_FAR = 700; // m past which the name tag hides
// the name tags' own layer: the main camera draws it, the water's reflection camera (layer 0 only) doesn't, so
// names don't show upside down in the canal
export const TAG_LAYER = 1;

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** build a boat as another player has it: their paint, skipper and figurehead stand in for yours meanwhile */
export function withLook(look, fn) {
  const keep = { paint: settings.paint, skipper: settings.skipper, figurehead: settings.figurehead, lionLantern: settings.lionLantern };
  settings.paint = { [look.type]: look.paint || {} };
  if (look.skipper) settings.skipper = look.skipper;
  settings.figurehead = look.fig || false;
  settings.lionLantern = !!look.lantern;
  try { return fn(); } finally { Object.assign(settings, keep); }
}

/** a word or two on a rounded pill, always facing you (a name tag; a signal, net/signals.js) */
export function pill(text, { back = 'rgba(24, 17, 12, 0.72)', ink = '#ffe39a' } = {}) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = '600 30px Georgia, serif';
  const w = Math.min(244, g.measureText(text).width + 36);
  g.fillStyle = back;
  g.beginPath(); g.roundRect((256 - w) / 2, 8, w, 48, 24); g.fill();
  g.strokeStyle = 'rgba(214, 178, 106, 0.85)'; g.lineWidth = 2; g.stroke();
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 128, 33, 220);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, fog: false }));
  s.renderOrder = 10;
  s.layers.set(TAG_LAYER);
  return s;
}

export class RemoteBoat {
  constructor(scene, material, info) {
    this.scene = scene;
    this.material = material;
    this.id = info.id;
    this.nick = info.nick;
    this.where = info.where || '';
    this.snaps = []; // [{ t, x, z, h, lift, speed, throttle, flags }]
    this.boat = null;
    this.tag = null;
    this.x = 0; this.z = 0; this.heading = 0; this.lift = 0; this.speed = 0; this.vx = 0; this.vz = 0; this.yawRate = 0;
    this.off = { x: 0, z: 0, vx: 0, vz: 0 }; // a knock you gave it, shown until their own positions show it
    this.setLook(info.look || { type: 'dinghy' });
    this.setNick(info.nick);
  }

  setLook(look) {
    this.look = look;
    if (this.boat) this._drop();
    this.boat = withLook(look, () => new PlayerBoat(this.scene, this.material, look.type));
    this.boat.isPlayer = false;
    if (this.wake) this.wake.configure(wakeFor(this.boat.spec)); else this.wake = new Wake(this.scene, wakeFor(this.boat.spec));
    this.boat.root.visible = this.snaps.length > 0;
    if (this.tag) this.boat.root.add(this.tag);
    this._placeTag();
  }

  setNick(nick) {
    this.nick = nick;
    if (this.tag) { this.tag.parent && this.tag.parent.remove(this.tag); this.tag.material.map.dispose(); this.tag.material.dispose(); }
    this.tag = pill(nick);
    this.boat.root.add(this.tag);
    this._placeTag();
  }

  _placeTag() {
    if (!this.tag || !this.boat) return;
    const L = this.boat.spec.length || 6;
    this.tag.position.set(0, 2.5 + L * 0.22, 0);
    this.tag.scale.set(4 + L * 0.12, (4 + L * 0.12) / 4, 1);
  }

  /** a position from the network; t: when it arrived (s) */
  push(t, d) {
    const [x, z, h, lift, speed, throttle, flags] = d;
    this.snaps.push({ t, x, z, h, lift, speed, throttle, flags });
    while (this.snaps.length > 2 && t - this.snaps[0].t > KEEP) this.snaps.shift();
    if (!this.boat.root.visible && !this.hidden) { this.boat.root.visible = true; Object.assign(this, { x, z, heading: h, lift }); } // (hidden: their scene plays instead, net/fx.js)
  }

  /** a collision on your screen moved it by (dx, dz) and changed its speed by (dvx, dvz) */
  nudge(dx, dz, dvx, dvz) {
    const o = this.off;
    o.x += dx; o.z += dz; o.vx += dvx; o.vz += dvz;
  }

  /** where it is now: between the two packets either side of (now - DELAY), or carried on past the last */
  update(dt, now, night, camPos) {
    const S = this.snaps;
    if (!S.length) return;
    const rt = now - DELAY;
    let a = S[0], b = S[S.length - 1];
    for (let i = 0; i < S.length - 1; i++) if (S[i].t <= rt && S[i + 1].t >= rt) { a = S[i]; b = S[i + 1]; break; }
    let x, z, h, lift;
    if (rt >= b.t) {
      // late: run on along its heading at its speed, for up to half a second
      const ahead = Math.min(0.5, rt - b.t);
      x = b.x + Math.sin(b.h) * b.speed * ahead; z = b.z + Math.cos(b.h) * b.speed * ahead; h = b.h; lift = b.lift;
    } else {
      const k = b.t > a.t ? Math.max(0, Math.min(1, (rt - a.t) / (b.t - a.t))) : 1;
      x = a.x + (b.x - a.x) * k; z = a.z + (b.z - a.z) * k; h = a.h + wrap(b.h - a.h) * k; lift = a.lift + (b.lift - a.lift) * k;
    }
    // the knock: it drifts off with what it was given, which fades as their own updates arrive carrying it
    const o = this.off;
    if (dt > 0) {
      o.x += o.vx * dt; o.z += o.vz * dt;
      const fade = Math.exp(-dt * 2.5);
      o.vx *= fade; o.vz *= fade; o.x *= fade; o.z *= fade;
    }
    x += o.x; z += o.z;
    if (Math.hypot(x - this.x, z - this.z) > 30 + b.speed * dt) { this.vx = this.vz = this.yawRate = 0; } // (a teleport, not a speed)
    else if (dt > 0) {
      // its velocity and spin, eased (frame-to-frame differences jitter), for the collisions
      const k = Math.min(1, dt * 12);
      this.vx += ((x - this.x) / dt - this.vx) * k; this.vz += ((z - this.z) / dt - this.vz) * k;
      this.yawRate += (wrap(h - this.heading) / dt - this.yawRate) * k;
    }
    Object.assign(this, { x, z, heading: h, lift, speed: b.speed });
    const B = this.boat;
    B.x = x; B.z = z; B.heading = h; B.lift = lift;
    B.vx = this.vx; B.vz = this.vz; B.yawRate = this.yawRate; // (as a body to collide with: physics/collide.js)
    B.rx = undefined; // (no physics blend: this is the pose)
    B.throttle = b.throttle; B.rpm = Math.abs(b.throttle); B.time += dt;
    // a little pitch and roll from speed and the swell, as your own boat has
    B.pitch = -Math.min(0.08, b.speed * 0.004) + Math.sin(B.time * 1.3 + this.id) * 0.01;
    B.roll = Math.sin(B.time * 0.9 + this.id * 2) * 0.015;
    B.heave = Math.sin(B.time * 1.1 + this.id) * 0.04 + (lift > 0.6 ? 0 : seaLift(x, z)); // (and up over a big wave rolling through)
    // sunk by the shipyard's gun (gunfire.js): it goes down here, until they're back somewhere else
    if (this.sunkAt != null) {
      const down = now - this.sunkAt;
      this.sankFrom ||= { x, z };
      if (down > 8 || Math.hypot(x - this.sankFrom.x, z - this.sankFrom.z) > 60) this.sunkAt = this.sankFrom = null;
      B.foundering = this.sunkAt == null ? 0 : sunkBy(down);
    }
    if (B.navOn !== night) B.setNight(night);
    B.updateVisual(dt);
    // (no wake from the air, from under the water, or while their scene plays instead of the boat; a hydrofoil up on its foils still cuts the water)
    const foils = this.look.type === 'hydrofoil', afloat = B.root.visible && !(b.flags & 1) && !B.foundering && Math.abs(lift) < (foils ? 1.5 : 0.6);
    this.wake.update(dt, B, afloat ? (foils ? 1 - Math.min(0.8, Math.max(0, lift)) : 1) : 0);
    // the name: hidden far off, and under water (a dived sub shows only on the map)
    const d = Math.hypot(camPos.x - x, camPos.z - z);
    this.tag.visible = d < NAME_FAR && !(b.flags & 1) && lift > -1.5; // (flags & 1: dived)
  }

  _drop() {
    const B = this.boat;
    if (this.tag) B.root.remove(this.tag);
    this.scene.remove(B.root);
    B.root.traverse((o) => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); });
  }

  dispose() {
    this._drop();
    this.wake.dispose();
    if (this.tag) { this.tag.material.map.dispose(); this.tag.material.dispose(); }
    if (this.fx) this.fx.dispose();
  }
}
