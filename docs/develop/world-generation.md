# World generation

<p class="lede">How an endless canal city comes out of a single 32-bit number.</p>

Everything on this page lives in `src/world/`. The city is never stored. Each piece is a pure function of the
seed and its position, so any part of the world can be asked about at any time, in any order.

## Noise and hashing

`core/rng.js` provides the building blocks:

`hashi(a, b, c, d)` / `hash(a, b, c, d)`
: A 32-bit integer hash of up to four integers and the seed, and the same mapped to `[0, 1)`. The workhorse:
  every random choice in the world is `hash(position…, salt)`.

`rngFrom(a, b, c, d)`
: A small seeded random stream (mulberry32-style) for when a thing needs many values: a building's floors,
  its colour, its balconies.

`vnoise(x, z, salt)` / `fbm(...)`
: Smooth value noise and fractal noise, for terrain, coastlines, colour variation and the warp.

## The canal grid

The plan of the city is an infinite square grid of **cells** 72 m across (`S` in `layout.js`). Each cell is
either a block of land (a **slab**) or open water.

### Open water

`rawOpen(ci, cj)` decides whether a cell is water, in this order:
1. The few cells round the start are always city.
2. **Regions** have their say (`regionOpen`). A town's own land is never water, and a region's water is always
   water.
3. Otherwise, large-scale noise above a threshold (0.04) makes a lake, as does the lagoon round a giant
   island (`lagoonOpen`).

