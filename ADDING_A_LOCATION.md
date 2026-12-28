# Adding a new location

A checklist for adding a new kind of place (a region) so it matches every other one: it spawns, builds, shows
on the map, can be teleported to, has its lion, and is covered by the tests and the docs. The grand bridge
(`src/world/regions/grandBridge.js`) is the most recent worked example. Follow every section in order.

The deeper reference for the kind interface and the kit lives in `docs/develop/regions.md`.

## 1. The region itself

- [ ] **Write `src/world/regions/<kind>.js`.** It exports a kind object with `kind`, `type` (`'lagoon'` or
      `'town'`), `label` (the short English name: on the teleport card, the map and the toast when you sail
      in), `group` (`Towns`, `Lagoon` or `Shores`), `names` (generic, invented names: never a real place),
      `size(h)`, `make(r)`, `build(...)`, `spots(r)`, and for a lagoon kind also `sdf`.
      Start from the closest kind: `ruins.js` (small lagoon), `paintedVillage.js` (small town), or
      `grandBridge.js` / `port.js` (built land made of slabs, with planned props).
- [ ] **No land?** A place made of water (the deep trench) returns a large `sdf`, measures its water from
      something else with `reach`, and can give its own seabed (`bed`) and a deep-water disc (`deep`): see the
      field table in `docs/develop/regions.md`. What floats goes inside `MeshBuilder.afloat` (so it isn't drawn
      down to the bed) and its obstacles get `float: true` (a dived sub passes under).
- [ ] **Land and collisions.** `sdf` must match what you build: quays at `sdf = 0`. Anything boats must not
      pass through (piers, hulls) goes into `sdf`. Small props (trees, columns) push
      `out.obstacles.push({ g: [gx, gz], r })`.
- [ ] **Its water reaches.** `ext` must cover the land plus its water (`water`, default 400 m, times up to 1.2).
      If parts of the place are far from land (like a bridge's middle), make sure something in `sdf`
      (piers, for example) keeps the water continuous, or raise `water`.
- [ ] **Lagoon routes.** Add `blocksEdge` if AI boat routes should not run through part of it.
- [ ] **People.** Push walk paths for the pedestrians: `out.walkPaths.push({ type: 'line', a, b, y })`, or
      `{ type: 'poly', pts: [[gx, gz, y], ...], w }` for paths that climb (a bridge deck).
- [ ] **Lamps.** Lit lanterns go in `out.glow`, which lights up at night.
- [ ] **Walls bend with the world.** Every vertex is bent through the world warp, so a long flat box wall
      sags behind small details stuck on it (windows vanish in the middle). Build long walls with
      `b.wall(x0, z0, x1, z1, y0, y1, colour, normal, 2)` (2 m strips), and let details stand at least 0.15 m proud.
- [ ] **Look.** Keep to the world's palette: warm stone, Istrian white trim, brick, terracotta tiles, green
      copper domes, oxide-red or bottle-green ironwork. Nothing concrete-grey or modern.

## 2. Spawning (same frequency as every other place)

- [ ] **Register it** in `src/world/regions/index.js`: import it, add it to `KINDS` (every kind in `KINDS`
      gets an equal share of the region grid), and add a `PAIRS` entry (which kinds it may share a block with).
- [ ] **Update the header comment** in `index.js` if it counts or lists the kinds.

## 3. The map

- [ ] **Colour:** add it to `KIND_COL` in `src/ui/minimap.js`.
- [ ] **Shapes:** add `mapShapes(r)` for what should be drawn over the land (decks, gardens, ships), and
      `mapSdf` if the outline should leave things out (piers, hulls). Set `mapKind: () => 2` for built works
      (quays, walls) or `1` for ordinary land.
- [ ] **Names:** the region's `name` and `label` appear automatically. For extra names (parts of the place, such as
      the grand bridge's two quarters), add `labels(r)` returning `[{ text, g: [gx, gz] }]`.

## 4. Teleport

- [ ] **Card:** add a button in `index.html` under the right section of the teleport panel:
      `<button data-tp="<kind>" class="tp-card"><img src="/tp/<kind>.jpg" alt="" loading="lazy" /><span>Label</span></button>`.
      The teleport itself works for every kind in `KINDS` (`core/game/travel.js`).
- [ ] **Big ships:** if the place is reached through canals, add `<kind>` to the `openWaterOnly` list in
      `travel.js`, so the barge and cruise ship are swapped for the usual boat.
- [ ] **Showcase shot:** add an entry to `REGION` in `src/world/showcase.js` (eye, target and field of view).
- [ ] **Thumbnail list:** add `<kind>` to `KINDS` in `src/dev/thumbnails.js`.
- [ ] **Photo:** `npm run shots -- --place --thumb <kind>` frames it and writes `public/tp/<kind>.jpg` and
      `docs/_static/tp/<kind>.jpg` (it needs the showcase entry and the thumbnail-list entry above).

## 5. The bronze lion

Every region kind has a bronze lion (one of the core lions) aboard a little gilded boat moored off the
nearest place of that kind.

- [ ] **Add a CORE entry** in `src/missions/lions/places.js`: `{ id: '<kind>', name: '<Short> lion', region: '<kind>' }`.
      **Append it at the end** of `CORE`, never in the middle: older saves that stored only a count of lions
      map to the first n entries.
- [ ] **Update the count wherever it is written out** (the lions and the kinds of region): `npm test` lists
      every stale one (`tests/unit/counts.test.mjs`, which reads the README, the docs, the page and the code's
      comments). `N_LIONS` itself is `CORE.length`.
- [ ] **Check the mooring:** `_regionSpot` walks in from the kind's `spots(r)` toward the land. Make sure at
      least one spot faces a shore with room to moor. **No shore** (the deep trench): give `lionSpot(r)` instead,
      `{ g: [gx, gz] }`; the lion stands on a pedestal on the seabed there, and needs a `need`/`how` in its CORE
      entry and a message in `Lions.update` saying how it's reached (as the column's and the trench's do).

## 6. Everything else that lists the places

- [ ] **Air jobs** (`src/missions/airJobs.js`) pick region kinds for destinations from `REGION_KINDS`; check
      that the new kind reads well in their text (`label.toLowerCase()`).
- [ ] **Docs:** add it to `docs/develop/regions.md` (the file tree, the gallery, and any new interface
      field), `docs/play/world.md` (the gallery and description) and `README.md` (the world list and the
      number of regions).

## 7. Check it

- [ ] `npm test`: the unit tests check every kind spawns often enough (more than 300 of 10,000 blocks) and
      that regions don't collide.
- [ ] `npx vite build`.
- [ ] `npm run smoke`: the smoke suite teleports to every kind in `KINDS` and fails on errors.
- [ ] Look at it: `npm run shots -- --place <kind>` (from a boat, from the air, the big map, and under water if
      it has a seabed of its own), then teleport there in the game and check that the lion's boat is moored
      somewhere sensible.
