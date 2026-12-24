// The chat in a shared world: a few lines at the lower left that fade after a while, and a box to type in.
// Enter (or the chat button on a touch screen) opens the box, Enter sends, Esc closes it. What you type is
// shown as the filter will leave it (filter.js); the server filters it again, and everyone, you included,
// sees the line as the server passed it on. Nothing is kept: lines are gone when you leave.
import { cleanChat, CHAT_MAX } from './filter.js';
import { IS_TOUCH } from '../core/settings.js';

const SHOW = 12; // s a line stays up
const LINES = 7; // lines kept on screen

export class Chat {
  constructor(mp) {
    this.mp = mp;
    this.el = document.getElementById('chat');
    this.log = this.el.querySelector('.ch-log');
    this.input = this.el.querySelector('input');
    this.input.maxLength = CHAT_MAX;
    if (IS_TOUCH) this.input.placeholder = 'Say something…'; // (no Enter or Esc keys to name on a phone)
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation(); // (typing doesn't drive the boat)
      if (e.key === 'Enter') { this.send(); e.preventDefault(); }
      else if (e.key === 'Escape') { this.close(); e.preventDefault(); }
    });
    this.input.addEventListener('blur', () => setTimeout(() => this.close(), 0));
    mp.onChat = (m) => this.line(m);
    mp.listeners.add(() => this.el.classList.toggle('hidden', !mp.on));
  }

  get typing() { return document.activeElement === this.input; }

  /** Enter: open the box (or, if it's open, send what's in it) */
  open() {
    if (!this.mp.on) return false;
    this.el.classList.add('typing');
    this.input.focus();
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
