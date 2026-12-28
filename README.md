<p align="center">
  <img src="public/favicon.svg" alt="Acqua Lenta icon" width="96" height="96" />
</p>

<h1 align="center">Acqua Lenta</h1>

<p align="center">An endless boat ride through a procedurally generated canal city, in the browser.</p>

<p align="center">
  <a href="https://h-bombmxpwr.github.io/aqualenta/">
    <img src="https://img.shields.io/badge/Read_the_docs-%E2%86%92-b8862b?style=for-the-badge&labelColor=1f3a4d" alt="Read the docs" height="56" />
  </a>
</p>

Built with [three.js](https://threejs.org) and [Vite](https://vite.dev). Everything — buildings, boats,
textures, sound — is generated in code from a seed in the URL (`/#715b8c74`).

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run preview    # production build, http://localhost:3000
```

## Controls

| | Keyboard | Gamepad |
| --- | --- | --- |
| Throttle / reverse | `W` / `S` | RT / LT |
| Steer | `A` / `D` | left stick |
| Boost | `Shift` | A |
| Autopilot | `P` | X |
| Camera | `C` | Y |
| Searchlight | `Q` | LB |
| Fish | `J` | |
| Photo mode | `I` | |
| Map / menu | `M` / `Esc` | — / Start |

Keys can be remapped in the Controls panel. Touch controls appear on phones.

## Features

- **Boats:** twenty-one to drive, from a skiff and a rowed gondola to a hydrofoil, a fireboat, an amphibious duck
  boat, a seaplane and two submarines (a mini-sub and a tourist sub that dive to periscope depth in the canals and
  deep in the lagoon, onto a seabed with weed, rocks and fish), plus five big ships for the lakes (B picks one:
  a barge, a garbage barge with a crane, a 190 m cruise ship, which also sails the biggest lakes on its own, and a
  100 m military submarine and an aircraft carrier), and a shop to dress them up in.
- **World:** canal mazes, lagoons, islands, giant islands with rivers, and fourteen regions. The regions are a fishing
  town, a painted village, glassworks, a salt marsh, fish farms, abandoned islands, a barrier beach, a walled
  shipyard, a port, a river with locks, a grand bridge between two town quarters, a sea fortress (an airfield
  and a moored carrier inside its walls, and a rocket plane to fly), an ore dock (load the barge under its chutes), and a deep trench (70 m
  down, with glowing wrecks at the bottom and an old diving station afloat over it).
- **Things to do:** speed trials, a regatta, taxi fares, deliveries, parking, fishing, firefighting, salvage,
  postcards, a game of its own at every famous place (a diving bell, a hang glider, a jet ski, glassblowing, a
  bungee jump, an opening bridge, a gantry crane, a lock to keep and more), a quest to collect seventeen lions across the regions (with charts to buy),
  trophies, police chases and a daily challenge with a shared leaderboard.
- **Living city:** traffic that follows the time of day, people on the quays, festa nights with fireworks.
- **Weather and tides:** day and night, rain, fog and storms, acqua alta, and a tide planner.
- **Sound:** synthesized engines and water, bells, radio, and an adaptive score.
- **Accessibility:** captions, a colour-blind map palette, larger text and remappable keys.

## Code

```
src/core/         game loop, settings, seeded RNG
src/world/        layout, cells, islands, streaming, teleport shots (showcase.js)
src/world/regions/  one file per region kind
src/boats/        models, physics, traffic, wakes
src/missions/     trials, jobs, police, fishing, fires, salvage, daily
src/environment/  sky, weather, tides, water
src/ui/ src/audio/ src/life/ src/camera/ src/input/ src/navigation/ src/physics/
src/dev/          thumbnails.js: renders the teleport pictures (dev only, `?thumbs`)
api.js            daily leaderboard API
```

## Hosting

The game is hosted on Railway, which is why the repo has `railway.json`, `Procfile`, `server.js` and
`.railwayignore`.

## Credits

[three.js](https://github.com/mrdoob/three.js) (MIT) · [nipplejs](https://github.com/yoannmoinet/nipplejs) (MIT).
The music is from Wikimedia Commons: Barcarolle, Op. 60 by Musopen (CC BY 3.0); Venetian Boat Song No. 1 by
FAE Piano cafe (CC BY 3.0); Lute Concerto RV 93, II. Largo by Paul De Bra (CC BY 4.0); the rest is CC0 or
public domain. The full list is in [`public/music/CREDITS.md`](public/music/CREDITS.md).
