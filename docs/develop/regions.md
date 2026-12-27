# Regions

<p class="lede">The fourteen kinds of place beyond the city, and how to add a fifteenth (the full checklist is `ADDING_A_LOCATION.md` in the repository root).</p>

Each region kind is one file in `src/world/regions/`. A kind is a plain object that answers a handful of
questions about itself. `regions/index.js` places the regions and asks those questions on behalf of the rest of
the world: the layout, the cells, the minimap, the teleport and the traffic.

```text
src/world/regions/
  index.js           placement (one block, a pair, or none), queries for the rest of the world
  kit.js             shared helpers: shapes, frames, terrain, props, planning by cell
  fishingTown.js     paintedVillage.js   glassworks.js        towns
  marsh.js           fishFarms.js        ruins.js             lagoon places
  lido.js            arsenale.js         port.js   riverLocks.js   grandBridge.js
  deepTrench.js      no land: a floor far down (bed), an afloat dive station; its wrecks in world/below/wrecks.js
  seaFortress.js     brick walls and bastions round a harbour (its carrier moored inside) and a test airfield; what moves
                     there (the carrier, the flights, the flag, the searchlights) is life/fortressLife.js, and
                     the marching squad and the watch towers' lights life/fortressGuard.js
  fortressTest.js    its flight-test station: hangars, control tower, mission control, engine stand, wind tunnel,
                     prototypes; the dishes and the engine runs are life/testStation.js
  fortressYard.js    the fortress's vehicles, staff, watch towers and the marked flight-line berth
  oreDock.js         a long steel dock, straight in the world rather than the grid (a rigid frame, taken back through
                     the warp); its chutes, train and loading are life/oreDockLife.js
  riverWorks.js      the working lock gates and swing bridges
```

<div class="shots">
  <figure><img src="../_static/tp/fishingTown.jpg" alt="" loading="lazy" /><figcaption>fishingTown</figcaption></figure>
  <figure><img src="../_static/tp/paintedVillage.jpg" alt="" loading="lazy" /><figcaption>paintedVillage</figcaption></figure>
  <figure><img src="../_static/tp/glassworks.jpg" alt="" loading="lazy" /><figcaption>glassworks</figcaption></figure>
  <figure><img src="../_static/tp/marsh.jpg" alt="" loading="lazy" /><figcaption>marsh</figcaption></figure>
  <figure><img src="../_static/tp/fishFarms.jpg" alt="" loading="lazy" /><figcaption>fishFarms</figcaption></figure>
  <figure><img src="../_static/tp/ruins.jpg" alt="" loading="lazy" /><figcaption>ruins</figcaption></figure>
  <figure><img src="../_static/tp/lido.jpg" alt="" loading="lazy" /><figcaption>lido</figcaption></figure>
  <figure><img src="../_static/tp/arsenale.jpg" alt="" loading="lazy" /><figcaption>arsenale</figcaption></figure>
  <figure><img src="../_static/tp/port.jpg" alt="" loading="lazy" /><figcaption>port</figcaption></figure>
  <figure><img src="../_static/tp/riverLocks.jpg" alt="" loading="lazy" /><figcaption>riverLocks</figcaption></figure>
  <figure><img src="../_static/tp/grandBridge.jpg" alt="" loading="lazy" /><figcaption>grandBridge</figcaption></figure>
  <figure><img src="../_static/tp/deepTrench.jpg" alt="" loading="lazy" /><figcaption>deepTrench</figcaption></figure>
  <figure><img src="../_static/tp/seaFortress.jpg" alt="" loading="lazy" /><figcaption>seaFortress</figcaption></figure>
  <figure><img src="../_static/tp/oreDock.jpg" alt="" loading="lazy" /><figcaption>oreDock</figcaption></figure>
</div>

## The kind interface

