// The logbook: the lion you’re after, the lions home and still to find, and the trophies won; and the card a trophy
// comes up on. Methods of UI (ui.js), mixed into its prototype.
import { SILVER_FIGURE, GOLD_FIGURE } from '../../missions/lions/index.js';

const $ = (id) => document.getElementById(id);

/** a medal: a ribbon in crimson and gold and a disc of brass, silver or gold with its emblem */
export function medalSVG(a, won = true) {
  const icon = a.secret && !won ? '' : `<svg x="20" y="36" width="24" height="24" class="mi"><use href="#i-${a.icon}"/></svg>`;
  return `<svg viewBox="0 0 64 76" class="medal t-${a.tier}${won ? '' : ' locked'}" aria-hidden="true">
    <path d="M17 0h12l8 26H25z" class="rib r1"/><path d="M35 0h12l-8 26H27z" class="rib r2"/>
    <circle cx="32" cy="48" r="24" class="disc"/><circle cx="32" cy="48" r="19.5" class="ring"/>
    ${icon}${a.secret && !won ? '<text x="32" y="56" text-anchor="middle" class="q">?</text>' : ''}</svg>`;
}

export const cabinetPanel = {
  /** a themed tally plate: how many, and a bar to the figurehead they earn (done: it's yours already) */
  _tally(kind, n, need, noun, extra = '', done = n >= need) {
    const f = done ? 1 : n / need;
    return `<div class="tally ${kind}${done ? ' done' : ''}"><div class="tl-n"><b>${n}</b><span>${noun}${n === 1 ? '' : 's'}${extra ? ` <i>${extra}</i>` : ''}</span></div>`
      + `<div class="tl-bar"><div style="width:${(f * 100).toFixed(1)}%"></div></div>`
      + `<div class="tl-t">${done ? `The ${kind} lion figurehead is yours: set it in the Boats panel` : `${need - n} more for the ${kind} lion figurehead <em>${Math.min(n, need)} / ${need}</em>`}</div></div>`;
  },

  /** a trophy won: the medal and its name, for a few seconds */
  trophy(a) {
    this.note('trophy', `Trophy won: ${a.real || a.name}`, a.realText || a.text);
    const el = $('trophy-pop');
    el.innerHTML = `${medalSVG(a)}<div><small>Trophy won</small><b>${a.real || a.name}</b><span>${a.realText || a.text}</span></div>`;
    el.classList.remove('hidden');
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(this._trophyT);
    this._trophyT = setTimeout(() => el.classList.remove('show'), 5200);
  },

  /** the logbook: the lion you're after, the collection, and medals won and to win. onLion(id): go after that one;
   *  with no id, buy a chart to the current one */
  renderCabinet(list, lions, onLion) {
    const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    const hex = (k) => (parseInt(k, 16) >>> 0).toString(16).padStart(8, '0');
    const won = list.filter((a) => a.won).length;
    $('cab-sum').textContent = `${won} of ${list.length} medals`;
    $('cab-medals').innerHTML = list.map((a) => {
      const name = a.secret && !a.won ? a.name : a.real || a.name, text = a.secret && !a.won ? a.text : a.realText || a.text;
      return `<div class="medal-card${a.won ? ' won' : ''}">${medalSVG(a, a.won)}<b>${name}</b><span>${text}</span>${a.won ? `<em>${new Date(a.at).toLocaleDateString()}</em>` : ''}</div>`;
    }).join('');
    const icon = '<svg class="ic"><use href="#i-lion"/></svg>';
    // the lion you're after, what's known of it, and its chart
    const L = lions.looking;
    // (the gold line goes to one place at a time: say so while it's needed for something else)
    const way = lions.busy ? 'the gold line leads there once you’re done with the job you’re on.' : lions.pinned ? 'clear the pin you dropped and the gold line leads there.' : 'follow the gold line.';
    $('cab-looking').innerHTML = !L ? '<div class="looking"><b>Every lion in this world is home</b><span>Other worlds have a silver one each.</span></div>'
      : `<div class="looking"><small>Looking for</small><b>${esc(L.name)}</b><span>About ${L.far} to the ${L.dir}, ${esc(L.how)}.</span>`
        + `<em>${{ pin: `It’s pinned on your maps: ${way}`, circle: 'It’s somewhere in the circle on your maps.' }[L.known] || 'No clue yet. Passengers, dock hands, bottles and the radio have them.'}</em></div>`
        + (L.known === 'pin' ? '' : `<button class="chart-buy" data-pick=""><b>Buy its chart · €${lions.price}</b><span>A pin on your maps, right on the lion. You have €${Math.floor(lions.money).toLocaleString()}</span></button>`);
    // the bronze ones, each named, with where it's found: click one to go after it instead
    const NEEDS = { seaplane: 'the seaplane', gondola: 'the gondola', minisub: 'a submarine', duck: 'the duck boat' };
    $('cab-lions').innerHTML = lions.collection.map((c) => {
      const open = !c.got && c.here, on = open && L && c.at === L.id, tag = open ? 'button' : 'div';
      return `<${tag} class="lt${c.got ? ' got' : ''}${on ? ' on' : ''}" title="${esc(c.how)}"${open ? ` data-pick="${esc(c.at)}"` : ''}><span class="lion${c.got ? ' got' : ''}">${icon}</span><b>${esc(c.name)}</b><em>${c.got ? 'Home' : !c.here ? 'Not in this world' : on ? 'Looking for it' : c.need ? `Needs ${NEEDS[c.need]}` : 'Still to find'}</em></${tag}>`;
    }).join('');
    // this world: its own silver lion, and the silver lions of every world you've found (once they're next, or you have one)
    document.querySelector('.cab-tabs [data-tab="silver"]').classList.toggle('hidden', !lions.silverKnown);
    $('cab-world-h').textContent = `This world · seed ${hex(lions.seed)}`;
    const others = lions.goldSeeds.filter((k) => k !== lions.seed);
    const where = lions.silverHow || 'on a raft by a quay';
    $('cab-n-bronze').textContent = `${lions.count}/${lions.total}`;
    $('cab-n-gold').textContent = `${lions.luck || 0}`;
    const ln = lions.luck || 0;
    $('cab-gold').innerHTML = `<div class="lt luck${ln ? ' got' : ''}"><span class="lion luck${ln ? ' got' : ''}">${icon}</span><b>Gold lions</b><em>The rarest, and on no chart. Now and then one drifts by on a bit of wreckage near a shore, glinting in the sun or glowing at night. Reach it before it drifts off: +€250.</em></div>`
      + this._tally('gold', ln, GOLD_FIGURE, 'gold lion', '', this.h.goldFigure());
    $('cab-n-silver').textContent = `${lions.goldCount}`;
    if (!this._cabTabs) {
      this._cabTabs = true;
      for (const b of document.querySelectorAll('.cab-tabs button')) b.addEventListener('click', () => {
        for (const o of document.querySelectorAll('.cab-tabs button')) o.classList.toggle('on', o === b);
        for (const t of document.querySelectorAll('.cab-tab')) t.classList.toggle('hidden', t.dataset.tab !== b.dataset.tab);
      });
    }
    const tag = lions.goldHere || !lions.silverAt ? 'div' : 'button';
    $('cab-world').innerHTML =
      `<${tag} class="lt gold${lions.goldHere ? ' got' : ''}"${tag === 'button' ? ` data-pick="${esc(lions.silverAt)}"` : ''}><span class="lion gold${lions.goldHere ? ' got' : ''}">${icon}</span><b>Silver lion</b><em>${lions.goldHere ? 'Found (+€100)' : `Still hidden: ${where}, somewhere in this world (it could be kilometres off). Click to go after it`}</em></${tag}>` +
      this._tally('silver', lions.goldCount, SILVER_FIGURE, 'silver lion', 'in all, one per world') +
      (others.length ? `<details class="cab-worlds"><summary><span>The other worlds you've found one in</span><b>${others.length}</b></summary><div class="cw-list">${others.map((k) => `<a class="cw" href="${location.pathname}?autostart#${hex(k)}" title="Sail to world #${hex(k)}">#${hex(k)}</a>`).join('')}</div><small>Tap one to sail there: it opens that world.</small></details>` : '');
    $('cab-lion-hint').textContent = lions.count >= lions.total
      ? `All ${lions.total} bronze lions are home: gold leaf, the winged lion flag and the bronze figurehead are yours.`
      : `The same ${lions.total} stand in every world, and one you’ve found is yours for good. Click one to go after it.`;
    for (const b of $('cabinet-menu').querySelectorAll('[data-pick]')) b.onclick = () => onLion(b.dataset.pick);
  },
};
