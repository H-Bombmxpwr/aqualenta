// Wires every module together and runs the main loop.
import * as THREE from 'three';
import { settings, saveSettings, preset, qualityLevel, session } from './settings.js';
import { setSeed, getSeed, seedFromHash, seedToHex, randomSeed, hash } from './rng.js';
import * as layout from '../world/layout.js';
import { findStart, resetLayoutCache, sdfWorld, toGrid, cellOpen, S } from '../world/layout.js';
import { regionAtPoint, deepWaterNear } from '../world/regions/index.js';
import { World } from '../world/world.js';
import { FarLod } from '../world/farLod.js';
import { FestaBand } from '../audio/festaBand.js';
import { nearGiant } from '../world/islandLayout.js';
import { Atmosphere } from '../environment/atmosphere.js';
import { Water } from '../environment/water.js';
import { PlayerBoat } from '../boats/player.js';
import { Hints } from '../ui/hints.js';
import { PartyMusic } from '../easter/partyMusic.js';
import { Music } from '../audio/music.js';
import { wind, windNow, windRel, setWindFrom } from '../environment/wind.js';
import { Wake, wakeFor, WAKE_DETAIL } from '../boats/wake.js';
import { Traffic } from '../boats/traffic.js';
import { Pedestrians } from '../life/pedestrians.js';
import { Birds } from '../life/birds.js';
import { Autopilot } from '../navigation/autopilot.js';
import { CameraRig } from '../camera/cameraRig.js';
import { Input, KEYMAP_ACTIONS, keyFor, keyName, wheelStep } from '../input/input.js';
import { AudioEngine } from '../audio/audio.js';
import { UI, fmtTime } from '../ui/ui.js';
import { Minimap } from '../ui/minimap.js';
import { PLANES, LENT } from '../boats/jet.js';
import { Fires } from '../missions/fires.js';
import { AirJobs } from '../missions/airJobs.js';
import { EXTRA_OBSTACLES } from '../physics/extras.js';
import { TownJobs } from '../missions/townJobs.js';
import { Salvage } from '../missions/salvage.js';
import { Spray } from '../boats/spray.js';
import { PLAYER_BOATS, BOAT_ORDER, BIG_SHIPS } from '../boats/playerBoats.js';
import { Abilities } from '../boats/abilities.js';
import { CarrierDeck } from '../boats/carrier.js';
import { FortressLife } from '../life/fortressLife.js';
import { OreDockLife } from '../life/oreDockLife.js';
import { Attractions } from '../attractions/attractions.js';
import { Gunfire } from '../net/gunfire.js';
import { Trials, TRIALS, TRIAL_ORDER } from '../missions/trials.js';
import { Parking } from '../missions/parking.js';
import { Jobs } from '../missions/jobs.js';
import { RiverWorks } from '../world/regions/riverWorks.js';
import { IS_TOUCH } from './settings.js';
import { collidePair, collideAnchored } from '../physics/collide.js';
import { PRESET_HOURS, fmtClock } from '../environment/timeOfDay.js';
import { Album } from '../ui/album.js';
import { Soundscape } from '../audio/soundscape.js';
import { Weather, WEATHER_MODES } from '../environment/weather.js';
import { Deliveries } from '../missions/delivery.js';
import { Regatta } from '../missions/regatta.js';
import { Pursuit } from '../missions/pursuit.js';
import { PhotoMode } from '../ui/photoMode.js';
import { MaidenVoyage, BergView } from '../easter/maidenVoyage.js';
import { IronStorm } from '../easter/ironStorm.js';
import { CastawayScene, IsleView } from '../easter/castaway.js';
import { Keepsake } from '../easter/boatScene.js';
import { SharkAttack } from '../easter/sharkAttack.js';
import { LifeboatScene } from '../easter/lifeboatScene.js';
import { FunnelSmoke } from '../boats/funnelSmoke.js';
import { Fishing } from '../missions/fishing.js';
import { Wildlife } from '../life/wildlife.js';
import { Festival } from '../life/festival.js';
import { Ghosts, decodeChallenge, encodeChallenge } from '../missions/ghost.js';
import { Leaderboard } from '../missions/leaderboard.js';
import { Tide, TIDE } from '../environment/tide.js';
import { nearestEdge, edgeBetween, edgeHW } from '../world/layout.js';
import { LampPool, setNavNight, setLampNight, FOAM_LIGHT } from '../environment/nightLights.js';
import { Radio } from '../life/radio.js';
import { Score } from '../audio/score.js';
import { WakeWaves } from '../environment/wakeWaves.js';
import { WakeSwell } from '../environment/wakeSwell.js';
import { QuayLife } from '../life/quayLife.js';
import { HullSounds } from '../audio/hullSounds.js';
import { NavLights } from '../environment/navLights.js';
import { Searchlight } from '../boats/searchlight.js';
import { cityPhase } from '../life/schedule.js';
import { Lions, SILVER_FIGURE } from '../missions/lions.js';
import { Guide } from '../navigation/guide.js';
import { AirTraffic } from '../life/airTraffic.js';
import { HeliEscorts } from '../life/heliEscorts.js';
import { Achievements } from '../missions/achievements.js';
import { setPaint, migratePaint, nameAll, paintFor } from '../boats/paint.js';
import { Daily, dayKey, validKey, dailySeed, dailyBoat, seededRandom, prettyDay, encodeBeat, decodeBeat, KNOCK_S, DAILY_EVENTS } from '../missions/daily.js';
import { Rowing } from '../boats/rowing.js';
import { Tutorial } from '../ui/tutorial.js';
import { QUALITY_PRESETS } from './settings.js';

// (Game's methods are spread over core/game/*.js by topic, and mixed in at the bottom)
import { mapMethods } from './game/map.js';
import { actionsMethods } from './game/actions.js';
import { boatsMethods } from './game/boats.js';
import { travelMethods, TELEPORT_FEE } from './game/travel.js';
import { lionsMethods } from './game/lions.js';
import { hudMethods } from './game/hud.js';
import { passesUnder, SUBS } from '../boats/submarine.js';
import { DeepSubs } from '../boats/deepSubs.js';
import { BoatPreview } from '../ui/boatPreview.js';
import { Underwater } from '../environment/underwater.js';
import { Multiplayer } from '../net/net.js';
import { ownSong } from '../net/fx.js';
import { SharedRace } from '../net/race.js';
import { Chat } from '../net/chat.js';
import { Lobby } from '../net/lobby.js';

const STEP = 1 / 60;
const NIGHT_NEAR = 900; // m: as near another player's night-time cinematic scene as gives you its night too

