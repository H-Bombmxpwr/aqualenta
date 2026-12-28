// The album: the postcards you’ve taken, the catch log beside them, and the card a new postcard comes up on.
// Methods of UI (ui.js), mixed into its prototype.
import { PLAYER_BOATS } from '../../boats/playerBoats.js';
import { fmtClock } from '../../environment/timeOfDay.js';

const $ = (id) => document.getElementById(id);

export const albumPanel = {
  /** the album panel: a grid of postcards; click one to see it big */
  renderCatch(entries) {
    const el = $('catch-log');
    if (!entries.length) return;
    el.innerHTML = '<table>' + entries.map((e) => `<tr><td>${e.name}</td><td>× ${e.n}</td><td>${e.boot ? '' : `best ${e.best} kg`}</td></tr>`).join('') + '</table>';
  },

  renderAlbum(cards, onDelete) {
    if (onDelete) this._albumDel = onDelete;
    const grid = $('album-grid');
    grid.innerHTML = '';
    $('album-empty').classList.toggle('hidden', cards.length > 0);
    $('album-view').classList.add('hidden');
    const label = (c) => `${c.name} · ${fmtClock(c.hour ?? 12)} · ${PLAYER_BOATS[c.boat]?.name || ''}${c.vessel ? ` “${c.vessel}”` : ''}`;
    for (const c of cards) {
      const b = document.createElement('button');
      b.className = 'card';
      b.title = label(c);
      const img = document.createElement('img');
      img.src = c.img;
      img.alt = c.name;
      const cap = document.createElement('span');
      cap.textContent = c.name;
      b.append(img, cap);
      b.addEventListener('click', () => {
        $('album-view-img').src = c.img;
        $('album-view-cap').textContent = `${label(c)} · ${new Date(c.at).toLocaleDateString()}`;
        $('album-view').classList.remove('hidden');
        $('album-del').onclick = () => this._albumDel && this._albumDel(c.at);
        $('album-view').scrollIntoView({ block: 'nearest' });
      });
      grid.append(b);
    }
  },

  /** the postcard just taken: the picture, where, and how many so far */
  showPhoto(img, name, n) {
    const el = $('photo');
    $('photo-img').src = img;
    $('photo-cap').textContent = name;
    $('photo-n').textContent = `Postcard ${n}`;
    el.classList.remove('show');
    void el.offsetWidth; // restart the animation
    el.classList.add('show');
    clearTimeout(this._photoT);
    this._photoT = setTimeout(() => el.classList.remove('show'), 5200);
  },
};