Together with the denser regions, this keeps the city to roughly a third of the world (about 36% "City
canals" by `whereAmI`, then about 27% open lagoon and a few per cent for each region), rather than three
quarters. Small islands are seeded in about a fifth of the lake blocks.

`cellOpen` then tidies up. Land blocks mostly surrounded by water join the lake, isolated single water cells
become city, and nothing is ever paved over close to a region's land.

### Canals

The canals lie along grid lines, as **edges** between grid nodes:

- **Which edges are canals** (`edgeBase`, `edgeOn`): an edge beside open water is always a canal. A town region
  may lay out its own canal plan (`regionEdge`). Otherwise grand-canal lines always are, and the rest are
  canals with probability `P_EDGE` (0.38).
- **Connectivity** (`nodeForced`): every node is forced to keep at least two canals, so there are no dead ends
  and every canal goes somewhere.
- **Grand canals** (`majorLine`, `edgeMajor`, `edgeHW`): a few lines are wide, palace-lined canals.
  `edgeHW` gives every canal its half width: wide for grand canals, narrow for the little rii.
- **Blocked edges** (`edgeBlockedByIsland`): edges that would cross an island or a region's works are left
  out.

### Slabs and the distance field

A land cell becomes a **slab**: the cell shrunk back from each side by that side's canal half width
(`slab()`, `sideInfo`). `sdfGrid(gx, gz)` is the **signed distance** to the nearest land:
- the slabs nearby
- the islands, giant islands and regions' land, through `islandSdf`

It's negative on land and positive on water. `sdfWorld(x, z)` is the same in world space.

The distance field is the world's single source of truth for "where is the water":
- boat collisions
- AI route clearance
- the camera
- the autopilot
- teleport spots
- the minimap's region outlines

<figure class="shot narrow"><img src="../_static/shots/map-region.webp" alt="The distance field drawn by the minimap: city blocks, a region's land and its water" loading="lazy" /><figcaption>The distance field drawn by the minimap: city blocks, a region's land and its water</figcaption></figure>

## The warp

`toWorld(gx, gz)` adds a smooth displacement: two octaves of value noise, 19 m at a 230 m scale plus 5 m at
85 m. It bends grid space into world space, so canals meander and blocks become irregular. `toGrid` inverts it.

## Cells

`cellParts(ci, cj, detail, paint)` in `cell.js` is the way in: it builds one cell and hands back its gameplay data and
its geometry, packed for the graphics card. The work is split by job in `world/cell/`:

| File | Builds |
| --- | --- |
| `plan.js` | Nothing: it answers where bridges, campi, quays and boatyards go, for the whole game. |
| `ground.js`, `quayside.js`, `bridge.js`, `docks.js` | The paving and quay walls, what stands along a quay, the bridges, the loading docks. |
| `frontage.js`, `building.js` | A side's row of houses, and one house. |
| `interior.js`, `greenery.js`, `props.js` | Courtyards, towers and piazzas; trees, gardens and ivy; poles, lamps, stalls and washing. |
| `openWater.js` | The open lagoon: a lighthouse, the channel posts, and the open water where a canal meets a lake. |
| `palette.js`, `pack.js` | The colours; and the finished triangles as compact arrays ([Rendering](rendering.md)). |

While it's built, a cell is an `out` object that holds:
- **Merged geometry** (`MeshBuilder`s): `facade` (textured house fronts), `plain` (vertex-coloured
  everything), `glow` (unlit lamps and windows), `terrain`, `cloth` (washing that sways in the wind) and `afloat`
  (the loading docks' pontoons: lifted by the tide in the shader, `World.setTide`; uv.y 1 holds a vertex fast, as a
  gangway's head on the quay).
- **Gameplay lists:** obstacles `{g, r, a}`, lights, lamps, navigation lights, piers, parking berths, moored
  boats `{g, dir, type}`, walk paths, pigeon spots, loaders, landmarks.

The two kinds of cell are built differently:

**Open cells** build the lagoon's contents:
- a lighthouse, if this is a lighthouse cell
- the channel bricole (`channels.js`)
- small islands (`buildIslands`)
- giant islands (`buildGiants`)
- regions (`buildRegions`)

**Slab cells** build a block of the city:
- **Buildings:** frontages on each side, chosen by `frontageType`, or by a town region's `style()`.
- **Special interiors:** campi, piazzas with a cathedral, squeri, gardens and tower houses.
- **The quay:** quay edges, mooring poles, moored boats, laundry lines and lamps.

### Buildings

`building(out, rng, corners, frontNormal, opts)` makes one house:
- **Walls and roof:** textured floors, a cornice, and a hip, pyramid, crenellated or balustraded roof.
- **Front detail:** stucco relief, balconies, flower boxes, chimneys and rooftop altane, which are left out
  in plainer builds.

:::{important}
A building seeds its own random streams from its corner positions. `rng` decides its shape and colours, and
`drng` is used only for details that depend on the level of detail. That's what keeps a cell identical when it
is rebuilt in more detail as you approach. Before this, 168 of 169 cells changed when they were upgraded, and
houses visibly re-rolled in front of the boat.

The same holds in a region: `rngFor` streams made while a region is planned go back to the same point for every cell
built from that plan (`buildPlanned` in `regions/kit.js`). It matters most in a shared world, where players may each
have their own graphics setting: what you can hit has to be the same for all (`tests/unit/places.test.mjs`).
:::

Houses in a row know how tall their neighbours are, so the parts of their side walls that touch aren't built.

## Islands

`islandLayout.js` places three kinds of island:

Small islands
: On a 144 m lattice (`islandAt`), placed only where there's room in a lake (`fits`), and never inside a
  region's water. Each has a radius, a lumpy shoreline (`shoreRadius` from three harmonics), a beach and a
  hill (`islandHeight`). They carry trees, a villa or a chapel, and a pier whose root marches inland until it
  reaches dry ground above the deck.

Giant islands
: On an 8 km lattice (`hugeIslandAt`), over a kilometre across, in a lagoon of their own. They have ridged
  mountains, forests (`forestAt`), hill towns and rivers that run right through (`riverEdge`). The rivers
  are carved out of the distance field so you can drive up them. `giantIslands.js` builds them cell by cell.

Regions
: See below and {doc}`regions`.

## Regions

Fourteen kinds of region are placed on a coarse 2.7 km grid (`regions/index.js`, `RG = 2700`). In each block, the
seed decides:

- **Whether it holds a region** (about 95% do) and which kind.
- **Whether it holds a pair** (half of those): a kind and a suitable partner, side by side in shared water.
  The partners come from a table (`PAIRS`). If the pair doesn't fit in the block, it's a single.
- **No kind twice side by side:** a kind never turns up in two neighbouring blocks, corners included. Each
  block has a seeded rank and steers clear of the kinds of the neighbours ranked above it (`mainKind`, then
  `partner`, whose pick is dropped if a neighbour has it). So two river-locks or two marshes are never next door.
- **Where in the block**, with enough margin that regions from neighbouring blocks never overlap. Regions also
  keep away from the start and from giant islands.

A region's water **hugs its land**. A point belongs to its lagoon when the region's own distance field there is
less than about 400 m, varied with noise (`hugs`). Beyond that, the city or the usual lakes take over. So a long
barrier beach gets a channel along each side, not a vast round lake.

There are two families of region:
- **Towns** (fishing town, painted village, glassworks) are part of the city grid itself. They lay out their
  own canals (`edge`, `major`) and style their own blocks (`style`, `buildBlock`).
- **Lagoon places** (marsh, fish farms, ruins, barrier beach, shipyard, port, river) add their own land to the
  distance field (`sdf`) and build their own geometry.

{doc}`regions` explains the interface and how to add a new kind.

## Lagoon channels

The bricole aren't scattered at random. `channels.js` puts **waypoints** on a jittered 560 m lattice, keeping
only those well out in open water. It joins neighbours with straight **channels** wherever the whole run stays
clear of land. Each channel is marked on both sides by bricole, a pair every 40 m and 22 m apart, with a lamp
on every third pair (over deep water they are buoys, a pair every 60 m). A lit five-pile dolphin stands wherever two or more channels meet.

## Lighthouses

`lighthouseSpot` / `lighthouseCell` put a lighthouse in only the deepest open water. A cell gets one only if
its hash is the lowest of every candidate within nine cells, so two lighthouses are never closer than nine cells
(about 650 m).

## Streaming and level of detail

`World` (`world.js`) keeps the cells within a radius of the boat built. The radius is 3 to 8 cells,
depending on the quality preset.

- **Look-ahead.** The radius is measured from the whole stretch between the boat and where it will be 2.6 seconds
  from now (up to 160 m ahead, further in the air), so at speed the city ahead is built before you get there.
- **Priority.** Missing cells and cells to upgrade to more detail are queued nearest-first; cells to downgrade
  come last.
- **In a worker.** `cellWorker.js` builds the cells off the page's thread (`cellParts` in `cell.js`) and hands back
  finished arrays. The page puts at most two in the scene per frame. A jump (a teleport, a new world) builds its
  surroundings in the page at once, by the same code. So does a browser without the worker, within about 5 ms a
  frame, or longer when something close by is still missing. What a cell builds must depend only on the seed and
  hold nothing but plain data, as `tests/unit/world.test.mjs` checks.
- **Detail rings.** Within about 2.9 cells cells are built in full detail. Beyond that they're plain: no
  facade relief, window frames or balconies. Once detailed, a cell keeps its detail until it's 1.3 cells
  further out, so cells on the edge don't flip back and forth.
- **Fog culling.** Cells past the fog are hidden, a few times a second. A cell built out there (at speed the
  lead point runs past the fog) starts hidden, by the last cull's test: shown until the next one, its buildings
  would stand as flat fog-coloured shapes against the sky, then blink out and back.

`farLod.js` draws the far distance (around the giant islands, where the fog is pushed back) as coarse
blocks and terrain, in 8 × 8-cell chunks. A hole is cut in the shader where full-detail cells are, so the two
never overlap.
