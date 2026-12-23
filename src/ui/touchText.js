// On a phone or tablet there are no keys: the game's messages name the buttons instead. Every message is
// written for the keyboard ("E: dive", "press E", "Come down (E)", "E to take off"); the UI passes what it
// shows through forTouch, which rewords those for a touch screen in one place.
import { IS_TOUCH } from '../core/settings.js';

// what each key is on a touch screen (✦ is the boat's quirk button, bottom right)
const BUTTON = {
  E: '✦', Q: 'the lamp', C: 'the camera button', P: 'the wheel button', M: 'the minimap', J: 'the prompt',
  T: '✕ Cancel', G: 'the sonar button', V: 'Boats', B: 'Boats › Big ships', R: 'Boats', N: 'Menu › Minimap', L: 'Boats',
};
const K = `[${Object.keys(BUTTON).join('')}]`;
const RULES = [
  [new RegExp(` ?\\((${K})\\)`, 'g'), () => ''], // "Come down (E) over the boat"
  [new RegExp(`\\b([Pp])ress (${K})\\b`, 'g'), (m, p, k) => `${p === 'P' ? 'T' : 't'}ap ${BUTTON[k]}`], // "press E to sell"
  [new RegExp(`(^|[.·!:,] ?)(${K}): `, 'g'), (m, a, k) => `${a}Tap ${BUTTON[k]}: `], // "E: dive", "Deep · E: rise"
  [new RegExp(`(^|[.·!:,(] ?|then |and )(${K}) (to|again|at|for)\\b`, 'g'), (m, a, k, w) => `${a}${BUTTON[k]} ${w}`], // "E to take off"
];

/** text written for the keyboard, reworded for a touch screen (unchanged on a computer) */
export function forTouch(s, touch = IS_TOUCH) {
  if (!touch || typeof s !== 'string') return s;
  for (const [re, fn] of RULES) s = s.replace(re, fn);
  return s;
}
