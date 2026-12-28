// Trophies: brass, silver and gold medals for things done around Venice, kept
// in the trophy cabinet (Log → the cup). Most are counted from the game's own
// tallies (checked once a second); the rest are noted as they happen (a medal
// in a trial, an escape from the police, a long drift). Saved in this browser.
const STORE = 'acqua-lenta-trophies-v1';

// tier: bronze / silver / gold; icon: a symbol in index.html (i-…); secret ones
// show as a question mark until they're won
export const TROPHIES = [
  { id: 'fare1', name: 'Prima corsa', text: 'Carry your first taxi fare', tier: 'bronze', icon: 'gondola', test: (c) => c.fares >= 1 },
  { id: 'fare25', name: 'Tassista', text: 'Carry 25 taxi fares', tier: 'silver', icon: 'gondola', test: (c) => c.fares >= 25 },
  { id: 'fare100', name: 'Re dei Canali', text: 'Carry 100 taxi fares', tier: 'gold', icon: 'gondola', test: (c) => c.fares >= 100 },
  { id: 'deliv10', name: 'Topo di fiducia', text: 'Make 10 deliveries', tier: 'silver', icon: 'crate', test: (c) => c.deliveries >= 10 },
  { id: 'post10', name: 'Cartoline', text: 'Take 10 postcards', tier: 'bronze', icon: 'postcard', test: (c) => c.postcards >= 10 },
  { id: 'bottle5', name: 'Messaggi in bottiglia', text: 'Fish 5 message bottles out of the water', tier: 'bronze', icon: 'bottle', test: (c) => c.bottles >= 5 },
  { id: 'park1', name: 'Ormeggio', text: 'Park in a marked berth', tier: 'bronze', icon: 'anchor', test: (c) => c.parked >= 1 },
  { id: 'park3', name: 'Ormeggio perfetto', text: 'Park with three stars', tier: 'silver', icon: 'anchor' },
  { id: 'fish5', name: 'Pescatore', text: 'Catch 5 different kinds of fish', tier: 'silver', icon: 'fish', test: (c) => c.species >= 5 },
  { id: 'trialGold', name: 'Medaglia d’oro', text: 'Win gold in a speed trial', tier: 'gold', icon: 'watch' },
  { id: 'regatta', name: 'Regata storica', text: 'Win a regatta', tier: 'gold', icon: 'flag' },
  { id: 'escape', name: 'Fuga', text: 'Shake off a police chase', tier: 'silver', icon: 'siren' },
  { id: 'escape3', name: 'Latitante', text: 'Escape the police at three stars', tier: 'gold', icon: 'siren' },
  { id: 'daily3', name: 'Abitudine', text: 'Play the daily challenge three days running', tier: 'bronze', icon: 'calendar', test: (c) => c.streak >= 3 },
  { id: 'daily7', name: 'Ogni giorno', text: 'Play the daily challenge seven days running', tier: 'gold', icon: 'calendar', test: (c) => c.streak >= 7 },
  { id: 'lion1', name: 'Il leone', text: 'Find one of the bronze lions', tier: 'bronze', icon: 'lion', test: (c) => c.lions >= 1 },
  { id: 'lions9', name: 'A metà strada', text: 'Collect nine of the bronze lions', tier: 'silver', icon: 'lion', test: (c) => c.lions >= 9 },
  { id: 'lions', name: 'Pride of lions', text: 'Collect all seventeen bronze lions', tier: 'gold', icon: 'lion', test: (c) => c.lionsAll },
  { id: 'goldLion', name: 'Leone d’argento', text: 'Find a world’s silver lion', tier: 'silver', icon: 'lion', test: (c) => c.goldLions >= 1 },
  { id: 'goldLions5', name: 'Il collezionista', text: 'Find the silver lions of five different worlds (seeds)', tier: 'gold', icon: 'lion', test: (c) => c.goldLions >= 5 },
  { id: 'luckLion', name: 'Leone d’oro', text: 'Find a gold lion, adrift somewhere by luck', tier: 'gold', icon: 'lion', test: (c) => (c.luckLions || 0) >= 1 },
  { id: 'luckLions10', name: 'Tocco di Mida', text: 'Find ten gold lions', tier: 'gold', icon: 'lion', test: (c) => (c.luckLions || 0) >= 10 },
  { id: 'km10', name: 'Dieci chilometri', text: 'Travel 10 km on the water', tier: 'bronze', icon: 'map', test: (c) => c.km >= 10 },
  { id: 'km100', name: 'Cento chilometri', text: 'Travel 100 km on the water', tier: 'gold', icon: 'map', test: (c) => c.km >= 100 },
  { id: 'fleet', name: 'La flotta', text: 'Take out every boat in the fleet', tier: 'gold', icon: 'wheel', test: (c) => c.allBoats },
  { id: 'drift', name: 'Pattinatore', text: 'Hold a 50 m drift in the fan boat', tier: 'silver', icon: 'spark' },
  { id: 'row', name: 'Gondoliere', text: 'Row the gondola ten strokes in perfect time', tier: 'silver', icon: 'oar', test: (c) => c.rowCombo >= 10 },
  { id: 'festa', name: 'Festa!', text: 'Join the lantern procession circling the fireworks barge', tier: 'silver', icon: 'firework' },
  { id: 'night', name: 'Nottambulo', text: 'Be out on the water at three in the morning', tier: 'bronze', icon: 'moon', test: (c) => c.hour >= 2.75 && c.hour < 3.5 },
  { id: 'storm', name: 'Burrasca', text: 'Run at 20 knots through a thunderstorm', tier: 'silver', icon: 'storm', test: (c) => c.chop > 0.5 && c.kn >= 20 },
  { id: 'alta', name: 'Acqua alta', text: 'Be out when the water floods the fondamenta', tier: 'bronze', icon: 'wave', test: (c) => c.tide > 0.85 },
  { id: 'paint', name: 'Bottega', text: 'Paint a boat your own colours and give it a name', tier: 'bronze', icon: 'brush', test: (c) => c.painted && c.named },
  // what there is to do at the places with a bronze lion
  { id: 'rocketPlane', name: 'Decollo', text: 'Take out the rocket plane at a sea fortress', tier: 'silver', icon: 'spark' },
  { id: 'oreDock', name: 'Carico pesante', text: 'Load a hold of ore at an ore dock', tier: 'bronze', icon: 'anchor' },
  { id: 'divingBell', name: 'Palombaro', text: 'Bring up a relic in the diving bell at a deep trench', tier: 'bronze', icon: 'anchor' },
  { id: 'hangGlider', name: 'Come un gabbiano', text: 'Hang glide off a great island’s summit and land on the water', tier: 'silver', icon: 'spark' },
  { id: 'jetSki', name: 'Slalom', text: 'Win a medal on the jet ski off a barrier beach', tier: 'bronze', icon: 'spark' },
  { id: 'glassblowing', name: 'Mastro vetraio', text: 'Blow a piece of your own at a glassworks', tier: 'bronze', icon: 'spark' },
  { id: 'lockKeeper', name: 'Guardiano della chiusa', text: 'Win a medal running the river’s lock', tier: 'silver', icon: 'spark' },
  { id: 'gantryCrane', name: 'Gruista', text: 'Win a medal loading the coaster with the port’s gantry', tier: 'silver', icon: 'spark' },
  { id: 'giantGuns', name: 'Capo cannoniere', text: 'Win a medal with the giant’s gun in the walled shipyard', tier: 'silver', icon: 'spark' },
  { id: 'bridgeKeeper', name: 'Guardiano del ponte', text: 'Win a medal working the grand bridge’s opening span', tier: 'silver', icon: 'spark' },
  { id: 'bungee', name: 'Salto nel vuoto', text: 'Bungee off the grand bridge and touch the water, or take the flag', tier: 'silver', icon: 'spark' },
  { id: 'ghostLights', name: 'Fuochi fatui', text: 'Follow the ghost light round the abandoned islands to the end of its story', tier: 'silver', icon: 'spark' },
  { id: 'liftNet', name: 'La bilancia', text: 'Lift 100 kg of fish from one pond at the fish farms', tier: 'bronze', icon: 'anchor' },
  { id: 'marshPunt', name: 'Occhio di falco', text: 'Photograph four kinds of bird from a salt marsh’s punt', tier: 'silver', icon: 'spark' },
  { id: 'housePaint', name: 'Imbianchino', text: 'Paint a house in the painted village', tier: 'bronze', icon: 'spark' },
  { id: 'trawler', name: 'Rete piena', text: 'Sell a catch from a fishing town’s trawler', tier: 'bronze', icon: 'anchor' },
  { id: 'titanic', name: '???', real: 'Inaffondabile', text: 'The biggest ship has a story to tell…', realText: 'Recreate the movie at the liner’s helm (the cinematic camera)', tier: 'gold', icon: 'anchor', secret: true },
  { id: 'yacht', name: '???', real: 'La festa in barca', text: 'Some boats aren’t on the list…', realText: 'Find the party yacht', tier: 'gold', icon: 'spark', secret: true, test: (c) => c.boat === 'yacht' },
  // one for each of the other hidden boats, as secret as the yacht's: its cinematic scene seen through (easter/:
  // the scene's done), or for those without one its E (boats/abilities.js); the liner's is the one above
  { id: 'hidSub', name: '???', real: 'Sottomarino giallo', text: 'Some boats aren’t on the list…', realText: 'Dive in the submarine that is yellow', tier: 'gold', icon: 'wave', secret: true },
  { id: 'hidGalleon', name: '???', real: 'Bandiera nera', text: 'Some boats aren’t on the list…', realText: 'Roll the black galleon right over', tier: 'gold', icon: 'flag', secret: true },
  { id: 'hidIron', name: '???', real: 'Carico di ferro', text: 'Some boats aren’t on the list…', realText: 'Ride out the Iron Runner’s last storm (the cinematic camera)', tier: 'gold', icon: 'crate', secret: true },
  { id: 'hidShark', name: '???', real: 'Una barca più grande', text: 'Some boats aren’t on the list…', realText: 'Go after the shark in the fishing boat (the cinematic camera)', tier: 'gold', icon: 'fish', secret: true },
  { id: 'hidTour', name: '???', real: 'Gita di tre ore', text: 'Some boats aren’t on the list…', realText: 'Take the tour boat on its three-hour tour (the cinematic camera)', tier: 'gold', icon: 'map', secret: true },
  { id: 'hidLife', name: '???', real: 'Compagni di viaggio', text: 'Some boats aren’t on the list…', realText: 'Make friends with the tiger in the lifeboat (the cinematic camera)', tier: 'gold', icon: 'oar', secret: true },
  { id: 'hidSteam', name: '???', real: 'Tre fischi', text: 'Some boats aren’t on the list…', realText: 'Toot the steamboat’s three whistles', tier: 'gold', icon: 'bell', secret: true },
];

