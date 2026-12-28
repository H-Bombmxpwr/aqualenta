# Interface

<p class="lede">The HUD is plain HTML over the canvas: an icon bar, panels, a minimap on a 2D canvas, and one
stylesheet.</p>

<figure class="shot"><img src="../_static/shots/hud.webp" alt="The HUD: the top bar, the speed and the minimap over the canvas" loading="lazy" /><figcaption>The HUD: the top bar, the speed and the minimap over the canvas</figcaption></figure>

## Where things live

| File | What |
| --- | --- |
| `index.html` | The page: the HUD, every panel and menu, and the **brass icon set**, inline SVG `<symbol id="i-…">` elements used as `<svg class="ic"><use href="#i-wheel"/></svg>`. |
| `src/ui/ui.js` | The `UI` class: builds the top bar, wires every button to a hook, renders the speedometer, toasts, prompts, the radio, the job and trial panels and the controls list. |
| `src/ui/panels/boats.js` | The Boats panel: the boat list and its card, the skipper and the boat shop. Methods of `UI`, mixed in. |
| `src/ui/panels/`: `cabinet.js`, `daily.js`, `tides.js`, `album.js`, `news.js` | The other big panels, one file each, mixed into `UI` the same way: the logbook and trophies, the daily challenge, the tide planner, the album and its catch log, the Recent list. |
| `src/ui/style.css` | All the styling: glass panels, the brass palette, cards, the teleport grid, medals. |
| `src/ui/minimap.js` | The minimap and the big map. |
| `src/ui/photoMode.js` | Photo mode. |
| `src/ui/boatPreview.js` | The Boats menu's model of your boat: its own small renderer on a canvas over the menu (the game's canvas is under the menu's blur), made the first time the menu opens, rebuilt when the boat or its look (paint, flag, name, skipper, figurehead) changes; beside the panel, or at the top of it on a touch screen or under 900 px. |
| `src/ui/album.js` | The postcard album, kept in `localStorage` as small JPEGs (up to 60). |
| `src/ui/hints.js` | First-run hints in the prompt pill: what a new thing is for the first time you come near it, and one untried shortcut at a time. |
| `src/ui/tutorial.js` | The first voyage: five steps in your own world, each shown in the Next line with an arrow in the view. Its step is kept in `localStorage`. |
| `src/ui/nextLine.js` | What the one "Next" line under the top bar says: the fruit boat's café, the first voyage's step, or the lion you're after. A pure function; `core/game/hud.js` feeds it. |
| `src/input/input.js` | Keyboard, gamepad, touch (nipplejs) and the key bindings (`BINDINGS`). |

## The top bar

The bar has three groups (`.tb-group` with a `data-label`):
- **Voyage** on the left.
- **Helm** and **Log** on the right.

The middle stays free for trial and job panels. Buttons are icon-only, and their names show on hover (and to
screen readers through `aria-label`).

### Style rules

- **Icons are custom brass SVG.** Draw a new `<symbol>` in `index.html` in the same style: strokes in
  `currentColor`, a 24×24 view box. Don't use emoji.
- **A new panel gets its own top-bar button** in the group it belongs to.
- **Panels are glass:** warm translucent brown (`--glass`) with cream text, rounded corners and the serif type
  used everywhere.

## Panels

<div class="shots panels">
  <figure><img src="../_static/shots/panel-boats.webp" alt="" loading="lazy" /><figcaption>Boats</figcaption></figure>
  <figure><img src="../_static/shots/panel-teleport.webp" alt="" loading="lazy" /><figcaption>Teleport</figcaption></figure>
  <figure><img src="../_static/shots/panel-tides.webp" alt="" loading="lazy" /><figcaption>Tide planner</figcaption></figure>
  <figure><img src="../_static/shots/panel-cabinet.webp" alt="" loading="lazy" /><figcaption>Logbook</figcaption></figure>
</div>

Two small HUD cards show only for one boat: the sailboat's wind dial (`#wind`, `ui.setWind`) and the
seaplane's flight panel (`#flight`, `ui.setFlight`), fed from `Seaplane.instruments()` a few times a second.

Each panel is a `<div class="overlay" id="…-menu">` with a `.panel` inside. `UI` opens one at a time and
pauses the game behind menus where it makes sense. Common pieces:
- `.seg`: segmented controls.
- `.slider`: range inputs.
- `.tp-card`: the picture cards in the teleport menu.
- `.medal`: trophy medals, drawn by `medalSVG()`.

## The minimap

`ui/minimap.js` draws on a 2D canvas, heading-up, with the player fixed in the centre.

City blocks
: Drawn straight from the layout (`slab()`), so streets show before they're built in 3D. Town regions' blocks
  are tinted by kind.

Islands
: Drawn from `islandsNear` and `shoreRadius`.

Region outlines
: Each lagoon region's distance field is contoured with **marching squares** into smooth outlines. They're
  computed in 192 m world tiles at 4 m steps and cached, then filled in the region's colour (`KIND_COL`).
  Works such as quays and dikes are drawn a shade darker. This is why the marsh and the ruins look as smooth
  as the big islands instead of blocky.

  A region can draw a simpler outline (`mapSdf`) and shapes of its own on top (`mapShapes`): the port's
  docks, ships, cranes and containers.

Markers
: Traffic, fares, deliveries, berths, bottles, viewpoints, gates, the route ahead, lighthouses, fires (pinned
  to the rim when off the map), floating salvage, and police flashing red and blue.

The map itself has no text labels. Under the minimap, and in the big map's corner, a label names the kind of
place you're in and the region's name (`world/whereAmI.js`, refreshed every 0.4 s). The colour-blind palette swaps the marker colours for blues, oranges, yellow and
white. The big map ({kbd}`M`) uses the same drawing, north-up and zoomable.

## Input

`input/input.js` merges every source into an analog `throttle` and `steer` plus one-shot actions:

- **Keyboard:** through `BINDINGS`. Each entry is `[action, default key, fixed second key, label, group]`.
  Held actions are read every frame. The rest fire once.
- **Gamepads:** polled every frame. Triggers, the left stick and the buttons are mapped to the same actions.
- **Touch:** a nipplejs joystick, a sticky throttle lever, and buttons. A pointer drag orbits the camera.

Rebinding stores codes in the settings. The controls list in *Log → Controls* is built from `BINDINGS`, so
it's always in step.