export class Game {
  constructor(container) {
    migratePaint(); // (before any boat is built: one flag and name for all of them in older saves, now each boat's own)
    const p = preset();
    this.renderer = new THREE.WebGLRenderer({ antialias: qualityLevel() > 0, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(p.pixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = p.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.2, 3000);

    const initial = seedFromHash(location.hash);
    setSeed(initial ?? randomSeed());
    this._writeHash();

    this.atmosphere = new Atmosphere(this.scene);
    this.water = new Water(this.scene, this.renderer);
    // ?time=night (day, golden, cycle) in the link picks the time of day
    const qt = new URLSearchParams(location.search).get('time');
    if (['cycle', 'day', 'golden', 'night'].includes(qt)) settings.timeMode = qt;
    // the clock (hours): cycling starts at golden hour
    this.clock = PRESET_HOURS[settings.timeMode] ?? (settings.timeMode === 'custom' ? settings.hour ?? 17.6 : 17.6);
    this.lamps = new LampPool(this.scene, 12);
    this.navLights = new NavLights(this.scene);
    this.searchlight = new Searchlight(this.scene);
    // ?weather=rain (clear, fog, storm, auto) in the link picks the weather
    const qw = new URLSearchParams(location.search).get('weather');
    if (WEATHER_MODES.includes(qw)) settings.weather = qw;
    this.weather = new Weather(this.scene);
    // (the submarines' view: the sky, sun, moon, stars, clouds and rain draw no fog, so they go while under)
    const A = this.atmosphere;
    this.underwater = new Underwater(this.scene, this.water.normals, [A.sky, A.sunSprite, A.moonSprite, A.stars, this.weather.dome, this.weather.rain]);
    this.weather.setMode(settings.weather || 'auto');
    this.weather.snap(); // start in it, not blending in
    this.tide = new Tide();
    this.tide.setMode(settings.tide || 'auto');
    this.world = new World(this.scene, this.renderer);
    this.world.mirror = () => this.water.mesh?.getRenderTarget?.();
    this.farLod = new FarLod(this.scene);
    this.boatMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    if (!PLAYER_BOATS[settings.boat]) settings.boat = 'dinghy';
    this.player = new PlayerBoat(this.scene, this.boatMat, settings.boat);
    this.wake = new Wake(this.scene, wakeFor(PLAYER_BOATS[settings.boat]));
    this.wakeSwell = new WakeSwell(this.water);
    this.hints = new Hints();
    this.spray = new Spray(this.scene);
    this.spray.level = settings.spray ?? 0.5;
    this.traffic = new Traffic(this.scene, this.boatMat, this.spray);
    this.pedestrians = new Pedestrians(this.scene);
    this.birds = new Birds(this.scene);
    this.wildlife = new Wildlife(this.scene, this.spray);
    this.autopilot = new Autopilot();
    this.rig = new CameraRig(this.camera);
    this.input = new Input(this.renderer.domElement);
    this.audio = new AudioEngine();
    this.audio.onCaption = (text, pan) => this.ui && this.ui.caption(text, pan);
    this.hull = new HullSounds(this.audio);
    this.partyMusic = new PartyMusic(this.audio);
    this.subMusic = new PartyMusic(this.audio, { clip: '/easter/boat-beatle.mp3' }); // (the yellow sub's song)
    this.pirateMusic = new PartyMusic(this.audio, { clip: '/easter/boat-pirate.mp3', startAt: 5 }); // (the black galleon's, from 5 s in)
    // the liner's movie scene: public/easter/boat-crash.mp3, from 3:23 in
    this.crashMusic = new PartyMusic(this.audio, { clip: '/easter/boat-crash.mp3', startAt: 203, loop: false });
    this.steamMusic = new PartyMusic(this.audio, { clip: '/easter/boat-steamboat.mp3', startAt: 26 }); // (the steamboat's, from 26 s in)
    this.ironMusic = new PartyMusic(this.audio, { clip: '/easter/boat-iron.mp3', startAt: 60, loop: false }); // (the Iron Runner's scene)
    this.jawsMusic = new PartyMusic(this.audio, { clip: '/easter/boat-jaws.mp3', startAt: 25, loop: false }); // (the fishing boat's scene, from 25 s in)
    this.minnowMusic = new PartyMusic(this.audio, { clip: '/easter/boat-minnow.mp3', startAt: 21, loop: false }); // (the tour boat's scene, from 21 s in)
    // the background playlist; a quiet note names each track as it starts
    this.music = new Music(this.audio, (t) => { if (this.started) this.ui.toast(`♪ ${t.by} · ${t.title}`, 3200); });
    this.score = new Score(this.audio); // the adaptive score (Settings: Music style)
    this.festaBand = new FestaBand(this.audio); // the tarantella from the fireworks barge's loudspeakers
    // Leaving the tab: the throttle comes off and the boat stops where it is, and
    // every sound goes quiet (the engine drone would otherwise hang on), so the
    // tab can sleep. Coming back picks the sound up again.
    document.addEventListener('visibilitychange', () => this._onTabHidden(document.hidden));
    this.rowing = new Rowing();

    this.ui = new UI({
      onStart: () => this.start(),
      onAction: (a) => this.action(a),
      // dial angle is relative to the bow: turn it into a world wind direction
      onWindAim: (rel) => { if (this.player.sailing)setWindFrom(this.player.heading + rel); },
      onCamera: (m) => this.setCamera(m),
      onQuality: (q) => this.setQuality(q),
      onVolume: () => this._applyVolumes(),
      onCopyLink: () => this.copyLink(),
      onNewSeed: () => this.newSeed(),
      onSeed: (hex) => this.seedFromText(hex),
      onBoat: (t) => this.switchBoat(t),
      onSpray: (v) => { settings.spray = v; saveSettings(); this.spray.level = v; },
      onReflect: (v) => { settings.reflect = v; saveSettings(); this.water.setReflect(v); },
      // (in someone else's world the sky, the weather and the tide are the opener's: the controls are disabled,
      // and these refuse in case anything else calls them)
      onTimeMode: (m) => this._skyMine() && this.setTimeMode(m),
      onHour: (h) => {
        if (!this._skyMine()) return;
        this.clock = h; settings.hour = h;
        if (settings.timeMode !== 'cycle') this.setTimeMode('custom', true);
        // the clock face and the line about the city follow the slider as you drag it
        this.ui.setClock(h);
        const el = document.getElementById('m-city');
        if (el) el.textContent = cityPhase(h).line;
        this._crowdT = 0; // (and the city catches up at once: who's on the water, who's on the quays)
      },
      onDayLength: (m) => { if (this._skyMine()) { settings.dayMinutes = m; saveSettings(); } },
      onWeather: (m) => {
        if (!this._skyMine()) return;
        settings.weather = m; saveSettings(); this.weather.setMode(m);
        // picked by hand: there and then, not over the next minute
        if (m !== 'auto') { this.weather.snap(); this._snapFog = true; this.ui.toast(this.weather.label()); }
      },
      onTide: (m) => { if (this._skyMine()) { settings.tide = m; saveSettings(); this.tide.setMode(m); } },
      onFestival: () => {
        if (!this._skyMine()) return; // (it brings the night on: the opener's clock)
        // it's a night thing: bring the night on if need be
        if ((this.atmosphere.night || 0) < 0.6) { this.clock = 21.2; if (settings.timeMode !== 'cycle') this.setTimeMode('custom', true); this._timeOfDay(0); }
        this.festival.stop();
        this.festival.start(this.player);
        this.ui.closeMenu();
      },
      onRescue: () => this.rescue(),
      onRadio: (on) => this.radio.setOn(on),
      onAutoQuality: (on) => { if (on) this._fpsGrace = 5; },
      onCaptureKey: (fn) => { this.input.capture = fn; },
      onBind: (act, code) => this.input.bind(act, code),
      onResetKeys: () => this.input.resetBindings(),
      onCvd: () => {},
      onMusicStyle: (v) => { settings.musicStyle = v; saveSettings(); this._musicStyle(); },
      onTutorial: () => this.tutorial.start(),
      // the paint shop
      onPaint: (part, v) => { setPaint(this.player.type, part, v); this._repaint(); },
      onFlag: (v) => { setPaint(this.player.type, 'flag', v); this._repaint(); }, // (each boat its own, as its paint)
      silverLions: () => this.lions.goldCount,
      goldLions: () => this.lions.luckCount,
      onLantern: (on) => { settings.lionLantern = on; saveSettings(); this._repaint(); this.ui.renderPaint(this.player.type, this.lions.count); },
      goldFigure: () => this.lions.goldFigure,
      onFigurehead: (on) => { settings.figurehead = on; saveSettings(); this._repaint(); this.ui.renderPaint(this.player.type, this.lions.count); },
      onBoatName: (v) => { setPaint(this.player.type, 'name', v); this._repaint(); }, // (each boat its own)
      onBoatNameAll: () => {
        const n = paintFor(this.player.type).name || '';
        nameAll(n);
        this._repaint();
        this.ui.toast(n ? `⛵ Every boat is the ${n} now` : 'Every boat’s name painted out', 2600);
      },
      onDaily: (ev) => this.startDaily(ev, this._dailyKey || dayKey()),
      onDailyLink: () => this.copyDailyLink(),
      onDailyToday: () => { this._dailyKey = dayKey(); this._renderDaily(); },
      onDailyRace: (id) => this.raceDailyGhost(id),
      onTrial: (t) => this.startTrial(t),
      onGhostRace: () => this.raceGhost(),
      onChallenge: () => this.copyChallenge(),
      onTeleport: (k) => this.teleport(k, TELEPORT_FEE),
      onMenuOpen: (id) => {
        if (id === 'album-menu') { this.ui.renderAlbum(this.album.cards, (at) => { this.album.remove(at); this.ui.renderAlbum(this.album.cards); }); this.ui.renderCatch(this.fishing.entries); }
        if (id === 'daily-menu') this._renderDaily();
        if (id === 'boats-menu') this.ui.renderPaint(this.player.type, this.lions.count);
        if (id === 'tides-menu') this._renderTides();
        if (id === 'teleport-menu') this.ui.renderTeleportFees(TELEPORT_FEE, this.jobs.earned);
        if (id === 'cabinet-menu') this._renderCabinet();
        if (id === 'boats-menu') this.ui.renderSkipper(() => this.player.restyleDriver());
        if (id === 'news-menu') this.ui.renderNews();
        if (id === 'trials-menu') this.ui.renderTrials(Object.fromEntries(TRIAL_ORDER.map((t) => [t, this.trials.bests[this.trials._bestKey(t)]])));
        this.ui.setLog({ ...this.jobs.stats, parked: this.parking.total });
        if (id === 'boats-menu') this._boatRoom(); // (the boat list lives there)
        if (id === 'worlds-menu') this.lobby.refresh();
      },
    });
    this.ui.setSeed(seedToHex(getSeed()));
    this.ui.setTime(settings.timeMode, this.clock);
    this.ui.setSeg('m-weather', settings.weather || 'auto');
    this.minimap = new Minimap(document.getElementById('minimap'));
    document.getElementById('minimap').addEventListener('click', () => this.action('map'));
    document.getElementById('bigmap-close').addEventListener('click', () => this._toggleMap(false));
    document.getElementById('bigmap-in').addEventListener('click', () => this._zoomMap(0.5));
    document.getElementById('bigmap-out').addEventListener('click', () => this._zoomMap(2));
    for (const id of ['pin-clear', 'bigmap-pin-clear']) document.getElementById(id).addEventListener('click', (e) => { e.stopPropagation(); if (this.mapPin) this._setPin(null); });
    document.getElementById('bigmap').addEventListener('click', (e) => { if (e.target.id === 'bigmap') this._toggleMap(false); });
    document.getElementById('bigmap-canvas').addEventListener('click', (e) => this._mapClick(e));
    document.getElementById('bigmap-canvas').addEventListener('wheel', (e) => { e.preventDefault(); this._zoomMap(Math.exp(wheelStep(e) * 0.0015)); }, { passive: false });
    this.minimap.setVisible(settings.minimap);
    this.ui.setMinimap(settings.minimap);
    document.body.classList.toggle('no-minimap', !settings.minimap);
    this.regatta = new Regatta(this.scene, this.boatMat);
    this.ghosts = new Ghosts(this.scene, this.boatMat);
    this.fishing = new Fishing(this.scene, { ui: this.ui, audio: this.audio, jobs: { earn: (e) => this.jobs.earn(e) } });
    this.air = new AirTraffic(this.scene, this.boatMat);
    this.heliEscorts = new HeliEscorts(this.scene, this.boatMat);
    this.festival = new Festival(this.scene, { ui: this.ui, audio: this.audio, jobs: { earn: (e) => this.jobs.earn(e) }, traffic: this.traffic });
    this.trials = new Trials(this.scene, {
      ui: this.ui, audio: this.audio,
      onFinish: (time) => {
        this.race.finish(time); // (a shared race: your place, sent to the others)
        const r = this.ghosts.finish(seedToHex(getSeed()), time);
        if (r) this._lastCourse = { id: r.id, run: r.run };
        this._ghostImproved = r ? r.improved : false;
        if (this.dailyRun && this.dailyRun.event === 'sprint' && this.trials.type === 'sprint') this._dailyDone('sprint', time);
      },
      onGate: (i, t) => {
        this.race.gate(i);
        const d = this.ghosts.split(i, t);
        if (d !== null) this.ui.toast(`👻 ${d <= 0 ? '−' : '+'}${Math.abs(d).toFixed(1)} s ${d <= 0 ? 'ahead of' : 'behind'} the ghost`, 1600);
      },
      onTeleport: () => { this.wake.clear(); this.spray.clear(); this.player.updateVisual(0); this.rig.snap(this.player); },
      onRace: (t) => {
        if (this.race.humans) return; // (racing other players: they're the rivals)
        const last = t.route[t.route.length - 1];
        this.regatta.start(this.player.type, t.path, t.startPos, last.dist, this.player, t.under);
        this._raceI = 0;
      },
      onRaceEnd: () => this.regatta.clear(),
    });
    this.parking = new Parking(this.scene, { ui: this.ui, audio: this.audio });
    this.parking.onPark = (stars) => this.achievements.note('park', { stars });
    this.wakeWaves = new WakeWaves();
    // the lions of St Mark hidden about the city, and the trophy cabinet
    this.quayLife = new QuayLife(this.scene, { spray: this.spray, audio: this.audio });
    // the river regions' lock gates and swing bridges (world/regions/riverWorks.js)
    this.riverWorks = new RiverWorks(this.scene, { ui: this.ui, audio: this.audio, spray: this.spray });
    // Settings › Progress: start the lions, the trophies, or both over
    const resetLions = () => {
      this.lions.reset();
      if (this._lionStart) { this.lions.setup(...this._lionStart); this._lionsKeepClear(); }
      settings.figurehead = false; settings.lionLantern = null; saveSettings(); this._repaint();
      this._lionKey = null; this._updateLionBadge();
    };
    const resetTrophies = () => this.achievements.reset();
    for (const [id, what, fn] of [
      ['m-reset-lions', 'your lion collection (and silver lions and charts)', resetLions],
      ['m-reset-trophies', 'every trophy you’ve won', resetTrophies],
      ['m-reset-both', 'your lion collection and every trophy', () => { resetLions(); resetTrophies(); }],
    ]) {
      document.getElementById(id).addEventListener('click', () => {
        if (!window.confirm(`Start over? This forgets ${what}. Your money, best times and postcards are kept.`)) return;
        fn();
        this.ui.toast('Progress reset: a fresh start', 2500);
      });
    }
    // Settings › Cheats: a code box (see docs/play/settings.md)
    const cheat = (raw) => {
      const code = raw.trim().toUpperCase().replace(/\s+/g, '');
      const L = this.lions, J = this.jobs;
      const plate = (c) => { const f = document.getElementById('m-cheat'); f.classList.remove('ok', 'bad'); void f.offsetWidth; f.classList.add(c); };
      const done = (msg) => { plate('ok'); this.audio.chime(3); this.ui.toast(`✨ ${msg}`, 3200); document.getElementById('m-cheat-note').textContent = `Done: ${msg}`; this._lionKey = null; this._updateLionBadge(); };
      switch (code) {
        case 'LEONI': { const t0 = this._lionTiers(); const fin = L.cheatAll(); if (fin && L.h.onAll) L.h.onAll(); this._lionsAdded(t0); return done(`every bronze lion is in your collection (${L.total} of ${L.total}, and this world's silver one)`); }
        case 'LEONE': { const t0 = this._lionTiers(); const c = L.cheatOne(); if (!c) return done('you already have every lion'); return done(`${c.name} added to your collection (${L.count} of ${L.total})${this._lionsAdded(t0)}`); }
        case 'NOLEONI': { L.reset(); const x = this._lionsTaken(); return done(`your lion collection is empty again${x}`); }
        case 'ARGENTO': { const t0 = this._lionTiers(); L.cheatGold(); return done(`this world’s silver lion is yours${this._lionsAdded(t0)}`); }
        case 'MENOORO': { if (!L.luckCount) return done('no gold lions to take away'); L.cheatLuck(-1); const x = this._lionsTaken(); return done(`one gold lion fewer (${L.luckCount} left)${x}`); }
        case 'MENOARGENTO': { const k = L.dropSilver(); if (!k) return done('no silver lions to take away'); const x = this._lionsTaken(); return done(`one silver lion fewer (${L.goldCount} left)${k === L.seedKey ? ': this world’s is back where it stood' : ''}${x}`); }
        case 'MENOLEONE': { const c = L.dropBronze(); if (!c) return done('no bronze lions to take away'); const x = this._lionsTaken(); return done(`the ${c.name} is out of your collection (${L.count} of ${L.total}) and back in this world to find${x}`); }
        case 'ARGENTO25': { const t0 = this._lionTiers(); L.cheatSilver(25); return done(`+25 silver lions (${L.goldCount} in all)${this._lionsAdded(t0)}`); }
        case 'ARGENTO50': { const t0 = this._lionTiers(); L.cheatSilver(50); return done(`+50 silver lions (${L.goldCount} in all)${this._lionsAdded(t0)}`); }
        case 'ORO': { const t0 = this._lionTiers(); L.cheatLuck(1); return done(`+1 gold lion (${L.luckCount} in all)${this._lionsAdded(t0)}`); }
        case 'ORO5': { const t0 = this._lionTiers(); L.cheatLuck(5); return done(`+5 gold lions (${L.luckCount} in all)${this._lionsAdded(t0)}`); }
        case 'ORO10': { const t0 = this._lionTiers(); L.cheatLuck(10); return done(`+10 gold lions (${L.luckCount} in all)${this._lionsAdded(t0)}`); }
        case 'FORTUNA': L.spawnLuckNear(this.player); return done('a gold lion has washed up just ahead of you');
        case 'MAPPA': return done(`exact charts for ${L.cheatCharts()} lions in this world, pinned on your map`);
        case 'SOLDI': J.earn(1000); return done('+€1,000 in your purse');
        case 'RICCO': J.earn(10000); return done('+€10,000 in your purse');
        case 'POVERO': J.spend(J.earned); return done('your purse is empty');
        case 'MEDAGLIE': this.achievements.unlockAll(); return done('every trophy is in your cabinet');
        case 'NOMEDAGLIE': this.achievements.reset(); return done('your trophy cabinet is empty');
        default:
          plate('bad');
          document.getElementById('m-cheat-note').textContent = code ? `“${raw.trim()}” isn’t a code.` : 'Type a code first.';
      }
    };
    const box = document.getElementById('m-cheat');
    const go = () => { cheat(box.value); box.value = ''; };
    document.getElementById('m-cheat-go').addEventListener('click', go);
    box.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') go(); });
    box.addEventListener('keyup', (e) => e.stopPropagation());
    document.getElementById('lead-tp').addEventListener('click', () => {
      const t = this.marketLead || this.lions.lead;
      if (t) this.teleportNear(t.x, t.z, TELEPORT_FEE);
    });
    document.getElementById('lead-x').addEventListener('click', () => { if (this.marketLead) this.marketLead = null; else this.lions.stopFollowing(); this.ui.toast('Stopped following'); });
    this.guide = new Guide(); // the way along the canals to a fare, a delivery or the next gate (minimap)
    this.lions = new Lions(this.scene, this.boatMat, {
      ui: this.ui, audio: this.audio, jobs: { earn: (e) => this.jobs.earn(e) },
      practice: () => !!(this.tutorial && this.tutorial.inTourWorld),
      // the finale: fireworks over you, every bell in the city, and the figurehead goes on
      onAll: () => {
        this.festival.salute(this.player.x, this.player.z);
        this.audio.bells(10, 1);
        setTimeout(() => this.audio.bells(6, 0.7), 2500);
        settings.figurehead = true; saveSettings(); this._repaint();
      },
      // any lion found: a figurehead tier just earned goes on the bow (unless a better one's there), and the
      // Boats panel unlocks it at once, no reload needed
      onChange: () => {
        const now = this._lionTiers(), before = this._tiersHad || now;
        this._tiersHad = now;
        this._lanternEarned();
        const fresh = ['gold', 'silver', 'bronze'].find((k) => now[k] && !before[k]);
        const rank = { bronze: 1, silver: 2, gold: 3 }, f = settings.figurehead, cur = f === 'silver' || f === 'gold' ? f : f ? 'bronze' : null;
        if (fresh && fresh !== 'bronze' && (!cur || rank[fresh] > rank[cur])) { settings.figurehead = fresh; saveSettings(); this._repaint(); }
        else this.ui.renderPaint(this.player.type, this.lions.count);
      },
    });
    this._tiersHad = null;
    this.achievements = new Achievements({
      ui: this.ui, audio: this.audio, fleet: BOAT_ORDER,
      stats: () => {
        const st = this.jobs.stats, p = this.player;
        return {
          fares: st.fares, deliveries: st.deliveries, postcards: st.postcards, bottles: st.bottles,
          parked: this.parking.total, species: this.fishing.entries.filter((e) => !e.boot).length,
          streak: this.daily.streak, lions: this.lions.count, lionsAll: this.lions.everFoundAll, goldLions: this.lions.goldCount, luckLions: this.lions.luckCount,
          rowCombo: this.rowing.combo || 0, festa: !!(this.festival.rewarded), hour: this.clock, chop: p.chop || 0,
          kn: p.speed * 1.944, tide: TIDE.h, boat: p.type,
          painted: Object.values(settings.paint || {}).some((x) => x && (x.hull || x.trim || x.uph)), named: Object.values(settings.paint || {}).some((x) => x && (x.name || '').trim()),
        };
      },
    });
    // the trial results: gold medals and regatta wins
    const showResult = this.ui.trialResult.bind(this.ui);
    this.ui.trialResult = (r) => {
      showResult(r);
      this.achievements.note('trial', { medal: r.medal, race: this.trials.type === 'regatta', place: this.trials.place });
    };
    this.album = new Album();
    this.photo = new PhotoMode(this.renderer, this.scene, this.camera, {
      onEnter: () => { if (this.ui.menuOpen) this.ui.closeMenu(); },
      // (photo mode's own hour is a single-player thing: in a shared world the clock runs on for everyone, and the
      // opener's would be sent out to them all)
      onExit: (hour) => { if (!this.mp.on) this.clock = hour; this.rig.snap(this.player); },
      setHour: (h) => { if (!this.mp.on) this.clock = h; },
      getHour: () => this.clock,
      onCapture: (img) => { this._toAlbum(img, 'Photo mode'); this.ui.toast('📷 Saved: full size to your downloads, a copy in the album', 3200); },
      toast: (m) => this.ui.toast(m, 1200),
      clean: () => this.jobs.hideMarkers(),
    });
    this.scape = new Soundscape(this.audio);
    this.jobs = new Jobs(this.scene, {
      ui: this.ui, audio: this.audio,
      snap: (cb) => { this._snapCb = cb; },
      onPhoto: (img, name) => this._toAlbum(img, name),
    });
    // the fireboat's calls and the garbage barge's junk
    // air jobs for the seaplane and the helicopter (rescue, air taxi, ring races, aerial photos)
    this.airJobs = new AirJobs(this.scene, {
      ui: this.ui, audio: this.audio, jobs: this.jobs, world: this.world,
      snap: (cb) => { this._snapCb = cb; },
      onPhoto: (img, name) => this._toAlbum(img, name),
    });
    this.fires = new Fires(this.scene, {
      ui: this.ui, audio: this.audio, jobs: this.jobs,
      busy: () => !!(this.jobs.taxi || this.jobs.cargoRun || (this.deliveries && this.deliveries.job) || this.attractions?.on),
    });
    this.salvage = new Salvage(this.scene);
    // multiplayer: off until you open your world or join one (the Worlds panel)
    this.mp = new Multiplayer(this);
    this.race = new SharedRace(this); // (a trial raced with the players nearby)
    this.deepSubs = new DeepSubs(this.scene, this.boatMat); // (other subs, down deep only)
    this.boatPreview = new BoatPreview(document.getElementById('boat-preview'), this.boatMat); // (the Boats menu's model)
    this.chat = new Chat(this.mp);
    this.lobby = new Lobby(this, this.mp);
    this.mp.listeners.add((mp) => { document.querySelector('#tb-worlds .mp-dot').classList.toggle('hidden', !mp.on); });
    this.pursuit = new Pursuit(this.scene, this.traffic, { ui: this.ui, audio: this.audio, jobs: this.jobs, onEscape: (stars) => this.achievements.note('escape', { stars }) });
    this.traffic.pursuit = this.pursuit;
    this.deliveries = new Deliveries(this.jobs, { ui: this.ui, audio: this.audio });
    this.deliveries.onDelivered = (j) => { if (j.daily && this.dailyRun) this._dailyDone('delivery', j.t + KNOCK_S * (j.knocks || 0)); };
    this.radio = new Radio({
      audio: this.audio,
      setLine: (t, urgent, action) => this.ui.setRadio(t, urgent, action),
      placeName: (x, z) => { const st = this.jobs.nearStand(x, z, 160); return st ? st.name : null; },
      lionRumour: (x, z) => this.lions.rumour(x, z),
      follow: (lead) => this._followAction(lead),
    });
    // a rare rumour on the radio when a gold lion washes up (lions.js _luckRumour)
    this.lions.h.radio = this.radio;
    this.lions.h.player = () => this.player;
    // each town's own work, at its own hours (the market, the glass, the nets)
    this.townJobs = new TownJobs(this.scene, {
      ui: this.ui, audio: this.audio, jobs: this.jobs, radio: this.radio, world: this.world,
      busy: () => !!(this.jobs.taxi || this.jobs.cargoRun || this.deliveries?.job || this.airJobs.job || (this.fires.fire && !this.fires.fire.out)),
    });
    // the lions' clues: a passenger's rumour after some fares, a torn chart in some bottles
    this.jobs.onFare = (p) => {
      if (Math.random() > 1 / 7) return; // (one fare in seven)
      const r = this.lions.rumour(p.x, p.z);
      if (r) this.ui.toast(`💬 Your passenger, leaving: “${r.text}”`, 8000, this._followAction(r.lead));
    };
    this.jobs.onBottle = (b) => {
      if (hash(b.x | 0, b.z | 0, 9130) > 0.1) return false; // one bottle in ten
      if (!this.lions.clueOk) return false; // (not while you're on a trail, or just after one)
      const l = this.lions.chart('rough', this.player.x, this.player.z, false);
      if (!l) return false;
      this.ui.toast(`🍾 Inside the bottle: a torn piece of an old chart! ${l.gold ? 'A silver lion' : 'A lion'} is somewhere in the circle it marks on your map`, 8000, this._followAction(this.lions.chartLead(l, 'rough')));
      return true;
    };
    this.radio.setOn(settings.radio !== false);
    this.festival.h.onTonight = () => this.radio.festaTonight();
    this.festival.h.onJoined = () => this.achievements.unlock('festa');
    this.festival.h.onStart = () => this.radio.festaNow();
    this.daily = new Daily();
    this.tutorial = new Tutorial(this);
    this.funnelSmoke = new FunnelSmoke(this.scene); // the big ships' funnels
    this.voyage = new MaidenVoyage(this); // the liner's movie scene (cinematic camera, in the liner)
    this.ironStorm = new IronStorm(this); // the Iron Runner's storm scene (cinematic camera, aboard it)
    this.sharkScene = new SharkAttack(this); // the fishing boat's shark (cinematic camera, aboard it)
    this.castScene = new CastawayScene(this); // the tour boat's castaway island (cinematic camera, aboard it)
    this.castaway = new Keepsake(this, 'castaway', IsleView); // the island and wreck it leaves, kept for this world until it plays again
    this.iceberg = new Keepsake(this, 'iceberg', BergView); // and the iceberg the liner's scene leaves, the same way
    this.tigerScene = new LifeboatScene(this); // the lifeboat's tiger and its man (cinematic camera, aboard it)
    this.scenes = [this.voyage, this.ironStorm, this.sharkScene, this.castScene, this.tigerScene]; // (each: type, offer, hideOffer, update, camera, finish, backToChase)
    this.abilities = new Abilities(this);
    this.carrierDeck = new CarrierDeck(this); // (the carrier left behind while you fly its fighter)
    this.fortress = new FortressLife(this); // (the sea fortress near you: its flights, flag and lights, and the rocket plane's flight line)
    this.oreDock = new OreDockLife(this); // (the ore dock near you: its chutes, its train and the loading)
    this.gunfire = new Gunfire(this); // (the shipyard's gun, and other players' boats)
    this.attractions = new Attractions(this); // (something to play at each of the other places with a bronze lion)
    this.abilities.onBoat(this.player);
    this.homeBoat = settings.boat;
    this.ui.setReady(false);

    // every key action (and the gamepad's) goes through action()
    for (const a of new Set([...KEYMAP_ACTIONS, 'party', 'map'])) this.input.on(a, () => this.action(a));
    this.birds.onTakeoff = (at) => this.audio.flutter(at);
    this.audio.onSplash = () => { if (!this.cutscene) this.mp.event('splash'); }; // (the others near you hear it; a scene has its own, played on their side)

    this.started = false;
    this.distance = 0;
    this.obstacles = [];
    this.acc = 0;
    this.last = performance.now();

    this.applyQuality();
    this.spray.setViewport(window.innerHeight * this.renderer.getPixelRatio(), this.camera.fov);
    this.spawn();
    // straight into a world (a new seed, a shared link): no title fly-round first
    const auto = new URLSearchParams(location.search).has('autostart');
    this.rig.setMode(auto ? settings.camera : 'cinematic');
    this.rig.titleShots = !auto;
    if (auto) { this.ui.hideTitle(); document.getElementById('title').classList.add('hidden'); }
    else this._titleMusic();

    window.addEventListener('resize', () => this.resize());
    // a new world is a new page: a changed seed in the URL reloads, straight into driving if you were playing
    window.addEventListener('hashchange', () => {
      const s = seedFromHash(location.hash);
      // (an invite link pasted over one like it changes nothing but the seed, and still means to join)
      if (s !== null && s !== getSeed()) this.goToSeed(s, this.started, new URLSearchParams(location.search).has('mp'));
    });

    if (auto) setTimeout(() => this.start(), 0);
    window.__game = this; // handy for debugging in the console
    this.debug = { toGrid, cellOpen };
    this.layout = layout;
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  _writeHash() {
    history.replaceState(null, '', `#${seedToHex(getSeed())}`);
  }

  /** rebuild the boat in its new paint (the paint shop) */
  _repaint() {
    const p = this.player;
    p.setType(p.type, true);
    this.abilities.onBoat(p);
    p.updateVisual(0);
    this.ui.renderPaint(p.type, this.lions.count);
  }

  spawn() {
    const s = findStart();
    // each Venice hides its own lions, round where it starts
    if (this.lions && this._lionSeed !== getSeed()) { this._lionSeed = getSeed(); this._lionStart = [s.x, s.z]; this.lions.setup(s.x, s.z); this._lionsKeepClear(); this._tiersHad = this._lionTiers();
      this.deepSubs.clear();
      this._lanternEarned();
      // (a figurehead worn without the lions for it comes off)
      const lost = this._figureheadEarned();
      if (lost) { this._repaint(); this.ui.toast(`🦁 Off the bow: ${lost}: your lions don’t earn it${/silver/.test(lost) ? ` (it takes ${SILVER_FIGURE} worlds’ silver lions)` : ''}`, 6000); }
    }
    this.player.place(s.x, s.z, s.heading);
    this.player.updateVisual(0);
    this.player.root.updateMatrixWorld(true);
    this.wake.clear();
    this.spray.clear();
    this.world.buildAllNow(s.x, s.z);
    this.autopilot.enable(this.player);
    this.rig.snap(this.player);
    this.distance = 0;
  }

  regenerate(seed) {
    this._tpHistory = null; // a new city: teleport spots start fresh
    this.attractions.clear();
    this.gunfire.clear();
    this.trials.cancel(null);
    this.ui.hideResult();
    setSeed(seed);
    this.ui.resetNews();
    resetLayoutCache();
    this.riverWorks.clear();
    this.castaway.reload(); this.iceberg.reload(); // (that world's castaway island and iceberg, if it has them)
    this._regionHere = null;
    this._writeHash();
    this.world.reset();
    this.farLod.reset();
    this.pursuit.end(null);
    this.traffic.clear();
    this.pedestrians.clear();
    this.birds.clear();
    this.spawn();
    this.abilities.onBoat(this.player);
    if (this.started) this.autopilot.disable(), this.ui.setAutopilot(false);
    this.ui.setSeed(seedToHex(seed));
    this.minimap.reset();
    this.parking.reset();
    this.jobs.reset();
    this.fires.reset();
    this.airJobs.dispose();
    this.townJobs.cancel(null);
    this.player.setPassenger(false);
    if (this.player.spec.openWaterOnly) this.setBoat(this.homeBoat);
  }

  seedFromText(text) {
    const hex = String(text).trim().replace(/^#/, '').toLowerCase();
    if (!/^[0-9a-f]{1,8}$/.test(hex)) {
      this.ui.toast('Seeds are 1-8 hex digits (0-9, a-f)');
      return;
    }
    const seed = parseInt(hex, 16) >>> 0;
    if (seed === getSeed()) return this.ui.toast('Already here');
    this.goToSeed(seed);
  }

  /** open world `seed`: a fresh page on its URL (a new world is a new page), and with `start` straight into driving.
   *  (Setting location.href with only the hash changed wouldn't reload, so it's rewritten in place, then reloaded.)
   *  join: to sail with whoever's there. Otherwise you arrive alone: going to another world leaves a shared one, it
   *  doesn't open the new one to everybody */
  goToSeed(seed, start = true, join = false) {
    const q = new URLSearchParams(location.search);
    if (join) q.set('mp', ''); else q.delete('mp');
    if (start) q.set('autostart', ''); else q.delete('autostart');
    const qs = q.toString().replace(/=(&|$)/g, '$1');
    history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}#${seedToHex(seed >>> 0)}`);
    location.reload();
  }

  /** grey out the boats in the menu that won't fit here */
  _boatRoom() {
    this.ui.setBoatRoom((t) => t === this.player.type || (BIG_SHIPS.includes(t) ? !!this.roomFor(t) : this.boatFits(t)));
  }

  /** a trial in a sub dived deep is an underwater one (as is a recorded underwater course, run in a sub): the sub's
   * type and its top speed dived (thrust cut by cfg.under; drag goes with the square of speed), or null */
  _underwater(course = null) {
    const S = this.abilities.special, p = this.player;
    if (!S || !S.cfg || !SUBS[p.type] || !(course ? course.under : S.deep)) return null;
    return { type: p.type, v: p.vTop * Math.sqrt(S.cfg.under) };
  }

  /** ghost: a recorded run to race (its course replaces a new one); course: a shared race's course to run;
   * solo: start it here and now (in a shared world a Sprint, Tour or Regatta otherwise asks the players near you
   * first: src/net/race.js) */
  startTrial(type, ghost = null, random = null, course = null, solo = false) {
    if (!this.started || !TRIALS[type]) return;
    if (!solo && this.race.pending) return this.ui.toast('A race is already being got ready');
    if (!solo && this.race.state === 'done') this.race.end(); // (still waiting on the others: a new trial leaves them to it)
    if (!solo && !ghost && !random && this.race.invite(type)) return;
    if (this.autopilot.enabled) {
      this.autopilot.disable();
      this.ui.setAutopilot(false);
    }
    this.jobs.cancelTaxi('Fare cancelled for the trial', this.player);
    this.ghosts.stop();
    const run = ghost ? ghost.course : course, under = this._underwater(run);
    if (!this.trials.start(type, this.player, run, random, under)) return this.ui.toast(under ? 'Not enough deep water here for an underwater trial' : 'No canal nearby for a trial');
    // (moved to the start line, a sub goes straight down to the depth it holds there too: in a trench the floor
    // can be 40 m further down than it was, too far to sink before the first gate)
    if (under) this.abilities.special.diveNow(this.player);
    if (this.trials.course) this.ghosts.begin(this.trials.course, this.player.type);
    if (ghost) this.ghosts.race(ghost);
  }

  /** Random world: a fresh page on a new seed, started straight away (no title, no menu to close) */
  newSeed() {
    this.goToSeed(randomSeed());
  }

  /** a link to this world, and nothing else: the address and the seed (no ?autostart, ?time and the like) */
  copyLink() {
    const url = `${location.origin}${location.pathname}#${seedToHex(getSeed())}`;
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject())
      .then(() => this.ui.toast('Link copied'))
      .catch(() => this.ui.toast(url));
  }

  /**
   * Music on the title screen: browsers let sound start only after a click or a key, so the score starts
   * at once if the browser allows it, else with the first press anywhere on the title. No engine noise yet.
   */
  _titleMusic() {
    const go = () => {
      if (this.started) return off();
      this.audio.titleQuiet = true;
      this.audio.start();
      this._applyVolumes();
      this._musicStyle();
      if (this.audio.ctx && this.audio.ctx.state === 'running') off();
    };
    const evs = ['pointerdown', 'keydown', 'touchstart'];
    const off = () => evs.forEach((e) => window.removeEventListener(e, go, true));
    evs.forEach((e) => window.addEventListener(e, go, true));
    // (a browser that remembers you've played before lets it start straight away)
    try { const AC = window.AudioContext || window.webkitAudioContext; if (AC && navigator.userActivation?.hasBeenActive) go(); } catch { /* wait for a press */ }
  }

  start() {
    if (this.started) return;
    this.started = true;
    if (new URLSearchParams(location.search).has('mp')) this.mp.open(); // (an invite link, or a world joined from the lobby)
    this.audio.titleQuiet = false;
    this.audio.start();
    this._musicStyle();
    this.partyMusic.preload();
    this._applyVolumes();
    this.ui.hideTitle();
    this.rig.titleShots = false;
    this.setCamera(settings.camera, true);
    this.autopilot.disable();
    this.ui.setAutopilot(false);
    this.input.activity();
    this.autopilot.disable();
    // opened from a challenge link: the same course, the same boat, their ghost
    this._fpsGrace = 8;
    // opened from a daily result link: that day's challenge, with their times to beat
    const qs = new URLSearchParams(location.search);
    const dq = qs.get('daily');
    if (validKey(dq)) {
      this.daily.friend = { key: dq, ...decodeBeat(qs.get('beat')) };
      this._dailyKey = dq;
      setTimeout(() => this.ui.openMenu('daily-menu'), 300);
    } else if (!qs.has('ghost')) setTimeout(() => this.tutorial.boot(), 1500);
    const code = new URLSearchParams(location.search).get('ghost');
    const run = code && decodeChallenge(code);
    if (run) {
      setTimeout(() => {
        if (run.boat !== this.player.type) this.setBoat(run.boat);
        this.startTrial(run.course.type, run);
        this.ui.toast(`👻 Challenge: beat ${fmtTime(run.time)} on this course`, 4000);
      }, 400);
    }
  }

  /** race the best run on the course just finished */
  raceGhost() {
    const c = this._lastCourse;
    if (!c) return;
    const run = this.ghosts.bestFor(c.id) || c.run;
    if (run.boat !== this.player.type) this.setBoat(run.boat);
    this.startTrial(run.course.type, run);
  }

  /** a link to this course and its best run, to the clipboard */
  copyChallenge() {
    const c = this._lastCourse;
    if (!c) return;
    const run = this.ghosts.bestFor(c.id) || c.run;
    const url = `${location.origin}${location.pathname}?ghost=${encodeChallenge(run)}#${seedToHex(getSeed())}`;
    const done = () => this.ui.toast('🔗 Challenge link copied: send it to a friend', 3000);
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => window.prompt('Copy this link:', url));
    else window.prompt('Copy this link:', url);
  }

  // ---- music: the adaptive score or the playlist ----
  _musicStyle() {
    if (!this.started && !this.audio.ctx) return;
    if ((settings.musicStyle || 'adaptive') === 'adaptive') { this.music.stop(); this.score.start(); }
    else { this.score.stop(); this.music.start(); }
  }

  // ---- the daily challenge ----
  _renderDaily() {
    const key = this._dailyKey || dayKey();
    const f = this.daily.friend.key === key ? this.daily.friend : {};
    this.ui.renderDaily({
      key, today: key === dayKey(), pretty: prettyDay(key), boat: PLAYER_BOATS[dailyBoat(key)].name,
      streak: this.daily.streak, playedToday: this.daily.playedToday, best: this.daily.best(key),
      friend: Object.fromEntries(Object.entries(f).filter(([k]) => DAILY_EVENTS[k])),
    });
    this._loadBoard(key);
  }

  /** the shared board for the day, into the daily panel */
  async _loadBoard(key) {
    this.ui.renderDailyBoards(null);
    const b = await Leaderboard.board(key);
    if ((this._dailyKey || dayKey()) === key) this.ui.renderDailyBoards(b, settings.nick || 'Gondolier');
  }

  /** race someone's daily time trial from the board */
  async raceDailyGhost(id) {
    const key = this._dailyKey || dayKey();
    const g = await Leaderboard.ghost(key, id);
    if (!g) return this.ui.toast('That ghost has gone (or the board is offline)');
    this.startDaily('sprint', key, g.run);
    if (this.ghosts.ghost) this.ui.toast(`👻 Racing ${g.name}'s ${fmtTime(g.run.time)}`, 3000);
  }

  /** event: 'sprint' (the time trial) or 'delivery'; key: the day */
  startDaily(event, key = dayKey(), ghost = null) {
    if (!this.started || !DAILY_EVENTS[event]) return;
    this.ui.closeMenu();
    this.ui.hideResult();
    this.attractions.stop('teleport');
    this.trials.cancel(null);
    this.deliveries.cancel(null);
    this.jobs.cancelTaxi(null, this.player);
    this.pursuit.end(null);
    this.fishing.cancel(null);
    this.festival.stop();
    this.ghosts.stop();
    this.input.resetLever();
    // the day's Venice, from the start everyone gets, in the day's boat
    const seed = dailySeed(key);
    if (seed !== getSeed()) this.regenerate(seed);
    else this.spawn();
    if (this.autopilot.enabled) { this.autopilot.disable(); this.ui.setAutopilot(false); }
    const boat = dailyBoat(key);
    if (this.player.type !== boat) this.setBoat(boat);
    this.player.vx = this.player.vz = 0;
    this._fpsGrace = 5;
    this.dailyRun = { key, event };
    if (event === 'sprint') {
      this.startTrial('sprint', ghost, seededRandom(seed ^ 0x5eed));
      if (!this.trials.active) { this.dailyRun = null; return; }
      this.ui.toast(`Daily time trial: ${prettyDay(key)}`, 2500);
      return;
    }
    // the delivery: crates aboard at the start, to the same quay for everyone
    const p = this.player, rnd = seededRandom(seed ^ 0xde11);
    const need = p.beam * 0.5 + 1.8, cands = [];
    this.jobs._around(p.x, p.z, 10, (c) => {
      for (const st of c.stands) {
        if ((st.hw ?? 99) < need) continue;
        const d = Math.hypot(st.water[0] - p.x, st.water[1] - p.z);
        if (d > 350 && d < 700) cands.push([d, st]);
      }
    });
    if (!cands.length) { this.dailyRun = null; return this.ui.toast('No delivery today in this world, sorry'); }
    cands.sort((a, b) => (a[1].id < b[1].id ? -1 : 1));
    const [dist, dest] = cands[Math.floor(rnd() * cands.length)];
    this.deliveries.startFixed(p, dest, dist, { daily: true });
    this.audio.chime(2);
    this.ui.toast(`Daily delivery: crates for ${dest.name}, ${Math.round(dist)} m away. The clock's running, and every knock costs ${KNOCK_S} s`, 4200);
  }

  _dailyDone(event, score) {
    const run = this.dailyRun;
    this.dailyRun = null;
    if (!run) return;
    const r = this.daily.record(run.key, event, score);
    const vs = r.friend ? (r.beatFriend ? ` · beat your friend's ${fmtTime(r.friend)}!` : ` · your friend's ${fmtTime(r.friend)} still stands`) : '';
    setTimeout(() => this.ui.toast(`Daily ${DAILY_EVENTS[event].toLowerCase()}: ${fmtTime(score)}${r.improved ? ' (your best today)' : ` (best ${fmtTime(r.best)})`} · ${r.streak}-day streak${vs}`, 5500), 600);
    // up on the shared board (the sprint with its ghost, so others can race it)
    if (r.improved) {
      const ghost = event === 'sprint' && this._lastCourse ? encodeChallenge(this._lastCourse.run) : null;
      Leaderboard.submit(run.key, event, score, ghost).then((res) => {
        if (res && res.rank) setTimeout(() => this.ui.toast(`${res.rank === 1 ? 'Top of the board' : `#${res.rank} of ${res.of}`} on the day's ${DAILY_EVENTS[event].toLowerCase()} board`, 3500), 6500);
      });
    }
  }

  copyDailyLink() {
    const key = this._dailyKey || dayKey();
    const beat = encodeBeat(this.daily.best(key));
    const url = `${location.origin}${location.pathname}?daily=${key}${beat ? `&beat=${beat}` : ''}#${seedToHex(dailySeed(key))}`;
    const done = () => this.ui.toast('🔗 Daily result link copied: send it to a friend', 3000);
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => window.prompt('Copy this link:', url));
    else window.prompt('Copy this link:', url);
  }

  // ---- auto quality: a level down while the frame rate stays low, back up when
  // there's room again. Only for this visit: your own pick in Settings is kept.
  _autoQuality(rawDt, paused) {
    this._fpsGrace = Math.max(0, (this._fpsGrace || 0) - rawDt);
    if (settings.autoQuality === false || paused || !this.started || document.hidden || this._fpsGrace > 0 || rawDt > 0.5) {
      this._slowT = 0;
      this._fastT = 0;
      return;
    }
    this._fpsAvg = (this._fpsAvg || 60) + (1 / Math.max(1e-3, rawDt) - (this._fpsAvg || 60)) * Math.min(1, rawDt * 1.5);
    this._slowT = this._fpsAvg < 42 ? (this._slowT || 0) + rawDt : Math.max(0, (this._slowT || 0) - rawDt * 2);
    this._fastT = this._fpsAvg > 56 ? (this._fastT || 0) + rawDt : 0;
    const level = qualityLevel();
    if (this._slowT > 8 && level > 0) {
      session.qualityCap = level - 1;
      this._applyAutoLevel(`Graphics eased to ${QUALITY_PRESETS[level - 1].name} for now to keep things smooth (Settings → Auto quality)`);
    } else if (session.qualityCap != null && this._fastT > 25 && (this._autoUps || 0) < 2) {
      // plenty of headroom: back up a level (twice at most a visit, so it can't see-saw)
      this._autoUps = (this._autoUps || 0) + 1;
      session.qualityCap = level + 1 >= settings.quality ? null : level + 1;
      this._applyAutoLevel(`Graphics back up to ${preset().name}`);
    }
  }

  _applyAutoLevel(msg) {
    this.applyQuality();
    this.ui.setSeg('m-quality', String(qualityLevel()));
    this.ui.toast(msg, 4000);
    this._slowT = this._fastT = 0;
    this._fpsAvg = 60;
    this._fpsGrace = 8;
  }

  /** no moored boat sits on a lion's boat or raft */
  _lionsKeepClear() {
    this.world.fleet.setKeepClear(this.lions.clearZones, [...this.world.cells.values()].map((c) => c.data && c.data.mooredBodies));
  }

  _toAlbum(img, name) {
    this.album.add({ img, name, hour: this.clock, boat: this.player.type, vessel: (paintFor(this.player.type).name || '').trim(), seed: seedToHex(getSeed()) });
  }

  /** a photo into the album by itself (the games at the attractions): what `cam` sees now, without the game's markers */
  photograph(name, cam = this.camera) {
    const restore = this.jobs.hideMarkers();
    this.renderer.render(this.scene, cam);
    restore();
    this._toAlbum(this._frameJpeg(), name);
  }

  /** the frame just drawn, small, as a JPEG (read straight after drawing, before the buffer clears) */
  _frameJpeg() {
    const src = this.renderer.domElement, w = 400, h = Math.round((w * src.height) / src.width), c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(src, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.8);
  }

  /** a postcard's own camera: somewhere round the boat, near or far, low or high, zoomed in or wide,
   * so the album isn't all the same view from behind. It stays over water, with a clear look at the boat */
  _postcardCam() {
    const cam = this._pcCam || (this._pcCam = new THREE.PerspectiveCamera());
    const p = this.player, L = Math.max(4, p.spec.length || 6), y0 = (p.lift || 0) + TIDE.h;
    // the boat as built (its real size, not the spec's): the camera keeps clear of it, and of anything else
    const box = new THREE.Box3().setFromObject(p.root), size = box.getSize(new THREE.Vector3());
    const reach = Math.max(size.x, size.z) * 0.5, tall = Math.max(1, size.y);
    const rc = this._pcRay || (this._pcRay = new THREE.Raycaster());
    const own = (o) => { for (let q = o; q; q = q.parent) if (q === p.root) return true; return false; };
    // nothing in the way: the first solid thing the camera sees toward the boat is the boat, and not right up close
    const sees = (from, to) => {
      const dir = to.clone().sub(from), dist = dir.length();
      rc.set(from, dir.normalize()); rc.far = dist; rc.near = 0; rc.camera = this.camera;
      const shown = (o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; }; // (hidden cells and far chunks don't count)
      const hit = rc.intersectObjects(this.scene.children, true).find((h) => h.object.isMesh && !h.object.isSprite && shown(h.object) && !(h.object.material && h.object.material.transparent && h.object.material.opacity < 0.6));
      if (!hit) return true;
      return own(hit.object) && hit.distance > Math.max(1.5, dist * 0.35);
    };
    const clear = (ax, az, bx, bz) => {
      const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 2);
      for (let i = 0; i <= n; i++) { const t = i / n; if (sdfWorld(ax + (bx - ax) * t, az + (bz - az) * t) < 0.3) return false; }
      return true;
    };
    for (let tries = 0; tries < 24; tries++) {
      const a = p.heading + Math.random() * Math.PI * 2;
      const style = Math.random();
      // close and low, a middling three-quarter, or wide and high
      // (distances from the hull's edge, heights from its own height: a big ship gets a big view)
      const d = Math.min(reach + 150, reach + Math.max(2, L * 0.25) + L * (style < 0.3 ? 0.2 + Math.random() * 0.4 : style < 0.75 ? 0.6 + Math.random() * 0.9 : 1.6 + Math.random() * 1.6)); // (not so far the fog swallows a big ship)
      const h = tall * (style < 0.3 ? 0.5 + Math.random() * 0.4 : style < 0.75 ? 0.9 + Math.random() * 0.6 : 1.6 + Math.random() * 1.4) + (style < 0.75 ? 0 : Math.min(60, L * 0.3));
      const x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d;
      if (!(p.lift > 5) && !clear(x, z, p.x, p.z)) continue;
      cam.position.set(x, y0 + h, z);
      // look at the boat, or a little past it (the view it came for)
      const past = L < 15 && Math.random() < 0.4 ? L * (0.5 + Math.random()) : 0;
      const look = new THREE.Vector3(p.x + Math.sin(p.heading) * past, y0 + Math.min(tall * 0.45, Math.max(1.2, L * 0.08)), p.z + Math.cos(p.heading) * past);
      if (!sees(cam.position, new THREE.Vector3(p.x, y0 + tall * 0.4, p.z))) continue;
      cam.lookAt(look);
      cam.fov = style < 0.3 ? 42 + Math.random() * 12 : 48 + Math.random() * 22;
      cam.aspect = this.camera.aspect;
      cam.near = this.camera.near; cam.far = this.camera.far;
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      // the boat has to be in the picture, well inside the frame (bow and stern too, for a big ship)
      const inFrame = (wx, wz) => { const v = new THREE.Vector3(wx, y0 + tall * 0.4, wz).project(cam); return v.z < 1 && Math.abs(v.x) < 0.75 && Math.abs(v.y) < 0.75; };
      const hx = Math.sin(p.heading) * L * 0.45, hz = Math.cos(p.heading) * L * 0.45;
      if (!inFrame(p.x, p.z) || (L > 15 && !(inFrame(p.x + hx, p.z + hz) && inFrame(p.x - hx, p.z - hz)))) continue;
      return cam;
    }
    return this.camera;
  }

  /** a "Follow" button for a lion lead (on a message, a radio line, or in Recent) */
  _followAction(lead) {
    if (!lead) return null;
    return {
      label: 'Follow',
      fn: () => {
        if (!this.lions.follow(lead)) return;
        this.ui.toast(`🧭 Following: ${lead.label}. The arrow up top points the way${lead.kind === 'area' ? ', and it’s circled on your map' : ''}`, 3500);
      },
    };
  }

  /** the arrow up top to the lion lead you're following (and its route, for an exact chart) */
  _updateLead() {
    const M = this.marketLead, p = this.player;
    if (M && p.type !== 'market') this.marketLead = null;
    else if (M) {
      const dx = M.x - p.x, dz = M.z - p.z, d = Math.hypot(dx, dz);
      // there: the route ends (the prompt over the helm takes over: the E to sell)
      if (d < 16) this.marketLead = null;
      else return this.ui.leadUpdate({ at: [M.x, M.z], title: M.label, dist: d, bearing: Math.atan2(dx, dz) - p.heading, sub: 'Follow the gold line, then E to sell' });
    }
    const n = this.lions.nav(this.player.x, this.player.z, this.player.heading);
    this.ui.leadUpdate(n && {
      title: n.label, at: [n.x, n.z], // (an area: its circle's centre, not the lion)
      dist: n.dist, bearing: n.bearing,
      sub: n.kind === 'exact' ? 'Exact chart: follow the gold line' : n.inside ? 'You’re in the circle: look for the glint (and the light)' : 'Head for the circle on your map',
    });
  }

  /** the lion badge by the minimap (your collection, and this world's silver lion), and your purse */
  _updateLionBadge() {
    const L = this.lions, el = document.getElementById('lion-badge');
    if (!el) return;
    const eur = Math.floor(this.jobs.earned);
    if (eur !== this._purse) { this._purse = eur; document.getElementById('purse').textContent = `€${eur.toLocaleString()}`; }
    const key = `${L.count}/${L.total}/${L.goldHere}`;
    if (key === this._lionKey) return;
    this._lionKey = key;
    el.innerHTML = `<svg class="ic"><use href="#i-lion"/></svg> ${L.count}/${L.total}${L.goldHere ? ' <b class="gold">✦</b>' : ''}`;
    el.title = `Lions: ${L.count} of ${L.total} collected${L.goldHere ? ', and this world’s silver lion' : ''}. Click for the cartographer`;
  }

  /** may you change the sky, the weather and the tide? Not in someone else's world: they follow its opener */
  _skyMine() {
    if (!this.mp.on || this.mp.isHost) return true;
    this.ui.toast('The world’s opener sets the time, the weather and the tide here', 2600);
    return false;
  }

  /** stopping for a menu, photo mode or a hidden tab is a single-player thing: in a shared world (yours open,
   *  or one you've joined) it all runs on, as it does for everyone else in it */
  get _shared() { return this.mp.on; }

  /** start (on) or stop the worker that steps a shared world while its tab is hidden; stopping says if one ran */
  _tickBehind(on) {
    const w = this._behind;
    if (!on) {
      if (w) w.terminate();
      this._behind = null;
      return !!w;
    }
    if (w) return true;
    try {
      const url = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50);'], { type: 'text/javascript' }));
      this._behind = new Worker(url);
      URL.revokeObjectURL(url);
      this._behind.onmessage = () => { if (document.hidden && this._shared) this.frame(); };
    } catch { this._behind = null; } // (no workers here: the world waits, as it used to)
    return !!this._behind;
  }

