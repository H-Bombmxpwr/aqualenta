// Parking: marked berths along wide quays (built by world/cell.js). Drive in,
// line up with the quay and come to a stop between the poles to park. You get
// 1-3 stars for alignment, centring and a clean (bump-free) approach.
import * as THREE from 'three';

const STORE = 'acqua-lenta-parking-v1';
const ALIGN_MAX = 0.21; // rad (~12 degrees)
const HOLD = 1.2; // seconds stopped inside to count

export class Parking {
  constructor(scene, hooks) {
    this.ui = hooks.ui;
    this.audio = hooks.audio;
    this.done = new Set();
    try { this.total = JSON.parse(localStorage.getItem(STORE) || '{}').total || 0; } catch { this.total = 0; }
    // outline on the water around the nearest spot
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(5 * 3), 3));
    this.outline = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }));
    this.outline.frustumCulled = false;
    this.outline.renderOrder = 3;
    this.outline.visible = false;
    scene.add(this.outline);
    // filled highlight
    const fg = new THREE.PlaneGeometry(1, 1);
    fg.rotateX(-Math.PI / 2);
    this.fill = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: 0x8fd3ff, transparent: true, opacity: 0.18, depthWrite: false }));
    this.fill.renderOrder = 3;
    this.fill.visible = false;
    scene.add(this.fill);
    this.spot = null;
    this.hold = 0;
    this.bumps = 0;
    this.near = [];
    this.t = 0;
  }

  reset() {
    this.done.clear();
    this.spot = null;
    this.outline.visible = this.fill.visible = false;
  }

  _local(p, sp) {
    const dx = p[0] - sp.x, dz = p[1] - sp.z;
    return [dx * sp.dx + dz * sp.dz, dx * -sp.dz + dz * sp.dx]; // along, across
  }

  /** returns a prompt string (or null) for the UI */
  update(dt, player, world, bumped, enabled) {
    this.t += dt;
    this.near.length = 0;
    world.near(player.x, player.z, 1, (d) => { for (const s of d.parkingW || []) this.near.push(s); });
    if (!enabled) {
      this.outline.visible = this.fill.visible = false;
      return null;
    }
    let best = null, bd = 45;
    for (const s of this.near) {
      if (this.done.has(s.id)) continue;
      const d = Math.hypot(s.x - player.x, s.z - player.z);
      if (d < bd) { bd = d; best = s; }
    }
    if (best !== this.spot) {
      this.spot = best;
      this.hold = 0;
      this.bumps = 0;
    }
    const sp = this.spot;
    if (!sp) {
      this.outline.visible = this.fill.visible = false;
      return null;
    }
    if (bumped) this.bumps++;

    // is the whole hull inside, lined up, and stopped?
    const fx = Math.sin(player.heading), fz = Math.cos(player.heading);
    const rx = fz, rz = -fx;
    let inside = true, maxV = 0;
    for (const [lx, lz] of player.spec.hull) {
      const [u, v] = this._local([player.x + rx * lx + fx * lz, player.z + rz * lx + fz * lz], sp);
      if (Math.abs(u) > sp.len / 2 || Math.abs(v) > sp.wid / 2 + 0.15) inside = false;
      maxV = Math.max(maxV, Math.abs(v));
    }
    const align = Math.acos(Math.min(1, Math.abs(fx * sp.dx + fz * sp.dz)));
    const tooBig = player.L > sp.len - 0.3 || player.beam > sp.wid;
    const good = inside && align < ALIGN_MAX;
    const stopped = player.speed < 0.35;
    if (good && stopped) this.hold += dt;
    else this.hold = Math.max(0, this.hold - dt * 2);

    this._draw(sp, good ? (stopped ? 0x7dff9a : 0xbff5c8) : 0xffffff, good);

    if (this.hold >= HOLD) return this._success(sp, align, player);
    if (bd > 30) return null;
    if (tooBig) return 'Parking spot: this boat is too big to fit';
    if (good) return stopped ? 'Hold it…' : 'Lined up! Now stop';
    if (inside) return 'Straighten up with the quay';
    return 'Parking spot: stop between the blue poles';
  }

  _success(sp, align, player) {
    const [, v] = this._local([player.x, player.z], sp);
    let stars = 1;
    if (align < 0.14 && Math.abs(v) < 0.6) stars = 2;
    if (align < 0.07 && Math.abs(v) < 0.4 && this.bumps === 0) stars = 3;
    this.done.add(sp.id);
    this.total++;
    try { localStorage.setItem(STORE, JSON.stringify({ total: this.total })); } catch { /* ignore */ }
    this.spot = null;
    this.hold = 0;
    this.outline.visible = this.fill.visible = false;
    this.audio.fanfare(stars >= 2);
    if (this.onPark) this.onPark(stars);
    this.ui.toast(`Parked! ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}  (${this.total} total)`);
    return null;
  }

  _draw(sp, color, good) {
    const hl = sp.len / 2, hw = sp.wid / 2;
    const pts = [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw], [-hl, -hw]];
    const a = this.outline.geometry.attributes.position;
    const y = 0.08 + Math.sin(this.t * 3) * 0.02;
    pts.forEach(([u, v], i) => a.setXYZ(i, sp.x + sp.dx * u - sp.dz * v, y, sp.z + sp.dz * u + sp.dx * v));
    a.needsUpdate = true;
    this.outline.material.color.setHex(color);
    this.outline.visible = true;
    this.fill.visible = true;
    this.fill.position.set(sp.x, 0.07, sp.z);
    this.fill.rotation.y = Math.atan2(sp.dx, sp.dz);
    this.fill.scale.set(sp.wid, 1, sp.len);
    this.fill.material.color.setHex(good ? 0x7dff9a : 0x8fd3ff);
    this.fill.material.opacity = 0.14 + 0.06 * Math.sin(this.t * 3);
  }
}
