// The lion collection: tiers, figureheads, the cabinet, and lions added or taken by the cheats.
// Methods of Game (core/game.js), mixed into its prototype.
import { settings, saveSettings } from '../settings.js';
import { SILVER_FIGURE } from '../../missions/lions.js';
import { FLAGS, PAINTS, lionsNeeded } from '../../boats/paint.js';

export const lionsMethods = {
  /** after a cheat adds lions: the world's lions set out afresh (the ones you now have are gone from it), the
   *  trophies they earn given at once, and a newly earned figurehead put on the bow. Returns a note for the message */
  _lionsAdded(before) {
    const L = this.lions, now = this._lionTiers(), got = [];
    if (this._lionStart) { L.setup(...this._lionStart); this._lionsKeepClear(); }
    const had = new Set(Object.keys(this.achievements.got));
    this.achievements.t = 0; this.achievements.update(0);
    const tro = Object.keys(this.achievements.got).filter((k) => !had.has(k)).length;
    if (tro) got.push(tro > 1 ? `${tro} trophies` : '1 trophy');
    const fresh = ['gold', 'silver', 'bronze'].find((k) => now[k] && !before[k]); // (the best one just earned)
    const rank = { bronze: 1, silver: 2, gold: 3 }, f = settings.figurehead, cur = f === 'silver' || f === 'gold' ? f : f ? 'bronze' : null;
    if (fresh) { got.push(`the ${fresh} figurehead`); if (!cur || rank[fresh] > rank[cur]) { settings.figurehead = fresh; saveSettings(); } } // (never swaps a better one off the bow)
    this._repaint();
    if (this.ui.openPanel === 'boats-menu') this.ui.renderPaint(this.player.type, L.count);
    this._tiersHad = now;
    return got.length ? ` · earned: ${got.join(', ')}` : '';
  },

  /** after a cheat takes lions away: whatever they'd earned goes too, and the world's lions are set out afresh
   *  (as if you'd just arrived: the lost ones stand there to be found again). Returns a note for the message */
  _lionsTaken() {
    const L = this.lions, n = L.count, lost = [];
    const fig = this._figureheadEarned();
    if (fig) lost.push(fig);
    // a flag or paint locked behind more lions than you have now
    // (each boat's own: its colours and its flag)
    for (const p of Object.values(settings.paint || {})) for (const part of Object.keys(p)) {
      const sw = (part === 'flag' ? FLAGS : PAINTS[part] || []).find((x) => x[0] === p[part]);
      if (!sw || lionsNeeded(sw[2]) <= n) continue;
      p[part] = '';
      const what = part === 'flag' ? `the ${sw[1].toLowerCase()} flag` : sw[1].toLowerCase();
      if (!lost.includes(what)) lost.push(what);
    }
    if (settings.lionLantern && n < lionsNeeded('lantern')) lost.push('the lion lantern');
    saveSettings();
    this._lanternEarned();
    const tro = this.achievements.revokeLions();
    if (tro) lost.push(tro > 1 ? `${tro} trophies` : '1 trophy');
    if (this._lionStart) { L.setup(...this._lionStart); this._lionsKeepClear(); }
    this._repaint();
    if (this.ui.openPanel === 'boats-menu') this.ui.renderPaint(this.player.type, L.count);
    this._tiersHad = this._lionTiers();
    return lost.length ? ` · lost: ${lost.join(', ')}` : '';
  },

  /** take the figurehead off the bow if your lions no longer earn it (lions taken, or a tier now needing more
   *  than when it was given), down to the best one you still have.
   *  Returns what was lost, for a message, or '' */
  _figureheadEarned() {
    const f = settings.figurehead, tier = f === 'silver' || f === 'gold' ? f : f ? 'bronze' : null;
    const ok = this._lionTiers();
    if (!tier || ok[tier]) return '';
    settings.figurehead = ['gold', 'silver', 'bronze'].find((k) => ok[k]) || false;
    saveSettings();
    return `the ${tier} figurehead${settings.figurehead ? ` (back to ${settings.figurehead})` : ''}`;
  },

  /** which figurehead tiers your lions earn now */
  _lionTiers() {
    const L = this.lions;
    return { bronze: L.count >= lionsNeeded('lions'), silver: L.goldCount >= SILVER_FIGURE, gold: L.goldFigure };
  },

  /** the lion lantern: lit on your stern as soon as it's earned (null: never yet), and gone if the lions are */
  _lanternEarned() {
    const got = this.lions.count >= lionsNeeded('lantern');
    if (got === (settings.lionLantern != null)) return;
    settings.lionLantern = got || null;
    saveSettings();
    this._repaint();
  },

  /** the trophy cabinet, with the lions and the cartographer's charts */
  _renderCabinet() {
    const L = this.lions, p = this.player;
    this.ui.renderCabinet(this.achievements.list(), {
      count: L.count, total: L.total, collection: L.collection, goldHere: L.goldHere, goldCount: L.goldCount, silverKind: L.silverKind, silverHow: L.silverHow, luck: L.luckCount, seed: L.seedKey, goldSeeds: L.goldSeeds,
      hint: L.hint(p.x, p.z), money: this.jobs.earned,
      charts: ['rough', 'exact'].map((k) => ({ kind: k, price: L.price(k), any: !!L.chartTarget(k, p.x, p.z) })),
      follow: L.chartedLead(p.x, p.z), // (one you have a chart to already: back on its trail, free)
    }, (kind) => {
      if (kind === 'follow') {
        const lead = L.chartedLead(p.x, p.z);
        if (lead && L.follow(lead, true)) this.ui.toast(`Following: ${lead.label}. The arrow up top points the way`, 3500);
        return this._renderCabinet();
      }
      const price = L.price(kind);
      if (!L.chartTarget(kind, p.x, p.z)) return this.ui.toast('Nothing left to chart in this world');
      if (!this.jobs.spend(price)) return this.ui.toast(`Not enough money: a chart costs €${price} (you have €${Math.floor(this.jobs.earned)})`);
      const l = L.chart(kind, p.x, p.z);
      this.audio.chime(2);
      const need = l.island ? 'the duck boat' : l.column ? 'the seaplane' : l.rio ? 'a gondola' : null; // (the column lion: fly past the top)
      this.ui.toast(`🗺 ${kind === 'rough' ? 'A rough chart: the lion is in the circle on your map, and the arrow up top points to it' : 'An exact chart: the lion is pinned on your map, with the arrow up top and a gold route line to it'}${need ? `. You’ll need ${need}` : ''} (−€${price})`, 5000);
      this._renderCabinet();
      this._updateLionBadge();
    });
  },
};