  _onTabHidden(hidden) {
    if (!hidden && !this._shared) this._tickBehind(false); // (left the shared world while away)
    if (this._shared) {
      // a shared world never stops: the browser stops drawing a hidden tab, and the game's loop with it, so a
      // worker's timer (which the browser doesn't hold back) steps the game 20 times a second meanwhile, without
      // drawing: your boat goes on, the others go by, the sound and the connection stay as they were
      if (hidden) { this._hiddenAt = performance.now(); this._tickBehind(true); return; }
      // (and should there have been no worker, the clock at least catches up on coming back)
      if (!this._tickBehind(false) && this._hiddenAt) {
        const away = (performance.now() - this._hiddenAt) / 1000;
        if (!this.mp.sky && settings.timeMode === 'cycle') this.clock = (this.clock + (away * 24) / (60 * (settings.dayMinutes || 30))) % 24;
      }
      this._hiddenAt = 0;
      return;
    }
    const els = [this.music.el, this.partyMusic.el, this.subMusic.el, this.pirateMusic.el, this.steamMusic.el, this.crashMusic.el, this.ironMusic.el, this.jawsMusic.el, this.minnowMusic.el, ...this.mp.songs.els()].filter(Boolean);
    if (hidden) {
      const p = this.player;
      if (p && !(p.lift > 2)) { // (a seaplane in the air keeps flying: stopping dead would drop it)
        p.throttle = 0;
        p.vx = p.vz = 0;
        p.yawRate = 0;
        p.boosting = false;
      }
      this._wasPlaying = els.filter((el) => !el.paused);
      this._wasPlaying.forEach((el) => el.pause());
      this.audio.ctx?.suspend();
    } else {
      if (this.started && !this.audio.muted) this.audio.ctx?.resume();
      (this._wasPlaying || []).forEach((el) => el.play().catch(() => {}));
      this._wasPlaying = null;
    }
  }

