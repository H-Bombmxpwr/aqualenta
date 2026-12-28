# Testing and dev tools

<p class="lede">Two kinds of test: fast unit tests of the world generation in Node, and a smoke test that plays
the game in a headless browser. Run both before committing.</p>

## The tests

```bash
npm run lint      # eslint's recommended rules (eslint.config.js): a name declared twice, used but never defined…
npm test          # unit tests (Node's own runner, a second or so)
npm run smoke     # smoke test in headless Chrome (about a quarter of an hour)
npm run smoke -- seaplane   # only the checks whose names contain "seaplane"
npm run check     # lint, unit tests, a production build, then the smoke test
npm run shots -- minisub tourist   # pictures of boats from set angles, to look over after a model change
npm run shots -- cards             # the menu's real-model WebP cards, also copied to docs/_static/boats
npm run shots -- --menu            # all four Boats tabs, desktop, phone and landscape
npm run perf      # what a frame costs at six places: triangles, draw calls, milliseconds, memory (perf -- 1: on Medium)
```

- **Unit tests** (`tests/unit/*.test.mjs`) import the world modules straight into Node: the same seed makes
  the same world, every voyage starts on the water, the three towns are equally common, two towns never share
  a block, the seabed's depths and dive limits, natural shores shelving up, footings reaching the bed (and
  floating hulls left alone), the touch wording, the planes' way in to a runway (smooth, and dead on the centreline), every attraction's ring out on open water with a trophy to its name, every hand-placed lion standing on its boat and each sub's cockpit eye in open air, the chat filter and the
  multiplayer relay with real sockets (two players, chat, the sky, removing someone, full worlds), and so on. Anything that needs no browser can be tested here.
- **The smoke test** (`tests/smoke/`) starts the Vite dev server and a muted headless Chrome on spare ports,
  loads one fixed world and runs each check in `checks.mjs` through `window.__game`: every boat, every
  teleport, the seaplane and helicopter flights, the submarines (diving, the canal limit, passing under a taxi but
  not a cruise ship, the underwater view and the military sub, its chase camera following it down and its sonar ping), crashing into a ship, the big-ship picker, the aircraft carrier (the fighter off the catapult, its roar, about 400 kn, the afterburner, an automatic landing on the wire, a crash back aboard, its cameras), the sea fortress and its rocket plane, the ore dock, the thing to do at each famous place (played by a bot, its trophy won), the 5 km map, a map pin with
  the autopilot following it (in the city and on open water), an air job (a ring race), a town job (the
  market, shut and then open), multiplayer (a scripted second player on a WebSocket: joining, its sky, its
  boat drawn alongside, a bump, chat both ways, what its E shows and the police after it, your siren and horn, the paid jump to it, leaving) and the first voyage, from the Lion Quay and
  back with a lion. Any uncaught
  error or `console.error`, while the game starts or during a check, fails it. A failed check saves a
  screenshot to `tests/smoke/out/`. A check that leaves the menu, the big map, the big-ship card or photo mode
  open fails too, and the runner shuts it so the next check starts clean. Both servers are always shut down, on success, failure or Ctrl-C.
- **Chrome:** it uses `$CHROME` if set, otherwise Google Chrome or Chromium (or Edge, on Windows) where they usually live, or a
  Playwright download. It needs Node 22 or later (for its built-in `WebSocket`).

- **Shots** (`npm run shots -- <boat> …`): out on open water by day, each boat from behind, the side, close on
  the stern and from above, plus its C view (a sub's also at periscope depth and deep, and its chase camera
  down there), into `tests/smoke/out/shots/`. Look them over after changing a model: the unit tests catch a
  floating lion, not a deck hanging off the hull. With `--gallery` it makes the docs' boat gallery picture
  instead, one per boat, straight into `docs/_static/shots/boat-<boat>.webp` (800×500, the interface hidden,
  midday, clear sky, from ahead and to the left; it needs `cwebp`). With `--place <kind> …` it shoots a place
  instead (any teleport kind): from a boat where the teleport leaves you, from the air, the big map, and for a
  region with its own seabed from a mini-sub on its floor, as `place-<kind>-<view>.png`; add `--thumb` to write
  its teleport card picture to `public/tp/` and `docs/_static/tp/`.
