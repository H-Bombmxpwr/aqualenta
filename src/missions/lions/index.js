// The lions: the game's long quest. The same seventeen bronze lions stand in every world, each with its name; find one
// and it's in your collection for good, whichever world you found it in. Fourteen keep watch over the fourteen kinds
// of region, so you have to go exploring; three are in or near the city and need the right boat. Each world also hides
// a silver lion of its own, anywhere in it (saved as `gold`, its old name), and gold ones wash up by luck. Pass close
// and it's yours: €25 (€100 for silver, €250 for gold), a chime, and a place in the logbook. In a shared world everyone
// near by who still needs it gets it too. Collecting them unlocks paint, helpers and, at the end, a finale.
//
// places.js: which there are and where they stand · clues.js: which you're after and what you know of it ·
// gold.js: the ones found by luck · quay.js: their collection display · models.js: their shapes · here: the collection, and the lions in the world.
import * as THREE from 'three';
import { SLAB_TOP } from '../../world/layout.js';
import { hash, getSeed } from '../../core/rng.js';
import { glowTexture } from '../../environment/nightLights.js';
import { TIDE } from '../../environment/tide.js';
import { SUBS } from '../../boats/submarine.js';
import { CORE, N_LIONS, silverHow, placeLions } from './places.js';
import { lionGeos, lionLights, BOAT_DECK, BOAT_R, RAFT_DECK, RAFT_R, PED_H, COLUMN_H } from './models.js';
import { LionClues } from './clues.js';
import { GoldLions } from './gold.js';
import { LionQuay } from './quay.js';

export { CORE, N_LIONS };

const STORE = 'acqua-lenta-lions-v3', OLD_STORES = ['acqua-lenta-lions-v2', 'acqua-lenta-lions-v1'];
const LION_S = 1.4; // lions are a little larger than life, to be seen
const BEAM_SEEN = 700; // m: how near the column of light over a lion you know something of shows
const TOGETHER_R = 60; // m: how near a friend who finds a lion you have to be for it to count for you too

/** silver lions (from as many worlds) for the silver figurehead, and gold lions for the gold one */
export const SILVER_FIGURE = 5, GOLD_FIGURE = 10;
/** bronze lions for the lion lantern on the stern */
export const LANTERN_LIONS = 13;
/** what each step of the collection brings (boats/paint.js keeps the paint locks) */
export const MILESTONES = {
  3: 'Rose marble hull paint, and lions now glint from twice as far',
  6: 'Blown-glass trim, and the cartographer’s charts are a quarter off',
  9: 'The lion standard flag, and the minimap’s rim points to the nearest lion',
  [LANTERN_LIONS]: 'A lion lantern on your stern, lit after dark (Boats panel to take it off)',
};

const some = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;

export class Lions extends LionClues {
  /** hooks: { ui, audio, jobs, radio, onFound(n), onAll(), onChange(), onTaken(id) } */
  constructor(scene, material, hooks) {
    super();
    this.h = hooks;
    this.mat = material;
    this.geos = lionGeos();
    this.collectedGeo = new THREE.RingGeometry(0.35, 0.58, 24).rotateX(-Math.PI / 2);
    this.collectedMat = new THREE.MeshBasicMaterial({ color: 0x57c99b, side: THREE.DoubleSide });
    this.group = new THREE.Group();
    scene.add(this.group);
    // (laid over what's behind it, not added to it: added to a bright sky, it can't be seen)
    this.beamMat = new THREE.MeshBasicMaterial({ color: 0xffc83d, vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const glow = (color, more) => new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...more });
    // a glint off the metal now and then, to catch the eye of anyone passing; and after dark a warm glow (the silver
    // one's cool), seen from far off and from the air
    this.glintMat = glow(0xffe2a0);
    this.haloMat = glow(0xffc860, { fog: false, opacity: 0 });
    this.silverHaloMat = glow(0xe4ecff, { fog: false, opacity: 0 });
    this.luck = new GoldLions(this, () => this._foundGold());
    this.list = [];
    this.t = 0;
    this.warned = new Set();
    this.data = this._load();
    this.quay = new LionQuay(this);
  }

