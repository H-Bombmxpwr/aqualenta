// The abandoned islands, after dark: a pale light in the vague shape of somebody comes out over the water, and wants to be
// followed. It goes from ruin to ruin, waiting when you fall behind, and at each it sinks into the ground by the old landing. Dig there (E) and there's
// something that was left behind, and a little more of whose it was. You drive your own boat; there's no clock but the dawn.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { shoreRadius } from '../world/islandLayout.js';
import { ruinsHeight } from '../world/regions/ruins.js';
import { Attraction, toWorld, sdfWorld, clamp, wrap, free, seaY } from './game.js';

const DARK = 0.45; // of night: from here the light will show itself
const NEAR = 21; // m from the place to the boat: near enough to step ashore and dig
const AHEAD = 34, LOST = 75; // m: how far ahead it keeps, and from where it waits for you
const DIG = 2.6; // s

// what's found, in order; the last is always the last one found, however many islands there are
const RELICS = [
  { name: 'A ferryman’s lantern', text: 'Scratched on its foot: “Lit for Marta, every night, until she comes home.”', model: lantern },
  { name: 'A tin box of letters', text: 'None were ever sent. “They let nobody off the island till the fever’s gone. I can see your lantern from the wall.”', model: letters },
  { name: 'A toy boat, painted blue', text: 'Carved along its keel in small letters: “For when we are three.”', model: toyBoat },
  { name: 'The end of a bell rope', text: 'A ring is spliced into it. Marta rang the bell herself, the night her fever broke, so that he’d know.', model: bellRope },
  { name: 'An oar, worn thin at the grip', text: 'He rowed out in the great fog with nothing to steer by but that bell.', model: oar },
  { name: 'One stone, with two names', text: 'The same day is cut under both, sixty years on. Somebody still brings flowers. Across the water two lights go out together.', model: stone },
];

export class GhostLights extends Attraction {
  static id = 'ghostLights';
  static kind = 'ruins';
  static verb = 'Follow the ghost light';
  static how = { goal: 'Follow the light. It waits if you fall behind. Where it goes to ground there’s something to dig up.', keys: [
    ['W S A D', 'drive your boat'],
    ['E', 'dig, stopped by where it went down; then take what you found'],
  ] };
  hold = false;

  static closed(g) { return g.atmosphere.night < DARK ? 'Something shines here, but only after dark' : null; }

  static place(reg) {
    // the way round the islands: always on to the nearest not yet seen, each dug at a spot beside its old landing
    const left = [...reg.isles], stops = [];
    let at = left[0];
    while (left.length) {
      left.sort((a, b) => Math.hypot(a.cx - at.cx, a.cz - at.cz) - Math.hypot(b.cx - at.cx, b.cz - at.cz));
      const isl = (at = left.shift()), a = isl.yaw + Math.PI + 13 / isl.R, r = shoreRadius(isl, a), P = (d) => [isl.cx + Math.cos(a) * d, isl.cz + Math.sin(a) * d];
      const [x, z] = toWorld(...P(r - 2.6)), [ox, oz] = toWorld(...P(r + 11));
      stops.push({ x, z, y: ruinsHeight(reg, ...P(r - 2.6)), ox, oz });
    }
    const S = stops[0], l = Math.hypot(S.ox - S.x, S.oz - S.z), dx = (S.ox - S.x) / l, dz = (S.oz - S.z) / l;
    return { x: S.x + dx * 62, z: S.z + dz * 62, h: Math.atan2(-dx, -dz), stops };
  }

  static scenery(g, place) {
    // before you follow it, it hangs over the water by the ring, for anyone passing in the dark
    const light = ghost(), root = new THREE.Group();
    root.add(light);
    g.scene.add(root);
    let t = 0;
    return {
      root,
      update(dt, G) {
        t += dt;
        light.visible = !G && g.atmosphere.night >= DARK;
        if (light.visible) glimmer(light, place.x + Math.sin(t * 0.5) * 5, seaY() + 2.6 + Math.sin(t * 0.9) * 0.5, place.z + Math.cos(t * 0.37) * 5, t, 1);
      },
      dispose() { free(root, g); },
    };
  }