  /** the easter-egg scene playing, if one is: it owns the ship and the camera */
  get cutscene() { return this.scenes.find((s) => s.active) || null; }


  setCamera(mode, silent = false) {
    for (const s of this.scenes) s.backToChase = false; // (you picked a camera yourself)
    settings.camera = mode;
    saveSettings();
    this.rig.setMode(mode);
    this.rig.snap(this.player);
    this.ui.setSeg('m-camera', mode);
    if (!silent) this.ui.cameraToast(mode);
    // aboard a boat with a scene (the liner, the Iron Runner, the fishing boat), the cinematic camera offers it
    const scene = mode === 'cinematic' && !silent && this.scenes.find((s) => s.type === this.player.type);
    for (const s of this.scenes) if (s !== scene) s.hideOffer();
    if (scene) scene.offer();
  }

  setQuality(q) {
    settings.quality = q;
    settings.qualityPicked = true;
    session.qualityCap = null; // your pick stands (auto quality may ease it again if it must)
    this._autoUps = 0;
    saveSettings();
    this.applyQuality();
    this.world.buildAllNow(this.player.x, this.player.z);
    this._fpsGrace = 5;
    this.ui.toast(`${preset().name} graphics`);
  }

  applyQuality() {
    const p = preset();
    const r = this.renderer;
    r.setPixelRatio(p.pixelRatio);
    const shadowsChanged = r.shadowMap.enabled !== p.shadows;
    r.shadowMap.enabled = p.shadows;
    this.atmosphere.setQuality(p);
    const pr = r.getPixelRatio();
    this.water.setQuality(p, window.innerWidth * pr, window.innerHeight * pr);
    this.world.setQuality(p.detail, p.radius, p.shadows);
    this.traffic.setMax(p.traffic);
    WAKE_DETAIL.value = [0, 1, 1, 2][qualityLevel()];
    // street-lamp light pools after dark (none on Low)
    this.lampCount = p.reflections ? (p.shadowSize >= 2048 ? 12 : 6) : 0;
    this.lamps.active = this.lampCount;
    this.lamps.lights.forEach((l, i) => { l.visible = i < this.lampCount; });
    this.water.setReflect(settings.reflect ?? 0.5);
    this.ui?.setReflectEnabled(p.reflections);
    this._walkers = p.walkers; // thinned out by rain and night (see _timeOfDay)
    this.pedestrians.setMax(p.walkers);
    if (shadowsChanged) this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
  }

