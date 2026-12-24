# Multiplayer

<p class="lede">The world is built from the seed on every machine, so only the boats travel. One room per seed,
in memory on the one server, relayed over a WebSocket.</p>

## How it fits together

```text
mp.js                 the relay (server.js and the Vite dev server attach it): rooms per seed, GET /api/worlds
src/net/net.js        the game's side: connect, send your boat, draw the others, the sky, the bumps
src/net/remoteBoats.js  another player's boat: a PlayerBoat in their look, slid between packets, a name tag
src/net/chat.js       the chat box
src/net/lobby.js      the Worlds panel
src/net/filter.js     cleanChat / cleanNick on the `obscenity` library's English list, used by the server (the one that counts) and the game
```

The game makes one `Multiplayer` (`game.mp`). It's off until `mp.open()` (the panel's button, or `?mp` in the
address: invite links and worlds joined from the lobby, which reload into the new seed with `?mp` kept). While
you're in a world `?mp` stays in the address, so a reload brings you back in.

## The messages

JSON over one socket, `ws(s)://<host>/mp?seed=<hex>&nick=<name>`.

| From the game | What | Server |
|---|---|---|
| `s` `{ d: [x, z, heading, lift, speed, throttle, flags] }` | your boat, 10 a second (`flags & 1`: dived) | checked, relayed |
| `look` `{ look: { type, paint, fig, skipper } }` | when your boat or paint changes | cleaned (colours; the flag; the boat's name filtered like a nickname, a rude one dropped), kept, relayed |
| `sky` `{ sky: { clock, cycle, dm, wx, tide } }` | every 3 s, from the opener only | kept for joiners, relayed |
| `chat` `{ text }` | a line | filtered, one per 2 s, sent to everyone (sender too) |
| `where`, `nick`, `kick` | for the lobby; a new name; the opener removing someone | a name at most every 5 s |

The server sends `welcome` (your id, the opener, the room's sky, who's there), `join`, `leave`, `host` (the
opener left: the next to have joined takes over), the relayed `s` / `look` / `sky` / `chat` / `nick`, and
`no` (`full`, `removed`, `busy`, `bad world`), `slow`, `kicked`.

## On the game's side

- **Other boats** (`RemoteBoat`): built as a `PlayerBoat` with the other player's paint, skipper and
  figurehead swapped into `settings` for the moment it's built. Drawn 150 ms in the past, between the two
  packets either side, and run on along the last heading for up to half a second when one is late. Name tags
  are sprites on their own layer (`TAG_LAYER`), which the water's mirror camera has switched off, so names
  don't show upside down in the canal.
- **Bumps** (`Multiplayer.step`, right after your boat's physics step): the other boat is a body like any
  traffic boat, with its own mass and the velocity and spin it's moving at on your screen (eased from its
  drawn positions), so `collidePair` in `physics/collide.js` swaps momentum between the two. Your boat keeps
  what it was given. Theirs drifts off by its share (`RemoteBoat.nudge`), which fades over about half a second
  while their own packets catch up: their screen ran the same collision on their boat.
- **The sky:** a joiner takes the opener's weather and tide as fixed modes (not saved) and their clock through
  `skyClock()` in `_timeOfDay`, run on from when it arrived if the opener's day is cycling. Leaving puts your
  own settings back. While you're not the opener, `ui.setSkyLocked` disables the Time & weather controls and
  `_skyMine()` makes their handlers refuse; photo mode's hour is off in any shared world.
- **No pause:** `game._shared` (`mp.on`) turns off the single-player stops: `paused` (menus, photo mode) and the
  camera hold in `frame()`, and `_onTabHidden` (which otherwise stops your boat and the sound) only catches the
  clock up on coming back.
- **Map:** `mp.markers()` adds `kind: 'player'` markers to `_markers()`, drawn by the minimap.

## Limits

16 players a world, 300 worlds, 4 sockets per address, 30 messages a second per player (it sends about 12),
2 KB a message, a heartbeat every 25 s. Nothing is written to disk.

## Tests

`tests/unit/mp.test.mjs` runs the relay on a spare port with real sockets (two players, separate worlds, chat,
the sky and its hand-over, removing someone, full worlds, the per-address cap) and the filter. The smoke check
`multiplayer: …` joins a world a scripted WebSocket player opened, and checks its sky, its boat alongside, the
map marker, a bump, chat both ways and leaving.
