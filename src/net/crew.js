// A job done together: start a fare or a delivery in a shared world and the players near you are asked along (Y, as
// for a race). Those who say yes sail with you to the same quay, and everyone who gets there is paid what you are,
// in full. Whose job it is runs it as if alone (missions/jobs.js, delivery.js): this watches it start and end, and
// tells the others. The server only passes the messages on, to the players each names (mp.js `crew`).
const REACH = 300; // m: how near a player must be to be asked
const ASK = 20; // s an invitation stands
const THERE = 60; // m from the quay counts as there
const LATE = 90; // s after it's delivered in which you can still arrive

/** what a finished job pays someone d metres from its quay, `since` seconds after: null, not there yet */
export const share = (pay, d, since) => (d <= THERE ? pay : since > LATE ? 0 : null);

export class Crew {
  constructor(game) {
    this.g = game;
    this.mine = null; // your own job, others asked: { job, kid, asked: [ids], with: Set(ids) }
    this.job = null; // someone else's you've joined: { from, nick, kid, kind, x, z, name, pay (once it's done), since }
    this.asked = null; // an invitation still up: { from, kid, t }
    this.beam = null;
  }

  _tell(to, m) { if (to.length) this.g.mp.tell({ t: 'crew', to, ...m }); }

  /** your own job, if it's one to share: a fare or a delivery (not the daily's) */
  _own() {
    const { jobs, deliveries } = this.g;
    if (jobs.taxi) return { job: jobs.taxi, kind: 'fare' };
    return deliveries.job && !deliveries.job.daily ? { job: deliveries.job, kind: 'load' } : null;
  }

  // ---- your job ----

  _watch() {
    const own = this._own();
    if (this.mine && this.mine.job !== own?.job) {
      // over: `paid` is what it brought in (none: called off)
      const { job, kid, asked, with: w } = this.mine;
      if (job.paid != null) {
        this._tell([...w], { op: 'done', kid, pay: job.paid });
        this._tell(asked.filter((id) => !w.has(id)), { op: 'off', kid });
      } else this._tell(asked, { op: 'off', kid });
      this.mine = null;
    }
    if (!own || this.mine) return;
    const { mp, player: p } = this.g;
    const near = [...mp.others.values()].filter((r) => r.snaps.length && Math.hypot(r.x - p.x, r.z - p.z) < REACH).map((r) => r.id);
    this.mine = { job: own.job, kid: Math.floor(Math.random() * 1e9), asked: near, with: new Set() };
    const [x, z] = own.job.dest.water;
    this._tell(near, { op: 'ask', kid: this.mine.kid, kind: own.kind, x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 });
  }

  // ---- theirs ----

  /** a message, from the player r */
  msg(m, r) {
    const { g } = this, { ui } = g;
    switch (m.op) {
      case 'ask': {
        if (this.job || g._busy() || g.trials.active || g.race.busy || g.pursuit.active || g.cutscene) return;
        const name = g.jobs.nearStand(m.x, m.z, 30)?.name || 'a quay', from = r.id;
        this.asked = { from, kid: m.kid, t: ASK };
        ui.ask('crew', `crew${m.kid}`, {
          icon: m.kind === 'fare' ? 'gondola' : 'crate', title: `Sail with ${r.nick}`,
          did: `${r.nick} is off ${m.kind === 'fare' ? 'with a passenger' : 'with a delivery'} for ${name}.`,
          desc: 'Get there too and you’re paid the same as they are.',
          accept: () => {
            this.asked = null;
            this.job = { from, nick: r.nick, kid: m.kid, kind: m.kind, x: m.x, z: m.z, name, pay: null, since: 0 };
            this._tell([from], { op: 'join', kid: m.kid });
            g.audio.chime(1);
            ui.jobShow();
          },
        });
        return;
      }
      case 'join':
        if (this.mine?.kid !== m.kid || !this.mine.asked.includes(r.id)) return;
        this.mine.with.add(r.id);
        ui.toast(`${r.nick} is coming along: you’re both paid in full`, 2600);
        return;
      case 'out':
        if (this.mine?.kid === m.kid) this.mine.with.delete(r.id);
        return;
      case 'off':
      case 'done': {
        if (this.asked?.kid === m.kid) { this.asked = null; ui.unask('crew'); }
        const J = this.job;
        if (!J || J.kid !== m.kid || J.from !== r.id) return;
        if (m.op === 'off') this.cancel(`${r.nick}’s job is off`, false);
        else J.pay = m.pay;
      }
    }
  }

  /** out of a job you'd joined (say: tell whose it is) */
  cancel(why = null, say = true) {
    const J = this.job;
    if (!J) return;
    if (say) this._tell([J.from], { op: 'out', kid: J.kid });
    this.job = null;
    if (this.beam) this.beam.visible = false;
    this.g.ui.jobHide();
    if (why) this.g.ui.toast(why, 2600);
  }

  /** a player's gone */
  left(id) {
    if (this.asked?.from === id) { this.asked = null; this.g.ui.unask('crew'); }
    if (this.job?.from === id && this.job.pay == null) this.cancel(`${this.job.nick} has left: the job’s off`, false);
    this.mine?.with.delete(id);
  }

  /** the shared world's closed */
  offline() {
    if (this.asked) this.g.ui.unask('crew');
    this.asked = this.mine = null;
    this.cancel(null, false);
  }

  update(dt) {
    this._watch();
    if (this.asked && (this.asked.t -= dt) <= 0) { this.asked = null; this.g.ui.unask('crew'); }
    const J = this.job;
    if (!J) return;
    const { player: p, ui, jobs, audio } = this.g, dx = J.x - p.x, dz = J.z - p.z, d = Math.hypot(dx, dz);
    if (J.pay != null) {
      const pay = share(J.pay, d, J.since += dt);
      if (pay != null) {
        this.cancel(null, false);
        if (!pay) return ui.toast(`Too late for ${J.nick}’s job this time`, 2600);
        jobs.earn(pay);
        audio.fanfare(true);
        return ui.toast(`Delivered with ${J.nick}! €${pay} for you too (€${jobs.earned} earned)`, 3800);
      }
    }
    if (!this.beam) { this.beam = jobs.beam.clone(); this.g.scene.add(this.beam); }
    this.beam.visible = true;
    this.beam.position.set(J.x, 35, J.z);
    ui.jobShow();
    ui.jobUpdate({
      title: `With ${J.nick}: ${J.name}`, at: [J.x, J.z], dist: d, bearing: Math.atan2(dx, dz) - p.heading,
      time: J.pay == null ? null : LATE - J.since,
      sub: J.pay != null ? `${J.nick} is there: €${J.pay} for you when you are` : d < THERE ? `You’re here: wait for ${J.nick}` : 'Get there too, and you’re paid the same',
    });
  }

  get goal() { return this.job && { x: this.job.x, z: this.job.z }; }
  get markers() { return this.job ? [{ x: this.job.x, z: this.job.z, kind: 'dest' }] : []; }
}
