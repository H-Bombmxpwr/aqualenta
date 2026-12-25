// The Worlds panel: open your world to others (or leave), your name, an invite link, who's here with you
// (teleport to them, for the usual fee; mute anyone; the world's opener can also remove someone), and the open worlds to join. Joining another
// world loads its seed with ?mp in the address, so the game connects as soon as it's built.
import { settings, IS_TOUCH } from '../core/settings.js';
import { seedFromHash } from '../core/rng.js';
import { TELEPORT_FEE } from '../core/game/travel.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clockText = (h) => (h == null ? '' : `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`);
const WX = { clear: '☀', rain: '🌧', fog: '🌫', storm: '⛈' };

export class Lobby {
  constructor(game, mp) {
    this.g = game;
    this.mp = mp;
    this.worlds = [];
    $('wd-open').addEventListener('click', () => (mp.want ? mp.leave() : this.commitName() && mp.open()));
    $('wd-nick').value = settings.nick || '';
    // the name goes out when it's finished (Enter, or leaving the box), not letter by letter as it's typed
    $('wd-nick').addEventListener('change', () => this.commitName());
    $('wd-nick').addEventListener('input', () => $('wd-name-note').classList.add('hidden'));
    $('wd-nick').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') $('wd-nick').blur(); });
    // no name yet: the panel opens at the name box
    mp.onNeedName = () => { this.g.ui.openMenu('worlds-menu'); this.needName(); };
    $('wd-link').addEventListener('click', () => this.copyLink());
    $('wd-refresh').addEventListener('click', () => this.refresh());
    // who's here: teleport to them (paid), mute, and remove
    $('wd-here').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-id]');
      if (!b) return;
      const id = Number(b.dataset.id);
      if (b.dataset.do === 'mute') mp.mute(id, !mp.muted.has(id));
      else if (b.dataset.do === 'kick') mp.kick(id);
      else if (b.dataset.do === 'tp') { this.g.teleportToPlayer(id); this.g.ui.closeMenu(); }
    });
    // the open worlds: join
    $('wd-list').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-seed]');
      if (b) this.join(b.dataset.seed);
    });
    mp.listeners.add(() => this.render());
    this.render();
  }

  /** take what's in the name box; false (and a note by it) if it can't be used */
  commitName() {
    this.mp.setNick($('wd-nick').value);
    const d = $('dl-nick');
    if (d) d.value = settings.nick;
    if (this.mp.nameOk) { $('wd-name-note').classList.add('hidden'); return true; }
    this.needName();
    return false;
  }

  needName() {
    const raw = String(settings.nick || '').trim();
    $('wd-name-note').textContent = raw ? 'Pick another name: letters, numbers, spaces and _ . \' - only, and nothing rude' : 'Choose a name first: it floats over your boat for the others to see';
    $('wd-name-note').classList.remove('hidden');
    setTimeout(() => $('wd-nick').focus(), 50);
  }

  /** the panel opened: fetch the open worlds */
  async refresh() {
    if (document.activeElement !== $('wd-nick')) $('wd-nick').value = settings.nick || ''; // (it may have been set elsewhere: the daily panel)
    $('wd-list').innerHTML = '<div class="hint">Looking…</div>';
    try {
      const r = await fetch('/api/worlds', { cache: 'no-store' });
      this.worlds = (await r.json()).worlds || [];
    } catch { this.worlds = null; }
    this.render();
  }

  join(hex) {
    if (!this.commitName()) return; // (a name first: you arrive in someone else's world as somebody)
    if (hex === this.mp.seedHex) { if (!this.mp.want) this.mp.open(); return; }
    const seed = seedFromHash('#' + hex);
    if (seed == null) return;
    this.mp._markUrl(true); // (kept through the reload: the new world connects as it starts)
    this.g.goToSeed(seed, true);
  }

  copyLink() {
    const url = `${location.origin}/?mp#${this.mp.seedHex}`;
    navigator.clipboard?.writeText(url).then(() => this.g.ui.toast('Invite link copied: whoever opens it sails in your world', 3000), () => this.g.ui.toast(url, 6000));
  }

  render() {
    const mp = this.mp;
    const status = mp.state === 'connecting' ? 'Connecting…' : mp.on
      ? `${mp.isHost ? 'Your world is open' : 'You’re in a shared world'} · ${mp.others.size + 1} of ${mp.max} here · ${IS_TOUCH ? 'chat with the 💬 button' : 'Enter to chat'}`
      : 'Playing alone. Open your world and anyone with this seed can sail in it with you, or join a world below.';
    $('wd-status').textContent = status;
    $('wd-open').textContent = mp.want ? 'Leave' : 'Open my world';
    $('wd-open').classList.toggle('primary', !mp.want);
    // who's here
    const here = [...mp.others.values()];
    $('wd-here-box').classList.toggle('hidden', !mp.on);
    const short = this.g.jobs.earned < TELEPORT_FEE;
    $('wd-here').innerHTML = !here.length ? '<div class="hint">Nobody else yet: send them the invite link.</div>' : here.map((r) => `
      <div class="wd-row"><b>${esc(r.nick)}</b><small>${esc(r.look ? r.look.type : '')}${mp.host === r.id ? ' · opened it' : ''}</small>
        <button data-id="${r.id}" data-do="tp"${short ? ' disabled' : ''} title="${short ? `You have €${Math.floor(this.g.jobs.earned)}` : `Jump to ${esc(r.nick)}`}">Teleport · €${TELEPORT_FEE}</button>
        <button data-id="${r.id}" data-do="mute">${mp.muted.has(r.id) ? 'Unmute' : 'Mute'}</button>
        ${mp.isHost ? `<button data-id="${r.id}" data-do="kick">Remove</button>` : ''}</div>`).join('');
    // the open worlds
    const W = this.worlds;
    $('wd-list').innerHTML = W === null ? '<div class="hint">Couldn’t reach the world server.</div>' : !W.length ? '<div class="hint">No open worlds right now: open yours!</div>' : W.map((w) => {
      const mine = w.seed === mp.seedHex, full = w.players >= w.max;
      return `<div class="wd-row"><b>${esc(w.host || 'Someone')}’s world</b><small>#${esc(w.seed)} · ${w.players}/${w.max} · ${esc(w.where)} ${w.wx ? WX[w.wx] || '' : ''} ${clockText(w.clock)}</small>
        <button data-seed="${esc(w.seed)}"${full || (mine && mp.want) ? ' disabled' : ''}>${mine && mp.want ? 'Here' : full ? 'Full' : 'Join'}</button></div>`;
    }).join('');
  }
}
