# Boats and physics

<p class="lede">Every boat is a capsule with mass, thrust and drag, sliding over a distance field.</p>

<div class="shots">
  <figure><img src="../_static/shots/boat-skiff.webp" alt="" loading="lazy" /><figcaption>Skiff: 2.3 m, darts</figcaption></figure>
  <figure><img src="../_static/shots/boat-runabout.webp" alt="" loading="lazy" /><figcaption>Runabout: twin wakes</figcaption></figure>
  <figure><img src="../_static/shots/boat-barge.webp" alt="" loading="lazy" /><figcaption>Barge: 104 m, 8,000 t</figcaption></figure>
</div>

## Boat specs

`boats/playerBoats.js` describes each boat the player can drive. The fields, by group:

`name`, `blurb`, `model(b)`
: The model builder (in `boats/models.js`, `cityBoats.js`, `workboats.js` or `fanboat.js`) and its `scale`.

`thrust`, `quadDrag`, `linDrag`, `latDrag`
: Forward push and drag. Top speed is where thrust balances drag. `latDrag` is how hard the hull resists
  sliding sideways: high for a keel, nearly nothing for the fan boat.

`turn`, `response`, `carve`, `speedDamp`
: How fast it turns, how quickly the helm answers, how much a turn bleeds speed, and how speed damps turning.

`hull`, `halfBeam`, `length`
: The hull outline and the capsule's size for collisions.

`pitchHz`, `rollHz`, `damp`, `trim`, `bank`
: How it moves on the water: bow-up at speed, banking into turns.

Flags
: `openWaterOnly` (the barge), `bounce` / `bumpKeep` (the dinghy's fenders, the runabout's heavy knocks), and
  so on.

`boats/abilities.js` holds the quirks: the `QUIRKS` table (name, key and text) and the code behind each one.
That covers the skier on the tow line, the rooster tail, the spinnaker, the cargo hold, the siren, the
serenade, the fan boat's drift scoring and the rest. `boats/rowing.js` is the gondola's rhythm.

Boats with a whole mechanism of their own get a class in their own file, listed in `SPECIAL` in
`abilities.js`: `hydrofoil.js`, `fireboat.js`, `duckboat.js`, `seaplane.js`, `seaHeli.js`, `garbageBarge.js` and
`submarine.js` (one `Submarine` class for the mini-sub, the tourist sub and the military sub). Each takes
`(game, player, previous)`, where `previous` is the same boat's last instance (so the seaplane stays in the air
and the garbage barge keeps its load through a respawn), and may define `pre(p, mods, dt)` to change the
step's thrust, drag and turn, `update(dt)`, `trigger()` for {kbd}`E`, a `msg` for the prompt, and `dispose()`.
They drive the player body through three fields:

`lift`
: Metres above the water. The hydrofoil on its foils, the duck boat on land, the seaplane in the air;
  negative for a submarine under water.
  `updateVisual`, the camera, the bridges and the shallows all allow for it.

`wallSdf`
: A distance field to collide with instead of `sdfWorld`. The duck boat's leaves out the island slopes it can
  drive up, but keeps the city's blocks and the houses' footprint obstacles.

`noWalls`
: Skip wall collisions (the seaplane in flight).

`submerged`, `subTop`
: Set by `submarine.js`: under water (deeper than 1.2 m), and how far under the surface the tower's top is.
  Submerged, the boat skips the other boats, the moored boats, the regatta rivals and the bridges'
  tide check, traffic stops steering round it, and it makes no spray or wake. `passesUnder(p, b)` keeps the
  big ships solid until `subTop` is past their draft (`DRAFT`: barge and garbage barge 5 m, cruise ship 8 m).

### Submarines and the seabed

