<p align="center">
  <img src="public/favicon.svg" alt="Acqua Lenta icon" width="112" height="112" />
</p>

<h1 align="center">Acqua Lenta</h1>

<p align="center">An endless motorboat drive through a procedurally generated Venice, in the browser.</p>

Infinite canals, lakes and Tuscan-style islands at golden hour, built with [three.js](https://threejs.org) and
[Vite](https://vite.dev). Everything (buildings, boats, textures, sound) is generated in code.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run preview    # production build + server.js, http://localhost:3000
```

## Controls

| | Keyboard | Gamepad | Touch |
| --- | --- | --- | --- |
| Throttle / reverse (while held) | `W` / `S` | RT / LT | throttle lever (right; stays put) |
| Steer | `A` / `D` | left stick | left stick |
| Gondola: row a stroke (in time with the oar) / back stroke | tap `W` / `S` | RT / LT | Row button |
| Fishing: cast / strike / reel (stopped on open water) | `J` | | tap prompt / panel |
| Photo mode (free camera, focus, filters) | `O` | | gear → Photo |
| Boost | `Shift` | A | Boost button |
| Autopilot | `P` | X | ship's wheel |
| Camera (chase / cockpit / cinematic) | `C` | Y | spyglass |
| Speed trial / cancel trial or fare | `T` | | gear → Trials |
| Cycle boats | `V` | | menu |
| Wind direction / strength (sailboat) | `[` `]` / `-` `=` | | wind panel |
| Barge (on a big lake) | `B` | | tap prompt |
| Map, minimap, HUD, mute, fullscreen | `M`, `N`, `H`, `K`, `F` | tap the minimap | |
| Menu | `Esc` | Start | gear |
| Searchlight (after dark) | `Q` | LB | Light button |

Every key can be changed in the Controls panel (click a key, press the new one). Gamepads rumble on knocks,
slams and boost (Settings → Accessibility).

## What's in it

- **Boats:** skiff (tiny and yellow, ~27 kn), dinghy (sky blue, ~40 kn), twin-engine runabout (racing red, ~62 kn), sailboat
  (wind-driven, ~14 kn on a reach), gondola (rowed, ~4.5 kn), and a 104 m barge on the lakes.
- **Fan boat:** a flat-bottomed airboat in oxblood and gold leaf, ~38 kn. A caged propeller pushes it and three
  air rudders in the blast steer it, so there's nothing in the water to grip: throttle up to turn hard, and in a
  turn at speed it slews sideways and glides. Drifts are scored (`🌀 Drift`), with a best kept.
- **Paint shop** (Boats panel): hull, trim and upholstery colours per boat, a flag at the stern (Serenissima,
  tricolore, regatta, pennant) and a name painted across the transom; they show in photos. Gold leaf and the golden
  lion flag unlock once you find every lion.
- **Lions of St Mark:** twelve winged bronze lions on stone plinths, hidden on the fondamenta round the start of
  each Venice. They glint as you pass; each one pays €25. The trophy cabinet counts them and points to the nearest.
- **Trophy cabinet** (Log → cup): 28 bronze, silver and gold medals (fares, deliveries, three-star parking, a
  trial gold, a regatta win, escaping the police, daily streaks, lions, distance, the whole fleet, a storm run,
  a long drift, a secret one…). A medal pops up when you win one.
- **Living city:** the day has a timetable. Rubbish boats at dawn, market boats and rush-hour vaporetti in the
  morning, a quieter afternoon, an evening rush, empty water at night; the quays fill and empty with it
  (Time menu shows the hour's line).
- **Water:** wakes travel out and rock the moored boats, the traffic and you; drawn wakes fold back off the quay
  walls. Storms make the water choppy: the bow slams, small boats get knocked about and lose speed.
- **Things to do** (all on the minimap): speed trials, a regatta against three rival crews, water-taxi fares, deliveries
  from the loading docks (bigger boats carry more, knocks break the goods), parking berths, message bottles, postcard
  viewpoints (kept in the postcard album).
- **Police:** ram a police boat, or hit any boat with one watching, and it chases you with lights and siren.
  Ram a police boat and several more are called in. Keep crashing and the wanted level climbs to 3 stars (a
  roadblock under a bridge ahead too). Get 220 m from the nearest police boat for a bounty; stop with one on your
  stern and you're fined. The chasing boats flash red and blue on the minimap (on its rim when they're further off).
- **Taxi passengers** have names and requests (a train to catch, seasick, carrying a cake, sightseeing, thrill-seeking)
  that set the clock and the tip.
- **Ghosts:** after a Sprint, Grand Tour or Regatta, race your best run on that same course, or copy a challenge
  link (`?ghost=…#seed`) for a friend to race it.
- **Tides:** the water rises and falls; storms bring acqua alta (flooded fondamenta, low bridges too low for tall
  boats); at low water the deep boats scrape in the narrow rii. Pick a level in Time & weather.
- **Lagoon:** fishing (catch log in the album, sold at the market), herons, cormorants and jumping fish.
- **Festa nights:** fireworks launched from a fireworks barge moored out on open water (or in a wide canal), and a
  lantern procession you can join (some nights, or from the Time menu).
- **Daily challenge:** a new Venice every day (its seed comes from the date), the same boat for everyone, a time
  trial and a delivery run. Best times and a day streak stay on the device; a result link
  (`?daily=2026-12-20&beat=sprint.41.3#seed`) lets a friend race your times.
- **Rowed gondola:** tap ahead each time the oar comes forward (the green zone on the rhythm bar). In rhythm it
  glides at full speed; early or mashed strokes are weak and swing it off line. The autopilot rows by itself.
- **Radio & hails:** gondoliers call "Oé!" round corners, water taxis toot if you sit in their way, and Radio
  Venezia (top left) brings weather alerts, acqua alta warnings with the city's siren, festa nights, police calls
  in a chase and the odd time check. Settings → Radio & hails.
- **Tour:** a five-step tutorial on the first visit (drive, a taxi fare, a postcard, a fishing line), with an
  arrow to each target; Settings → Replay the tour.
- **Photo mode:** free camera, depth of field, exposure, vignette and film looks; saves full size + an album copy.
- **World:** canal mazes, lakes with islands, docks, vaporetto stops, traffic, pigeons, rotating lighthouses.
- **Time & weather:** a day/night cycle (or fixed midday, golden hour or night) with sun, moon and stars; lamps, lit
  windows and boat navigation lights after dark; clear skies, rain, fog and thunderstorms. `?time=night` and
  `?weather=rain` in the link pick them.
- **Sound:** synthesized engines and water, bells striking the hour, gondoliers singing, café chatter, gulls, crickets.
- **Music:** an adaptive score (synthesized: accordion and strings when idling, a pulse at speed, drums in a chase,
  a tarantella on festa nights) or the classical playlist. Settings → Music style; its own volume slider.
- **Performance:** city blocks beyond ~220 m are built without facade detail, blocks lost in the fog aren't
  drawn, and Auto quality (on by default) eases the graphics down a level while the frame rate stays under
  ~42, for that visit only (your own pick in Settings is kept), and back up when there's room again.
- **Menus:** one bar across the top, icons only (hover for the name). Left, *Voyage*: Boats, Teleport, Trials,
  Daily, Time, Tide planner, Photo. Right, *Helm*: autopilot, boat quirk, camera view; *Log*: postcard album, trophy cabinet, controls,
  Settings. The middle stays free for the trial and job panels. On phones: the gear, then the links at the top.
  Settings has the seed, graphics (incl. water reflections), sound and the logbook. Icons are brass line drawings
  (`index.html`, `<symbol id="i-…">`) shared by the bar, the touch buttons and the menus.
- **Life on the quays:** washing lines that sway with the wind, fishermen casting from the fondamenta (home
  after dark or in the rain), cats on moored boats that watch you pass, and on warm dry afternoons kids
  jumping off the quay, swimming back and climbing out to go again.
- **Sound of the hull:** water slapping the bow, ropes creaking when you sit by a quay, rain drumming on the
  deck or the cabin roof, echoes off nearby walls and a hollow ring under bridges.
- **Night navigation:** a searchlight (`Q`), red and green posts at canal mouths and amber lights on the
  lagoon's bricole that blink after dark and in fog, and vaporetti sounding their fog horns.
- **Tide planner** (top bar): the next 24 hours of water from the moon and the weather forecast, acqua alta
  windows and the level at which your boat stops fitting under the low bridges. In acqua alta, people
  stranded on the flooded quays (pink on the map) pay to be ferried to the raised walkways.
- **Daily leaderboard:** finish a daily event and your best goes up on the day's shared board (opt out in the
  Daily panel); race anyone's time trial ghost from it.
- **Accessibility:** captions for sounds and the radio, a colour-blind minimap palette, larger text,
  remappable keys, rumble on or off.
- **Lantern procession** on festa nights: gondolas row a wide circle round the fireworks barge; join the
  circle, going its way, to win the Festa trophy.
- **Seeds:** the city comes from the hex seed in the URL (`/#715b8c74`). Share the link to share the city.

### Regions

Beyond the city and open lagoon, the world also grows ten kinds of region, each in a lagoon of its own that blends into the surrounding water: a fishing town, a painted island village, a glassworks district, a salt marsh, fish farms, abandoned islands, a barrier beach, a walled shipyard, a mainland port with a long arched causeway, and a river with working locks and swing bridges. Each one has a teleport. The teleport menu is split into City, Towns, Lagoon and Shores, and each place has a small bird's-eye picture (`public/tp/`). Each region's water hugs its own land rather than opening out into a great round lake, and now and then two regions sit side by side in shared water. The posts with lamps (bricole) on open water now mark channel lines between waypoints instead of standing about at random.

## Code layout

```
src/core/        game loop, settings, seeded RNG
src/world/       layout (canal graph + distance field), cells, landmarks, islands, lagoon channels, textures, streaming
src/world/regions/  the ten region kinds, one file each (+ kit.js helpers, index.js placement, riverWorks.js locks & bridges)
src/boats/       models, player physics, traffic, wake, spray
src/missions/    trials, regatta, parking, taxi / bottles / viewpoints, deliveries, police, fishing, ghosts, daily + leaderboard client
api.js           the daily leaderboard API (server.js and the Vite dev server)
src/navigation/  route + pilot (shared by autopilot and traffic), open water
src/environment/ sky, time of day, weather, night lights, water
src/physics/     masses and momentum collisions
src/camera/ src/input/ src/audio/ src/life/ src/ui/
```

## Deploy (Railway)

`railway.json` builds with `npm run build` and serves `dist/` with the zero-dependency `server.js`. Idle cost is
kept near zero: `sleepApplication` is on, the service is capped at 0.5 vCPU / 256 MB, and restarts are limited.
Also set a usage limit in the Railway dashboard.

The daily leaderboard (`api.js`, also served by the Vite dev server) is the only state on the server. It is
kept in memory (yesterday to tomorrow, 50 per event, one entry per player, rate-limited, 64 KB bodies), so it
is cleared when the service sleeps. To keep it across restarts, attach a Railway volume and set `DATA_DIR`
to its mount path: the boards are saved there as `leaderboard.json`, a few seconds after each change.

```bash
npm i -g @railway/cli && railway login
railway init && railway up && railway domain
```

## Credits

[three.js](https://github.com/mrdoob/three.js) (MIT, including `waternormals.jpg`) ·
[nipplejs](https://github.com/yoannmoinet/nipplejs) (MIT)

Background music: seven freely licensed recordings from Wikimedia Commons, including
Mendelssohn's Venetian gondola songs, Chopin's Barcarolle and Vivaldi's slow movements.
Barcarolle, Op. 60 by Musopen (CC BY 3.0); Venetian Boat Song No. 1 by FAE Piano cafe
(CC BY 3.0); Lute Concerto RV 93, II. Largo by Paul De Bra (CC BY 4.0); the others are CC0
or public domain. Full list and sources: [`public/music/CREDITS.md`](public/music/CREDITS.md), and in the game at `/credits.html` (Menu → Credits).
