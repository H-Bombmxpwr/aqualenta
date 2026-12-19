<p align="center">
  <img src="public/favicon.svg" alt="Acqua Lenta icon: a little boat on a canal at sunset" width="128" height="128" />
</p>

<h1 align="center">Acqua Lenta</h1>

An endless, relaxing motorboat drive through procedurally generated Venetian canals, in the browser.
It's inspired by the infinite-drive feel of *Slow Roads*, adapted to water: a little outboard dinghy,
narrow canals that open into wide waterways and lagoon basins, gondolas, bridges, pigeons and church bells,
all in a fixed golden hour.

When you want more pace, open the throttle and hit **boost**: spray flies off the bow, a rooster tail
kicks up behind, and you can race the clock through floating gates in **speed trials**.

### Features

- **Four boats:** a nimble *skiff*, the all-round *dinghy*, a bigger, faster *runabout* with a side console, and a
  *gondola* rowed by a gondolier: slow and graceful, with no engine noise.
  Pick one in the menu. Top speeds: gondola about 4.5 kn, skiff 35 kn, dinghy 45 kn, runabout 62 kn, barge 59 kn.
- **Barge:** out on a big lake, press `B` (or tap the prompt) to take a 104 m motor freighter, with chase, cinematic
  and wheelhouse cockpit views. It's heavy: it takes about a minute to reach 59 kn and slows when you
  come off the throttle. Press `B` again to switch back. Switching boats always starts you from a standstill.
- **Boost:** hold `Shift` for steady extra thrust, about 10 seconds' worth. The blue meter under the throttle
  refills when you let go. Once it runs dry, boost stays off until you release the key.
- **Boat physics:** pitch and roll are damped springs. The bow lifts through the planing hump, the stern
  squats when you accelerate and the bow dips when you back off. Planing hulls bank into turns, swell rocks
  the boat (more on open water), and knocks jolt the hull.
- **Parking:** berths with blue poles and a **P** sign line the wider quays. Line up with the quay and stop
  inside to park, scored with 1 to 3 stars for alignment, centring and a clean approach. They show on the minimap.
- **Water taxi:** passengers wait at yellow **TAXI** stands (yellow dots on the minimap). Pull up and stop next
  to one and they climb aboard. Then follow the yellow beam and the minimap diamond to their stand across town.
  Arrive before the clock runs out for a tip. Your earnings are saved. `T` cancels a fare.
- **Message bottles:** green dots on the minimap, found in the city's canals (never out on the lakes). Drive through one to read its message.
- **Postcard viewpoints:** orange rings on the grand canals. Stop inside one to take a photo.
- **Logbook:** the menu shows your earnings, bottles, postcards and parking count.
- **Docks:** pontoons where workers carry crates onto cargo boats, and covered vaporetto stops where
  passengers walk on and off.
- **Speed trials:** *Sprint* (about 0.6 km), *Grand Tour* (about 1.5 km), and *Time Attack*, which is endless:
  every gate buys more time. You're placed on the line just before the first gate and held through the
  3-2-1 countdown. Follow the orange light beam; press `T` (or the on-screen cancel button) to quit.
  Gold, silver and bronze medals are awarded, and personal bests are saved per world.
- **Minimap:** heading-up and circular. It shows canals, bridges, other boats and the trial route. Toggle with `N`.
- **Other boaters:** gondolas, water taxis, topi, speedboats, police and ambulance boats, other dinghies,
  and vaporetti on the wide canals. They keep right, give way and throw their own spray.
- **Buildings:** on High graphics, facades get bump-mapped stucco plus real relief: string courses,
  sills, pilasters, rusticated bases and deep cornices. The skyline mixes bell towers, domed churches, brick Gothic
  churches, crenellated Gothic palaces, Renaissance palazzi with obelisk balustrades, medieval tower
  houses, Arsenale-style gate towers, and lighthouses out in the lagoon.
- **Seeded worlds:** type a seed or roll a random Venice from the menu. The city is one big continuous maze
  of canals broken by large lakes, with lighthouses whose beams sweep around.
- **Teleport:** menu → *Teleport* jumps to the nearest **grand canal** or **open water** (a big lake). Press again
  for the next one along.
