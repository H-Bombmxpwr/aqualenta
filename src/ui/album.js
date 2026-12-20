// The postcard album: every postcard you take, kept as a small JPEG in this
// browser (localStorage), newest first, with where and when it was taken.
const KEY = 'acqua-lenta-album-v1';
const MAX = 60; // oldest go first past this (each is ~10-15 kB)

export class Album {
  constructor() {
    try { this.cards = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { this.cards = []; }
  }

  /** card: { img (data URL), name, hour, boat, seed } */
  add(card) {
    this.cards.unshift({ ...card, at: Date.now() });
    if (this.cards.length > MAX) this.cards.length = MAX;
    this._save();
  }

  remove(at) {
    this.cards = this.cards.filter((c) => c.at !== at);
    this._save();
  }

  _save() {
    // if the browser's storage is full, drop the oldest until it fits
    for (;;) {
      try { localStorage.setItem(KEY, JSON.stringify(this.cards)); return; } catch {
        if (!this.cards.length) return;
        this.cards.pop();
      }
    }
  }
}
