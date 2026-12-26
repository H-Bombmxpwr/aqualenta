// The glassworks: a furnace raft moored on the grand canal, and you on the bench with a gather of hot glass on the end of
// a blowpipe. Choose a colour and one to twist through it, then shape it as you like: W blows, S draws it out, A/D move
// the hot spot along it, Shift spins it so the lip opens. There's no clock and no wrong answer; what you make stands on
// the raft's shelf (the last eight, in every world).
//
// The glass is a turned shape: N radii from the neck, by the pipe, to the closed end, over a length L.
import * as THREE from 'three';
import { MeshBuilder, col, shade } from '../world/meshbuilder.js';
import { modelGondolier } from '../boats/models.js';
import { Attraction, deck, kept, toWorld, sdfWorld, clamp, free, seaY } from './game.js';

const N = 26, ROUND = 28, SHELF = 8;
const COLOURS = [
  ['clear', '#dcebee'], ['sea blue', '#2f7fe0'], ['turquoise', '#27b9b4'], ['emerald', '#2f9a5a'], ['amber', '#f0a52a'],
  ['ruby', '#d0243c'], ['violet', '#8a4fc8'], ['rose', '#f08fb0'], ['milk', '#f6f3ea'], ['jet', '#26242c'],
].map(([name, hex]) => ({ name, c: new THREE.Color(hex) }));
const PIPE = 1.35; // m: the bench height the pipe lies at, over the raft's deck

export class Glassblowing extends Attraction {
  static id = 'glassblowing';
  static kind = 'glassworks';
  static verb = 'Blow some glass at the furnace raft';
  static how = { goal: 'Any shape you like, in two colours of your own. It goes on the raft’s shelf, and its picture in your album.', keys: [
    ['A D', 'choose the colours; then move the hot spot along the glass'],
    ['E', 'take the colour; then finish the piece'],
    ['W', 'blow: it swells at the hot spot'],
    ['S', 'draw it out, longer and thinner'],
    ['Shift', 'spin it, to open the lip'],
  ] };

  static place(reg) {
    const s = reg.K.spots(reg)[1], [x, z] = toWorld(...s.g), [lx, lz] = toWorld(...s.look), l = Math.hypot(lx - x, lz - z), dx = (lx - x) / l, dz = (lz - z) / l;
    // the raft lies along the quay, its open side to the canal
    let sx = -dz, sz = dx, d = 0;
    while (d < 30 && sdfWorld(x + sx * d, z + sz * d) > 6.2) d += 0.4; // (outside whatever's moored along it)
    return { x, z, h: Math.atan2(dx, dz), rx: x + sx * d, rz: z + sz * d, yaw: Math.atan2(-sx, -sz) };
  }

  static solids(P) { return deck(P.rx, P.rz, P.yaw, 8.4, 4.6); }

  static scenery(g, place) {
    const root = new THREE.Group(), { mesh, fire } = raft(g), shelf = new THREE.Group();
    root.add(mesh, fire, shelf);
    root.position.set(place.rx, 0, place.rz);
    root.rotation.y = place.yaw;
    g.scene.add(root);
    const S = {
      root,
      /** the pieces you've kept, in a row on the shelf */
      stock() {
        for (const c of [...shelf.children]) free(c, g);
        (kept.get('glassblowing')?.pieces || []).forEach((q, i) => {
          const m = glassMesh();
          turn(m, q.p.map((v) => v / 100), q.L / 100, q.a, q.b, 0);
          m.scale.setScalar(0.62);
          m.position.set(-2.4 + i * 0.68, 2.02 + (q.L / 100) * 0.62, -1.62);
          shelf.add(m);
        });
      },
      update(dt) {
        root.position.y = seaY() + 0.02 * Math.sin(performance.now() / 1100);
        fire.material.color.setRGB(1, 0.5 + 0.1 * Math.sin(performance.now() / 90) * Math.sin(performance.now() / 217), 0.14);
      },
      dispose() { free(root, g); },
    };
    S.stock();
    return S;
  }

