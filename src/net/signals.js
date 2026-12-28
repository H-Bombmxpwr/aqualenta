// Quick words between players without typing: a signal (one key, a card of set phrases; on a phone they're over the
// chat box) goes up over your boat for everyone to read, and a ping (a right click, or a long press, on the big map)
// marks a spot on everyone's maps, with your name and a column of light, fading after a while. What a signal says is
// in this file on every player's side: only its number travels, so there's nothing to filter.
import * as THREE from 'three';
import { TAG_LAYER, pill } from './remoteBoats.js';

export const SIGNALS = ['Ahoy!', 'Follow me', 'Wait for me', 'Over here', 'Thank you', 'Sorry!'];
const SHOW = 5; // s a signal stays up
const PING_LIFE = 25; // s a ping lasts
const GAP = { sig: 1, ping: 2 }; // s between your own (the server drops them any closer: mp.js)

export class Signals {
  constructor(game) {
    this.g = game;
    this.up = new Map(); // player id (0: you) -> { sprite, boat, t }
    this.pings = []; // [{ id, nick, x, z, t, mesh }]
    this.last = { sig: -9, ping: -9 };
    this.t = 0;
    this.geo = new THREE.CylinderGeometry(1.6, 1.6, 80, 14, 1, true);
  }

  _ready(kind) {
    if (this.t - this.last[kind] < GAP[kind]) return false;
    this.last[kind] = this.t;
    return true;
  }

  /** the card of phrases (or away with it) */
  open() {
    const { ui, mp } = this.g;
    if (!mp.on) return ui.toast('Signals are for shared worlds: open yours or join one in the Worlds panel', 2600);
    ui.openShipPick(SIGNALS.map((name, i) => ({ type: i, name, ok: true })), (i) => this.say(i), { title: 'Say to everyone near', key: 'U' });
  }

  /** put up phrase i over your boat */
  say(i) {
    if (!this.g.mp.on || !SIGNALS[i] || !this._ready('sig')) return;
    this.g.mp.tell({ t: 'sig', i });
    this._raise(0, i);
  }

  /** mark (x, z) for everyone */
  ping(x, z) {
    const { mp, ui } = this.g;
    if (!mp.on) return ui.toast('Pings are for shared worlds: they mark a spot on everyone’s maps', 2600);
    if (!this._ready('ping')) return;
    mp.tell({ t: 'ping', x: Math.round(x), z: Math.round(z) });
    this._mark({ id: 0, nick: mp.nick }, x, z);
    this.g.audio.beep(660, 0.08);
  }

  /** another player's: r is their boat (net/remoteBoats.js) */
  msg(m, r) {
    const { ui, player: p, audio } = this.g;
    if (m.t === 'sig') { if (SIGNALS[m.i]) this._raise(r.id, m.i, r); return; }
    this._mark(r, m.x, m.z);
    audio.beep(660, 0.08);
    ui.toast(`${r.nick} marked a spot ${this.g._dist(m.x, m.z)} away${Math.hypot(m.x - p.x, m.z - p.z) < 60 ? ': right by you' : ', on your map'}`, 2800);
  }

  _raise(id, i, r = null) {
    this._lower(id);
    const sprite = pill(SIGNALS[i], { back: 'rgba(251, 243, 230, 0.94)', ink: '#3a2418' });
    this.up.set(id, { sprite, r, t: SHOW });
    this.g.scene.add(sprite);
  }

  _lower(id) {
    const u = this.up.get(id);
    if (!u) return;
    this.g.scene.remove(u.sprite);
    u.sprite.material.map.dispose(); u.sprite.material.dispose();
    this.up.delete(id);
  }

  _mark({ id, nick }, x, z) {
    // (one each: a new one takes the place of their last)
    for (const q of this.pings.filter((o) => o.id === id)) this._unmark(q);
    const mesh = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ color: 0x7fe0ff, transparent: true, opacity: 0.3, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
    mesh.position.set(x, 40, z);
    mesh.layers.set(TAG_LAYER); // (like the names: not in the water's mirror; and seen through the houses)
    this.g.scene.add(mesh);
    this.pings.push({ id, nick, x, z, t: PING_LIFE, mesh });
  }

  _unmark(q) {
    this.g.scene.remove(q.mesh);
    q.mesh.material.dispose();
    this.pings.splice(this.pings.indexOf(q), 1);
  }

  /** a player's gone: theirs go with them */
  left(id) {
    this._lower(id);
    for (const q of this.pings.filter((o) => o.id === id)) this._unmark(q);
  }

  clear() {
    for (const id of [...this.up.keys()]) this._lower(id);
    for (const q of [...this.pings]) this._unmark(q);
  }

  update(dt) {
    this.t += dt;
    for (const [id, u] of this.up) {
      if ((u.t -= dt) <= 0) { this._lower(id); continue; }
      const B = u.r ? u.r.boat : this.g.player, L = B.spec.length || 6, k = 1 - Math.max(0, 1 - (SHOW - u.t) * 5) ** 2;
      // (over the name, if there's one; it pops up, and fades at the end)
      u.sprite.position.copy(B.root.position);
      u.sprite.position.y += 2.5 + L * 0.22 + (u.r ? 1.3 + L * 0.03 : 0.4);
      u.sprite.scale.set(5 + L * 0.12, (5 + L * 0.12) / 4, 1).multiplyScalar(0.4 + 0.6 * k);
      u.sprite.material.opacity = Math.min(1, u.t);
    }
    for (const q of [...this.pings]) {
      if ((q.t -= dt) <= 0) { this._unmark(q); continue; }
      q.mesh.material.opacity = 0.34 * Math.min(1, q.t / 8) * (0.8 + 0.2 * Math.sin(this.t * 4));
    }
  }

  get markers() { return this.pings.map((q) => ({ x: q.x, z: q.z, kind: 'ping', label: q.nick || 'You', fade: Math.min(1, q.t / 8), beat: (this.t * 0.9) % 1 })); }
}
