# Deployment

<p class="lede">One small Node process on Railway that sleeps when nobody's playing.</p>

## What runs in production

`npm run build` makes a static bundle in `dist/`. `server.js` serves it, and relays multiplayer.
- **Two dependencies:** Node's built-in `http`, `fs` and `zlib`, plus two small packages for multiplayer: `ws`
  for the sockets and `obscenity` for the chat filter.
- **Compression:** each file is gzip-compressed once and kept in memory, so idle CPU is near zero.
- **Caching:** hashed assets under `/assets/` are cached for a year (`immutable`), music for a day, and
  `index.html` is always revalidated.
- **Health check:** `/healthz` answers `ok`.
- **The API:** `/api/...` goes to `api.js`, the daily leaderboard. See {doc}`leaderboard-api`.
- **Multiplayer:** WebSockets on `/mp` and the lobby's `GET /api/worlds` go to `mp.js`, in memory on the one
  replica. See {doc}`../develop/multiplayer`.

## Railway

`railway.json` holds the whole setup:

```json
{
  "build":  { "builder": "RAILPACK", "buildCommand": "npm run build" },
  "deploy": {
    "startCommand": "node server.js",
    "healthcheckPath": "/healthz",
    "sleepApplication": true,
    "numReplicas": 1,
    "limitOverride": { "containers": { "cpu": 0.5, "memoryBytes": 268435456 } }
  }
}
```

To deploy:

1. Create a project on [Railway](https://railway.com) from the GitHub repository.
2. Railway reads `railway.json`, builds with `npm run build` and starts `node server.js`. `PORT` is set by
   Railway.
3. Every push to `main` deploys again.

:::{important}
**Keep it near-free when idle.** `sleepApplication: true` lets Railway put the service to sleep after a quiet
spell, and the first visitor wakes it. One replica is capped at half a CPU and 256 MB. The game itself runs in
the browser, so the server only ever hands out files and the odd leaderboard post.

Multiplayer keeps that true: a socket is open only while someone has their world open or has joined one, and an
open socket keeps the service awake. So it costs only while people are sailing together. Roughly, at Railway's
rates ($10 per GB of memory a month, $20 per vCPU, $0.05 per GB sent out): the process uses about 80 MB and
very little CPU, a cent or two an hour awake; sixteen players in one world send out about 80 MB an hour, well
under a cent. Rooms are capped at 16, sockets at 4 per address and messages at 30 a second per player, so
nobody can run the bill up.
:::

### Optional: keeping the leaderboard across restarts

Without storage, the daily boards live in memory until the service sleeps. To keep them:
1. Attach a Railway **volume**.
2. Set `DATA_DIR` to its mount path, e.g. `/data`.

The boards are then saved to `DATA_DIR/leaderboard.json` a few seconds after each change, and read back on
start.

### What isn't deployed

`.railwayignore` keeps the yacht party's local clip (`public/easter/*.mp3`) out of deploys, since it's a
commercial song (see {doc}`../credits`).

## Anywhere else

Any host that runs Node 20 or later works the same way: `npm ci && npm run build && node server.js`.

**Static only.** The game is a static site, so `dist/` can also go on any static host: GitHub Pages, Netlify
or S3. On a static host there's no `/api`, so the daily leaderboard shows as offline. Everything else works.
