// The Recent panel: the messages, radio lines and trophies of this visit, and the count of unread ones on its bell.
// Methods of UI (ui.js), mixed into its prototype.

const $ = (id) => document.getElementById(id);

export const newsPanel = {
  /** remember a message for the Recent panel (kind: 'msg', 'radio' or 'trophy') */
  note(kind, text, extra = '') {
    if (!text || (kind === 'msg' && text.length < 8)) return; // ("Hop!", "BWAAAH": not worth keeping)
    const L = (this.news = this.news || []);
    const last = L[0];
    if (last && last.text === text && Date.now() - last.at < 5000) return;
    L.unshift({ kind, text, extra, at: Date.now() });
    if (L.length > 80) L.length = 80;
    if (this.openPanel === 'news-menu') this.renderNews();
    else this._newsCount((this._unread || 0) + 1);
  },

  /** how many messages you haven't looked at yet: a number on the Log's bell (0 hides it) */
  _newsCount(n) {
    this._unread = n;
    for (const d of document.querySelectorAll('#tb-news .news-dot, #ts-news .news-dot')) {
      d.classList.toggle('hidden', !n);
      d.textContent = n > 9 ? '9+' : n ? String(n) : '';
    }
  },

  /** a new world: forget what belonged to the old one (its messages and radio clues);
   *  trophies are your career, they stay */
  resetNews() {
    this.news = (this.news || []).filter((n) => n.kind === 'trophy');
    if (this.openPanel === 'news-menu') this.renderNews();
    this._newsCount(0);
  },

  /** the Recent panel */
  renderNews() {
    this._newsCount(0);
    const L = this.news || [];
    const ago = (t) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`; };
    const esc = (t) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
    $('news-list').innerHTML = L.length
      ? L.map((n) => `<div class="news-item ${n.kind}"><span class="news-k">${n.kind === 'trophy' ? '<svg class="ic"><use href="#i-trophy"/></svg>' : n.kind === 'radio' ? '<svg class="ic"><use href="#i-radio"/></svg>' : '<svg class="ic"><use href="#i-bell"/></svg>'}</span><div><b>${esc(n.text)}</b>${n.extra ? `<span>${esc(n.extra)}</span>` : ''}</div><em>${ago(n.at)}</em></div>`).join('')
      : '';
    // the newest slip types itself out, like the radio
    clearInterval(this._newsType);
    const first = $('news-list').querySelector('.news-item:first-child b');
    if (first && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const full = first.textContent;
      let k = 0;
      first.textContent = '';
      first.classList.add('nw-typing');
      this._newsType = setInterval(() => {
        k += 2;
        first.textContent = full.slice(0, k);
        if (k >= full.length) { clearInterval(this._newsType); first.classList.remove('nw-typing'); }
      }, 1000 / 30);
    }
  },
};
