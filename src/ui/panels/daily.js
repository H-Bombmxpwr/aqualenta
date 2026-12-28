// The daily challenge panel: the day’s two events, your bests, the streak and the shared boards.
// Methods of UI (ui.js), mixed into its prototype.
import { fmtTime } from '../ui.js';

const $ = (id) => document.getElementById(id);

export const dailyPanel = {
  renderDaily(d) {
    $('dl-day').innerHTML = `${d.today ? 'Today' : 'Challenge for'}: <b>${d.pretty}</b> · in the <b>${d.boat}</b>`;
    $('dl-streak').innerHTML = d.streak ? `<svg class="ic"><use href="#i-flame"/></svg> ${d.streak}-day streak${d.playedToday ? '' : ': play today to keep it'}` : 'Play today to start a streak'; // (only numbers in it)
    for (const ev of ['sprint', 'delivery']) {
      const b = d.best[ev], f = d.friend[ev];
      $(`dl-${ev}`).textContent = (b ? `best ${fmtTime(b)}` : 'not played yet') + (f ? ` · to beat ${fmtTime(f)}` : '');
    }
    const fr = Object.keys(d.friend).length;
    $('dl-friend').classList.toggle('hidden', !fr);
    $('dl-friend').textContent = fr ? 'A friend sent you their times for this day: beat them!' : '';
    $('dl-today').classList.toggle('hidden', d.today);
    $('dl-link').disabled = !d.best.sprint && !d.best.delivery;
  },

  /** the day's shared boards: { sprint: [...], delivery: [...] }, or { error }, or null while loading */
  renderDailyBoards(b, myName) {
    const el = $('dl-boards');
    if (!b) { el.innerHTML = '<div class="none">Loading the day’s board…</div>'; return; }
    if (b.error) { el.innerHTML = `<div class="none">${b.error === 'offline' || b.error === 404 ? 'No shared board here (offline, or a server without one): your times stay on this device.' : 'The board isn’t answering just now.'}</div>`; return; }
    const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    el.innerHTML = [['sprint', '<svg class="ic"><use href="#i-watch"/></svg> Time trial'], ['delivery', '<svg class="ic"><use href="#i-crate"/></svg> Delivery run']].map(([ev, title]) => {
      const rows = (b[ev] || []).map((e) => `<li class="${myName && e.name === myName ? 'me' : ''}">${esc(e.name)}${e.ghost ? `<button class="race" data-race="${esc(e.id)}" title="Race their ghost" aria-label="Race ${esc(e.name)}'s ghost"><svg class="ic"><use href="#i-watch"/></svg></button>` : ''}<span class="t">${fmtTime(e.time)}</span></li>`).join('');
      return `<div><h4>${title}</h4>${rows ? `<ol>${rows}</ol>` : '<div class="none">Nobody yet: be the first</div>'}</div>`;
    }).join('');
  },
};
