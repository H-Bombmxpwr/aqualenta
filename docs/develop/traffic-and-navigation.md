# Traffic and navigation

<p class="lede">One pilot drives every boat: the player's autopilot, and every AI boat on the water.</p>

<figure class="shot narrow"><img src="../_static/shots/boat-taxi.webp" alt="Traffic and moored boats on a canal: every one of them is steered by the same pilot" loading="lazy" /><figcaption>Traffic and moored boats on a canal: every one of them is steered by the same pilot</figcaption></figure>

## The pilot

`navigation/pilot.js` is the shared brain. Each tick it answers two questions: which heading to steer for, and
how fast to go. It works in four parts.

Where to go
: Either a `CanalRoute` through the city or an `OpenCourse` out on a lake. It switches between them at the
  shore.

How fast
: The boat's cruise speed. It never goes faster than lets it slow for the bends ahead, given how hard it can
  turn and brake, or faster than the clear water ahead allows.

What's in the way
: A handful of headings around the route's are scored for wall clearance and for predicted contact over the
  next few seconds. Walls are checked with rays through the distance field. Contacts are with nearby boats,
  moored boats and poles. The pilot takes the cheapest heading, and slows for anything it is closing on and
  can't steer round.

Rules of the road
: Keep right. Meeting head on, both bear right. Crossing, give way to the boat on your right. AI boats always
  give way to the player. When a boat is stuck (pushing but going nowhere), it backs off toward open water and
  rejoins the route.

A pilot's body is `{x, z, heading, yawRate, vf, vx, vz, radius, segHalf, L}`.

## Routes

`navigation/route.js` (`CanalRoute`)
: Wanders the canal graph and picks a new direction at each junction. It turns that into a dense polyline the
  boat can follow continuously:
  - **Lanes:** each canal is a straight lane, kept to the right.
  - **Corners:** each junction turn is a rounded corner sized so this boat's hull clears the inside of the turn.
  - **Speed limit:** `speedLimit` looks along the route for the tightest bend ahead.

`navigation/openWater.js` (`OpenCourse`)
: Out on a lake: long straight runs and lazy curves instead of zig-zagging along the grid. It looks well
  ahead (further for faster, longer boats) for islands, lighthouses and the shore, and swings onto the
  clearest heading in good time. Now and then it picks a canal mouth and heads back into the city.

`navigation/riverPath.js`
: Follows the giant islands' rivers and the river & locks region.

`navigation/autopilot.js`
: The player's autopilot. A pilot drives your boat through its real controls (throttle, helm, boost) at about
  three quarters of its top speed. It works out its steering from the boat's own handling, so a skiff darts
  and a barge swings wide without overshooting. It rows the gondola in time, and sails the sailboat with the
  wind.

## Traffic

`boats/traffic.js` runs the AI fleet around the player. Every boat in it is one the player can drive too, in
its own colours (`boats/trafficSpecs.js`). Size decides where each may go:

| Size | Where |
| --- | --- |
| Up to 10 m long, 2.5 m beam | Every canal and the open water. |
| The 22 m vaporetto (`wideOnly`) | Wide canals and open water. |
| Sailboats, the 104 m freighter, the 100 m garbage barge and the 190 m cruise ship (`lakeOnly`) | Open water only, and only one of the three big ships at a time (`BIG` in `traffic.js`; the port's loop barges don't count). The cruise ship is rare and spawns only where there's at least 55 m of water all round. |
| The rowed gondola (`canalOnly`) | The canals. |

**Spawning.** Boats spawn and despawn out of sight, and only on water with clear room to either side. Their
number thins inside the regions (to 45% in towns and 25% in lagoon places), so a quiet marsh stays quiet. Now and
then a boat launches out of a squero's boatshed. Boats spawn in their lane, already pointing along the canal,
and at speed none spawn close ahead of you.

**Loops.** A region can give a fixed beat with `trafficLoop(r)`, a closed list of grid points. While you're in
it, two barges go round it (`_loopBarges`), steered by `loopSteer` instead of the pilot: they aim 60 m ahead
along the loop and slow or stop for anything in front. The port uses this for its working barges.

**Reactions.** AI boats pull over for a siren, scatter from the barge's foghorn and toot if you sit in their
way.

**Physics.** They're real bodies: they have mass and are shoved by collisions.

## The city's day

`life/schedule.js` sets who is out at what hour:
- **Dawn:** the rubbish boats.
- **Morning:** the market boats and the topi delivering to shops.
- **Rush hours:** the vaporetti and taxis.
- **Afternoon:** the gondolas.
- **Small hours:** quiet. A few taxis and a night vaporetto.

Each phase scales the overall density and multiplies each kind's spawn weight. The people on the quays thin out
at night too.

## Other people on the water

`missions/pursuit.js`
: The police. It watches for rams near a police boat and raises the wanted level, sends chasers with a pilot
  set to intercept, and sets up the roadblock at three stars.

`missions/regatta.js`
: The three rival crews, each driven by a pilot along the course. In an underwater regatta they are subs of the
  other kinds (`Regatta.subRivals`: the military one only where the whole course is deep enough for it), holding
  the depth a dived sub holds (`deepFor`), at no more than your sub's own top speed dived.

`missions/deepCourse.js`
: An underwater trial's course (`DeepPlanner`): steps of 10 m through water deep enough for the sub to stay down,
  with room either side for the gates, wandering a little and keeping clear of its own earlier stretch (so the
  rivals, who place themselves by the nearest bit of course, never jump ahead). Started over a trench, it stays
  in it. It has the canal planner's `shift()` / `wps` shape, so `trials.js` uses it the same way; gates get their
  depth (`y`) from `deepFor` and count only for a sub dived within 8 m of it. A sub put on the start line goes
  straight down to that depth (`Submarine.diveNow`).

`life/festival.js`
: The festa. Gondolas row a wide circle round the fireworks barge (`life/fireworksBarge.js`).

`boats/workboats.js`, `life/dockWorkers.js`
: Moored workboats, and the workers at the loading docks.
