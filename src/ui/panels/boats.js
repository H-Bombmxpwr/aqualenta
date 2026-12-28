// The Boats panel: which boat you're in, its card, your skipper, and the boat shop (what there is, and what it takes:
// boats/cosmetics.js). Something not paid for yet is tried on first: the model beside the panel wears it, and a bar
// asks whether to buy it. Methods of UI (ui.js), mixed into its prototype.
import { settings, saveSettings } from '../../core/settings.js';
import { PLAYER_BOATS, BOAT_ORDER, BOAT_GROUPS, BIG_SHIPS } from '../../boats/playerBoats.js';
import { QUIRKS } from '../../boats/abilities.js';
import { boatStats } from '../../boats/boatStats.js';
import { paintFor, paintable } from '../../boats/paint.js';
import { SHOP, price, nameOf, lionsFor, lionsNeeded, wearing, takesAwning, takesLamp } from '../../boats/cosmetics.js';
import { SILVER_FIGURE, GOLD_FIGURE } from '../../missions/lions/index.js';
import { forTouch } from '../touchText.js';

const $ = (id) => document.getElementById(id);
const euros = (n) => `€${Math.floor(n).toLocaleString()}`;

export const boatsPanel = {
  _buildBoats() {
    // grouped (there are a lot of them), the fliers on their own
    // (each group's little V switch takes the whole group in or out of the V rotation)
    const group = (cls, label, head, ks) => `<div class="boat-group${cls}"><div class="bg-head"><span class="bg-label">${label}</span>${head}</div><div class="bg-row">${ks.map((k) => `<button data-v="${k}"><img src="/boats/${k}.webp" alt="" width="240" height="150" /><span>${PLAYER_BOATS[k].name}</span></button>`).join('')}</div></div>`;
    $('m-boat').innerHTML = BOAT_GROUPS.map(([label, ks], gi) => group('', label, `<button class="bg-rot" data-g="${gi}" title="Whether V stops at the boats in this group"></button>`, ks)).join('')
      // and the big ships (B on a keyboard; here for a touch screen too): out on open water only, never in V's round
      + group(' big', 'Big ships', '<span class="bg-note">open water</span>', BIG_SHIPS);
    this._seg('m-boat', settings.boat, (v) => this.h.onBoat(v));
    const groups = [...BOAT_GROUPS, ['Big ships', BIG_SHIPS]];
    $('boat-groups').innerHTML = groups.map(([name], i) => `<button data-group="${i}">${name}</button>`).join('');
    $('boat-groups').addEventListener('click', (e) => {
      const b = e.target.closest('[data-group]');
      if (b) this._boatGroup(Number(b.dataset.group));
    });
    const tabs = [...document.querySelectorAll('[data-boat-tab]')];
    for (const b of tabs) {
      b.addEventListener('click', () => this._boatTab(b.dataset.boatTab));
      b.addEventListener('keydown', (e) => {
        const i = tabs.indexOf(b), next = { ArrowRight: (i + 1) % 4, ArrowLeft: (i + 3) % 4, Home: 0, End: 3 }[e.key];
        if (next == null) return;
        e.preventDefault(); e.stopPropagation(); tabs[next].click(); tabs[next].focus();
      });
    }
    this._boatTab('boats');
    $('m-boat').addEventListener('click', (e) => {
      const g = e.target.closest('button.bg-rot');
      if (!g) return;
      const ks = BOAT_GROUPS[Number(g.dataset.g)][1], L = new Set(settings.skipBoats || []);
      if (ks.some((k) => !L.has(k))) {
        // some of the group are in: take them all out (as long as something is left for V)
        if (BOAT_ORDER.every((k) => L.has(k) || ks.includes(k))) return this.toast('Keep at least one boat in the V rotation');
        ks.forEach((k) => L.add(k));
      } else ks.forEach((k) => L.delete(k));
      settings.skipBoats = [...L];
      saveSettings();
      this.markRotation();
      if (this._blurbType) this.setBoatBlurb(this._blurbType);
    });
    this.markRotation();
    this.setBoatBlurb(settings.boat);
    // the shop: every row is a part, every button one thing for it
    $('boats-menu').addEventListener('click', (e) => {
      const b = e.target.closest('[data-part] button[data-v]');
      if (b && !b.disabled) this._pick(b.closest('[data-part]').dataset.part, b.dataset.v);
    });
    $('shop-buy').addEventListener('click', () => { if (this.trying?.length) this.h.onBuy(this.trying); });
    $('shop-no').addEventListener('click', () => { this.trying = null; this.renderShop(this._shopType, this._shopLions); });
    for (const b of document.querySelectorAll('#paint-lantern-seg button')) b.addEventListener('click', () => { if (!b.disabled) this.h.onLantern(b.dataset.v === 'on'); });
    for (const b of document.querySelectorAll('#paint-figure-seg button')) b.addEventListener('click', () => { if (!b.disabled) this.h.onFigurehead({ bronze: true, off: false }[b.dataset.v] ?? b.dataset.v); });
    $('paint-name').addEventListener('change', () => this.h.onBoatName($('paint-name').value.trim().slice(0, 18)));
    // (a name still being typed is set first: pressing the button takes the focus, which sends 'change')
    $('paint-name-all').addEventListener('click', () => this.h.onBoatNameAll());
    $('paint-name').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') $('paint-name').blur(); });
  },

  /** something chosen in the shop: on it goes; or, not paid for, it's tried on */
  _pick(part, v) {
    this.trying = (this.trying || []).filter((it) => it.part !== part);
    if (price(part, v)) this.trying.push({ type: this._shopType, part, v });
    else this.h.onWear(part, v);
    this.renderShop(this._shopType, this._shopLions);
  },

  _boatTab(tab) {
    this.boatTab = tab;
    for (const b of document.querySelectorAll('[data-boat-tab]')) {
      const selected = b.dataset.boatTab === tab;
      b.setAttribute('aria-selected', String(selected)); b.tabIndex = selected ? 0 : -1;
      $(`boat-tab-${b.dataset.boatTab}`).hidden = !selected;
    }
  },

  _boatGroup(index) {
    document.querySelectorAll('#m-boat .boat-group').forEach((el, i) => { el.hidden = i !== index; });
    document.querySelectorAll('#boat-groups button').forEach((b, i) => { b.classList.toggle('on', i === index); b.setAttribute('aria-pressed', String(i === index)); });
  },

  /** boats V skips get a struck-through look in the boat list */
  markRotation() {
    const L = settings.skipBoats || [];
    $('m-boat').querySelectorAll('button[data-v]').forEach((b) => b.classList.toggle('no-rot', L.includes(b.dataset.v)));
    $('m-boat').querySelectorAll('button.bg-rot').forEach((g) => {
      const on = BOAT_GROUPS[Number(g.dataset.g)][1].some((k) => !L.includes(k));
      g.classList.toggle('on', on);
      g.innerHTML = on ? '<kbd>V</kbd> on' : '<kbd>V</kbd> off';
    });
  },

  /** dim the boat buttons for which ok(type) is false (still clickable: the switch says why it can't) */
  setBoatRoom(ok) {
    $('m-boat').querySelectorAll('button[data-v]').forEach((b) => {
      const fits = ok(b.dataset.v);
      b.classList.toggle('no-room', !fits);
      b.setAttribute('aria-disabled', String(!fits));
      b.title = fits ? '' : BIG_SHIPS.includes(b.dataset.v) ? 'Needs open water' : 'Not enough room here';
    });
  },

  setBoatBlurb(type) {
    const group = [...BOAT_GROUPS, ['Big ships', BIG_SHIPS]].findIndex(([, ks]) => ks.includes(type));
    if (this._blurbType !== type) this._boatGroup(Math.max(0, group));
    this._blurbType = type;
    const b = PLAYER_BOATS[type];
    $('m-boat-blurb').textContent = b ? forTouch(`${b.name}: ${b.blurb}`) : '';
    const q = QUIRKS[type];
    if (!b || b.hidden || !q) { $('m-boat-card').innerHTML = ''; return; }
    const st = boatStats(type);
    const bar = (label, v, note) => `<div class="stat"><span>${label}</span><i><b style="width:${Math.round(v * 100)}%"></b></i><em>${note}</em></div>`;
    const fav = settings.favBoat === type, skip = (settings.skipBoats || []).includes(type);
    $('m-boat-card').innerHTML =
      `<div class="quirk"><strong>★ ${q.name}</strong> ${forTouch(q.text)}</div>` +
      bar('Speed', st.speed, `${st.kn} kn`) + bar('Acceleration', st.accel, '') +
      bar('Handling', st.handling, '') + bar('Size', st.size, `${st.m < 10 ? st.m.toFixed(1) : Math.round(st.m)} m · ${st.massLabel}`) +
      `<div class="card-btns"><button class="fav-btn${fav ? ' on' : ''}" id="m-fav">${fav ? `<kbd>R</kbd> Your saved boat` : `Save as my <kbd>R</kbd> boat`}</button>` +
      `<button class="fav-btn rot-btn${skip ? '' : ' on'}" id="m-rot" title="Whether V stops at this boat">${skip ? 'Skipped by <kbd>V</kbd>' : 'In the <kbd>V</kbd> rotation'}</button></div>`;
    $('m-rot').onclick = () => {
      const L = new Set(settings.skipBoats || []);
      if (L.has(type)) L.delete(type);
      else if (BOAT_ORDER.filter((k) => !L.has(k)).length <= 1) return this.toast('Keep at least one boat in the V rotation');
      else L.add(type);
      settings.skipBoats = [...L];
      saveSettings();
      this.setBoatBlurb(type);
      this.markRotation();
    };
    $('m-fav').onclick = () => {
      settings.favBoat = type;
      saveSettings();
      this.setBoatBlurb(type);
      this.toast(`${b.name} saved: press R to jump back into it`);
    };
  },

  /** the skipper and the shop, for this boat and this many bronze lions */
  renderShop(type, lions) {
    if (this.trying?.some((it) => it.type !== type)) this.trying = null;
    this._shopType = type;
    this._shopLions = lions;
    const t = this.trying || [], ok = paintable(type);
    for (const el of document.querySelectorAll('#boats-menu [data-part]')) {
      const { part } = el.dataset, colours = el.classList.contains('swatches');
      const now = t.find((it) => it.part === part)?.v ?? wearing(type, part), mine = !el.closest('#paint-shop') || ok;
      el.innerHTML = SHOP[part].map(([v, name]) => {
        const need = lionsFor(part, v), locked = lions < need, cost = price(part, v);
        const how = locked ? ` (collect ${need} lions)` : cost ? ` · ${euros(cost)}` : '';
        const cls = [colours && 'sw', v === now && 'on', colours && !v && 'orig', cost && 'priced'].filter(Boolean).join(' ');
        return `<button data-v="${v}" title="${name}${how}" class="${cls}"${locked || !mine ? ' disabled' : ''}${colours && v ? ` style="--c:${v}"` : ''}>${colours ? '' : `${name}${cost ? ` <small>${euros(cost)}</small>` : ''}`}</button>`;
      }).join('');
    }
    $('shop-awning').classList.toggle('hidden', !takesAwning(type));
    $('shop-lamp').classList.toggle('hidden', !takesLamp(type));
    $('shop-bar').classList.toggle('hidden', !t.length);
    if (t.length) {
      const cost = t.reduce((n, it) => n + price(it.part, it.v), 0), purse = this.h.purse();
      $('shop-what').textContent = `${t.map((it) => nameOf(it.part, it.v)).join(' + ')} · ${euros(cost)}${purse < cost ? ` · you have ${euros(purse)}` : ''}`;
      $('shop-buy').disabled = purse < cost;
    }
    $('paint-shop').classList.toggle('off', !ok);
    $('paint-note').textContent = ok ? 'Each boat keeps its own look. What you buy is yours on every boat.' : 'This one can’t be repainted.';
    $('paint-name').value = paintFor(type).name || '';
    this._renderLionPrizes(lions);
  },

  /** what the lions earn: the figurehead, the lantern, and what's next */
  _renderLionPrizes(lions) {
    // the figurehead: bronze (all seventeen bronze lions; `true` in older saves), silver (five worlds' silver
    // lions) or gold (ten gold lions)
    const N = lionsNeeded('lions'), all = lions >= N, silverN = this.h.silverLions(), goldN = this.h.goldLions();
    const figOk = { off: true, bronze: all, silver: silverN >= SILVER_FIGURE, gold: this.h.goldFigure() };
    const f = settings.figurehead, want = f === 'silver' || f === 'gold' ? f : f ? 'bronze' : 'off', figNow = figOk[want] ? want : 'off';
    const need = { bronze: `Collect all ${N} bronze lions`, silver: `Find ${SILVER_FIGURE} worlds' silver lions (${silverN} so far)`, gold: `Find ${GOLD_FIGURE} gold lions (${goldN} so far)` };
    for (const b of document.querySelectorAll('#paint-figure-seg button')) {
      const v = b.dataset.v;
      b.disabled = !figOk[v];
      b.title = figOk[v] ? '' : need[v];
      b.classList.toggle('on', v === figNow);
    }
    $('paint-figure-note').textContent = figNow !== 'off' ? `a ${figNow} lion on the bow`
      : `bronze: all ${N} lions${all ? ' ✓' : ''} · silver: ${Math.min(silverN, SILVER_FIGURE)}/${SILVER_FIGURE} · gold: ${Math.min(goldN, GOLD_FIGURE)}/${GOLD_FIGURE}`;
    const at = lionsNeeded('lantern'), lit = lions >= at;
    for (const b of document.querySelectorAll('#paint-lantern-seg button')) {
      b.disabled = !lit && b.dataset.v === 'on';
      b.title = b.disabled ? `Collect ${at} lions` : '';
      b.classList.toggle('on', (b.dataset.v === 'on') === !!(lit && settings.lionLantern));
    }
    $('paint-lantern-note').textContent = lit ? 'on the stern, lit after dark' : `at ${at} bronze lions`;
    const next = [[3, 'rose marble hull'], [6, 'blown-glass trim'], [9, 'the lion standard flag'], [at, 'the lion lantern'], [N, 'gold leaf, the winged lion flag and the bronze figurehead']].find(([n]) => lions < n);
    $('paint-unlocks').textContent = next ? `Lions: ${lions} of ${N}. At ${next[0]}: ${next[1]}.` : `All ${N} lions: everything unlocked.`;
  },
};
