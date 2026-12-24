# Getting started

<p class="lede">Open it in a browser, press start, and you're on the water.</p>

## Playing in the browser

Acqua Lenta runs in any recent desktop or mobile browser with WebGL 2: Chrome, Edge, Firefox or Safari. There's
nothing to install. On the title screen press **Start** (or any key). Your boat is waiting in a canal near the
middle of the city, close to the world's **0, 0**: every voyage starts there.

On the first visit you're offered a **guided first voyage** in a practice world (always the same one, with
the city, open water, a grand canal and a town close by). It has fourteen short steps: driving, a taxi fare, a
postcard, fishing, switching boats ({kbd}`V`) and a boat's trick ({kbd}`E`), the big map with a pin and
the autopilot, a lion clue, flying, an air job, a town's job board and the Worlds panel for
[sailing with friends](multiplayer.md). An arrow points to each target, and some
steps have a *take me there* button. Any step can be skipped.

Money and trophies you earn on the voyage come with you; lions found there don't count, as your collection
starts in your own world. When the voyage ends, or you end it, you sail on in your own first world. *Skip to
my world* on the welcome card goes straight there. Closing the game mid-voyage picks it up at the same step
next time. *Settings → Replay the tour* runs it again.

:::{tip}
The game saves your settings, best times, trophies, postcards and catch log in the browser
(`localStorage`). Nothing about you is sent anywhere except the daily leaderboard, and you can opt out of
that in the Daily panel.
:::

<figure class="shot"><img src="../_static/shots/hud.webp" alt="The first thing you see: the top bar, the speed (bottom left) and the minimap (bottom right)" loading="lazy" /><figcaption>The first thing you see: the top bar, the speed (bottom left) and the minimap (bottom right)</figcaption></figure>

Under the minimap is the kind of place you're in: the city canals, a grand canal, the open lagoon, a lighthouse,
an island's coast, or a region by name (a painted village, the fish farms, the abandoned islands and so on). The big
map ({kbd}`M`) shows it too, in its bottom-left corner, and your coordinate in its bottom-right: *X, Y*,
in metres from 0, 0. Whatever you're steering for (a fare, a delivery, a fire, a lion's chart or rumour,
a café to sell fruit to) shows its own coordinate under the arrow up top. For a rough chart or a rumour
that's the centre of its circle, not the lion. Above the minimap are your lion collection (left;
click it for the trophy cabinet) and your purse (right): the money you've earned in this world.

Messages at the top of the screen and trophy pop-ups don't stay up long. The bell in the *Log* group of
the top bar (with an orange dot when there's something new) opens *Recent*: the last 80 messages, radio
lines and trophies, newest first.

## Running it yourself

You need [Node.js](https://nodejs.org) 20 or later.

```bash
git clone https://github.com/H-Bombmxpwr/aqualenta.git
cd aqualenta
npm install
npm run dev        # development server with hot reload: http://localhost:5173
```

To try the production build exactly as it is deployed:

```bash
npm run preview    # builds into dist/ and serves it with server.js: http://localhost:3000
```

## Seeds: sharing a city

Every city comes from a hexadecimal **seed** in the address bar, after the `#`:

```text
https://your-host/#715b8c74
```

The same seed always builds the same city, with the same canals, islands, regions and lions. Share the link to
share the city. The minimap shows your coordinates along its lower edge. You can type a new seed under *Settings → World*, or press *Random world*. Either way the game reloads on the
new world and starts you straight off driving, as it does whenever the world code in the address changes. A new world clears *Recent* of
the old world's messages and clues; your trophies stay.

## Address options

A few options can go in the address, before the `#`:

| Option | What it does |
| --- | --- |
| `?time=night` | Start at a fixed time: `day`, `golden` (golden hour) or `night`. |
| `?weather=rain` | Start with set weather: `clear`, `rain`, `fog` or `storm`. |
| `?autostart` | Skip the title screen. |
| `?ghost=…` | Race a friend's recorded run. Made by *Copy challenge link* after a Sprint, Grand Tour or Regatta. |
| `?daily=2026-12-20&beat=sprint.41.3` | Open that day's daily challenge and race a friend's times. Made by the daily result's *Share* button. |
| `?thumbs` | *Development only:* installs the tool that photographs the teleport destinations (see {doc}`../develop/testing`). |

Options combine as usual: `?time=night&weather=fog#715b8c74`.

## Phones and tablets

On a touch screen the game lays its controls out for two thumbs, and works upright or sideways (sideways is
roomier):
- **Bottom left: the stick.** Put your thumb down anywhere in the lower left and drag: sideways steers, up and down
  drives. A faint ring shows where it is until you've used it.
- **Bottom right: your right thumb's buttons.** *Boost* in the corner, the boat's *quirk* above it (it glows when
  there's something to do with it, such as a hop or a take-off) and the *searchlight* above that. Beside them, a
  *throttle lever* that stays where you leave it: once you've touched it the stick only steers, and a double tap
  sets it back to neutral. The gondola swaps the lever for a big *Row* button.
- **Bottom centre:** your speed, and over it the action pill. When it has a little arrow, tap it (cast a line,
  take the barge, a tip).
- **Top left: the dock.** The menu (every panel, as labelled tiles, plus full screen and hiding the HUD), the map,
  the camera and the autopilot.
- **Top right:** the minimap, your coordinates and where you are, with your lions and money beside it.

The buttons react the moment your finger lands, so you can tap the quirk or boost while your other thumb keeps
steering. Drag anywhere in the open middle or right of the screen to look around. Panels open full screen.

Graphics start on the *Low* preset on phones. *Auto quality* also eases the detail down if the frame rate drops.
