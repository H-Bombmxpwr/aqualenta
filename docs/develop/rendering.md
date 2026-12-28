# Rendering

<p class="lede">A handful of merged meshes per cell, canvas textures, a mirrored water plane, and a fog line
that hides where the world ends.</p>

<div class="shots">
  <figure><img src="../_static/shots/canal-day.webp" alt="" loading="lazy" /><figcaption>Facades, reflections, wakes</figcaption></figure>
  <figure><img src="../_static/shots/night.webp" alt="" loading="lazy" /><figcaption>The glow builder after dark</figcaption></figure>
  <figure><img src="../_static/shots/fog-lagoon.webp" alt="" loading="lazy" /><figcaption>The fog line is the world's edge</figcaption></figure>
</div>

## MeshBuilder

`world/meshbuilder.js` collects triangles in **grid space** and maps every vertex through the warp
(`toWorld`) when it's emitted. The builder does the rest:
- **Winding:** faces are oriented automatically toward a given outward normal, so callers never think about
  winding order.
- **Colours:** come from a small palette cache (`col`, `shade`).
- **Primitives:** boxes, prisms, cylinders, arches, roofs, strips and quads are built in.

A cell builds into a few builders, one per material:

| Builder | Material |
| --- | --- |
| `facade` | House fronts: the canvas facade texture, tinted by vertex colour. |
| `plain` | Everything else that's lit: quays, roofs, boats, trees, props. Vertex coloured. |
| `glow` | Unlit: lamps, lit windows, beacons. Brightens at night. |
| `terrain` | Islands and regions: ground, sand, marsh. |
| `cloth` | Washing, awnings and flags. Sways in a vertex shader driven by the wind. |
| `afloat` | The loading docks' pontoons and gangways. Rides up and down with the tide in a vertex shader. |

Each becomes one `BufferGeometry` per cell, so a whole block of the city is a handful of draw calls.

`world/cell/pack.js` makes them small first: a flat quad's corners are shared, colours are 16 bits a channel, normals
8, and uvs are kept only for `facade`. A detailed block takes about 0.8 MB instead of 2. Colours and normals go in fours
with one spare, because Direct3D (Windows) can't read three odd bytes at a time.

## Textures

`world/textures.js` paints textures on canvases at start-up. There are no image files except the water normal
map. The main ones:
- **The facade sheet:** one window bay wide, with four rows of styles (water doors, arched windows with
  shutters, Gothic windows, small square windows). Each floor of a building maps to one row, repeated along
  the frontage.
- **The rest:** roof tiles, stone, bricks, wood and sails.

`world/cityMaterials.js` holds the city's materials, one for all the house fronts and one each for the plain, ground,
cloth and floating parts. They share a little extra light on top of three.js's own:
- **Bounced light:** a wall in the shade gets some sun back off the wall across the canal.
- **Corners:** a vertex colour's fourth number says how open to the sky that corner is (`nook` in `world/color.js`), so
  walls darken at the foot and under the eaves. It costs nothing: the packed colours had a spare byte pair.

On High and Ultra the house fronts also get worn plaster, damp by the water, and glass with the sky in it. The patches are
laid by where they are on the wall and by the house's own colour, so no two houses match.

## Water

`environment/water.js` uses three.js's
[`Reflector`](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/objects/Reflector.js) for the mirrored
scene. Its material is swapped for a patched `MeshPhongMaterial` (`onBeforeCompile`), so the water also gets
shadows, fog and sun glitter. Ripples come from `waternormals.jpg` sampled at two scales. The plane follows
the boat, and its level follows the tide (`environment/tide.js`). The reflection's resolution is part of the
quality preset. The mirror is a whole second drawing of the scene. On Medium (laptops and phones) it fades
out between 40 and 70 m above the water (`uReflFade`) and isn't drawn at all above that. On High and Ultra
it stays in the air, at 80% strength and drawn at 60% of its size, as the sea looks flat and dull without it.

The minimap redraws everything it shows, so it's drawn 30 times a second (20 on Low), not every frame. The
big map draws its land, islands and bridges into a cached canvas larger than the view and redraws it only
when you've moved well across it, zoom, or more has loaded (`ui/minimap.js`, `drawBig`).

## Sky, light and fog

