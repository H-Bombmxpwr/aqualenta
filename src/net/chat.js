// The chat in a shared world: a few lines at the lower left that fade after a while, and a box to type in.
// Enter (or the chat button on a touch screen) opens the box, Enter sends, Esc closes it. What you type is
// shown as the filter will leave it (filter.js); the server filters it again, and everyone, you included,
// sees the line as the server passed it on. Nothing is kept: lines are gone when you leave.
// Until you've chatted once, the first time someone else is in the world (or says something) a hint under
// the lines says how: "Enter to chat" (whatever key chat is bound to), or the chat button on a touch screen.
import { cleanChat, CHAT_MAX } from './filter.js';
import { IS_TOUCH } from '../core/settings.js';
import { keyFor, keyName } from '../input/input.js';
import { SIGNALS } from './signals.js';

const HINT_KEY = 'acqua-lenta-chat-hinted';
const hinted = () => { try { return !!localStorage.getItem(HINT_KEY); } catch { return true; } };

const SHOW = 12; // s a line stays up
const LINES = 7; // lines kept on screen

export class Chat {
  constructor(mp, signals) {
    this.mp = mp;
    this.el = document.getElementById('chat');
    this.log = this.el.querySelector('.ch-log');
    this.input = this.el.querySelector('input');
    this.hint = this.el.querySelector('.ch-hint');
    this.input.maxLength = CHAT_MAX;
    if (IS_TOUCH) this.input.placeholder = 'Say something…'; // (no Enter or Esc keys to name on a phone)
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation(); // (typing doesn't drive the boat)
      if (e.key === 'Enter') { this.send(); e.preventDefault(); }
      else if (e.key === 'Escape') { this.close(); e.preventDefault(); }
    });
    this.input.addEventListener('blur', () => setTimeout(() => this.close(), 0));
    // the set phrases, over the box: a tap puts one up over your boat
    const row = this.el.querySelector('.ch-sigs');
    row.append(...SIGNALS.map((text, i) => {
      const b = document.createElement('button');
      b.textContent = text;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); signals.say(i); this.close(); }); // (before the box loses the typing, and closes)
      return b;
    }));
    mp.onChat = (m) => this.line(m);
    mp.listeners.add(() => {
      this.el.classList.toggle('hidden', !mp.on);
      if (mp.on && mp.others.size) this.showHint(); // (someone to talk to)
    });
  }

  /** the first time there's someone to chat with, until you've chatted once: how to */
  showHint() {
    if (!this.hint.classList.contains('hidden') || hinted()) return;
    const key = keyName(keyFor('chat'));
    this.hint.innerHTML = IS_TOUCH ? 'Tap the chat button to talk' : key ? `<kbd></kbd> to chat` : 'Set a chat key in Controls';
    if (!IS_TOUCH && key) this.hint.querySelector('kbd').textContent = key;
    this.hint.classList.remove('hidden');
  }

  hideHint() {
    this.hint.classList.add('hidden');
    try { localStorage.setItem(HINT_KEY, '1'); } catch { /* private mode */ }
  }

  get typing() { return document.activeElement === this.input; }

  /** Enter: open the box (or, if it's open, send what's in it) */
  open() {
    if (!this.mp.on) return false;
    this.el.classList.add('typing');
    this.input.focus();
    if (!this.hint.classList.contains('hidden')) this.hideHint();
    return true;
  }

  close() {
    this.el.classList.remove('typing');
    if (this.typing) this.input.blur();
  }

  send() {
    const t = cleanChat(this.input.value);
    if (t) this.mp.chat(t);
    this.input.value = '';
    this.close();
  }

  /** a line from the server: { nick, text, mine } */
  line({ nick, text, mine }) {
    if (!mine) this.showHint();
    const row = document.createElement('div');
    row.className = 'ch-line' + (mine ? ' mine' : '');
    const b = document.createElement('b');
    b.textContent = nick;
    row.append(b, document.createTextNode(' ' + text)); // (as text: nothing in a message is read as markup)
    this.log.append(row);
    while (this.log.children.length > LINES) this.log.firstChild.remove();
    setTimeout(() => row.classList.add('old'), SHOW * 1000);
  }
}
