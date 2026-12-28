// Free-roam activities shown on the minimap:
//  - Water taxi: passengers wait at yellow TAXI stands. Pull up and stop to pick
//    one up, then deliver them to a stand across town before the clock runs out.
//  - Message bottles: drive through floating bottles to collect them.
//  - Postcard viewpoints: stop inside a floating ring to take a photo.
// Progress (earnings, bottles, postcards) is saved per world seed.
import * as THREE from 'three';
import { S, toGrid, toWorld, sdfWorld } from '../world/layout.js';
import { getSeed, seedToHex } from '../core/rng.js';
import { col } from '../world/meshbuilder.js';
import { figureGeo } from '../life/dockWorkers.js';
import { taxiStands, bottles, viewpoints, fruitStands } from './places.js';
import { Passenger } from './passengers.js';
import { TIDE } from '../environment/tide.js';

const FLOOD = 0.85; // acqua alta: the water’s over the quays
const FERRY_LINES = [
  'Madonna, the water’s up to my knees!', 'My shoes are ruined. Can you take me across?', 'I was only going for bread…',
  'The passerelle is just over there, but I can’t reach it!', 'Grazie, grazie: I’ve a train to catch, flood or no flood.',
  'My grandmother says this one’s worse than ’79.',
];

const STORE = 'acqua-lenta-collect-v1';
const OCCUPIED = 0.4; // share of taxi stands with someone waiting at any time
const NEAR_CELLS = 3; // activity range around the player (cells)
const MESSAGES = [
  'Meet me under the clock at dusk.', 'The best cicchetti are behind the fish market.', 'I left my heart on the third bridge.',
  'If found, the cat\'s name is Doge.', 'Row slowly. The city waits.', 'Grandma\'s risotto: more butter.',
  'Count the bells. There is always one more.', 'Tell Paolo I\'m sorry about the gondola.', 'Wish you were here.',
  'The lagoon keeps every secret.', 'Turn left at the laundry.', 'High water on Thursday. Bring boots.',
  'Whoever finds this: you owe me a coffee.', 'I was here first. — a seagull, probably', 'Day 3 on the island. The goat is winning.',
  'Do not trust the heron. It knows what it did.', 'Please return to sender. Sender is also lost.', 'The treasure is friendship. Also, under the second pier.',
  'Sorry for the handwriting. I was rowing.', 'Roses are red, canals are green, this is the worst poem you have ever seen.', 'If you can read this, the cork worked.',
  'Note to self: never race the vaporetto.', 'Ask the baker for the "special" bread. Wink twice.', 'I threw this in at sunset. Did you find it at sunrise?',
  'Help! I am trapped in a bottle factory. — Just kidding. Hello!', 'The fish here are smarter than they look.', 'Tomorrow I will learn to swim. Probably.',
  'Love letter, wrong bottle. Please ignore.', 'Shopping list: bread, lemons, a bigger boat.', 'You found it! Now throw it back for the next one.',
  'The moon was so bright last night I read this by it.', 'Dear future: are the gulls still in charge?', 'This bottle has travelled further than I ever will.',
  'Gondolier wanted. Must sing. Must not sing too much.', 'The third lamp post on the long quay hums a tune at night.', 'I hid a coin under the loose step. Leave one too.',
  'Message for Marco: the answer is yes. Ask again properly.', 'Whatever you are looking for, it is round the next corner.', 'Captain\'s log, day 12: still no captain.',
  'Do not drink the canal water. Trust me on this one.', 'The best sunsets are from the old breakwater.', 'Smile at the next boat you pass. It works.',
  'I named my oar Giorgio. Giorgio is gone. Have you seen Giorgio?', 'P.S. — there was never a first page.', 'Every bridge here has a name. Most of them are rude.',
  'Wrote this at the top of the bell tower. My legs hate me.', 'There is a lion that winks. Find it.', 'If you find this on a Tuesday, it is good luck.',
  'The ice-cream boat comes by at four. Be ready.', 'Who keeps tying knots in my mooring rope?', 'This is not a map. Or is it?',
  'Remember to look up once in a while.',
];

