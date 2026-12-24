// What players may say to each other and call themselves (multiplayer chat and nicknames). Used by the
// server (mp.js), which is the one that counts, and by the game, to show you what will be sent.
// Kept deliberately plain: no links, no long runs of one character, a cap on length, and a short list of
// slurs and strong swearing starred out, matched after undoing the usual disguises (l33t, spacing, repeats).

export const CHAT_MAX = 120;
export const NICK_MAX = 16;

// stems, matched at the start of a word once disguises are undone (so 'fuck' catches 'fucking', 'fucker')
const BAD = [
  'fuck', 'fuk', 'shit', 'cunt', 'bitch', 'bastard', 'asshole', 'arsehole', 'dick', 'cock', 'pussy', 'twat', 'wank',
  'slut', 'whore', 'fag', 'faggot', 'nigg', 'nigga', 'chink', 'spic', 'kike', 'retard', 'tranny', 'dyke', 'paki',
  'rape', 'rapist', 'nazi', 'hitler', 'kys', 'killyourself',
];
// a few that are only bad as whole words (so 'cocktail', 'dickens', 'grape', 'spicy', 'pakistan' pass)
const WHOLE = new Set(['cum', 'tit', 'tits', 'coon', 'homo', 'spaz', 'dick', 'cock', 'rape', 'fag', 'kys', 'spic', 'paki', 'dyke']);
const STEM_ONLY = BAD.filter((w) => !WHOLE.has(w));

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i', '|': 'i', '+': 't' };
/** a word as the filter reads it: lower case, l33t undone, accents off, letters only, runs squeezed */
function plainWord(w) {
  return w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[0134578@$!|+]/g, (c) => LEET[c] || c).replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
}
const isBad = (w) => {
  const p = plainWord(w);
  if (!p) return false;
  if (WHOLE.has(p)) return true;
  return STEM_ONLY.some((s) => p.startsWith(s.replace(/(.)\1+/g, '$1')));
};

// links and addresses: anything with a scheme, www., or a dotted name ending in a common top-level domain
const LINK = /\b(?:https?:\/\/|www\.)\S+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|io|gg|co|uk|ru|xyz|ly|me|tv|app|dev|link|site|info|biz)\b\S*/gi;

/** a chat line fit to show: '' when nothing is left of it */
export function cleanChat(s) {
  // (control characters and invisible direction marks out: they're exactly what this is for)
  // eslint-disable-next-line no-control-regex
  let t = String(s ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ');
  t = t.replace(LINK, '[link]').replace(/(.)\1{5,}/gu, '$1$1$1').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);
  // swear words, as typed and when spaced out letter by letter ('f u c k')
  t = t.replace(/\b(?:\S ){2,}\S\b/g, (run) => (isBad(run.replace(/ /g, '')) ? '★'.repeat(run.replace(/ /g, '').length) : run));
  return t.replace(/[\p{L}\p{N}@$!|+]+/gu, (w) => (isBad(w) ? '★'.repeat(w.length) : w));
}

/** a nickname: letters, digits and a little punctuation, no swearing (then it's just 'Sailor') */
export function cleanNick(s) {
  const t = String(s ?? '').replace(/[^\p{L}\p{N} _.'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, NICK_MAX);
  if (!t || t.split(/[\s_.'-]+/).some(isBad) || isBad(t.replace(/[\s_.'-]/g, ''))) return 'Sailor';
  return t;
}
