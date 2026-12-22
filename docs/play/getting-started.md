# Getting started

<p class="lede">Open it in a browser, press start, and you're on the water.</p>

## Playing in the browser

Acqua Lenta runs in any recent desktop or mobile browser with WebGL 2: Chrome, Edge, Firefox or Safari. There's
nothing to install. On the title screen press **Start** (or any key). Your boat is waiting in a canal near the
middle of the city, close to the world's **0, 0**: every voyage starts there.

On the first visit a short **tour** offers five steps: driving, a taxi fare, a postcard and a fishing line.
An arrow points to each target. You can skip it and replay it later from *Settings → Replay the tour*.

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
share the city. The minimap shows your coordinates along its lower edge. You can type a new seed under *Settings → World*, or press *Random world*: the game reloads on a new seed and starts you straight off driving. A new world clears *Recent* of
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

On a touch screen the game shows on-screen controls:
- **Left:** a joystick to steer.
- **Right:** a throttle lever that stays where you leave it, plus buttons for boost, the autopilot, the
  searchlight and rowing.
- **Top right:** the gear opens the menus.

Graphics start on the *Low* preset on phones. *Auto quality* also eases the detail down if the frame rate drops.