`world/below/seabed.js` gives the seabed: `depthFor(sdf)` from the distance to land (2.6 m at a quay, 0.45 m
deeper per metre out, 0.75 m more per metre past 30 m, at most 55 m; `sdfWorld` reads at most 60 m, so the
lakes bottom out near 52 m), and `bedAt(x, z)` raises that to a natural shore's own ground where it's higher
(`below/shore.js`: `islandHeight` for the islands, `height()` for the lido, marsh and river-locks regions,
falling away past 30 m from their land so there's no cliff at a region's edge), and lowers it to a region's own
`bed` where that's deeper (`regionBed`: the deep trench's ~70 m floor). `limitFor(sdf, tide, depth)`
says how deep a sub may go there: `'surface'`,
`'periscope'` (at least 3.5 m of water) or `'deep'` (at least 12 m, so never in a canal), and canals (within
20 m of land) are surface only below a −0.2 m tide. Each sub checks the water here and a little ahead along its
heading against its own keel and periscope depth (`SUBS` in `submarine.js`), steps between the levels on
{kbd}`E`, and rises by itself when the room shrinks. The river-locks region is surface only. Each sub's
`rate` is how fast it sinks (the small ones 3.9 m/s, the military one 10.5 m/s, the same in any water). Where the water is deeper than any lake (`MAX`, 55 m:
only a deep trench) `maxDeep` eases away over the next 12 m of depth so the sub follows the trench's floor (`trench`);
once it is down past `maxDeep` well inside, it is `walled`: the trench's side becomes a wall (`p.wallSdf`, the floor
to spare over `trenchWall(type)` turned into a distance, so `_collide` bumps it like a quay) and only the water
under its own hull sets its depth, so the cliff ahead never lifts it. Risen ({kbd}`E`) back to `maxDeep` it is let
out, and crossing the rim lifts it the way any rising bottom does. Underwater trial courses keep 8 m of floor
inside that wall (`deepEnough` in `missions/deepCourse.js`). The periscope is up only at periscope depth, and the
cockpit eye (`headLocal`) moves to its head there and back to the model's `eye` atop the sail otherwise. Deep
down the sub sets `camUnder`, and the chase camera (`cameraRig.js`) keeps under the surface, closer in; following
a sub it hops across the waterline instead of easing through it.

