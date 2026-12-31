// The one "Next" line under the top bar: what there is to do next, and the arrow to it once you know where it is.
// What it says, from how things stand (core/game/hud.js draws it with ui.leadUpdate, and keeps where everything is).

/** 'Beach lion' in the middle of a sentence */
export const named = (name) => `the ${name.replace(/^The /, '').replace(/^./, (c) => c.toLowerCase())}`;

/**
 * @param s.market  the fruit boat's café to sell to: { x, z, label }, or null
 * @param s.voyage  the first voyage's step: { title, sub, at: { x, z } | null, n, of, job (it's done by the job that's on) }, or null
 * @param s.busy    a job, a trial or a game is on, with a panel of its own
 * @param s.hidden  put away with its cross (Settings brings it back)
 * @param s.lion    the lion you're after: { name, at: { x, z } | null, pin, inside }, or null once every one is found
 * @returns { title, sub, at: { x, z } | null, route (a gold line there on the minimap), step, folded (said in the job's panel) } or null: nothing to show
 */
export function nextLine({ market, voyage, busy, hidden, lion }) {
  if (market) return { title: market.label, sub: 'Follow the gold line, then E to sell', at: market, route: true };
  if (hidden) return null;
  // (with a job on, its panel has the arrow and the distance: the step is a line in that. A chart you've paid for
  // comes before the voyage's own steps, which wait)
  if (voyage && (busy || !lion?.pin)) return { ...voyage, step: `${voyage.n} of ${voyage.of}`, route: true, folded: !!busy, sub: busy && !voyage.job ? `${voyage.title}, after this` : voyage.sub };
  if (busy || !lion) return null;
  const title = `Next: find ${named(lion.name)}`;
  if (!lion.at) return { title, sub: 'Passengers, dock hands and bottles have clues. The logbook has its chart', at: null };
  return { title, sub: lion.pin ? 'Follow the gold line' : lion.inside ? 'You’re in the circle: look for the column of light' : 'Head for the circle on your map', at: lion.at, route: lion.pin };
}