  _applyVolumes() {
    this.audio.vol.master = settings.master;
    this.audio.vol.engine = settings.engine;
    this.audio.vol.ambience = settings.ambience;
    this.audio.vol.music = settings.musicOn === false ? 0 : settings.music ?? 0.45;
    this.audio.applyVolumes();
    this.music.apply();
    this.score.apply();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    if (this.photo) this.photo.resize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const pr = this.renderer.getPixelRatio();
    this.water.resize(w * pr, h * pr, preset());
    this.spray.setViewport(h * pr, this.camera.fov);
  }

  setTimeMode(m, silent = false) {
    settings.timeMode = m;
    if (PRESET_HOURS[m] !== undefined) this.clock = PRESET_HOURS[m];
    if (m === 'custom') settings.hour = this.clock;
    saveSettings();
    this.ui.setTime(m, this.clock);
    if (!silent) this.ui.toast({ cycle: 'Time passes: day, dusk and night', day: 'Midday', golden: 'Golden hour', night: 'Night', custom: `Time stopped at ${fmtClock(this.clock)}` }[m] || '');
  }

  /** game hours per real second (0 when the time is stopped) */
  _hourRate() {
    return settings.timeMode === 'cycle' ? 24 / (60 * (settings.dayMinutes || 30)) : 0;
  }