function load() {
  try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; }
}

export class Jobs {
  constructor(scene, hooks) {
    this.scene = scene;
    this.ui = hooks.ui;
    this.audio = hooks.audio;
    this.snap = hooks.snap; // (cb) => cb(dataUrl of the next frame drawn)
    this.onPhoto = hooks.onPhoto; // (img, name) => file it in the album
    this.cache = new Map(); // cell -> { stands, bottles, views }
    this.meshes = new Map(); // id -> object3d
    this.markers = [];
    this.t = 0;
    this.taxi = null; // active fare
    this.cooldown = new Map(); // stand id -> time until a new passenger appears
    this.occ = new Map(); // stand id -> { on, until }: is anyone waiting there at all

    const bottleB = new THREE.Group();
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.55, 8), new THREE.MeshLambertMaterial({ color: 0x3f8f5a, transparent: true, opacity: 0.85 }));
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 0.22, 8), glass.material);
    neck.position.y = 0.38;
    const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 6), new THREE.MeshLambertMaterial({ color: 0xb08a5a }));
    cork.position.y = 0.52;
    const paper = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.3, 0.02), new THREE.MeshLambertMaterial({ color: 0xf4ecd8 }));
    bottleB.add(glass, neck, cork, paper);
    bottleB.rotation.z = Math.PI / 2.3;
    this.bottleProto = bottleB;
    this.sparkMat = new THREE.SpriteMaterial({ color: 0xbfffd0, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending });

    // viewpoint ring + post with a little camera sign
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4, 0.22, 6, 32), new THREE.MeshLambertMaterial({ color: 0xff8a3a, emissive: 0x401800 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.12;
    const vp = new THREE.Group();
    vp.add(ring);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.4, 6), new THREE.MeshLambertMaterial({ color: 0xf4f1ea }));
    post.position.set(4, 1.1, 0);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.12), new THREE.MeshLambertMaterial({ color: 0x2b2b2b }));
    sign.position.set(4, 2.4, 0);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.14, 10), new THREE.MeshLambertMaterial({ color: 0xffd27a, emissive: 0x553300 }));
    lens.rotation.x = Math.PI / 2;
    lens.position.set(4, 2.4, 0.1);
    vp.add(post, sign, lens);
    this.viewProto = vp;

    // passenger waiting on the quay with a floating yellow marker
    this.paxGeo = figureGeo(col('#f2c230'), col('#e9c4a3'), false);
    this.paxMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.markGeo = new THREE.OctahedronGeometry(0.35);
    this.markMat = new THREE.MeshBasicMaterial({ color: 0xffd24a });
    this.ferryMat = new THREE.MeshBasicMaterial({ color: 0xff6fb5 });

    // destination beam
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.4, 70, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
    );
    this.beam.visible = false;
    scene.add(this.beam);

    this._loadProgress();
  }

  _key() {
    return seedToHex(getSeed());
  }

  _loadProgress() {
    const all = load();
    this.earned = all.earned || 0;
    this.fares = all.fares || 0;
    this.deliveries = all.deliveries || 0;
    const mine = all[this._key()] || {};
    this.got = new Set([...(mine.b || []), ...(mine.v || [])]);
  }

  _save() {
    const all = load();
    all.earned = this.earned;
    all.fares = this.fares;
    all.deliveries = this.deliveries || 0;
    all[this._key()] = { b: [...this.got].filter((i) => i[0] === 'b'), v: [...this.got].filter((i) => i[0] === 'v') };
    try { localStorage.setItem(STORE, JSON.stringify(all)); } catch { /* ignore */ }
  }

  get stats() {
    const b = [...this.got].filter((i) => i[0] === 'b').length;
    const v = [...this.got].filter((i) => i[0] === 'v').length;
    return { earned: this.earned, fares: this.fares, deliveries: this.deliveries || 0, bottles: b, postcards: v };
  }

  reset() {
    this.cancelTaxi(null);
    for (const m of this.meshes.values()) this.scene.remove(m);
    this.meshes.clear();
    this.cache.clear();
    this.cooldown.clear();
    this.occ.clear();
    this._loadProgress();
  }

  _cell(ci, cj) {
    const k = `${ci},${cj}`;
    let c = this.cache.get(k);
    if (!c) {
      c = { stands: taxiStands(ci, cj), bottles: bottles(ci, cj), views: viewpoints(ci, cj), fruit: fruitStands(ci, cj) };
      if (this.cache.size > 3000) this.cache.clear();
      this.cache.set(k, c);
    }
    return c;
  }

  _around(x, z, R, fn) {
    const [gx, gz] = toGrid(x, z);
    const ci = Math.floor(gx / S), cj = Math.floor(gz / S);
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) fn(this._cell(ci + a, cj + b));
  }

  /** hide the in-world markers (rings, icons, bottles, beams) for a photo; returns a function that puts them back */
  hideMarkers() {
    const was = [];
    for (const m of this.meshes.values()) { was.push([m, m.visible]); m.visible = false; }
    was.push([this.beam, this.beam.visible]);
    this.beam.visible = false;
    return () => { for (const [m, v] of was) m.visible = v; };
  }

  _show(id, make) {
    let m = this.meshes.get(id);
    if (!m) {
      m = make();
      this.scene.add(m);
      this.meshes.set(id, m);
    }
    m.userData.seen = true;
    return m;
  }

  /** returns a prompt for the UI, or null */
  update(dt, player, enabled) {
    this.t += dt;
    for (const [id, t] of this.cooldown) { if (t - dt <= 0) this.cooldown.delete(id); else this.cooldown.set(id, t - dt); }
    for (const m of this.meshes.values()) m.userData.seen = false;
    this.markers.length = 0;
    let prompt = null;
    const px = player.x, pz = player.z;
    const reach = player.beam * 0.5 + 1.6;
    const afloat = !((player.lift || 0) > 2); // flying (or ashore): nothing to pick up off the water

    this._around(px, pz, NEAR_CELLS, (c) => {
      // bottles
      for (const b of c.bottles) {
        if (this.got.has(b.id)) continue;
        this.markers.push({ x: b.x, z: b.z, kind: 'bottle' });
        const d = Math.hypot(b.x - px, b.z - pz);
        if (d > 160) continue;
        const m = this._show(b.id, () => {
          const g = this.bottleProto.clone();
          const sp = new THREE.Sprite(this.sparkMat);
          sp.scale.setScalar(1.6);
          sp.position.y = 0.4;
          const grp = new THREE.Group();
          grp.add(g, sp);
          grp.position.set(b.x, 0, b.z);
          return grp;
        });
        m.position.y = TIDE.h + 0.06 + Math.sin(this.t * 2 + b.x) * 0.06;
        m.rotation.y = this.t * 0.4 + b.z;
        m.children[1].material.opacity = 0.4 + 0.4 * Math.sin(this.t * 5 + b.x);
        if (enabled && afloat && d < reach) this._collectBottle(b);
      }
      // viewpoints
      for (const v of c.views) {
        if (this.got.has(v.id)) continue;
        this.markers.push({ x: v.x, z: v.z, kind: 'view' });
        const d = Math.hypot(v.x - px, v.z - pz);
        if (d > 220) continue;
        const m = this._show(v.id, () => {
          const g = this.viewProto.clone();
          g.position.set(v.x, 0, v.z);
          return g;
        });
        m.position.y = Math.sin(this.t * 1.5 + v.x) * 0.05;
        if (!enabled) continue;
        if (d < 4 - 0.3) {
          if (player.speed < 1) {
            v.hold = (v.hold || 0) + dt;
            prompt = 'Hold still…';
            if (v.hold > 0.8) this._photo(v);
          } else prompt = 'Viewpoint: slow to a stop for a postcard';
        } else {
          v.hold = 0;
          if (d < 30 && !prompt) prompt = 'Postcard viewpoint: stop inside the ring';
        }
      }
      // taxi stands with waiting passengers (in acqua alta: people stranded on the flooded quays)
      const flood = TIDE.h > FLOOD;
      for (const st of c.stands) {
        const d = Math.hypot(st.quay[0] - px, st.quay[1] - pz);
        const waiting = !this.taxi && !this.cooldown.has(st.id) && this._occupied(st.id, d);
        const isDest = this.taxi && this.taxi.dest.id === st.id;
        if (waiting) this.markers.push({ x: st.water[0], z: st.water[1], kind: flood ? 'ferry' : 'taxi' });
        if (waiting && d < 180) {
          const m = this._show(`p${st.id}`, () => {
            const g = new THREE.Group();
            const fig = new THREE.Mesh(this.paxGeo, this.paxMat);
            fig.castShadow = true;
            const mk = new THREE.Mesh(this.markGeo, this.markMat);
            mk.position.y = 2.4;
            g.add(fig, mk);
            g.position.set(st.quay[0], 0.8, st.quay[1]);
            g.rotation.y = Math.atan2(st.water[0] - st.quay[0], st.water[1] - st.quay[1]);
            return g;
          });
          m.children[1].rotation.y = this.t * 2;
          m.children[1].position.y = 2.4 + Math.sin(this.t * 3) * 0.12;
          m.children[1].material = flood ? this.ferryMat : this.markMat;
          // ankle-deep in the flood, waving
          m.position.y = flood ? Math.max(0.8, TIDE.h - 0.25) : 0.8;
          m.children[0].rotation.z = flood ? Math.sin(this.t * 6) * 0.12 : 0;
          const dw = Math.hypot(st.water[0] - px, st.water[1] - pz);
          if (enabled) {
            if (dw < 6 + player.beam * 0.5 && player.speed < 1.3 && !(player.lift > 1)) (flood ? this._pickupFerry(st, player) : this._pickup(st, player));
            else if (dw < 30 && !prompt) prompt = flood ? 'Stranded in the acqua alta! Pull up by them and stop' : 'Taxi! Pull up next to the passenger and stop';
          }
        }
        if (isDest) this.taxi.destNear = true;
      }
    });
    // hide meshes that are out of range or collected
    for (const [id, m] of this.meshes) {
      if (!m.userData.seen) {
        this.scene.remove(m);
        this.meshes.delete(id);
      }
    }

    if (this.cargoRun) prompt = this._cargoUpdate(player) || prompt;

    // active fare
    if (this.taxi) {
      const f = this.taxi;
      if (f.time != null) f.time -= dt;
      const P = f.pax;
      if (P) {
        const say = P.tick(dt, player.speed, player.vTop || 10);
        if (say) this._say(P, say);
      }
      const dx = f.dest.water[0] - px, dz = f.dest.water[1] - pz;
      const d = Math.hypot(dx, dz);
      this.markers.push({ x: f.dest.water[0], z: f.dest.water[1], kind: 'dest' });
      this.beam.visible = true;
      this.beam.position.set(f.dest.water[0], 35, f.dest.water[1]);
      this.beam.material.opacity = 0.16 + 0.07 * Math.sin(this.t * 3);
      this.ui.jobUpdate({
        title: f.kind === 'emergency' ? `Emergency: ${f.dest.name}` : f.kind === 'ferry' ? `Ferry to the passerelle, ${f.dest.name}` : `Taxi to ${f.dest.name}`,
        time: f.time, dist: d, bearing: Math.atan2(dx, dz) - player.heading, at: f.dest.water,
        sub: f.kind === 'emergency' ? (f.time > 0 ? `€${Math.round(f.fare * (player.spec.fareMult || 1))} + a bonus for speed; half once the clock runs out` : `Late: get there anyway, for half (€${this._fee(f, player)})`)
          : P ? P.sub(f.time == null || f.time > 0 ? `Fare €${Math.round(f.fare * (player.spec.fareMult || 1))} + tip if on time` : 'Late: no tip')
            : f.time > 0 ? `Fare €${Math.round(f.fare * (player.spec.fareMult || 1))} + tip if on time` : `Late: fare €${f.fare}, no tip`,
      });
      if (d < 7 + player.beam * 0.5 && player.speed < 1.5 && !(player.lift > 1)) this._dropoff(player);
      else if (d < 40) prompt = `Pull up at ${f.dest.name} and stop`;
    } else if (!this.cargoRun) {
      this.beam.visible = false;
    }
    return prompt;
  }

  _collectBottle(b) {
    this.got.add(b.id);
    this._save();
    this.audio.chime(3);
    // now and then the message is a clue to a lion
    if (this.onBottle && this.onBottle(b)) return;
    const msg = MESSAGES[Math.floor(Math.abs(Math.sin(b.x * 12.9 + b.z * 78.2)) * MESSAGES.length)];
    this.ui.toast(`Message in a bottle: “${msg}”`, 4200);
  }

  _photo(v) {
    this.got.add(v.id);
    this._save();
    this.ui.flash();
    this.audio.beep(1400, 0.06);
    // show the shot itself, as a postcard
    const n = this.stats.postcards;
    if (this.snap) this.snap((img) => { this.ui.showPhoto(img, v.name, n); if (this.onPhoto) this.onPhoto(img, v.name); });
    else this.ui.toast(`Postcard: ${v.name}`, 3200);
  }

  /**
   * Is somebody waiting at this stand? Most stands are empty most of the time:
   * each one flips between empty and occupied every minute or few, and only
   * while the player is out of sight of it (nobody vanishes or appears in view).
   */
  _occupied(id, d) {
    if (this.everyStand) return true; // (the first voyage's looking for one: ui/tutorial.js)
    let o = this.occ.get(id);
    if (!o) {
      if (this.occ.size > 600) this.occ.clear();
      o = { on: Math.random() < OCCUPIED, until: this.t + 30 + Math.random() * 150 };
      this.occ.set(id, o);
    }
    if (this.t > o.until && d > 140) {
      o.on = Math.random() < OCCUPIED;
      o.until = this.t + (o.on ? 120 + Math.random() * 120 : 90 + Math.random() * 150);
    }
    return o.on;
  }

  _pickup(st, player) {
    if (!this._book(st, player, 'taxi')) return;
    this.cooldown.set(st.id, 120);
    // who it is and what they want
    const P = new Passenger();
    const f = this.taxi;
    f.pax = P;
    f.expected = f.time;
    if (P.timeMult == null) f.time = null;
    else f.time = f.total = Math.round(f.time * P.timeMult);
    this.ui.toast(`${P.name}: “${f.dest.name}, please. ${P.hello}”`, 4200);
  }

  // acqua alta: someone stranded on a flooded quay, ferried to the raised
  // walkway (the passerelle) at another stand; no hurry, but it pays well
  _pickupFerry(st, player) {
    if (!this._book(st, player, 'ferry')) return;
    this.cooldown.set(st.id, 120);
    const f = this.taxi;
    f.time = f.total = Math.round(f.dist * 2.7 / 10 + 55);
    const who = FERRY_LINES[Math.floor(Math.random() * FERRY_LINES.length)];
    this.ui.toast(`“${who}” To the passerelle at ${f.dest.name}`, 4200);
    this.ferries = (this.ferries || 0) + 1;
  }

  // a fare from `from` to a stand 250-900 m away (computed from the seed, built or not).
  // kind: taxi, or emergency (the ambulance: a bigger fee, half of it if you're late)
  _book(from, player, kind) {
    const cands = [];
    this._around(from.quay[0], from.quay[1], 12, (c) => {
      for (const s of c.stands) {
        if (s.id === from.id) continue;
        const d = Math.hypot(s.quay[0] - from.quay[0], s.quay[1] - from.quay[1]);
        const [lo, hi] = kind === 'emergency' ? [350, 900] : kind === 'ferry' ? [150, 600] : [250, 900];
        if (d > lo && d < hi) cands.push([d, s]);
      }
    });
    if (!cands.length) return false;
    const [dist, dest] = cands[Math.floor(Math.abs(Math.sin(from.quay[0] * 3.1 + this.t)) * cands.length) % cands.length];
    const emergency = kind === 'emergency';
    const time = emergency ? Math.round(dist * 2.4 / 10 + 40) : Math.round(dist * 1.75 / 10 + 25);
    this.taxi = { kind, from, dest, dist, time, total: time, fare: emergency ? Math.round(18 + dist / 22) : kind === 'ferry' ? Math.round(12 + dist / 22) : Math.round(6 + dist / 40) };
    player.setPassenger(true);
    this.audio.chime(1);
    this.ui.jobShow();
    return true;
  }

  /** radio work booked from wherever the boat is (the taxi's and ambulance's quirks) */
  dispatch(player, kind) {
    if (this.taxi) return false;
    if (!this._book({ id: 'radio', quay: [player.x, player.z], water: [player.x, player.z] }, player, kind)) return false;
    const d = this.taxi.dest.name;
    this.ui.toast(kind === 'emergency' ? `Emergency! Get the patient to the hospital stand at ${d}` : `Radio fare: “Pick-up done, ${d} please!”`, 3000);
    return true;
  }

  /** nearest taxi stand whose water spot is within r m, or null */
  /** the nearest fruit stand to (x, z), out to about 1 km: { ...stand, d } or null */
  nearFruit(x, z) {
    let best = null, bd = Infinity;
    for (let R = 2; R <= 14 && !best; R += 4) {
      this._around(x, z, R, (c) => {
        for (const st of c.fruit) {
          const d = Math.hypot(st.water[0] - x, st.water[1] - z);
          if (d < bd) { bd = d; best = st; }
        }
      });
    }
    return best && { ...best, d: bd };
  }

  nearStand(x, z, r) {
    let best = null, bd = r;
    this._around(x, z, 1, (c) => {
      for (const st of c.stands) {
        const d = Math.hypot(st.water[0] - x, st.water[1] - z);
        if (d < bd) { bd = d; best = st; }
      }
    });
    return best;
  }

  /** pay for something (the cartographer's charts); false if there isn't enough */
  spend(eur) {
    if (this.earned < eur) return false;
    this.earned = Math.round((this.earned - eur) * 100) / 100;
    this._save();
    return true;
  }

  /** money from other work (vaporetto tickets) */
  earn(eur) {
    this.earned = Math.round((this.earned + eur) * 100) / 100;
    this._save();
  }

  _say(P, line) {
    this.ui.toast(`${P.name}: “${line}”`, 2600);
  }

  /** the boat knocked into something: a passenger may have a word to say */
  bump(s) {
    const P = this.taxi && this.taxi.pax;
    if (!P) return;
    const say = P.bump(s);
    if (say) this._say(P, say);
  }

  /** what a fare pays, tip aside: more in the taxi and the gondola (their quirks), and half for a patient brought in late */
  _fee(f, player) {
    return Math.round(f.fare * (player.spec.fareMult || 1) * (f.kind === 'emergency' && f.time <= 0 ? 0.5 : 1));
  }

  _dropoff(player) {
    const f = this.taxi;
    const mult = player.spec.fareMult || 1;
    const fare = this._fee(f, player);
    const onTime = f.time == null || f.time > 0;
    let tip = f.time == null ? 0 : f.time > 0 ? Math.round((2 + (f.time / f.total) * f.fare * 0.8) * mult) : 0;
    let line = null;
    if (f.pax) ({ tip, line } = f.pax.settle(tip, fare, onTime, f.expected));
    this.earned += fare + tip;
    f.paid = fare + tip; // (what those sailing with you get too: net/crew.js)
    this.fares++;
    this._save();
    this.taxi = null;
    this.cooldown.set(f.dest.id, 90); // no instant re-pickup at the drop-off stand
    player.setPassenger(false);
    this.ui.jobHide();
    this.audio.fanfare(tip > 0);
    if (this.onFare) setTimeout(() => this.onFare(player), 4800); // (a word from the passenger, after the thanks)
    if (f.kind === 'ferry') this.ui.toast(`Dry feet at last! “Grazie mille!” €${fare}${tip ? ` + €${tip}` : ''} (€${this.earned} earned)`, 3800);
    else if (f.kind === 'emergency') this.ui.toast(tip ? `Patient delivered in time! €${fare} + €${tip} bonus (€${this.earned} earned)` : `Patient delivered, but late: half pay, €${fare} (€${this.earned} earned)`, 3500);
    else if (f.pax) this.ui.toast(`${f.pax.name}: “${line}” · Fare €${fare}${tip ? ` + €${tip} tip` : ', no tip'} (€${this.earned} earned)`, 4500);
    else this.ui.toast(tip ? `Fare €${fare} + €${tip} tip! (€${this.earned} earned)` : `Fare €${fare}. A bit late, no tip. (€${this.earned} earned)`, 3500);
  }

  // ---- the topo's cargo run: after dumping its hold, off to the nearest loading dock ----
  /** start a run from the player to the nearest dock with a cargo boat moored at it (in loaded cells) */
  startCargoRun(player, world) {
    let best = null, bd = Infinity;
    world.near(player.x, player.z, 6, (d) => {
      for (const mb of d.moored) {
        if (mb.type !== 'topo') continue;
        const [x, z] = toWorld(mb.g[0], mb.g[1]);
        const dist = Math.hypot(x - player.x, z - player.z);
        if (dist < 40 || dist >= bd) continue;
        // pull up alongside the moored topo, on its canal side
        const [ax, az] = toWorld(mb.g[0] + mb.dir[0], mb.g[1] + mb.dir[1]);
        const l = Math.hypot(ax - x, az - z) || 1;
        let nx = -(az - z) / l, nz = (ax - x) / l;
        if (sdfWorld(x + nx * 4, z + nz * 4) < sdfWorld(x - nx * 4, z - nz * 4)) { nx = -nx; nz = -nz; }
        const off = 2.1 + 0.6 + player.beam * 0.5;
        best = { water: [x + nx * off, z + nz * off], name: `the loading dock` };
        bd = dist;
      }
    });
    if (!best) return false;
    this.cargoRun = { dest: best, dist: bd };
    this.ui.jobShow();
    return true;
  }

  _cargoUpdate(player) {
    const r = this.cargoRun;
    const dx = r.dest.water[0] - player.x, dz = r.dest.water[1] - player.z;
    const d = Math.hypot(dx, dz);
    this.markers.push({ x: r.dest.water[0], z: r.dest.water[1], kind: 'dest' });
    if (!this.taxi) {
      this.ui.jobShow();
      this.beam.visible = true;
      this.beam.position.set(r.dest.water[0], 35, r.dest.water[1]);
      this.beam.material.opacity = 0.16 + 0.07 * Math.sin(this.t * 3);
      this.ui.jobUpdate({ at: [player.x + dx, player.z + dz], title: 'Cargo run', time: null, dist: d, bearing: Math.atan2(dx, dz) - player.heading, sub: 'Pull up alongside the cargo boat and stop' });
    }
    if (d < 6 + player.beam * 0.5 && player.speed < 1.3 && !(player.lift > 1)) {
      this.cargoRun = null;
      if (!this.taxi) { this.ui.jobHide(); this.beam.visible = false; }
      if (this.onCargoLoaded) this.onCargoLoaded();
      return null;
    }
    return d < 40 ? 'Cargo dock: pull up alongside and stop' : null;
  }

  cancelCargo(reason) {
    if (!this.cargoRun) return;
    this.cargoRun = null;
    if (!this.taxi) { this.ui.jobHide(); this.beam.visible = false; }
    if (reason) this.ui.toast(reason);
  }

  cancelTaxi(reason, player) {
    if (!this.taxi) return;
    this.taxi = null;
    if (player) player.setPassenger(false);
    this.ui.jobHide();
    this.beam.visible = false;
    if (reason) this.ui.toast(reason);
  }
}