- **Settings:** water spray (Off / Low / Medium / High), graphics quality, minimap, units and volumes.
- Autopilot, three camera modes, synthesized engine, water and ambient sound, and desktop, gamepad and touch controls.

Built with [three.js](https://threejs.org) and [Vite](https://vite.dev). No art or audio files except one
water normal map: buildings, boats, textures and sounds are all generated in code.

## Play locally

```bash
npm install
npm run dev        # dev server with hot reload, http://localhost:5173
```

Production build served the same way Railway serves it:

```bash
npm run preview    # builds to dist/ and runs server.js on http://localhost:3000
```

## Controls

| Action | Keyboard | Gamepad | Touch |
| --- | --- | --- | --- |
| Throttle (only while held: forward / reverse) | hold `W` / `S` or `↑` / `↓` | RT / LT | left thumb joystick (up/down) |
| Steer | `A` / `D` or `←` / `→` | left stick | left thumb joystick (left/right) |
| Boost | hold `Shift` | A | hold the Boost button |
| Start a sprint trial / cancel trial | `T` | | menu → Speed trials |
| Minimap on/off | `N` | | menu → Minimap |
| Take the barge / back to your boat (on a big lake) | `B` | | tap the prompt |
| Autopilot | `P` | X | ⛵ button |
| Camera (chase / cockpit / cinematic) | `C` | Y | ◉ button |
| Look around | drag the mouse | right stick | drag on the right side |
| Menu / settings | `Esc` | Start | ☰ button |
| Hide HUD, mute, fullscreen | `H`, `M`, `F` | Back (HUD) | |

Steering or moving the throttle while the autopilot is on takes back control. The autopilot is
disabled during speed trials.

## Seeds

Every Venice comes from a 32-bit seed kept in the URL hash, e.g. `https://your-app/#715b8c74`.
Share the link to share the exact same city. In the menu, under **World**, type a seed (1 to 8 hex digits)
and press **Generate**, or press **Random world** to roll a new one. Trial bests are saved per seed.

## Project layout

```
index.html               page shell: title screen, HUD, menu, touch controls
server.js                zero-dependency static server for dist/ (used in production)
public/                  static assets (favicon, waternormals.jpg from three.js examples)
src/
  main.js                entry point
  core/
    game.js              wires every module together; main loop (fixed 60 Hz physics)
    settings.js          user settings + Low/Medium/High quality presets (localStorage)
    rng.js               seeded hashing, value noise, seed <-> URL helpers
  world/
    layout.js            the procedural city: canal graph, warp, land slabs, distance field
    finder.js            finds the nearest grand canal / big lake (menu teleport)
    cell.js              geometry for one grid cell: quays, buildings, bridges, details
    landmarks.js         campanili, domed + brick Gothic churches, Arsenale towers, lighthouses
    roofs.js             merlons, balustrades with obelisks, pyramid and flat roofs
    facadeDetail.js      High-quality facade relief (string courses, sills, pilasters, cornices)
    meshbuilder.js       merges triangles into one BufferGeometry, applying the warp
    textures.js          canvas-generated facade texture atlas + matching bump map
    world.js             streams cells in and out around the player within a time budget
  environment/
    atmosphere.js        sky (three.js Sky addon), sun + shadows, hemisphere light, fog
    water.js             reflective water (three.js Reflector + patched Phong material)
  boats/
    models.js            low-poly boats (dinghy, skiff, runabout, gondola, taxi, topo,
                         speedboat, police/ambulance, vaporetto) and figures; TRAFFIC_SPECS
    playerBoats.js       the three player boats: handling stats, camera distance, hull outline
    player.js            player boat physics, boost and soft collisions
    spray.js             pooled spray particles: bow spray, rooster tail, turn sheets, bump splashes
    wake.js              V-shaped foam wake
    traffic.js           AI boats that roam the canal network
  navigation/
    pathFollower.js      waypoint following on the canal graph (shared by AI + autopilot)
    autopilot.js         drives the player's boat, avoids obstacles, recovers if stuck
  missions/
    trials.js            speed trials: route generation, timing, medals, saved bests
    parking.js           parking berths: detection, scoring, on-water outline
    jobs.js              water-taxi fares, message bottles, postcard viewpoints
    places.js            seed-pure placement of taxi stands, bottles and viewpoints
    gates.js             floating checkpoint gates + light beam
  life/
    pedestrians.js       instanced walkers on quays and bridges
    dockWorkers.js       crate carriers and vaporetto passengers at docks
    birds.js             pigeons that scatter, gulls overhead
  camera/
    cameraRig.js         chase, cockpit and cinematic cameras
  input/
    input.js             keyboard, gamepad, touch joystick (nipplejs), drag-to-look
  audio/
    audio.js             Web Audio synthesis: engine, water, reverb, bells, gulls
  ui/
    ui.js, style.css     HUD, toasts, menu, trial HUD + results
    minimap.js           heading-up canvas minimap
```

### How the world works

- The city sits on an infinite square grid (`S = 72 m`). Each grid line segment may be a canal.
  At least two canals meet at every junction, so there are no dead ends. Some whole grid lines are wide
  "major" canals, and low-frequency noise turns clusters of cells into open-water basins.
- Each land cell is a rectangular slab, shrunk away from the canals on its sides. Collisions use the
  signed distance to these slabs, so physics, camera and audio share one cheap query: `sdfWorld(x, z)`.
- Grid space is mapped to world space through a smooth noise warp (`toWorld` / `toGrid`), so the canals
  curve gently and never look like a grid.
- Everything is a pure function of the seed, so cells can be built in any order and rebuilt identically.

### Extending

- **New building or prop:** add a function in `world/cell.js` that writes into one of the cell's
  `MeshBuilder`s (`facade`, `plain` or `glow`), then call it from `buildCell`.
- **New landmark:** add a builder to `world/landmarks.js` and give it a range of `special` values in `buildCell`.
- **New AI boat type:** add a model to `boats/models.js`, plus an entry in `TRAFFIC_SPECS` and in `TRAFFIC_WEIGHTS`.
- **New player boat:** add an entry to `PLAYER_BOATS` in `boats/playerBoats.js` and a button in the menu's `#m-boat`.
- **New trial mode:** add an entry to `TRIALS` in `missions/trials.js` and a `.trial-btn` in the menu.
- **New sound:** add a method to `audio/audio.js` and trigger it from `core/game.js`.
- **Quality settings:** edit `QUALITY_PRESETS` in `core/settings.js`.
- In the browser console, `__game` exposes the running game (e.g. `__game.regenerate(0x1234)`).

## Deploying to Railway

The game runs entirely in the browser. Railway only serves static files, using `server.js`: no framework,
no dependencies, about 30 MB of RAM, responses gzipped once and cached in memory.

Files Railway uses:

- `railway.json`: build (`npm run build`), start (`node server.js`), health check (`/healthz`) and cost guards.
- `Procfile`: `web: node server.js` (fallback start command).
- `package.json` `engines`: Node 20 or newer.

### Keeping it cheap when left running

`railway.json` already sets:

- `sleepApplication: true`: the service sleeps after a period with no traffic and wakes on the next
  request, so an idle game costs close to nothing.
- `limitOverride`: caps the container at 0.5 vCPU and 256 MB RAM, so nothing can run away.
- `restartPolicyType: ON_FAILURE`, max 3 retries: a crash can't restart-loop forever.
- `numReplicas: 1`.

Also recommended, in the Railway dashboard: set a **usage limit** (hard spending cap) under your
workspace's *Usage* settings, so Railway stops services before going over a dollar amount you choose.

### Deploy steps

With the Railway CLI:

```bash
npm i -g @railway/cli
railway login
railway init          # create a project
railway up            # build and deploy this folder
railway domain        # generate a public URL
```

Or push the repo to GitHub and create a Railway project from the repo. It picks up `railway.json` automatically.

## Credits

- [three.js](https://github.com/mrdoob/three.js) (MIT): renderer, `Sky` and `Reflector` addons,
  and `waternormals.jpg` from its examples.
- [nipplejs](https://github.com/yoannmoinet/nipplejs) (MIT): touch joystick.