  /** the hour a cinematic scene set at night wants here: 'own' while you play one, another player's scene's hour
   *  when you're near it (NIGHT_NEAR), else null */
  _sceneNight() {
    if (this.scenes.some((s) => s.active && !s.watching && s.NIGHT != null)) return 'own';
    for (const r of this.mp.others.values()) {
      const S = r.fx && r.fx.scene;
      if (S && S.active && S.NIGHT != null && S.near(NIGHT_NEAR)) return S.NIGHT;
    }
    return null;
  }

  // the clock, and everything that follows it: sky, light, lamps, nav lights
  _timeOfDay(dt) {
    // a cinematic scene set at night: yours holds the hour it set (whoever's world it is); another player's, near
    // you, gives you its hour too, and your own back after. Otherwise: in someone else's world, their clock; or yours
    const sc = this._sceneNight();
    if (sc === 'own') { /* (the scene put the clock where it wants it, and puts it back after) */ } else if (sc != null) {
      if (!this._skyHeld) this._skyHeld = { clock: this.clock, at: performance.now() };
      this.clock = sc;
    } else {
      if (this._skyHeld) { // (theirs is over: your own clock again, as far on as it would have gone)
        const away = (performance.now() - this._skyHeld.at) / 1000;
        this.clock = (this._skyHeld.clock + away * this._hourRate()) % 24;
        this._skyHeld = null;
      }
      const theirs = this.mp.skyClock(dt, this.clock);
      if (theirs != null) this.clock = theirs;
      else if (settings.timeMode === 'cycle') this.clock = (this.clock + (dt * 24) / (60 * (settings.dayMinutes || 30))) % 24;
    }
    const a = this.atmosphere;
    a.setHour(this.clock);
    // weather on top of the hour's light
    const W = this.weather;
    W.rate = this._hourRate();
    const turned = W.update(dt, this.clock, this.camera);
    W.apply(a);
    if (turned && this.started) { this.ui.toast(turned); this.radio.weather(turned); }
    if (W.bolt) this.audio.thunder(W.bolt.delay, W.bolt.close);
    // the tide follows the moon, and storms pile water on top
    if (!this._tideInit) { this._tideInit = true; this.tide.snap(this.clock, W.lv); }
    const tev = this.tide.update(dt, this.clock, W.lv);
    if (tev && this.started) this.ui.toast(tev === 'alta' ? '🌊 Acqua alta! The water is over the fondamenta, and the low bridges are too low for tall boats' : 'The acqua alta is going down', 4000);
    if (this.ui.menuOpen) this.ui.setTideLabel(this.tide.label());
    this.world.fleet.setTide(TIDE.h);
    this.world.setTide(TIDE.h);
    this.spray.points.position.y = TIDE.h;
    this.audio.setRain(W.lv.rain);
    this._crowdT = (this._crowdT || 0) - dt;
    if (this._crowdT <= 0 && this._walkers !== undefined) {
      this._crowdT = 2;
      // the city's day: who is out on the water, and how many people on the quays
      const ph = cityPhase(this.clock);
      if (ph !== this._phase) {
        const first = !this._phase;
        this._phase = ph;
        this.traffic.setSchedule(ph);
        if (!first && this.started && this.radio && settings.radio !== false) this.radio.say(`City desk: ${ph.line}.`);
        const el = document.getElementById('m-city');
        if (el) el.textContent = ph.line;
      }
      this.pedestrians.setMax(Math.round(this._walkers * (1 - 0.75 * W.lv.rain) * ph.people * (TIDE.h > 0.85 ? 0.45 : 1)));
    }
    const n = a.night;
    this.renderer.toneMappingExposure = a.exposure;
    this.world.setNight(n);
    this.world.city.sky(a.hemi.color, this.scene.fog.color); // (in the windows)
    this.lions.setNight(n);
    this.water.setNight(n);
    setLampNight(n);
    FOAM_LIGHT.value = 1 - 0.72 * n; // white wake and spray would glow in the dark
    const on = (this._navOn = setNavNight(n));
    this.player.setNight(on);
    this.traffic.setNight(on);
    this._lampT = (this._lampT || 0) - dt;
    if (this._lampT <= 0) {
      this._lampT = 0.4;
      this._lampList = [];
      if (n > 0.2) this.world.near(this.player.x, this.player.z, 2, (d) => { for (const l of d.lampsW || []) this._lampList.push(l); });
    }
    this.lamps.update(dt, this.player, this._lampList, this.lampCount ? n : 0);
    if (this.ui.menuOpen) this.ui.setClock(this.clock);
  }

  // One fixed step of the water world: who is steering what, then everything
  // moves, then collisions settle who pushed whom (physics/collide.js).
  /**
   * Physics runs at a fixed 60 Hz; screens often run faster (120 Hz) or out of
   * step with it. Drawn where the last step left them, boats would move on
   * some frames and not others, a judder that reads as a double image at
   * speed. So they're drawn this fraction (a) of the way from the step before
   * to the last one. (A jump, such as a teleport, isn't blended.)
   */
  _blend(a) {
    const p = this.player;
    const lerpPose = (o) => {
      if (o.px === undefined || Math.abs(o.x - o.px) + Math.abs(o.z - o.pz) > 30) { o.rx = o.x; o.rz = o.z; o.rh = o.heading; return; }
      o.rx = o.px + (o.x - o.px) * a; o.rz = o.pz + (o.z - o.pz) * a;
      o.rh = o.ph + Math.atan2(Math.sin(o.heading - o.ph), Math.cos(o.heading - o.ph)) * a;
    };
    lerpPose(p);
    for (const b of this.traffic.boats) lerpPose(b);
  }

  /** the player as the camera should see it: the blended pose (see _blend) */
  /** the cinematic camera's subject: your boat, or, while the cruise ship's helicopter is up, the helicopter
   * (framed like a small aircraft: the shots cut to it when it lifts off and back to the ship when it lands) */
  _cineSubject(body, dt) {
    const S = this.abilities && this.abilities.special;
    const h = this.rig.mode === 'cinematic' && S && S.subject ? S.subject(dt) : null;
    if (!h) return body;
    const v = this._heliView || (this._heliView = { type: 'heli', L: 14, noWalls: true, spec: { length: 14, halfBeam: 2 } });
    v.x = h.x; v.z = h.z; v.heading = h.heading; v.lift = h.y - TIDE.h; v.vx = h.vx; v.vz = h.vz;
    v.speed = Math.hypot(h.vx, h.vz); v.pitch = 0; v.roll = 0;
    return v;
  }

  _viewBody() {
    const p = this.player;
    if (p.rx === undefined) return p;
    const v = this._view && Object.getPrototypeOf(this._view) === p ? this._view : (this._view = Object.create(p));
    v.x = p.rx; v.z = p.rz; v.heading = p.rh;
    return v;
  }

  _physicsStep() {
    const p = this.player, fleet = this.world.fleet;
    p.px = p.x; p.pz = p.z; p.ph = p.heading; // (for drawing between steps: see _blend)
    const obs = this.obstacles, moor = (this._moor ||= []);
    obs.length = 0; moor.length = 0;
    this.world.near(p.x, p.z, p.L > 40 ? 2 : 1, (d) => {
      for (const o of d.obstaclesW) obs.push(o);
      for (const m of d.mooredBodies) moor.push(m);
    });
    // (the edge of land a scene left is no wall to the duck boat: it drives up onto it)
    if (!(p.lift > 2)) for (const o of EXTRA_OBSTACLES) if (Math.abs(o.x - p.x) + Math.abs(o.z - p.z) < 200 && !(o.land && p.type === 'duck') && !(o.play && this.attractions.on?.hold)) obs.push(o); // (nor a game's stand to the boat moored by it while you play)
    const ctrl = this.autopilot.enabled
      ? this.autopilot.drive(p, { bodies: [...this.traffic.boats, ...moor], obstacles: obs }, STEP)
      : { throttle: this.input.throttle, steer: this.input.steer, boost: this.input.boost };
    // the gondola is rowed: your strokes are its throttle (the autopilot rows by itself)
    if (p.type === 'gondola' && !this.autopilot.enabled) {
      ctrl.throttle = this.rowing.throttle;
      const kick = this.rowing.takeKick();
      if (kick) { p.yawRate += kick; p.rollVel += kick * 0.8; }
    }
    p.unlimitedBoost = !this.trials.active;
    if (p.unlimitedBoost) p.boost = 1;
    const held = this.attractions.holding; // (a game at an attraction has the controls: attractions/)
    if (this.cutscene || held || this.gunfire.sinking) { ctrl.throttle = 0; ctrl.steer = 0; ctrl.boost = false; }
    if (held && this.attractions.on.hold) this.attractions.moor(p, STEP);
    this.oreDock.moor(p, STEP, ctrl.throttle);
    p.step(STEP, this.abilities.preStep(STEP, p, ctrl));
    this.mp.step(STEP, p); // (another player's boat: knocked like any other)
    this.deepSubs.step(STEP, p);
    // the tide: too high to get under some bridges, too low for deep hulls in the narrow rii
    if (this.tide.bridges(p)) this._tideMsgT = 2.5;
    this._hwT = (this._hwT || 0) - STEP;
    if (this._hwT <= 0) {
      this._hwT = 0.5;
      const [gx, gz] = toGrid(p.x, p.z);
      const e = nearestEdge(gx, gz);
      this._hw = e ? edgeHW(...edgeBetween(e.a, e.b)) : 99;
    }
    this._shallow = this.tide.shallow(p, this._hw);
    if (this._shallow && p.speed > 2.5) { const k = 1 - STEP * 0.8; p.vx *= k; p.vz *= k; }
    this.traffic.step(STEP, p, this.world);
    fleet.step(STEP);
    // regatta rivals: race along the course; your place from how far along it you are
    const R = this.regatta;
    if (R.active) {
      const pr = R.progress(p.x, p.z, this._raceI || 0);
      this._raceI = pr.i;
      R.step(STEP, this.trials.state === 'countdown', pr.s, this.trials.time);
      this.trials.place = R.place(pr.s);
    }
    // collisions: a moored boat that gets touched wakes up and starts swinging
    const pair = (A, B) => {
      const bx = B.x, bz = B.z, ax = A.x, az = A.z;
      collidePair(A, B);
      if (B.moored && (B.x !== bx || B.z !== bz)) fleet.wake(B);
      if (A.moored && (A.x !== ax || A.z !== az)) fleet.wake(A);
    };
    const airborne = p.air > 0.6 || p.lift > 2; // a dinghy hop clears the other boats (and the seaplane flies over them)
    // (something afloat, like the trench's dive station, has only water under it: a sub with its tower under slips beneath)
    if (!p.noWalls) for (const o of obs) if (!(o.float && p.subTop > 1.5)) collideAnchored(p, o);
    if (!airborne) {
      // hit a boat with the police watching (or hit the police) and they come after you
      const hit = (b) => {
        if (passesUnder(p, b)) return; // (a sub under water: the hulls go over it, the big ships' keels excepted)
        const vx = p.vx, vz = p.vz;
        pair(p, b);
        const dv = Math.hypot(p.vx - vx, p.vz - vz);
        if (dv > 0) this.pursuit.hit(p, b, dv);
      };
      for (const b of this.traffic.boats) hit(b);
      for (const m of moor) hit(m);
    }
    // the rivals bump into you, each other, the traffic and the posts like anyone else
    const rv = R.rivals;
    for (let i = 0; i < rv.length; i++) {
      const a = rv[i].b;
      if (!airborne && !p.submerged) pair(p, a);
      for (let j = i + 1; j < rv.length; j++) pair(a, rv[j].b);
      for (const b of this.traffic.boats) pair(a, b);
      for (const o of obs) collideAnchored(a, o);
      for (const m of moor) pair(a, m);
    }
    const tb = this.traffic.boats;
    for (let i = 0; i < tb.length; i++) {
      const b = tb[i];
      for (let j = i + 1; j < tb.length; j++) pair(b, tb[j]);
      for (const o of b.ctx.obstacles) collideAnchored(b, o);
      for (const m of b.ctx.bodies) if (m.moored) pair(b, m);
    }
    fleet.collideAwake(pair);
  }

  // Wedged in (say a vaporetto swapped in across a narrow canal): pushing the
  // throttle for a while without getting anywhere, or the hull jammed into a
  // wall, offers a way out. Not in a game at an attraction: W is often the game's there, with the boat lying still, and T
  // is the way out of any of them. Nor on the ore dock's lines.
  _watchStuck(dt) {
    const p = this.player, tied = !!this.attractions.on || !!this.oreDock.lines;
    if (tied) this._stuckT = this._jamT = 0;
    const pushing = !tied && Math.abs(this.autopilot.enabled ? p.throttle : this.input.throttle) > 0.4;
    const show0 = this._rescueShown;
    this._stuckT = pushing && p.speed < 0.5 ? (this._stuckT || 0) + dt : Math.max(0, (this._stuckT || 0) - dt * 2);
    this._jamT = !tied && (p.wallPen || 0) > 0.25 ? (this._jamT || 0) + dt : Math.max(0, (this._jamT || 0) - dt * 2);
    const show = !tied && !this.trials.active && (this._stuckT > 3.5 || this._jamT > 2 || (show0 && p.speed < 1.5));
    if (show !== show0) { this._rescueShown = show; this.ui.showRescue(show); }
  }