  /** you at the bench, for the others: a glassblower turning a pipe with a glowing gather on it */
  static prop(g) {
    const b = new MeshBuilder(false), root = new THREE.Group();
    modelGondolier(b);
    b.rod([-1.3, 1.3, 0.55], [0.5, 1.3, 0.55], 0.02, col('#55504a'));
    const blob = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), new THREE.MeshBasicMaterial({ color: 0xff8a34 }));
    blob.position.set(0.7, 1.3, 0.55); blob.scale.x = 1.4;
    root.add(new THREE.Mesh(b.build(), g.boatMat), blob);
    return root;
  }
  static heard(g, n, at) { if (n === 1) g.audio.whoosh(at); }

  constructor(g, place, scenery) {
    super(g, place);
    this.S = scenery;
    this.glass = glassMesh();
    const b = new MeshBuilder(false);
    b.rod([-1.5, 0, 0], [0.02, 0, 0], 0.022, col('#6d6860'));
    b.rod([-1.5, 0, 0], [-1.15, 0, 0], 0.034, col('#8a6a48'));
    this.pipe = new THREE.Mesh(b.build(), g.boatMat);
    // the hot spot's marker: a small gold ring round the glass
    this.spot = new THREE.Mesh(new THREE.TorusGeometry(1, 0.03, 6, 40).rotateY(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb52e }));
    this.rig = new THREE.Group();
    this.rig.position.set(-0.45, PIPE + 0.35, 0.75);
    this.rig.add(this.glass, this.pipe, this.spot);
    scenery.root.add(this.rig);
    this.a = 1; this.b = 0;
    this._gather();
  }

  _gather() {
    this.phase = 'colour'; // then 'twist', 'shape', 'done'
    this.p = Array.from({ length: N }, (_, i) => { const q = i / (N - 1); return 0.045 + 0.13 * Math.sin(Math.PI * (0.12 + 0.62 * q)) ** 0.7 * Math.min(1, q * 5); });
    this.L = 0.42;
    this.c = 0.55; // the hot spot, 0 neck .. 1 end
    this.spin = 0; this.heat = 0;
    this.made = null;
  }

  start() { this.say('A gather of hot glass is on your pipe. Three steps: its colour, a twist of another, then its shape'); }

  get panel() {
    if (this.phase === 'colour') return { title: 'Glassblowing', big: cap(COLOURS[this.a].name), sub: 'Step 1 of 3: the colour of the glass' };
    if (this.phase === 'twist') return { title: 'Glassblowing', big: this.b === this.a ? 'No twist' : cap(COLOURS[this.b].name), sub: 'Step 2 of 3: a second colour, twisted through it' };
    if (this.phase === 'done') return { title: 'Glassblowing', big: cap(shapeName(this.p, this.L)), sub: 'on the shelf, and in your album' };
    return { title: 'Glassblowing', big: cap(shapeName(this.p, this.L)), sub: `Step 3 of 3: its shape · ${Math.round(this.L * 100)} cm long · ${Math.round(Math.max(...this.p) * 200)} cm across` };
  }
  get hint() {
    if (this.phase === 'shape') return '<kbd>W</kbd> blow  <kbd>S</kbd> draw out  <kbd>A</kbd> <kbd>D</kbd> move the hot spot  <kbd>Shift</kbd> spin the lip open  <kbd>E</kbd> finish it';
    if (this.phase === 'done') return '<kbd>E</kbd> blow another  <kbd>T</kbd> back to your boat';
    return '<kbd>A</kbd> <kbd>D</kbd> choose  <kbd>E</kbd> take it';
  }
  get pose() { const y = this.place.yaw; return [this.place.rx + Math.sin(y) * 0.1, 0.55, this.place.rz + Math.cos(y) * 0.1, y, 0, 0]; }

  press() {
    if (this.phase === 'colour') { this.phase = 'twist'; this.b = this.a; this.g.audio.chime(1); }
    else if (this.phase === 'twist') { this.phase = 'shape'; this.g.audio.chime(2); this.say('Now shape it. Blow where the gold ring is, draw it out, spin the lip open'); }
    else if (this.phase === 'shape') this._finish();
    else this._gather();
  }

  update(dt, k) {
    if (this.phase === 'colour' || this.phase === 'twist') {
      const s = this.steps(dt, 0, k);
      if (s) {
        const key = this.phase === 'colour' ? 'a' : 'b';
        this[key] = (this[key] + s + COLOURS.length * 8) % COLOURS.length;
        if (key === 'a') this.b = this.a;
        this.g.audio.beep(500 + this[key] * 30, 0.05);
      }
    } else if (this.phase === 'shape') this._shape(dt, k);
    this.spin += dt * (this.phase === 'done' ? 0.5 : k.shift ? 9 : 2.6);
    this._draw(dt);
  }

  _shape(dt, k) {
    this.c = clamp(this.c + k.side * dt * 0.55, 0, 1);
    const p = this.p, blow = Math.max(0, k.up), pull = Math.max(0, -k.up);
    if (blow > 0.1 && (this.puff = (this.puff || 0) - dt) < 0) { this.puff = 1.1; this.sound(1); }
    this.L = clamp(this.L + pull * dt * 0.16, 0.3, 1.25);
    for (let i = 0; i < N; i++) {
      const q = i / (N - 1), near = Math.exp(-(((q - this.c) / 0.23) ** 2));
      p[i] += blow * near * dt * 0.17 / (1 + p[i] * 2.5); // blown out where it's hottest
      p[i] -= pull * near * dt * 0.1 * (p[i] - 0.035) * 6; // necked down as it's drawn
      if (k.shift) p[i] += dt * 0.16 * Math.max(0, 1 - q / 0.3) ** 1.3 * (0.4 + p[i]); // spun: the lip flies out
    }
    // the glass evens itself out a little as it moves, and never tears or leaves the bench
    if (blow || pull || k.shift) for (let n = 0; n < 4; n++) for (let i = 1; i < N - 1; i++) p[i] += ((p[i - 1] + p[i + 1]) / 2 - p[i]) * Math.min(1, dt * 7);
    for (let i = 0; i < N; i++) p[i] = clamp(p[i], 0.03, 0.55);
  }

  _draw(dt) {
    this.heat += ((this.phase === 'shape' ? 0.6 + 0.15 * Math.sin(this.t * 1.7) : 0) - this.heat) * Math.min(1, dt * 3);
    const G = this.glass, done = this.phase === 'done';
    turn(G, this.p, this.L, this.a, this.b, this.heat, this.c);
    G.rotation.set(0, 0, done ? 0 : Math.PI / 2); // (on the pipe it lies along it, neck to the pipe)
    G.children[0].rotation.y = this.spin;
    this.pipe.visible = !done;
    this.pipe.rotation.x = this.spin;
    G.position.set(done ? 0.45 : 0, done ? this.L - 0.67 : 0, 0);
    const S = this.spot;
    S.visible = this.phase === 'shape';
    const i = this.c * (N - 1), i0 = Math.floor(i), r = this.p[i0] + (this.p[Math.min(N - 1, i0 + 1)] - this.p[i0]) * (i - i0);
    S.position.x = this.c * this.L;
    S.scale.set(1, r * bulge(this.c) + 0.05, r * bulge(this.c) + 0.05);
  }

  _finish() {
    this.phase = 'done';
    const name = shapeName(this.p, this.L), was = kept.get('glassblowing')?.pieces || [], a = COLOURS[this.a].name, b = COLOURS[this.b].name;
    this.made = { p: this.p.map((v) => Math.round(v * 100)), L: Math.round(this.L * 100), a: this.a, b: this.b, name: `${a === b ? '' : `${b}-twisted `}${a} ${name}` };
    kept.set('glassblowing', { pieces: [...was, this.made].slice(-SHELF) });
    this.S.stock();
    this.trophy();
    this._picture();
    this.g.audio.fanfare(true);
    this.say(`${cap(article(this.made.name))}, all your own work. It’s on the raft’s shelf, and its picture’s in your album`, 4500);
  }

  /** the finished piece's portrait, for the album: stood up on the bench, cooled to its own colours */
  _picture() {
    const was = this.heat, cam = new THREE.PerspectiveCamera(38, this.g.camera.aspect, 0.1, 3000), G = this.glass;
    this.heat = 0;
    this._draw(0);
    this.S.root.updateMatrixWorld(true);
    const at = G.localToWorld(new THREE.Vector3(0, -this.L / 2, 0)), c = Math.cos(this.place.yaw), s = Math.sin(this.place.yaw), d = 0.9 + this.L * 1.5;
    cam.position.set(at.x - 0.35 * c + d * s, at.y + 0.28, at.z + 0.35 * s + d * c);
    cam.lookAt(at);
    this.g.photograph(cap(this.made.name), cam);
    this.g.ui.flash();
    this.heat = was;
  }

  over() { free(this.rig, this.g); }

  camera(cam, dt) {
    const { rx, rz, yaw } = this.place, c = Math.cos(yaw), s = Math.sin(yaw), y = seaY() + 0.5;
    const at = (u, v) => [rx + u * c + v * s, rz - u * s + v * c];
    const [ex, ez] = at(0.25, 2.9), [ax, az] = at(-0.05, 0.4);
    this.aimCamera(cam, dt, [ex, y + 2.05, ez], [ax, y + 1.55, az], 3);
  }
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);
const article = (s) => `${/^[aeiou]/.test(s) ? 'an' : 'a'} ${s}`;

