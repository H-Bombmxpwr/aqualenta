# Architecture

<p class="lede">A single-page three.js game, organised by feature, with no framework and two runtime
dependencies.</p>

## The stack

| Piece | What for |
| --- | --- |
| [three.js](https://threejs.org) 0.187 | Rendering: scene, materials, the water reflector, shadows. |
| [Vite](https://vite.dev) | Dev server with hot reload, and the production bundle in `dist/`. |
| [nipplejs](https://github.com/yoannmoinet/nipplejs) | The touch joystick. |
| `server.js` | A zero-dependency Node static server for `dist/`, plus the leaderboard API. |
| Web Audio API | All sound effects and the adaptive score, synthesized live. |

No TypeScript, no UI framework and no bundled assets beyond a water normal map, the favicon, the classical
playlist and the teleport pictures. Every model, texture and sound is made in code.

## Folders

Code is grouped by **feature**, one folder per area of the game:

```text
src/
  main.js            entry: creates the Game, wires dev helpers
  core/              game.js (the loop and the glue), settings.js, rng.js (seeded hashing and noise)
    game/            more of Game's methods by topic: actions, boats, map, travel, lions, hud
  world/             the city: layout, cells, islands, giant islands, landmarks, streaming; below/ is what's
                     under the water (seabed, natural shores, footings down to the bed),
                     far LOD, lagoon channels, finder (teleport spots), showcase (teleport shots)
  world/regions/     the twelve region kinds, one file each, plus kit.js, index.js and riverWorks.js
  boats/             player physics, boat specs, models, traffic, moored fleets, wakes, spray, paint, funnel smoke,
                     and one file each for the boats with a mechanism of their own (hydrofoil,
                     fireboat, duckboat, seaplane, seaHeli, garbageBarge, submarine; the carrier: carrierModel,
                     carrier (launch, the parked carrier, landings, crashes) and jet) plus the cruise ship's and the
                     hidden ocean liner's, Iron Runner's (ironRunner.js, with its ore over the side) and fishing boat's
                     (fishingBoat.js: the boat, the shark and its barrel, and its chum-and-harpoon quirk) models
  navigation/        routes through the canal graph, open-water courses, the shared pilot, autopilot,
                     the minimap's guide line (guide.js: A* over the canal junctions)
  physics/           capsule collisions and momentum, masses
  missions/          trials, regatta, jobs (taxi, bottles, viewpoints), deliveries, parking, police,
                     fires (the fireboat's call-outs), salvage (junk for the garbage barge), fishing, ghosts, lions (the quest, the
                     cartographer's charts, rumours for the radio and passengers), trophies, daily challenge, leaderboard client
  environment/       sky and atmosphere, time of day, weather, wind, tides, water, night lights, underwater view
  life/              pedestrians, birds, wildlife, quay life, dock workers, festival, radio, schedule
  audio/             synthesized sound, hull sounds, soundscape, music, the adaptive score
  camera/            the camera rig (chase, cockpit, cinematic)
  easter/            the hidden boats' extras (L): the party yacht's model, galleon.js (the black galleon and its
                     roll-over), partyMusic.js (their songs), and maidenVoyage.js, the hidden
                     liner's iceberg scene (cinematic camera in the liner, with public/easter/boat-crash.mp3), and ironStorm.js, the
                     Iron Runner's storm (cinematic camera aboard it, with public/easter/boat-iron.mp3 from 60 s: a gale, three big
                     waves from astern, a bow-first dive, the break, the stern keel up); while one plays (game.cutscene) it drives
                     the ship and the camera, and V ends it; and sharkAttack.js, the fishing boat's shark (public/easter/boat-jaws.mp3:
                     a fin circling in, the ram, the shark up on the stern tearing it away, the boat going down by the stern).
                     boatScene.js is what all three scenes share (the offer card, the camera, the time,
                     weather and song, putting it all back, and a watching copy of another player's: net/fx.js); game.scenes lists every scene. All of them turn the searchlight off and
                     hide any lion while they play
  input/             keyboard, gamepad and touch, key bindings
  ui/                HUD, menus, minimap, photo mode, album, hints, tutorial, styles
  net/               multiplayer, the game's side: the connection, the other players' boats, chat, the Worlds
                     panel, and the chat and name filter (shared with the server)
  dev/               development-only tools (thumbnails.js)
api.js               the daily leaderboard API (used by server.js and the Vite dev server)
mp.js                the multiplayer relay: rooms per seed over WebSockets, and GET /api/worlds
server.js            production static server
index.html           the page: HUD, menus, and the brass SVG icon set (<symbol id="i-…">)
public/              static files: favicon, credits page, music, teleport pictures (tp/)
docs/                these docs (Sphinx)
```

## The game object

`src/core/game.js` holds the single `Game` instance. Some of its methods live in `src/core/game/`, one
file per topic (`actions.js` for every key and button, `boats.js` for choosing a boat and the big ships,
`map.js` for the big map, `travel.js` for teleports, `lions.js` for the collection, `hud.js` for the prompt
line and the tide panel); each exports an object of methods that `game.js` mixes into `Game.prototype`, so
`this` is the game everywhere. Its constructor builds everything:
- the renderer, scene and camera
- the `World` streamer, water, atmosphere and weather
- the player, traffic, the moored fleet and life on the quays
- missions, audio and UI

It wires them together with small hook objects, such as `{ ui, audio, spray }`.

Each animation frame runs `frame()`, which runs these steps in order:

1. **Input**: read the keyboard, gamepad and touch, and dispatch one-shot actions (`action(a)`).
2. **Time and weather**: advance the clock (`_timeOfDay`), weather, wind and tide.
3. **Physics**: fixed steps (`_physicsStep`). Player thrust and steering, wall collisions against the
   distance field, boat-on-boat impulses and moored bodies.
4. **The world**: `world.update(x, z, budget, vx, vz)` streams cells in and out ahead of the boat, then
   culls cells lost in the fog. Above 45 m/s (the seaplane) the budget doubles and the lead point looks
   further ahead (2.4 s of travel). In the air the fog is pushed back with height, and the far scenery
   (`world/farLod.js`) fills in the distance.
5. **Everything alive**: traffic, quay life, wildlife, the river works (locks and swing bridges), missions,
   the police, and the festival.
6. **Camera, audio and HUD**: the camera rig, engine and ambience, prompts, the minimap, and the seaplane's
   flight panel. The rig is carried along with the boat's velocity before easing, so it doesn't trail at
   speed, and its cinematic shots are framed from the boat's height (`lift`), not the water's.
7. **Render**: one `renderer.render(scene, camera)`, or photo mode's own pipeline.

`_autoQuality` watches the frame rate and steps the graphics preset down (and back up) for the visit.

## Determinism

The world is a **pure function of the seed**. Nothing about the city is stored: every canal, house, island and
region is recomputed from `hash(...)` and `vnoise(...)` in `core/rng.js` whenever it's needed. That's what
lets the world be endless, what makes a seed in a link enough to share a city, and why the minimap can show
places that haven't been built yet.

The rules that keep it deterministic:

- **No `Math.random()` for anything about the world.** Use `hash(a, b, salt)` for a single value, or
  `rngFrom(a, b, c)` for a small seeded stream.
- **Every random choice has its own salt.** The third argument, e.g. `hash(I, J, 9800)`, keeps unrelated
  choices from moving together.
- **Level of detail must not change the dice.** A cell is rebuilt with more detail as you get closer. If the
  detail code draws from the same random stream as the layout, the houses would change when the cell is
  rebuilt. So each building seeds its own streams from where it stands: one for its shape and colours, and
  one only for the details a plainer build leaves out. See {doc}`world-generation`.
- **Live things may be random.** Traffic, pedestrians, spray and fish bites use `Math.random()`. They're not
  part of the city.

## Coordinate spaces

**Grid space** is the city's own plan: a square grid of 72 m cells (`S`), where canals run along grid lines.
**World space** is where things are drawn. A smooth two-octave noise **warp** (`toWorld` / `toGrid` in
`world/layout.js`) bends one into the other, so canals curve and nothing looks like a grid.

Generation code works in grid space. The `MeshBuilder` applies the warp when it emits vertices. Physics,
the camera and the boats live in world space. `toGrid` inverts the warp with six fixed-point iterations.
Over a short span the warp is close to a straight move, but across a long single model it bends visibly.
So the shipyard's 170 m giant (`world/regions/arsenale.js`) is built with the builder's warp switched off
(`b.warped = false`, world coordinates from `toWorld` of its middle). Its collision shape goes through
`toWorld` the same way, so the boats bump the hull they see.

## Talking between modules

There is no event bus. Modules take what they need in their constructor, either a few hooks or the scene, and
`Game` calls their `update(dt, …)` each frame. The UI calls back into the game through a hook object (`onTeleport`,
`onSeed`, `onQuality`…), set up in the `UI` constructor.

## Persistence

Everything the player keeps lives in `localStorage`, under keys starting `acqua-lenta-`:
- settings and key bindings
- best times and ghosts
- the postcard album and catch log
- trophies and the daily streak
- the lion collection (`acqua-lenta-lions-v3`): the core lions by id, for good; golden lions and
  charts per seed. Older saves (v2 by index, v1 twelve per seed) become as many core lions as they had
- paint jobs

The only server state is the daily leaderboard (see {doc}`../operate/leaderboard-api`).