`world/below/footings.js` takes everything built standing in the water down to that seabed: once a cell's
`plain` and `facade` geometry is built, every vertex lower than −0.45 m is moved down to `bedAt − 0.6`, so
quay walls, posts, piles, dikes and bridge piers land where their own things were spawned. Geometry built
inside `MeshBuilder.afloat(fn)` (the port's and the arsenal's moored hulls) is left alone, and so is
anything at −0.3 or higher (pontoons). Something new that floats in a cell goes inside `afloat`. A post the
builders would drive into more than `POST_WATER` (5 m) of water is a buoy instead: `below/buoys.js` has
`postFits(gx, gz)` and `buoy(out, gx, gz, { lit, big, tint })` (used by the channel markers, the canal mouths'
posts and the regions' `pile`).

Each sub also has a propeller (`info.prop`, `info.propR` from its model) that spins with the throttle and,
under water, lets go a stream of bubbles (`boats/bubbles.js`), and a sonar: {kbd}`G` (the `sonar` action) calls
`Submarine.ping`, which snapshots the traffic boats, the underwater view's fish shoals and the salvage within
320 m as `contacts` (`kind: 'sonar'`, each revealed as the 140 m/s ring reaches it, fading out after 7 s). The
maps draw them with the other markers (`_markers` in `core/game/map.js`).

`environment/underwater.js` draws what's under the surface while the camera is below it: fog and background
switched to murk, the sky, sun, moon, stars, clouds and rain (which draw no fog) hidden, the water's reflector
hidden and a back-facing ripple plane drawn as the surface from below, a 320 m seabed patch rebuilt round the
camera every 40 m (from `bedAt`, kept just under the surface), weed and rocks scattered by a hash of the world, and three fish shoals. Coming up puts
every one of those back, including any fog the atmosphere set while you were down.

## The player boat

`boats/player.js` integrates the boat at a fixed step:

1. **Thrust** along the heading, from the throttle, plus boost.
2. **Drag:** quadratic and linear along the hull, and lateral across it. The lateral drag is what makes a
   boat carve instead of skid.
3. **Steering:** a yaw rate that follows the helm at the boat's `response`, scaled by speed.
4. **Water effects:** chop from the weather, wakes from other boats (`environment/wakeWaves.js`), and the
   shallows at low tide.
5. **Collisions** (below).

Then `updateVisual` sets the model's pitch, roll and bob from the motion.

**Drawn between steps.** Physics runs at a fixed 60 Hz, which often isn't the screen's rate (120 Hz on most
Macs). Each step keeps the pose before it (`px`, `pz`, `ph`, for the player and every traffic boat), and
`game._blend` sets a drawn pose (`rx`, `rz`, `rh`) that fraction of the way to the current one. `updateVisual`,
traffic and the camera (through `game._viewBody()`) use that pose. Without it a fast boat judders and looks
doubled. Jumps of more than 30 m, such as teleports, aren't blended.

**Speeds that aren't the hull's.** A special boat can drive the speed itself in `pre`, inside the fixed step:
the seaplane in the air sets its velocity from the throttle (up to 108.5 m/s, 211 kn) and zeroes the drag,
and the hydrofoil scales thrust and drag by how far up its foils it is (`foil`, 0 to 1), so its ~115 kn
comes only on the foils, and gradually. The seaplane's air speed is rate-limited (+3.2 / −3 m/s²) and it
takes off at 34.5 m/s (67 kn). A special boat that sets its own attitude in the air sets `fixedAttitude`, which
stops the hull's pitch and roll springs; a spec's `calm` (the duck boat's 0.4) scales down its rocking.

The big ships (`BIG_SHIPS` in `playerBoats.js`: barge, garbage barge, cruise ship, military submarine, aircraft carrier) are
`openWaterOnly`; {kbd}`B` opens a picker card (`ui.openShipPick`; the Boats panel lists them too, for touch), and
`switchBoat` puts the chosen one where `roomFor` finds room and {kbd}`V` returns to `homeBoat`. A model can place its own name plates (`plates`, with a yaw)
or plate (`plate`) and flag (`flag`), or ask for the name along both sides (`sidePlate: [z, y, width]`, set against
the hull as built by rays from either side: for a stern with nowhere flat, the gondola's and the subs'); see `paint.js`.
Each boat's paint (`settings.paint[type]`) holds its colours, its flag, its name (`name`), its lettering (`letters`, `font`) and what's bought for it (`finish`, `awning`, `lamp`).
Everything there is to choose, and its price or the lions it takes, is the `SHOP` table in `cosmetics.js`; what's been paid
for is `settings.bought`;
older saves' single `settings.flag` and `settings.boatName` are copied to every boat once (`migratePaint`).

## Collisions

`physics/collide.js` treats every boat as a **capsule**: a segment along its centreline swept by a circle of its
half beam. That covers the hull's full length and beam.

Walls
: `collideWalls` samples the distance field (`sdfWorld`) at points along the capsule. Where the capsule
  overlaps land, it pushes the boat out along the field's normal (`sdfNormal`), removes the velocity into the
  wall, and calls `onImpact`. That drives the bump sound, spray, rumble and the police. The field is sampled
  live, not cached, so moving things like lock gates work as walls.

Your own boat against walls
: `Player._collide` tests the hull outline's points against the field. Each touching point gets a rigid-body
  impulse at that point (the wall has infinite mass), so an off-centre hit spins the boat through its yaw
  inertia, with Coulomb friction along the wall (μ 0.22) and restitution that rises a little with speed.
  The hull reacts once a step, to the hardest contact (`_knock`): it rolls and pitches away from the hit.
  Past about 5 m/s it also sets `tumble` (0..1, gone in about 1.3 s). While `tumble` is set, the helm's hold
  on the yaw rate and the sideways drag both drop, the attitude springs loosen and, on a big hit, the boat
  hops. Yaw rate is capped at 3.2 rad/s. Boat-on-boat knocks (`onImpact`) use the same `_knock`.
  Back-to-back hits: each hit over 1 m/s adds `0.4 + 0.12 × hit` to `hitHeat` (capped at 2, fading
  0.45 a second, so about 2 s). The heat divides the restitution (`1 + 2.5h`), the spin a wall impulse
  gives (`1 + 1.5h`), tumble's grip on the helm and the skid (`1 + 2h`), and boost's extra thrust
  (`1 + 2h`). Without that, a boosted boat clipping one wall of a narrow canal is spun and driven across
  into the other faster than a shorter memory forgets the first hit, and ping-pongs.

Boats
: `capsuleGap` finds the closest points of two capsules. Overlapping boats exchange **momentum** through an
  impulse at the contact point (`mass.js` gives masses and inertia). A light boat hit by a heavy one is thrown
  aside while the heavy one barely slows, and off-centre hits set both spinning.

Fixed things
: Poles, piles, steps and lighthouses are listed per cell as obstacles `{g, r, a}`. `collideAnchored` treats
  them as immovable circles. One marked `float` (the trench's dive station) rides on the water with nothing
  under it: a sub whose tower top is more than 1.5 m down passes beneath.

Submarines
: A submerged sub passes under everything but the big ships' hulls (see `passesUnder` above). Other subs (`boats/deepSubs.js`) are
  `PlayerBoat` bodies driven by the game: at least two in any trench near you, now and then a roamer in a lake's deep
  water, each holding `deepFor(type, x, z)` (0 where it's too shallow to be well under periscope depth: it turns
  away). A dived sub meets them with `collidePair`, and the knock eases off their course.

Moored boats
: These are live bodies too (`MooredFleet` in `boats/moored.js`): drawn as instances, pushed by collisions, and
  each kept near its mooring.

## Wakes and spray

- **Wakes** (`boats/wake.js`): the V of the bow wave and the churned water behind the stern, for you, the traffic,
  race rivals and other players. Nothing is set by hand: the size, spread and lifetime come from the hull's length
  and beam and its speed (`wakeShape`, `wakeTan`), and boats without an engine leave hardly any churn. The newest
  part is pinned to the hull, and a wake is cleared when its boat is swapped or put down somewhere else. A runabout
  has a wash behind each of its two engines. The V opens square to the way the boat is really going, not to where it
  points. In a turn the outside throws the bigger wave and the inside a small one, and a sliding stern leaves a wider
  wash. The hull pushes its own wave aside (`_shove`), so the foam never shows through a banked boat.
- **Waves in the water** (`environment/wakeSwell.js`, Ultra only): the wakes near you are also drawn from above
  into a small picture of slopes, which the water adds to its own ripples, so reflections bend in them.
- **Wake waves** (`environment/wakeWaves.js`): a boat's wake spreads out at about 3.5 m/s, so it arrives a moment
  after the boat has passed. It's bigger from a fast, heavy boat. It rocks the moored boats, the traffic and
  you. The drawn wakes fold back off the quay walls.
- **Spray** (`boats/spray.js`): one shared pool of soft point sprites for bow spray, the rooster tail, sheets
  thrown off hard turns, impact splashes and the lock sluices.

## Moored boats

`MOORED_KINDS` in `boats/moored.js` lists every kind of boat that can be tied up: covered gondolas, skiffs,
topi, vaporetti, and bragozzi with three different painted sails. Each has a model, a length (`L`), a beam and a
build (how heavy it is). Cells list their moorings as `{ g, dir, type }`. The fleet draws each kind as an
instanced pool and turns the moorings into pushable bodies when a cell loads. Wakes rock them, and in a storm
they snatch at their lines on their own.
