// What players may say to each other and call themselves (multiplayer chat and nicknames). Used by the
// server (mp.js), which is the one that counts, and by the game, to show you what will be sent.
// The swearing, slurs and sexual words come from the `obscenity` library: its English list, with its handling
// of l33t, symbols, repeated letters and look-alike letters, and its whitelist of innocent words (Scunthorpe,
// cocktail, assassin). On top of it, what it lets slip: letters spaced or dotted out one by one (f u c k, f.u.c.k),
// Greek look-alikes, and a few chat abbreviations. Links are removed too.
import { RegExpMatcher, TextCensor, DataSet, englishDataset, englishRecommendedTransformers, pattern, fixedCharCensorStrategy } from 'obscenity';

export const CHAT_MAX = 120;
export const NICK_MAX = 16;

const dataset = new DataSet()
  .addAll(englishDataset)
  // chat shorthand and compounds the list doesn't have
  .addPhrase((p) => p.setMetadata({ originalWord: 'kys' }).addPattern(pattern`|kys|`))
  .addPhrase((p) => p.setMetadata({ originalWord: 'wtf' }).addPattern(pattern`|wtf|`).addPattern(pattern`|stfu|`).addPattern(pattern`|gtfo|`))
  .addPhrase((p) => p.setMetadata({ originalWord: 'fuck' }).addPattern(pattern`phuck`).addPattern(pattern`phuk`))
  .addPhrase((p) => p.setMetadata({ originalWord: 'cunt' }).addPattern(pattern`|c*nt`))
  .addPhrase((p) => p.setMetadata({ originalWord: 'ass' }).addPattern(pattern`dumbass`).addPattern(pattern`jackass`).addPattern(pattern`asshat`).addPattern(pattern`smartass`))
  // words (and names) it would wrongly catch: in a boat game a cockpit comes up
  .addPhrase((p) => p.setMetadata({ originalWord: 'anal' }).addWhitelistedTerm('analisa').addWhitelistedTerm('canal')
    .addWhitelistedTerm('cockpit').addWhitelistedTerm('shiitake').addWhitelistedTerm('shitake'));
const matcher = new RegExpMatcher({ ...dataset.build(), ...englishRecommendedTransformers });
const censor = new TextCensor().setStrategy(fixedCharCensorStrategy('★'));

// Greek letters that pass for Latin ones (the library already folds Cyrillic and other confusables); one
// character for one, so positions in the text stay where they were
const GREEK = { α: 'a', β: 'b', ε: 'e', η: 'n', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x', γ: 'y', ω: 'w', ς: 'c' };
const latin = (s) => s.replace(/[αβεηικνορτυχγως]/g, (c) => GREEK[c]);

/** the text with what the library catches starred out */
function starPass(s) {
  const m = matcher.getAllMatches(latin(s));
  return m.length ? censor.applyTo(s, m) : s;
}

// letters spaced or dotted out one by one ('f u c k', 's.h.i.t'): squeezed together and tested as one word
const SPACED = /(?<![\p{L}\p{N}])(?:[\p{L}\p{N}@$!|*][\s._-]+){2,}[\p{L}\p{N}@$!|*](?![\p{L}\p{N}])/gu;

function starOut(s) {
  const t = s.normalize('NFKC').replace(SPACED, (run) => (matcher.hasMatch(latin(run.replace(/[\s._-]+/g, ''))) ? run.replace(/\S/g, '★') : run));
  return starPass(t);
}

/** would the filter catch anything here? */
export const rude = (s) => {
  const t = latin(String(s ?? '').normalize('NFKC'));
  return matcher.hasMatch(t) || matcher.hasMatch(t.replace(/[\s._'-]+/g, ''));
};

// links and addresses: anything with a scheme, www., or a dotted name ending in a common top-level domain
const LINK = /\b(?:https?:\/\/|www\.)\S+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|io|gg|co|uk|ru|xyz|ly|me|tv|app|dev|link|site|info|biz)\b\S*/gi;

/** a chat line fit to show: '' when nothing is left of it */
export function cleanChat(s) {
  // (control characters and invisible direction marks out: they're exactly what this is for)
  // eslint-disable-next-line no-control-regex
  let t = String(s ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ');
  t = t.replace(LINK, '[link]').replace(/(.)\1{5,}/gu, '$1$1$1').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);
  return starOut(t);
}

/** a boat's painted name, as others see it: as a nickname is kept, but a rude one is painted out ('') */
export function cleanBoatName(s) {
  const t = String(s ?? '').replace(/[^\p{L}\p{N} _.'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 18);
  return rude(t) ? '' : t;
}

/** a nickname: letters, digits and a little punctuation, nothing rude (then it's just 'Sailor') */
export function cleanNick(s) {
  const t = String(s ?? '').replace(/[^\p{L}\p{N} _.'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, NICK_MAX);
  return !t || rude(t) ? 'Sailor' : t;
}