- **CI** (`.github/workflows/ci.yml`) runs the lint, the unit tests and the build on Linux, Windows and macOS, on every push and pull
  request to `main`; the smoke test stays local.

`tests/smoke/browser.mjs` also has the helpers the checks and the shots share: `boot(page, base)` loads the
fixed world with the offers cleared, `toOpenWater(page, minSdf)` moves you out onto open water, and
`aim(page, from, at)` holds the camera at a point in the boat's own frame (`aim(page, null)` lets go).
To test what happens when the game starts (a save read, something taken off), use `page.reload()`:
`page.goto()` to the same address, `#seed` and all, only jumps within the page and nothing starts over.

To add a check, append `['what it checks', async (page) => { ... }]` to `CHECKS` in
`tests/smoke/checks.mjs`; `page.ev(expression)` runs code in the game and returns the result.

## Run and build

```bash
npm run dev       # Vite dev server with hot reload, http://localhost:5173
npm run build     # production bundle into dist/
npm run preview   # build, then serve dist/ with server.js (as on Railway), http://localhost:3000
```

The Vite dev server also answers `/api/...` through `api.js`, so the daily leaderboard works locally.

## In the browser

A few things help while working on the world:

- **A seed in the hash** (`#715b8c74`) gives the same city every time, so a bug can be found again.
- **The Teleport panel** jumps straight to any kind of place. Press a place again to go to the next one.
- **Address options:** `?time=night`, `?weather=fog` and `?autostart` set up a scene without clicking through.
- **`window.__game`:** the `Game` instance is reachable from the console. For example,
  `__game.teleport('marsh')` or `__game.world.cells.size`.

## Headless checks

Headless Chrome can drive the game from a script, with no window, for checks that are hard to judge by eye.
The pattern used during development:

1. Start Vite on a spare port: `npx vite --port 5179 --strictPort`.
2. Start Chrome or Chromium headless with software WebGL and a debugging port:

   ```bash
   chrome --headless=new --use-angle=swiftshader --enable-unsafe-swiftshader \
          --remote-debugging-port=9333 --user-data-dir=/tmp/prof
   ```

3. Drive it over the DevTools protocol (a small Node script with a WebSocket). Load
   `http://localhost:5179/?autostart#SEED`, `Runtime.evaluate` expressions against `window.game`, and
   `Page.captureScreenshot` for pictures.
4. **Kill both** when you're done.

Some checks this has been used for:
- **Streaming at speed:** drive the speedboat flat out in a straight line and count cells missing ahead of
  the boat.
- **Level-of-detail stability:** build a cell at detail 0 and at detail 2, and compare the buildings'
  positions and colours. They must match.
- **Region health:** build every region kind across a block of seeds and check for errors. Every kind should
  have a teleport spot on water.
- **Open water:** sample a large area and measure how much water is more than 200 m from any land.

## The teleport thumbnails

The pictures on the teleport cards (and in these docs) are made with a dev-only tool, `src/dev/thumbnails.js`.
It's loaded only by the dev server, and only when the address has `?thumbs`:

```text
http://localhost:5173/?thumbs&autostart#715b8c74
```

Then, in the console:

```js
await __thumbs('fishingTown')   // frame one place and return a JPEG data URL
await __thumbs.all()            // every place, as { kind: dataURL }
```

<div class="shots">
  <figure><img src="../_static/tp/fishingTown.jpg" alt="" loading="lazy" /><figcaption>fishingTown</figcaption></figure>
  <figure><img src="../_static/tp/arsenale.jpg" alt="" loading="lazy" /><figcaption>arsenale</figcaption></figure>
  <figure><img src="../_static/tp/riverLocks.jpg" alt="" loading="lazy" /><figcaption>riverLocks</figcaption></figure>
</div>

For each place the tool:

1. finds the nearest one (`finder.js`) and moves the (unseen) boat there, so that's where the world builds
2. waits for the cells to finish
3. hides the boat, markers and gates, and pushes back the fog
4. places the camera with the shot from `world/showcase.js`
5. renders at 480 × 300

The shots in `showcase.js` are worked out from each place's own geometry:
- the fishing town's market square, from across its spine canal
- the shipyard's water gate, from outside
- a lock, from the river below
- and so on

Save the results as `public/tp/KIND.jpg`. Keep them small: they're about 30 KB each at JPEG quality 0.85.