export class Achievements {
  /** hooks: { ui, audio, stats() -> the tallies for the tests } */
  constructor(hooks) {
    this.h = hooks;
    let d = {};
    try { d = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { /* ignore */ }
    this.got = d.got || {};
    this.km = d.km || 0;
    this.boats = new Set(d.boats || []);
    this.t = 0;
    this._m = 0;
  }

  /** win every trophy at once, quietly (the MEDAGLIE cheat) */
  unlockAll() {
    for (const a of TROPHIES) if (!this.got[a.id]) this.got[a.id] = Date.now();
    this._save();
  }

  /** lions taken away (a cheat): lion trophies whose test no longer holds are taken back too */
  revokeLions() {
    const c = this.h.stats();
    let n = 0;
    for (const a of TROPHIES) if (a.icon === 'lion' && a.test && this.got[a.id] && !a.test(c)) { delete this.got[a.id]; n++; }
    if (n) this._save();
    return n;
  }

  /** forget every trophy (Settings › Progress) */
  reset() {
    try { localStorage.removeItem(STORE); } catch { /* ignore */ }
    this.got = {}; this.km = 0; this.boats = new Set();
  }

  _save() {
    try { localStorage.setItem(STORE, JSON.stringify({ got: this.got, km: this.km, boats: [...this.boats] })); } catch { /* ignore */ }
  }

  get count() {
    return Object.keys(this.got).length;
  }

  /** distance travelled (m) and the boat it was in */
  travel(m, boat) {
    this._m += m;
    if (boat && !this.boats.has(boat)) { this.boats.add(boat); this._save(); }
    if (this._m > 100) { this.km += this._m / 1000; this._m = 0; this._save(); }
  }

  /** something happened: 'trial' {medal, place}, 'escape' {stars}, 'drift' {dist}, 'park' {stars} */
  note(what, d = {}) {
    if (what === 'trial' && d.medal === 'Gold' && !d.race) this.unlock('trialGold');
    if (what === 'trial' && d.race && d.place === 1) this.unlock('regatta');
    if (what === 'escape') { this.unlock('escape'); if (d.stars >= 3) this.unlock('escape3'); }
    if (what === 'drift' && d.dist >= 50) this.unlock('drift');
    if (what === 'park' && d.stars >= 3) this.unlock('park3');
  }

  /** once a second: the counted ones */
  update(dt) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 1;
    const c = this.h.stats();
    c.km = this.km + this._m / 1000;
    c.allBoats = this.h.fleet.every((b) => this.boats.has(b));
    for (const a of TROPHIES) if (a.test && !this.got[a.id] && a.test(c)) this.unlock(a.id);
  }

  unlock(id) {
    if (this.got[id]) return;
    const a = TROPHIES.find((x) => x.id === id);
    if (!a) return;
    this.got[id] = Date.now();
    this._save();
    this.h.audio.fanfare(true);
    this.h.ui.trophy(a);
  }

  /** for the cabinet: every trophy with whether it's won */
  list() {
    return TROPHIES.map((a) => ({ ...a, won: !!this.got[a.id], at: this.got[a.id] || 0 }));
  }
}
