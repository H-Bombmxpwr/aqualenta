# Leaderboard API

<p class="lede">The only state the server keeps: today's daily-challenge times.</p>

`api.js` is shared by `server.js` in production and by a Vite middleware in development (`vite.config.js`).
It's kept small and cheap on purpose:

- **Only nearby days:** boards are kept in memory for yesterday to tomorrow (time zones). Older days are pruned.
- **Small boards:** the best 50 per event. Only the top 10 are ever served.
- **One entry per player:** the player is a random id (`pid`) the browser makes. There are no accounts and
  no personal data.
- **Rate limit:** at most 6 posts a minute per address.
- **Size limit:** bodies are capped at 64 KB.
- **Optional saving:** to `DATA_DIR` (see {doc}`deployment`).

## Endpoints

### `GET /api/daily/<YYYY-MM-DD>`

The day's top 10 in each event, without ghost data.

```json
{
  "sprint":   [{ "id": "k3j9x2", "name": "Lucia", "time": 41.3, "ghost": true }],
  "delivery": [{ "id": "p8q1za", "name": "Marco", "time": 77.9, "ghost": false }]
}
```

### `GET /api/daily/<YYYY-MM-DD>/ghost/<id>`

One entry's recorded time-trial run, for racing it.

```json
{ "name": "Lucia", "time": 41.3, "ghost": { "...": "compact recorded path" } }
```

`404` if there's no such entry, or it has no ghost.

### `POST /api/daily/<YYYY-MM-DD>`

Submit a result.

```json
{ "event": "sprint", "name": "Lucia", "time": 41.3, "pid": "a1b2c3d4e5", "ghost": { } }
```

| Field | Rule |
| --- | --- |
| `event` | `sprint` (time trial) or `delivery`. |
| `time` | Seconds, from 5 to 3600. |
| `pid` | 6 to 24 lower-case letters and digits. |
| `name` | Shown on the board. Trimmed and length-limited. |
| `ghost` | Time trial only, optional. It's checked against the time, and a ghost that doesn't fit is refused. |

The date must be today, give or take a day. Errors come back as `{ "error": "…" }` with status `400`
(a bad result or a closed day), `405`, `413` (too big) or `429` (slow down).

## The client

`src/missions/leaderboard.js` posts finished daily results, unless the player has opted out, and fetches the
board for the Daily panel. If the API can't be reached (offline, or a static host), the panel says so and
the daily challenge still works locally.
