// The daily challenge: starting the day’s two events, its result, the shared board and the link to send a friend.
// Methods of Game (core/game.js), mixed into its prototype.
import { settings } from '../settings.js';
import { getSeed, seedToHex } from '../rng.js';
import { PLAYER_BOATS } from '../../boats/playerBoats.js';
import { dayKey, dailySeed, dailyBoat, seededRandom, prettyDay, encodeBeat, KNOCK_S, DAILY_EVENTS } from '../../missions/daily.js';
import { Leaderboard } from '../../missions/leaderboard.js';
import { encodeChallenge } from '../../missions/ghost.js';
import { fmtTime } from '../../ui/ui.js';


export const dailyMethods = {
  _renderDaily() {
    const key = this._dailyKey || dayKey();
    const f = this.daily.friend.key === key ? this.daily.friend : {};
    this.ui.renderDaily({
      key, today: key === dayKey(), pretty: prettyDay(key), boat: PLAYER_BOATS[dailyBoat(key)].name,
      streak: this.daily.streak, playedToday: this.daily.playedToday, best: this.daily.best(key),
      friend: Object.fromEntries(Object.entries(f).filter(([k]) => DAILY_EVENTS[k])),
    });
    this._loadBoard(key);
  },

  /** the shared board for the day, into the daily panel */
  async _loadBoard(key) {
    this.ui.renderDailyBoards(null);
    const b = await Leaderboard.board(key);
    if ((this._dailyKey || dayKey()) === key) this.ui.renderDailyBoards(b, settings.nick || 'Gondolier');
  },

  /** race someone's daily time trial from the board */
  async raceDailyGhost(id) {
    const key = this._dailyKey || dayKey();
    const g = await Leaderboard.ghost(key, id);
    if (!g) return this.ui.toast('That ghost has gone (or the board is offline)');
    this.startDaily('sprint', key, g.run);
    if (this.ghosts.ghost) this.ui.toast(`Racing ${g.name}'s ${fmtTime(g.run.time)}`, 3000);
  },

  /** event: 'sprint' (the time trial) or 'delivery'; key: the day */
  startDaily(event, key = dayKey(), ghost = null) {
    if (!this.started || !DAILY_EVENTS[event]) return;
    this.ui.closeMenu();
    this.ui.hideResult();
    this.attractions.stop('teleport');
    this.trials.cancel(null);
    this.deliveries.cancel(null);
    this.jobs.cancelTaxi(null, this.player);
    this.pursuit.end(null);
    this.fishing.cancel(null);
    this.festival.stop();
    this.ghosts.stop();
    this.input.resetLever();
    // the day's world, from the start everyone gets, in the day's boat
    const seed = dailySeed(key);
    if (seed !== getSeed()) this.regenerate(seed);
    else this.spawn();
    if (this.autopilot.enabled) { this.autopilot.disable(); this.ui.setAutopilot(false); }
    const boat = dailyBoat(key);
    if (this.player.type !== boat) this.setBoat(boat);
    this.player.vx = this.player.vz = 0;
    this._fpsGrace = 5;
    this.dailyRun = { key, event };
    if (event === 'sprint') {
      this.startTrial('sprint', ghost, seededRandom(seed ^ 0x5eed));
      if (!this.trials.active) { this.dailyRun = null; return; }
      this.ui.toast(`Daily time trial: ${prettyDay(key)}`, 2500);
      return;
    }
    // the delivery: crates aboard at the start, to the same quay for everyone
    const p = this.player, rnd = seededRandom(seed ^ 0xde11);
    const need = p.beam * 0.5 + 1.8, cands = [];
    this.jobs._around(p.x, p.z, 10, (c) => {
      for (const st of c.stands) {
        if ((st.hw ?? 99) < need) continue;
        const d = Math.hypot(st.water[0] - p.x, st.water[1] - p.z);
        if (d > 350 && d < 700) cands.push([d, st]);
      }
    });
    if (!cands.length) { this.dailyRun = null; return this.ui.toast('No delivery today in this world, sorry'); }
    cands.sort((a, b) => (a[1].id < b[1].id ? -1 : 1));
    const [dist, dest] = cands[Math.floor(rnd() * cands.length)];
    this.deliveries.startFixed(p, dest, dist, { daily: true });
    this.audio.chime(2);
    this.ui.toast(`Daily delivery: crates for ${dest.name}, ${Math.round(dist)} m away. The clock's running, and every knock costs ${KNOCK_S} s`, 4200);
  },

  _dailyDone(event, score) {
    const run = this.dailyRun;
    this.dailyRun = null;
    if (!run) return;
    const r = this.daily.record(run.key, event, score);
    const vs = r.friend ? (r.beatFriend ? ` · beat your friend's ${fmtTime(r.friend)}!` : ` · your friend's ${fmtTime(r.friend)} still stands`) : '';
    setTimeout(() => this.ui.toast(`Daily ${DAILY_EVENTS[event].toLowerCase()}: ${fmtTime(score)}${r.improved ? ' (your best today)' : ` (best ${fmtTime(r.best)})`} · ${r.streak}-day streak${vs}`, 5500), 600);
    // up on the shared board (the sprint with its ghost, so others can race it)
    if (r.improved) {
      const ghost = event === 'sprint' && this._lastCourse ? encodeChallenge(this._lastCourse.run) : null;
      Leaderboard.submit(run.key, event, score, ghost).then((res) => {
        if (res && res.rank) setTimeout(() => this.ui.toast(`${res.rank === 1 ? 'Top of the board' : `#${res.rank} of ${res.of}`} on the day's ${DAILY_EVENTS[event].toLowerCase()} board`, 3500), 6500);
      });
    }
  },

  copyDailyLink() {
    const key = this._dailyKey || dayKey();
    const beat = encodeBeat(this.daily.best(key));
    const url = `${location.origin}${location.pathname}?daily=${key}${beat ? `&beat=${beat}` : ''}#${seedToHex(dailySeed(key))}`;
    const done = () => this.ui.toast('Daily result link copied: send it to a friend', 3000);
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => window.prompt('Copy this link:', url));
    else window.prompt('Copy this link:', url);
  },
};