`environment/atmosphere.js`
: Builds the sky with three.js's
  [`Sky`](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/objects/Sky.js), plus sun, moon and stars.
  It sets the sun light, the hemisphere light and the fog colour from the time of day
  (`environment/timeOfDay.js`) and the weather (`environment/weather.js`).

`environment/nightLights.js`, `navLights.js`
: Light the lamps, windows, the boats' navigation lights and the lighthouses after dark.

**The fog.** The fog is the world's edge. Its far distance is set by the quality preset (230 to 600 m) and
pushed back round the giant islands, where the far LOD takes over. Cells beyond the fog aren't drawn.

## Far LOD

`world/farLod.js` draws low-detail distant scenery when the fog is pushed back:
- **The city:** each block as 2 × 2 or 3 × 3 simple houses with lanes between, each its own height, wall and
  shade of terracotta roof, and a bell tower with a pointed roof here and there.
- **The giant islands:** coarse terrain with a raised forest canopy and town roofs.

It's built in chunks of 8 × 8 cells, a chunk or two per frame. Where the full-detail cells are, the shader cuts
a hole, so the two never overlap.

In the planes (the rocket plane about 1111 kn on full burn, a cell every eighth of a second) the full detail is only
built 3 cells to each side of its path (`World.cap`, so `World.reach`; set in `core/game.js`), so the builder keeps up, and the fog
stands back to 2.8 km (just inside the camera's 3 km) for the far scenery's houses out to the horizon.

## Instancing

Things there are many of are drawn as `InstancedMesh` pools:
- **Moored boats:** one pool per kind.
- **People and birds:** pigeons, birds, and the walkers: one pool for all of them, their limbs swung and their clothes
  coloured in the shader (`life/pedestrians.js`).
- **Other:** spray points, and lamps where it pays.

## Quality and performance

`core/settings.js` has three presets:

| Preset | View radius | Shadows | Reflections | Traffic | Walkers | Detail | Fog |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Low | 3 cells | off | off | 8 | 12 | plain | 230 m |
| Medium | 4 cells | 1024² | ×0.35 | 12 | 26 | some | 300 m |
| High | 7 cells | 2048² | ×0.5 | 22 | 45 | full | 500 m |
| Ultra | 8 cells | 4096² | ×0.7 | 26 | 55 | full | 600 m |

Pixel ratio is capped per preset as well. **Auto quality** (`Game._autoQuality`) watches the frame time. If it
stays under about 42 fps it steps down a preset for the visit, and steps back up when there's room. The saved
preset isn't touched.

### Drawing only what shows

Down on a canal, the houses beside you hide most of the city. `world/skyline.js` works out which blocks: it draws the
walls of the nearer houses into a skyline all the way round the camera, and any block that stays wholly below the
skyline in front of it is left out of the view and of the water's mirror. It is asked again for every picture, from
that picture's own camera, and always errs towards drawing, so nothing pops in. At the start of a voyage about nine
blocks in ten are hidden.

- **Only city blocks** are ever left out: never a boat, a player or anyone on a quay.
- **Shadows** still come from every block, as a hidden tower can shade the canal. Small trim (sills, flower boxes, ivy
  leaves: whatever is built inside `MeshBuilder.trim`) throws none, and is left out of far reflections.
- **Checks:** `tests/unit/skyline.test.mjs` traces lines of sight through the real city, and a smoke check draws the
  same moment with and without the hidden blocks and compares every pixel. `npm run perf` prints what a frame costs.

Some habits keep it fast:
- **No per-frame allocation in hot loops.** Reuse vectors (`_v`, `_q`) and arrays.
- **Build off the page.** A worker builds the cells ({doc}`world-generation`). Heavy planning (a region's layout, a
  giant island's rivers) is cached per region or island.
- **Move by the screen's clock.** `frame(t)` takes the time of the frame from the browser, not from when the code
  ran, and the camera is carried along by exactly as far as the boat was drawn to move. At 400 kn, a clock 3 ms out
  is a step 60 cm wrong, and it shows as a shake.
- **Sample the distance field sparingly.** It's cheap but not free. The minimap caches its region outlines in
  tiles, and the AI casts a few rays, not many.

## Photo mode

`ui/photoMode.js` renders through an
[`EffectComposer`](https://github.com/mrdoob/three.js/tree/dev/examples/jsm/postprocessing) with a
`RenderPass`, a `BokehPass` (depth of field) and a `ShaderPass` for exposure, the film looks and the vignette.
Game markers are hidden for the shot.
