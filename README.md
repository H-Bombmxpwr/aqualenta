# Acqua Lenta

An endless, relaxing motorboat drive through procedurally generated Venetian canals, in the browser.
It's inspired by the infinite-drive feel of *Slow Roads*, adapted to water: a little outboard dinghy,
narrow canals that open into wide waterways and lagoon basins, gondolas, bridges, pigeons and church bells,
all in a fixed golden hour.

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
| Throttle lever (stays where you leave it) | `W` / `S` or `↑` / `↓`, `Space` cuts | RT / LT | left thumb joystick (up/down) |
| Steer | `A` / `D` or `←` / `→` | left stick | left thumb joystick (left/right) |
| Autopilot | `P` | X | ⛵ button |
| Camera (chase / cockpit / cinematic) | `C` | Y | ◉ button |
| Look around | drag the mouse | right stick | drag on the right side |
| Menu / settings | `Esc` | Start | ☰ button |
| Hide HUD, mute, fullscreen | `H`, `M`, `F` | Back (HUD) | |

Steering or moving the throttle while the autopilot is on takes back control.

## Seeds

Every Venice comes from a 32-bit seed kept in the URL hash, e.g. `https://your-app/#715b8c74`.
Share the link to share the exact same city. **New Venice** in the menu rolls a new one.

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
    cell.js              geometry for one grid cell: quays, buildings, bridges, details
    meshbuilder.js       merges triangles into one BufferGeometry, applying the warp
    textures.js          canvas-generated facade texture atlas
    world.js             streams cells in and out around the player within a time budget
  environment/
    atmosphere.js        sky (three.js Sky addon), sun + shadows, hemisphere light, fog
    water.js             reflective water (three.js Reflector + patched Phong material)
  boats/
    models.js            low-poly dinghy, gondola, water taxi, topo, skiff, figures
    player.js            player boat physics and soft collisions
    wake.js              V-shaped foam wake
    traffic.js           AI boats that roam the canal network
  navigation/
    pathFollower.js      waypoint following on the canal graph (shared by AI + autopilot)
    autopilot.js         drives the player's boat, avoids obstacles, recovers if stuck
  life/
    pedestrians.js       instanced walkers on quays and bridges
    birds.js             pigeons that scatter, gulls overhead
  camera/
    cameraRig.js         chase, cockpit and cinematic cameras
  input/
    input.js             keyboard, gamepad, touch joystick (nipplejs), drag-to-look
  audio/
    audio.js             Web Audio synthesis: engine, water, reverb, bells, gulls
  ui/
    ui.js, style.css     HUD, toasts, menu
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
- **New boat type:** add a model to `boats/models.js` and an entry in `TRAFFIC_SPECS`.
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