/** what the shape you've blown would be called */
export function shapeName(p, L) {
  const R = Math.max(...p), lip = p[0], at = p.indexOf(R) / (N - 1);
  let waist = R;
  for (let i = 3; i < N - 3; i++) if (Math.max(...p.slice(0, i)) > p[i] * 1.7 && Math.max(...p.slice(i)) > p[i] * 1.7) waist = Math.min(waist, p[i]);
  if (R < 0.12) return 'glass rod';
  if (waist < R * 0.5) return lip > R * 0.6 ? 'goblet' : 'gourd';
  if (lip > R * 0.75) return L < R * 1.7 ? 'bowl' : L > R * 4 ? 'flute' : 'tumbler';
  if (lip < R * 0.4) return L > R * 3.2 ? 'bottle' : L < R * 2.3 ? 'bauble' : at > 0.6 ? 'carafe' : 'flask';
  return L > R * 2.4 ? 'vase' : 'jar';
}

/** how far the end closes in: round, at the last of it */
const bulge = (q) => (q < 0.86 ? 1 : Math.sqrt(Math.max(0, 1 - ((q - 0.86) / 0.14) ** 2)));

/** a glass, drawn neck up, hanging down from its origin; its skin is on a child, to turn */
function glassMesh() {
  const geo = new THREE.BufferGeometry(), n = N * (ROUND + 1), idx = [];
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  for (let i = 0; i < N - 1; i++) for (let k = 0; k < ROUND; k++) { const a = i * (ROUND + 1) + k, b = a + ROUND + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  geo.setIndex(idx);
  const mat = new THREE.MeshPhongMaterial({ vertexColors: true, transparent: true, opacity: 0.86, shininess: 140, specular: 0xffffff, side: THREE.DoubleSide });
  // under the roof it's mostly the furnace that lights it, as it does the raft: the colour you chose at any hour, and in
  // its picture, not whatever the sky makes of it
  mat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * 0.62; diffuseColor.rgb *= 0.4;'); };
  const skin = new THREE.Mesh(geo, mat);
  const root = new THREE.Group();
  root.add(skin);
  return root;
}

const Q = new THREE.Color(), HOT = new THREE.Color('#ff7a1e');
/** give a glass its shape and its colours: a through it, b in a twist round it, and glowing by its hot spot (at: 0 .. 1
 *  along it) by heat, 0 .. 1. Only there: a glow all over made every colour look like another */
function turn(root, p, L, a, b, heat, at = 0) {
  const m = root.children[0], P = m.geometry.attributes.position, C = m.geometry.attributes.color, ca = COLOURS[a].c, cb = COLOURS[b].c;
  for (let i = 0; i < N; i++) {
    const q = i / (N - 1), r = p[i] * bulge(q), glow = heat * Math.exp(-(((q - at) / 0.12) ** 2));
    for (let k = 0; k <= ROUND; k++) {
      const th = (k / ROUND) * Math.PI * 2, j = i * (ROUND + 1) + k;
      P.setXYZ(j, Math.cos(th) * r, -q * L, Math.sin(th) * r);
      const w = Math.sin(th * 4 + q * 9);
      Q.copy(ca);
      if (a !== b) Q.lerp(cb, clamp((w - 0.25) * 3, 0, 1));
      if (glow > 0.01) Q.lerp(HOT, glow);
      C.setXYZ(j, Q.r, Q.g, Q.b);
    }
  }
  P.needsUpdate = C.needsUpdate = true;
  m.geometry.computeVertexNormals();
  m.geometry.computeBoundingSphere();
}

/** the furnace raft, its open side toward +z: a tiled roof on posts, the brick furnace, the bench, the shelf behind */
function raft(g) {
  const o = new MeshBuilder(false), b = new MeshBuilder(false), f = new MeshBuilder(false);
  const T = col('#7a5a3a'), BR = col('#9c4a34'), TL = col('#b0573a'), ST = col('#d9cfba'), IR = col('#3a3632');
  o.box(-4.2, -0.35, -2.4, 4.2, 0.4, 2.2, shade(T, 0.6));
  for (let k = 0; k < 14; k++) b.box(-4.2 + k * 0.6, 0.4, -2.4, -3.62 + k * 0.6, 0.5, 2.2, k % 2 ? T : shade(T, 1.14));
  for (const x of [-4, 4]) for (const z of [-2.2, 1.6]) o.box(x - 0.09, 0.5, z - 0.09, x + 0.09, 3.3, z + 0.09, shade(T, 0.8));
  for (const s of [-1, 1]) o.quad([-4.6, 3.25, s * 2.3 - 0.3], [4.6, 3.25, s * 2.3 - 0.3], [4.6, 4.3, -0.3], [-4.6, 4.3, -0.3], TL, [0, 1, s]);
  o.quad([-4.6, 3.2, 2], [4.6, 3.2, 2], [4.6, 3.2, -2.6], [-4.6, 3.2, -2.6], shade(T, 0.55), [0, -1, 0]);
  b.box(-4, 0.5, -2.3, 4, 3.25, -2.18, ST); // the back wall
  // the furnace: a brick beehive with its glowing mouth, and a flue up through the roof
  b.cyl(2.9, -0.9, 0.5, 1.7, 1, 1, 12, BR, { noTop: true });
  b.dome(2.9, -0.9, 1.7, 1, shade(BR, 1.1), 12, 4, 0.85);
  o.cyl(2.9, -0.9, 2.4, 5.4, 0.32, 0.26, 8, shade(BR, 0.85)); o.cyl(2.9, -0.9, 5.4, 5.6, 0.36, 0.36, 8, IR);
  f.box(2.55, 1.15, 0.02, 3.25, 1.75, 0.14, col('#ffffff'));
  b.box(2.4, 1.02, 0, 3.4, 1.14, 0.3, IR);
  // the bench with its two rails, the tools on it, a bucket
  for (const x of [-1.75, 0.95]) { b.box(x - 0.06, 0.5, 0.4, x + 0.06, PIPE + 0.3, 1.1, T); }
  b.box(-1.75, 0.95, 0.4, 0.95, 1.02, 1.1, shade(T, 1.2));
  b.rod([-1.2, 1.06, 0.6], [-0.8, 1.06, 0.8], 0.02, IR); b.rod([-0.3, 1.06, 0.9], [0.3, 1.06, 0.75], 0.025, IR);
  b.cyl(1.5, 0.9, 0.5, 0.95, 0.2, 0.26, 10, IR);
  // the shelf for what's been made
  b.box(-2.9, 1.94, -2.18, 2.6, 2, -1.35, T, { bottom: true });
  for (const x of [-2.7, -0.2, 2.3]) b.rod([x, 1.4, -2.15], [x, 1.94, -1.45], 0.03, IR);
  // cullet by the furnace, heaps of broken colour
  for (const [i, c] of ['#3fb0e8', '#e8445a', '#5fd07a', '#f2c230', '#b06ae0'].entries()) b.cyl(-3.5 + (i % 2) * 0.5, -1.7 + i * 0.6, 0.5, 0.85, 0.3, 0.05, 5, col(c));
  const mesh = new THREE.Mesh(o.build(), g.boatMat), fire = new THREE.Mesh(f.build(), new THREE.MeshBasicMaterial({ color: 0xff8a24 }));
  mesh.castShadow = true;
  // under the roof it's the furnace that lights things, day and night: worked out here, face by face
  const geo = b.build(), P = geo.attributes.position, M = geo.attributes.normal, C = geo.attributes.color;
  for (let i = 0; i < P.count; i++) {
    const dx = 1.6 - P.getX(i), dy = 2.4 - P.getY(i), dz = 1.4 - P.getZ(i), d = Math.hypot(dx, dy, dz) || 1;
    const l = 0.42 + 0.95 * Math.max(0, (M.getX(i) * dx + M.getY(i) * dy + M.getZ(i) * dz) / d) / (1 + d * 0.09);
    C.setXYZ(i, C.getX(i) * l, C.getY(i) * l * 0.88, C.getZ(i) * l * 0.72);
  }
  mesh.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true })));
  return { mesh, fire };
}
