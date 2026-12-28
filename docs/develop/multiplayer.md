# Multiplayer

<p class="lede">The world is built from the seed on every machine, so only the boats travel. One room per seed,
in memory on the one server, relayed over a WebSocket.</p>

## How it fits together

```text
mp.js                 the relay (server.js and the Vite dev server attach it): rooms per seed, GET /api/worlds
src/net/net.js        the game's side: connect, send your boat, draw the others, the sky, the bumps
src/net/remoteBoats.js  another player's boat: a PlayerBoat in their look, slid between packets, a name tag
src/net/fx.js         what a boat's E shows (and the police after it): read off your boat, drawn on theirs; horns heard nearby;
                      SongMix, the songs others are playing
src/net/race.js       a shared race: invites, the line-up, places and the results board, on top of missions/trials.js
src/net/sharedTraffic.js  the same traffic for everyone: whose game runs which boat, and the others' moved along here
src/net/crew.js       a fare or a delivery done with the players nearby
src/net/signals.js    the set phrases over a boat, and the pings on the map
src/net/chat.js       the chat box (the signals are over it)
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
| `look` `{ look: { type, paint, fig, skipper, home } }` | when your boat or paint changes | cleaned (colours; the flag; `home`: which lions are on their Lion Quay, one bit each; the boat's name filtered like a nickname, a rude one dropped), kept, relayed |
| `fx` `{ fx: { ... } }` | what your E shows (fx.js: lights and siren, the fireboat's jets, the skier, the cargo, singing, the cruise ship's helicopter, the police boats after you, the carrier left behind while you fly its fighter, the game you're playing at a famous place (its moving part and its sounds), and a few more), and `m`, the song you're playing and where in it (`[number, seconds]`, which `SongMix` turns into the one song each player hears: none while their own plays, else the first one they came near): every packet while something in it moves, else on a change and every 2 s | only those keys, numbers or short lists of numbers, relayed |
| `ev` `{ e }` | a one-off sound: `horn`, `fog`, `splash`, heard from your boat | only those, relayed |
| `sky` `{ sky: { clock, cycle, dm, wx, tide } }` | every 3 s, from the opener only | kept for joiners, relayed |
| `chat` `{ text }` | a line | filtered, one per 2 s, sent to everyone (sender too) |
| `where`, `nick`, `kick` | for the lobby; a new name; the opener removing someone | a name at most every 5 s |
| `race` `{ op, to: [ids], rid, … }` | a shared race (below): `invite` (type, boat), `join`, `go` (course, slots, racers), `gate` (i), `res` (time, or null: out) | each `op`'s fields checked (`cleanRace`), passed only to the ids in `to` |
| `crew` `{ op, to: [ids], kid, … }` | a job together: `ask` (kind, x, z), `join`, `out`, `done` (pay), `off` | checked (`cleanCrew`), at most 12 a second, only to the ids in `to` |
| `tr` `{ to: [ids], b: [[n, kind, x, z, heading, speed, flag]…] }` | the traffic your game runs, 4 a second, while someone is within 800 m | checked and rounded (`cleanTraffic`, 36 boats at most), at most 10 a second, only to the ids in `to` |
| `sig` `{ i }`, `ping` `{ x, z }` | a set phrase by its number; a spot on the map | relayed, one a second and one per 2 s |

The server sends `welcome` (your id, the opener, the room's sky, who's there), `join`, `leave`, `host` (the
opener left: the next to have joined takes over), the relayed `s` / `look` / `fx` / `ev` / `lion` (a lion found: whoever is within 60 m gets it too) / `sky` / `chat` / `nick`, and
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
- **Shared races** (`SharedRace`, `game.race`): `game.startTrial` in a shared world calls `race.invite(type)` for a
  Sprint, Tour or Regatta, which asks the players within 300 m it can see (`invite`, named by id). An invite shows
  as the `ui.ask` card; *Take it* sends `join`. After 10 s the starter runs `startTrial(…, solo)` (the course is
  made as usual), works out places behind it on the start (`_lineUp`: beside the starter first, then rows of two
  or one, each checked against `sdfWorld` for the starter's boat) and sends `go` with the course (gates rounded,
  well under the 2 KB cap) to those who joined. Each joiner keeps its boat (`home`), takes the starter's
  (`setBoat`), runs the same course (`startTrial(type, …, course, true)`) and moves `trials.startPos` to its own
  slot. Each game runs its own race: it sends `gate` and `res`, and works out `trials.place` from the others'
  gates and positions (`trials.shared` shows it for any kind; `race.humans` keeps the Regatta's computer crews
  away). The first `res` starts a 60 s cutoff; your finish or quitting (the trial no longer active) ends your
  race: your boat back, and `ui.raceBoard` in the result card. A player leaving counts as out. `boatLocked()`
  (`game/boats.js`) refuses boat changes during any trial, and while waiting for a race's start.
- **Map:** `mp.markers()` adds `kind: 'player'` markers to `_markers()`, drawn by the minimap.

## Limits

16 players a world, 300 worlds, 4 sockets per address, 30 messages a second per player (it sends about 12, about 22 while its E shows something moving),
2 KB a message, a heartbeat every 25 s. Nothing is written to disk.

## Tests

`tests/unit/mp.test.mjs` runs the relay on a spare port with real sockets (two players, separate worlds, chat,
the sky and its hand-over, `fx` and `ev` cleaned, removing someone, full worlds, the per-address cap, a shared race's messages reaching only
the players named) and the filter; `tests/unit/crew.test.mjs` does the jobs, traffic, signals and pings. The smoke check
`multiplayer: …` joins a world a scripted WebSocket player opened, and checks its sky, its boat alongside, the
map marker, a bump, chat both ways and leaving. `multiplayer races: …` has the scripted player invite the game
(asked, lined up in its boat, locked in it, out with the board up and its own boat back), then be invited to a
Regatta the game starts (sent the course and its place; no computer crews).