  static prop() { return ghost(); }
  static posed(p) { glimmer(p, p.position.x, p.position.y, p.position.z, performance.now() / 1000, 1); }
  static heard(g, n, at) { if (n === 1) g.audio.whoosh(at); else g.audio.bump(0.6, at); }

  constructor(g, place) {
    super(g, place);
    this.i = 0; this.phase = 'lead'; // 'lead', 'there' (gone to ground), 'dig', 'relic'
    this.x = place.x; this.z = place.z; this.y = 2.6; this.lit = 1; this.wait = 0;
    this.eur = 0;
  }

  get stop() { return this.place.stops[this.i]; }
  get last() { return this.i === this.place.stops.length - 1; }

  start() {
    this.light = ghost();
    this.g.scene.add(this.light);
    this.sound(1);
    this.say('It drifts off over the water, and stops, and seems to look back at you', 3600);
  }

  update(dt) {
    const g = this.g, p = g.player, S = this.stop, t = this.t;
    if (g.atmosphere.night < DARK * 0.5) { this.say('The sky’s paling, and the light’s gone. Come back when it’s dark'); return this.finish(); }
    if (this.phase === 'lead') this._lead(dt, p, S);
    else if (this.phase === 'dig') {
      if ((this.wait -= dt) < 0) this._found();
      else if (Math.floor(this.wait / 0.55) !== this.spade) { this.spade = Math.floor(this.wait / 0.55); this.sound(2); }
    } else if (this.phase === 'relic') {
      this.rise = Math.min(1, this.rise + dt * 0.8);
      this.relic.position.set(S.x, S.y - 0.3 + 1.35 * this.rise, S.z);
      this.relic.rotation.y += dt * 0.7;
    }
    const down = this.phase === 'there' || this.phase === 'dig';
    this.lit += ((this.phase === 'relic' ? 0.55 : down ? 0.8 : 1) - this.lit) * Math.min(1, dt * 2);
    if (this.phase === 'relic') { this.x = S.x; this.z = S.z; this.y += (S.y + 1.35 - seaY() - this.y) * Math.min(1, dt * 2); }
    // it turns to look back at you when it's waiting; on the ground it stands behind what's dug up
    const l = Math.hypot(S.ox - S.x, S.oz - S.z), back = this.phase === 'relic' ? 1.7 : 0;
    this.x -= ((S.ox - S.x) / l) * back; this.z -= ((S.oz - S.z) / l) * back;
    const look = this.phase === 'lead' && !this.waits ? null : Math.atan2(p.x - this.x, p.z - this.z);
    glimmer(this.light, this.x + Math.sin(t * 1.7) * (down ? 0.15 : 0.8), this.y + seaY() + Math.sin(t * 2.3) * (down ? 0.1 : 0.4), this.z + Math.cos(t * 1.3) * (down ? 0.15 : 0.8), t, this.lit, look);
  }

  /** on ahead of the boat to the next ruin, round whatever land is in the way */
  _lead(dt, p, S) {
    const dx = S.ox - this.x, dz = S.oz - this.z, d = Math.hypot(dx, dz), me = Math.hypot(p.x - this.x, p.z - this.z);
    if (d < 5 || this.in) { // over the shore, and down into it
      this.in = true;
      const k = Math.min(1, dt * 1.4);
      this.x += (S.x - this.x) * k; this.z += (S.z - this.z) * k; this.y += (S.y + 0.5 - seaY() - this.y) * k;
      if (Math.hypot(S.x - this.x, S.z - this.z) < 1) { this.phase = 'there'; this.in = false; this.sound(1); }
      return;
    }
    const v = clamp((LOST - me) / (LOST - AHEAD), 0, 1) * (9 + p.speed * 1.15);
    this.waits = !v;
    if (!v && !(this.called > this.t)) { this.called = this.t + 9; this.sound(1); } // (waiting: it calls now and then)
    let ux = dx / d, uz = dz / d;
    const s = sdfWorld(this.x, this.z);
    if (s < 32 && !clear(this.x, this.z, S.ox, S.oz, d)) {
      const gx = sdfWorld(this.x + 2, this.z) - sdfWorld(this.x - 2, this.z), gz = sdfWorld(this.x, this.z + 2) - sdfWorld(this.x, this.z - 2), l = Math.hypot(gx, gz) || 1, k = clamp((32 - s) / 14, 0, 1.6);
      // out from the land, and along it whichever way is nearer
      const side = Math.sign((gz / l) * ux - (gx / l) * uz) || 1;
      ux += (gx / l) * k + (gz / l) * side * k * 0.8; uz += (gz / l) * k - (gx / l) * side * k * 0.8;
      const n = Math.hypot(ux, uz) || 1; ux /= n; uz /= n;
    }
    this.x += ux * v * dt; this.z += uz * v * dt;
    this.y += (2.4 - this.y) * Math.min(1, dt);
  }