  // ---- saved: the bronze lions by id (for good), silver ones (`gold`) and what's known (per world seed: clues.js) ----
  _load() {
    let d;
    try { d = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch { d = null; }
    if (!d) {
      d = { core: [], gold: {}, charts: {}, bought: {}, after: {} };
      // from an older save: as many bronze lions as you had (v2: a list; v1: twelve per seed, your best seed)
      try {
        let n = 0;
        const v2 = JSON.parse(localStorage.getItem(OLD_STORES[0]) || 'null');
        if (v2) { n = v2.core.length; d.gold = v2.gold || {}; }
        else {
          const old = JSON.parse(localStorage.getItem(OLD_STORES[1]) || '{}');
          n = old.__all ? 10 : Math.max(0, ...Object.entries(old).filter(([k]) => k !== '__all').map(([, v]) => v.length));
        }
        d.core = CORE.slice(0, Math.min(N_LIONS, n)).map((c) => c.id);
      } catch { /* none */ }
    }
    // (the gold figurehead took five gold lions once: noted, the first time this is loaded, for whoever had it)
    d.goldKept ??= (d.luck || 0) >= 5;
    return d;
  }

  _save() {
    try { localStorage.setItem(STORE, JSON.stringify(this.data)); } catch { /* private mode */ }
  }

  /** forget the whole collection, silver lions and charts (Settings › Progress); then setup() again */
  reset() {
    try { for (const k of [STORE, ...OLD_STORES]) localStorage.removeItem(k); } catch { /* private mode */ }
    this.data = { core: [], gold: {}, charts: {}, bought: {}, after: {} };
    this._save();
  }

  // ---- the collection ----
  _got(l) {
    return l.gold ? this.goldHere : this.data.core.includes(CORE[l.core].id);
  }

  /** bronze lions in your collection (of N_LIONS) */
  get count() { return this.data.core.length; }
  get total() { return N_LIONS; }
  /** every bronze lion collected (the paint shop's rewards) */
  get everFoundAll() { return this.count >= N_LIONS; }
  /** this world's silver lion found? and how many worlds' silver lions in all */
  get goldHere() { return !!this.data.gold[this.seedKey]; }
  get goldCount() { return Object.keys(this.data.gold).length; }
  /** the seeds (worlds) whose silver lion you've found, as hex codes */
  get goldSeeds() { return Object.keys(this.data.gold).filter((k) => /^[0-9a-f]+$/.test(k)); }
  /** gold lions found (by luck, in any world) */
  get luckCount() { return this.data.luck || 0; }
  /** is the gold figurehead yours? (it used to take five gold lions: whoever had it then keeps it) */
  get goldFigure() { return this.luckCount >= GOLD_FIGURE || !!this.data.goldKept; }
  /** the logbook speaks of silver lions once they're next, or you've found one */
  get silverKnown() { return this.everFoundAll || this.goldCount > 0; }

  get _silver() { return this.list.find((q) => q.gold); }
  /** how this world's silver lion is reached: 'raft', or a bronze lion's kind ('column', 'island', 'rio', a region) */
  get silverKind() { return this._silver?.kind || 'raft'; }
  get silverHow() { return silverHow(this.silverKind); }

  /** the logbook's list: each bronze lion (name, got, how it's reached, the boat it needs, whether this world has it) */
  get collection() {
    return CORE.map((c, i) => {
      const l = this.list.find((q) => q.core === i);
      return { ...c, got: this.data.core.includes(c.id), here: !!l, at: l && l.id };
    });
  }

  // ---- cheats (Settings › Cheats) ----
  /** every bronze lion, and this world's silver one; true if that completes the collection just now */
  cheatAll() {
    const was = this.everFoundAll;
    this.data.core = CORE.map((c) => c.id);
    this.cheatGold();
    return !was;
  }

  /** a bronze lion you haven't got, one standing in this world if there is (null: none left) */
  cheatOne() {
    const left = this.collection.filter((c) => !c.got), c = left.find((q) => q.here) || left[0];
    if (!c) return null;
    this.data.core.push(c.id);
    this._save();
    return c;
  }

  cheatGold() { this.data.gold[this.seedKey] = true; this._save(); }
  /** n gold lions, n more worlds' silver lions */
  cheatLuck(n) { if (n < 0) this.data.goldKept = false; this.data.luck = Math.max(0, this.luckCount + n); this._save(); }
  cheatSilver(n) { let k = this.goldCount; for (let i = 0; i < n; i++) this.data.gold[`cheat-${k++}`] = true; this._save(); }

  /** charts to every lion still to find in this world, free */
  cheatCharts() {
    const left = this.list.filter((l) => !this._got(l));
    for (const l of left) this.charts[l.id] = 'exact';
    this._save();
    return left.length;
  }

  /** lose one silver lion (this world's if you have it, else the last one found) */
  dropSilver() {
    const k = this.goldHere ? this.seedKey : Object.keys(this.data.gold).pop();
    if (!k) return null;
    delete this.data.gold[k]; this._save(); return k;
  }
  /** lose one bronze lion, at random: one that stands in this world, so you can go and find it again */
  dropBronze() {
    const got = this.collection.filter((c) => c.got), here = got.filter((c) => c.here), pool = here.length ? here : got;
    if (!pool.length) return null;
    const c = pool[Math.floor(Math.random() * pool.length)];
    this.data.core.splice(this.data.core.indexOf(c.id), 1);
    this._save();
    return c;
  }

  /** wash a gold lion up right here, d m ahead */
  spawnLuckNear(player, d = 40) { this.luck.spawn(player.x + Math.sin(player.heading) * d, player.z + Math.cos(player.heading) * d); }

  // ---- in the world ----
  /** hide this world's lions (call after the world is set up, with the start position) */
  setup(startX, startZ) {
    for (const l of this.list) this.group.remove(l.root);
    this.luck?.clear();
    this.seedKey = getSeed().toString(16);
    this.list = placeLions(startX, startZ).map((p) => this._stand(p));
    this.warned.clear();
    this._setupClues();
    this.quay.setup();
  }

  /** a placed lion, made: on its column, its boat, its raft or (the island's) a pedestal */
  _stand(p) {
    const { geos } = this;
    const root = new THREE.Group(), y = p.y ?? SLAB_TOP;
    root.position.set(p.x, p.column ? SLAB_TOP : p.afloat ? TIDE.h : y, p.z);
    root.rotation.y = p.yaw;
    const under = new THREE.Mesh(p.column ? geos.column : p.raft ? geos.raft : p.afloat ? geos.boat : geos.pedestal, this.mat);
    under.castShadow = true;
    const base = p.column ? COLUMN_H : p.raft ? RAFT_DECK : p.afloat ? BOAT_DECK : PED_H;
    const mesh = new THREE.Mesh(p.gold ? geos.silver : geos.bronze, this.mat);
    mesh.castShadow = true;
    mesh.position.y = base;
    mesh.scale.setScalar(p.raft ? 0.85 : p.afloat ? 1.15 : LION_S); // (afloat it's smaller: the boat's only so big)
    const lights = lionLights(mesh, this.glintMat, p.gold ? this.silverHaloMat : this.haloMat, p.column ? 16 : 11);
    const collected = new THREE.Mesh(this.collectedGeo, this.collectedMat);
    collected.position.y = base + 0.04;
    collected.visible = this._got(p);
    mesh.visible = !collected.visible;
    root.add(under, mesh, collected);
    const beam = new THREE.Mesh(geos.beam, this.beamMat);
    beam.visible = false;
    root.add(beam);
    this.group.add(root);
    const wy = (p.column ? SLAB_TOP : p.afloat ? 0 : y) + base + 2.6;
    return { ...p, root, mesh, collected, ...lights, beam, wy, phase: hash(p.x | 0, p.z | 0, 9102) * 6 };
  }

  /** spots moored boats must keep off: each lion's boat or raft, with room round it */
  get clearZones() {
    return this.list.filter((l) => l.afloat).map((l) => ({ x: l.x, z: l.z, r: (l.raft ? RAFT_R : BOAT_R) + 2.5 }));
  }

  /** night 0..1: the halos */
  setNight(n) {
    const o = Math.max(0, Math.min(1, (n - 0.15) / 0.5));
    this.haloMat.opacity = o * 0.75;
    this.silverHaloMat.opacity = o * 0.9;
    this.luck.setNight(o);
  }

  /** hostLions: which are home at the Lion Quay of whoever opened this shared world (quay.js); null: it's your own */
  update(dt, player, hostLions = null) {
    this.t += dt;
    this._pp = player;
    this.luck.update(dt, player);
    this.quay.update(dt, player, hostLions);
    for (const l of this.list) {
      const d = Math.hypot(l.x - player.x, l.z - player.z), got = this._got(l);
      if (l.afloat) this._float(l, player, d);
      this._shine(l, player, d, got);
      if (!got && this._reached(l, player, d)) this._found(l);
    }
  }

  /** the lion's boat rides the tide, and it's solid: you're pushed off it (the seaplane flies over) */
  _float(l, player, d) {
    l.root.position.y = TIDE.h + Math.sin(this.t * 1.1 + l.phase) * 0.06;
    l.root.rotation.z = Math.sin(this.t * 0.9 + l.phase) * 0.03;
    const R = (l.raft ? RAFT_R : BOAT_R) + (player.beam || 2) * 0.5;
    if ((player.lift || 0) >= 3 || d >= R || d < 0.01) return;
    const nx = (player.x - l.x) / d, nz = (player.z - l.z) / d, vn = player.vx * nx + player.vz * nz;
    player.x = l.x + nx * R; player.z = l.z + nz * R;
    if (vn < 0) { player.vx -= vn * nx * 1.3; player.vz -= vn * nz * 1.3; player.bump = Math.max(player.bump || 0, -vn); }
  }

  /** its lights: the column of light once you know something of it and are near, the glint by day, the halo by night */
  _shine(l, player, d, got) {
    // (up in the air you see the lion itself, its glint and its halo: a light over one on a column would only hide it)
    l.mesh.visible = !got;
    l.collected.visible = got;
    const up = (player.lift || 0) > 20;
    l.beam.visible = !got && !!this.known(l) && (up ? !l.column && d < 350 : d < BEAM_SEEN);
    if (l.beam.visible) this.beamMat.opacity = (up ? 0.2 : 0.5) + 0.1 * Math.sin(this.t * 2.4);
    // lions still to find catch the light every few seconds (three lions: from twice as far)
    const ph = (this.t + l.phase) % 4.5;
    l.glint.scale.setScalar(!got && d < (this.count >= 3 ? 180 : 90) && ph < 0.5 ? Math.sin((ph / 0.5) * Math.PI) * Math.max(1.6, d * 0.03) : 0.01);
    l.halo.visible = !got;
    if (!l.halo.visible || this.haloMat.opacity <= 0) return;
    // the halo keeps a size on screen far off, so a lion is seen from the air, out to about a mile: fading from
    // 1.2 km, gone by 1.8 km
    const dc = Math.hypot(d, (player.lift || 0) + 2 - l.wy), fade = dc < 1200 ? 1 : Math.max(0, 1 - (dc - 1200) / 600);
    l.halo.scale.setScalar(Math.max(l.column ? 16 : 11, Math.min(dc, 1200) * 0.09) * fade);
    if (fade <= 0.02) l.halo.visible = false;
  }

  /** say how a lion's reached, once each visit */
  _warn(l, text) {
    if (this.warned.has(l.id)) return;
    this.warned.add(l.id);
    this.h.ui.toast(text, 5000);
  }

  /** are you close enough, and in the right boat? If it's only the boat, say so */
  _reached(l, player, d) {
    const up = player.lift || 0;
    if (d > 120) this.warned.delete(l.id);
    if (l.column) {
      if (up >= 20) return d <= 26 && Math.abs(up - (l.wy - 2)) <= 22; // fly past it, near the top
      if (d < 45) this._warn(l, `There’s a lion on top of this column, ${COLUMN_H} m up. Fly low past the top in the seaplane`);
      return false;
    }
    if (l.deep && up > l.y + 18) { // (a sub's middle rides 2-12 m over the floor, the big one's highest)
      if (d < 45) this._warn(l, `There’s a lion at the bottom here, ${Math.round(-l.y)} m down. ${player.type in SUBS ? 'Dive deep (E) to reach it' : 'Take a submarine (Boats panel) and dive'}`);
      return false;
    }
    if (d > (l.raft ? 12 : l.afloat ? 20 : 16) || (l.afloat && up > 12)) return false;
    if (l.island && !(player.type === 'duck' && up > 0.4)) { // ashore, beside it
      this._warn(l, 'There’s a lion up on the island. The duck boat drives ashore to it');
      return false;
    }
    return true;
  }

  // ---- finding one ----
  /** a friend beside you has found lion `id` of this world: yours too, if you still need it */
  sharedFind(id, friend) {
    const l = this.list.find((q) => q.id === id), P = this._pp;
    if (!l || !P || this._got(l) || Math.hypot(friend.x - P.x, friend.z - P.z) > TOGETHER_R) return;
    this._found(l, friend.nick);
  }

  /** lion l is yours (by: the friend who found it beside you) */
  _found(l, by = null) {
    if (this._got(l)) return;
    const { ui, audio, jobs } = this.h;
    this._quiet(); // (a breather before the next clue)
    if (l.gold) this.data.gold[this.seedKey] = true;
    else this.data.core.push(CORE[l.core].id);
    l.mesh.visible = false;
    l.collected.visible = true;
    l.beam.visible = l.halo.visible = false;
    this._save();
    if (!by && this.h.onTaken) this.h.onTaken(l.id);
    jobs.earn(l.gold ? 100 : 25);
    audio.chime(3);
    const n = this.count, who = by ? `${by} found it, and it counts for you too. ` : '';
    if (l.gold) {
      audio.fanfare(true);
      const s = this.goldCount;
      ui.toast(`${who}This world’s silver lion! ${some(s, 'silver lion')} in your collection · +€100${s === SILVER_FIGURE ? ' · the silver figurehead is yours (Boats panel)' : s < SILVER_FIGURE ? ` · ${SILVER_FIGURE - s} more for the silver figurehead` : ''}`, 6000);
    } else if (n >= N_LIONS) {
      audio.fanfare(true);
      ui.toast(`${who}${CORE[l.core].name}: all ${N_LIONS} lions are home! Fireworks for you, a bronze lion on your bow (Boats panel to take it off), gold leaf and the winged lion flag`, 8000);
      if (this.h.onAll) this.h.onAll();
    } else {
      if (MILESTONES[n]) audio.fanfare(true);
      ui.toast(`${who}${CORE[l.core].name}! ${n} of ${N_LIONS} · +€25${MILESTONES[n] ? `. Unlocked: ${MILESTONES[n]}` : ''}`, MILESTONES[n] || by ? 6000 : 3600);
    }
    if (this.h.onChange) this.h.onChange(); // (the Boats panel and the figurehead catch up at once)
    if (this.h.onFound) this.h.onFound(n);
  }

  _foundGold() {
    const n = this.data.luck = this.luckCount + 1;
    this._save();
    this.h.jobs.earn(250);
    this.h.audio.chime(3);
    this.h.audio.fanfare(true);
    this.h.ui.toast(`A gold lion! The rarest of all: ${some(n, 'gold lion')} found · +€250${n === GOLD_FIGURE && !this.data.goldKept ? ' · the gold figurehead is yours (Boats panel)' : n < GOLD_FIGURE ? ` · ${GOLD_FIGURE - n} more for the gold figurehead` : ''}`, 7000);
    if (this.h.onChange) this.h.onChange();
  }
}