  /** teleport to safety: a covered bridge (or a grand canal for a boat too big for it) */
  rescue() {
    const p = this.player;
    this._stuckT = this._jamT = 0;
    if (p.spec.openWaterOnly) this.teleport('lake');
    else {
      this.teleport('bridge');
      if (!this.boatFits(p.type)) this.teleport('grand');
    }
    this._rescueShown = false;
    this.ui.showRescue(false);
  }

  // 0 in open water, 1 squeezed between close walls (drives reverb)
  /** everything heard from somewhere (audio/space.js): your ears are at your boat, facing the way the camera looks
   *  (in the cinematic shots, whose camera is off somewhere, the way the boat goes) */
  _listen(dt) {
    const S = this.audio.space, p = this.player;
    if (!S || this.audio.ctx.state !== 'running') return;
    const d = this.camera.getWorldDirection(this._facing ||= new THREE.Vector3()), l = Math.hypot(d.x, d.z);
    const own = this.rig.mode === 'cinematic' || !!this.cutscene || l < 0.05;
    S.update(dt, { x: p.x, y: TIDE.h + 1.5 + (p.lift || 0), z: p.z, fx: own ? Math.sin(p.heading) : d.x / l, fz: own ? Math.cos(p.heading) : d.z / l, under: !!p.submerged });
    const others = this.mp.on ? [...this.mp.others.values()] : [];
    this.audio.engines.update(dt, others, this.started ? this.traffic.boats : [], [...this.fortress.engines, ...others.flatMap((r) => (r.fx?.heli ? [r.fx.heli.sound] : []))]);
  }

  _enclosure() {
    const b = this.player;
    const rx = Math.cos(b.heading), rz = -Math.sin(b.heading);
    let total = 0;
    for (const sg of [-1, 1]) {
      let d = 16;
      for (let t = 1; t <= 16; t += 1.5) {
        if (sdfWorld(b.x + rx * t * sg, b.z + rz * t * sg) < 0.3) { d = t; break; }
      }
      total += d;
    }
    return Math.max(0, Math.min(1, 1 - (total - 6) / 22));
  }