| Field | Required | Meaning |
| --- | --- | --- |
| `kind` | ✓ | Its id, e.g. `'marsh'`. Also the teleport id. |
| `type` | ✓ | `'town'` (part of the city grid) or `'lagoon'` (land of its own in its own water). |
| `label` | ✓ | Shown on the teleport card and when you sail in. |
| `group` | ✓ | Its section in the teleport menu: `Towns`, `Lagoon` or `Shores`. |
| `names` | ✓ | A few place names, one chosen per region (internal; never shown on the map). |
| `size(h)` | ✓ | `{ ext, town? }`: how far it may reach (m), and for towns the radius of the town's land. `h(k)` is the region's own hash. |
| `make(r)` | ✓ | Fill in the region object `r` with whatever its layout needs. |
| `sdf(r, gx, gz)` | lagoon | Signed distance to its land (negative on land), in grid space. |
| `build(out, r, ci, cj, quality, building)` | ✓ | Add its geometry and gameplay data to one open cell. |
| `spots(r)` | ✓ | Teleport spots: `[{ g: [gx, gz], look: [gx, gz] }]`, on the water. |
| `water` | | How far its water reaches from its land (m). The default is 400. |
| `blocksEdge(r, gx, gz)` | | `true` where the city's lagoon routes should not run (inside works, behind walls). |
| `mapKind(r, gx, gz)` | | `2` for built works (quays, dikes) rather than natural land. |
| `mapSdf(r, gx, gz)` | | A simpler outline for the map than `sdf` (the port leaves out its ships and causeway piers). |
| `mapShapes(r)` | | Polygons the map draws over the land (or water): `[{ poly: [[gx, gz], …], fill, stroke? }]` (the port's ships, cranes, containers, causeway). |
| `reach(r, gx, gz)` | | Distance its water is measured from, in place of `sdf` (the deep trench has no land: it measures from its rim). |
| `bed(r, gx, gz)` | | Its own seabed height (m, datum 0), deeper than the usual one; `seabed.js` takes the deepest. A sub dives past its usual limit where the water is deeper than any lake. |
| `deep(r)` | | `{ g, R }`: a disc of deep water, drawn ink-blue on the surface (`water.js`) and the map. |
| `moor(r)` | | Where the bronze lion's boat moors when there's no shore to moor by: `{ g, dir }`. |
| `labels(r)` | | Extra names for the big map: `[{ text, g: [gx, gz] }]` (the grand bridge's two quarters). |
| `trafficLoop(r)` | | A closed loop of grid points that a couple of AI barges follow while the player is in the region. |
| `edge(r, axis, i, j)` | town | Its own canal plan: is this grid edge a canal? |
| `major(r, axis, i, j)` | town | Its grand canal's half width on this edge (0 for none). |
| `style(r, ci, cj)` | town | How its blocks look: `{ reg, color(rng), floors(rng, grand), noSpecial, moored?, mooredStep?, laundry?, heart }`. |
| `buildBlock(out, r, ci, cj, slab, rng, quality, building, fond)` | town | Extras on one of its blocks: the market hall, the leaning tower, the furnaces, the street furniture. `fond` is the quay width on each side (0 where houses rise from the water); `canalFronts(slab, fond, fn)` in the kit walks its canal fronts. |

The region object `r` that `make` receives already has these fields:
- `id`, `I`, `J`, `kind`, `K` (the kind object), `type`
- `cx`, `cz` (its centre, in grid space), `ext`, `town`
- `h` (its hash function), `yaw` (a random orientation), `name`

## The kit

`kit.js` has the pieces every region kind uses:

`frame(cx, cz, yaw)`
: A local coordinate frame: `local(gx, gz) → [u, v]`, `grid(u, v) → [gx, gz]` and `dir(u, v)`. Lay a region
  out in its own `u, v` and rotate it anywhere.

`boxSdf`, `polySdf`, `segDist`, `fieldSdf`, `wobble`, `smooth`, `clamp`
: Shapes for distance fields. `fieldSdf` turns any smooth function into an approximate distance.

`planCells(r, make)` / `buildPlanned(out, r, make, ci, cj, quality, building)`
: Plan a region's things once, as `{ x, z, build(out) }`, filed by the cell they stand in. Each cell then
  builds only its own share. This is how a 2 km region builds a few things per cell.

`terrainCell(out, ci, cj, quality, height, colour, n)`
: A terrain mesh for one cell from a height function and a colour function. `n` sets the resolution. Shores
  need it fine enough that the waterline lands where the distance field says.

Props
: `quaySlab`, `reeds`, `casone` (a thatched hut), `poplar`, `pile` (adds an obstacle), `ruinWall` (a broken
  wall with window gaps, ivy and rubble).

## How a region reaches the rest of the world

- **Water and land.** `layout.rawOpen` asks `regionOpen`, and `islandLayout.islandSdf` includes `regionSdf`.
  So collisions, the camera, the autopilot and the minimap all see a region's land.
- **Building.** `cell.js` calls `buildRegions` for open cells, and asks `regionStyle` for town blocks.
- **The lagoon network.** `edgeBlockedByIsland` asks `regionBlocksEdge`. Lighthouses, islets and bricole stay
  out of a region's water (`inRegionLagoon`).
- **The minimap.** `ui/minimap.js` contours each lagoon region's `sdf` with marching squares into smooth
  outlines, coloured by kind (`KIND_COL`). Town blocks are tinted the same way.
- **Teleports.** `finder.nearestRegion(kind, …)` walks `regionSpots` and takes the first spot clear of land.
  The teleport menu has a card per kind.
- **Traffic.** `traffic.js` thins the NPC boats inside regions, and only spawns them on clear water.

## Moving parts: the river works

`riverLocks.js` exports `MOVING`, a map from gate or bridge id to how open it is (0 shut, 1 open). Its
distance field reads that map, so a shut gate is a wall across the river.

`riverWorks.js` (`RiverWorks`, created by `Game`) does the moving:
- **Meshes:** it builds the gate leaves and bridge decks near the boat.
- **Locks:** it runs each lock as a small state machine: shut → opening → waiting → closing → filling →
  opening the far gate → leaving → shutting.
- **Bridges:** they swing aside as a boat comes up the river.
- **State:** it writes the open fractions into `MOVING`.
- **By hand:** `hand` names a lock somebody is working (`attractions/lockKeeper.js`) and how open each end
  should be; the state machine leaves that one alone meanwhile.

## Something to do there: the attractions

Every kind with a bronze lion has a game of its own in `src/attractions/`. `attractions.js` finds the places
round you, draws the gold ring and the column of light, offers the game when you stop in the ring, and runs the
one you're playing. A game is a class over `Attraction` (`game.js`, whose first comment lists every part):
- **On the class:** `id`, `kind`, `verb` (the prompt), `place(reg)` (where the ring goes), `scenery(g, place)`
  (what stands there while you're near) and `prop(g)` (what it moves, which the others are sent).
- **How it's played:** `how` (`goal` and `keys`), on a card that waits for {kbd}`E` the first time somebody plays it.
- **On each go:** `update(dt, keys)`, `press()` for {kbd}`E`, `camera(cam, dt)`, `panel`, `hint`, `pose` and `over(why)`.
- **Holding the boat:** with `hold` true (as it starts) your boat stays moored in the ring while you play.

To add one: write the file, put it at the end of `LIST`, and give it a trophy with the same `id` in
`missions/achievements.js`. `tests/unit/attractions.test.mjs` then checks its ring is on open water in several
worlds. Add a smoke check that plays it (`playAt` and `won` in `checks.mjs`).

Some of the scenery is drawn there and not in the region, because it moves: the grand bridge's opening span
(`bridgeKeeper.js`), the port's gantry and the coaster under it (`gantryCrane.js`).

## Adding a region kind

1. **Write the kind.** Create `src/world/regions/myPlace.js` exporting a kind object with the fields above.
   Start from the closest existing kind: `ruins.js` is a small lagoon kind, `paintedVillage.js` a small town.
2. **Register it.** In `regions/index.js`, import it, add it to `KINDS`, and give it partners in `PAIRS`.
3. **Teleport card.** Add a card in `index.html` under the right section of `#teleport-menu`:
   `<button data-tp="myPlace" class="tp-card"><img src="/tp/myPlace.jpg" alt="" loading="lazy" /><span>My place</span></button>`.
4. **Map colour.** Add a colour for it in `KIND_COL` in `ui/minimap.js`.
5. **Teleport shot.** Add a shot to `REGION` in `world/showcase.js`: where to stand, and what to look at,
   worked out from its geometry.
6. **Picture.** Render it with the thumbnails tool (see {doc}`testing`) and save it as `public/tp/myPlace.jpg`.
7. **Check it.** Every region should build without errors, have a usable teleport spot, and keep its
   waterline where the distance field puts it.

:::{tip}
Keep a region's terrain and its distance field in agreement. The visible waterline should be within a metre
or two of `sdf = 0`. On a gentle beach the water drowns the sand while the collision line stays out at sea, and
you hit an invisible wall. Shape the ground from the same distance you collide with: a short steep bank at the
shore, then the land's own rise (see `ruins.js`).
:::