  get atStop() { const p = this.g.player, S = this.stop; return Math.hypot(p.x - S.x, p.z - S.z) < NEAR; }

  press() {
    const p = this.g.player;
    if (this.phase === 'relic') return this.rise > 0.6 ? this._on() : undefined;
    if (this.phase === 'dig') return;
    if (this.phase === 'lead') return this.say('Follow it a while longer', 1400);
    if (!this.atStop) return this.say('Closer in: it went to ground by the shore', 1600);
    if (p.speed > 1.6) return this.say('Bring the boat to rest first', 1500);
    this.berth = { x: p.x, z: p.z, h: p.heading };
    p.vx = p.vz = 0;
    this.hold = true; this.look = null;
    this.phase = 'dig'; this.wait = DIG; this.spade = -1;
  }

  _found() {
    const R = this.last ? RELICS[RELICS.length - 1] : RELICS[Math.min(this.i, RELICS.length - 2)], b = new MeshBuilder(false);
    R.model(b);
    this.relic = new THREE.Mesh(b.build(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    this.relic.scale.setScalar(1.25);
    this.g.scene.add(this.relic);
    this.R = R; this.rise = 0; this.phase = 'relic';
    const eur = 40 + this.i * 15;
    this.eur += eur; this.pay(eur);
    if (this.last) { this.trophy(); this.g.audio.bells(7, 0.6); } else this.g.audio.chime(3); // (won here, the last of them dug up: not only if you say goodbye with E)
    this.say(`${R.name}. ${R.text}`, 9000);
  }

  /** the relic's aboard: the light goes on, or that was the last of it */
  _on() {
    free(this.relic, this.g); this.relic = null;
    this.hold = false;
    this.g.input.resetLever();
    this.g.rig.snap(this.g.player);
    if (this.last) { this.say(`The islands are dark again. The museum gave €${this.eur} for the things you found`, 5000); return this.finish(); }
    this.i++;
    this.phase = 'lead'; this.called = 0;
    this.sound(1);
  }

  get panel() {
    const p = this.g.player, n = this.place.stops.length, title = `Ghost light · ${this.i + (this.phase === 'relic' ? 1 : 0)} of ${n}`;
    if (this.phase === 'dig') return { title, big: 'Digging', sub: 'there’s something down there' };
    if (this.phase === 'relic') return { title, big: `+€${40 + this.i * 15}`, sub: 'for the museum' };
    const d = Math.hypot(this.x - p.x, this.z - p.z);
    return { title, sub: this.phase === 'there' ? (this.atStop ? 'press E to dig there' : 'bring the boat in to it') : undefined, big: this.phase === 'there' ? 'It’s gone to ground' : d > LOST - 8 ? 'It’s waiting' : 'Follow it', dist: d, bearing: wrap(Math.atan2(this.x - p.x, this.z - p.z) - p.heading) };
  }
  get hint() {
    if (this.phase === 'relic') return this.last ? '<kbd>E</kbd> leave them in peace' : '<kbd>E</kbd> take it aboard, and on';
    if (this.phase === 'there') return this.atStop ? '<kbd>E</kbd> dig here, where the light went down' : 'Bring the boat in to the shore by the light';
    return this.phase === 'lead' ? 'Follow the light  <kbd>T</kbd> let it go' : '';
  }
  get pose() { return [this.x, this.y, this.z, 0, 0, 0]; }

  camera(cam, dt) {
    // from the water's side, low over the shingle, the ruin dark behind
    const S = this.stop, l = Math.hypot(S.ox - S.x, S.oz - S.z), dx = (S.ox - S.x) / l, dz = (S.oz - S.z) / l, d = this.phase === 'relic' ? 3.7 : 5.2;
    this.aimCamera(cam, dt, [S.x + dx * d - dz * 1.2, S.y + 1.9, S.z + dz * d + dx * 1.2], [S.x, S.y + (this.phase === 'relic' ? 1.5 : 0.95), S.z], 2.2);
  }

  over() {
    free(this.light, this.g);
    if (this.relic) free(this.relic, this.g);
  }
}

/** is it open water all the way from (x, z) to (X, Z), d m off? */
function clear(x, z, X, Z, d) {
  for (let k = 8; k < d - 6; k += 8) if (sdfWorld(x + ((X - x) * k) / d, z + ((Z - z) * k) / d) < 8) return false;
  return true;
}

// ---------- the light ----------
let glowMap = null;
function ghost() {
  if (!glowMap) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), q = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.12, 'rgba(210,245,255,0.95)'); q.addColorStop(0.35, 'rgba(120,205,255,0.32)'); q.addColorStop(1, 'rgba(60,140,255,0)');
    x.fillStyle = q; x.fillRect(0, 0, 64, 64);
    glowMap = new THREE.CanvasTexture(c);
  }
  const root = new THREE.Group(), mat = (o) => new THREE.MeshBasicMaterial({ map: glowMap, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const S = (s, o) => { const q = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); q.scale.setScalar(s); q.userData.s = s; q.userData.shared = true; q.userData.o = o; root.add(q); return q; };
  S(5.5, 0.42); S(1.5, 0.3);
  for (let k = 0; k < 3; k++) S(0.9 - k * 0.2, 0.55 - k * 0.12); // (wisps, trailing round it)
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), mat(0.4)); // its shine on the water
  root.add(pool);
  const body = new THREE.Mesh(shape(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  root.add(body);
  root.userData = { pool, body, yaw: 0, x: 0, z: 0 };
  return root;
}
/** somebody, or what's left of them: head, shoulders, arms a little out, and a long coat that thins away to nothing before it
 *  gets to the ground (the colours only add light, so black isn't there at all). Its middle at the origin, facing +z */
function shape() {
  const b = new MeshBuilder(false), W = col('#ffffff');
  b.dome(0, 0, 0.88, 0.15, W, 9, 4, 1.1); b.cyl(0, 0, 0.74, 0.88, 0.1, 0.15, 9, W, { noTop: true }); b.cyl(0, 0, 0.6, 0.74, 0.13, 0.07, 9, W, { noTop: true });
  b.cyl(0, 0, 0.12, 0.6, 0.2, 0.27, 9, W); b.cyl(0, 0, -0.35, 0.12, 0.29, 0.2, 9, W); b.cyl(0, 0, -1.15, -0.35, 0.4, 0.29, 9, W, { noTop: true });
  for (const s of [-1, 1]) { b.rod([s * 0.25, 0.54, 0], [s * 0.36, 0.12, 0.05], 0.06, W); b.rod([s * 0.36, 0.12, 0.05], [s * 0.38, -0.25, 0.2], 0.05, W); }
  const g = b.build(), P = g.attributes.position, C = g.attributes.color;
  for (let i = 0; i < P.count; i++) { const k = clamp((P.getY(i) + 1.1) / 1.5, 0, 1) ** 1.4 * 0.2; C.setXYZ(i, 0.55 * k, 0.86 * k, k); }
  g.scale(1.25, 1.25, 1.25);
  return g;
}

/** look: which way it faces (null: the way it's going) */
function glimmer(L, x, y, z, t, lit, look = null) {
  const U = L.userData, dx = x - U.x, dz = z - U.z;
  if (look == null) look = Math.hypot(dx, dz) > 0.02 ? Math.atan2(dx, dz) : U.yaw;
  U.x = x; U.z = z; U.yaw += wrap(look - U.yaw) * 0.06;
  U.body.rotation.set(0.05 * Math.sin(t * 1.1), U.yaw, 0.06 * Math.sin(t * 0.8));
  U.body.scale.set(1 + 0.03 * Math.sin(t * 2.2), 1, 1 + 0.03 * Math.cos(t * 1.9));
  U.body.material.opacity = lit;
  L.position.set(x, y, z);
  const f = 0.86 + 0.14 * Math.sin(t * 7.1) * Math.sin(t * 3.3 + 1), q = L.children;
  for (let k = 0; k < 5; k++) { const s = q[k]; s.material.opacity = s.userData.o * lit * f; s.scale.setScalar(s.userData.s * (0.9 + 0.1 * f)); }
  for (let k = 2; k < 5; k++) { const a = t * (1.6 + k * 0.3) + k * 2.1; q[k].position.set(Math.cos(a) * 0.9, Math.sin(a * 1.3) * 0.5 + 0.2, Math.sin(a) * 0.9); }
  const pool = L.userData.pool;
  pool.position.y = Math.max(0.1, seaY() + 0.1) - y;
  pool.material.opacity = 0.42 * lit * f;
}

// ---------- what's in the ground (each about a metre across, middle at the origin) ----------
function lantern(b) {
  const B = col('#c79a45'), D = col('#7d5a26'), G = col('#ffe2a0');
  b.cyl(0, 0, -0.4, -0.3, 0.24, 0.22, 10, B); b.cyl(0, 0, -0.3, 0.12, 0.15, 0.15, 10, G);
  for (let k = 0; k < 5; k++) { const a = k * 1.2566; b.rod([Math.cos(a) * 0.19, -0.3, Math.sin(a) * 0.19], [Math.cos(a) * 0.19, 0.12, Math.sin(a) * 0.19], 0.014, D); }
  b.cyl(0, 0, 0.12, 0.3, 0.22, 0.06, 10, B); b.cyl(0, 0, 0.3, 0.36, 0.05, 0.05, 8, D);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * 3.1416, c = ((k + 1) / 8) * 3.1416; b.rod([Math.cos(a) * 0.2, 0.3 + Math.sin(a) * 0.25, 0], [Math.cos(c) * 0.2, 0.3 + Math.sin(c) * 0.25, 0], 0.015, D); }
}
function letters(b) {
  const T = col('#8f9aa0'), P = col('#efe3c4'), R = col('#b03038');
  b.box(-0.36, -0.28, -0.25, 0.36, 0, 0.25, T, { bottom: true });
  b.quad([-0.36, 0, -0.25], [0.36, 0, -0.25], [0.36, 0.42, -0.42], [-0.36, 0.42, -0.42], shade(T, 0.8), [0, 0.4, 1]);
  for (let k = 0; k < 4; k++) b.box(-0.28 + k * 0.02, 0.005 + k * 0.03, -0.18, 0.24 + k * 0.02, 0.03 + k * 0.03, 0.17, shade(P, 1 - k * 0.05));
  b.box(-0.02, 0.1, -0.19, 0.03, 0.135, 0.18, R);
}
function toyBoat(b) {
  const B = col('#3f7fc8'), W = col('#e9dcc0'), T = col('#8a5f38');
  for (const s of [-1, 1]) b.quad([0, -0.2, -0.42], [0, -0.2, 0.36], [s * 0.2, 0.02, 0.3], [s * 0.18, 0.02, -0.46], s > 0 ? B : shade(B, 0.8), [s, -0.4, 0]);
  b.tri([-0.2, 0.02, 0.3], [0.2, 0.02, 0.3], [0, 0.04, 0.58], T, [0, 1, 0]); b.tri([0, -0.2, 0.36], [0.2, 0.02, 0.3], [0, 0.04, 0.58], B, [1, 0, 1]); b.tri([0, -0.2, 0.36], [-0.2, 0.02, 0.3], [0, 0.04, 0.58], shade(B, 0.8), [-1, 0, 1]);
  b.quad([-0.18, 0.02, -0.46], [0.18, 0.02, -0.46], [0.2, 0.02, 0.3], [-0.2, 0.02, 0.3], T, [0, 1, 0]);
  b.rod([0, 0, 0.05], [0, 0.72, 0.05], 0.018, T); b.tri([0, 0.68, 0.04], [0, 0.12, 0.04], [0, 0.12, -0.42], W, [1, 0, 0]);
}
function bellRope(b) {
  const R = col('#c9ae78'), S = col('#9b2f35'), G = col('#ffd257');
  for (let k = 0; k < 14; k++) { const a = k * 0.55, y = 0.5 - k * 0.065; b.rod([Math.cos(a) * 0.05, y, Math.sin(a) * 0.05], [Math.cos(a + 0.55) * 0.05, y - 0.065, Math.sin(a + 0.55) * 0.05], 0.055, k > 4 && k < 9 ? S : R); }
  for (let k = 0; k < 7; k++) { const a = k * 0.9; b.rod([0, -0.4, 0], [Math.cos(a) * 0.12, -0.62, Math.sin(a) * 0.12], 0.018, R); }
  for (let k = 0; k < 12; k++) { const a = (k / 12) * 6.283, c = ((k + 1) / 12) * 6.283; b.rod([0.14 + Math.cos(a) * 0.1, -0.2 + Math.sin(a) * 0.1, 0.06], [0.14 + Math.cos(c) * 0.1, -0.2 + Math.sin(c) * 0.1, 0.06], 0.018, G); }
}
function oar(b) {
  const T = col('#a87a4a'), W = col('#d8c4a0');
  b.rod([-0.3, 0.75, 0], [0.12, -0.35, 0], 0.035, T); b.rod([-0.3, 0.75, 0], [-0.21, 0.52, 0], 0.024, W);
  b.quad([0.06, -0.32, 0.02], [0.2, -0.27, 0.02], [0.36, -0.78, 0.02], [0.2, -0.84, 0.02], T, [0, 0, 1]); b.quad([0.06, -0.32, -0.02], [0.2, -0.27, -0.02], [0.36, -0.78, -0.02], [0.2, -0.84, -0.02], shade(T, 0.8), [0, 0, -1]);
}
function stone(b) {
  const S = col('#cfc9ba'), D = col('#6a665c');
  b.box(-0.34, -0.5, -0.07, 0.34, 0.25, 0.07, S); b.cyl(0, 0, 0.25, 0.26, 0.01, 0.01, 3, S);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * 3.1416, c = ((k + 1) / 8) * 3.1416; for (const z of [-0.07, 0.07]) b.tri([0, 0.25, z], [Math.cos(a) * 0.34, 0.25 + Math.sin(a) * 0.3, z], [Math.cos(c) * 0.34, 0.25 + Math.sin(c) * 0.3, z], S, [0, 0, z]); b.quad([Math.cos(a) * 0.34, 0.25 + Math.sin(a) * 0.3, -0.07], [Math.cos(c) * 0.34, 0.25 + Math.sin(c) * 0.3, -0.07], [Math.cos(c) * 0.34, 0.25 + Math.sin(c) * 0.3, 0.07], [Math.cos(a) * 0.34, 0.25 + Math.sin(a) * 0.3, 0.07], shade(S, 0.8), [Math.cos(a), Math.sin(a), 0]); }
  for (const z of [-0.075, 0.075]) for (const [y, w] of [[0.2, 0.2], [0.05, 0.23], [-0.14, 0.13]]) b.quad([-w, y, z], [w, y, z], [w, y + 0.045, z], [-w, y + 0.045, z], D, [0, 0, z]);
  for (const [k, c] of ['#e8445a', '#f4e9d0', '#e8445a', '#f2c230'].entries()) { const x = -0.2 + k * 0.13; b.rod([x, -0.5, 0.16], [x + 0.03, -0.3, 0.2], 0.012, col('#4e7d3a')); b.dome(x + 0.03, 0.2, -0.32, 0.055, col(c), 7, 3, 1); }
}