  /** t: the screen's own time for this frame. Not when the code got round to it: after a busy frame that runs late by
   *  a few ms, and at a plane's speed a few ms is a metre or two too far on this frame and too short on the next */
  frame(t = performance.now()) {
    const now = t;
    const rawDt = Math.max(0, now - this.last) / 1000;
    const dt = Math.min(0.05, rawDt);
    this.last = now;
    const paused = !this._shared && (this.ui.menuOpen || this.photo.active); // (a shared world never stops)
    // the sky's controls: the opener's alone in someone else's world
    const skyLock = `${this.mp.on && !this.mp.isHost}/${this._shared}`;
    if (skyLock !== this._skyLock) { this._skyLock = skyLock; this.ui.setSkyLocked(this.mp.on && !this.mp.isHost, this._shared); }
    // the Boats menu's model of your boat: shown while that menu is open, rebuilt as its look changes
    const bp = this.ui.openPanel === 'boats-menu';
    if (bp !== this.boatPreview.open) { if (bp) this.boatPreview.show(this.player.type); else this.boatPreview.hide(); }
    this.boatPreview.update(this.player.type);

    this.input.update(dt);
    this._autoQuality(rawDt, paused);
    // rowing the gondola: strokes from the keys / trigger / Row button
    const rowing = this.started && this.player.type === 'gondola' && !this.autopilot.enabled && !paused;
    if (rowing) this.rowing.update(dt, this.input, !!this._rowPress);
    this._rowPress = false;
    this.player.rowAnim = rowing ? this.rowing.anim : null;
    this.ui.setRowMeter(rowing && !this.fishing.active ? { phase: this.rowing.phase, last: this.rowing.last, lastT: this.rowing.lastT, combo: this.rowing.combo, zone: Rowing.zone } : null);
    if (this.started && this.autopilot.enabled && this.input.manual) {
      this.autopilot.disable();
      this.ui.setAutopilot(false);
      this.ui.toast('Autopilot off');
    }

    if (!paused) {
      // rough water: storms, worse out in the open (handling, swell, slams; see player.js)
      const lv = this.weather.lv;
      this.player.chop = Math.min(1, (lv.storm || 0) * (0.45 + 0.55 * this.player.sea) + (lv.rain || 0) * 0.1);
      this.traffic.chop = this.player.chop;
      this.acc += dt;
      while (this.acc >= STEP) {
        this.acc -= STEP;
        this._physicsStep();
        this.distance += this.player.speed * STEP;
      }
      this._blend(this.acc / STEP);
      for (const s of this.scenes) s.update(dt);
      this.castaway.update(dt); // (the castaways' fire)
      // after a scene, the first touch of the throttle brings back the chase camera
      if (this.scenes.some((s) => s.backToChase) && this.input.throttle > 0.1) {
        for (const s of this.scenes) s.backToChase = false;
        if (this.rig.mode === 'cinematic') this.setCamera('chase');
      }
      const pl = this.player;
      this._bumped = this._bumped || pl.bump > 0.6;
      if (pl.bump > 0.6) {
        this.audio.bump(pl.bump);
        this.jobs.bump(pl.bump);
        // a buzz in the hand on phones that can (Android; iPhones ignore it)
        if (IS_TOUCH && navigator.vibrate) navigator.vibrate(Math.round(Math.min(70, 12 + pl.bump * 22)));
        this.rig.addShake(Math.min(0.5, pl.bump * 0.12));
        this.input.rumble(Math.min(1, pl.bump * 0.18), Math.min(1, pl.bump * 0.25), 90 + Math.min(250, pl.bump * 40));
        if (pl.bumpNormal) {
          const [nx, nz] = pl.bumpNormal;
          this.spray.burst(pl.x - nx * pl.beam * 0.5, pl.z - nz * pl.beam * 0.5, nx, nz, Math.min(3, pl.bump * 0.6));
        }
      }
      if (pl.slam) {
        // the bow slamming into a storm wave
        const fx = Math.sin(pl.heading), fz = Math.cos(pl.heading);
        this.spray.burst(pl.x + fx * pl.L * 0.4, pl.z + fz * pl.L * 0.4, fx, fz, Math.min(2.5, 0.8 + pl.slam * 2));
        this.rig.addShake(Math.min(0.35, pl.slam * 0.3));
        this.audio.bump(0.8 + pl.slam * 1.5);
        this.input.rumble(0.35 + pl.slam * 0.6, 0.2 + pl.slam * 0.3, 160);
        if (this.hull) this.hull.slam(pl.slam);
        pl.slam = 0;
      }
      if (pl.boosting && !this._wasBoosting) this.audio.whoosh();
      // a low hum in the hands while boosting
      if (pl.boosting) this.input.rumble(0.05, 0.12 + Math.min(0.2, pl.speed * 0.006), 120);
      this._wasBoosting = pl.boosting;
      // out of the water (flying, or the duck boat ashore): no spray, no wake
      const dry = pl.noWalls || (pl.wallSdf && pl.lift > 0.3) || pl.submerged || !!this.cutscene; // (and a sub under water, or your boat put aside for a scene)
      const wet = dry ? 0 : pl.type === 'hydrofoil' ? 1 - Math.min(0.8, pl.lift) : 1; // (up on its foils, only they cut the water)
      if (!dry) this.spray.emitBoat('player', dt, {
        x: pl.x, z: pl.z, heading: pl.heading, speed: pl.forwardSpeed, yawRate: pl.yawRate,
        throttle: pl.throttle, boosting: pl.boosting, L: pl.L, beam: pl.beam,
      }, wet);
      this.player.bump = 0;
      this.player.updateVisual(dt);
      this.regatta.updateVisual(dt, !!this._navOn);
      this.wake.update(dt, pl, wet);
      this.traffic.update(dt, this.player);
      this.air.update(dt, this.player, this.atmosphere.sunDir, this.atmosphere.night || 0);
      this.heliEscorts.update(dt, this.player, this.abilities.special && this.abilities.special.flying, this.atmosphere.night || 0);
      this.carrierDeck.update(dt);
      this.fortress.update(dt, { player: this.player, clock: this.clock, night: this.atmosphere.night || 0 });
      this.oreDock.update(dt, { player: this.player, night: this.atmosphere.night || 0 });
      this.attractions.update(dt);
      this.gunfire.update(dt);
      {
        // wakes reaching the moored boats, the traffic and you
        const P = this.player, src = (this._waveSrc ||= []);
        src.length = 0;
        src.push({ x: P.x, z: P.z, vx: P.vx, vz: P.vz, speed: P.speed, L: P.L, id: 'player' });
        for (const b of this.traffic.boats) if (Math.abs(b.x - P.x) + Math.abs(b.z - P.z) < 160) src.push({ x: b.x, z: b.z, vx: b.vx, vz: b.vz, speed: Math.abs(b.speed), L: b.spec.L, id: b.id });
        this.wakeWaves.update(dt, { sources: src, moored: this._moor || [], traffic: this.traffic.boats, player: P, fleet: this.world.fleet, chop: P.chop });
      }
      this.pursuit.update(dt, this.player);
      this.fishing.update(dt, this.player);
      this.wildlife.update(dt, this.player, !!this._openWater, (this.atmosphere.night || 0) > 0.6);
      if (this.started) this._festMsg = this.festival.update(dt, this.clock, this.atmosphere.night || 0, this.player, this.camera);
      if (this.started) {
        this.abilities.update(dt, this.player);
        this.fires.update(dt, this.player);
        this.airJobs.update(dt, this.player, this.abilities.special);
        this.townJobs.update(dt, this.player, this.clock, !!this.abilities.special?.flying);
        this.salvage.update(dt, this.player);
      }
      if (this.started) {
        this.lions.update(dt, this.player);
        {
          // the minimap's route: to the fare's stand or the delivery, else the next trial gate
          const dest = this.jobs.markers.find((m) => m.kind === 'dest'), gate = this.trials.upcoming[0];
          const lead = this.marketLead || (this.lions.lead && this.lions.lead.kind === 'exact' ? this.lions.lead : null);
          const goal = this.mapPin || this.airJobs.goal || this.townJobs.goal || dest || this.abilities.lineMarker || (gate ? { x: gate.x, z: gate.z } : null) || lead;
          // (a pin you dropped is always routed to, even with the route line turned off)
          let path;
          if (this.abilities.special?.flying && goal) {
            // flying: as the crow flies, not round the canals
            path = this.guide.path = [[this.player.x, this.player.z], [goal.x, goal.z]];
            this.guide.goal = null;
          } else path = this.guide.update(dt, this.player, settings.guideRoute === false && !this.mapPin && !this.airJobs.goal && !this.townJobs.goal ? null : goal);
          this._pinUpdate(path);
        }
        this._updateLionBadge();
        this._updateLead();
        this.quayLife.update(dt, { world: this.world, player: this.player, hour: this.clock, lv: this.weather.lv, night: this.atmosphere.night || 0 });
        this.riverWorks.update(dt, this.player);
        this._regionToast(dt);
        this.achievements.travel(this.player.speed * dt, this.player.type);
        this.achievements.update(dt);
      }
      if (this.started) {
        this.radio.update({ dt, player: this.player, traffic: this.traffic, pursuit: this.pursuit, tide: this.tide, weatherLv: this.weather.lv, clock: this.clock });
        this.tutorial.update(dt, this.camera);
        // a daily run ends when its trial or delivery does (finished, cancelled, or swapped for something else)
        if (this.dailyRun && !this.trials.active && !this.deliveries.job) this.dailyRun = null;
      }
      this.pedestrians.update(dt, this.world, this.player);
      this.birds.update(dt, this.world, this.player);
      this.spray.update(dt);
      this.world.wind = Math.min(1, 0.22 + this.weather.lv.storm * 0.75 + this.weather.lv.rain * 0.15);
      this.world.animate(dt, this.camera);
      {
        const W = this.weather.lv, night = this.atmosphere.night || 0;
        this.navLights.update(dt, this.world, this.player, Math.min(1, Math.max(0, (night - 0.25) / 0.4) + W.fog * 0.9), TIDE.h);
        this.searchlight.update(dt, this.player, Math.min(1, 0.25 + W.fog * 0.8 + W.rain * 0.4), TIDE.h);
        // fog: the vaporetti sound their horns out in the murk
        if (W.fog > 0.5 && this.started) {
          this._fogHornT = (this._fogHornT ?? 6) - dt;
          if (this._fogHornT <= 0) {
            this._fogHornT = 14 + Math.random() * 18;
            const P = this.player;
            const v = this.traffic.boats.filter((b) => b.type === 'vaporetto' || b.type === 'barge' || b.type === 'cruise').map((b) => [Math.hypot(b.x - P.x, b.z - P.z), b]).sort((a, b) => a[0] - b[0])[0];
            const [d, b] = v || [180 + Math.random() * 250, null];
            const bx = b ? b.x : P.x + Math.cos(Math.random() * 6.3) * d, bz = b ? b.z : P.z + Math.sin(Math.random() * 6.3) * d;
            this.audio.fogHorn(b || { x: bx, z: bz });
          }
        }
        // the first time it gets properly dark, a word about the searchlight
        if (night > 0.6 && !this._lightHinted && this.started && !this.searchlight.on) {
          this._lightHinted = true;
          this.ui.toast(`🔦 It's dark: ${keyName(keyFor('searchlight'))} switches on your searchlight`, 4000);
        }
      }
      if (this.started) {
        this.trials.update(dt, this.player);
        this.race.update(dt);
        // record the run, and sail the ghost alongside
        const T = this.trials;
        if (T.state === 'running') this.ghosts.record(dt, T.time, this.player, T.active_i);
        if (T.active) this.ghosts.update(T.state === 'running' ? T.time : 0);
        else if (this.ghosts.boat || this.ghosts.rec) { this.ghosts.stop(); this.ghosts.abort(); }
      }
    }

    // without the city's worker the cells are built here, so many ms a frame. Flying at 200 kn the city goes by a
    // cell every two thirds of a second: double time, so it keeps up
    const fast = this.player.speed > 45 ? 2 : 1;
    // a plane goes by a cell in as little as an eighth of a second: the full detail only close round it, so the builder
    // keeps up, and the far scenery's blocks of houses carry the city out to the fog (pushed well back, below)
    const cap = PLANES.includes(this.player.type) ? 3 : Infinity;
    if (cap !== this.world.cap) { this.world.cap = cap; this.world.center = [NaN, NaN]; } // (queue it all again)
    const here = this.attractions.focus || this.player; // (a hang glider's away from its boat: attractions/)
    this.world.update(here.x, here.z, this.started ? 5 * fast : 12, here.vx, here.vz);
    if (!this.started) {
      const pct = this.world.loading;
      this.ui.setLoading(pct ? `Building the city… ${pct}` : '');
      this.ui.setReady(pct < 12);
    }

    const [ox, oy] = this.input.takeOrbit();
    if (!this.photo.active) this.rig.orbit(ox, oy, this.input.dragging);
    // in the cockpit you are the driver: hide their body so it never blocks the view
    this.player.driver.visible = !this.player.info?.hideDriver && (this.rig.mode !== 'cockpit' || !!this.player.info?.eyeBehind); // (the cruise ship: you stand behind the captain)
    this.player.root.updateMatrixWorld(true);
    // smoke from the cruise ship's and the liner's funnels: a plume when you
    // open the throttle and she's gathering way, a wisp at a steady speed
    {
      const p = this.player, fn = p.info?.funnels;
      const acc = dt > 0 ? (p.speed - (this._smokeSp ?? p.speed)) / dt : 0;
      this._smokeSp = p.speed;
      if (fn && !this.cutscene && !paused && p.throttle > 0.1) this.funnelSmoke.emit(p.tilt, fn, acc > 0.03 ? 2 + 4 * p.throttle : 0.5, dt, p.vx, p.vz);
      this.funnelSmoke.update(paused ? 0 : dt);
    }
    // fishing: keep the view you've turned to (to see the float past the boat) until you drive off
    if (this.fishing.active) this._fishHold = true;
    else if (this.player.speed > 1.2) this._fishHold = false;
    this.rig.holdOrbit = this._fishHold;
    if (this.photo.active) this.photo.update(dt);
    else if (this.cutscene) this.cutscene.camera(dt);
    else if (this.attractions.on?.hold) this.attractions.on.camera(this.camera, this.ui.menuOpen && !this._shared ? 0 : dt);
    else { const cdt = this.ui.menuOpen && !this._shared ? 0 : dt; this.rig.update(cdt, this._cineSubject(this._viewBody(), cdt), this.autopilot.enabled ? this.autopilot.path : null); } // (a menu holds the camera still too, playing alone)
    // on the title the autopilot cruises on: on a camera cut, bring it quietly back near the start if it has
    // wandered off, so you begin near 0, 0 (in whichever world is showing) without a jump when you press start
    if (this.rig.shotCut) {
      this.rig.shotCut = false;
      if (!this.started) { const s = findStart(), p = this.player; if (Math.hypot(p.x - s.x, p.z - s.z) > 250) this.spawn(); }
    }
    this.mp.update(dt);
    this.deepSubs.update(dt);
    this._timeOfDay(paused ? 0 : dt);
    this.atmosphere.update(paused ? 0 : dt, this.camera, here); // (a menu stops the clouds)
    {
      // around the giant islands the air clears: push the fog right back and
      // fill the distance with low-detail scenery
      const [pgx, pgz] = toGrid(here.x, here.z);
      const base = this.atmosphere.baseFog;
      let far = nearGiant(pgx, pgz, 900) ? Math.max(base, 1500) : base;
      // aboard the 380 m carrier the fog stands well back, or it swallows the far end of your own ship
      if (this.player.type === 'carrier') far = Math.max(far, 1600);
      // up in the seaplane: the view opens out with height (to ~2 km at cruise), the far scenery filling in
      // the lagoons, islands and city beyond. Only in clear air, though: in fog or a storm you fly in it, blind
      const alt = here !== this.player ? here.lift : this.player.noWalls ? this.player.lift || 0 : 0;
      if (alt > 8) far = Math.max(far, base + (Math.min(2100, base + alt * 17) - base) * this.weather.clearAir);
      // (the planes: further still, near the camera's 3 km reach, for the whole city spread out below)
      if (PLANES.includes(this.player.type) && alt > 8) far = Math.max(far, base + (2800 - base) * this.weather.clearAir);
      far *= this.weather.fogMul;
      // the Iron Runner's gale: thick, but not so thick it hides the ship from the scene's camera
      if (this.cutscene === this.ironStorm) far = Math.max(far, 650);
      this.atmosphere.setFogTarget(far, this._snapFog ? 10 : dt);
      this._snapFog = false;
      const fog = this.atmosphere.fogFar;
      // cells past the fog's far edge would only draw fog colour: skip them (a few times a second)
      this._cullT = (this._cullT || 0) - dt;
      if (this._cullT <= 0) { this._cullT = 0.25; this.world.cull(this.camera.position, fog); }
      this.farLod.update(pgx, pgz, fog > base * 1.15 ? fog + 100 : 0, this.world.cells);
    }
    wind.storm = Math.min(1, (this.player.chop || 0) * 1.3); // (a storm blows a gale for the sailboat)
    this.water.update(paused ? 0 : dt, this.camera.position, Math.min(1, this.player.sea + this.player.chop * 0.9), Math.min(1, (this.player.chop || 0) * 1.3));
    this.underwater.update(paused ? 0 : dt, this.camera, this.player, this.atmosphere, this.water, this.atmosphere.night || 0);
    this.partyMusic.update(dt);
    this.subMusic.update(dt);
    this.pirateMusic.update(dt);
    if (this.bigMap) this._drawBigMap(dt);

    const [gx, gz] = toGrid(this.player.x, this.player.z);
    const pci = Math.floor(gx / S), pcj = Math.floor(gz / S);
    const nearOpen = cellOpen(pci, pcj);
    // how open is the water around us: drives swell; a "lake" = open cell with all 8 neighbours open
    let openN = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (cellOpen(pci + a, pcj + b)) openN++;
    // room for the barge (anywhere with the space: see roomFor), checked a few times a second
    this._roomT = (this._roomT || 0) - dt;
    if (this._roomT <= 0) { this._roomT = 0.8; this._inLake = sdfWorld(this.player.x, this.player.z) > 25 && this.roomFor('barge', true) != null; } // (just here: B searches round about)
    this._openWater = openN === 9;
    const seaT = Math.min(1, 0.12 + openN / 9);
    this.player.sea += ((nearOpen ? seaT : 0.12) - this.player.sea) * Math.min(1, dt * 0.5);
    if (this.started && !paused) { this._prompts(dt); this._watchStuck(dt); }
    // the flight panel (in the seaplane, the helicopters and the planes), a few times a second
    {
      const sp = this.started && ['seaplane', 'heli', ...LENT].includes(this.player.type) && this.abilities.special;
      const now = performance.now();
      if (sp && sp.instruments) {
        if (!(now - (this._flT || 0) < 120)) { this._flT = now; this.ui.setFlight(sp.instruments(this.player)); }
      } else if (this._flShown) this.ui.setFlight(null);
      this._flShown = !!(sp && sp.instruments);
      // ...and the dive panel in a submarine
      const sub = this.started && this.abilities.special && this.abilities.special.ping && this.abilities.special.instruments ? this.abilities.special : null;
      if (sub) { if (!(now - (this._dvT || 0) < 120)) { this._dvT = now; this.ui.setDive(sub.instruments(this.player)); } }
      else if (this._dvShown) this.ui.setDive(null);
      this._dvShown = !!sub;
      // the deep trenches round about, for the water's colour (they're a kilometre or two apart at most)
      if (!(now - (this._deepT || 0) < 500)) {
        this._deepT = now;
        const p = this.player, [gx, gz] = toGrid(p.x, p.z);
        this.water.setDeep(deepWaterNear(gx, gz).map((d) => { const [x, z] = layout.toWorld(d.g[0], d.g[1]); return { x, z, R: d.R, rim: d.rim }; }));
      }
    }
    // the wind panel (only while sailing)
    const sailing = this.started && this.player.sailing;
    if (sailing) {
      const L = windNow(), pl = this.player;
      this.ui.setWind(true, windRel(pl.heading), `${L.name} · ${L.kn} kn`, Math.max(0, pl.throttle) * pl.sailEff, pl.sailEff < 0.3);
    } else if (this._windShown) this.ui.setWind(false);
    this._windShown = sailing;
    const encl = this._enclosure();
    this.audio.update(dt, this.player, encl, nearOpen);
    this._listen(dt);
    if (this.started && !paused) this.hull.update(dt, this.player, { rain: this.weather.lv.rain, sea: this.player.sea });
    if (this.started) {
      this._scapeT = (this._scapeT || 0) - dt;
      if (this._scapeT <= 0) {
        this._scapeT = 0.5;
        this._cafes = [];
        this.world.near(this.player.x, this.player.z, 1, (d) => { for (const c of d.cafesW || []) this._cafes.push(c); });
      }
      this.scape.update(dt, {
        hour: this.clock, night: this.atmosphere.night || 0, p: this.player, enclosure: encl, nearOpen,
        gondolas: this.traffic.boats.filter((b) => b.type === 'gondola'), cafes: this._cafes || [],
      });
    }
    const pl = this.player, F = this.festival;
    // the festa band on the barge: heard within ~450 m, and close in it takes over from the music
    const song = !!ownSong(this); // (aboard a boat with a song of its own you hear only that: no band, no background music)
    const band = this.festaBand.update(dt, F.on && !!F.site && this.started, F.site, song ? null : { x: pl.x, z: pl.z, heading: pl.heading });
    const own = song || !!this.cutscene || band > 0.35;
    this.music.duck(own ? 0 : 1); // (a hidden boat's own song, a scene and the festa band take its place, for whoever's aboard: someone near a boat with a song keeps their music)
    this.music.tick(dt);
    this.score.duck(own ? 0 : 1);
    const nearFesta = F.on && F.site && Math.hypot(F.site.x - pl.x, F.site.z - pl.z) < 700 && band < 0.05; // (the score's festa colour: out of the band's earshot)
    // where you are, for the music's style (a few times a second is plenty)
    if (!(this._placeT > 0)) {
      this._placeT = 1.5;
      const reg = regionAtPoint(...toGrid(pl.x, pl.z));
      this._musicPlace = this.abilities.special?.flying ? 'air'
        : reg && reg.type === 'town' ? reg.kind
        : this._openWater ? 'lagoon' : 'city';
    }
    this._placeT -= dt;
    // (this went missing once and the score sat on one loop: it's what makes it adaptive)
    this.score.setMood({ speed: pl.speed / Math.max(3, pl.vTop || 10), chase: this.pursuit.stars, festa: nearFesta ? 1 : 0, night: this.atmosphere.night || 0, place: this._musicPlace || 'city' });
    this.score.tick(dt);

    this.ui.updateHud(
      this.player.speed, this.distance,
      this.autopilot.enabled ? this.player.throttle : this.input.throttle,
      this.player.boost, this.player.boosting,
      this.input.idleSeconds > 4 && !this.trials.active,
    );
    if (this.started) {
      const now = performance.now(); // wall clock: a slow frame rate shouldn't make the label lag
      if (!(now < this._whereT)) { this._whereT = now + 400; this._updateWhere(); }
      if (this.bigMap && !(now < this._xyT)) { this._xyT = now + 150; this._updateXY(); }
      // the minimap redraws everything it shows: 30 times a second is plenty (20 on Low)
      if (!(now < this._miniT)) {
        this._miniT = now + (qualityLevel() === 0 ? 50 : 33);
        this.minimap.draw({ player: this.player, traffic: this.traffic, world: this.world, gates: this.trials.upcoming, parkingDone: this.parking.done, markers: this._markers(), guide: this.guide.path, pin: this.mapPin });
      }
      // (and gets the zoomed-out big map ready in the background)
      if (!this.bigMap) this.minimap.warm(this.player, qualityLevel() === 0 ? 0.8 : 1.5);
    }
    if (document.hidden) return; // (stepped behind a hidden tab, in a shared world: nothing to draw)
    this.wakeSwell.update(this.renderer, this.player, qualityLevel() === 3);
    // photos show the place, not the game's markers (the viewpoint ring and its camera, beams, gates)
    const clean = this.photo.active || !!this._snapCb;
    const restore = clean ? this.jobs.hideMarkers() : null;
    const gatesShown = clean && this.trials.gates.beam.visible;
    if (clean) this.trials.gates.beam.visible = false;
    if (this.photo.active) this.photo.render();
    else this.renderer.render(this.scene, this._snapCb ? this._postcardCam() : this.camera);
    if (restore) restore();
    if (gatesShown) this.trials.gates.beam.visible = true;
    if (this._snapCb) {
      const cb = this._snapCb;
      this._snapCb = null;
      cb(this._frameJpeg());
    }
  }
}

Object.assign(Game.prototype, mapMethods, actionsMethods, boatsMethods, travelMethods, lionsMethods, hudMethods);
