// The city's day: who is out on the water at what hour. Dawn belongs to the
// rubbish boats, the morning to the market boats and the topi delivering to
// shops, the rush hours to the vaporetti and the taxis, the afternoon to the
// gondolas, and the small hours are quiet: a few taxis and a night vaporetto.
//
// Each phase scales how many boats are about (density) and how likely each
// kind is (mix: multipliers on the spawn weights in boats/trafficSpecs.js).
// Kinds not named keep their usual weight; the people on the quays thin out
// at night too (people).
const SMALL = ['dinghy1', 'dinghy2', 'dinghy3', 'skiff1', 'skiff2', 'runabout1', 'runabout2'];
const each = (keys, v) => Object.fromEntries(keys.map((k) => [k, v]));

export const PHASES = [
  { from: 0, id: 'night', name: 'Night', line: 'The small hours: the canals are nearly empty, a water taxi or two and the night vaporetto', density: 0.35, people: 0.15,
    mix: { gondola: 0.15, taxi: 1.8, vaporetto: 0.6, topo: 0.2, speedboat: 0.5, market: 0, rubbish: 0, police: 1.2, ...each(SMALL, 0.35) } },
  { from: 5, id: 'dawn', name: 'Dawn', line: 'Dawn: the rubbish boats are doing their rounds, and the first topi are loading', density: 0.6, people: 0.35,
    mix: { rubbish: 7, topo: 1.6, market: 0.6, gondola: 0.15, taxi: 0.7, vaporetto: 0.8, speedboat: 0.4, ...each(SMALL, 0.5) } },
  { from: 7, id: 'rush', name: 'Morning rush', line: 'Morning rush: vaporetti packed with commuters, and the market boats coming in', density: 1.25, people: 1,
    mix: { vaporetto: 2.6, taxi: 1.4, topo: 1.7, market: 3, rubbish: 1.2, gondola: 0.4 } },
  { from: 9.5, id: 'market', name: 'Market morning', line: 'Market morning: fruit and vegetable boats along the quays', density: 1.05, people: 1,
    mix: { market: 3.2, topo: 1.4, gondola: 1.0, rubbish: 0 } },
  { from: 12, id: 'afternoon', name: 'Afternoon', line: 'Afternoon: gondolas out with the visitors', density: 1.0, people: 1,
    mix: { gondola: 1.6, market: 0.3, rubbish: 0, topo: 0.8 } },
  { from: 17, id: 'evening-rush', name: 'Evening rush', line: 'Evening rush: everyone heading home', density: 1.2, people: 1,
    mix: { vaporetto: 2.4, taxi: 1.5, topo: 0.8, market: 0, rubbish: 0 } },
  { from: 19.5, id: 'evening', name: 'Evening', line: 'Evening: serenades on the gondolas and taxis to dinner', density: 0.8, people: 0.8,
    mix: { gondola: 1.3, taxi: 1.4, topo: 0.35, market: 0, rubbish: 0, vaporetto: 0.9 } },
  { from: 23, id: 'night', name: 'Night', line: 'Night falls quiet on the canals', density: 0.4, people: 0.25,
    mix: { gondola: 0.25, taxi: 1.7, vaporetto: 0.6, topo: 0.2, market: 0, rubbish: 0, ...each(SMALL, 0.4) } },
];

/** the phase for an hour of the day (0..24) */
export function cityPhase(hour) {
  let p = PHASES[0];
  for (const q of PHASES) if (hour >= q.from) p = q;
  return p;
}
