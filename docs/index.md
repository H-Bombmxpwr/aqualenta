# Acqua Lenta

<div class="hero">
  <img src="_static/favicon.svg" alt="" />
  <p>An endless boat ride through a procedurally generated city on the water, in the browser.</p>
</div>

Acqua Lenta ("slow water") is a driving game set on the water. Take a boat out into a canal city that never ends:
canals open onto lagoons, islands rise out of the water, and further out there are fishing towns, salt marshes,
walled shipyards and a river with locks. Everything is generated in code from a seed. The buildings, boats,
textures, sound and music are all built as you sail, and the same seed always gives the same city.

<figure class="shot"><img src="_static/shots/canal-day.webp" alt="Morning on a grand canal" loading="lazy" /><figcaption>Morning on a grand canal</figcaption></figure>

<a class="pill" href="play/getting-started.html">Start playing</a>
<a class="pill dark" href="develop/architecture.html">How it's built</a>

<div class="places">
  <figure><img src="_static/tp/grand.jpg" alt="" /><figcaption>The grand canal</figcaption></figure>
  <figure><img src="_static/tp/paintedVillage.jpg" alt="" /><figcaption>A painted village</figcaption></figure>
  <figure><img src="_static/tp/fishingTown.jpg" alt="" /><figcaption>A fishing town</figcaption></figure>
  <figure><img src="_static/tp/arsenale.jpg" alt="" /><figcaption>A walled shipyard</figcaption></figure>
  <figure><img src="_static/tp/marsh.jpg" alt="" /><figcaption>The salt marsh</figcaption></figure>
  <figure><img src="_static/tp/lido.jpg" alt="" /><figcaption>A barrier beach</figcaption></figure>
  <figure><img src="_static/tp/port.jpg" alt="" /><figcaption>The mainland port</figcaption></figure>
  <figure><img src="_static/tp/riverLocks.jpg" alt="" /><figcaption>A river with locks</figcaption></figure>
</div>

## What's in these docs

**Playing**
: How to start, the controls, the boats, everything there is to do, the world and its places, and the settings.

**Developing**
: How the game is put together. Covers the game loop, how the world is generated, how to add a new kind of
  region, boats and physics, traffic and navigation, rendering, sound, the interface, and how to test changes.

**Running it**
: Deploying the game to Railway, the daily leaderboard API, and how these docs are built and published.

```{toctree}
:caption: Playing
:maxdepth: 2
:hidden:

play/getting-started
play/controls
play/boats
play/activities
play/world
play/settings
play/multiplayer
```

```{toctree}
:caption: Developing
:maxdepth: 2
:hidden:

develop/architecture
develop/world-generation
develop/regions
develop/boats-and-physics
develop/traffic-and-navigation
develop/rendering
develop/audio
develop/interface
develop/multiplayer
develop/testing
```

```{toctree}
:caption: Running it
:maxdepth: 2
:hidden:

operate/deployment
operate/leaderboard-api
operate/docs
credits
```
